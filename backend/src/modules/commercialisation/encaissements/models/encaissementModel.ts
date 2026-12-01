import { model, type Types } from 'mongoose';

import type { StatutOperation } from '../../../../database/operationValidableSchema.js';
import { encaissementSchema, type ModeAffectation, type ModeEncaissement } from '../schemas/encaissementSchema.js';

export interface DocumentAffectation {
  affectation_id: Types.ObjectId;
  vente_id: Types.ObjectId;
  montant: Types.Decimal128;
  mode: ModeAffectation;
  date: Date;
  annulee: boolean;
}

export interface DocumentEncaissement {
  _id: Types.ObjectId;
  vente_id: Types.ObjectId | null;
  client_id: Types.ObjectId | null;
  commande_id: Types.ObjectId | null;
  activite: string;
  date_paiement: Date;
  montant: Types.Decimal128;
  mode: ModeEncaissement;
  reference: string | null;
  affectations: DocumentAffectation[];
  montant_affecte: Types.Decimal128;
  cle_idempotence: string | null;
  statut: StatutOperation;
  validated_at: Date | null;
  validated_by_id: Types.ObjectId | null;
  motif_annulation: string | null;
  annulee_at: Date | null;
  annulee_par_id: Types.ObjectId | null;
  created_at: Date;
  updated_at: Date;
}

export const EncaissementModel = model('Encaissement', encaissementSchema, 'encaissements');
