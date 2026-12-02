import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';

import { adresseVisiteur, sitePublicController } from '../controllers/sitePublicController.js';

/**
 * Routes publiques /api/v1/site (docs/v2/08 §3) : sans session, contenus publiés uniquement.
 * Les envois sont limités par visiteur (10 par formulaire et par quart d'heure).
 */
export const sitePublicRoutes = Router();

function limiteEnvois(): RequestHandler {
  return rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (requete) => adresseVisiteur(requete),
    validate: { keyGeneratorIpFallback: false },
    handler: (_requete, reponse) => {
      reponse.status(429).json({ erreur: { code: 'trop_de_tentatives', message: 'Trop d’envois. Réessayez dans quelques minutes.' } });
    },
  });
}

// Les lectures publiques peuvent être mises en cache une minute par le CDN.
const cache: RequestHandler = (_requete, reponse, suivant) => {
  reponse.setHeader('Cache-Control', 'public, max-age=60');
  suivant();
};

sitePublicRoutes.get('/parametres', cache, sitePublicController.parametres);
sitePublicRoutes.get('/pages/:slug', cache, sitePublicController.page);
sitePublicRoutes.get('/actualites', cache, sitePublicController.actualites);
sitePublicRoutes.get('/actualites/:slug', cache, sitePublicController.actualite);
sitePublicRoutes.get('/produits', cache, sitePublicController.produits);
sitePublicRoutes.get('/produits/:slug', cache, sitePublicController.produit);
sitePublicRoutes.get('/sitemap', cache, sitePublicController.sitemap);
sitePublicRoutes.post('/devis', limiteEnvois(), sitePublicController.devis);
sitePublicRoutes.post('/contact', limiteEnvois(), sitePublicController.message('contact'));
sitePublicRoutes.post('/collaboration', limiteEnvois(), sitePublicController.message('collaboration'));
