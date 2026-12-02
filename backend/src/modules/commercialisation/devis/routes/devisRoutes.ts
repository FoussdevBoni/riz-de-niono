import { Router } from 'express';

import { exigerActivite, exigerPermission, verificationSessionMiddleware } from '../../../../http/middlewares/verificationSessionMiddleware.js';
import { devisController } from '../controllers/devisController.js';

/** Routes /api/v1/devis : devis manuels et demandes reçues du site, gérés dans Ventes. */
export const devisRoutes = Router();

devisRoutes.use(verificationSessionMiddleware, exigerActivite('commercialisation'));
devisRoutes.get('/', exigerPermission('devis', 'consultation'), devisController.lister);
devisRoutes.post('/', exigerPermission('devis', 'saisie'), devisController.creer);
devisRoutes.get('/:id', exigerPermission('devis', 'consultation'), devisController.consulter);
devisRoutes.patch('/:id', exigerPermission('devis', 'saisie'), devisController.modifier);
devisRoutes.post('/:id/statut', exigerPermission('devis', 'saisie'), devisController.changerStatut);
devisRoutes.post('/:id/notes', exigerPermission('devis', 'saisie'), devisController.ajouterNote);
devisRoutes.post('/:id/conversion', exigerPermission('devis', 'validation'), exigerPermission('commandes_clients', 'saisie'), devisController.convertir);
