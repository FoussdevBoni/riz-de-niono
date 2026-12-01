import { Schema } from 'mongoose';

/**
 * Statuts (docs/v2/06 §4) : en_cours (confirmée, réservations faites), en_expedition (en préparation),
 * partiellement_livree, livree, soldee (reliquat annulé), annulee (rien livré).
 */
export const STATUTS_COMMANDE = ['en_cours', 'en_expedition', 'partiellement_livree', 'livree', 'soldee', 'annulee'] as const;
export type StatutCommande = (typeof STATUTS_COMMANDE)[number];

/** Ligne de commande au prix convenu ; cumuls livrés et annulés tenus en transaction. */
const ligneCommandeSchema = new Schema(
  {
    ligne_id: { type: Schema.Types.ObjectId, required: true },
    produit_id: { type: Schema.Types.ObjectId, required: true },
    format_id: { type: Schema.Types.ObjectId, default: null },
    quantite: { type: Schema.Types.Decimal128, required: true },
    prix_unitaire: { type: Schema.Types.Decimal128, required: true },
    quantite_livree: { type: Schema.Types.Decimal128, default: () => '0' },
    quantite_annulee: { type: Schema.Types.Decimal128, default: () => '0' },
  },
  { _id: false },
);

export const commandeClientSchema = new Schema(
  {
    reference: { type: String, default: null },
    client_id: { type: Schema.Types.ObjectId, required: true },
    devis_id: { type: Schema.Types.ObjectId, default: null },
    date_commande: { type: Date, required: true },
    date_livraison_prevue: { type: Date, default: null },
    lieu_livraison: { type: String, default: null, trim: true },
    note: { type: String, default: null, trim: true },
    lignes: { type: [ligneCommandeSchema], default: [] },
    montant_total: { type: Schema.Types.Decimal128, required: true },
    statut: { type: String, enum: STATUTS_COMMANDE, default: 'en_cours', index: true },
    expediee_at: { type: Date, default: null },
    livree_at: { type: Date, default: null },
    livree_par_id: { type: Schema.Types.ObjectId, default: null },
    /** Première vente créée par une livraison (compatibilité V1) ; toutes les ventes : collection livraisons. */
    vente_id: { type: Schema.Types.ObjectId, default: null },
    motif_annulation: { type: String, default: null },
    annulee_at: { type: Date, default: null },
    annulee_par_id: { type: Schema.Types.ObjectId, default: null },
    cle_idempotence: { type: String, default: null },
    schema_version: { type: Number, default: 2 },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
);

commandeClientSchema.index({ client_id: 1, date_commande: -1 });
commandeClientSchema.index({ reference: 1 }, { unique: true, partialFilterExpression: { reference: { $type: 'string' } } });
commandeClientSchema.index({ cle_idempotence: 1 }, { unique: true, partialFilterExpression: { cle_idempotence: { $type: 'string' } } });
commandeClientSchema.index({ devis_id: 1 }, { unique: true, partialFilterExpression: { devis_id: { $type: 'objectId' } } });
