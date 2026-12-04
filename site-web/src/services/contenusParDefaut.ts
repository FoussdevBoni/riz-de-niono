/**
 * Contenus éditoriaux par défaut du site public : affichés tant que l'administration n'a rien publié, et
 * lorsque l'API est momentanément indisponible. Toute valeur publiée depuis le tableau de bord les remplace.
 * Le script backend « demo:site » enregistre ces mêmes contenus dans le CMS de développement.
 * Règle : aucune adresse, certification, statistique ou capacité non confirmée ; seulement la présentation
 * générale des activités (production, transformation, commercialisation du riz).
 */
import type { Contenu, ImageSite } from '../types/site';

const photo = (nom: string, texte: string): ImageSite => ({ url: `/images/${nom}.jpg`, texte });

export const PHOTOS = {
  riziere: photo('riziere-office-du-niger', 'Rizière irriguée en fin de cycle'),
  inspection: photo('riziere-inspection', 'Visite d’une rizière'),
  travail: photo('travail-riziere', 'Travail en rizière'),
  recolte: photo('recolte-riz', 'Récolte du riz'),
  battage: photo('battage-recolte', 'Battage du riz après la récolte'),
  village: photo('battage-village', 'Battage du riz au village'),
  sacs: photo('sacs-de-riz', 'Riz présenté en sacs'),
  grains: photo('riz-blanc', 'Grains de riz'),
  rizerie: photo('rizerie', 'Transformation du riz en rizerie'),
  epis: photo('epis-de-riz', 'Épis de riz'),
} as const;

export const LOGO_PAR_DEFAUT: ImageSite = { url: '/logo.png', texte: 'Riz de Niono' };
export const NOM_PAR_DEFAUT = 'Riz de Niono';

const APPEL = {
  titre: 'Demander un devis',
  texte: 'Précisez en ligne les produits et les quantités souhaités.',
  bouton: 'Demander un devis',
  image: PHOTOS.riziere,
};

/**
 * Contenu par défaut de chaque page, indexé par adresse. Sections « activite » : cartes de l'accueil ;
 * « demarche » : une étape par ligne ; « titre_* » : titre et surtitre (texte) d'un bloc de l'accueil.
 */
