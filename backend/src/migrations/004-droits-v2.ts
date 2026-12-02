import type { Migration } from '../database/migrations/executeurMigrations.js';

export const migration004: Migration = {
  identifiant: '004-droits-v2',
  description: 'Ajouter les nouveaux modules V2 au rôle administrateur',
  async appliquer({ db, simulation }) {
    const modules = ['devis', 'conditionnements', 'avoirs', 'retours_fournisseurs', 'site_web', 'messages_site', 'rapports'];
    const actions = ['consultation', 'saisie', 'validation', 'cloture', 'administration'];
    const permissions = modules.flatMap((module) => actions.map((action) => ({ module, action })));
    const roles = db.collection('roles');
    const filtre = { code: 'administrateur' };
    if (simulation) return { roles_concernes: await roles.countDocuments(filtre) };
    const resultat = await roles.updateOne(filtre, { $addToSet: { permissions: { $each: permissions } } });
    return { roles_modifies: resultat.modifiedCount };
  },
};