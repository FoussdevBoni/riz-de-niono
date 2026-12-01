import { Schema } from 'mongoose';

export const TYPES_TIERS = ['particulier', 'entreprise'] as const;
export const ORIGINES_TIERS = ['manuel', 'site', 'migration'] as const;

/** Fiche client (docs/v2/06 §2) : téléphone normalisé et e-mail pour la recherche et le rapprochement. */
export const clientSchema = new Schema(
  {
    nom: { type: String, required: true, trim: true },
    nom_normalise: { type: String, default: null },
    type: { type: String, enum: TYPES_TIERS, default: 'particulier' },
    entreprise: { type: String, default: null, trim: true },
    telephone: { type: String, default: null, trim: true },
    telephone_normalise: { type: String, default: null },
    email: { type: String, default: null, trim: true, lowercase: true },
    adresse: { type: String, default: null, trim: true },
    ville: { type: String, default: null, trim: true },
    notes: { type: String, default: null, trim: true },
    origine: { type: String, enum: ORIGINES_TIERS, default: 'manuel' },
    actif: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
);

clientSchema.index({ nom: 1 });
clientSchema.index({ nom_normalise: 1 });
clientSchema.index({ telephone_normalise: 1 });
clientSchema.index({ email: 1 });
