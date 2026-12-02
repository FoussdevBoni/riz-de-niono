import type { Request, Response } from 'express';

import { lireSession } from '../../../http/middlewares/verificationSessionMiddleware.js';
import { lireChaine, lireCorps } from '../../../http/validation/validationRequete.js';
import { rechercheService } from '../services/rechercheService.js';

/** Contrôleur /recherche : recherche globale filtrée par droits et périmètre (dans le service). */
export const rechercheController = {
  async rechercher(requete: Request, reponse: Response) {
    const q = lireChaine(lireCorps(requete.query), 'q', { max: 80 }) ?? '';
    reponse.json({ items: await rechercheService.rechercher(lireSession(reponse), q) });
  },
};