export const CONTENUS: Record<string, Contenu> = {
  '/': {
    titre: 'Riz de Niono',
    description: 'Production, transformation et commercialisation du riz. Consultez nos produits et demandez un devis en ligne.',
    seo_titre: 'Production et vente de riz',
    seo_description: 'Production, transformation et commercialisation du riz : consultez le catalogue et demandez un devis en ligne.',
    image: PHOTOS.riziere,
    sections: [
      { modele: 'titre_activites', titre: 'De la rizière au marché', texte: 'Nos activités' },
      { modele: 'activite', titre: 'Production', texte: 'du riz', image: PHOTOS.travail },
      { modele: 'activite', titre: 'Transformation', texte: 'du paddy', image: PHOTOS.village },
      { modele: 'activite', titre: 'Commercialisation', texte: 'sur devis', image: PHOTOS.sacs },
      { modele: 'titre_produits', titre: 'Nos produits', texte: 'Catalogue' },
      { modele: 'demarche', titre: 'Votre demande en quelques minutes', texte: 'Choisissez les produits et les quantités\nEnvoyez votre demande en ligne\nRecevez une référence pour le suivi', image: PHOTOS.battage },
    ],
    appel: APPEL,
  },
  '/a-propos': {
    titre: 'À propos',
    description: 'Riz de Niono réunit la production, la transformation et la commercialisation du riz.',
    seo_titre: 'À propos',
    seo_description: 'Riz de Niono réunit la production, la transformation et la commercialisation du riz.',
    image: PHOTOS.inspection,
    sections: [
      { titre: 'Une activité centrée sur le riz', texte: 'Notre travail suit le riz à chaque étape : la culture en rizière, la transformation du paddy en riz prêt à la consommation, puis la vente aux clients.', image: PHOTOS.riziere },
      { titre: 'Une relation directe avec nos clients', texte: 'Chaque demande est traitée par notre équipe : vous indiquez les produits et les quantités souhaités, nous revenons vers vous pour préparer la commande.', image: PHOTOS.sacs },
    ],
    appel: APPEL,
  },
  '/activites': {
    titre: 'Nos activités',
    description: 'Production, transformation et commercialisation du riz.',
    seo_titre: 'Nos activités',
    seo_description: 'De la culture du riz à la vente : production, transformation et commercialisation.',
    image: PHOTOS.epis,
    sections: [
      { titre: 'Production', texte: 'La culture du riz suit le calendrier des campagnes agricoles : préparation des parcelles, mise en place de la culture, entretien, puis récolte du paddy.', image: PHOTOS.travail },
      { titre: 'Transformation', texte: 'Après la récolte, le paddy est battu puis transformé en riz prêt à la consommation, et conditionné selon les formats proposés.', image: PHOTOS.rizerie },
      { titre: 'Commercialisation', texte: 'Les produits sont proposés aux particuliers comme aux professionnels, sur devis, avec des formats adaptés à chaque besoin.', image: PHOTOS.sacs },
    ],
    appel: APPEL,
  },
  '/produits': {
    titre: 'Nos produits',
    description: 'Découvrez les produits proposés et ajoutez-les à votre demande de devis.',
    seo_titre: 'Nos produits',
    seo_description: 'Catalogue des produits à base de riz, avec demande de devis en ligne.',
    image: PHOTOS.grains,
    sections: [],
    appel: { ...APPEL, titre: 'Un besoin particulier ?', texte: 'Indiquez-nous les produits, les formats et les quantités recherchés.' },
  },
  '/actualites': {
    titre: 'Actualités',
    description: 'Les dernières nouvelles de Riz de Niono.',
    seo_titre: 'Actualités',
    seo_description: 'Les dernières nouvelles de Riz de Niono.',
    image: PHOTOS.recolte,
    sections: [],
    appel: APPEL,
  },
  '/contact': {
    titre: 'Contact',
    description: 'Une question, une demande particulière ? Écrivez à l’équipe de Riz de Niono.',
    seo_titre: 'Contact',
    seo_description: 'Une question, une demande particulière ? Écrivez à l’équipe de Riz de Niono.',
    image: PHOTOS.battage,
    sections: [{ modele: 'demarche', titre: 'Comment ça se passe', texte: 'Décrivez votre demande en quelques lignes\nLaissez une adresse ou un numéro pour vous joindre\nNotre équipe vous répond directement', image: PHOTOS.inspection }],
  },
  '/devis': {
    titre: 'Demander un devis',
    description: 'Indiquez les produits et les quantités souhaités : nous revenons vers vous avec une proposition.',
    seo_titre: 'Demander un devis',
    seo_description: 'Demandez un devis en ligne : choisissez les produits et les quantités souhaités.',
    image: PHOTOS.sacs,
    sections: [{ modele: 'demarche', titre: 'Votre devis en trois étapes', texte: 'Choisissez les produits et les quantités\nEnvoyez votre demande en ligne\nRecevez une référence pour le suivi', image: PHOTOS.grains }],
  },
  '/collaboration': {
    titre: 'Collaborer avec nous',
    description: 'Producteurs, partenaires, prestataires : présentez-nous votre projet.',
    seo_titre: 'Collaborer avec nous',
    seo_description: 'Producteurs, partenaires, prestataires : présentez votre projet à Riz de Niono.',
    image: PHOTOS.village,
    sections: [{ modele: 'demarche', titre: 'Proposer une collaboration', texte: 'Présentez votre activité\nDécrivez la collaboration envisagée\nNous étudions votre proposition et vous recontactons', image: PHOTOS.recolte }],
  },
};

/** Photo d'en-tête des pages sans contenu propre (fiche produit, article). */
export function photoParDefaut(chemin: string): ImageSite {
  if (chemin.startsWith('/produits')) return PHOTOS.grains;
  if (chemin.startsWith('/actualites')) return PHOTOS.recolte;
  return CONTENUS[chemin]?.image ?? PHOTOS.riziere;
}

/** Le contenu publié est affiché tel quel ; seuls un titre, une image d'en-tête ou un appel absents sont complétés. */
export function fusionnerContenu(chemin: string, publie: Contenu | null | undefined, repli: Contenu): Contenu {
  const defaut = CONTENUS[chemin] ?? repli;
  if (!publie) return defaut;
  const appel = publie.appel;
  return {
    ...publie,
    titre: publie.titre || defaut.titre,
    image: publie.image ?? defaut.image,
    appel: defaut.appel && { titre: appel?.titre || defaut.appel.titre, texte: appel?.texte || defaut.appel.texte, bouton: appel?.bouton || defaut.appel.bouton, image: appel?.image ?? defaut.appel.image },
  };
}
