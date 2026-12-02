/**
 * Navigation unique de l'application de gestion (CDC V2 §09, docs/v2/02 §4).
 * Production, transformation et commercialisation ne sont plus des espaces : l'activité est une donnée
 * des opérations, utilisée en filtre. Menus, gardes de routes et adresses partagent cette définition :
 * une URL ouverte directement exige les mêmes droits que l'entrée de menu correspondante.
 */
import { possedeActivite, possedePermission } from '../modules/authentification/utils/permissions';
import type { Activite, Profil } from '../modules/profil/types/profilTypes';

export type CodeActivite = Activite;
/** Activités exigées par un module : l'API applique les mêmes contrôles. */
export type ExigenceActivite = Activite | Activite[] | 'general';

export interface EntreeMenu {
  libelle: string;
  /** Code stable du module dans l'interface (« reglements-fournisseurs ») ; sert de clé aux pages. */
  chemin: string;
  /** Module dont la consultation est exigée (code de permission). */
  module: string;
  /** Activité(s) exigée(s) par l'API pour ce module. */
  activite?: ExigenceActivite;
}

export interface SectionMenu {
  titre: string;
  entrees: EntreeMenu[];
  secondaire?: boolean;
}

export interface GroupeMenu {
  code: string;
  libelle: string;
  sections: SectionMenu[];
}

export const CHEMIN_TABLEAU_DE_BORD = 'tableau-de-bord';

/** Adresse de chaque module dans la navigation unique. */
export const ADRESSES: Record<string, string> = {
  ventes: '/ventes',
  'vue-ventes': '/ventes/vue-ensemble',
  devis: '/ventes/devis',
  'commandes-clients': '/ventes/commandes',
  livraisons: '/ventes/livraisons',
  clients: '/ventes/clients',
  encaissements: '/ventes/paiements',
  'retours-clients': '/ventes/retours',
  avoirs: '/ventes/avoirs',
  achats: '/achats',
  fournisseurs: '/achats/fournisseurs',
  'reglements-fournisseurs': '/achats/paiements',
  stock: '/stock',
  produits: '/stock/produits',
  conditionnements: '/stock/mise-en-sacs',
  'mouvements-stock': '/stock/mouvements',
  inventaires: '/stock/inventaires',
  'stocks-initiaux': '/stock/stock-initial',
  'categories-produits': '/stock/categories',
  depenses: '/depenses',
  'types-depenses': '/depenses/types',
  'vue-production': '/production/vue-ensemble',
  productions: '/production/recoltes',
  'operations-agricoles': '/production/travaux',
  'campagnes-agricoles': '/production/campagnes',
  'sites-production': '/production/champs',
  cultures: '/production/cultures',
  'equipes-production': '/production/equipes',
  'types-operations-agricoles': '/production/types-travaux',
  'vue-transformation': '/transformation/vue-ensemble',
  'operations-transformation': '/transformation/operations',
  'unites-transformation': '/transformation/ateliers',
  'site-web': '/site-web',
  'messages-site': '/site-web/messages',
  'medias-site': '/site-web/medias',
  rapports: '/rapports',
  'parametres-entreprise': '/parametres/entreprise',
  utilisateurs: '/parametres/utilisateurs',
  roles: '/parametres/droits',
  'journal-operations': '/parametres/journal',
  materiels: '/parametres/materiel',
};

/** Adresse d'un module (liste) ; sous-chemin facultatif (« nouveau », identifiant…). */
export function cheminModule(chemin: string, ...suite: (string | number)[]): string {
  const base = ADRESSES[chemin];
  if (!base) throw new Error(`Module de navigation inconnu : ${chemin}`);
  return [base, ...suite.map(String)].join('/');
}

const VENTE: Activite[] = ['production', 'commercialisation'];

