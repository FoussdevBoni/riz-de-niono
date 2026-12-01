import { model, Schema, type Types } from 'mongoose';

/** Mise en sacs, vidage ou changement de format (docs/v2/03 §7). Même produit uniquement. */
export const TYPES_CONDITIONNEMENT = ['mise_en_sacs', 'vidage', 'changement_format'] as const;
export type TypeConditionnement = (typeof TYPES_CONDITIONNEMENT)[number];

const quantiteFormat = { _id: false, format_id: { type: Schema.Types.ObjectId, required: true }, quantite: { type: Schema.Types.Decimal128, required: true } };

export const conditionnementSchema = new Schema(
  {
    reference: { type: String, required: true },
    type: { type: String, enum: TYPES_CONDITIONNEMENT, required: true },
    produit_id: { type: Schema.Types.ObjectId, required: true, index: true },
    date: { type: Date, required: true },
    source: quantiteFormat,
    destinations: { type: [quantiteFormat], default: [] },
    perte_base: { type: Schema.Types.Decimal128, default: () => '0' },
    motif_perte: { type: String, default: null },
    emballages: { type: [{ _id: false, produit_id: Schema.Types.ObjectId, format_id: Schema.Types.ObjectId, quantite: Schema.Types.Decimal128 }], default: [] },
    frais: { type: Schema.Types.Decimal128, default: () => '0' },
    commande_id: { type: Schema.Types.ObjectId, default: null },
    ligne_commande_id: { type: Schema.Types.ObjectId, default: null },
    origine: { type: new Schema({ type: String, id: Schema.Types.ObjectId }, { _id: false }), default: null },
    note: { type: String, default: null },
    statut: { type: String, enum: ['validee', 'annulee'], default: 'validee' },
    cle_idempotence: { type: String, default: null },
    created_by_id: { type: Schema.Types.ObjectId, default: null },
    motif_annulation: { type: String, default: null },
    annulee_at: { type: Date, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
);
conditionnementSchema.index({ cle_idempotence: 1 }, { unique: true, partialFilterExpression: { cle_idempotence: { $type: 'string' } } });

export interface DocumentConditionnement {
  _id: Types.ObjectId;
  reference: string;
  type: TypeConditionnement;
  produit_id: Types.ObjectId;
  date: Date;
  source: { format_id: Types.ObjectId; quantite: Types.Decimal128 };
  destinations: { format_id: Types.ObjectId; quantite: Types.Decimal128 }[];
  perte_base: Types.Decimal128;
  motif_perte: string | null;
  emballages: { produit_id: Types.ObjectId; format_id: Types.ObjectId; quantite: Types.Decimal128 }[];
  frais: Types.Decimal128;
  commande_id: Types.ObjectId | null;
  ligne_commande_id: Types.ObjectId | null;
  origine: { type: string; id: Types.ObjectId } | null;
  note: string | null;
  statut: 'validee' | 'annulee';
  cle_idempotence: string | null;
  created_by_id: Types.ObjectId | null;
  motif_annulation: string | null;
  annulee_at: Date | null;
  created_at: Date;
}

export const ConditionnementModel = model('Conditionnement', conditionnementSchema, 'conditionnements');
