import { possedePermission } from '../modules/authentification/utils/permissions';
import type { Profil } from '../modules/profil/types/profilTypes';
import { cheminModule, satisfaitActivite, trouverEntree } from './menusNavigation';

export interface ActionRapide {
  libelle: string;
  lien: string;
}

/** Saisies proposées par « Ajouter » (CDC §09) : uniquement celles que l'utilisateur peut réellement faire. */
const ACTIONS: { libelle: string; chemin: string }[] = [
  { libelle: 'Vendre', chemin: 'ventes' },
  { libelle: 'Recevoir un paiement', chemin: 'encaissements' },
  { libelle: 'Nouvelle commande', chemin: 'commandes-clients' },
  { libelle: 'Nouveau devis', chemin: 'devis' },
  { libelle: 'Acheter', chemin: 'achats' },
  { libelle: 'Enregistrer une dépense', chemin: 'depenses' },
  { libelle: 'Mettre en sacs', chemin: 'conditionnements' },
  { libelle: 'Nouveau produit', chemin: 'produits' },
  { libelle: 'Enregistrer une récolte', chemin: 'productions' },
  { libelle: 'Enregistrer des travaux', chemin: 'operations-agricoles' },
  { libelle: 'Transformer du riz', chemin: 'operations-transformation' },
];

export function actionsRapides(profil: Profil | null): ActionRapide[] {
  return ACTIONS.flatMap(({ libelle, chemin }) => {
    const entree = trouverEntree(chemin);
    if (!entree || !satisfaitActivite(profil, entree.activite) || !possedePermission(profil, entree.module, 'saisie')) return [];
    return [{ libelle, lien: cheminModule(chemin, 'nouveau') }];
  });
}
