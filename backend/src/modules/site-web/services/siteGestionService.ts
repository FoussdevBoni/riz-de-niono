import { Types } from 'mongoose';

import { executerTransaction } from '../../../database/transactionMongo.js';
import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { authentificationService, type ContexteSession } from '../../authentification/services/authentificationService.js';
import { clientService } from '../../commercialisation/clients/services/clientService.js';
import { fournisseurService } from '../../fournisseurs/services/fournisseurService.js';
import { journalOperationService } from '../../journal-operations/services/journalOperationService.js';
import { mediaService } from '../../media/services/mediaService.js';
import { FormatProduitModel } from '../../produits/models/formatProduitModel.js';
import { ProduitModel, type DocumentProduit } from '../../produits/models/produitModel.js';
import { produitService } from '../../produits/services/produitService.js';
import {
  MediaSiteModel,
  MessageSiteModel,
  PAGES_SITE,
  SiteActualiteModel,
  SiteApparenceModel,
  SitePageModel,
  type ContenuSite,
  type DocumentApparence,
  type DocumentEditorial,
  type DocumentMediaSite,
  type DocumentMessageSite,
} from '../models/siteModels.js';

export { MODELES_SECTION } from '../models/siteModels.js';

export type TypeContenu = 'pages' | 'actualites';

const MODELES = { pages: SitePageModel, actualites: SiteActualiteModel } as const;

export interface PublicationProduitSaisie {
  slug: string;
  publie: boolean;
  nom_public: string | null;
  resume: string | null;
  description: string | null;
  affichage_prix: 'masque' | 'affiche' | 'sur_demande';
  disponibilite_auto: boolean;
  disponibilite: 'disponible' | 'sur_commande' | 'indisponible';
  mise_en_avant: boolean;
  seo_titre: string | null;
  seo_description: string | null;
  media_ids?: string[];
  formats_publies?: string[];
}

function erreurRevision() {
  return erreurs.conflit('revision_modifiee', 'Le contenu vient d’être modifié par quelqu’un d’autre. Rechargez la page.');
}

/** Identifiants d'images utilisés par les contenus, les produits et l'apparence (protection contre la suppression). */
async function imagesUtilisees(): Promise<Set<string>> {
  const [pages, actualites, produits, apparence] = await Promise.all([
    SitePageModel.find({}, { brouillon: 1, publie: 1, historique: 1 }).lean<DocumentEditorial[]>(),
    SiteActualiteModel.find({}, { brouillon: 1, publie: 1, historique: 1 }).lean<DocumentEditorial[]>(),
    ProduitModel.find({ 'publication.media_ids.0': { $exists: true } }, { 'publication.media_ids': 1 }).lean<DocumentProduit[]>(),
    SiteApparenceModel.findOne({ code: 'PRINCIPAL' }).lean<DocumentApparence>(),
  ]);
  const ids = new Set<string>();
  const parcourir = (contenu: ContenuSite | null | undefined) => {
    if (!contenu) return;
    if (contenu.image_id) ids.add(String(contenu.image_id));
    if (contenu.appel?.image_id) ids.add(String(contenu.appel.image_id));
    for (const section of contenu.sections) if (section.image_id) ids.add(String(section.image_id));
  };
  for (const document of [...pages, ...actualites]) {
    parcourir(document.brouillon);
    parcourir(document.publie);
    for (const version of document.historique ?? []) parcourir(version.contenu);
  }
  for (const produit of produits) for (const id of produit.publication?.media_ids ?? []) ids.add(String(id));
  if (apparence?.logo_id) ids.add(String(apparence.logo_id));
  if (apparence?.image_accueil_id) ids.add(String(apparence.image_accueil_id));
  return ids;
}

async function verifierImages(ids: (string | null | undefined)[]): Promise<void> {
  const liste = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (liste.length && (await MediaSiteModel.countDocuments({ _id: { $in: liste } })) !== liste.length) {
    throw erreurs.donneesInvalides('Choisissez les images dans la médiathèque du site.', { champ: 'image_id' });
  }
}

/**
 * Administration du site intégrée à la gestion (docs/v2/08 §2) : contenus à brouillon et publication
 * explicite, messages reçus, médiathèque publique, publication des produits et apparence.
 * Les devis du site se gèrent dans Ventes, les produits dans Produits.
 */
