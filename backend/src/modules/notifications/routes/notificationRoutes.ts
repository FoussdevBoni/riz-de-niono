import { Router } from 'express';

import { verificationSessionMiddleware } from '../../../http/middlewares/verificationSessionMiddleware.js';
import { notificationController } from '../controllers/notificationController.js';

/** Routes /api/v1/notifications : notifications de l'utilisateur connecté. */
export const notificationRoutes = Router();
notificationRoutes.use(verificationSessionMiddleware);
notificationRoutes.get('/', notificationController.lister);
notificationRoutes.post('/lecture', notificationController.toutMarquerLu);
notificationRoutes.post('/:id/lecture', notificationController.marquerLue);
