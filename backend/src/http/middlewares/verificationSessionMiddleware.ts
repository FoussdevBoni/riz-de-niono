import type { RequestHandler, Response } from 'express';

import {
  authentificationService,
  type ContexteSession,
} from '../../modules/authentification/services/authentificationService.js';
import type { CodeAction, CodeModule } from '../../modules/roles/services/roleService.js';
import type { Activite } from '../../modules/utilisateurs/services/utilisateurService.js';
import { lireJetonCookie } from '../cookieSession.js';
import { ErreurApplication, erreurs } from '../erreurs/erreurApplication.js';
import { estMethodeSure } from './securiteMiddleware.js';

/**
 * Vérifie la session et place son contexte dans reponse.locals.session pour les contrôleurs.
 * Deux transports (docs/v2/13-lot-0-fondations.md) :
 * - cookie HttpOnly (navigateur) : toute requête d'écriture exige l'en-tête X-CSRF-Token ;
 * - « Authorization: Bearer » (scripts, tests) : jamais envoyé automatiquement par un navigateur,
 *   donc sans risque CSRF.
 * La vérification elle-même appartient au service Authentification.
 */
export const verificationSessionMiddleware: RequestHandler = async (requete, reponse, suivant) => {
  const [schema, jetonEntete] = (requete.headers.authorization ?? '').split(' ');
  const parEntete = schema === 'Bearer' && Boolean(jetonEntete);
  const jeton = parEntete ? jetonEntete : lireJetonCookie(requete);
  if (!jeton) {
    throw erreurs.sessionInvalide();
  }
  const session = await authentificationService.verifierSession(jeton);
  if (!parEntete && !estMethodeSure(requete.method)) {
    const fourni = requete.headers['x-csrf-token'];
    if (!authentificationService.jetonCsrfValide(jeton, typeof fourni === 'string' ? fourni : undefined)) {
      throw new ErreurApplication(403, 'csrf_invalide', 'La page doit être rechargée avant de continuer.');
    }
  }
  reponse.locals.session = session;
  reponse.locals.jetonSession = jeton;
  reponse.locals.transportSession = parEntete ? 'entete' : 'cookie';
  suivant();
};

/** Jeton de la session courante (usage interne : dérivation du jeton CSRF), jamais renvoyé tel quel. */
export function lireJetonSession(reponse: Response): string {
  const jeton = reponse.locals.jetonSession as string | undefined;
  if (!jeton) throw erreurs.sessionInvalide();
  return jeton;
}

/** Contexte de la session vérifiée par verificationSessionMiddleware. */
export function lireSession(reponse: Response): ContexteSession {
  const session = reponse.locals.session as ContexteSession | undefined;
  if (!session) throw erreurs.sessionInvalide();
  return session;
}

/** Refuse la requête (403) si l'activité ne fait pas partie du périmètre de l'utilisateur. */
export function exigerActivite(activite: Activite): RequestHandler {
  return (_requete, reponse, suivant) => {
    if (!lireSession(reponse).activites.includes(activite)) {
      throw erreurs.accesRefuse(`Votre périmètre n'inclut pas l'activité ${activite}.`);
    }
    suivant();
  };
}

/** Refuse la requête (403) si aucune de ces activités ne fait partie du périmètre (modules partagés). */
export function exigerUneActivite(activites: readonly Activite[]): RequestHandler {
  return (_requete, reponse, suivant) => {
    if (!activites.some((activite) => lireSession(reponse).activites.includes(activite))) {
      throw erreurs.accesRefuse(`Votre périmètre n'inclut aucune des activités : ${activites.join(', ')}.`);
    }
    suivant();
  };
}

/** Refuse la requête (403) si le rôle de la session n'a pas la permission module + action. */
export function exigerPermission(module: CodeModule, action: CodeAction): RequestHandler {
  return (_requete, reponse, suivant) => {
    if (!authentificationService.possedePermission(lireSession(reponse), module, action)) {
      throw erreurs.accesRefuse();
    }
    suivant();
  };
}
