import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadEnv } from 'vite';
import { renderToString } from 'react-dom/server';
import { creerApi, lirePage, pages } from './donnees.js';
import { descriptionPage, Site, titrePage } from './Site.jsx';

const env = { ...loadEnv('production', process.cwd(), ''), ...process.env };
const origine = new URL(env.SITE_URL || 'http://localhost:4173').origin;
const api = (chemin) => creerApi(env.SITE_API_URL || 'http://localhost:3000/api/v1/site', AbortSignal.timeout(20000))(chemin);
const [sitemap, modele] = await Promise.all([api('sitemap'), readFile('dist/index.html', 'utf8')]);
await writeFile('dist/app.html', modele);
const chemins = [...Object.keys(pages), ...sitemap.produits.map((slug) => '/produits/' + slug),
  ...sitemap.actualites.map((slug) => '/actualites/' + slug)];
const echapper = (texte) => String(texte).replace(/[&<>"]/g, (caractere) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[caractere]);
for (const chemin of chemins) {
  const page = await lirePage(new URL(chemin, origine), api);
  if (page.introuvable) continue;
  const titre = echapper(titrePage(page) + ' | ' + (page.entreprise?.nom || 'Riz de Niono'));
  const description = echapper(descriptionPage(page));
  const url = echapper(origine + chemin);
  const contenu = renderToString(<Site page={page} />);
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