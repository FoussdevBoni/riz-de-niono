import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadEnv } from 'vite';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { creerApi, lirePage, pages } from './services/donnees';
import { descriptionPage, Site, titrePage } from './pages/Site';

const env = { ...loadEnv('production', process.cwd(), ''), ...process.env };
function urlConfiguration(nom: string): string {
  const valeur = env[nom];
  if (!valeur) throw new Error(`Variable obligatoire pour le build du site : ${nom}.`);
  const url = new URL(valeur);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error(`URL HTTP(S) attendue : ${nom}.`);
  return valeur;
}
const origine = new URL(urlConfiguration('SITE_URL')).origin;
const adresseApi = urlConfiguration('SITE_API_URL');
urlConfiguration('VITE_SITE_API_URL');
const api: import('./types/site').ApiSite = (chemin, options) => creerApi(adresseApi, AbortSignal.timeout(20000))(chemin, options);
const [sitemap, modele] = await Promise.all([api<{ produits: string[]; actualites: string[] }>('sitemap'), readFile('dist/index.html', 'utf8')]);
if (!sitemap) throw new Error('Sitemap API indisponible.');
await writeFile('dist/app.html', modele);
const chemins = [...Object.keys(pages), ...sitemap.produits.map((slug) => '/produits/' + slug),
  ...sitemap.actualites.map((slug) => '/actualites/' + slug)];
const echapper = (texte: string) => String(texte).replace(/[&<>"]/g, (caractere) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[caractere as '&' | '<' | '>' | '"']);
for (const chemin of chemins) {
  const page = await lirePage(new URL(chemin, origine), api);
  if (page.indisponible) throw new Error(`API indisponible pendant le pré-rendu de ${chemin}.`);
  if (page.introuvable) continue;
  const titre = echapper(titrePage(page) + ' | ' + (page.entreprise?.nom || 'Riz de Niono'));
  const description = echapper(descriptionPage(page));
  const url = echapper(origine + chemin);
  const contenu = renderToString(<QueryClientProvider client={new QueryClient()}><StaticRouter location={chemin}><Site page={page} /></StaticRouter></QueryClientProvider>);
  const donnees = JSON.stringify(page).replace(/</g, '\\u003c');
  const html = modele.replace(/<title>.*?<\/title>/, () => `<title>${titre}</title><meta name="description" content="${description}"><link rel="canonical" href="${url}"><meta property="og:title" content="${titre}"><meta property="og:description" content="${description}">`)
    .replace('<div id="app"></div>', () => `<div id="app">${contenu}</div><script id="site-donnees" type="application/json">${donnees}</script>`);
  const dossier = join('dist', chemin.slice(1));
  await mkdir(dossier, { recursive: true });
  await writeFile(join(dossier, 'index.html'), html);
}
await writeFile('dist/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  chemins.map((chemin) => '<url><loc>' + echapper(origine + chemin) + '</loc></url>').join('') + '</urlset>');
await writeFile('dist/robots.txt', 'User-agent: *\nAllow: /\nSitemap: ' + origine + '/sitemap.xml\n');