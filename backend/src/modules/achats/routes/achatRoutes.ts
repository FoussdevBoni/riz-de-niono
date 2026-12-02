import { Router } from 'express';

import {
  exigerPermission,
  verificationSessionMiddleware,
} from '../../../http/middlewares/verificationSessionMiddleware.js';
import { achatController } from '../controllers/achatController.js';

/**
 * Routes montées sous /api/v1/achats (contrat : document 04). Module partagé par les trois activités :
 * le service contrôle l'activité de chaque achat et le site éventuel.
 */
export const achatRoutes = Router();

achatRoutes.use(verificationSessionMiddleware);
achatRoutes.get('/', exigerPermission('achats', 'consultation'), achatController.lister);
achatRoutes.post('/', exigerPermission('achats', 'saisie'), achatController.creer);
achatRoutes.get('/:id', exigerPermission('achats', 'consultation'), achatController.consulter);
achatRoutes.patch('/:id', exigerPermission('achats', 'saisie'), achatController.modifier);
achatRoutes.post('/:id/validation', exigerPermission('achats', 'validation'), achatController.valider);
achatRoutes.post('/:id/reception', exigerPermission('achats', 'validation'), achatController.receptionner);
achatRoutes.get('/:id/avoirs-disponibles', exigerPermission('achats', 'consultation'), exigerPermission('retours_fournisseurs', 'consultation'), achatController.avoirsDisponibles);
achatRoutes.post('/:id/avoirs', exigerPermission('achats', 'validation'), exigerPermission('retours_fournisseurs', 'validation'), achatController.utiliserAvoir);
achatRoutes.post('/:id/avoirs/:utilisationId/annulation',
  exigerPermission('achats', 'validation'), exigerPermission('retours_fournisseurs', 'validation'), achatController.annulerUtilisationAvoir);
achatRoutes.post('/:id/retours', exigerPermission('achats', 'consultation'), exigerPermission('retours_fournisseurs', 'validation'), achatController.retourner);
achatRoutes.post('/:id/retours/:retourId/annulation',
  exigerPermission('achats', 'consultation'), exigerPermission('retours_fournisseurs', 'validation'), achatController.annulerRetour);
achatRoutes.post('/:id/annulation', exigerPermission('achats', 'validation'), achatController.annuler);
