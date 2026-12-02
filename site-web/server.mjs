import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { rateLimit, requeteFormulaire } from './soumissions.mjs';
import { cadre, cartes, detailProduit, entete, formulaire, h, navigation, sections, textes } from './pages.mjs';

const api = new URL(process.env.SITE_API_URL ?? 'http://127.0.0.1:3000/api/v1/site/');
if (!api.pathname.endsWith('/')) api.pathname += '/';
const port = Number(process.env.SITE_PORT ?? '4174');
const origine = new URL(process.env.SITE_URL ?? `http://localhost:${port}`).origin;
const adresseEcoute = process.env.SITE_HOST ?? '127.0.0.1';
const assets = new Map(await Promise.all([
  ['/style.css', 'text/css; charset=utf-8'], ['/formulaire.js', 'text/javascript; charset=utf-8'],
].map(async ([path, type]) => [path, { type, contenu: await readFile(new URL(`./public${path}`, import.meta.url)) }])));

class ErreurApi extends Error {
  constructor(statut, message) {
    super(message);
    this.statut = statut;
  }
}

async function demander(chemin, options) {
  const reponse = await fetch(new URL(chemin, api), { ...options, signal: AbortSignal.timeout(12_000) });
  const resultat = await reponse.json();
  if (!reponse.ok) throw new ErreurApi(reponse.status, resultat.erreur?.message ?? 'La demande a échoué.');
  return resultat;
}

async function optionnel(chemin) {
  try { return await demander(chemin); }
  catch (cause) {
    if (cause instanceof ErreurApi && cause.statut === 404) return null;
    throw cause;
  }
}

function repondre(res, statut, type, contenu, head = false) {
  res.writeHead(statut, {
    'Content-Type': type,
    'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; img-src 'self' https://res.cloudinary.com",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cache-Control': type.startsWith('text/html') ? 'no-store' : 'public, max-age=600',
  });
  res.end(head ? undefined : contenu);
}
const types = new Set(['devis', 'contact', 'collaboration']);

