import express from 'express';

import { configuration } from './config/configuration.js';
import { verifierConfigurationCookie } from './http/cookieSession.js';
import { apiRouter } from './http/apiRouter.js';
import { originesMiddleware } from './http/middlewares/originesMiddleware.js';
import {
  controleOrigineMiddleware,
  creerLimiteursAuthentification,
  entetesSecurite,
} from './http/middlewares/securiteMiddleware.js';
import {
  gestionErreursMiddleware,
  routeIntrouvableMiddleware,
} from './http/middlewares/gestionErreursMiddleware.js';

export interface OptionsApplication {
  /** Limites propres à cette instance (tests de la limitation) ; configuration par défaut sinon. */
  limites?: { connexionsEchouees: number; reinitialisations: number };
}

export function creerApplication(options: OptionsApplication = {}): express.Express {
  verifierConfigurationCookie();
  const application = express();
  const prefixe = configuration.prefixeApi;
  const limiteurs = creerLimiteursAuthentification(options.limites);

  application.disable('x-powered-by');
  // Derrière le proxy de l'hébergeur (Render), pour l'adresse réelle du client.
  application.set('trust proxy', 1);
  application.use(entetesSecurite);
  application.use(originesMiddleware);
  // Contrôle de disponibilité de l'hébergeur, sans session ni accès à la base.
  application.get(`${prefixe}/sante`, (_requete, reponse) => {
    reponse.json({ statut: 'ok' });
  });
  application.use(controleOrigineMiddleware);
  // Limitation des tentatives, avant la lecture du corps et le routeur.
  application.post(`${prefixe}/auth/connexion`, limiteurs.connexion);
  application.post(`${prefixe}/auth/reinitialisation`, limiteurs.reinitialisation);
  application.post(`${prefixe}/auth/reinitialisation/confirmation`, limiteurs.reinitialisation);
  application.use(express.json({ limit: '1mb' }));
  application.use(prefixe, apiRouter);
  application.use(routeIntrouvableMiddleware);
  application.use(gestionErreursMiddleware);

  return application;
}
