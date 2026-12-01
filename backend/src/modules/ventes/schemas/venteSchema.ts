import { Schema } from 'mongoose';

import { champsOperationValidable } from '../../../database/operationValidableSchema.js';

/** Activités qui vendent : production (ventes directes de récolte) et commercialisation. */
export const ACTIVITES_VENTE = ['production', 'commercialisation'] as const;
export type ActiviteVente = (typeof ACTIVITES_VENTE)[number];

/** Ligne vendue avec le prix appliqué à cette vente, conservé même si le catalogue change. */
const ligneVenteSchema = new Schema(
  {
    ligne_id: { type: Schema.Types.ObjectId, required: true },
    produit_id: { type: Schema.Types.ObjectId, required: true },
    /** Format de vente (sac, vrac…) ; null pour les ventes antérieures (format d'origine). */
    format_id: { type: Schema.Types.ObjectId, default: null },
    quantite: { type: Schema.Types.Decimal128, required: true },
    prix_unitaire: { type: Schema.Types.Decimal128, required: true },
    /** Cumul des retours validés sur cette ligne, tenu dans la transaction de chaque retour. */
    quantite_retournee: { type: Schema.Types.Decimal128, required: true, default: () => '0' },
  },
  { _id: false },
);

export const venteSchema = new Schema(
  {
    client_id: { type: Schema.Types.ObjectId, required: true },
    /** Commande d'origine ; null pour une vente directe. */
    commande_id: { type: Schema.Types.ObjectId, default: null },
    /** Livraison d'origine : une vente par livraison (docs/v2/06 §5). */
    livraison_id: { type: Schema.Types.ObjectId, default: null },
    reference: { type: String, default: null },
    cle_idempotence: { type: String, default: null },
    activite: { type: String, enum: ACTIVITES_VENTE, required: true },
    date_vente: { type: Date, required: true },
    lignes: { type: [ligneVenteSchema], default: [] },
    montant_total: { type: Schema.Types.Decimal128, required: true },
    /** Somme des encaissements validés. */
    montant_encaisse: { type: Schema.Types.Decimal128, required: true, default: () => '0' },
    /** Montant des retours validés, au prix de la vente. */
    montant_retours: { type: Schema.Types.Decimal128, required: true, default: () => '0' },
    /** Trop-perçu transformé en avoir (ou remboursé) après un retour : il n'est plus dû au client par la vente. */
    montant_avoirs_emis: { type: Schema.Types.Decimal128, default: () => '0' },
    ...champsOperationValidable,
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
);

// Une livraison ne produit qu'une vente ; une commande peut en produire plusieurs (livraisons partielles).
venteSchema.index({ livraison_id: 1 }, { unique: true, partialFilterExpression: { livraison_id: { $type: 'objectId' } } });
venteSchema.index({ commande_id: 1 });
venteSchema.index({ cle_idempotence: 1 }, { unique: true, partialFilterExpression: { cle_idempotence: { $type: 'string' } } });
venteSchema.index({ client_id: 1, date_vente: -1 });
venteSchema.index({ activite: 1, date_vente: -1 });
