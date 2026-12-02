import { Router } from 'express';

import { exigerPermission, verificationSessionMiddleware } from '../../../http/middlewares/verificationSessionMiddleware.js';
import { rapportController } from '../controllers/rapportController.js';

/** Routes /api/v1/rapports : chaque rapport exige aussi la consultation de son module source (service). */
export const rapportRoutes = Router();
rapportRoutes.use(verificationSessionMiddleware);
rapportRoutes.get('/', exigerPermission('rapports', 'consultation'), rapportController.types);
rapportRoutes.get('/:type', exigerPermission('rapports', 'consultation'), rapportController.lire);
