import type { CookieOptions, Request, Response } from 'express';

import { configuration } from '../config/configuration.js';

/**
 * Cookie de session HttpOnly (docs/v2/13-lot-0-fondations.md) : le jeton n'est jamais lisible par
 * le JavaScript de la page. Seul son condensat est conservé en base (collection sessions).
 */

function optionsCookie(): CookieOptions {
  const { sameSite, securise, domaine } = configuration.cookieSession;
  return {
    httpOnly: true,
    secure: securise,
    sameSite,
    domain: domaine,
    path: configuration.prefixeApi,
  };
}

/** Lit un cookie de l'en-tête Cookie, sans dépendance (valeurs base64url : aucun décodage nécessaire). */
export function lireCookie(requete: Request, nom: string): string | undefined {
  for (const morceau of (requete.headers.cookie ?? '').split(';')) {
    const separateur = morceau.indexOf('=');
    if (separateur < 0) continue;
    if (morceau.slice(0, separateur).trim() === nom) {
      const valeur = morceau.slice(separateur + 1).trim();
      return valeur || undefined;
    }
  }
  return undefined;
}

export function lireJetonCookie(requete: Request): string | undefined {
  return lireCookie(requete, configuration.cookieSession.nom);
}

export function poserCookieSession(reponse: Response, jeton: string, expireAt: Date): void {
  reponse.cookie(configuration.cookieSession.nom, jeton, { ...optionsCookie(), expires: expireAt });
}

export function effacerCookieSession(reponse: Response): void {
  reponse.clearCookie(configuration.cookieSession.nom, optionsCookie());
}

/** SameSite=None n'est accepté par les navigateurs qu'avec Secure : configuration refusée sinon. */
export function verifierConfigurationCookie(): void {
  const { sameSite, securise } = configuration.cookieSession;
  if (sameSite === 'none' && !securise) {
    throw new Error('COOKIE_SAMESITE=none exige COOKIE_SECURISE=oui (HTTPS).');
  }
}
