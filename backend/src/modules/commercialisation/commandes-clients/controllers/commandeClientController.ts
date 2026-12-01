import type { Request, Response } from 'express';

import { lireSession } from '../../../../http/middlewares/verificationSessionMiddleware.js';
import { lireParametresPagination } from '../../../../http/pagination/paginationUtils.js';
import { lireLignesLivraison, lireLignesVente } from '../../../../http/validation/lignesVenteRequete.js';
import {
  lireChaine,
  lireCorps,
  lireDate,
  lireEffacable,
  lireFiltreBooleen,
  lireFiltreObjectId,
  lireFiltreValeur,
  lireIdentifiant,
  lireObjectId,
  obligatoire,
  type Donnees,
} from '../../../../http/validation/validationRequete.js';
import { avecNomsProduits } from '../../../produits/services/nomsProduitsService.js';
import { commandeClientService, STATUTS_COMMANDE, type DonneesCommandeClient } from '../services/commandeClientService.js';

function lireDonnees(corps: unknown): DonneesCommandeClient {
  const donnees = lireCorps(corps);
  return {
    client_id: lireObjectId(donnees, 'client_id'),
    date_commande: lireDate(donnees, 'date_commande'),
    date_livraison_prevue: lireEffacable(donnees, 'date_livraison_prevue', lireDate),
    lieu_livraison: lireEffacable(donnees, 'lieu_livraison', (d, champ) => lireChaine(d, champ, { max: 200 })),
    note: lireEffacable(donnees, 'note', (d, champ) => lireChaine(d, champ, { max: 1000 })),
    lignes: lireLignesVente(donnees),
  };
}

function corpsFacultatif(corps: unknown): Donnees {
  return corps === undefined || corps === null ? {} : lireCorps(corps);
}

function cleIdempotence(requete: Request): string | null {
  const cle = requete.headers['idempotency-key'];
  return typeof cle === 'string' && cle.length <= 100 ? cle : null;
}

/** Contrôleur /commandes-clients. */
export const commandeClientController = {
  async lister(requete: Request, reponse: Response) {
    const query = requete.query as Donnees;
    const filtres = {
      client_id: lireFiltreObjectId(query, 'client_id'),
      statut: lireFiltreValeur(query, 'statut', STATUTS_COMMANDE),
      ouvertes: lireFiltreBooleen(query, 'ouvertes'),
    };
    reponse.json(await avecNomsProduits(await commandeClientService.lister(filtres, lireParametresPagination(query))));
  },

  async consulter(requete: Request, reponse: Response) {
    reponse.json(await avecNomsProduits(await commandeClientService.consulter(lireIdentifiant(requete.params.id))));
  },

  async creer(requete: Request, reponse: Response) {
    const donnees = lireDonnees(requete.body);
    const commande = await commandeClientService.creer(lireSession(reponse), {
      ...donnees,
      client_id: obligatoire(donnees.client_id, 'client_id'),
      date_commande: donnees.date_commande ?? new Date(),
      lignes: obligatoire(donnees.lignes, 'lignes'),
      cle_idempotence: cleIdempotence(requete),
    });
    reponse.status(201).json(await avecNomsProduits(commande));
  },

  async modifier(requete: Request, reponse: Response) {
    const id = lireIdentifiant(requete.params.id);
    reponse.json(await avecNomsProduits(await commandeClientService.modifier(lireSession(reponse), id, lireDonnees(requete.body))));
  },

  async reserver(requete: Request, reponse: Response) {
    reponse.json(await avecNomsProduits(await commandeClientService.reserver(lireSession(reponse), lireIdentifiant(requete.params.id))));
  },

  async expedier(requete: Request, reponse: Response) {
    reponse.json(await avecNomsProduits(await commandeClientService.expedier(lireSession(reponse), lireIdentifiant(requete.params.id))));
  },

  /** Livraison complète (corps vide) ou partielle ({ lignes: [{ ligne_id, quantite }], date_livraison }). */
  async livrer(requete: Request, reponse: Response) {
    const corps = corpsFacultatif(requete.body);
    const resultat = await commandeClientService.livrer(lireSession(reponse), lireIdentifiant(requete.params.id), {
      lignes: lireLignesLivraison(corps),
      date_livraison: lireDate(corps, 'date_livraison'),
      cle_idempotence: cleIdempotence(requete),
    });
    reponse.json(await avecNomsProduits(resultat));
  },

  async annulerReliquat(requete: Request, reponse: Response) {
    const corps = corpsFacultatif(requete.body);
    reponse.json(await commandeClientService.annulerReliquat(lireSession(reponse), lireIdentifiant(requete.params.id), lireChaine(corps, 'motif', { max: 500 }) ?? null));
  },

  async annuler(requete: Request, reponse: Response) {
    const corps = corpsFacultatif(requete.body);
    reponse.json(await commandeClientService.annuler(lireSession(reponse), lireIdentifiant(requete.params.id), lireChaine(corps, 'motif', { max: 500 }) ?? null));
  },
};
