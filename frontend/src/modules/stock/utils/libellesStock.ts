import type { SensMouvement, TypeOrigine } from '../types/stockTypes';

export const LIBELLES_SENS: Record<SensMouvement, string> = { entree: 'Entrée', sortie: 'Sortie' };

export const LIBELLES_ORIGINE: Record<TypeOrigine, string> = {
  production: 'Récolte',
  operation_agricole: 'Travaux agricoles',
  achat: 'Achat',
  operation_transformation: 'Transformation',
  vente: 'Vente',
  retour_client: 'Retour client',
  inventaire: 'Inventaire',
  manuel: 'Écriture manuelle',
  correction: 'Correction',
  conditionnement: 'Mise en sacs',
  livraison: 'Livraison',
  reception_achat: 'Réception d’achat',
  retour_fournisseur: 'Retour au fournisseur',
  stock_initial: 'Stock de départ',
  rattachement_produit: 'Rapprochement de produits',
};

export const OPTIONS_SENS = (Object.keys(LIBELLES_SENS) as SensMouvement[]).map((sens) => ({ valeur: sens, libelle: LIBELLES_SENS[sens] }));

export const OPTIONS_ORIGINE = (Object.keys(LIBELLES_ORIGINE) as TypeOrigine[]).map((type) => ({
  valeur: type,
  libelle: LIBELLES_ORIGINE[type],
}));
