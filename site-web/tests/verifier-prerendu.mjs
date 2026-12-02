import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';

const produit = { id: 'riz', slug: 'riz', nom: 'Riz de test', affichage_prix: 'sur_demande' };
const reponses = {
  '/sitemap': { produits: [produit.slug], actualites: [] },
  '/parametres': { nom: 'Riz de Niono' },
  '/produits': { items: [produit], categories: [] },
  '/produits/riz': produit,
  '/actualites': { items: [] },
};
const serveur = createServer((requete, reponse) => {
  const { pathname } = new URL(requete.url, 'http://localhost');
  const contenu = reponses[pathname] ?? (pathname.startsWith('/pages/') ? { titre: 'Contenu de test' } : null);
  reponse.writeHead(contenu ? 200 : 404, { 'Content-Type': 'application/json' });
  reponse.end(JSON.stringify(contenu));
});

try {
  serveur.listen(0, '127.0.0.1');
  await once(serveur, 'listening');
  const api = 'http://127.0.0.1:' + serveur.address().port;
  const compilation = spawn(process.execPath, [process.env.npm_execpath, 'run', 'build'], {
    stdio: 'inherit',
    env: { ...process.env, SITE_URL: 'https://riz.example.test', SITE_API_URL: api, VITE_SITE_API_URL: api },
  });
  const [code] = await once(compilation, 'exit');
  assert.equal(code, 0);
  const fiche = await readFile('dist/produits/riz/index.html', 'utf8');
  assert.match(fiche, /<h1>Riz de test<\/h1>/);
  assert.match(fiche, /id="site-donnees"/);
  const sitemap = await readFile('dist/sitemap.xml', 'utf8');
  assert.match(sitemap, /https:\/\/riz\.example\.test\/produits\/riz/);
} finally {
  serveur.close();
}

