import { model, type Types } from 'mongoose';

import { formatProduitSchema, type TypeFormat } from '../schemas/formatProduitSchema.js';

export interface DocumentFormatProduit {
  _id: Types.ObjectId;
  produit_id: Types.ObjectId;
  type: TypeFormat;
  libelle: string;
  libelle_normalise: string;
  reference: string | null;
  contenance: Types.Decimal128;
  prix_vente: Types.Decimal128 | null;
  emballage_produit_id: Types.ObjectId | null;
  est_format_origine: boolean;
  publie: boolean;
  actif: boolean;
  premier_mouvement_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export const FormatProduitModel = model('FormatProduit', formatProduitSchema, 'formats_produits');