export const groupesMenu: GroupeMenu[] = [
  {
    code: 'ventes',
    libelle: 'Ventes',
    sections: [
      {
        titre: 'Ventes',
        entrees: [
          { libelle: 'Ventes', chemin: 'ventes', module: 'ventes', activite: VENTE },
          { libelle: 'Devis', chemin: 'devis', module: 'devis', activite: 'commercialisation' },
          { libelle: 'Commandes', chemin: 'commandes-clients', module: 'commandes_clients', activite: 'commercialisation' },
          { libelle: 'Clients', chemin: 'clients', module: 'clients', activite: VENTE },
          { libelle: 'Paiements reçus', chemin: 'encaissements', module: 'encaissements', activite: VENTE },
          { libelle: 'Retours', chemin: 'retours-clients', module: 'retours_clients', activite: VENTE },
          { libelle: 'Avoirs', chemin: 'avoirs', module: 'avoirs' },
          { libelle: 'Vue d’ensemble', chemin: 'vue-ventes', module: 'tableau_de_bord_commercialisation', activite: 'commercialisation' },
        ],
      },
    ],
  },
  {
    code: 'achats',
    libelle: 'Achats',
    sections: [
      {
        titre: 'Achats',
        entrees: [
          { libelle: 'Achats', chemin: 'achats', module: 'achats' },
          { libelle: 'Fournisseurs', chemin: 'fournisseurs', module: 'fournisseurs' },
          { libelle: 'Paiements aux fournisseurs', chemin: 'reglements-fournisseurs', module: 'reglements_fournisseurs' },
        ],
      },
    ],
  },
  {
    code: 'stock',
    libelle: 'Produits et stocks',
    sections: [
      {
        titre: 'Produits et stocks',
        entrees: [
          { libelle: 'Stock', chemin: 'stock', module: 'stock' },
          { libelle: 'Produits', chemin: 'produits', module: 'produits' },
          { libelle: 'Mettre en sacs', chemin: 'conditionnements', module: 'conditionnements' },
          { libelle: 'Mouvements', chemin: 'mouvements-stock', module: 'stock' },
          { libelle: 'Inventaires', chemin: 'inventaires', module: 'inventaires' },
          { libelle: 'Stock de départ', chemin: 'stocks-initiaux', module: 'stock' },
          { libelle: 'Catégories', chemin: 'categories-produits', module: 'categories_produits' },
        ],
      },
    ],
  },
  {
    code: 'depenses',
    libelle: 'Dépenses',
    sections: [
      {
        titre: 'Dépenses',
        entrees: [
          { libelle: 'Dépenses', chemin: 'depenses', module: 'depenses' },
          { libelle: 'Types de dépenses', chemin: 'types-depenses', module: 'types_depenses' },
        ],
      },
    ],
  },
  {
    code: 'production',
    libelle: 'Production',
    sections: [
      {
        titre: 'Production',
        entrees: [
          { libelle: 'Récoltes', chemin: 'productions', module: 'productions', activite: 'production' },
          { libelle: 'Travaux', chemin: 'operations-agricoles', module: 'operations_agricoles', activite: 'production' },
          { libelle: 'Campagnes', chemin: 'campagnes-agricoles', module: 'campagnes_agricoles', activite: 'production' },
          { libelle: 'Champs', chemin: 'sites-production', module: 'sites_production', activite: 'production' },
          { libelle: 'Cultures', chemin: 'cultures', module: 'cultures', activite: 'production' },
          { libelle: 'Équipes', chemin: 'equipes-production', module: 'equipes_production', activite: 'production' },
          { libelle: 'Types de travaux', chemin: 'types-operations-agricoles', module: 'types_operations_agricoles', activite: 'production' },
          { libelle: 'Vue d’ensemble', chemin: 'vue-production', module: 'tableau_de_bord_production', activite: 'production' },
        ],
      },
    ],
  },
  {
    code: 'transformation',
    libelle: 'Transformation',
    sections: [
      {
        titre: 'Transformation',
        entrees: [
          { libelle: 'Transformations', chemin: 'operations-transformation', module: 'operations_transformation', activite: 'transformation' },
          { libelle: 'Ateliers', chemin: 'unites-transformation', module: 'unites_transformation', activite: 'transformation' },
          { libelle: 'Vue d’ensemble', chemin: 'vue-transformation', module: 'tableau_de_bord_transformation', activite: 'transformation' },
        ],
      },
    ],
  },
  {
    code: 'site-web',
    libelle: 'Site web',
    sections: [
      {
        titre: 'Site web',
        entrees: [
          { libelle: 'Pages et actualités', chemin: 'site-web', module: 'site_web' },
          { libelle: 'Messages reçus', chemin: 'messages-site', module: 'messages_site' },
          { libelle: 'Médias', chemin: 'medias-site', module: 'site_web' },
        ],
      },
    ],
  },
  {
    code: 'rapports',
    libelle: 'Rapports',
    sections: [{ titre: 'Rapports', entrees: [{ libelle: 'Résultats et analyses', chemin: 'rapports', module: 'rapports' }] }],
  },
];

/** Zone secondaire : paramètres, utilisateurs, droits, journal et matériel commun. */
export const menuParametres: SectionMenu = {
  titre: 'Paramètres',
  secondaire: true,
  entrees: [
    { libelle: "L'entreprise", chemin: 'parametres-entreprise', module: 'parametres_entreprise' },
    { libelle: 'Utilisateurs', chemin: 'utilisateurs', module: 'utilisateurs' },
    { libelle: 'Droits d’accès', chemin: 'roles', module: 'roles' },
    { libelle: 'Historique des opérations', chemin: 'journal-operations', module: 'journal_operations' },
    { libelle: 'Matériel', chemin: 'materiels', module: 'materiels' },
  ],
};

