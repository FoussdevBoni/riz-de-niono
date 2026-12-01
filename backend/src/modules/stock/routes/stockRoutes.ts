import { Router } from 'express';

import {
  exigerPermission,
  verificationSessionMiddleware,
} from '../../../http/middlewares/verificationSessionMiddleware.js';
import { stockController } from '../controllers/stockController.js';

/**
 * Routes montées sous /api/v1/stock (contrat : document 04).
 * Le stock est global : son accès relève de la permission distincte du module stock.
 */
export const stockRoutes = Router();

stockRoutes.use(verificationSessionMiddleware);
stockRoutes.get('/', exigerPermission('stock', 'consultation'), stockController.lister);
stockRoutes.get('/par-produits', exigerPermission('stock', 'consultation'), stockController.parProduits);
stockRoutes.get('/conditionnements', exigerPermission('conditionnements', 'consultation'), stockController.listerConditionnements);
stockRoutes.post('/conditionnements', exigerPermission('conditionnements', 'saisie'), stockController.creerConditionnement);
stockRoutes.get('/conditionnements/:id', exigerPermission('conditionnements', 'consultation'), stockController.consulterConditionnement);
stockRoutes.post('/conditionnements/:id/annulation', exigerPermission('conditionnements', 'validation'), stockController.annulerConditionnement);
stockRoutes.get('/initial', exigerPermission('stock', 'consultation'), stockController.listerStocksInitiaux);
stockRoutes.post('/initial', exigerPermission('stock', 'validation'), stockController.creerStockInitial);
