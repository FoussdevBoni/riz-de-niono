import { possedePermission } from '../../authentification/utils/permissions';
import type { Profil } from '../../profil/types/profilTypes';
import { cheminModule, entreeAutorisee, trouverEntree } from '../../../navigation/menusNavigation';

/** Module de navigation de chaque collection journalisée. */
const PAGES: Record<string, string> = {
  utilisateurs: 'utilisateurs',
  roles: 'roles',
  sites_production: 'sites-production',
  campagnes_agricoles: 'campagnes-agricoles',
  cultures: 'cultures',
  types_operations_agricoles: 'types-operations-agricoles',
  operations_agricoles: 'operations-agricoles',
  equipes_production: 'equipes-production',
  productions: 'productions',
  unites_transformation: 'unites-transformation',
  operations_transformation: 'operations-transformation',
  commandes_clients: 'commandes-clients',
  devis: 'devis',
  avoirs: 'avoirs',
  produits: 'produits',
  categories_produits: 'categories-produits',
  fournisseurs: 'fournisseurs',
  achats: 'achats',
  reglements_fournisseurs: 'reglements-fournisseurs',
  materiels: 'materiels',
  types_depenses: 'types-depenses',
  depenses: 'depenses',
  inventaires: 'inventaires',
  mouvements_stock: 'mouvements-stock',
  ventes: 'ventes',
  clients: 'clients',
  encaissements: 'encaissements',
  retours_clients: 'retours-clients',
};

/** Lien vers le document d'un événement du journal, si sa page est ouverte au profil (l'API contrôle encore le périmètre). */
export function lienDocument(profil: Profil | null, collection: string, id: string): string | null {
  if (collection === 'parametres_entreprise') return possedePermission(profil, 'parametres_entreprise') ? cheminModule('parametres-entreprise') : null;
  const chemin = PAGES[collection];
  const entree = chemin ? trouverEntree(chemin) : undefined;
  if (!entree || !entreeAutorisee(profil, entree)) return null;
  return cheminModule(chemin!, id);
}

/** Libellé lisible d'une collection. */
export const LIBELLES_COLLECTIONS: Record<string, string> = {
  utilisateurs: 'Utilisateur',
  roles: 'Rôle',
  parametres_entreprise: 'Paramètres de l’entreprise',
  sites_production: 'Site de production',
  campagnes_agricoles: 'Campagne agricole',
  cultures: 'Culture',
  types_operations_agricoles: 'Type d’opération agricole',
  operations_agricoles: 'Opération agricole',
  equipes_production: 'Équipe de production',
  productions: 'Récolte',
  unites_transformation: 'Unité de transformation',
  operations_transformation: 'Opération de transformation',
  commandes_clients: 'Commande client',
  produits: 'Produit',
  categories_produits: 'Catégorie de produits',
  fournisseurs: 'Fournisseur',
  achats: 'Achat',
  reglements_fournisseurs: 'Règlement fournisseur',
  materiels: 'Matériel',
  types_depenses: 'Type de dépense',
  depenses: 'Dépense',
  inventaires: 'Inventaire',
  mouvements_stock: 'Mouvement de stock',
  ventes: 'Vente',
  clients: 'Client',
  encaissements: 'Paiement reçu',
  devis: 'Devis',
  avoirs: 'Avoir',
  livraisons: 'Livraison',
  conditionnements: 'Mise en sacs',
  stocks_initiaux: 'Stock de départ',
  formats_produits: 'Format de vente',
  retours_clients: 'Retour client',
};
