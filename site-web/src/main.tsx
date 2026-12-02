import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { creerApi } from './services/donnees';
import { RoutesSite } from './navigation/RoutesSite';
import type { PageSite } from './types/site';
import './style.css';

const api = creerApi(import.meta.env.VITE_SITE_API_URL || '/api/v1/site');
const amorce = document.getElementById('site-donnees');
const initial: PageSite | null = amorce?.textContent ? JSON.parse(amorce.textContent) : null;
const conteneur = document.getElementById('app');
const app = <QueryClientProvider client={new QueryClient()}>
  <BrowserRouter><RoutesSite api={api} initial={initial} /></BrowserRouter>
</QueryClientProvider>;
if (!conteneur) throw new Error('Conteneur du site introuvable.');
if (initial && conteneur.hasChildNodes()) hydrateRoot(conteneur, app);
else createRoot(conteneur).render(app);
