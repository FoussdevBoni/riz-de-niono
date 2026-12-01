import { model, type Types } from 'mongoose';

import { stockSchema } from '../schemas/stockSchema.js';

export interface DocumentStock {
  _id: Types.ObjectId;
  produit_id: Types.ObjectId;
  format_id: Types.ObjectId;
  quantite_presente: Types.Decimal128;
  quantite_reservee: Types.Decimal128;
  quantite_cout_inconnu: Types.Decimal128;
  quantite_cout_provisoire: Types.Decimal128;
  valeur_connue: Types.Decimal128;
  valeur_provisoire: Types.Decimal128;
  version: number;
  created_at: Date;
  updated_at: Date;
}

export const StockModel = model('Stock', stockSchema, 'stocks');
