export const pages = {
  '/': ['Accueil', 'accueil', 'Découvrez nos activités, consultez le catalogue et demandez un devis.'],
  '/a-propos': ['À propos', 'a-propos', 'Découvrez Riz de Niono et ses activités.'],
  '/activites': ['Nos activités', 'activites', 'Production, transformation et commercialisation du riz.'],
  '/contact': ['Contact', 'contact', 'Écrivez à l’équipe de Riz de Niono.'],
  '/produits': ['Nos produits'],
  '/actualites': ['Actualités'],
  '/devis': ['Demander un devis'],
  '/collaboration': ['Collaborer avec nous'],
};
export function creerApi(base, signal) {
  return async (chemin, options = {}) => {
    const resultat = await fetch(base.replace(/\/$/, '') + '/' + chemin, { ...options, signal, credentials: 'omit', cache: 'no-store' });
    if (resultat.status === 404 && !options.method) return null;
    const donnees = await resultat.json();
    if (!resultat.ok) throw new Error(donnees.erreur?.message ?? 'Le service est indisponible.');
    return donnees;
  };
}
export async function lirePage(url, api) {
  const chemin = url.pathname.replace(/\/$/, '') || '/';
  const fixe = pages[chemin];
  const defaut = { titre: fixe?.[0] ?? 'Page introuvable', description: fixe?.[2] ?? '' };
  const entreprise = api('parametres');
  const [produit, actualite, contenu, catalogue, actualites, parametres] = await Promise.all([
    chemin.startsWith('/produits/') ? api(chemin.slice(1)) : null,
    chemin.startsWith('/actualites/') ? api(chemin.slice(1)) : null,
    fixe?.[1] ? api('pages/' + fixe[1]) : null,
    ['/produits', '/devis', '/'].includes(chemin) ? api('produits' + (chemin === '/produits' ? url.search : '')) : null,
    chemin === '/actualites' ? api('actualites') : null,
    entreprise,
  ]);
  return { chemin, entreprise: parametres, produit, catalogue, actualites, contenu: actualite ?? contenu ?? defaut,
    introuvable: !fixe && !produit && !actualite, recherche: url.searchParams.get('q') ?? '',
    categorie: url.searchParams.get('categorie_id') ?? '', selection: url.searchParams.get('produit') ?? '' };
}