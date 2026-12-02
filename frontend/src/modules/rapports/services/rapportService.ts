import { clientHttp } from '../../../api/clientHttp';

export type TypeRapport = 'ventes' | 'achats' | 'depenses' | 'argent' | 'creances' | 'stocks' | 'production' | 'transformation' | 'resultat' | 'site';

export interface ReponseRapport<T> {
  type: TypeRapport;
  du: string;
  au: string;
  activite: string | null;
  donnees: T;
}

/** Rapports (docs/v2/08 §9) : calculs côté serveur, filtrés par droits, période et activité. */
export const rapportService = {
  types: (signal?: AbortSignal) => clientHttp.get<{ items: TypeRapport[] }>('/rapports', undefined, signal),
  lire: <T>(type: TypeRapport, filtres: { du: string; au: string; activite?: string }, signal?: AbortSignal) =>
    clientHttp.get<ReponseRapport<T>>(`/rapports/${type}`, { du: filtres.du, au: filtres.au, activite: filtres.activite || undefined }, signal),
};
