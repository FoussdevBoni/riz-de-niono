import type { Request, Response } from 'express';

import { lireSession } from '../../../../http/middlewares/verificationSessionMiddleware.js';
import { lireParametresPagination } from '../../../../http/pagination/paginationUtils.js';
import {
  lireBooleen,
  lireChaine,
  lireCorps,
  lireEffacable,
  lireEmail,
  lireFiltreBooleen,
  lireFiltreValeur,
  lireIdentifiant,
  obligatoire,
  type Donnees,
} from '../../../../http/validation/validationRequete.js';
import { clientService, type DonneesClient } from '../services/clientService.js';

const texte = (max: number) => (d: Donnees, champ: string) => lireChaine(d, champ, { max });

export function lireDonneesTiers(corps: unknown): DonneesClient {
  const donnees = lireCorps(corps);
  return {
    nom: lireChaine(donnees, 'nom', { max: 150 }),
    type: lireFiltreValeur(donnees, 'type', ['particulier', 'entreprise'] as const),
    entreprise: lireEffacable(donnees, 'entreprise', texte(150)),
    telephone: lireEffacable(donnees, 'telephone', texte(30)),
    email: lireEffacable(donnees, 'email', (d, champ) => lireEmail(d, champ)),
    adresse: lireEffacable(donnees, 'adresse', texte(300)),
    ville: lireEffacable(donnees, 'ville', texte(100)),
    notes: lireEffacable(donnees, 'notes', texte(1000)),
    actif: lireBooleen(donnees, 'actif'),
  };
}

/** Contrôleur /clients. */
export const clientController = {
  async lister(requete: Request, reponse: Response) {
    const query = requete.query as Donnees;
    const q = typeof query.q === 'string' ? query.q.slice(0, 100) : undefined;
    reponse.json(await clientService.lister({ actif: lireFiltreBooleen(query, 'actif'), q }, lireParametresPagination(query)));
  },

  async rapprocher(requete: Request, reponse: Response) {
    const query = requete.query as Donnees;
    const valeur = (nom: string) => (typeof query[nom] === 'string' ? String(query[nom]).slice(0, 150) : null);
    reponse.json({ items: await clientService.rapprocher({ nom: valeur('nom'), telephone: valeur('telephone'), email: valeur('email') }) });
  },

  async consulter(requete: Request, reponse: Response) {
    reponse.json(await clientService.consulter(lireSession(reponse), lireIdentifiant(requete.params.id)));
  },

  async creer(requete: Request, reponse: Response) {
    const donnees = lireDonneesTiers(requete.body);
    reponse.status(201).json(await clientService.creer(lireSession(reponse), { ...donnees, nom: obligatoire(donnees.nom, 'nom') }));
  },

  async modifier(requete: Request, reponse: Response) {
    reponse.json(await clientService.modifier(lireSession(reponse), lireIdentifiant(requete.params.id), lireDonneesTiers(requete.body)));
  },
};
