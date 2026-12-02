import { clientHttp } from '../../../api/clientHttp';

export interface NotificationInterne {
  _id: string;
  type: string;
  lien: string;
  libelle: string;
  date: string;
  lu: boolean;
}

/** Prévient le compteur de l'en-tête qu'une lecture a eu lieu. */
export const EVENEMENT_NOTIFICATIONS_LUES = 'notifications:lues';

/** Notifications internes de l'utilisateur connecté (filtrées par droits côté serveur). */
export const notificationService = {
  lister: (nonLues = false, signal?: AbortSignal) =>
    clientHttp.get<{ items: NotificationInterne[]; non_lues: number }>('/notifications', nonLues ? { non_lues: 'true' } : undefined, signal),
  marquerLue: (id: string) => clientHttp.post(`/notifications/${id}/lecture`),
  toutMarquerLu: () => clientHttp.post('/notifications/lecture'),
};
