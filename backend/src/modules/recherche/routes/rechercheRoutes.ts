import { Router } from 'express';

import { verificationSessionMiddleware } from '../../../http/middlewares/verificationSessionMiddleware.js';
import { rechercheController } from '../controllers/rechercheController.js';

/** Routes /api/v1/recherche : recherche globale filtrée par droits et périmètre. */
export const rechercheRoutes = Router();
rechercheRoutes.use(verificationSessionMiddleware);
rechercheRoutes.get('/', rechercheController.rechercher);
