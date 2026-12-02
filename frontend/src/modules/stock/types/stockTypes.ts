export type SensMouvement = 'entree' | 'sortie';

export type TypeOrigine =
  | 'production'
  | 'operation_agricole'
  | 'achat'
  | 'operation_transformation'
  | 'vente'
  | 'retour_client'
  | 'inventaire'
  | 'manuel'
  | 'correction'
  | 'conditionnement'
  | 'livraison'
  | 'reception_achat'
  | 'retour_fournisseur'
  | 'stock_initial'
  | 'rattachement_produit';

/** Stock d'un produit sous un format (GET /stock) : présent, réservé, libre, et parts de coût. */
export interface StockProduit {
  _id: string;
  produit_id: string;
  produit_nom?: string | null;
  format_id: string;
  format_libelle: string;
  format_type: 'vrac' | 'contenant' | 'unite';
  format_origine: boolean;
  contenance: string;
  unite_stock: string | null;
  quantite_presente: string;
  quantite_reservee: string;
  quantite_libre: string;
  /** Compatibilité : quantité libre. */
  quantite_disponible: string;
  /** Quantité en unité de base (kg…), tous sacs comptés. */
  quantite_base: string;
  valeur_connue: string;
  quantite_cout_inconnu: string;
  quantite_cout_provisoire: string;
  cout_moyen: string | null;
  updated_at: string;
}

/** Mouvement de stock (GET /mouvements-stock). */
export interface MouvementStock {
  format_id?: string | null;
  _id: string;
  produit_id: string;
  produit_nom?: string | null;
  sens: SensMouvement;
  quantite: string;
  date_mouvement: string;
  origine_type: TypeOrigine;
  origine_id: string;
  ligne_id: string | null;
  cle_mouvement: string;
  annule_mouvement_id: string | null;
  motif: string | null;
  utilisateur_id: string | null;
  created_at: string;
}

/** Fiche d'un mouvement : référence d'origine et contre-écriture éventuelle. */
export interface FicheMouvementStock extends MouvementStock {
  origine: { type: TypeOrigine; id: string };
  contre_ecriture_id: string | null;
}
