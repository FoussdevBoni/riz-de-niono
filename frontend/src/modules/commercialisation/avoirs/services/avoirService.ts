import { clientHttp, type PageResultats, type ParametresRequete } from '../../../../api/clientHttp';

/** Service des avoirs clients : /api/v1/avoirs. */
export const avoirService = {
  lister: <T>(parametres: ParametresRequete, signal?: AbortSignal) => clientHttp.get<PageResultats<T>>('/avoirs', parametres, signal),
  consulter: <T>(id: string, signal?: AbortSignal) => clientHttp.get<T>(`/avoirs/${id}`, undefined, signal),
  creer: (corps: { client_id: string; montant: string; motif: string }) => clientHttp.post('/avoirs', corps),
  utiliser: (id: string, corps: { vente_id: string; montant: string }) => clientHttp.post(`/avoirs/${id}/utilisations`, corps),
  rembourser: (id: string, corps: { mode: string; montant: string }) => clientHttp.post(`/avoirs/${id}/remboursements`, corps),
  annulerMouvement: (id: string, mouvementId: string) => clientHttp.post(`/avoirs/${id}/mouvements/${mouvementId}/annulation`),
  annuler: (id: string, motif: string) => clientHttp.post(`/avoirs/${id}/annulation`, { motif }),
};
