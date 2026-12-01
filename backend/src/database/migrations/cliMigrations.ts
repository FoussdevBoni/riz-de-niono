/**
 * Commandes de migration (docs/v2/09-migration.md §3).
 *
 *   npm run migrations:etat -- --base riz_de_niono_v2_dev
 *   npm run migrations:appliquer -- --base riz_de_niono_v2_dev              (simulation)
 *   npm run migrations:appliquer -- --base riz_de_niono_v2_dev --confirmer  (écriture)
 *   npm run migrations:reprendre -- --base riz_de_niono_v2_dev --migration 003-nom
 *
 * --base est obligatoire et doit être identique à MONGODB_BASE : la base visée est ainsi vérifiée
 * explicitement avant toute action. Le garde-fou refuse les bases protégées hors production.
 */
import mongoose from 'mongoose';

import { configuration } from '../../config/configuration.js';
import { connecterMongo, deconnecterMongo } from '../connexionMongo.js';
import { migrations } from '../../migrations/index.js';
import { executerMigrations, lireEtat, reinitialiserEchec } from './executeurMigrations.js';

function option(nom: string): string | undefined {
  const position = process.argv.indexOf(`--${nom}`);
  const valeur = position >= 0 ? process.argv[position + 1] : undefined;
  return valeur && !valeur.startsWith('--') ? valeur : undefined;
}

async function principal(): Promise<void> {
  const commande = process.argv[2];
  const base = option('base');
  if (!base) throw new Error('Option --base obligatoire (nom exact de la base visée).');
  if (base !== configuration.mongodbBase) {
    throw new Error(`--base « ${base} » ne correspond pas à MONGODB_BASE (« ${configuration.mongodbBase} »). Aucune action.`);
  }

  await connecterMongo(base);
  try {
    const db = mongoose.connection.db!;
    console.log(`Base visée : « ${db.databaseName} » (environnement ${configuration.environnement}).`);

    if (commande === 'etat') {
      const etats = await lireEtat(db, migrations);
      if (!etats.length) console.log('Aucune migration déclarée.');
      for (const etat of etats) console.log(`  ${etat.statut.padEnd(18)} ${etat.identifiant} — ${etat.description}`);
      return;
    }
    if (commande === 'appliquer') {
      const confirmer = process.argv.includes('--confirmer');
      const resultat = await executerMigrations({ db, migrations, confirmer });
      console.log(JSON.stringify(resultat, null, 2));
      if (!confirmer) console.log('Simulation uniquement. Relancer avec --confirmer après sauvegarde vérifiée.');
      return;
    }
    if (commande === 'reprendre') {
      const identifiant = option('migration');
      if (!identifiant) throw new Error('Option --migration obligatoire.');
      await reinitialiserEchec(db, identifiant);
      console.log(`Migration ${identifiant} remise en attente.`);
      return;
    }
    throw new Error('Commande attendue : etat, appliquer ou reprendre.');
  } finally {
    await deconnecterMongo();
  }
}

principal().catch((erreur: unknown) => {
  console.error(erreur instanceof Error ? erreur.message : erreur);
  process.exitCode = 1;
});
