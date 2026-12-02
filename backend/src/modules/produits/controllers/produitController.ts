import type { Request, Response } from 'express';

import { lireSession } from '../../../http/middlewares/verificationSessionMiddleware.js';
import { lireParametresPagination } from '../../../http/pagination/paginationUtils.js';
import {
  lireBooleen,
  lireChaine,
  lireCode,
  lireCorps,
  lireDecimal,
  lireEffacable,
  lireFiltreObjectId,
  lireFiltreValeur,
  lireIdentifiant,
  lireListeValeurs,
  lireObjectId,
  obligatoire,
  type Donnees,
} from '../../../http/validation/validationRequete.js';
import { ACTIVITES } from '../../utilisateurs/services/utilisateurService.js';
import { MODES_VALORISATION, produitService, type DonneesProduit } from '../services/produitService.js';
import { formatProduitService, TYPES_FORMAT, type DonneesFormat } from '../services/formatProduitService.js';

function lireDonneesFormat(corps: unknown): DonneesFormat {
  const donnees = lireCorps(corps);
  return {
    type: lireFiltreValeur(donnees, 'type', TYPES_FORMAT),
    libelle: lireChaine(donnees, 'libelle', { max: 80 }),
    reference: lireEffacable(donnees, 'reference', (d, champ) => lireChaine(d, champ, { max: 40 })),
    contenance: lireDecimal(donnees, 'contenance'),
    prix_vente: lireEffacable(donnees, 'prix_vente', lireDecimal),
    emballage_produit_id: lireEffacable(donnees, 'emballage_produit_id', lireObjectId),
    publie: lireBooleen(donnees, 'publie'),
    actif: lireBooleen(donnees, 'actif'),
  };
}

function lireDonnees(corps: unknown): DonneesProduit {
  const donnees = lireCorps(corps);
  return {
    code: lireCode(donnees),
    nom: lireChaine(donnees, 'nom', { max: 100 }),
    categorie_id: lireObjectId(donnees, 'categorie_id'),
    unite_stock: lireChaine(donnees, 'unite_stock', { max: 20 }),
    activites: lireListeValeurs(donnees, 'activites', ACTIVITES),
    stockable: lireBooleen(donnees, 'stockable'),
    prix_vente: lireEffacable(donnees, 'prix_vente', lireDecimal),
    actif: lireBooleen(donnees, 'actif'),
    seuil_alerte: lireEffacable(donnees, 'seuil_alerte', lireDecimal),
    mode_valorisation_coproduit: lireFiltreValeur(donnees, 'mode_valorisation_coproduit', MODES_VALORISATION),
    valeur_reference: lireEffacable(donnees, 'valeur_reference', lireDecimal),
  };
}

/** Contrôleur /produits : lit la requête, appelle produitService et répond. */
export const produitController = {
  async lister(requete: Request, reponse: Response) {
    const query = requete.query as Donnees;
    const pagination = lireParametresPagination(query);
    const filtres = {
      categorie_id: lireFiltreObjectId(query, 'categorie_id'),
      inclure_formats: query.inclure_formats === 'true',
      activite: lireFiltreValeur(query, 'activite', ACTIVITES),
    };
    reponse.json(await produitService.lister(lireSession(reponse), filtres, pagination));
  },

  async consulter(requete: Request, reponse: Response) {
    reponse.json(await produitService.consulter(lireSession(reponse), lireIdentifiant(requete.params.id)));
  },

  async proposerCode(requete: Request, reponse: Response) {
    const nom = typeof requete.query.nom === 'string' ? requete.query.nom.slice(0, 120) : undefined;
    reponse.json(await produitService.proposerCode(nom));
  },

  async creer(requete: Request, reponse: Response) {
    const donnees = lireDonnees(requete.body);
    const produit = await produitService.creer(lireSession(reponse), {
      ...donnees,
      nom: obligatoire(donnees.nom, 'nom'),
      categorie_id: obligatoire(donnees.categorie_id, 'categorie_id'),
      unite_stock: obligatoire(donnees.unite_stock, 'unite_stock'),
      activites: obligatoire(donnees.activites, 'activites'),
    });
    reponse.status(201).json(produit);
  },

  async modifier(requete: Request, reponse: Response) {
    const id = lireIdentifiant(requete.params.id);
    reponse.json(await produitService.modifier(lireSession(reponse), id, lireDonnees(requete.body)));
  },

  async listerFormats(requete: Request, reponse: Response) {
    const produit = await produitService.consulter(lireSession(reponse), lireIdentifiant(requete.params.id));
    reponse.json({ items: produit.formats });
  },

  async creerFormat(requete: Request, reponse: Response) {
    const contexte = lireSession(reponse);
    const produit = await produitService.consulter(contexte, lireIdentifiant(requete.params.id));
    reponse.status(201).json(await formatProduitService.creer(contexte, produit._id, lireDonneesFormat(requete.body)));
  },

  async modifierFormat(requete: Request, reponse: Response) {
    const contexte = lireSession(reponse);
    const produit = await produitService.consulter(contexte, lireIdentifiant(requete.params.id));
    const format = await formatProduitService.lirePourProduit(produit._id, lireIdentifiant(requete.params.formatId));
    reponse.json(await formatProduitService.modifier(contexte, format._id, lireDonneesFormat(requete.body)));
  },
};