export const siteGestionService = {
  async listerContenus(type: TypeContenu) {
    const documents = await MODELES[type].find({}, { historique: 0 }).sort({ slug: 1 }).limit(200).lean<DocumentEditorial[]>();
    if (type === 'pages') {
      // Les pages fixes existent toujours dans la liste, même avant leur première saisie.
      const existantes = new Set(documents.map((d) => d.slug));
      return { items: [...documents, ...PAGES_SITE.filter((slug) => !existantes.has(slug)).map((slug) => ({ slug, revision: 0, brouillon: null, publie: null, publie_at: null }))] };
    }
    return { items: documents };
  },

  async lireContenu(type: TypeContenu, slug: string) {
    const document = await MODELES[type].findOne({ slug }).lean<DocumentEditorial>();
    if (document) return document;
    if (type === 'pages' && (PAGES_SITE as readonly string[]).includes(slug)) return { slug, revision: 0, brouillon: null, publie: null, publie_at: null, historique: [] };
    throw erreurs.ressourceIntrouvable('Contenu introuvable.');
  },

  /** Brouillon : n'apparaît pas sur le site. Contrôle de révision : deux personnes ne s'écrasent pas. */
  async enregistrerBrouillon(contexte: ContexteSession, type: TypeContenu, slug: string, revision: number, brouillon: ContenuSite) {
    if (type === 'pages' && !(PAGES_SITE as readonly string[]).includes(slug)) throw erreurs.ressourceIntrouvable('Page introuvable.');
    await verifierImages([brouillon.image_id as string | null, brouillon.appel?.image_id as string | null, ...brouillon.sections.map((s) => s.image_id as string | null)]);
    try {
      const document = await MODELES[type].findOneAndUpdate({ slug, revision }, { $set: { brouillon }, $inc: { revision: 1 } }, { new: true, upsert: revision === 0 }).lean<DocumentEditorial>();
      if (!document) throw erreurRevision();
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: `site_${type}`, document_id: String(document._id) });
      return document;
    } catch (cause) {
      if ((cause as { code?: number }).code === 11000) throw erreurRevision();
      throw cause;
    }
  },

  /** Publication explicite du brouillon relu (même révision), avec historique des 20 dernières versions. */
  async publier(contexte: ContexteSession, type: TypeContenu, slug: string, revision: number) {
    const document = await MODELES[type].findOne({ slug }).lean<DocumentEditorial>();
    if (!document || !document.brouillon) throw erreurs.ressourceIntrouvable('Rien à publier : enregistrez d’abord le contenu.');
    if (revision !== document.revision) throw erreurRevision();
    const date = new Date();
    const publie = await MODELES[type]
      .findOneAndUpdate(
        { slug, revision },
        {
          $set: { publie: document.brouillon, publie_at: date },
          $inc: { revision: 1 },
          $push: { historique: { $each: [{ revision, contenu: document.brouillon, date }], $slice: -20 } },
        },
        { new: true },
      )
      .lean<DocumentEditorial>();
    if (!publie) throw erreurRevision();
    await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'validation', collection: `site_${type}`, document_id: String(publie._id) });
    return publie;
  },

  /** Retire une actualité du site (le brouillon et l'historique sont conservés). */
  async depublier(contexte: ContexteSession, type: TypeContenu, slug: string) {
    const document = await MODELES[type].findOneAndUpdate({ slug }, { $set: { publie: null, publie_at: null }, $inc: { revision: 1 } }, { new: true }).lean<DocumentEditorial>();
    if (!document) throw erreurs.ressourceIntrouvable('Contenu introuvable.');
    await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'archivage', collection: `site_${type}`, document_id: String(document._id) });
    return document;
  },

  async listerMessages(filtres: { statut?: 'nouveau' | 'traite'; type?: 'contact' | 'collaboration' }) {
    const filtre: Record<string, unknown> = {};
    if (filtres.statut) filtre.statut = filtres.statut;
    if (filtres.type) filtre.type = filtres.type;
    return { items: await MessageSiteModel.find(filtre, { cle: 0 }).sort({ created_at: -1 }).limit(200).lean<DocumentMessageSite[]>() };
  },

  async traiterMessage(contexte: ContexteSession, id: string) {
    const message = await MessageSiteModel.findByIdAndUpdate(id, { $set: { statut: 'traite', traite_at: new Date(), traite_par_id: contexte.utilisateur_id } }, { new: true, projection: { cle: 0 } }).lean();
    if (!message) throw erreurs.ressourceIntrouvable('Message introuvable.');
    return message;
  },

  /**
   * Rattache une proposition à un fournisseur ou un client existant, ou crée la fiche après décision de
   * travailler avec lui (jamais automatiquement).
   */
  async rattacherMessage(contexte: ContexteSession, id: string, choix: { type: 'fournisseur' | 'client'; tiers_id?: string | null; creer?: boolean }) {
    const message = await MessageSiteModel.findById(id).lean<DocumentMessageSite>();
    if (!message) throw erreurs.ressourceIntrouvable('Message introuvable.');
    // Rattacher suppose de voir la fiche ; la créer suppose le droit de saisie sur le répertoire concerné.
    const module = choix.type === 'fournisseur' ? 'fournisseurs' : 'clients';
    if (!authentificationService.possedePermission(contexte, module, choix.tiers_id ? 'consultation' : 'saisie')) {
      throw erreurs.accesRefuse(choix.type === 'fournisseur' ? 'Vous n’avez pas accès aux fournisseurs.' : 'Vous n’avez pas accès aux clients.');
    }
    let tiersId = choix.tiers_id ?? null;
    if (!tiersId) {
      if (!choix.creer) throw erreurs.donneesInvalides('Choisissez une fiche existante ou créez-la.', { champ: 'tiers_id' });
      const donnees = { nom: message.entreprise || message.nom, entreprise: message.entreprise, telephone: message.telephone, email: message.email, origine: 'site' as const };
      tiersId = choix.type === 'fournisseur' ? (await fournisseurService.creer(contexte, donnees))._id : (await clientService.creer(contexte, donnees))._id;
    } else if (choix.type === 'fournisseur') {
      await fournisseurService.verifierFournisseurAttribuable(tiersId);
    } else {
      await clientService.verifierClientAttribuable(tiersId);
    }
    const champ = choix.type === 'fournisseur' ? 'fournisseur_id' : 'client_id';
    return MessageSiteModel.findByIdAndUpdate(id, { $set: { [champ]: new Types.ObjectId(tiersId), statut: 'traite', traite_at: new Date(), traite_par_id: contexte.utilisateur_id } }, { new: true, projection: { cle: 0 } }).lean();
  },

  async listerMedias() {
    const [medias, utilisees] = await Promise.all([MediaSiteModel.find({}, { public_id: 0 }).sort({ created_at: -1 }).limit(200).lean<DocumentMediaSite[]>(), imagesUtilisees()]);
    return { items: medias.map((media) => ({ ...media, utilisee: utilisees.has(String(media._id)) })) };
  },

  /** Image publique (dossier distinct des justificatifs privés) ; type réel vérifié par le service Média. */
  async televerserMedia(fichier: { contenu: Buffer; type_mime: string; nom: string; texte_alternatif: string | null }) {
    const resultat = await mediaService.televerser({ contenu: fichier.contenu, type_mime: fichier.type_mime, nom_original: fichier.nom }, 'site-public');
    if (resultat.type_ressource !== 'image') {
      await mediaService.supprimer(resultat.public_id, resultat.type_ressource).catch(() => false);
      throw erreurs.donneesInvalides('Seules les images JPEG, PNG ou WebP sont acceptées.', { champ: 'fichier' });
    }
    try {
      const media = await MediaSiteModel.create({ nom: fichier.nom, texte_alternatif: fichier.texte_alternatif, url: resultat.url_securisee, public_id: resultat.public_id, type_ressource: resultat.type_ressource, octets: resultat.octets });
      return { _id: String(media._id), nom: media.nom, url: media.url, octets: media.octets, texte_alternatif: media.texte_alternatif };
    } catch (cause) {
      await mediaService.supprimer(resultat.public_id, resultat.type_ressource).catch(() => false);
      throw cause;
    }
  },

  async modifierMedia(id: string, donnees: { nom?: string; texte_alternatif?: string | null }) {
    const media = await MediaSiteModel.findByIdAndUpdate(id, { $set: donnees }, { new: true, projection: { public_id: 0 } }).lean();
    if (!media) throw erreurs.ressourceIntrouvable('Image introuvable.');
    return media;
  },

  /** Suppression refusée tant que l'image est utilisée par une page, une actualité, un produit ou l'apparence. */
  async supprimerMedia(id: string) {
    if ((await imagesUtilisees()).has(id)) throw erreurs.conflit('media_utilise', 'Cette image est utilisée sur le site : retirez-la d’abord des contenus.');
    const media = await MediaSiteModel.findById(id).lean<DocumentMediaSite>();
    if (!media) throw erreurs.ressourceIntrouvable('Image introuvable.');
    await MediaSiteModel.deleteOne({ _id: id });
    await mediaService.supprimer(media.public_id, media.type_ressource as 'image').catch(() => false);
  },

  async lireProduit(contexte: ContexteSession, id: string) {
    const fiche = await produitService.consulter(contexte, id);
    const produit = await ProduitModel.findById(id, { publication: 1 }).lean<DocumentProduit>();
    return { nom: fiche.nom, actif: fiche.actif, publication: produit?.publication ?? null, formats: fiche.formats };
  },

  /** Publication d'un produit : explicite, indépendante de l'usage interne ; ancienne adresse conservée. */
  async publierProduit(contexte: ContexteSession, id: string, saisie: PublicationProduitSaisie) {
    const fiche = await produitService.consulter(contexte, id);
    if (saisie.publie && !fiche.actif) throw erreurs.donneesInvalides('Un produit archivé ne peut pas être publié.', { champ: 'publie' });
    if (saisie.media_ids && saisie.media_ids.length > 8) throw erreurs.donneesInvalides('Huit images au plus par produit.', { champ: 'media_ids' });
    if (saisie.media_ids) await verifierImages(saisie.media_ids);
    const actuel = await ProduitModel.findById(id, { publication: 1 }).lean<DocumentProduit>();
    const ancien = actuel?.publication?.slug;
    const maj: Record<string, unknown> = {
      'publication.slug': saisie.slug,
      'publication.publie': saisie.publie,
      'publication.nom_public': saisie.nom_public,
      'publication.resume': saisie.resume,
      'publication.description': saisie.description,
      'publication.affichage_prix': saisie.affichage_prix,
      'publication.disponibilite_auto': saisie.disponibilite_auto,
      'publication.disponibilite': saisie.disponibilite,
      'publication.mise_en_avant': saisie.mise_en_avant,
      'publication.seo_titre': saisie.seo_titre,
      'publication.seo_description': saisie.seo_description,
      'publication.publie_at': saisie.publie ? (actuel?.publication?.publie_at ?? new Date()) : null,
      ...(saisie.media_ids ? { 'publication.media_ids': saisie.media_ids.map((m) => new Types.ObjectId(m)) } : {}),
    };
    try {
      return await executerTransaction(async (session) => {
        const resultat = await ProduitModel.findOneAndUpdate(
          { _id: id, ...(saisie.publie ? { actif: true } : {}) },
          { $set: maj, ...(ancien && ancien !== saisie.slug ? { $addToSet: { 'publication.slugs_precedents': ancien } } : {}) },
          { new: true, projection: { publication: 1 }, session },
        ).lean<DocumentProduit>();
        if (!resultat) throw erreurs.ressourceIntrouvable('Produit introuvable ou archivé.');
        if (saisie.formats_publies !== undefined) {
          const actifs = await FormatProduitModel.countDocuments({ produit_id: id, _id: { $in: saisie.formats_publies }, actif: true }).session(session);
          if (actifs !== new Set(saisie.formats_publies).size) throw erreurs.donneesInvalides('Les formats publiés doivent être actifs et appartenir à ce produit.', { champ: 'formats_publies' });
          await FormatProduitModel.updateMany({ produit_id: id, _id: { $nin: saisie.formats_publies }, publie: true }, { $set: { publie: false } }, { session });
          await FormatProduitModel.updateMany({ produit_id: id, _id: { $in: saisie.formats_publies } }, { $set: { publie: true } }, { session });
        }
        await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'produits', document_id: id }, session);
        return resultat.publication;
      });
    } catch (cause) {
      if ((cause as { code?: number }).code === 11000) throw erreurs.conflit('slug_deja_utilise', 'Cette adresse est déjà utilisée par un autre produit.', { champ: 'slug' });
      throw cause;
    }
  },

  async lireApparence() {
    return (await SiteApparenceModel.findOne({ code: 'PRINCIPAL' }).lean<DocumentApparence>()) ?? { slogan: null, couleur_principale: '#2f6b3a', logo_id: null, image_accueil_id: null, seo_titre: null, seo_description: null, reseaux: { facebook: null, instagram: null, linkedin: null } };
  },

  async modifierApparence(contexte: ContexteSession, donnees: Partial<Omit<DocumentApparence, 'logo_id' | 'image_accueil_id'>> & { logo_id?: string | null; image_accueil_id?: string | null }) {
    await verifierImages([donnees.logo_id, donnees.image_accueil_id]);
    const apparence = await SiteApparenceModel.findOneAndUpdate({ code: 'PRINCIPAL' }, { $set: donnees }, { new: true, upsert: true }).lean();
    await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'site_parametres', document_id: String(apparence!._id) });
    return apparence;
  },
};
