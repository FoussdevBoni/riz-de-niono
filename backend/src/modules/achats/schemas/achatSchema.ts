import { Schema } from 'mongoose';

import { champsOperationValidable } from '../../../database/operationValidableSchema.js';
import { ACTIVITES } from '../../utilisateurs/schemas/utilisateurSchema.js';

/** Statut de réception : en_cours dès la validation d'un achat d'articles stockables, puis recu. */
export const STATUTS_RECEPTION = ['en_cours', 'partiel', 'recu'] as const;
export type StatutReception = (typeof STATUTS_RECEPTION)[number];

/** Ligne d'achat : article référencé (produit_id) ou service saisi avec un libellé seul. */
const ligneAchatSchema = new Schema(
  {
    ligne_id: { type: Schema.Types.ObjectId, required: true },
    libelle: { type: String, required: true, trim: true },
    produit_id: { type: Schema.Types.ObjectId, default: null },
    /** Format reçu (sac, vrac…) ; format d'origine si absent. */
    format_id: { type: Schema.Types.ObjectId, default: null },
    quantite: { type: Schema.Types.Decimal128, required: true },
    prix_unitaire: { type: Schema.Types.Decimal128, required: true },
    quantite_recue: { type: Schema.Types.Decimal128, default: () => '0' },
    quantite_retournee: { type: Schema.Types.Decimal128, default: () => '0' },
  },
  { _id: false },
);

export const achatSchema = new Schema(
  {
    activite: { type: String, enum: [...ACTIVITES, null], default: null },
    fournisseur_id: { type: Schema.Types.ObjectId, required: true },
    date_achat: { type: Date, required: true },
    site_id: { type: Schema.Types.ObjectId, default: null },
    campagne_id: { type: Schema.Types.ObjectId, default: null },
    unite_transformation_id: { type: Schema.Types.ObjectId, default: null },
    lignes: { type: [ligneAchatSchema], default: [] },
    /** Somme des lignes (quantité × prix unitaire), en FCFA, recalculée à chaque saisie. */
    montant_total: { type: Schema.Types.Decimal128, required: true },
    /** Somme des règlements validés, tenue par le service Achats dans la transaction du règlement. */
    montant_regle: { type: Schema.Types.Decimal128, required: true, default: () => '0' },
    /** null : achat non validé, ou sans article stockable (services seuls). */
    statut_reception: { type: String, enum: STATUTS_RECEPTION, default: null },
    recu_at: { type: Date, default: null },
    recu_par_id: { type: Schema.Types.ObjectId, default: null },
    date_reception_prevue: { type: Date, default: null },
    date_paiement_prevue: { type: Date, default: null },
    /** Réceptions successives (docs/v2/06 §9) et retours au fournisseur (§10). */
    receptions: {
      type: [{ _id: false, reception_id: Schema.Types.ObjectId, date: Date, cle_idempotence: String, par_id: Schema.Types.ObjectId, lignes: [{ _id: false, ligne_id: Schema.Types.ObjectId, quantite: Schema.Types.Decimal128 }] }],
      default: [],
    },
    retours: {
      type: [
        {
          _id: false,
          retour_id: Schema.Types.ObjectId,
          cle_idempotence: String,
          traitement: { type: String, enum: ['aucun', 'avoir', 'remboursement'] },
          avoir: Schema.Types.Decimal128,
          avoir_utilise: Schema.Types.Decimal128,
          date: Date,
          motif: String,
          montant: Schema.Types.Decimal128,
          lignes: [{ _id: false, ligne_id: Schema.Types.ObjectId, quantite: Schema.Types.Decimal128 }],
          remboursement: { _id: false, montant: Schema.Types.Decimal128, mode: String, date: Date },
          annule: { type: Boolean, default: false },
          annule_at: Date,
          motif_annulation: String,
        },
      ],
      default: [],
    },
    montant_avoirs_utilises: { type: Schema.Types.Decimal128, default: () => '0' },
    avoirs_utilises: { type: [{
      _id: false, utilisation_id: Schema.Types.ObjectId, achat_source_id: Schema.Types.ObjectId,
      retour_id: Schema.Types.ObjectId, cle: String, montant: Schema.Types.Decimal128, date: Date,
      annule_at: Date, motif_annulation: String,
    }], default: [] },
    montant_recupere: { type: Schema.Types.Decimal128, default: () => '0' },
    montant_retours: { type: Schema.Types.Decimal128, default: () => '0' },
    empreinte_creation: { type: String },
    cle_idempotence: { type: String, default: null },
    ...champsOperationValidable,
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
);

achatSchema.index({ activite: 1, date_achat: -1 });
achatSchema.index({ fournisseur_id: 1, date_achat: -1 });
achatSchema.index({ site_id: 1 }, { sparse: true });

achatSchema.index({ cle_idempotence: 1 }, { unique: true, partialFilterExpression: { cle_idempotence: { $type: 'string' } } });
