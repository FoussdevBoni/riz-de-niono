import { Schema } from 'mongoose';

/**
 * Réservation d'une quantité de stock pour une ligne de commande (docs/v2/03 « Réservations »).
 * Ni sortie physique ni création de sacs : seul stocks.quantite_reservee change.
 * format_id : stock réellement réservé ; format_cible_id : format demandé (vrac réservé pour des sacs à préparer).
 */
export const STATUTS_RESERVATION = ['active', 'soldee'] as const;
export type StatutReservation = (typeof STATUTS_RESERVATION)[number];

export const reservationSchema = new Schema(
  {
    commande_id: { type: Schema.Types.ObjectId, required: true, index: true },
    ligne_commande_id: { type: Schema.Types.ObjectId, required: true },
    produit_id: { type: Schema.Types.ObjectId, required: true },
    format_id: { type: Schema.Types.ObjectId, required: true },
    format_cible_id: { type: Schema.Types.ObjectId, required: true },
    quantite: { type: Schema.Types.Decimal128, required: true },
    quantite_consommee: { type: Schema.Types.Decimal128, default: () => '0' },
    quantite_liberee: { type: Schema.Types.Decimal128, default: () => '0' },
    quantite_transferee: { type: Schema.Types.Decimal128, default: () => '0' },
    reservation_origine_id: { type: Schema.Types.ObjectId, default: null },
    statut: { type: String, enum: STATUTS_RESERVATION, default: 'active' },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
);

reservationSchema.index({ produit_id: 1, format_id: 1, statut: 1, created_at: -1 });
