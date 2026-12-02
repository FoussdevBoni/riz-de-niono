/**
 * Client HTTP commun. Il exécute le transport, envoie le cookie de session HttpOnly et le jeton CSRF,
 * et convertit les erreurs au format du document 04. Seuls les services des modules l'utilisent :
 * ils définissent les endpoints et construisent les requêtes.
 *
 * Sécurité (docs/v2/13-lot-0-fondations.md) : le jeton de session n'est jamais lisible par la page ;
 * le jeton CSRF, renvoyé à la connexion et au rechargement (GET /auth/session), reste en mémoire.
 */

/**
 * En développement, /api est relayé par Vite vers l'API locale. Une fois déployé (Firebase Hosting),
 * VITE_API_URL donne l'adresse de l'API (Render), par exemple https://riz-de-niono-api.onrender.com.
 */
const URL_BASE_API = `${(import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')}/api/v1`;
/** Ancien emplacement du jeton (V1, localStorage) : effacé au démarrage. */
const ANCIENNE_CLE_JETON = 'riz-de-niono.jeton';
const METHODES_SURES = new Set(['GET', 'HEAD']);

export type ValeurParametre = string | number | boolean | null | undefined;
export type ParametresRequete = Record<string, ValeurParametre>;

/** Réponse paginée commune : items, page, taille_page et total. */
export interface PageResultats<T> {
  items: T[];
  page: number;
  taille_page: number;
  total: number;
}

export class ErreurApi extends Error {
  constructor(
    readonly statut: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ErreurApi';
  }
}

interface OptionsRequete {
  parametres?: ParametresRequete;
  corps?: unknown;
  /** Corps binaire envoyé tel quel (fichier), avec son type dans Content-Type. */
  fichier?: Blob;
  entetes?: Record<string, string>;
  signal?: AbortSignal;
}

let surSessionInvalide: (() => void) | undefined;
/** Jeton CSRF de la session ouverte ; null tant qu'aucune session n'est connue. */
let jetonCsrf: string | null = null;

try {
  localStorage.removeItem(ANCIENNE_CLE_JETON);
} catch {
  // Stockage indisponible : rien à effacer.
}

function construireUrl(chemin: string, parametres?: ParametresRequete): string {
  const recherche = new URLSearchParams();
  for (const [nom, valeur] of Object.entries(parametres ?? {})) {
    if (valeur !== undefined && valeur !== null && valeur !== '') recherche.set(nom, String(valeur));
  }
  const query = recherche.toString();
  return `${URL_BASE_API}${chemin}${query ? `?${query}` : ''}`;
}

async function executer<T>(methode: string, chemin: string, options: OptionsRequete = {}): Promise<T> {
  const entetes: Record<string, string> = { Accept: 'application/json', ...options.entetes };
  const sessionConnue = jetonCsrf !== null;
  if (jetonCsrf && !METHODES_SURES.has(methode)) entetes['X-CSRF-Token'] = jetonCsrf;
  if (options.corps !== undefined) entetes['Content-Type'] = 'application/json';
  if (options.fichier) entetes['Content-Type'] = options.fichier.type || 'application/octet-stream';

  let reponse: Response;
  try {
    reponse = await fetch(construireUrl(chemin, options.parametres), {
      method: methode,
      headers: entetes,
      credentials: 'include',
      body: options.fichier ?? (options.corps === undefined ? undefined : JSON.stringify(options.corps)),
      signal: options.signal,
    });
  } catch (erreur) {
    if (erreur instanceof DOMException && erreur.name === 'AbortError') throw erreur;
    throw new ErreurApi(0, 'reseau_indisponible', 'Le serveur est injoignable.');
  }

  if (reponse.status === 204 || reponse.status === 202) return undefined as T;

  const contenu: unknown = await reponse.json().catch(() => undefined);
  if (reponse.ok) return contenu as T;

  // Une session connue refusée (expirée ou révoquée) : retour vers la connexion.
  // Un 401 sans session connue (identifiants incorrects, rechargement sans session) n'est pas une expiration.
  if (reponse.status === 401 && sessionConnue) {
    clientHttp.oublierSession();
    surSessionInvalide?.();
  }
  const erreur = (contenu as { erreur?: { code?: string; message?: string; details?: Record<string, unknown> } })
    ?.erreur;
  throw new ErreurApi(
    reponse.status,
    erreur?.code ?? 'erreur_inconnue',
    erreur?.message?.replace(/\b[0-9a-f]{24}\b|\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, 'référence indisponible')
      ?? `Erreur HTTP ${reponse.status}.`,
    erreur?.details,
  );
}

export const clientHttp = {
  get: <T>(chemin: string, parametres?: ParametresRequete, signal?: AbortSignal) =>
    executer<T>('GET', chemin, { parametres, signal }),
  post: <T>(chemin: string, corps?: unknown, entetes?: Record<string, string>) => executer<T>('POST', chemin, { corps, entetes }),
  patch: <T>(chemin: string, corps: unknown) => executer<T>('PATCH', chemin, { corps }),
  supprimer: <T>(chemin: string) => executer<T>('DELETE', chemin),
  /** Envoie les octets d'un fichier (PUT), avec son nom d'origine encodé dans X-Nom-Fichier (document 04). */
  envoyerFichier: <T>(chemin: string, fichier: File) =>
    executer<T>('PUT', chemin, { fichier, entetes: { 'X-Nom-Fichier': encodeURIComponent(fichier.name) } }),

  /** Session ouverte ou relue : retient le jeton CSRF à joindre aux requêtes d'écriture. */
  definirSession(csrf: string): void {
    jetonCsrf = csrf;
  },
  /** Session fermée ou refusée (le cookie est effacé par le serveur à la déconnexion). */
  oublierSession(): void {
    jetonCsrf = null;
  },

  /** Enregistre l'action à exécuter quand l'API répond 401 (retour à la connexion). */
  definirSurSessionInvalide(action: () => void): void {
    surSessionInvalide = action;
  },
};
