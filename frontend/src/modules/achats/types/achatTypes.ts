import type { StatutOperation } from '../../production/productions/types/productionTypes';
import type { ModePaiement } from '../../reglements-fournisseurs/types/reglementFournisseurTypes';
import type { Activite } from '../../profil/types/profilTypes';

export type StatutReception = 'en_cours' | 'partiel' | 'recu';

export interface LigneAchat {
  ligne_id: string;
  libelle: string;
  /** null : prestation ou article non référencé (sans effet de stock). */
  produit_id: string | null;
  format_id?: string | null;
  produit_nom?: string | null;
  quantite: string;
  quantite_recue: string;
  quantite_retournee: string;
  prix_unitaire: string;
  montant: string;
}

/** Achat renvoyé par /achats (document 04), avec ses montants calculés par l'API. */
export type TraitementRetour = 'aucun' | 'avoir' | 'remboursement';

export interface RetourFournisseur {
  _id: string;
  date: string;
  motif: string;
  montant: string;
  traitement: TraitementRetour;
  avoir: string | null;
  annule: boolean;
  annule_at?: string;
  motif_annulation?: string;
  reference_financiere?: string;
  remboursement: { montant: string; mode: string; date: string } | null;
}

export interface Achat {
  retours: RetourFournisseur[];
  montant_retours: string;
  montant_avoirs_utilises: string;
  avoirs_utilises: { _id: string; achat_source_id: string; montant: string; date: string; annule_at?: string }[];
  _id: string;
  activite: Activite | null;
  fournisseur_id: string;
  date_achat: string;
  site_id: string | null;
  campagne_id: string | null;
  unite_transformation_id: string | null;
  date_reception_prevue?: string | null;
  date_paiement_prevue?: string | null;
  lignes: LigneAchat[];
  montant_total: string;
  montant_regle: string;
  solde_restant: string;
  statut: StatutOperation;
  statut_reception: StatutReception | null;
  recu_at: string | null;
  recu_par_id: string | null;
  validated_at: string | null;
  validated_by_id: string | null;
  motif_annulation: string | null;
  annulee_at: string | null;
  annulee_par_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface LigneAchatSaisie {
  libelle: string;
  produit_id: string | null;
  format_id?: string | null;
  produit_nom?: string | null;
  quantite: string;
  prix_unitaire: string;
}

/** Saisie d'un achat : les lignes transmises remplacent toutes les lignes. */
export interface EnregistrementAchat {
  cle_idempotence: string;
  reception?: 'tout' | { index: number; quantite: string }[];
  paiement?: { montant: string; mode: ModePaiement };
}

export interface DonneesAchat {
  enregistrement?: EnregistrementAchat;
  activite?: Activite | null;
  fournisseur_id?: string;
  date_achat?: string;
  site_id?: string | null;
  campagne_id?: string | null;
  unite_transformation_id?: string | null;
  date_reception_prevue?: string | null;
  date_paiement_prevue?: string | null;
  lignes?: LigneAchatSaisie[];
}
