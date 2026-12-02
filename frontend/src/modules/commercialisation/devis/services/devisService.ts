import { clientHttp, type PageResultats, type ParametresRequete } from '../../../../api/clientHttp';

/** Service des devis (manuels et demandes du site) : /api/v1/devis. */
export const devisService = {
  lister: <T>(parametres: ParametresRequete, signal?: AbortSignal) => clientHttp.get<PageResultats<T>>('/devis', parametres, signal),
  consulter: <T>(id: string, signal?: AbortSignal) => clientHttp.get<T>(`/devis/${id}`, undefined, signal),
  creer: <T>(corps: unknown) => clientHttp.post<T>('/devis', corps),
  modifier: <T>(id: string, corps: unknown) => clientHttp.patch<T>(`/devis/${id}`, corps),
  changerStatut: <T>(id: string, statut: string) => clientHttp.post<T>(`/devis/${id}/statut`, { statut }),
  ajouterNote: <T>(id: string, texte: string) => clientHttp.post<T>(`/devis/${id}/notes`, { texte }),
  convertir: <T>(id: string, corps: unknown) => clientHttp.post<T>(`/devis/${id}/conversion`, corps),
};
