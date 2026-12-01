import { Router } from 'express';

import { exigerActivite, exigerPermission, verificationSessionMiddleware } from '../../../../http/middlewares/verificationSessionMiddleware.js';
import { livraisonController } from '../controllers/livraisonController.js';

/** Routes /api/v1/livraisons : les livraisons se créent depuis la commande (POST /commandes-clients/:id/livraisons). */
export const livraisonRoutes = Router();

livraisonRoutes.use(verificationSessionMiddleware, exigerActivite('commercialisation'));
livraisonRoutes.get('/', exigerPermission('commandes_clients', 'consultation'), livraisonController.lister);
livraisonRoutes.get('/:id', exigerPermission('commandes_clients', 'consultation'), livraisonController.consulter);
livraisonRoutes.post('/:id/annulation', exigerPermission('commandes_clients', 'validation'), livraisonController.annuler);
