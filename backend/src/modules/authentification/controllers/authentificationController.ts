import type { Request, Response } from 'express';

import { effacerCookieSession, poserCookieSession } from '../../../http/cookieSession.js';
import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { lireJetonSession, lireSession } from '../../../http/middlewares/verificationSessionMiddleware.js';
import {
  lireChaine,
  lireCorps,
  lireEmail,
  lireMotDePasse,
  obligatoire,
} from '../../../http/validation/validationRequete.js';
import { authentificationService } from '../services/authentificationService.js';

/** Contrôleur /auth : lit la requête, appelle authentificationService et produit la réponse HTTP. */
export const authentificationController = {
  /**
   * Navigateur (par défaut) : le jeton part uniquement dans le cookie HttpOnly ; la réponse contient
   * le profil et le jeton CSRF. mode « jeton » (scripts, tests) : le jeton est renvoyé dans le corps,
   * sans cookie, pour l'en-tête Authorization.
   */
  async connecter(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    const mode = lireChaine(donnees, 'mode', { max: 20 }) ?? 'cookie';
    if (mode !== 'cookie' && mode !== 'jeton') throw erreurs.donneesInvalides('mode : « cookie » ou « jeton » attendu.');
    const resultat = await authentificationService.connecter(
      obligatoire(lireEmail(donnees), 'email'),
      obligatoire(lireMotDePasse(donnees, 'mot_de_passe'), 'mot_de_passe'),
    );
    if (mode === 'jeton') {
      reponse.json(resultat);
      return;
    }
    poserCookieSession(reponse, resultat.jeton, resultat.expire_at);
    reponse.json({
      expire_at: resultat.expire_at,
      profil: resultat.profil,
      csrf: authentificationService.jetonCsrf(resultat.jeton),
    });
  },

  /** Rechargement de la page : profil et jeton CSRF de la session portée par le cookie. */
  async lireSession(_requete: Request, reponse: Response) {
    const profil = await authentificationService.lireProfilSession(lireSession(reponse));
    reponse.json({ profil, csrf: authentificationService.jetonCsrf(lireJetonSession(reponse)) });
  },

  async deconnecter(_requete: Request, reponse: Response) {
    await authentificationService.deconnecter(lireSession(reponse));
    effacerCookieSession(reponse);
    reponse.status(204).end();
  },

  async demanderReinitialisation(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    // Non attendu : la réponse ne dépend ni de l'existence du compte ni de l'envoi de l'e-mail.
    void authentificationService.demanderReinitialisation(obligatoire(lireEmail(donnees), 'email'));
    reponse.status(202).end();
  },

  async confirmerReinitialisation(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    await authentificationService.confirmerReinitialisation(
      obligatoire(lireChaine(donnees, 'jeton', { max: 200 }), 'jeton'),
      obligatoire(lireMotDePasse(donnees, 'nouveau_mot_de_passe'), 'nouveau_mot_de_passe'),
    );
    reponse.status(204).end();
  },
};
