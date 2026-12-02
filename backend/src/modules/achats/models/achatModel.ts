import { model, type Types } from 'mongoose';

import type { StatutOperation } from '../../../database/operationValidableSchema.js';
import type { Activite } from '../../utilisateurs/schemas/utilisateurSchema.js';
import { achatSchema, type StatutReception } from '../schemas/achatSchema.js';

export interface DocumentLigneAchat {
  ligne_id: Types.ObjectId;
  libelle: string;
  produit_id: Types.ObjectId | null;
  format_id?: Types.ObjectId | null;
  quantite: Types.Decimal128;
  quantite_retournee?: Types.Decimal128;
  quantite_recue?: Types.Decimal128;
  prix_unitaire: Types.Decimal128;
}

export interface RetourFournisseur {
  retour_id: Types.ObjectId;
  cle_idempotence: string;
  date: Date;
  motif: string;
  montant: Types.Decimal128;
  traitement: 'aucun' | 'avoir' | 'remboursement';
  lignes: { ligne_id: Types.ObjectId; quantite: Types.Decimal128 }[];
  avoir?: Types.Decimal128 | null;
  avoir_utilise?: Types.Decimal128 | null;
  remboursement?: { montant: Types.Decimal128; mode: string; date: Date } | null;
  annule: boolean;
  annule_at?: Date;
  motif_annulation?: string;
}

export interface DocumentAchat {
  _id: Types.ObjectId;
  activite: Activite | null;
  fournisseur_id: Types.ObjectId;
  date_achat: Date;
  site_id: Types.ObjectId | null;
  campagne_id: Types.ObjectId | null;
  unite_transformation_id: Types.ObjectId | null;
  date_reception_prevue?: Date | null;
  date_paiement_prevue?: Date | null;
  lignes: DocumentLigneAchat[];
  empreinte_creation?: string;
  montant_total: Types.Decimal128;
  montant_regle: Types.Decimal128;
  montant_retours?: Types.Decimal128;
  montant_avoirs_utilises?: Types.Decimal128;
  avoirs_utilises?: {
    utilisation_id: Types.ObjectId;
    achat_source_id: Types.ObjectId;
    retour_id: Types.ObjectId;
    cle: string;
    montant: Types.Decimal128;
    date: Date;
    annule_at?: Date;
    motif_annulation?: string;
  }[];
  montant_recupere?: Types.Decimal128;
  retours?: RetourFournisseur[];
  statut_reception: StatutReception | null;
  receptions?: { cle_idempotence?: string; lignes: { ligne_id: Types.ObjectId; quantite: Types.Decimal128 }[] }[];
  recu_at: Date | null;
  recu_par_id: Types.ObjectId | null;
  statut: StatutOperation;
  validated_at: Date | null;
  validated_by_id: Types.ObjectId | null;
  motif_annulation: string | null;
  annulee_at: Date | null;
  annulee_par_id: Types.ObjectId | null;
  created_at: Date;
  updated_at: Date;
}

export const AchatModel = model('Achat', achatSchema, 'achats');
