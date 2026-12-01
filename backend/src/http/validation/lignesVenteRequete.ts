import { erreurs } from '../erreurs/erreurApplication.js';
import { estObjectId, lireDecimal, lireListe, lireQuantite, obligatoire, type Donnees } from './validationRequete.js';

/**
 * Lignes de commande, de devis ou de vente : produit_id et quantite obligatoires ; format_id et
 * prix_unitaire facultatifs (le serveur reprend alors le format d'origine et son prix, ou celui du produit).
 */
export function lireLignesVente(
  donnees: Donnees,
): { produit_id: string; format_id?: string | null; quantite: string; prix_unitaire?: string }[] | undefined {
  const liste = lireListe(donnees, 'lignes');
  if (liste === undefined) return undefined;
  return liste.map((element, index) => {
    const ligne = (element ?? {}) as Donnees;
    if (!estObjectId(ligne.produit_id)) {
      throw erreurs.donneesInvalides(`Produit invalide pour la ligne ${index}.`, { champ: `lignes[${index}].produit_id` });
    }
    if (ligne.format_id !== undefined && ligne.format_id !== null && !estObjectId(ligne.format_id)) {
      throw erreurs.donneesInvalides(`Format invalide pour la ligne ${index}.`, { champ: `lignes[${index}].format_id` });
    }
    return {
      produit_id: ligne.produit_id.toLowerCase(),
      format_id: typeof ligne.format_id === 'string' ? ligne.format_id.toLowerCase() : null,
      quantite: obligatoire(lireQuantite(ligne, 'quantite'), `lignes[${index}].quantite`),
      prix_unitaire: lireDecimal(ligne, 'prix_unitaire'),
    };
  });
}

/** Lignes d'une livraison partielle : ligne_id de la commande et quantité. */
export function lireLignesLivraison(donnees: Donnees): { ligne_id: string; quantite: string }[] | undefined {
  const liste = lireListe(donnees, 'lignes');
  if (liste === undefined) return undefined;
  return liste.map((element, index) => {
    const ligne = (element ?? {}) as Donnees;
    if (!estObjectId(ligne.ligne_id)) throw erreurs.donneesInvalides(`Ligne invalide (${index}).`, { champ: `lignes[${index}].ligne_id` });
    return { ligne_id: ligne.ligne_id.toLowerCase(), quantite: obligatoire(lireQuantite(ligne, 'quantite'), `lignes[${index}].quantite`) };
  });
}
