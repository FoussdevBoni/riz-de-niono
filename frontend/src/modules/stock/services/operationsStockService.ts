import { clientHttp, type PageResultats } from '../../../api/clientHttp';

/** Stock de départ (/stock/initial) et mises en sacs (/stock/conditionnements). */
export type OperationStock = 'initial' | 'conditionnements';

export const operationsStockService = {
  lister: <T>(type: OperationStock, signal?: AbortSignal) => clientHttp.get<PageResultats<T>>(`/stock/${type}`, { taille_page: 50 }, signal),
  creer: (type: OperationStock, corps: unknown, cleIdempotence: string) => clientHttp.post(`/stock/${type}`, corps, { 'Idempotency-Key': cleIdempotence }),
  annulerConditionnement: (id: string, motif: string) => clientHttp.post(`/stock/conditionnements/${id}/annulation`, { motif }),
};
