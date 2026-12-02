/**
 * Tests du lot 0 (docs/v2/13-lot-0-fondations.md) : garde-fou des bases, sauvegarde et restauration,
 * mécanisme de migration. Toutes les écritures ont lieu dans des bases éphémères
 * rdn_v2_eph_*, supprimées à la fin.
 * Utilisation : npm run test:fondations
 */
import assert from 'node:assert/strict';
import { appendFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import mongoose from 'mongoose';

import { configuration } from '../src/config/configuration.js';
import {
  estBaseProtegee,
  nomBaseEphemere,
  verifierBaseInscriptible,
  verifierBaseDeTests,
  verifierBaseSupprimable,
  verifierConnexionAutorisee,
  type ContexteGardeFou,
} from '../src/database/gardeFouBases.js';
import {
  empreinteMigration,
  executerMigrations,
  lireEtat,
  reinitialiserEchec,
  type Migration,
} from '../src/database/migrations/executeurMigrations.js';
import { restaurerSauvegarde, sauvegarderBase, supprimerBaseEphemere } from '../src/database/sauvegarde/sauvegardeMongo.js';

import { migration005 } from '../src/migrations/005-registres-retours-fournisseurs.js';

const { Decimal128, ObjectId } = mongoose.mongo;

let client: mongoose.mongo.MongoClient;
let dossierTemporaire: string;
const basesCreees: string[] = [];

/** Base éphémère vide (vidée au préalable : indispensable avec une liste fixe BASES_EPHEMERES). */
async function baseEphemere(usage: string): Promise<mongoose.mongo.Db> {
  const nom = nomBaseEphemere(usage);
  basesCreees.push(nom);
  const db = client.db(nom);
  await supprimerBaseEphemere(db);
  return db;
}

before(async () => {
  client = await new mongoose.mongo.MongoClient(configuration.mongodbUri, { serverSelectionTimeoutMS: 15000 }).connect();
  dossierTemporaire = await mkdtemp(join(tmpdir(), 'rdn-sauvegarde-'));
});

after(async () => {
  try {
    for (const nom of basesCreees) {
      await supprimerBaseEphemere(client.db(nom));
    }
  } finally {
    await client?.close();
    await rm(dossierTemporaire, { recursive: true, force: true });
  }
});

describe('Garde-fou des bases', () => {
  const developpement: ContexteGardeFou = {
    environnement: 'development',
    basesProtegees: ['riz_de_niono', 'riz_de_niono_tests'],
    autoriserBaseProtegee: false,
  };

  it('refuse la production et les tests V1 hors production', () => {
    assert.throws(() => verifierConnexionAutorisee('riz_de_niono', developpement), /base protégée/);
    assert.throws(() => verifierConnexionAutorisee('riz_de_niono_tests', { ...developpement, environnement: 'test' }), /base protégée/);
    assert.doesNotThrow(() => verifierConnexionAutorisee('riz_de_niono_v2_dev', developpement));
  });

  it('autorise la base de production en production ou sur levée explicite', () => {
    assert.doesNotThrow(() => verifierConnexionAutorisee('riz_de_niono', { ...developpement, environnement: 'production' }));
    assert.doesNotThrow(() => verifierConnexionAutorisee('riz_de_niono', { ...developpement, autoriserBaseProtegee: true }));
  });

  it("n'accepte pour les écritures en masse que les bases V2 et ne supprime que les éphémères", () => {
    assert.throws(() => verifierBaseInscriptible('riz_de_niono', developpement), /protégée/);
    assert.throws(() => verifierBaseInscriptible('autre_base', developpement), /seules/);
    assert.doesNotThrow(() => verifierBaseInscriptible('riz_de_niono_v2_dev', developpement));
    assert.throws(() => verifierBaseSupprimable('riz_de_niono_v2_dev', developpement), /éphémère/);
    assert.doesNotThrow(() => verifierBaseSupprimable('rdn_v2_eph_essai_abc123', developpement));
  });

  it("n'accepte pour les tests qu'une base « _tests » distincte de la base de l'application", () => {
    assert.throws(() => verifierBaseDeTests('riz_de_niono_tests', 'riz_de_niono_v2_dev', developpement), /protégée/);
    assert.throws(() => verifierBaseDeTests('riz_de_niono_v2_dev', 'riz_de_niono_v2_dev', developpement), /_tests/);
    assert.throws(() => verifierBaseDeTests('riz_de_niono_v2_tests', 'riz_de_niono_v2_tests', developpement), /application/);
    assert.doesNotThrow(() => verifierBaseDeTests('riz_de_niono_v2_tests', 'riz_de_niono_v2_dev', developpement));
  });

  it('la configuration de ce poste vise des bases V2 non protégées', () => {
    assert.equal(estBaseProtegee(configuration.mongodbBase), false, configuration.mongodbBase);
    assert.equal(estBaseProtegee(configuration.mongodbBaseTests), false, configuration.mongodbBaseTests);
    assert.match(configuration.mongodbBaseTests, /_v2_tests$/);
  });
});

describe('Sauvegarde et restauration', () => {
  let source: mongoose.mongo.Db;
  let dossierSauvegarde: string;
  const idProduit = new ObjectId();

  before(async () => {
    source = await baseEphemere('source');
    await source.collection('produits').insertMany([
      { _id: idProduit, code: 'RIZ-BLANC', prix: Decimal128.fromString('12500.50'), cree_at: new Date('2026-11-30T08:00:00Z'), tags: ['vrac'] },
      { _id: new ObjectId(), code: 'PADDY', prix: Decimal128.fromString('0'), cree_at: new Date('2026-11-29T08:00:00Z'), details: { humidite: 14 } },
    ]);
    await source.collection('produits').createIndex({ code: 1 }, { unique: true, name: 'code_unique' });
    await source.collection('sessions').insertOne({ jeton_hash: 'ne-doit-pas-etre-sauvegarde' });
    ({ dossier: dossierSauvegarde } = await sauvegarderBase({ db: source, dossierRacine: dossierTemporaire }));
  });

  it('exporte les collections avec un manifeste et exclut les sessions', async () => {
    const fichiers = await readdir(dossierSauvegarde);
    assert.deepEqual(fichiers.sort(), ['manifeste.json', 'produits.jsonl']);
  });

  it('restaure à l’identique (types, index, empreintes) dans une base éphémère', async () => {
    const cible = await baseEphemere('restauration');
    const rapport = await restaurerSauvegarde({ db: cible, dossier: dossierSauvegarde });
    assert.equal(rapport.conforme, true, JSON.stringify(rapport));
    const produit = await cible.collection('produits').findOne({ _id: idProduit });
    assert.ok(produit?.prix instanceof Decimal128);
    assert.equal(produit.prix.toString(), '12500.50');
    assert.ok(produit.cree_at instanceof Date);
    const index = await cible.collection('produits').indexes();
    assert.ok(index.some((element) => element.name === 'code_unique' && element.unique === true));
  });

  it('refuse une base cible non vide sans --remplacer, et remplace sur demande', async () => {
    const cible = await baseEphemere('remplacement');
    await cible.collection('autre').insertOne({ x: 1 });
    await assert.rejects(restaurerSauvegarde({ db: cible, dossier: dossierSauvegarde }), /pas vide/);
    const rapport = await restaurerSauvegarde({ db: cible, dossier: dossierSauvegarde, remplacer: true });
    assert.equal(rapport.conforme, true);
    assert.equal(await cible.collection('autre').countDocuments(), 0);
  });

  it('refuse de restaurer dans une base protégée ou hors V2, sans rien écrire', async () => {
    await assert.rejects(restaurerSauvegarde({ db: client.db('riz_de_niono'), dossier: dossierSauvegarde }), /protégée/);
    await assert.rejects(restaurerSauvegarde({ db: client.db('riz_de_niono_tests'), dossier: dossierSauvegarde }), /protégée/);
  });

  it('détecte un fichier altéré avant toute écriture', async () => {
    const altere = await mkdtemp(join(tmpdir(), 'rdn-altere-'));
    try {
      const { dossier } = await sauvegarderBase({ db: source, dossierRacine: altere });
      await appendFile(join(dossier, 'produits.jsonl'), '{"_id":{"$oid":"000000000000000000000000"}}\n');
      const cible = await baseEphemere('altere');
      await assert.rejects(restaurerSauvegarde({ db: cible, dossier }), /altérés/);
      assert.equal((await cible.listCollections().toArray()).length, 0);
    } finally {
      await rm(altere, { recursive: true, force: true });
    }
  });
});

describe('Mécanisme de migration', () => {
  function migrationAjout(identifiant: string, valeur = 1): Migration {
    return {
      identifiant,
      description: `Ajout du marqueur ${identifiant}`,
      async appliquer({ db, simulation }) {
        if (simulation) return { a_ajouter: 1 };
        // Idempotente : la clé unique _id empêche un doublon en cas de reprise.
        await db.collection('marqueurs').updateOne({ _id: identifiant as never }, { $setOnInsert: { valeur } }, { upsert: true });
        return { ajoutes: 1 };
      },
      async verifierApres({ db }) {
        if ((await db.collection('marqueurs').countDocuments({ _id: identifiant as never })) !== 1) throw new Error('marqueur absent');
      },
    };
  }

  it('simule sans rien écrire, applique dans l’ordre, puis ne rejoue jamais', async () => {
    const db = await baseEphemere('migrations');
    const liste = [migrationAjout('002-second'), migrationAjout('001-premier')];

    const simulation = await executerMigrations({ db, migrations: liste, confirmer: false, journal: () => undefined });
    assert.deepEqual(simulation.simulees, ['001-premier', '002-second']);
    assert.equal(await db.collection('marqueurs').countDocuments(), 0);
    assert.equal(await db.collection('migrations').countDocuments(), 0);

    const application = await executerMigrations({ db, migrations: liste, confirmer: true, journal: () => undefined });
    assert.deepEqual(application.appliquees, ['001-premier', '002-second']);

    const rejeu = await executerMigrations({ db, migrations: liste, confirmer: true, journal: () => undefined });
    assert.deepEqual(rejeu.appliquees, []);
    assert.deepEqual(rejeu.deja_appliquees, ['001-premier', '002-second']);
    assert.equal(await db.collection('marqueurs').countDocuments(), 2);
    assert.equal((await lireEtat(db, liste)).every((etat) => etat.statut === 'appliquee'), true);
  });

  it('bloque une migration appliquée dont le code a changé', async () => {
    const db = await baseEphemere('empreinte');
    await executerMigrations({ db, migrations: [migrationAjout('001-premier')], confirmer: true, journal: () => undefined });
    const modifiee: Migration = { ...migrationAjout('001-premier'), appliquer: async () => ({ modifie: true }) };
    assert.notEqual(empreinteMigration(modifiee), empreinteMigration(migrationAjout('001-premier')));
    assert.equal((await lireEtat(db, [modifiee]))[0].statut, 'empreinte_modifiee');
    await assert.rejects(executerMigrations({ db, migrations: [modifiee], confirmer: true, journal: () => undefined }), /empreinte_modifiee/);
  });

  it('enregistre un échec, bloque les suivantes, puis reprend après correction', async () => {
    const db = await baseEphemere('echec');
    const enEchec: Migration = { identifiant: '001-echec', description: 'Échoue', appliquer: async () => { throw new Error('panne simulée'); } };
    await assert.rejects(
      executerMigrations({ db, migrations: [enEchec, migrationAjout('002-suivante')], confirmer: true, journal: () => undefined }),
      /panne simulée/,
    );
    assert.equal(await db.collection('marqueurs').countDocuments(), 0);
    await assert.rejects(
      executerMigrations({ db, migrations: [enEchec, migrationAjout('002-suivante')], confirmer: true, journal: () => undefined }),
      /echouee/,
    );
    await reinitialiserEchec(db, '001-echec');
    const corrigee = migrationAjout('001-echec');
    const resultat = await executerMigrations({ db, migrations: [corrigee, migrationAjout('002-suivante')], confirmer: true, journal: () => undefined });
    assert.deepEqual(resultat.appliquees, ['001-echec', '002-suivante']);
  });

  it('refuse une seconde exécution simultanée (verrou)', async () => {
    const db = await baseEphemere('verrou');
    const lente: Migration = {
      identifiant: '001-lente',
      description: 'Lente',
      async appliquer({ simulation }) {
        if (!simulation) await new Promise((resoudre) => setTimeout(resoudre, 1500));
      },
    };
    const resultats = await Promise.allSettled([
      executerMigrations({ db, migrations: [lente], confirmer: true, journal: () => undefined }),
      new Promise((resoudre) => setTimeout(resoudre, 300)).then(() =>
        executerMigrations({ db, migrations: [lente], confirmer: true, journal: () => undefined }),
      ),
    ]);
    assert.equal(resultats[0].status, 'fulfilled');
    assert.equal(resultats[1].status, 'rejected');
    assert.match(String((resultats[1] as PromiseRejectedResult).reason), /verrou/);
    assert.equal(await db.collection('migrations_verrou').countDocuments(), 0);
  });

  it('refuse un identifiant mal formé ou en double', async () => {
    const db = await baseEphemere('identifiants');
    await assert.rejects(executerMigrations({ db, migrations: [migrationAjout('premier')], confirmer: false, journal: () => undefined }), /invalide/);
    await assert.rejects(
      executerMigrations({ db, migrations: [migrationAjout('001-a'), migrationAjout('001-a')], confirmer: false, journal: () => undefined }),
      /double/,
    );
  });
});

it('reprend les retours fournisseurs V2 sans stock ni doublon', async () => {
  const db = await baseEphemere('migrations');
  const [source, cible, fournisseur, avoir, remboursement, actif, annule] =
    Array.from({ length: 7 }, () => new ObjectId());
  const date = new Date('2026-06-01T12:00:00Z');
  const d = (valeur: string) => Decimal128.fromString(valeur);
  await db.collection('achats').insertMany([
    { _id: source, fournisseur_id: fournisseur, retours: [
      { retour_id: avoir, traitement: 'avoir', date, avoir: d('120.25'), avoir_utilise: d('40.10') },
      { retour_id: remboursement, traitement: 'remboursement', date, remboursement: { montant: d('15.50'), mode: 'especes', date } },
    ] },
    { _id: cible, fournisseur_id: fournisseur, avoirs_utilises: [
      { utilisation_id: actif, achat_source_id: source, retour_id: avoir, montant: d('40.10'), date },
      { utilisation_id: annule, achat_source_id: source, retour_id: avoir, montant: d('10.05'), date, annule_at: date, motif_annulation: 'Correction' },
    ] },
  ]);
  const stock = db.collection('mouvements_stock');
  await stock.insertOne({ origine: { type: 'retour_fournisseur', id: avoir } });
  const avant = await db.collection('achats').find().toArray();
  const contexte = { db, simulation: true, journal: () => undefined };
  assert.deepEqual(await migration005.appliquer(contexte), { avoirs: 1, remboursements: 1, insertions: 0 });
  assert.equal(await db.collection('avoirs').countDocuments(), 0);
  contexte.simulation = false;
  assert.deepEqual(await migration005.appliquer(contexte), { avoirs: 1, remboursements: 1, insertions: 2 });
  await migration005.verifierApres!(contexte);
  assert.deepEqual(await migration005.appliquer(contexte), { avoirs: 1, remboursements: 1, insertions: 0 });
  const credit = await db.collection('avoirs').findOne({ _id: avoir });
  assert.equal(credit?.montant_initial.toString(), '120.25');
  assert.equal(credit?.montant_utilise.toString(), '40.1');
  assert.equal(credit?.utilisations[1].motif_annulation, 'Correction');
  assert.equal(String(credit?.utilisations[0].achat_id), String(cible));
  const paiement = await db.collection('paiements').findOne({ _id: remboursement });
  assert.equal(paiement?.montant.toString(), '15.50');
  assert.equal(paiement?.sens, 'entree');
  assert.equal(paiement?.statut, 'valide');
  assert.deepEqual(await db.collection('achats').find().toArray(), avant);
  assert.equal(await stock.countDocuments(), 1);
});