export function toutesLesEntrees(): EntreeMenu[] {
  return [...groupesMenu.flatMap((g) => g.sections.flatMap((s) => s.entrees)), ...menuParametres.entrees];
}

export function trouverEntree(chemin: string): EntreeMenu | undefined {
  return toutesLesEntrees().find((entree) => entree.chemin === chemin);
}

/** Vrai si le périmètre de l'utilisateur satisfait l'exigence d'activité. */
export function satisfaitActivite(profil: Profil | null, exigence: ExigenceActivite | undefined): boolean {
  if (!exigence) return true;
  if (exigence === 'general') return Boolean(profil?.perimetre_general);
  const liste = Array.isArray(exigence) ? exigence : [exigence];
  return liste.some((activite) => possedeActivite(profil, activite));
}

export function entreeAutorisee(profil: Profil | null, entree: EntreeMenu): boolean {
  return satisfaitActivite(profil, entree.activite) && possedePermission(profil, entree.module);
}

/** Sections réduites aux entrées autorisées (sections vides retirées). */
export function filtrerSections(profil: Profil | null, sections: SectionMenu[]): SectionMenu[] {
  return sections
    .map((section) => ({ ...section, entrees: section.entrees.filter((entree) => entreeAutorisee(profil, entree)) }))
    .filter((section) => section.entrees.length > 0);
}

/** Groupes visibles par l'utilisateur. */
export function groupesAutorises(profil: Profil | null): GroupeMenu[] {
  return groupesMenu
    .map((groupe) => ({ ...groupe, sections: filtrerSections(profil, groupe.sections) }))
    .filter((groupe) => groupe.sections.length > 0);
}

/** Groupe et entrée correspondant à une adresse (fil d'Ariane, menu actif). */
export function localiser(pathname: string): { groupe?: GroupeMenu; entree?: EntreeMenu } {
  let meilleure: { entree: EntreeMenu; longueur: number } | undefined;
  for (const entree of toutesLesEntrees()) {
    const adresse = ADRESSES[entree.chemin];
    if (adresse && (pathname === adresse || pathname.startsWith(`${adresse}/`)) && adresse.length > (meilleure?.longueur ?? 0)) {
      meilleure = { entree, longueur: adresse.length };
    }
  }
  const entree = meilleure?.entree;
  const groupe = entree ? groupesMenu.find((g) => g.sections.some((s) => s.entrees.includes(entree))) : undefined;
  return { groupe, entree };
}

/** Activités de l'utilisateur, pour les filtres et les choix proposés dans les formulaires. */
export const ACTIVITES: { code: Activite; libelle: string }[] = [
  { code: 'production', libelle: 'Production' },
  { code: 'transformation', libelle: 'Transformation' },
  { code: 'commercialisation', libelle: 'Commercialisation' },
];

/** Page d'entrée commune après connexion. */
export function destinationAccueil(): string {
  return '/';
}

const ANCIENS_ESPACES = ['production', 'transformation', 'commercialisation', 'general', 'administration'];
const ANCIENS_CHEMINS: Record<string, string> = { 'site-web': 'site-web', 'messages-site': 'messages-site' };

/**
 * Redirection des adresses V1 « /:activite/<module>/… » vers la navigation unique ; le segment d'activité
 * devient un filtre (?activite=). Renvoie null si l'adresse n'est pas une ancienne adresse connue.
 */
export function redirectionAncienneUrl(pathname: string, search: string): string | null {
  const [, espace, chemin, ...suite] = pathname.split('/');
  if (!espace || !ANCIENS_ESPACES.includes(espace)) return null;
  if (!chemin || chemin === CHEMIN_TABLEAU_DE_BORD) {
    return ['production', 'transformation', 'commercialisation'].includes(espace) ? `/?activite=${espace}` : '/';
  }
  const cle = ANCIENS_CHEMINS[chemin] ?? chemin;
  if (!ADRESSES[cle]) return null;
  if (suite[0] === 'medias' && cle === 'site-web') return ADRESSES['medias-site']!;
  const parametres = new URLSearchParams(search);
  if (['production', 'transformation', 'commercialisation', 'general'].includes(espace) && !parametres.has('activite') && !ADRESSES[cle]!.startsWith(`/${espace}`)) {
    parametres.set('activite', espace);
  }
  const requete = parametres.toString();
  return `${[ADRESSES[cle], ...suite].join('/')}${requete ? `?${requete}` : ''}`;
}
