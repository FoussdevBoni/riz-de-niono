import { model, type Types } from 'mongoose';

import { stockInitialSchema } from '../schemas/stockInitialSchema.js';

export interface DocumentStockInitial {
  _id: Types.ObjectId;
  reference: string;
  date: Date;
  lignes: { ligne_id: Types.ObjectId; produit_id: Types.ObjectId; format_id: Types.ObjectId; quantite: Types.Decimal128; cout_unitaire: Types.Decimal128 | null }[];
  note: string | null;
  created_at: Date;
}

export const StockInitialModel = model('StockInitial', stockInitialSchema, 'stocks_initiaux');
