import { Schema } from 'mongoose';

/**
 * Format de vente d'un produit (docs/v2/03 §3) : vrac, contenant (sac, carton…) ou unité propre.
 * Collection dédiée pour garantir l'unicité au sein d'un même produit (index composés).
 */
export const TYPES_FORMAT = ['vrac', 'contenant', 'unite'] as const;
export type TypeFormat = (typeof TYPES_FORMAT)[number];

export const formatProduitSchema = new Schema(
  {
    produit_id: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, enum: TYPES_FORMAT, required: true },
    libelle: { type: String, required: true, trim: true },
    libelle_normalise: { type: String, required: true },
    reference: { type: String, default: null, trim: true, uppercase: true },
    /** Quantité en unité de base du produit par unité de format ; 1 pour le vrac et l'unité. */
    contenance: { type: Schema.Types.Decimal128, required: true },
    prix_vente: { type: Schema.Types.Decimal128, default: null },
    emballage_produit_id: { type: Schema.Types.ObjectId, default: null },
    est_format_origine: { type: Boolean, default: false },
    publie: { type: Boolean, default: false },
    actif: { type: Boolean, default: true },
    /** Renseigné au premier mouvement : fige type, contenance et produit. */
    premier_mouvement_at: { type: Date, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
);

formatProduitSchema.index({ produit_id: 1, libelle_normalise: 1 }, { unique: true });
formatProduitSchema.index({ reference: 1 }, { unique: true, partialFilterExpression: { reference: { $type: 'string' } } });
formatProduitSchema.index({ produit_id: 1 }, { unique: true, partialFilterExpression: { type: 'vrac' }, name: 'un_vrac_par_produit' });
formatProduitSchema.index({ produit_id: 1 }, { unique: true, partialFilterExpression: { est_format_origine: true }, name: 'un_format_origine_par_produit' });
