import type { Request, Response } from 'express';

import { lireSession } from '../../../http/middlewares/verificationSessionMiddleware.js';
import { lireIdentifiant } from '../../../http/validation/validationRequete.js';
import { notificationService } from '../services/notificationService.js';

/** Contrôleur /notifications : notifications de l'utilisateur connecté. */
export const notificationController = {
  async lister(requete: Request, reponse: Response) {
    reponse.json(await notificationService.lister(lireSession(reponse), requete.query.non_lues === 'true'));
  },
  async marquerLue(requete: Request, reponse: Response) {
    await notificationService.marquerLue(lireSession(reponse), lireIdentifiant(requete.params.id));
    reponse.status(204).end();
  },
  async toutMarquerLu(_requete: Request, reponse: Response) {
    await notificationService.toutMarquerLu(lireSession(reponse));
    reponse.status(204).end();
  },
};
