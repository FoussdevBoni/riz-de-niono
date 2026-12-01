import type { Migration } from '../database/migrations/executeurMigrations.js';

/**
 * Liste ordonnée des migrations de la V2 (docs/v2/09-migration.md).
 * Chaque migration vit dans son propre fichier « NNN-nom.ts » de ce dossier et est ajoutée ici.
 * Lot 0 : aucune migration de données (le mécanisme seul est livré).
 */
export const migrations: readonly Migration[] = [];
