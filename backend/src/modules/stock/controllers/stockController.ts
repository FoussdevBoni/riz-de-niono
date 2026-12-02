import type { Request, Response } from 'express';

import { lireSession } from '../../../http/middlewares/verificationSessionMiddleware.js';
import { lireParametresPagination } from '../../../http/pagination/paginationUtils.js';
import {
  estObjectId,
  lireChaine,
  lireCorps,
  lireDate,
  lireDecimal,
  lireFiltreBooleen,
  lireFiltreObjectId,
  lireIdentifiant,
  lireListe,
  lireMotif,
  lireObjectId,
  lireQuantite,
  obligatoire,
  type Donnees,
} from '../../../http/validation/validationRequete.js';
import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { conditionnementService, type DonneesConditionnement } from '../../conditionnements/services/conditionnementService.js';
import { avecNomsProduits } from '../../produits/services/nomsProduitsService.js';
import { stockInitialService } from '../services/stockInitialService.js';
import { stockService } from '../services/stockService.js';

function lireQuantiteFormat(donnees: Donnees, champ: string): { format_id: string; quantite: string } {
  const valeur = (donnees[champ] ?? {}) as Donnees;
  return { format_id: obligatoire(lireObjectId(valeur, 'format_id'), `${champ}.format_id`), quantite: obligatoire(lireQuantite(valeur, 'quantite'), `${champ}.quantite`) };
}

function cle(requete: Request): string | null {
  const valeur = requete.headers['idempotency-key'];
  return typeof valeur === 'string' && valeur.length <= 100 ? valeur : null;
}

/** Contrôleur /stock : stock par format, stock initial, mises en sacs et changements de format. */
export const stockController = {
  async lister(requete: Request, reponse: Response) {
    const query = requete.query as Donnees;
    const filtres = {
      produit_id: lireFiltreObjectId(query, 'produit_id'),
      format_id: lireFiltreObjectId(query, 'format_id'),
      avec_quantite: lireFiltreBooleen(query, 'avec_quantite'),
      sous_seuil: lireFiltreBooleen(query, 'sous_seuil'),
    };
    reponse.json(await avecNomsProduits(await stockService.listerStocks(filtres, lireParametresPagination(query))));
  },

  /** Stock des produits demandés (formulaires : quantités libres par format). */
  async parProduits(requete: Request, reponse: Response) {
    const ids = String(requete.query.produit_ids ?? '')
      .split(',')
      .filter((id) => estObjectId(id));
    reponse.json({ items: await stockService.stocksDesProduits(ids.slice(0, 100)) });
  },

  async listerConditionnements(requete: Request, reponse: Response) {
    const query = requete.query as Donnees;
    reponse.json(await avecNomsProduits(await conditionnementService.lister({ produit_id: lireFiltreObjectId(query, 'produit_id') }, lireParametresPagination(query))));
  },

  async consulterConditionnement(requete: Request, reponse: Response) {
    reponse.json(await avecNomsProduits(await conditionnementService.consulter(lireIdentifiant(requete.params.id))));
  },

  async creerConditionnement(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    const destinations = (lireListe(donnees, 'destinations') ?? []).map((element, index) => {
      const ligne = (element ?? {}) as Donnees;
      return { format_id: obligatoire(lireObjectId(ligne, 'format_id'), `destinations[${index}].format_id`), quantite: obligatoire(lireQuantite(ligne, 'quantite'), `destinations[${index}].quantite`) };
    });
    const emballages = (lireListe(donnees, 'emballages') ?? []).map((element, index) => {
      const ligne = (element ?? {}) as Donnees;
      return {
        produit_id: obligatoire(lireObjectId(ligne, 'produit_id'), `emballages[${index}].produit_id`),
        format_id: lireObjectId(ligne, 'format_id') ?? null,
        quantite: obligatoire(lireQuantite(ligne, 'quantite'), `emballages[${index}].quantite`),
      };
    });
    const commandeId = lireObjectId(donnees, 'commande_id');
    const ligneId = lireObjectId(donnees, 'ligne_commande_id');
    if (commandeId && !ligneId) throw erreurs.donneesInvalides('Indiquer la ligne de commande.', { champ: 'ligne_commande_id' });
    const demande: DonneesConditionnement = {
      produit_id: obligatoire(lireObjectId(donnees, 'produit_id'), 'produit_id'),
      date: lireDate(donnees, 'date'),
      source: lireQuantiteFormat(donnees, 'source'),
      destinations,
      perte_base: lireDecimal(donnees, 'perte_base'),
      motif_perte: lireChaine(donnees, 'motif_perte', { max: 300 }) ?? null,
      emballages,
      frais: lireDecimal(donnees, 'frais'),
      commande: commandeId && ligneId ? { commande_id: commandeId, ligne_commande_id: ligneId } : null,
      note: lireChaine(donnees, 'note', { max: 500 }) ?? null,
      cle_idempotence: cle(requete),
    };
    reponse.status(201).json(await avecNomsProduits(await conditionnementService.creer(lireSession(reponse), demande)));
  },

  async annulerConditionnement(requete: Request, reponse: Response) {
    reponse.json(await conditionnementService.annuler(lireSession(reponse), lireIdentifiant(requete.params.id), lireMotif(requete.body)));
  },

  async listerStocksInitiaux(requete: Request, reponse: Response) {
    reponse.json(await avecNomsProduits(await stockInitialService.lister(lireParametresPagination(requete.query as Donnees))));
  },

  async creerStockInitial(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    const lignes = (lireListe(donnees, 'lignes') ?? []).map((element, index) => {
      const ligne = (element ?? {}) as Donnees;
      return {
        produit_id: obligatoire(lireObjectId(ligne, 'produit_id'), `lignes[${index}].produit_id`),
        format_id: lireObjectId(ligne, 'format_id') ?? null,
        quantite: obligatoire(lireQuantite(ligne, 'quantite'), `lignes[${index}].quantite`),
        cout_unitaire: lireDecimal(ligne, 'cout_unitaire') ?? null,
      };
    });
    const resultat = await stockInitialService.creer(lireSession(reponse), {
      date: lireDate(donnees, 'date') ?? new Date(),
      lignes,
      note: lireChaine(donnees, 'note', { max: 500 }) ?? null,
      cle_idempotence: cle(requete),
    });
    reponse.status(201).json(resultat);
  },
};
