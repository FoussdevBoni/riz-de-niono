import type { Request, Response } from 'express';

import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { lireSession } from '../../../http/middlewares/verificationSessionMiddleware.js';
import { lireLignesVente } from '../../../http/validation/lignesVenteRequete.js';
import { lireChaine, lireCorps, lireDate, lireDecimal, lireFiltreValeur, lireObjectId, lireQuantite, obligatoire, type Donnees } from '../../../http/validation/validationRequete.js';
import { avecNomsProduits } from '../../produits/services/nomsProduitsService.js';
import { ACTIVITES_VENTE } from '../services/venteService.js';
import { venteRapideService } from '../services/venteRapideService.js';

const MODES = ['especes', 'virement', 'cheque', 'mobile_money'] as const;

/** POST /ventes/rapide : vente, mise en sacs, paiement et avoir en une saisie. */
export async function enregistrerVenteRapide(requete: Request, reponse: Response) {
  const donnees = lireCorps(requete.body);
  const lignes = obligatoire(lireLignesVente(donnees), 'lignes').map((ligne, index) => {
    const brute = ((donnees.lignes as Donnees[])[index] ?? {}) as Donnees;
    const sacs = brute.mise_en_sacs as Donnees | undefined | null;
    return {
      ...ligne,
      mise_en_sacs: sacs
        ? { source_format_id: lireObjectId(sacs, 'source_format_id') ?? null, perte_base: lireDecimal(sacs, 'perte_base'), motif_perte: lireChaine(sacs, 'motif_perte', { max: 200 }) ?? null }
        : null,
    };
  });
  const paiement = donnees.paiement as Donnees | undefined | null;
  const avoir = donnees.avoir as Donnees | undefined | null;
  const nouveau = donnees.nouveau_client as Donnees | undefined | null;
  const mode = paiement ? (lireFiltreValeur(paiement, 'mode', MODES) ?? 'especes') : 'especes';
  if (paiement && !lireQuantite(paiement, 'montant')) throw erreurs.donneesInvalides('Indiquer le montant reçu.', { champ: 'paiement.montant' });
  const cle = requete.headers['idempotency-key'];
  const vente = await venteRapideService.enregistrer(lireSession(reponse), {
    client_id: lireObjectId(donnees, 'client_id') ?? null,
    nouveau_client: nouveau ? { nom: obligatoire(lireChaine(nouveau, 'nom', { max: 150 }), 'nouveau_client.nom'), telephone: lireChaine(nouveau, 'telephone', { max: 30 }) ?? null, email: lireChaine(nouveau, 'email', { max: 150 }) ?? null } : null,
    activite: lireFiltreValeur(donnees, 'activite', ACTIVITES_VENTE) ?? 'commercialisation',
    date_vente: lireDate(donnees, 'date_vente') ?? new Date(),
    lignes,
    paiement: paiement ? { montant: lireQuantite(paiement, 'montant')!, mode, reference: lireChaine(paiement, 'reference', { max: 100 }) ?? null } : null,
    avoir: avoir ? { avoir_id: obligatoire(lireObjectId(avoir, 'avoir_id'), 'avoir.avoir_id'), montant: obligatoire(lireQuantite(avoir, 'montant'), 'avoir.montant') } : null,
    cle_idempotence: typeof cle === 'string' ? cle.slice(0, 100) : null,
  });
  reponse.status(201).json(await avecNomsProduits(vente));
}
