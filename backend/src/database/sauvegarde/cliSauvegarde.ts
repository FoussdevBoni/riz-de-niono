/**
 * Commandes de sauvegarde (docs/v2/09-migration.md §2 et docs/v2/13-lot-0-fondations.md).
 *
 *   npm run base:sauvegarder -- --base riz_de_niono_v2_dev        (lectures seules, toute base)
 *   npm run base:restaurer -- --source <dossier> --cible riz_de_niono_v2_dev [--remplacer]
 *   npm run base:verifier-sauvegarde -- --source <dossier>
 *        restaure dans une base éphémère, compare au manifeste, puis supprime la base éphémère.
 *
 * Les sauvegardes sont écrites dans backend/sauvegardes/ (exclu de Git) sauf --dossier.
 */
import { resolve } from 'node:path';

import mongoose from 'mongoose';

import { configuration } from '../../config/configuration.js';
import { estBaseProtegee, nomBaseEphemere } from '../gardeFouBases.js';
import {
  COLLECTIONS_EXCLUES_PAR_DEFAUT,
  restaurerSauvegarde,
  sauvegarderBase,
  supprimerBaseEphemere,
  type RapportVerification,
} from './sauvegardeMongo.js';

function option(nom: string): string | undefined {
  const position = process.argv.indexOf(`--${nom}`);
  return position >= 0 ? process.argv[position + 1] : undefined;
}

function exiger(nom: string): string {
  const valeur = option(nom);
  if (!valeur || valeur.startsWith('--')) throw new Error(`Option --${nom} obligatoire.`);
  return valeur;
}

function afficherRapport(rapport: RapportVerification): void {
  for (const ligne of rapport.collections) {
    const etat = ligne.empreinte_identique && ligne.attendu === ligne.obtenu ? 'ok' : 'ÉCART';
    console.log(`  ${etat.padEnd(5)} ${ligne.collection} : ${ligne.obtenu}/${ligne.attendu} documents`);
  }
  console.log(rapport.conforme ? `Base « ${rapport.cible} » conforme à la sauvegarde.` : `Base « ${rapport.cible} » NON conforme.`);
}

async function principal(): Promise<void> {
  const commande = process.argv[2];
  const client = await new mongoose.mongo.MongoClient(configuration.mongodbUri, { serverSelectionTimeoutMS: 15000 }).connect();
  try {
    if (commande === 'sauvegarder') {
      const base = exiger('base');
      const exclure = process.argv.includes('--inclure-sessions') ? [] : [...COLLECTIONS_EXCLUES_PAR_DEFAUT];
      console.log(`Sauvegarde de « ${base} »${estBaseProtegee(base) ? ' (base protégée : lectures seules)' : ''}…`);
      const { dossier, manifeste } = await sauvegarderBase({
        db: client.db(base),
        dossierRacine: resolve(option('dossier') ?? 'sauvegardes'),
        exclure,
      });
      const total = manifeste.collections.reduce((somme, entree) => somme + entree.documents, 0);
      console.log(`${total} documents dans ${manifeste.collections.length} collections → ${dossier}`);
      return;
    }

    if (commande === 'restaurer') {
      const source = resolve(exiger('source'));
      const cible = exiger('cible');
      console.log(`Restauration de ${source} vers « ${cible} »…`);
      const rapport = await restaurerSauvegarde({ db: client.db(cible), dossier: source, remplacer: process.argv.includes('--remplacer') });
      afficherRapport(rapport);
      if (!rapport.conforme) process.exitCode = 1;
      return;
    }

    if (commande === 'verifier') {
      const source = resolve(exiger('source'));
      const cible = nomBaseEphemere('verification');
      console.log(`Vérification de ${source} par restauration dans « ${cible} »…`);
      try {
        await supprimerBaseEphemere(client.db(cible));
        const rapport = await restaurerSauvegarde({ db: client.db(cible), dossier: source });
        afficherRapport(rapport);
        if (!rapport.conforme) process.exitCode = 1;
      } finally {
        await supprimerBaseEphemere(client.db(cible));
        console.log(`Base éphémère « ${cible} » supprimée.`);
      }
      return;
    }

    throw new Error('Commande attendue : sauvegarder, restaurer ou verifier.');
  } finally {
    await client.close();
  }
}

principal().catch((erreur: unknown) => {
  console.error(erreur instanceof Error ? erreur.message : erreur);
  process.exitCode = 1;
});
