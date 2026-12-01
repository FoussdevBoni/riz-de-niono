import { createHash } from 'node:crypto';

import type mongoose from 'mongoose';

/**
 * Mécanisme de migration (docs/v2/09-migration.md §3).
 *
 * - Ordre strict par identifiant (« 001-… », « 002-… »).
 * - Une migration appliquée n'est jamais rejouée ; une empreinte modifiée ou une migration échouée
 *   bloque toutes les suivantes.
 * - Simulation par défaut : verifierAvant puis appliquer({ simulation: true }), sans enregistrement.
 * - Un verrou empêche deux exécutions simultanées sur la même base.
 * - Chaque migration doit être idempotente par elle-même (filtre sur schema_version, clés uniques),
 *   pour qu'une reprise après interruption ne crée aucun doublon.
 */

type Db = mongoose.mongo.Db;

export interface ContexteMigration {
  db: Db;
  simulation: boolean;
  journal: (message: string) => void;
}

export interface Migration {
  identifiant: string;
  description: string;
  /** Contrôles préalables ; lève une erreur pour bloquer. */
  verifierAvant?: (contexte: ContexteMigration) => Promise<void>;
  /** Doit respecter contexte.simulation : aucune écriture quand il vaut true. */
  appliquer: (contexte: ContexteMigration) => Promise<Record<string, unknown> | void>;
  /** Contrôles d'invariants après application ; lève une erreur si un écart est constaté. */
  verifierApres?: (contexte: ContexteMigration) => Promise<void>;
  /** Retour arrière, seulement quand il est sûr (voir 09 §6). */
  retourArriere?: (contexte: ContexteMigration) => Promise<void>;
}

export type StatutMigration = 'en_attente' | 'appliquee' | 'echouee' | 'en_cours' | 'empreinte_modifiee';

export interface EtatMigration {
  identifiant: string;
  description: string;
  statut: StatutMigration;
  appliquee_at?: Date;
}

interface DocumentMigration {
  _id: string;
  description: string;
  empreinte: string;
  statut: 'en_cours' | 'appliquee' | 'echouee';
  debut_at: Date;
  fin_at: Date | null;
  duree_ms: number | null;
  rapport: Record<string, unknown> | null;
  erreur: string | null;
}

const COLLECTION = 'migrations';
const COLLECTION_VERROU = 'migrations_verrou';
const DUREE_VERROU_MS = 30 * 60_000;
const MOTIF_IDENTIFIANT = /^\d{3}-[a-z0-9-]+$/;

/** Empreinte du code de la migration : toute modification après application est détectée. */
export function empreinteMigration(migration: Migration): string {
  return createHash('sha256')
    .update(
      [
        migration.identifiant,
        migration.description,
        migration.verifierAvant?.toString() ?? '',
        migration.appliquer.toString(),
        migration.verifierApres?.toString() ?? '',
      ].join('\n'),
    )
    .digest('hex');
}

function verifierListe(migrations: readonly Migration[]): Migration[] {
  const vus = new Set<string>();
  for (const migration of migrations) {
    if (!MOTIF_IDENTIFIANT.test(migration.identifiant)) throw new Error(`Identifiant de migration invalide : ${migration.identifiant}`);
    if (vus.has(migration.identifiant)) throw new Error(`Identifiant de migration en double : ${migration.identifiant}`);
    vus.add(migration.identifiant);
  }
  return [...migrations].sort((a, b) => a.identifiant.localeCompare(b.identifiant));
}

export async function lireEtat(db: Db, migrations: readonly Migration[]): Promise<EtatMigration[]> {
  const enregistrees = new Map(
    (await db.collection<DocumentMigration>(COLLECTION).find().toArray()).map((document) => [document._id, document]),
  );
  return verifierListe(migrations).map((migration) => {
    const document = enregistrees.get(migration.identifiant);
    let statut: StatutMigration = 'en_attente';
    if (document) statut = document.empreinte !== empreinteMigration(migration) && document.statut === 'appliquee' ? 'empreinte_modifiee' : document.statut;
    return { identifiant: migration.identifiant, description: migration.description, statut, appliquee_at: document?.fin_at ?? undefined };
  });
}

