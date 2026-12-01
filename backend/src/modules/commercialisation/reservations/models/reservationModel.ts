import { model, type Types } from 'mongoose';

import { reservationSchema, type StatutReservation } from '../schemas/reservationSchema.js';

export interface DocumentReservation {
  _id: Types.ObjectId;
  commande_id: Types.ObjectId;
  ligne_commande_id: Types.ObjectId;
  produit_id: Types.ObjectId;
  format_id: Types.ObjectId;
  format_cible_id: Types.ObjectId;
  quantite: Types.Decimal128;
  quantite_consommee: Types.Decimal128;
  quantite_liberee: Types.Decimal128;
  quantite_transferee: Types.Decimal128;
  reservation_origine_id: Types.ObjectId | null;
  statut: StatutReservation;
  created_at: Date;
  updated_at: Date;
}

export const ReservationModel = model('Reservation', reservationSchema, 'reservations');