async function soumettre(req, type) {
  if (req.headers.origin && req.headers.origin !== origine) throw new ErreurApi(403, 'Origine du formulaire invalide.');
  await rateLimit(req, type);
  const { cle, ...corps } = await requeteFormulaire(req);
  return demander(type, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': cle }, body: JSON.stringify(corps) });
}

const serveur = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', origine);
  const chemin = url.pathname.replace(/\/$/, '') || '/';
  const head = req.method === 'HEAD';
  if (assets.has(chemin) && (req.method === 'GET' || head)) {
    const { contenu, type } = assets.get(chemin);
    return repondre(res, 200, type, contenu, head);
  }
  try {
    if (![ 'GET', 'HEAD', 'POST' ].includes(req.method)) return repondre(res, 405, 'text/plain', 'Méthode indisponible.');
    if (chemin === '/robots.txt') return repondre(res, 200, 'text/plain', `User-agent: *\nAllow: /\nSitemap: ${origine}/sitemap.xml\n`, head);
    if (chemin === '/sitemap.xml') {
      const [produits, actualites] = await Promise.all([demander('produits'), demander('actualites')]);
      const chemins = [...navigation.map(([lien]) => lien), '/devis', '/collaboration',
        ...produits.items.map(({ slug }) => `/produits/${encodeURIComponent(slug)}`),
        ...actualites.items.map(({ slug }) => `/actualites/${encodeURIComponent(slug)}`)];
      return repondre(res, 200, 'application/xml; charset=utf-8',
        `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${chemins.map((lien) => `<url><loc>${h(origine + lien)}</loc></url>`).join('')}</urlset>`, head);
    }
    const entreprise = await demander('parametres');
    let statut = 200;
    let titre = '';
    let description = '';
    let contenu = '';
    const type = chemin.slice(1);
    if (types.has(type)) {
      const defaut = type === 'contact' ? (await optionnel('pages/contact')) ?? textes.contact
        : { titre: type === 'devis' ? 'Demander un devis' : 'Collaborer avec nous', description: '' };
      ({ titre, description } = defaut);
      let resultat;
      let erreur;
      if (req.method === 'POST') {
        try { resultat = await soumettre(req, type); }
        catch (cause) {
          if (!(cause instanceof ErreurApi) && !cause.statut) throw cause;
          statut = cause.statut;
          erreur = cause.message;
        }
      }
      const produits = type === 'devis' && !resultat ? (await demander('produits')).items : [];
      contenu = entete(titre, description) + sections(defaut) + formulaire(type, entreprise, {
        produits, preselection: url.searchParams.get('produit'), succes: !!resultat,
        message: resultat ? `Envoi reçu. Votre référence est ${resultat.reference}.` : erreur,
      });
    } else if (req.method === 'POST') {
      return repondre(res, 405, 'text/plain', 'Méthode indisponible.');
    } else if (chemin === '/produits') {
      titre = 'Nos produits';
      description = 'Consultez les produits, leurs formats et leur disponibilité.';
      const q = url.searchParams.get('q')?.trim().slice(0, 100) ?? '';
      const filtre = new URLSearchParams(q ? { q } : {});
      const categorie = url.searchParams.get('categorie_id') ?? '';
      if (/^[0-9a-f]{24}$/.test(categorie)) filtre.set('categorie_id', categorie);
      const { items, categories } = await demander(`produits?${filtre}`);
      contenu = entete(titre, description) + `<div class="largeur sections">
<form method="get" class="recherche"><label>Rechercher un produit<input name="q" value="${h(q)}"></label><label>Catégorie<select name="categorie_id"><option value="">Toutes</option>${categories.map((choix) =>
  `<option value="${h(choix.id)}"${choix.id === categorie ? ' selected' : ''}>${h(choix.nom)}</option>`).join('')}</select></label>
<button class="bouton">Rechercher</button></form>
${cartes(items)}</div>`;
    } else if (/^\/produits\/[a-z0-9-]+$/.test(chemin)) {
      const produit = await optionnel(chemin.slice(1));
      if (produit) {
        if (chemin !== `/produits/${produit.slug}`) {
          res.writeHead(301, { Location: `/produits/${produit.slug}` });
          return res.end();
        }
        titre = produit.seo_titre || produit.nom;
        description = produit.seo_description || produit.resume;
        contenu = detailProduit(produit);
      }
    } else if (chemin === '/actualites') {
      titre = 'Actualités';
      description = 'Les dernières publications de Riz de Niono.';
      const { items } = await demander('actualites');
      contenu = entete(titre, description) + `<div class="largeur sections">${items.length
        ? items.map((actu) => `<article class="carte"><h2><a href="/actualites/${encodeURIComponent(actu.slug)}">${h(actu.titre)}</a></h2><p>${h(actu.description)}</p></article>`).join('')
        : '<p>Aucune actualité publiée pour le moment.</p>'}</div>`;
    } else if (/^\/actualites\/[a-z0-9-]+$/.test(chemin)) {
      const actu = await optionnel(chemin.slice(1));
      if (actu) {
        ({ titre, description } = actu);
        contenu = entete(titre, description) + sections(actu);
      }
    } else if (Object.hasOwn(textes, chemin === '/' ? 'accueil' : type)) {
      const cle = chemin === '/' ? 'accueil' : type;
      const page = await optionnel(`pages/${cle}`) ?? textes[cle];
      ({ titre, description } = page);
      contenu = entete(titre, description, chemin === '/') + sections(page);
      if (chemin === '/') {
        const { items } = await demander('produits');
        if (items.length) contenu += `<section class="largeur sections"><h2>Nos produits</h2>${cartes(items.filter((p) => p.mise_en_avant).concat(items.filter((p) => !p.mise_en_avant)).slice(0, 3))}<p><a href="/produits">Voir le catalogue</a></p></section>`;
      }
    }
    if (!contenu) {
      titre = 'Page introuvable';
      statut = 404;
      contenu = entete(titre, 'Cette adresse ne correspond à aucune page.');
    }
    repondre(res, statut, 'text/html; charset=utf-8', cadre({ entreprise, chemin, origine, titre, description, contenu }), head);
  } catch {
    repondre(res, 503, 'text/html; charset=utf-8', cadre({
      entreprise: { nom: 'Riz de Niono' }, chemin, origine, titre: 'Site momentanément indisponible',
      description: '', contenu: entete('Site momentanément indisponible', 'Veuillez réessayer dans quelques instants.'),
    }), head);
  }
});
serveur.listen(port, adresseEcoute, () => console.log(`Site Riz de Niono : ${origine}`));
