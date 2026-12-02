import type { Actualite, ApiSite, Catalogue, Contenu, Entreprise, PageSite, Produit } from '../types/site';

export const pages: Record<string, [string, string?, string?]> = {
  '/': ['Accueil', 'accueil', 'Découvrez nos activités, consultez le catalogue et demandez un devis.'],
  '/a-propos': ['À propos', 'a-propos', 'Découvrez Riz de Niono et ses activités.'],
  '/activites': ['Nos activités', 'activites', 'Production, transformation et commercialisation du riz.'],
  '/contact': ['Contact', 'contact', 'Écrivez à l’équipe de Riz de Niono.'],
  '/produits': ['Nos produits'],
  '/actualites': ['Actualités'],
  '/devis': ['Demander un devis'],
  '/collaboration': ['Collaborer avec nous'],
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

export async function lirePage(url: URL, api: ApiSite): Promise<PageSite> {
  const chemin = url.pathname.replace(/\/$/, '') || '/';
  const fixe = pages[chemin];
  const defaut = { titre: fixe?.[0] ?? 'Page introuvable', description: fixe?.[2] ?? '' };
  const entreprise = api<Entreprise>('parametres').catch(() => null);
  const [produit, actualite, contenu, catalogue, actualites, parametres] = await Promise.all([
    chemin.startsWith('/produits/') ? api<Produit>(chemin.slice(1)) : null,
    chemin.startsWith('/actualites/') ? api<Actualite>(chemin.slice(1)) : null,
    fixe?.[1] ? api<Contenu>('pages/' + fixe[1]) : null,
    chemin === '/devis' ? lireCatalogueDevis(api) : ['/produits', '/'].includes(chemin) ? api<Catalogue>('produits' + (chemin === '/produits' ? url.search : '')).catch((cause) => {
      if (chemin !== '/') throw cause;
      return null;
    }) : null,
    chemin === '/actualites' ? api<{ items: Actualite[] }>('actualites') : null,
    entreprise,
  ]);
  return { chemin, entreprise: parametres, produit, catalogue, actualites, contenu: actualite ?? contenu ?? defaut,
    numeroPage: Number(url.searchParams.get('page')) || 1,
    introuvable: !fixe && !produit && !actualite, recherche: url.searchParams.get('q') ?? '',
    categorie: url.searchParams.get('categorie_id') ?? '', selection: url.searchParams.get('produit') ?? '' };
}