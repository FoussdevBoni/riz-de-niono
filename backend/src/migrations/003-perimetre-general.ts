import type { Migration } from '../database/migrations/executeurMigrations.js';

export const migration003: Migration = {
  identifiant: '003-perimetre-general',
  description: 'Attribuer le périmètre général aux administrateurs existants',
  async appliquer({ db, simulation }) {
    const role = await db.collection('roles').findOne({ code: 'administrateur' });
    if (!role) return { administrateurs_concernes: 0 };
    const utilisateurs = db.collection('utilisateurs');
    const filtre = { role_id: role._id, perimetre_general: { $exists: false } };
    if (simulation) return { administrateurs_concernes: await utilisateurs.countDocuments(filtre) };
    const resultat = await utilisateurs.updateMany(filtre, { $set: { perimetre_general: true } });
    return { administrateurs_concernes: resultat.modifiedCount };
  },
};
