import { Route, Routes, useLocation } from 'react-router';
import { useEffect } from 'react';
import { Site, descriptionPage, titrePage } from '../pages/Site';
import { usePageSite } from '../hooks/usePageSite';
import { pages } from '../services/donnees';
import type { ApiSite, PageSite } from '../types/site';

export function RoutesSite({ api, initial }: { api?: ApiSite; initial: PageSite | null }) {
  const element = <PageCourante api={api} initial={initial} />;
  return <Routes>
    {Object.keys(pages).map((chemin) => <Route key={chemin} path={chemin} element={element} />)}
    <Route path="/produits/:slug" element={element} />
    <Route path="/actualites/:slug" element={element} />
    <Route path="*" element={element} />
  </Routes>;
}

function PageCourante({ api, initial }: { api?: ApiSite; initial: PageSite | null }) {
  const { pathname, search } = useLocation();
  const { data: page = null, isError } = usePageSite(pathname, search, api, initial);
  useEffect(() => {
    if (!page) return;
    document.title = titrePage(page) + ' | ' + (page.entreprise?.nom || 'Riz de Niono');
    document.querySelector('meta[name="description"]')?.setAttribute('content', descriptionPage(page));
    if (page.produit?.slug && pathname.replace(/\/$/, '') !== '/produits/' + page.produit.slug) {
      window.location.replace('/produits/' + page.produit.slug);
    }
  }, [page, pathname]);
  return <Site key={pathname + search} page={page} api={api} erreur={isError ? 'Site momentanément indisponible. Réessayez dans quelques instants.' : undefined} />;
}
