import { MODES_PAIEMENT, type ModePaiement } from '../../reglements-fournisseurs/services/reglementFournisseurService.js';
import { avecNomsProduits } from '../../produits/services/nomsProduitsService.js';
import type { Request, Response } from 'express';

import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { lireSession } from '../../../http/middlewares/verificationSessionMiddleware.js';
import { lireParametresPagination } from '../../../http/pagination/paginationUtils.js';
import {
  estObjectId,
  lireChaine,
  lireCorps,
  lireDate,
  lireDecimal,
  lireEffacable,
  lireFiltreObjectId,
  lireFiltreValeur,
  lireIdentifiant,
  lireListe,
  lireMotif,
  lireObjectId,
  lireQuantite,
  obligatoire,
  type Donnees,
} from '../../../http/validation/validationRequete.js';
import { ACTIVITES } from '../../utilisateurs/services/utilisateurService.js';
import {
  achatService,
  STATUTS_OPERATION,
  STATUTS_RECEPTION,
  SUIVIS_ACHAT,
  type DonneesAchat,
  type EnregistrementAchat,
  type LigneAchatSaisie,
} from '../services/achatService.js';

function lireEnregistrement(valeur: unknown): EnregistrementAchat | undefined {
  if (valeur === undefined) return undefined;
  const donnees = lireCorps(valeur);
  const reception = donnees.reception === 'tout' ? 'tout' : lireListe(donnees, 'reception')?.map((element) => {
    const ligne = lireCorps(element);
    if (typeof ligne.index !== 'number' || !Number.isSafeInteger(ligne.index) || ligne.index < 0) {
      throw erreurs.donneesInvalides('La ligne à réceptionner est invalide.', { champ: 'reception' });
    }
    return { index: ligne.index, quantite: obligatoire(lireQuantite(ligne, 'quantite'), 'quantite') };
  });
  const paiement = donnees.paiement === undefined ? undefined : lireCorps(donnees.paiement);
  const mode = paiement ? obligatoire(lireChaine(paiement, 'mode', { max: 30 }), 'mode') as ModePaiement : undefined;
  if (mode && !MODES_PAIEMENT.includes(mode)) {
    throw erreurs.donneesInvalides('Choisissez un mode de règlement valide.', { champ: 'mode' });
  }
  return {
    cle_idempotence: obligatoire(lireChaine(donnees, 'cle_idempotence', { max: 100 }), 'cle_idempotence'),
    reception,
    paiement: paiement && mode ? {
      mode,
      montant: paiement.montant === 'tout' ? 'tout' : obligatoire(lireQuantite(paiement, 'montant'), 'montant'),
      date_paiement: lireDate(paiement, 'date_paiement'),
    } : undefined,
  };
}

function lireLignes(donnees: Donnees): LigneAchatSaisie[] | undefined {
  const liste = lireListe(donnees, 'lignes');
  if (liste === undefined) return undefined;
  return liste.map((element, index) => {
    const ligne = (element ?? {}) as Donnees;
    const champ = (nom: string) => `lignes[${index}].${nom}`;
    if (ligne.produit_id !== undefined && ligne.produit_id !== null && !estObjectId(ligne.produit_id)) {
      throw erreurs.donneesInvalides(`Produit invalide pour la ligne ${index}.`, { champ: champ('produit_id') });
    }
    return {
      libelle: obligatoire(lireChaine(ligne, 'libelle', { max: 200 }), champ('libelle')),
      produit_id: typeof ligne.produit_id === 'string' ? ligne.produit_id.toLowerCase() : null,
      format_id: lireEffacable(ligne, 'format_id', lireObjectId) ?? null,
      quantite: obligatoire(lireQuantite(ligne, 'quantite'), champ('quantite')),
      prix_unitaire: obligatoire(lireDecimal(ligne, 'prix_unitaire'), champ('prix_unitaire')),
    };
  });
}

function lireDonnees(corps: unknown): DonneesAchat {
  const donnees = lireCorps(corps);
  const activite = donnees.activite === null ? undefined : lireChaine(donnees, 'activite', { max: 30 });
  if (activite !== undefined && !ACTIVITES.includes(activite as (typeof ACTIVITES)[number])) {
    throw erreurs.donneesInvalides(`Valeurs autorisées pour activite : ${ACTIVITES.join(', ')}.`, { champ: 'activite' });
  }
  return {
    activite: donnees.activite === null ? null : activite as DonneesAchat['activite'],
    fournisseur_id: lireObjectId(donnees, 'fournisseur_id'),
    date_achat: lireDate(donnees, 'date_achat'),
    site_id: lireEffacable(donnees, 'site_id', lireObjectId),
    campagne_id: lireEffacable(donnees, 'campagne_id', lireObjectId),
    unite_transformation_id: lireEffacable(donnees, 'unite_transformation_id', lireObjectId),
    date_reception_prevue: lireEffacable(donnees, 'date_reception_prevue', lireDate),
    date_paiement_prevue: lireEffacable(donnees, 'date_paiement_prevue', lireDate),
    lignes: lireLignes(donnees),
  };
}

