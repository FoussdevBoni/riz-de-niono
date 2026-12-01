import { Schema } from 'mongoose';

import { champsOperationValidable } from '../../../../database/operationValidableSchema.js';

export const MODES_ENCAISSEMENT = ['especes', 'virement', 'cheque', 'mobile_money'] as const;
export type ModeEncaissement = (typeof MODES_ENCAISSEMENT)[number];

export const MODES_AFFECTATION = ['manuel', 'automatique', 'migration'] as const;
export type ModeAffectation = (typeof MODES_AFFECTATION)[number];

/**
 * Argent reçu d'un client (« Recevoir un paiement », docs/v2/05). Un encaissement est un seul mouvement
 * d'argent ; ses affectations aux ventes ne sont jamais de nouveaux paiements (avances, A7).
 */
const affectationSchema = new Schema(
  {
    affectation_id: { type: Schema.Types.ObjectId, required: true },
    vente_id: { type: Schema.Types.ObjectId, required: true },
    montant: { type: Schema.Types.Decimal128, required: true },
    mode: { type: String, enum: MODES_AFFECTATION, required: true },
    date: { type: Date, required: true },
    annulee: { type: Boolean, default: false },
  },
  { _id: false },
);

export const encaissementSchema = new Schema(
  {
    /** Vente payée directement ; null pour une avance (commande ou client). */
    vente_id: { type: Schema.Types.ObjectId, default: null, index: true },
    client_id: { type: Schema.Types.ObjectId, default: null, index: true },
    commande_id: { type: Schema.Types.ObjectId, default: null, index: true },
    /** Pour appliquer le périmètre par activité aux listes. */
    activite: { type: String, required: true },
    date_paiement: { type: Date, required: true },
    montant: { type: Schema.Types.Decimal128, required: true },
    mode: { type: String, enum: MODES_ENCAISSEMENT, required: true },
    reference: { type: String, default: null, trim: true },
    affectations: { type: [affectationSchema], default: [] },
    montant_affecte: { type: Schema.Types.Decimal128, default: () => '0' },
    cle_idempotence: { type: String, default: null },
    ...champsOperationValidable,
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
);

encaissementSchema.index({ 'affectations.vente_id': 1 });
encaissementSchema.index({ cle_idempotence: 1 }, { unique: true, partialFilterExpression: { cle_idempotence: { $type: 'string' } } });
