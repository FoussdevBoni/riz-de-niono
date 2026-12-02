import { createHash, timingSafeEqual } from 'node:crypto';

import type { Request, Response } from 'express';

import { configuration } from '../../../config/configuration.js';
import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { lireChaine, lireCorps, lireEmail, lireFiltreValeur, lireListe, lireObjectId, lireQuantite, obligatoire, type Donnees } from '../../../http/validation/validationRequete.js';
import { SOUS_TYPES_COLLABORATION, sitePublicService, type EnvoiPublic } from '../services/sitePublicService.js';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function lireSlug(valeur: unknown): string {
  if (typeof valeur !== 'string' || valeur.length > 100 || !SLUG.test(valeur)) {
    throw erreurs.donneesInvalides('Adresse invalide : lettres minuscules, chiffres et tirets.', { champ: 'slug' });
  }
  return valeur;
}

/**
 * Adresse du visiteur : celle transmise par le serveur du site public quand il s'authentifie avec la clé
 * partagée (SITE_CLE_SERVEUR), sinon l'adresse de la requête. Sans cela, tous les visiteurs relayés par
 * le serveur du site partageraient la même limite d'envois.
 */
export function adresseVisiteur(requete: Request): string {
  const cle = configuration.siteCleServeur;
  const fournie = requete.get('X-Site-Cle');
  const client = requete.get('X-Site-Client');
  if (cle && fournie && client && fournie.length === cle.length && timingSafeEqual(Buffer.from(fournie), Buffer.from(cle))) {
    return client.slice(0, 64);
  }
  return requete.ip ?? 'inconnue';
}

/** Contrôles anti-robot communs : clé d'idempotence UUID, champ piège vide, délai de saisie plausible. */
function lireEnvoi(requete: Request): { corps: Donnees; envoi: EnvoiPublic } {
  const cle = requete.get('Idempotency-Key');
  const corps = lireCorps(requete.body);
  if (!cle || !/^[0-9a-f-]{36}$/i.test(cle) || JSON.stringify(corps).length > 25_000 || corps.site_web) {
    throw erreurs.donneesInvalides('Formulaire invalide. Rechargez la page et réessayez.');
  }
  const temps = Number(corps.commence_at);
  if (!Number.isFinite(temps) || Date.now() - temps < 900 || Date.now() - temps > 7_200_000) {
    throw erreurs.donneesInvalides('Le formulaire a expiré. Rechargez la page avant de l’envoyer.');
  }
  const nom = obligatoire(lireChaine(corps, 'nom', { max: 120 }), 'nom');
  const telephone = lireChaine(corps, 'telephone', { max: 40 }) ?? null;
  const email = lireEmail(corps) ?? null;
  if (!telephone && !email) throw erreurs.donneesInvalides('Indiquez un téléphone ou un e-mail pour être recontacté.', { champ: 'telephone' });
  return { corps, envoi: { nom, telephone, email, entreprise: lireChaine(corps, 'entreprise', { max: 120 }) ?? null, cle } };
}

export const sitePublicController = {
  async parametres(_requete: Request, reponse: Response) {
    reponse.json(await sitePublicService.parametres());
  },
  async page(requete: Request, reponse: Response) {
    reponse.json(await sitePublicService.page(lireSlug(requete.params.slug)));
  },
  async actualites(_requete: Request, reponse: Response) {
    reponse.json(await sitePublicService.actualites());
  },
  async actualite(requete: Request, reponse: Response) {
    reponse.json(await sitePublicService.actualite(lireSlug(requete.params.slug)));
  },
  async produits(requete: Request, reponse: Response) {
    const query = lireCorps(requete.query);
    const page = Number(query.page ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10_000) throw erreurs.donneesInvalides('Page de catalogue invalide.');
    reponse.json(await sitePublicService.produits({ page, q: lireChaine(query, 'q', { max: 100 }), categorie_id: lireObjectId(query, 'categorie_id') }));
  },
  async produit(requete: Request, reponse: Response) {
    reponse.json(await sitePublicService.produit(lireSlug(requete.params.slug)));
  },
  async sitemap(_requete: Request, reponse: Response) {
    reponse.json(await sitePublicService.sitemap());
  },
  async devis(requete: Request, reponse: Response) {
    const { corps, envoi } = lireEnvoi(requete);
    const lignes = obligatoire(lireListe(corps, 'lignes'), 'lignes').map((element, index) => {
      const ligne = lireCorps(element);
      return {
        produit_id: obligatoire(lireObjectId(ligne, 'produit_id'), `lignes[${index}].produit_id`),
        format_id: lireObjectId(ligne, 'format_id') ?? null,
        quantite: obligatoire(lireQuantite(ligne, 'quantite'), `lignes[${index}].quantite`),
      };
    });
    const ipHash = createHash('sha256').update(adresseVisiteur(requete)).digest('hex').slice(0, 32);
    reponse.status(201).json(
      await sitePublicService.demanderDevis(
        { ...envoi, lignes, lieu_livraison: lireChaine(corps, 'lieu_livraison', { max: 240 }) ?? null, message: lireChaine(corps, 'message', { max: 3000 }) ?? null },
        ipHash,
      ),
    );
  },
  message(type: 'contact' | 'collaboration') {
    return async (requete: Request, reponse: Response) => {
      const { corps, envoi } = lireEnvoi(requete);
      reponse.status(201).json(
        await sitePublicService.envoyerMessage(type, {
          ...envoi,
          sujet: obligatoire(lireChaine(corps, 'sujet', { max: 120 }), 'sujet'),
          texte: obligatoire(lireChaine(corps, 'message', { max: 3000 }), 'message'),
          sous_type: lireFiltreValeur(corps, 'sous_type', SOUS_TYPES_COLLABORATION) ?? null,
        }),
      );
    };
  },
};
