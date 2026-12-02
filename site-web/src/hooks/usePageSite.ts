import { useQuery } from '@tanstack/react-query';
import { lirePage } from '../services/donnees';
import type { ApiSite, PageSite } from '../types/site';

export function usePageSite(pathname: string, search: string, api: ApiSite | undefined, initial: PageSite | null) {
  const url = new URL(pathname + search, 'https://site.invalid');
  return useQuery({
    queryKey: ['page', pathname, search],
    queryFn: ({ signal }) => {
      if (!api) throw new Error('API du site indisponible.');
      return lirePage(url, (chemin, options) => api(chemin, { ...options, signal }));
    },
    enabled: Boolean(api),
    initialData: initial && initial.chemin === (pathname.replace(/\/$/, '') || '/') ? initial : undefined,
    retry: false,
  });
}
