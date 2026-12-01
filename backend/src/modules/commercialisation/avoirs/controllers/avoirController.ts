import type { Request, Response } from 'express';
import { Router } from 'express';

import { exigerPermission, lireSession, verificationSessionMiddleware } from '../../../../http/middlewares/verificationSessionMiddleware.js';
import { lireParametresPagination } from '../../../../http/pagination/paginationUtils.js';
import {
  lireChaine,
  lireCorps,
  lireDate,
  lireFiltreBooleen,
  lireFiltreObjectId,
  lireIdentifiant,
  lireMotif,
  lireObjectId,
  lireQuantite,
  obligatoire,
  type Donnees,
} from '../../../../http/validation/validationRequete.js';
import { erreurs } from '../../../../http/erreurs/erreurApplication.js';
import { avoirService } from '../services/avoirService.js';

const MODES = ['especes', 'virement', 'cheque', 'mobile_money'];

export const avoirController = {
  async lister(requete: Request, reponse: Response) {
    const query = requete.query as Donnees;
    reponse.json(await avoirService.lister({ client_id: lireFiltreObjectId(query, 'client_id'), actifs: lireFiltreBooleen(query, 'actifs') }, lireParametresPagination(query)));
  },
  async consulter(requete: Request, reponse: Response) {
    reponse.json(await avoirService.consulter(lireIdentifiant(requete.params.id)));
  },
  /** Geste commercial (les avoirs de retour naissent de la validation du retour). */
  async creer(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    reponse.status(201).json(
      await avoirService.creer(lireSession(reponse), {
        client_id: obligatoire(lireObjectId(donnees, 'client_id'), 'client_id'),
        origine: { type: 'geste_commercial', id: null },
        montant: obligatoire(lireQuantite(donnees, 'montant'), 'montant'),
        motif: lireChaine(donnees, 'motif', { max: 300 }) ?? null,
      }),
    );
  },
  async utiliser(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    reponse.json(
      await avoirService.utiliser(lireSession(reponse), lireIdentifiant(requete.params.id), obligatoire(lireObjectId(donnees, 'vente_id'), 'vente_id'), obligatoire(lireQuantite(donnees, 'montant'), 'montant')),
    );
  },
  async rembourser(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    const mode = lireChaine(donnees, 'mode', { max: 30 }) ?? 'especes';
    if (!MODES.includes(mode)) throw erreurs.donneesInvalides('Mode de paiement inconnu.', { champ: 'mode' });
    reponse.json(
      await avoirService.rembourser(lireSession(reponse), lireIdentifiant(requete.params.id), {
        montant: obligatoire(lireQuantite(donnees, 'montant'), 'montant'),
        mode,
        date: lireDate(donnees, 'date'),
        reference: lireChaine(donnees, 'reference', { max: 100 }) ?? null,
      }),
    );
  },
  async annulerMouvement(requete: Request, reponse: Response) {
    reponse.json(await avoirService.annulerMouvement(lireSession(reponse), lireIdentifiant(requete.params.id), lireIdentifiant(requete.params.mouvementId)));
  },
  async annuler(requete: Request, reponse: Response) {
    reponse.json(await avoirService.annuler(lireSession(reponse), lireIdentifiant(requete.params.id), lireMotif(requete.body)));
  },
};

/** Routes /api/v1/avoirs. */
export const avoirRoutes = Router();
avoirRoutes.use(verificationSessionMiddleware);
avoirRoutes.get('/', exigerPermission('avoirs', 'consultation'), avoirController.lister);
avoirRoutes.post('/', exigerPermission('avoirs', 'validation'), avoirController.creer);
avoirRoutes.get('/:id', exigerPermission('avoirs', 'consultation'), avoirController.consulter);
avoirRoutes.post('/:id/utilisations', exigerPermission('avoirs', 'saisie'), avoirController.utiliser);
avoirRoutes.post('/:id/remboursements', exigerPermission('avoirs', 'validation'), avoirController.rembourser);
avoirRoutes.post('/:id/mouvements/:mouvementId/annulation', exigerPermission('avoirs', 'validation'), avoirController.annulerMouvement);
avoirRoutes.post('/:id/annulation', exigerPermission('avoirs', 'validation'), avoirController.annuler);
