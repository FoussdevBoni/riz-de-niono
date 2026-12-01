import type { Request, Response } from 'express';

import { lireSession } from '../../../http/middlewares/verificationSessionMiddleware.js';
import { lireParametresPagination } from '../../../http/pagination/paginationUtils.js';
import { lireFiltreBooleen, lireIdentifiant, obligatoire, type Donnees } from '../../../http/validation/validationRequete.js';
import { lireDonneesTiers } from '../../commercialisation/clients/controllers/clientController.js';
import { fournisseurService } from '../services/fournisseurService.js';

/** Contrôleur /fournisseurs. */
export const fournisseurController = {
  async lister(requete: Request, reponse: Response) {
    const query = requete.query as Donnees;
    const q = typeof query.q === 'string' ? query.q.slice(0, 100) : undefined;
    reponse.json(await fournisseurService.lister({ actif: lireFiltreBooleen(query, 'actif'), q }, lireParametresPagination(query)));
  },

  async rapprocher(requete: Request, reponse: Response) {
    const query = requete.query as Donnees;
    const valeur = (nom: string) => (typeof query[nom] === 'string' ? String(query[nom]).slice(0, 150) : null);
    reponse.json({ items: await fournisseurService.rapprocher({ nom: valeur('nom'), telephone: valeur('telephone'), email: valeur('email') }) });
  },

  async consulter(requete: Request, reponse: Response) {
    reponse.json(await fournisseurService.consulter(lireIdentifiant(requete.params.id)));
  },

  async creer(requete: Request, reponse: Response) {
    const donnees = lireDonneesTiers(requete.body);
    reponse.status(201).json(await fournisseurService.creer(lireSession(reponse), { ...donnees, nom: obligatoire(donnees.nom, 'nom') }));
  },

  async modifier(requete: Request, reponse: Response) {
    reponse.json(await fournisseurService.modifier(lireSession(reponse), lireIdentifiant(requete.params.id), lireDonneesTiers(requete.body)));
  },
};
