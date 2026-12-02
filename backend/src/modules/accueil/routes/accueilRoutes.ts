import { Router } from 'express';

import { verificationSessionMiddleware } from '../../../http/middlewares/verificationSessionMiddleware.js';
import { accueilController } from '../controllers/accueilController.js';

/** Routes /api/v1/accueil : vue globale filtrée par les droits de chaque bloc (contrôlés dans le service). */
export const accueilRoutes = Router();

accueilRoutes.use(verificationSessionMiddleware);
accueilRoutes.get('/', accueilController.lire);
