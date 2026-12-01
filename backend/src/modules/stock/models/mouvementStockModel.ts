import { model, type Types } from 'mongoose';

import { mouvementStockSchema, type SensMouvement, type StatutCout, type TypeOrigine } from '../schemas/mouvementStockSchema.js';

export interface DocumentMouvementStock {
  _id: Types.ObjectId;
  produit_id: Types.ObjectId;
  format_id: Types.ObjectId;
  sens: SensMouvement;
  quantite: Types.Decimal128;
  contenance_appliquee: Types.Decimal128;
  quantite_base: Types.Decimal128;
  statut_cout: StatutCout;
  valeur: Types.Decimal128;
  valeur_provisoire: Types.Decimal128;
  quantite_cout_inconnu: Types.Decimal128;
  quantite_cout_provisoire: Types.Decimal128;
  reservation_id: Types.ObjectId | null;
  date_mouvement: Date;
  origine_type: TypeOrigine;
  origine_id: Types.ObjectId;
  ligne_id: Types.ObjectId | null;
  cle_mouvement: string;
  annule_mouvement_id: Types.ObjectId | null;
  motif: string | null;
  utilisateur_id: Types.ObjectId | null;
  created_at: Date;
}

export const MouvementStockModel = model('MouvementStock', mouvementStockSchema, 'mouvements_stock');
