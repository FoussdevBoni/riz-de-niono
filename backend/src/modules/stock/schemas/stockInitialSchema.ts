import { Schema } from 'mongoose';

/** Stock initial (docs/v2/03 §8) : quantités présentes au démarrage ; un coût absent reste inconnu. */
export const stockInitialSchema = new Schema(
  {
    reference: { type: String, required: true },
    date: { type: Date, required: true },
    lignes: {
      type: [{ _id: false, ligne_id: Schema.Types.ObjectId, produit_id: Schema.Types.ObjectId, format_id: Schema.Types.ObjectId, quantite: Schema.Types.Decimal128, cout_unitaire: Schema.Types.Decimal128 }],
      default: [],
    },
    note: { type: String, default: null },
    cle_idempotence: { type: String, default: null },
    created_by_id: { type: Schema.Types.ObjectId, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false }, versionKey: false },
);
stockInitialSchema.index({ cle_idempotence: 1 }, { unique: true, partialFilterExpression: { cle_idempotence: { $type: 'string' } } });
