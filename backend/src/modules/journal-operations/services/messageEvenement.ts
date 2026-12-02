import type { ActionJournal } from '../schemas/journalOperationSchema.js';

const verbes: Record<ActionJournal, string> = {
  creation: 'a créé',
  modification: 'a modifié',
  changement_droits: 'a modifié les droits associés à',
  archivage: 'a archivé',
  reactivation: 'a réactivé',
  reinitialisation_mot_de_passe: 'a réinitialisé le mot de passe associé à',
  ouverture: 'a ouvert',
  cloture: 'a clôturé',
  validation: 'a validé',
  annulation: 'a annulé',
  correction: 'a corrigé',
  reception: 'a enregistré la réception pour',
  expedition: 'a préparé l’expédition de',
  livraison: 'a enregistré la livraison pour',
};

const documents: ReadonlyMap<string, string> = new Map(Object.entries({
  achats: 'un achat',
  avoirs: 'un avoir',
  campagnes_agricoles: 'une campagne agricole',
  categories_produits: 'une catégorie de produits',
  clients: 'une fiche client',
  commandes_clients: 'une commande client',
  conditionnements: 'un conditionnement',
  cultures: 'une culture',
  depenses: 'une dépense',
  devis: 'un devis',
  encaissements: 'un encaissement',
  equipes_production: 'une équipe de production',
  formats_produits: 'un format de produit',
  fournisseurs: 'une fiche fournisseur',
  inventaires: 'un inventaire',
  livraisons: 'une livraison',
  materiels: 'une fiche de matériel',
  mouvements_stock: 'un mouvement de stock',
  operations_agricoles: 'un travail agricole',
  operations_transformation: 'une opération de transformation',
  parametres_entreprise: 'les paramètres de l’entreprise',
  productions: 'une récolte',
  produits: 'une fiche produit',
  reglements_fournisseurs: 'un règlement fournisseur',
  retours_clients: 'un retour client',
  roles: 'un rôle',
  sites_production: 'un site de production',
  stocks_initiaux: 'un stock de départ',
  types_depenses: 'un type de dépense',
  types_operations_agricoles: 'un type de travail agricole',
  unites_transformation: 'une unité de transformation',
  utilisateurs: 'un compte utilisateur',
  ventes: 'une vente',
}));

export function messageEvenement(action: ActionJournal, collection: string, auteur: string): string {
  const document = documents.get(collection) ?? 'un document';
  return `${auteur} ${verbes[action] ?? 'a traité'} ${document}.`;
}
