import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';

import { configuration } from '../../config/configuration.js';

/**
 * Protections HTTP (docs/v2/13-lot-0-fondations.md) :
 * en-têtes de sécurité, contrôle d'origine des requêtes d'écriture, limitation des tentatives.
 */

/** En-têtes de sécurité adaptés à une API JSON : aucune ressource active, aucun affichage en cadre. */
export const entetesSecurite: RequestHandler = helmet({
  contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
});

const METHODES_SURES = new Set(['GET', 'HEAD', 'OPTIONS']);

export function estMethodeSure(methode: string): boolean {
  return METHODES_SURES.has(methode);
}

/**
 * Refuse une requête d'écriture envoyée par un navigateur depuis une origine inconnue.
 * Sont acceptées : les origines déclarées (ORIGINES_AUTORISEES et URL_FRONTEND), la même origine que
 * l'API (relais Vite en développement) et les clients sans en-tête Origin (scripts, tests).
 * Complète la protection CSRF : une page tierce ne peut ni écrire ni se connecter.
 */
export function controleOrigineMiddleware(requete: Request, reponse: Response, suivant: NextFunction): void {
  const origine = requete.headers.origin;
  if (
    !origine ||
    estMethodeSure(requete.method) ||
    configuration.originesAutorisees.includes(origine) ||
    origine === configuration.urlFrontend.replace(/\/+$/, '')
  ) {
    suivant();
    return;
  }
  let hoteOrigine: string | undefined;
  try {
    hoteOrigine = new URL(origine).host;
  } catch {
    hoteOrigine = undefined;
  }
  if (hoteOrigine && hoteOrigine === requete.headers.host) {
    suivant();
    return;
  }
  reponse.status(403).json({ erreur: { code: 'origine_refusee', message: 'Origine de la requête non autorisée.' } });
}

function limiteur(limite: number, compterSucces: boolean): RequestHandler {
  const minutes = configuration.limites.fenetreMinutes;
  return rateLimit({
    windowMs: minutes * 60_000,
    limit: limite,
    skipSuccessfulRequests: !compterSucces,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_requete, reponse) => {
      reponse.status(429).json({
        erreur: {
          code: 'trop_de_tentatives',
          message: `Trop de tentatives. Réessayez dans ${minutes} minutes.`,
        },
      });
    },
  });
}

export interface LimiteursAuthentification {
  connexion: RequestHandler;
  reinitialisation: RequestHandler;
}

/**
 * Limiteurs créés pour chaque application (mémoire propre à l'instance) :
 * connexions échouées, et demandes de réinitialisation (réussies ou non) par adresse IP.
 */
export function creerLimiteursAuthentification(
  limites: { connexionsEchouees: number; reinitialisations: number } = configuration.limites,
): LimiteursAuthentification {
  return {
    connexion: limiteur(limites.connexionsEchouees, false),
    reinitialisation: limiteur(limites.reinitialisations, true),
  };
}