/** Contrôleur /achats : lit la requête, appelle achatService et répond. */
export const achatController = {
  async lister(requete: Request, reponse: Response) {
    const query = requete.query as Donnees;
    const pagination = lireParametresPagination(query);
    const filtres = {
      activite: lireFiltreValeur(query, 'activite', [...ACTIVITES, 'general'] as const),
      fournisseur_id: lireFiltreObjectId(query, 'fournisseur_id'),
      statut: lireFiltreValeur(query, 'statut', STATUTS_OPERATION),
      statut_reception: lireFiltreValeur(query, 'statut_reception', STATUTS_RECEPTION),
      suivi: lireFiltreValeur(query, 'suivi', SUIVIS_ACHAT),
    };
    reponse.json(await avecNomsProduits(await achatService.lister(lireSession(reponse), filtres, pagination)));
  },

  async consulter(requete: Request, reponse: Response) {
    reponse.json(await avecNomsProduits(await achatService.consulter(lireSession(reponse), lireIdentifiant(requete.params.id))));
  },

  async creer(requete: Request, reponse: Response) {
    const donnees = lireDonnees(requete.body);
    const achat = await achatService.creer(lireSession(reponse), {
      ...donnees,
      fournisseur_id: obligatoire(donnees.fournisseur_id, 'fournisseur_id'),
      date_achat: obligatoire(donnees.date_achat, 'date_achat'),
      lignes: obligatoire(donnees.lignes, 'lignes'),
    }, lireEnregistrement(lireCorps(requete.body).enregistrement));
    reponse.status(201).json(achat);
  },

  async modifier(requete: Request, reponse: Response) {
    const id = lireIdentifiant(requete.params.id);
    reponse.json(await achatService.modifier(lireSession(reponse), id, lireDonnees(requete.body)));
  },

  async valider(requete: Request, reponse: Response) {
    reponse.json(await achatService.valider(lireSession(reponse), lireIdentifiant(requete.params.id)));
  },

  async receptionner(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body ?? {});
    const lignes = lireListe(donnees, 'lignes');
    const demande = lignes === undefined ? undefined : {
      cle_idempotence: obligatoire(lireChaine(donnees, 'cle_idempotence', { max: 100 }), 'cle_idempotence'),
      lignes: lignes.map((element) => {
        const ligne = lireCorps(element);
        return {
          ligne_id: obligatoire(lireObjectId(ligne, 'ligne_id'), 'ligne_id'),
          quantite: obligatoire(lireQuantite(ligne, 'quantite'), 'quantite'),
        };
      }),
    };
    reponse.json(await achatService.receptionner(lireSession(reponse), lireIdentifiant(requete.params.id), demande));
  },

  async avoirsDisponibles(requete: Request, reponse: Response) {
    reponse.json({ items: await achatService.avoirsDisponibles(lireSession(reponse), lireIdentifiant(requete.params.id)) });
  },

  async utiliserAvoir(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    reponse.json(await achatService.utiliserAvoir(lireSession(reponse), lireIdentifiant(requete.params.id), {
      achat_source_id: obligatoire(lireObjectId(donnees, 'achat_source_id'), 'achat_source_id'),
      retour_id: obligatoire(lireObjectId(donnees, 'retour_id'), 'retour_id'),
      montant: obligatoire(lireQuantite(donnees, 'montant'), 'montant'),
      cle: obligatoire(lireChaine(donnees, 'cle_idempotence', { max: 100 }), 'cle_idempotence'),
    }));
  },

  async annulerUtilisationAvoir(requete: Request, reponse: Response) {
    reponse.json(await achatService.annulerUtilisationAvoir(
      lireSession(reponse), lireIdentifiant(requete.params.id), lireIdentifiant(requete.params.utilisationId), lireMotif(requete.body),
    ));
  },

  async annulerRetour(requete: Request, reponse: Response) {
    reponse.json(await achatService.annulerRetour(
      lireSession(reponse), lireIdentifiant(requete.params.id), lireIdentifiant(requete.params.retourId), lireMotif(requete.body),
    ));
  },

  async retourner(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    const traitement = obligatoire(lireFiltreValeur(donnees, 'traitement', ['aucun', 'avoir', 'remboursement'] as const), 'traitement');
    const mode = traitement === 'remboursement'
      ? obligatoire(lireFiltreValeur(donnees, 'mode', MODES_PAIEMENT), 'mode')
      : undefined;
    const lignes = obligatoire(lireListe(donnees, 'lignes'), 'lignes').map((element) => {
      const ligne = lireCorps(element);
      return {
        ligne_id: obligatoire(lireObjectId(ligne, 'ligne_id'), 'ligne_id'),
        quantite: obligatoire(lireQuantite(ligne, 'quantite'), 'quantite'),
      };
    });
    reponse.json(await achatService.retourner(lireSession(reponse), lireIdentifiant(requete.params.id), {
      traitement, mode, lignes, motif: lireMotif(requete.body),
      cle_idempotence: obligatoire(lireChaine(donnees, 'cle_idempotence', { max: 100 }), 'cle_idempotence'),
    }));
  },

  async annuler(requete: Request, reponse: Response) {
    const id = lireIdentifiant(requete.params.id);
    reponse.json(await achatService.annuler(lireSession(reponse), id, lireMotif(requete.body)));
  },
};
