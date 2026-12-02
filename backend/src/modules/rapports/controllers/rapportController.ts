import type { Request, Response } from 'express';

import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { lireSession } from '../../../http/middlewares/verificationSessionMiddleware.js';
import { lireCorps, lireDate, lireFiltreValeur } from '../../../http/validation/validationRequete.js';
import { rapportService, TYPES_RAPPORT, type TypeRapport } from '../services/rapportService.js';

const ACTIVITES_FILTRE = ['production', 'transformation', 'commercialisation', 'general'] as const;
const DUREE_MAX = 3 * 366 * 24 * 3600 * 1000;

/** Période par défaut : du premier jour du mois à aujourd'hui ; « au » couvre toute la journée. */
function lirePeriode(query: Record<string, unknown>): { du: Date; au: Date } {
  const maintenant = new Date();
  const du = lireDate(query, 'du') ?? new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), 1));
  const fin = lireDate(query, 'au') ?? maintenant;
  const au = new Date(Date.UTC(fin.getUTCFullYear(), fin.getUTCMonth(), fin.getUTCDate(), 23, 59, 59, 999));
  if (du > au) throw erreurs.donneesInvalides('La date de début doit précéder la date de fin.', { champ: 'du' });
  if (au.getTime() - du.getTime() > DUREE_MAX) throw erreurs.donneesInvalides('La période est limitée à trois ans.', { champ: 'du' });
  return { du, au };
}

/** Contrôleur /rapports. */
export const rapportController = {
  async types(_requete: Request, reponse: Response) {
    reponse.json({ items: rapportService.typesAutorises(lireSession(reponse)) });
  },

  async lire(requete: Request, reponse: Response) {
    const type = requete.params.type;
    if (!(TYPES_RAPPORT as readonly string[]).includes(String(type))) throw erreurs.ressourceIntrouvable('Rapport inconnu.');
    const query = lireCorps(requete.query);
    reponse.json(
      await rapportService.lire(lireSession(reponse), type as TypeRapport, {
        ...lirePeriode(query),
        activite: lireFiltreValeur(query, 'activite', ACTIVITES_FILTRE),
      }),
    );
  },
};
