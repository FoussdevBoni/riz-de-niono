import { model, Schema, type Types } from 'mongoose';

/** Livraison (docs/v2/06 §5) : une vente validée par livraison ; annulable par contre-écritures. */
export const STATUTS_LIVRAISON = ['validee', 'annulee'] as const;
export type StatutLivraison = (typeof STATUTS_LIVRAISON)[number];

const ligneLivraisonSchema = new Schema(
  {
    ligne_commande_id: { type: Schema.Types.ObjectId, required: true },
    produit_id: { type: Schema.Types.ObjectId, required: true },
    format_id: { type: Schema.Types.ObjectId, required: true },
    quantite: { type: Schema.Types.Decimal128, required: true },
    prix_unitaire: { type: Schema.Types.Decimal128, required: true },
    /** Réservations consommées par cette ligne, rétablies à l'annulation. */
    reservations: { type: [{ _id: false, reservation_id: Schema.Types.ObjectId, quantite: Schema.Types.Decimal128 }], default: [] },
  },
  { _id: false },
);

export const livraisonSchema = new Schema(
  {
    reference: { type: String, required: true },
    commande_id: { type: Schema.Types.ObjectId, required: true, index: true },
    client_id: { type: Schema.Types.ObjectId, required: true },
    date_livraison: { type: Date, required: true },
    lignes: { type: [ligneLivraisonSchema], default: [] },
    montant: { type: Schema.Types.Decimal128, required: true },
    vente_id: { type: Schema.Types.ObjectId, required: true },
    statut: { type: String, enum: STATUTS_LIVRAISON, default: 'validee' },
    cle_idempotence: { type: String, default: null },
    validated_by_id: { type: Schema.Types.ObjectId, default: null },
    motif_annulation: { type: String, default: null },
    annulee_at: { type: Date, default: null },
    annulee_par_id: { type: Schema.Types.ObjectId, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
);

livraisonSchema.index({ reference: 1 }, { unique: true });
livraisonSchema.index({ cle_idempotence: 1 }, { unique: true, partialFilterExpression: { cle_idempotence: { $type: 'string' } } });

export interface DocumentLigneLivraison {
  ligne_commande_id: Types.ObjectId;
  produit_id: Types.ObjectId;
  format_id: Types.ObjectId;
  quantite: Types.Decimal128;
  prix_unitaire: Types.Decimal128;
  reservations: { reservation_id: Types.ObjectId; quantite: Types.Decimal128 }[];
}

export interface DocumentLivraison {
  _id: Types.ObjectId;
  reference: string;
  commande_id: Types.ObjectId;
  client_id: Types.ObjectId;
  date_livraison: Date;
  lignes: DocumentLigneLivraison[];
  montant: Types.Decimal128;
  vente_id: Types.ObjectId;
  statut: StatutLivraison;
  cle_idempotence: string | null;
  validated_by_id: Types.ObjectId | null;
  motif_annulation: string | null;
  annulee_at: Date | null;
  annulee_par_id: Types.ObjectId | null;
  created_at: Date;
  updated_at: Date;
}

export const LivraisonModel = model('Livraison', livraisonSchema, 'livraisons');
