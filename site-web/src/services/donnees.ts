import { fusionnerContenu } from './contenusParDefaut.ts';
import type { Actualite, ApiSite, Catalogue, Contenu, Entreprise, PageSite, Produit } from '../types/site';

export const pages: Record<string, [string, string?, string?]> = {
  '/': ['Accueil', 'accueil', 'Découvrez nos activités, consultez le catalogue et demandez un devis.'],
  '/a-propos': ['À propos', 'a-propos', 'Découvrez Riz de Niono et ses activités.'],
  '/activites': ['Nos activités', 'activites', 'Production, transformation et commercialisation du riz.'],
  '/contact': ['Contact', 'contact', 'Écrivez à l’équipe de Riz de Niono.'],
  '/produits': ['Nos produits', 'produits'],
  '/actualites': ['Actualités', 'actualites'],
  '/devis': ['Demander un devis', 'devis'],
  '/collaboration': ['Collaborer avec nous', 'collaboration'],
};
export function creerApi(base: string, signal?: AbortSignal): ApiSite {
  return async <T>(chemin: string, options: RequestInit = {}): Promise<T | null> => {
    const resultat = await fetch(base.replace(/\/$/, '') + '/' + chemin, { ...options, signal: signal ?? options.signal, credentials: 'omit', cache: 'no-store' });
    if (resultat.status === 404 && !options.method) return null;
    const donnees = await resultat.json();
    if (!resultat.ok) throw new Error(donnees.erreur?.message ?? 'Le service est indisponible.');
    return donnees;
  };
}
async function lireCatalogueDevis(api: ApiSite): Promise<Catalogue | null> {
  const premier = await api<Catalogue>('produits');
  if (!premier) return null;
  const items = [...premier.items];
  let suivant = premier.page_suivante;
  for (let page = 2; suivant; page++) {
    const resultat = await api<Catalogue>('produits?page=' + page);
    if (!resultat) break;
    items.push(...resultat.items);
    suivant = resultat.page_suivante;
  }
  return { ...premier, items };
}

function cheminDe(url: URL) { return url.pathname.replace(/\/$/, '') || '/'; }
/** Titre d'attente d'une fiche produit ou d'un article, avant la réponse de l'API. */
function replier(chemin: string): Contenu {
  const parent = chemin.startsWith('/produits/') ? '/produits' : chemin.startsWith('/actualites/') ? '/actualites' : chemin;
  return { titre: pages[parent]?.[0] ?? 'Page introuvable', description: '' };
}
function pageDe(url: URL, valeurs: Partial<PageSite> = {}): PageSite {
  const chemin = cheminDe(url);
  const fixe = pages[chemin];
  const repli = replier(chemin);
  const { contenu, ...reste } = valeurs;
  return { chemin, entreprise: null, produit: null, catalogue: null, actualites: null,
    numeroPage: Number(url.searchParams.get('page')) || 1,
    introuvable: !fixe && !chemin.startsWith('/produits/') && !chemin.startsWith('/actualites/'),
    recherche: url.searchParams.get('q') ?? '', categorie: url.searchParams.get('categorie_id') ?? '',
    selection: url.searchParams.get('produit') ?? '', ...reste,
    contenu: contenu ?? fusionnerContenu(chemin, null, repli) };
}

/** Page rendue immédiatement, sans attendre l'API : contenus éditoriaux par défaut. */
export function pageParDefaut(url: URL): PageSite {
  return pageDe(url);
}

export async function lirePage(url: URL, api: ApiSite): Promise<PageSite> {
  const chemin = cheminDe(url);
  const fixe = pages[chemin];
  const repli = replier(chemin);
  let indisponible = false;
  // Chaque lecture est indépendante : une API indisponible n'empêche pas l'affichage du contenu éditorial.
  const lire = <T>(promesse: Promise<T> | null): Promise<T | null> => (promesse ?? Promise.resolve(null)).catch(() => { indisponible = true; return null; });
  const [produit, actualite, contenu, catalogue, actualites, parametres] = await Promise.all([
    lire(chemin.startsWith('/produits/') ? api<Produit>(chemin.slice(1)) : null),
    lire(chemin.startsWith('/actualites/') ? api<Actualite>(chemin.slice(1)) : null),
    lire(fixe?.[1] ? api<Contenu>('pages/' + fixe[1]) : null),
    lire(chemin === '/devis' ? lireCatalogueDevis(api) : ['/produits', '/'].includes(chemin) ? api<Catalogue>('produits' + (chemin === '/produits' ? url.search : '')) : null),
    lire(chemin === '/actualites' ? api<{ items: Actualite[] }>('actualites') : null),
    lire(api<Entreprise>('parametres')),
  ]);
  const introuvable = !fixe && !produit && !actualite && !indisponible;
  return pageDe(url, { entreprise: parametres, produit, catalogue, actualites, indisponible,
    contenu: actualite ?? (introuvable ? { titre: 'Page introuvable' } : fusionnerContenu(chemin, contenu, repli)), introuvable });
}
