import { clientHttp } from '../../../api/clientHttp';

export interface ResultatRecherche {
  type: string;
  libelle: string;
  detail?: string;
  lien: string;
}

/** Recherche globale, filtrée par les droits et le périmètre côté serveur. */
export const rechercheService = {
  rechercher: (q: string, signal?: AbortSignal) => clientHttp.get<{ items: ResultatRecherche[] }>('/recherche', { q }, signal),
};