async function prendreVerrou(db: Db, proprietaire: string): Promise<void> {
  const maintenant = new Date();
  try {
    // Le verrou expiré est repris ; un verrou valide provoque une clé en double (insertion refusée).
    await db.collection<{ _id: string }>(COLLECTION_VERROU).updateOne(
      { _id: 'verrou', expire_at: { $lt: maintenant } },
      { $set: { proprietaire, pris_at: maintenant, expire_at: new Date(maintenant.getTime() + DUREE_VERROU_MS) } },
      { upsert: true },
    );
  } catch (erreur) {
    if ((erreur as { code?: number }).code === 11000) {
      throw new Error('Une autre exécution des migrations est en cours sur cette base (verrou actif).');
    }
    throw erreur;
  }
}

async function libererVerrou(db: Db, proprietaire: string): Promise<void> {
  await db.collection<{ _id: string }>(COLLECTION_VERROU).deleteOne({ _id: 'verrou', proprietaire });
}

export interface ResultatExecution {
  simulation: boolean;
  appliquees: string[];
  simulees: string[];
  deja_appliquees: string[];
}

/** Applique (ou simule) les migrations en attente, dans l'ordre. */
export async function executerMigrations(options: {
  db: Db;
  migrations: readonly Migration[];
  confirmer: boolean;
  journal?: (message: string) => void;
}): Promise<ResultatExecution> {
  const { db, confirmer } = options;
  const journal = options.journal ?? ((message: string) => console.log(message));
  const liste = verifierListe(options.migrations);
  const proprietaire = `${process.pid}-${Date.now().toString(36)}`;
  const resultat: ResultatExecution = { simulation: !confirmer, appliquees: [], simulees: [], deja_appliquees: [] };

  await prendreVerrou(db, proprietaire);
  try {
    const etats = new Map((await lireEtat(db, liste)).map((etat) => [etat.identifiant, etat]));
    for (const migration of liste) {
      const etat = etats.get(migration.identifiant)!;
      if (etat.statut === 'appliquee') {
        resultat.deja_appliquees.push(migration.identifiant);
        continue;
      }
      if (etat.statut !== 'en_attente') {
        throw new Error(`Migration ${migration.identifiant} : statut « ${etat.statut} ». Corriger avant de poursuivre.`);
      }

      const contexte: ContexteMigration = { db, simulation: !confirmer, journal: (message) => journal(`[${migration.identifiant}] ${message}`) };
      await migration.verifierAvant?.(contexte);
      if (!confirmer) {
        await migration.appliquer(contexte);
        resultat.simulees.push(migration.identifiant);
        continue;
      }

      const debut = new Date();
      const collection = db.collection<DocumentMigration>(COLLECTION);
      await collection.insertOne({
        _id: migration.identifiant,
        description: migration.description,
        empreinte: empreinteMigration(migration),
        statut: 'en_cours',
        debut_at: debut,
        fin_at: null,
        duree_ms: null,
        rapport: null,
        erreur: null,
      });
      try {
        const rapport = (await migration.appliquer(contexte)) ?? null;
        await migration.verifierApres?.(contexte);
        const fin = new Date();
        await collection.updateOne(
          { _id: migration.identifiant },
          { $set: { statut: 'appliquee', fin_at: fin, duree_ms: fin.getTime() - debut.getTime(), rapport } },
        );
        resultat.appliquees.push(migration.identifiant);
        journal(`[${migration.identifiant}] appliquée.`);
      } catch (erreur) {
        const message = erreur instanceof Error ? erreur.message : String(erreur);
        await collection.updateOne({ _id: migration.identifiant }, { $set: { statut: 'echouee', fin_at: new Date(), erreur: message } });
        throw new Error(`Migration ${migration.identifiant} échouée : ${message}`);
      }
    }
  } finally {
    await libererVerrou(db, proprietaire);
  }
  return resultat;
}

/**
 * Remet en attente une migration échouée après correction, pour qu'elle soit rejouée.
 * Une migration appliquée ne peut pas être remise en attente.
 */
export async function reinitialiserEchec(db: Db, identifiant: string): Promise<void> {
  const resultat = await db.collection<DocumentMigration>(COLLECTION).deleteOne({ _id: identifiant, statut: 'echouee' });
  if (resultat.deletedCount !== 1) throw new Error(`Aucune migration échouée « ${identifiant} ».`);
}
