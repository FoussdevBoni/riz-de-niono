import { existsSync } from 'node:fs';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

function lireVariable(nom: string, valeurParDefaut?: string): string {
  const valeur = process.env[nom] ?? valeurParDefaut;
  if (valeur === undefined || valeur === '') {
    throw new Error(`Variable d'environnement manquante : ${nom}`);
  }
  return valeur;
}

function lireListe(nom: string, valeurParDefaut: string): string[] {
  return (process.env[nom] ?? valeurParDefaut)
    .split(',')
    .map((element) => element.trim())
    .filter(Boolean);
}

function lireChoix<T extends string>(nom: string, choix: readonly T[], valeurParDefaut: T): T {
  const valeur = (process.env[nom] ?? valeurParDefaut).toLowerCase() as T;
  if (!choix.includes(valeur)) throw new Error(`Valeur invalide pour ${nom} : ${choix.join(', ')} attendu.`);
  return valeur;
}

export const configuration = {
  environnement: lireVariable('NODE_ENV', 'development'),
  port: Number(lireVariable('PORT', '3000')),
  /** Chaîne de connexion MongoDB Atlas, sans nom de base. */
  mongodbUri: lireVariable('MONGODB_URI'),
  /** Base de l'application ; l'option --base-tests (npm run dev:tests) ouvre la base de tests. */
  mongodbBase: process.argv.includes('--base-tests')
    ? lireVariable('MONGODB_BASE_TESTS', 'riz_de_niono_v2_tests')
    : lireVariable('MONGODB_BASE', 'riz_de_niono_v2_dev'),
  /** Base réservée aux tests, sur le même cluster Atlas. */
  mongodbBaseTests: lireVariable('MONGODB_BASE_TESTS', 'riz_de_niono_v2_tests'),
  /**
   * Bases de la V1 (production et tests) : hors production, la V2 refuse de s'y connecter
   * (voir database/gardeFouBases.ts et docs/v2/09-migration.md).
   */
  basesProtegees: lireListe('BASES_PROTEGEES', 'riz_de_niono,riz_de_niono_tests'),
  /**
   * Liste fixe de bases éphémères (rdn_v2_eph_*), pour un utilisateur Atlas limité à des bases nommées
   * (rôle readWrite par base). Vide : noms aléatoires (utilisateur avec droits plus larges).
   */
  basesEphemeres: lireListe('BASES_EPHEMERES', ''),
  /** Levée volontaire et ponctuelle du garde-fou (« oui »), pour une opération décidée explicitement. */
  autoriserBaseProtegee: process.env.AUTORISER_BASE_PROTEGEE === 'oui',
  prefixeApi: '/api/v1',
  /** Clé partagée avec le serveur du site public : il transmet l'adresse du visiteur pour la limite d'envois. */
  siteCleServeur: process.env.SITE_CLE_SERVEUR || null,
  /**
   * Cookie de session (docs/v2/13-lot-0-fondations.md). SameSite=Lax quand le frontend et l'API
   * partagent le même site (gestion.domaine / api.domaine) ; None (avec Secure) tant que les domaines
   * techniques diffèrent (web.app / onrender.com).
   */
  cookieSession: {
    nom: lireVariable('COOKIE_NOM', 'rdn_session'),
    sameSite: lireChoix('COOKIE_SAMESITE', ['lax', 'strict', 'none'] as const, 'lax'),
    securise: (process.env.COOKIE_SECURISE ?? (process.env.NODE_ENV === 'production' ? 'oui' : 'non')) === 'oui',
    /** Domaine du cookie, par exemple « .domaine.ml » ; vide : domaine de l'API uniquement. */
    domaine: process.env.COOKIE_DOMAINE || undefined,
  },
  /** Limitation des tentatives : connexions échouées et demandes de réinitialisation, par adresse IP. */
  limites: {
    fenetreMinutes: Number(lireVariable('LIMITE_FENETRE_MINUTES', '15')),
    connexionsEchouees: Number(lireVariable('LIMITE_CONNEXIONS_ECHOUEES', '10')),
    reinitialisations: Number(lireVariable('LIMITE_REINITIALISATIONS', '10')),
  },
  /** Durée de validité d'une session ouverte à la connexion. */
  sessionDureeHeures: Number(lireVariable('SESSION_DUREE_HEURES', '12')),
  /** Durée de validité d'un jeton de réinitialisation du mot de passe. */
  reinitialisationDureeMinutes: Number(lireVariable('REINITIALISATION_DUREE_MINUTES', '60')),
  /** Adresse du frontend, utilisée pour construire le lien de réinitialisation. */
  urlFrontend: lireVariable('URL_FRONTEND', 'http://localhost:5173'),
  /**
   * Origines autorisées à appeler l'API depuis un navigateur (frontend hébergé sur un autre domaine),
   * séparées par des virgules. Vide : aucune origine externe (développement via le relais Vite).
   */
  originesAutorisees: (process.env.ORIGINES_AUTORISEES ?? '')
    .split(',')
    .map((origine) => origine.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  /**
   * Services externes. Leurs variables ne sont exigées qu'au premier envoi ou téléversement,
   * pour que l'API démarre même si l'un d'eux n'est pas encore configuré.
   */
  email: {
    resendApiKey: process.env.RESEND_API_KEY,
    /** Expéditeur, par exemple « Riz de Niono <ne-pas-repondre@domaine> ». */
    expediteur: process.env.RESEND_FROM,
  },
  media: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
    /** Préfixe des dossiers Cloudinary ; l'environnement y est ajouté (riz-de-niono/development/...). */
    dossierRacine: lireVariable('CLOUDINARY_DOSSIER', 'riz-de-niono'),
  },
} as const;

/** Lit une valeur de configuration facultative au démarrage mais requise pour un service. */
export function exigerConfiguration(valeur: string | undefined, nomVariable: string): string {
  if (!valeur) throw new Error(`Variable d'environnement manquante : ${nomVariable}`);
  return valeur;
}
