import type { Request, Response } from 'express';

import { lireSession } from '../../../../http/middlewares/verificationSessionMiddleware.js';
import { lireParametresPagination } from '../../../../http/pagination/paginationUtils.js';
import { lireFiltreObjectId, lireIdentifiant, lireMotif, type Donnees } from '../../../../http/validation/validationRequete.js';
import { avecNomsProduits } from '../../../produits/services/nomsProduitsService.js';
import { livraisonService } from '../services/livraisonService.js';

export const livraisonController = {
  async lister(requete: Request, reponse: Response) {
    const query = requete.query as Donnees;
    const filtres = { commande_id: lireFiltreObjectId(query, 'commande_id'), client_id: lireFiltreObjectId(query, 'client_id') };
    reponse.json(await avecNomsProduits(await livraisonService.lister(filtres, lireParametresPagination(query))));
  },

  async consulter(requete: Request, reponse: Response) {
    reponse.json(await avecNomsProduits(await livraisonService.consulter(lireIdentifiant(requete.params.id))));
  },

  async annuler(requete: Request, reponse: Response) {
    reponse.json(await livraisonService.annuler(lireSession(reponse), lireIdentifiant(requete.params.id), lireMotif(requete.body)));
  },
};
