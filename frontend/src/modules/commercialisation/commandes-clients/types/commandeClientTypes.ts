import type { LigneVenteSaisie } from '../../../ventes/types/venteTypes';

export type StatutCommande = 'en_cours' | 'en_expedition' | 'partiellement_livree' | 'livree' | 'soldee' | 'annulee';

export interface LigneCommande {
  ligne_id: string;
  produit_id: string;
  produit_nom?: string | null;
  quantite: string;
  format_id: string | null;
  quantite_livree: string;
  quantite_restante: string;
  quantite_reservee: string;
  quantite_a_preparer: string;
  quantite_a_obtenir: string;
  prix_unitaire: string;
  montant: string;
}

/** Commande renvoyée par /commandes-clients (document 04) ; vente_id est renseigné après livraison. */
export interface CommandeClient {
  _id: string;
  reference?: string | null;
  client_id: string;
  date_commande: string;
  date_livraison_prevue?: string | null;
  lieu_livraison?: string | null;
  note?: string | null;
  lignes: LigneCommande[];
  montant_total: string;
  statut: StatutCommande;
  expediee_at: string | null;
  livree_at: string | null;
  livree_par_id: string | null;
  vente_id: string | null;
  motif_annulation: string | null;
  annulee_at: string | null;
  annulee_par_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface FicheCommandeClient extends CommandeClient {
  livraisons: { _id: string; reference: string; date_livraison: string; montant: string; vente_id: string; statut: string }[];
  paiements: { recu: string; non_affecte: string };
  reste_a_payer: string;
}

export interface DonneesCommandeClient {
  client_id?: string;
  date_commande?: string;
  date_livraison_prevue?: string | null;
  lieu_livraison?: string | null;
  note?: string | null;
  lignes?: LigneVenteSaisie[];
}
