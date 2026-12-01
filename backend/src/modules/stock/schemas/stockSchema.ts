import { Schema } from 'mongoose';

/**
 * Stock d'un produit sous un format (docs/v2/03 §4 et 04 §2). Les écritures passent par le service Stock.
 * Libre = présente − réservée. Les parts de coût distinguent le coût connu (y compris zéro),
 * provisoire et inconnu (jamais confondu avec zéro).
 */
export const stockSchema = new Schema(
  {
    produit_id: { type: Schema.Types.ObjectId, required: true },
    format_id: { type: Schema.Types.ObjectId, required: true },
    quantite_presente: { type: Schema.Types.Decimal128, required: true, default: () => '0' },
    quantite_reservee: { type: Schema.Types.Decimal128, required: true, default: () => '0' },
    quantite_cout_inconnu: { type: Schema.Types.Decimal128, required: true, default: () => '0' },
    quantite_cout_provisoire: { type: Schema.Types.Decimal128, required: true, default: () => '0' },
    valeur_connue: { type: Schema.Types.Decimal128, required: true, default: () => '0' },
    valeur_provisoire: { type: Schema.Types.Decimal128, required: true, default: () => '0' },
    /** Incrémentée à chaque changement (inventaires, contrôle de concurrence). */
    version: { type: Number, required: true, default: 0 },
    schema_version: { type: Number, default: 2 },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
);

stockSchema.index({ produit_id: 1, format_id: 1 }, { unique: true });
