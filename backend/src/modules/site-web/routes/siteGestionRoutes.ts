import { raw, Router } from 'express';

import { exigerPermission, verificationSessionMiddleware } from '../../../http/middlewares/verificationSessionMiddleware.js';
import { siteGestionController } from '../controllers/siteGestionController.js';

/** Routes /api/v1/site-gestion : administration du site intégrée à la gestion (session et droits « site_web »). */
export const siteGestionRoutes = Router();

siteGestionRoutes.use(verificationSessionMiddleware);
siteGestionRoutes.get('/apparence', exigerPermission('site_web', 'consultation'), siteGestionController.lireApparence);
siteGestionRoutes.patch('/apparence', exigerPermission('site_web', 'validation'), siteGestionController.modifierApparence);
siteGestionRoutes.get('/messages', exigerPermission('messages_site', 'consultation'), siteGestionController.listerMessages);
siteGestionRoutes.post('/messages/:id/traitement', exigerPermission('messages_site', 'saisie'), siteGestionController.traiterMessage);
siteGestionRoutes.post('/messages/:id/rattachement', exigerPermission('messages_site', 'saisie'), siteGestionController.rattacherMessage);
siteGestionRoutes.get('/medias', exigerPermission('site_web', 'consultation'), siteGestionController.listerMedias);
siteGestionRoutes.put('/medias', exigerPermission('site_web', 'saisie'), raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '4mb' }), siteGestionController.televerserMedia);
siteGestionRoutes.patch('/medias/:id', exigerPermission('site_web', 'saisie'), siteGestionController.modifierMedia);
siteGestionRoutes.delete('/medias/:id', exigerPermission('site_web', 'validation'), siteGestionController.supprimerMedia);
siteGestionRoutes.get('/produits/:id', exigerPermission('produits', 'consultation'), exigerPermission('site_web', 'consultation'), siteGestionController.lireProduit);
siteGestionRoutes.patch('/produits/:id', exigerPermission('produits', 'consultation'), exigerPermission('site_web', 'validation'), siteGestionController.publierProduit);
siteGestionRoutes.get('/:type', exigerPermission('site_web', 'consultation'), siteGestionController.listerContenus);
siteGestionRoutes.get('/:type/:slug', exigerPermission('site_web', 'consultation'), siteGestionController.lireContenu);
siteGestionRoutes.patch('/:type/:slug', exigerPermission('site_web', 'saisie'), siteGestionController.enregistrerBrouillon);
siteGestionRoutes.post('/:type/:slug/publication', exigerPermission('site_web', 'validation'), siteGestionController.publier);
siteGestionRoutes.post('/:type/:slug/retrait', exigerPermission('site_web', 'validation'), siteGestionController.depublier);
