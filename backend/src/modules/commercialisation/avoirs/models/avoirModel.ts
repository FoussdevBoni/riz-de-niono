import { model, Schema, type Types } from 'mongoose';

/**
 * Avoir client (docs/v2/05 « Avoirs », A8) : document traçable, montant initial jamais modifiable.
 * Utilisations (sur des ventes, sans mouvement d'argent) et remboursements (argent rendu) en sous-documents.
 */
export const ORIGINES_AVOIR = ['retour_client', 'trop_percu', 'geste_commercial'] as const;
export type OrigineAvoir = (typeof ORIGINES_AVOIR)[number];

export const avoirSchema = new Schema(
  {
    reference: { type: String, required: true },
    client_id: { type: Schema.Types.ObjectId, required: true, index: true },
    origine: {
      type: new Schema({ type: { type: String, enum: ORIGINES_AVOIR, required: true }, id: Schema.Types.ObjectId }, { _id: false }),
      required: true,
    },
    motif: { type: String, default: null },
    date: { type: Date, required: true },
    montant_initial: { type: Schema.Types.Decimal128, required: true },
    montant_utilise: { type: Schema.Types.Decimal128, default: () => '0' },
    montant_rembourse: { type: Schema.Types.Decimal128, default: () => '0' },
    utilisations: {
      type: [{ _id: false, utilisation_id: Schema.Types.ObjectId, vente_id: Schema.Types.ObjectId, montant: Schema.Types.Decimal128, date: Date, annulee: Boolean }],
      default: [],
    },
    remboursements: {
      type: [{ _id: false, remboursement_id: Schema.Types.ObjectId, montant: Schema.Types.Decimal128, mode: String, date: Date, reference: String, annulee: Boolean }],
      default: [],
    },
    statut: { type: String, enum: ['actif', 'solde', 'annule'], default: 'actif', index: true },
    cle_idempotence: { type: String, default: null },
    created_by_id: { type: Schema.Types.ObjectId, default: null },
    motif_annulation: { type: String, default: null },
    annulee_at: { type: Date, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
);
avoirSchema.index({ reference: 1 }, { unique: true });
avoirSchema.index({ 'origine.type': 1, 'origine.id': 1 }, { unique: true, partialFilterExpression: { 'origine.type': 'retour_client' } });
avoirSchema.index({ cle_idempotence: 1 }, { unique: true, partialFilterExpression: { cle_idempotence: { $type: 'string' } } });

export interface DocumentAvoir {
  _id: Types.ObjectId;
  reference: string;
  client_id: Types.ObjectId;
  origine: { type: OrigineAvoir; id: Types.ObjectId | null };
  motif: string | null;
  date: Date;
  montant_initial: Types.Decimal128;
  montant_utilise: Types.Decimal128;
  montant_rembourse: Types.Decimal128;
  utilisations: { utilisation_id: Types.ObjectId; vente_id: Types.ObjectId; montant: Types.Decimal128; date: Date; annulee: boolean }[];
  remboursements: { remboursement_id: Types.ObjectId; montant: Types.Decimal128; mode: string; date: Date; reference: string | null; annulee: boolean }[];
  statut: 'actif' | 'solde' | 'annule';
  created_at: Date;
  updated_at: Date;
}

export const AvoirModel = model('Avoir', avoirSchema, 'avoirs');
