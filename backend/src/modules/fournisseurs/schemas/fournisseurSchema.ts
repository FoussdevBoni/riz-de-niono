import { Schema } from 'mongoose';

/** Fiche fournisseur (docs/v2/06 §2) : mêmes outils de recherche et de rapprochement que les clients. */
export const fournisseurSchema = new Schema(
  {
    nom: { type: String, required: true, trim: true },
    nom_normalise: { type: String, default: null },
    type: { type: String, enum: ['particulier', 'entreprise'], default: 'entreprise' },
    entreprise: { type: String, default: null, trim: true },
    telephone: { type: String, default: null, trim: true },
    telephone_normalise: { type: String, default: null },
    email: { type: String, default: null, trim: true, lowercase: true },
    adresse: { type: String, default: null, trim: true },
    ville: { type: String, default: null, trim: true },
    notes: { type: String, default: null, trim: true },
    origine: { type: String, enum: ['manuel', 'site', 'migration'], default: 'manuel' },
    actif: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
);

fournisseurSchema.index({ nom: 1 });
fournisseurSchema.index({ nom_normalise: 1 });
fournisseurSchema.index({ telephone_normalise: 1 });
