import type { Request, Response } from 'express';

import { erreurs } from '../../../../http/erreurs/erreurApplication.js';
import { lireSession } from '../../../../http/middlewares/verificationSessionMiddleware.js';
import { lireParametresPagination } from '../../../../http/pagination/paginationUtils.js';
import {
  estObjectId,
  lireBooleen,
  lireChaine,
  lireCorps,
  lireDate,
  lireDecimal,
  lireEffacable,
  lireFiltreBooleen,
  lireFiltreObjectId,
  lireFiltreValeur,
  lireIdentifiant,
  lireListe,
  lireObjectId,
  lireQuantite,
  obligatoire,
  type Donnees,
} from '../../../../http/validation/validationRequete.js';
import { devisService, STATUTS_DEVIS, type DemandeurDevis, type LigneDevisSaisie } from '../services/devisService.js';

const texte = (max: number) => (d: Donnees, champ: string) => lireChaine(d, champ, { max });

export function lireLignesDevis(donnees: Donnees): LigneDevisSaisie[] | undefined {
  const liste = lireListe(donnees, 'lignes');
  if (liste === undefined) return undefined;
  if (liste.length > 50) throw erreurs.donneesInvalides('50 produits au plus par demande.', { champ: 'lignes' });
  return liste.map((element, index) => {
    const ligne = (element ?? {}) as Donnees;
    if (!estObjectId(ligne.produit_id)) throw erreurs.donneesInvalides(`Produit invalide (ligne ${index + 1}).`, { champ: `lignes[${index}].produit_id` });
    return {
      produit_id: ligne.produit_id.toLowerCase(),
      format_id: lireObjectId(ligne, 'format_id') ?? null,
      quantite: obligatoire(lireQuantite(ligne, 'quantite'), `lignes[${index}].quantite`),
      prix_propose: lireDecimal(ligne, 'prix_propose') ?? null,
    };
  });
}

export function lireDemandeur(donnees: Donnees): DemandeurDevis {
  const valeur = (donnees.demandeur ?? {}) as Donnees;
  return {
    nom: obligatoire(lireChaine(valeur, 'nom', { max: 150 }), 'demandeur.nom'),
    entreprise: lireChaine(valeur, 'entreprise', { max: 150 }) ?? null,
    telephone: lireChaine(valeur, 'telephone', { max: 30 }) ?? null,
    email: lireChaine(valeur, 'email', { max: 150 }) ?? null,
    lieu_livraison: lireChaine(valeur, 'lieu_livraison', { max: 200 }) ?? null,
    message: lireChaine(valeur, 'message', { max: 2000 }) ?? null,
  };
}

export const devisController = {
  async lister(requete: Request, reponse: Response) {
    const query = requete.query as Donnees;
    const filtres = {
      statut: lireFiltreValeur(query, 'statut', STATUTS_DEVIS),
      origine: lireFiltreValeur(query, 'origine', ['site', 'manuel'] as const),
      client_id: lireFiltreObjectId(query, 'client_id'),
      a_traiter: lireFiltreBooleen(query, 'a_traiter'),
    };
    reponse.json(await devisService.lister(filtres, lireParametresPagination(query)));
  },

  async consulter(requete: Request, reponse: Response) {
    reponse.json(await devisService.consulter(lireIdentifiant(requete.params.id)));
  },

  async creer(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    const devis = await devisService.creer(lireSession(reponse), {
      origine: 'manuel',
      demandeur: lireDemandeur(donnees),
      client_id: lireObjectId(donnees, 'client_id') ?? null,
      lignes: obligatoire(lireLignesDevis(donnees), 'lignes'),
      valide_jusqu_au: lireDate(donnees, 'valide_jusqu_au') ?? null,
    });
    reponse.status(201).json(devis);
  },

  async modifier(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    const demandeur = donnees.demandeur as Donnees | undefined;
    reponse.json(
      await devisService.modifier(lireSession(reponse), lireIdentifiant(requete.params.id), {
        lignes: lireLignesDevis(donnees),
        client_id: lireEffacable(donnees, 'client_id', lireObjectId),
        valide_jusqu_au: lireEffacable(donnees, 'valide_jusqu_au', lireDate),
        demandeur: demandeur
          ? {
              nom: lireChaine(demandeur, 'nom', { max: 150 }),
              entreprise: lireEffacable(demandeur, 'entreprise', texte(150)),
              telephone: lireEffacable(demandeur, 'telephone', texte(30)),
              email: lireEffacable(demandeur, 'email', texte(150)),
              lieu_livraison: lireEffacable(demandeur, 'lieu_livraison', texte(200)),
            }
          : undefined,
      }),
    );
  },

  async changerStatut(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    const statut = obligatoire(lireFiltreValeur(donnees, 'statut', STATUTS_DEVIS), 'statut');
    reponse.json(await devisService.changerStatut(lireSession(reponse), lireIdentifiant(requete.params.id), statut, lireChaine(donnees, 'note', { max: 1000 }) ?? null));
  },

  async ajouterNote(requete: Request, reponse: Response) {
    const donnees = lireCorps(requete.body);
    reponse.json(await devisService.ajouterNote(lireSession(reponse), lireIdentifiant(requete.params.id), obligatoire(lireChaine(donnees, 'texte', { max: 1000 }), 'texte')));
  },

  async convertir(requete: Request, reponse: Response) {
    const donnees = requete.body === undefined || requete.body === null ? {} : lireCorps(requete.body);
    reponse.json(
      await devisService.convertir(lireSession(reponse), lireIdentifiant(requete.params.id), {
        client_id: lireObjectId(donnees, 'client_id') ?? null,
        creer_client: lireBooleen(donnees, 'creer_client') ?? false,
        date_livraison_prevue: lireDate(donnees, 'date_livraison_prevue') ?? null,
      }),
    );
  },
};
