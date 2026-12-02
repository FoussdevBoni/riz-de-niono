import { useEffect, useState } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { creerApi, lirePage } from './donnees.js';
import { descriptionPage, Site, titrePage } from './Site.jsx';

const apiBase = import.meta.env.VITE_SITE_API_URL || '/api/v1/site';
const api = creerApi(apiBase);
const amorce = document.getElementById('site-donnees');
const initial = amorce ? JSON.parse(amorce.textContent) : null;
function Application() {
  const [page, setPage] = useState(initial);
  const [erreur, setErreur] = useState('');
  useEffect(() => {
    const annulation = new AbortController();
    lirePage(new URL(window.location.href), creerApi(apiBase, annulation.signal)).then((page) => {
      if (page.produit?.slug && location.pathname !== '/produits/' + page.produit.slug) {
        location.replace('/produits/' + page.produit.slug);
        return;
      }
      setPage(page);
      document.title = titrePage(page) + ' | ' + (page.entreprise?.nom || 'Riz de Niono');
      document.querySelector('meta[name="description"]')?.setAttribute('content', descriptionPage(page));
    }).catch(() => { if (!annulation.signal.aborted) setErreur('Site momentanément indisponible. Réessayez dans quelques instants.'); });
    return () => annulation.abort();
  }, []);
  return <Site page={page} api={api} erreur={erreur} />;
}
const conteneur = document.getElementById('app');
if (initial && conteneur.hasChildNodes()) hydrateRoot(conteneur, <Application />);
else createRoot(conteneur).render(<Application />);