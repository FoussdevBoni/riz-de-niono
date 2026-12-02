import type { Migration } from '../database/migrations/executeurMigrations.js';
import { migration001 } from './001-formats-et-stocks.js';
import { migration002 } from './002-commandes-livraisons-paiements.js';
import { migration003 } from './003-perimetre-general.js';

import { migration004 } from './004-droits-v2.js';
import { migration005 } from './005-registres-retours-fournisseurs.js';

/**
 * Liste ordonnée des migrations de la V2 (docs/v2/09-migration.md).
 * Chaque migration vit dans son propre fichier « NNN-nom.ts » de ce dossier et est ajoutée ici.
 */
export const migrations: readonly Migration[] = [migration001, migration002, migration003, migration004, migration005];
