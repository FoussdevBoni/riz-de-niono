import type { Activite } from '../../profil/types/profilTypes';

/** Format de vente : vrac, sac/carton (contenant) ou unité propre ; contenance figée dès le premier mouvement. */
export interface FormatProduit {
  _id: string;
  produit_id: string;
  type: 'vrac' | 'contenant' | 'unite';
  libelle: string;
  reference: string | null;
  contenance: string;
  prix_vente: string | null;
  emballage_produit_id: string | null;
  est_format_origine: boolean;
  publie: boolean;
  actif: boolean;
  fige: boolean;
}

/** Fiche renvoyée par /produits (document 04). */
export interface Produit {
  _id: string;
  code: string;
  nom: string;
  categorie_id: string;
  unite_stock: string;
  activites: Activite[];
  stockable: boolean;
  formats?: FormatProduit[];
  seuil_alerte?: string | null;
  publie?: boolean;
  prix_vente: string | null;
  mode_valorisation_coproduit?: 'valeur_reference' | 'sans_valeur' | 'non_defini';
  valeur_reference?: string | null;
  actif: boolean;
  created_at: string;
  updated_at: string;
}

export interface DonneesProduit {
  code?: string;
  nom?: string;
  categorie_id?: string;
  unite_stock?: string;
  activites?: Activite[];
  stockable?: boolean;
  prix_vente?: string | null;
  mode_valorisation_coproduit?: 'valeur_reference' | 'sans_valeur' | 'non_defini';
  valeur_reference?: string | null;
  seuil_alerte?: string | null;
  actif?: boolean;
}
