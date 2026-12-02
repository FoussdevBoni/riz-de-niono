import { model, Schema, type Types } from 'mongoose';

/** Notification interne : destinataires figés à la création, lecture par utilisateur, clé de dédoublonnage. */
export const NotificationModel = model(
  'Notification',
  new Schema(
    {
      cle_dedoublonnage: { type: String, unique: true, required: true },
      type: { type: String, required: true },
      module: { type: String, required: true },
      lien: { type: String, required: true },
      libelle: { type: String, required: true },
      destinataires: { type: [Schema.Types.ObjectId], index: true },
      lu_par: { type: [Schema.Types.ObjectId], default: [] },
    },
    { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
  ),
  'notifications',
);

export interface DocumentNotification {
  _id: Types.ObjectId;
  type: string;
  module: string;
  lien: string;
  libelle: string;
  lu_par: Types.ObjectId[];
  created_at: Date;
}
