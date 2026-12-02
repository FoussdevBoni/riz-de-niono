import type { Request, Response } from 'express';

import { lireSession } from '../../../http/middlewares/verificationSessionMiddleware.js';
import { accueilService } from '../services/accueilService.js';

export const accueilController = {
  async lire(_requete: Request, reponse: Response) {
    reponse.json(await accueilService.lire(lireSession(reponse)));
  },
};
