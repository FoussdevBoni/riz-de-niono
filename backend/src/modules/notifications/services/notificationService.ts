import { model, Schema, Types } from 'mongoose';

import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import type { ContexteSession } from '../../authentification/services/authentificationService.js';
import { RoleModel } from '../../roles/models/roleModel.js';
import type { CodeModule } from '../../roles/services/roleService.js';
import { UtilisateurModel } from '../../utilisateurs/models/utilisateurModel.js';
import type { Activite } from '../../utilisateurs/services/utilisateurService.js';

/**
 * Notifications internes (docs/v2/08 §4) : destinataires résolus à la création parmi les utilisateurs actifs
 * qui ont la permission du module concerné ET le périmètre couvrant le document (activité, opérations générales).
 * Une clé de dédoublonnage empêche de notifier deux fois le même événement.
 */
const NotificationModel = model(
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

interface DocumentNotification {
  _id: Types.ObjectId;
  type: string;
  module: string;
  lien: string;
  libelle: string;
  lu_par: Types.ObjectId[];
  created_at: Date;
}

export interface NotificationPublique {
  _id: string;
  type: string;
  lien: string;
  libelle: string;
  date: Date;
  lu: boolean;
}

export interface EvenementNotification {
  type: string;
  /** Événement unique (« devis:DEV-2026-00012 ») : une seule notification. */
  cle: string;
  libelle: string;
  /** Adresse de l'interface de gestion. */
  lien: string;
  module: CodeModule;
  /** Périmètre du document : activité exigée, ou « general » pour les opérations sans activité. */
  activite?: Activite | 'general' | null;
}

export const notificationService = {
  async notifier(evenement: EvenementNotification): Promise<void> {
    const roles = await RoleModel.find({ actif: true, permissions: { $elemMatch: { module: evenement.module, action: 'consultation' } } }, { _id: 1 }).lean();
    if (!roles.length) return;
    const filtre: Record<string, unknown> = { actif: true, role_id: { $in: roles.map((role) => role._id) } };
    if (evenement.activite === 'general') filtre.perimetre_general = true;
    else if (evenement.activite) filtre.activites = evenement.activite;
    const utilisateurs = await UtilisateurModel.find(filtre, { _id: 1 }).lean();
    if (!utilisateurs.length) return;
    try {
      await NotificationModel.updateOne(
        { cle_dedoublonnage: evenement.cle },
        { $setOnInsert: { type: evenement.type, module: evenement.module, lien: evenement.lien, libelle: evenement.libelle, destinataires: utilisateurs.map((u) => u._id) } },
        { upsert: true },
      );
    } catch (cause) {
      if ((cause as { code?: number }).code !== 11000) throw cause;
    }
  },

  /** Notifications reçues, limitées aux modules que l'utilisateur consulte encore. */
  async lister(contexte: ContexteSession, nonLuesSeulement = false): Promise<{ items: NotificationPublique[]; non_lues: number }> {
    const modules = [...new Set(contexte.permissions.filter((p) => p.action === 'consultation').map((p) => p.module))];
    const utilisateur = new Types.ObjectId(contexte.utilisateur_id!);
    const filtre: Record<string, unknown> = { destinataires: utilisateur, module: { $in: modules } };
    const [documents, nonLues] = await Promise.all([
      NotificationModel.find(nonLuesSeulement ? { ...filtre, lu_par: { $ne: utilisateur } } : filtre).sort({ created_at: -1 }).limit(100).lean<DocumentNotification[]>(),
      NotificationModel.countDocuments({ ...filtre, lu_par: { $ne: utilisateur } }),
    ]);
    return {
      items: documents.map((document) => ({
        _id: String(document._id),
        type: document.type,
        lien: document.lien,
        libelle: document.libelle,
        date: document.created_at,
        lu: document.lu_par.some((id) => String(id) === contexte.utilisateur_id),
      })),
      non_lues: nonLues,
    };
  },

  async marquerLue(contexte: ContexteSession, id: string): Promise<void> {
    const resultat = await NotificationModel.updateOne({ _id: id, destinataires: contexte.utilisateur_id }, { $addToSet: { lu_par: contexte.utilisateur_id } });
    if (resultat.matchedCount === 0) throw erreurs.ressourceIntrouvable('Notification introuvable.');
  },

  async toutMarquerLu(contexte: ContexteSession): Promise<void> {
    await NotificationModel.updateMany({ destinataires: contexte.utilisateur_id }, { $addToSet: { lu_par: contexte.utilisateur_id } });
  },
};
