import { Router } from 'express';

import { verificationSessionMiddleware } from '../../../http/middlewares/verificationSessionMiddleware.js';
import { authentificationController } from '../controllers/authentificationController.js';

/**
 * Routes montées sous /api/v1/auth (contrat : document 04, complété par docs/v2/13-lot-0-fondations.md).
 * La limitation des tentatives est posée par creerApplication, avant ce routeur.
 */
export const authentificationRoutes = Router();

authentificationRoutes.post('/connexion', authentificationController.connecter);
authentificationRoutes.get('/session', verificationSessionMiddleware, authentificationController.lireSession);
authentificationRoutes.post('/deconnexion', verificationSessionMiddleware, authentificationController.deconnecter);
authentificationRoutes.post('/reinitialisation', authentificationController.demanderReinitialisation);
authentificationRoutes.post('/reinitialisation/confirmation', authentificationController.confirmerReinitialisation);
