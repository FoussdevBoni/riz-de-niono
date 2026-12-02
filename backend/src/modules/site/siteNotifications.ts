import { model, Schema, type Types } from 'mongoose';
import { Router } from 'express';

import { erreurs } from '../../http/erreurs/erreurApplication.js';
import { lireSession, verificationSessionMiddleware } from '../../http/middlewares/verificationSessionMiddleware.js';
import { lireIdentifiant } from '../../http/validation/validationRequete.js';
import { RoleModel } from '../roles/models/roleModel.js';
import { UtilisateurModel } from '../utilisateurs/models/utilisateurModel.js';

const NotificationModel = model('Notification', new Schema({
  cle_dedoublonnage: { type: String, unique: true, required: true },
  type: { type: String, required: true },
  lien: { type: String, required: true },
  libelle: { type: String, required: true },
  destinataires: { type: [Schema.Types.ObjectId], index: true },
  lu_par: { type: [Schema.Types.ObjectId], default: [] },
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false }), 'notifications');

interface Notification {
  _id: Types.ObjectId;
  type: string;
  lien: string;
  libelle: string;
  lu_par: Types.ObjectId[];
  created_at: Date;
}

export async function signalerSite(type: 'devis' | 'contact' | 'collaboration', reference: string, lien: string) {
  const module = type === 'devis' ? 'devis' : 'messages_site';
  const roles = await RoleModel.find({ actif: true, permissions: { $elemMatch: { module, action: 'consultation' } } }, { _id: 1 }).lean();
  const utilisateurs = await UtilisateurModel.find({
    actif: true, role_id: { $in: roles.map((role) => role._id) },
    ...(type === 'devis' ? { activites: 'commercialisation' } : { perimetre_general: true }),
  }, { _id: 1 }).lean();
  if (!utilisateurs.length) return;
  const cle = type + ':' + reference;
  const libelle = (type === 'devis' ? 'Nouvelle demande de devis' : type === 'collaboration' ? 'Nouvelle collaboration' : 'Nouveau message du site') + ' · ' + reference;
  try {
    await NotificationModel.updateOne({ cle_dedoublonnage: cle }, {
      $setOnInsert: { type, lien, libelle, destinataires: utilisateurs.map((utilisateur) => utilisateur._id) },
    }, { upsert: true });
  } catch (cause) {
    if ((cause as { code?: number }).code !== 11000) throw cause;
  }
}

export const notificationsRoutes = Router();
notificationsRoutes.use(verificationSessionMiddleware);
notificationsRoutes.get('/', async (_req, res) => {
  const contexte = lireSession(res);
  const types: string[] = [];
  if (contexte.activites.includes('commercialisation') && contexte.permissions.some((p) => p.module === 'devis' && p.action === 'consultation')) types.push('devis');
  if (contexte.perimetre_general && contexte.permissions.some((p) => p.module === 'messages_site' && p.action === 'consultation')) types.push('contact', 'collaboration');
  const documents = await NotificationModel.find({ destinataires: contexte.utilisateur_id, type: { $in: types } })
    .sort({ created_at: -1 }).limit(100).lean<Notification[]>();
  res.json({ items: documents.map((document) => ({
    _id: String(document._id), type: document.type, lien: document.lien, libelle: document.libelle, date: document.created_at,
    lu: document.lu_par.some((id) => String(id) === contexte.utilisateur_id),
  })) });
});
notificationsRoutes.post('/:id/lecture', async (req, res) => {
  const utilisateur = lireSession(res).utilisateur_id;
  const resultat = await NotificationModel.updateOne({ _id: lireIdentifiant(req.params.id), destinataires: utilisateur }, { $addToSet: { lu_par: utilisateur } });
  if (resultat.matchedCount === 0) throw erreurs.ressourceIntrouvable('Notification introuvable.');
  res.status(204).end();
});