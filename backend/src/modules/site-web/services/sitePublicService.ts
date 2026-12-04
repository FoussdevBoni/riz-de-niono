import { createHash, randomUUID } from 'node:crypto';

import { depuisDecimal } from '../../../database/decimalMongo.js';
import { echapperRegex } from '../../../database/tiers.js';
import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { CategorieProduitModel } from '../../categories-produits/models/categorieProduitModel.js';
import { devisService } from '../../commercialisation/devis/services/devisService.js';
import { emailService } from '../../email/services/emailService.js';
import { notificationService } from '../../notifications/services/notificationService.js';
import { ParametreEntrepriseModel } from '../../parametres-entreprise/models/parametreEntrepriseModel.js';
import { ProduitModel, type DocumentProduit } from '../../produits/models/produitModel.js';
import { formatProduitService, type FormatProduitPublic } from '../../produits/services/formatProduitService.js';
import { StockModel } from '../../stock/models/stockModel.js';
import {
  MediaSiteModel,
  MessageSiteModel,
  SiteActualiteModel,
  SiteApparenceModel,
  SitePageModel,
  type ContenuSite,
  type DocumentApparence,
  type DocumentEditorial,
  type DocumentMediaSite,
} from '../models/siteModels.js';

export { SOUS_TYPES_COLLABORATION } from '../models/siteModels.js';

/**
 * Lectures et envois du site public (docs/v2/08 §1, §3) : uniquement les contenus publiés et des champs en
 * liste blanche ; jamais de quantités, coûts, clients, fournisseurs ni données internes.
 */

const PROJECTION_PRODUIT = { nom: 1, categorie_id: 1, publication: 1, prix_vente: 1 };
const FILTRE_PUBLIC = { actif: true, 'publication.publie': true };

export interface EnvoiPublic {
  nom: string;
  entreprise: string | null;
  telephone: string | null;
  email: string | null;
  /** Clé d'idempotence brute fournie par le formulaire (UUID). */
  cle: string;
}

async function imagesParId(ids: unknown[]): Promise<Map<string, { url: string; texte: string }>> {
  if (!ids.length) return new Map();
  const images = await MediaSiteModel.find({ _id: { $in: ids } }, { nom: 1, url: 1, texte_alternatif: 1 }).lean<DocumentMediaSite[]>();
  return new Map(images.map((image) => [String(image._id), { url: image.url, texte: image.texte_alternatif || image.nom }]));
}

/** Disponibilité qualitative automatique : un stock libre existe, sans jamais révéler de quantité. */
async function produitsDisponibles(produits: DocumentProduit[]): Promise<Set<string>> {
  const ids = produits.filter((produit) => produit.publication?.disponibilite_auto).map((produit) => produit._id);
  if (!ids.length) return new Set();
  const stocks = await StockModel.find({ produit_id: { $in: ids }, $expr: { $gt: ['$quantite_presente', '$quantite_reservee'] } }, { produit_id: 1 }).lean();
  return new Set(stocks.map((stock) => String(stock.produit_id)));
}

function projeterProduit(produit: DocumentProduit, formats: FormatProduitPublic[], images: Map<string, { url: string; texte: string }>, disponibles: Set<string>) {
  const publication = produit.publication!;
  const prixAffiche = publication.affichage_prix === 'affiche';
  return {
    id: String(produit._id),
    categorie_id: String(produit.categorie_id),
    slug: publication.slug,
    nom: publication.nom_public || produit.nom,
    resume: publication.resume,
    description: publication.description,
    disponibilite: publication.disponibilite_auto ? (disponibles.has(String(produit._id)) ? 'disponible' : 'sur_commande') : publication.disponibilite,
    mise_en_avant: publication.mise_en_avant,
    affichage_prix: publication.affichage_prix,
    prix: prixAffiche ? depuisDecimal(produit.prix_vente ?? null) : null,
    seo_titre: publication.seo_titre,
    seo_description: publication.seo_description,
    images: (publication.media_ids ?? []).flatMap((id) => {
      const image = images.get(String(id));
      return image ? [image] : [];
    }),
    formats: formats.filter((format) => format.actif && format.publie).map((format) => ({ id: format._id, libelle: format.libelle, prix: prixAffiche ? format.prix_vente : null })),
  };
}

function contenuPublic(contenu: ContenuSite, images: Map<string, { url: string; texte: string }>) {
  const image = (id: unknown) => (id ? (images.get(String(id)) ?? null) : null);
  return {
    titre: contenu.titre,
    description: contenu.description ?? null,
    image: image(contenu.image_id),
    sections: contenu.sections.map((section) => ({ titre: section.titre, texte: section.texte, modele: section.modele ?? 'standard', image: image(section.image_id) })),
    appel: contenu.appel ? { titre: contenu.appel.titre ?? null, texte: contenu.appel.texte ?? null, bouton: contenu.appel.bouton ?? null, image: image(contenu.appel.image_id) } : null,
    seo_titre: contenu.seo_titre ?? null,
    seo_description: contenu.seo_description ?? null,
  };
}

async function contenuAvecImages(contenu: ContenuSite) {
  const ids = [contenu.image_id, contenu.appel?.image_id, ...contenu.sections.map((section) => section.image_id)].filter(Boolean);
  return contenuPublic(contenu, await imagesParId(ids));
}

function cleEnvoi(type: string, cle: string): string {
  return createHash('sha256').update(`${type}:${cle}`).digest('hex');
}

async function alerterParEmail(sujet: string, texte: string): Promise<void> {
  const destinataire = process.env.NOTIFICATIONS_EMAIL || (await ParametreEntrepriseModel.findOne({}, { coordonnees: 1 }).lean<{ coordonnees?: { email?: string | null } }>())?.coordonnees?.email;
  if (!destinataire) return;
  // Hors transaction et sans bloquer la réponse : un échec d'envoi est consigné par le service Email.
  void emailService.envoyer({ destinataire, sujet, texte, html: `<p>${texte.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)}</p>` }).catch(() => undefined);
}

export const sitePublicService = {
  async parametres() {
    const [entreprise, apparence] = await Promise.all([
      ParametreEntrepriseModel.findOne({}, { nom: 1, coordonnees: 1, devise: 1, whatsapp: 1 }).lean<{ nom?: string; coordonnees?: Record<string, string | null>; devise?: string; whatsapp?: string | null }>(),
      SiteApparenceModel.findOne({ code: 'PRINCIPAL' }).lean<DocumentApparence>(),
    ]);
    const images = await imagesParId([apparence?.logo_id, apparence?.image_accueil_id].filter(Boolean));
    return {
      nom: entreprise?.nom ?? 'Riz de Niono',
      coordonnees: { adresse: entreprise?.coordonnees?.adresse ?? null, telephone: entreprise?.coordonnees?.telephone ?? null, email: entreprise?.coordonnees?.email ?? null },
      whatsapp: entreprise?.whatsapp ?? null,
      devise: entreprise?.devise ?? 'XOF',
      apparence: {
        slogan: apparence?.slogan ?? null,
        couleur_principale: apparence?.couleur_principale ?? '#2f6b3a',
        logo: apparence?.logo_id ? (images.get(String(apparence.logo_id)) ?? null) : null,
        image_accueil: apparence?.image_accueil_id ? (images.get(String(apparence.image_accueil_id)) ?? null) : null,
        seo_titre: apparence?.seo_titre ?? null,
        seo_description: apparence?.seo_description ?? null,
        reseaux: apparence?.reseaux ?? { facebook: null, instagram: null, linkedin: null },
      },
    };
  },

  async page(slug: string) {
    const page = await SitePageModel.findOne({ slug, publie: { $ne: null } }).lean<DocumentEditorial>();
    if (!page) throw erreurs.ressourceIntrouvable('Page introuvable.');
    return contenuAvecImages(page.publie!);
  },

  async actualites() {
    const actualites = await SiteActualiteModel.find({ publie: { $ne: null } }).sort({ publie_at: -1 }).limit(100).lean<DocumentEditorial[]>();
    const images = await imagesParId(actualites.map((a) => a.publie!.image_id).filter(Boolean));
    return {
      items: actualites.map(({ slug, publie, publie_at }) => ({
        slug,
        titre: publie!.titre,
        description: publie!.description ?? null,
        image: publie!.image_id ? (images.get(String(publie!.image_id)) ?? null) : null,
        publie_at,
      })),
    };
  },

  async actualite(slug: string) {
    const actualite = await SiteActualiteModel.findOne({ slug, publie: { $ne: null } }).lean<DocumentEditorial>();
    if (!actualite) throw erreurs.ressourceIntrouvable('Actualité introuvable.');
    return { ...(await contenuAvecImages(actualite.publie!)), publie_at: actualite.publie_at };
  },

  async produits(filtres: { q?: string; categorie_id?: string; page?: number }) {
    const motif = filtres.q ? new RegExp(echapperRegex(filtres.q), 'i') : null;
    const produits = await ProduitModel.find(
      {
        ...FILTRE_PUBLIC,
        ...(filtres.categorie_id ? { categorie_id: filtres.categorie_id } : {}),
        ...(motif ? { $or: [{ nom: motif }, { 'publication.nom_public': motif }, { 'publication.resume': motif }] } : {}),
      },
      PROJECTION_PRODUIT,
    )
      .sort({ 'publication.mise_en_avant': -1, nom: 1, _id: 1 })
      .skip(((filtres.page ?? 1) - 1) * 100)
      .limit(101)
      .lean<DocumentProduit[]>();
    const pageSuivante = produits.length > 100;
    if (pageSuivante) produits.pop();
    const [formats, images, disponibles, categoriesPubliees] = await Promise.all([
      formatProduitService.listerPourProduits(produits.map((produit) => String(produit._id))),
      imagesParId(produits.flatMap((produit) => produit.publication?.media_ids ?? [])),
      produitsDisponibles(produits),
      ProduitModel.distinct('categorie_id', FILTRE_PUBLIC),
    ]);
    // Seules les catégories qui contiennent au moins un produit publié sont proposées.
    const categories = await CategorieProduitModel.find({ actif: true, _id: { $in: categoriesPubliees } }, { nom: 1 }).sort({ nom: 1 }).lean<{ _id: unknown; nom: string }[]>();
    return {
      page_suivante: pageSuivante,
      items: produits.map((produit) => projeterProduit(produit, formats.get(String(produit._id)) ?? [], images, disponibles)),
      categories: categories.map((categorie) => ({ id: String(categorie._id), nom: categorie.nom })),
    };
  },

  async produit(slug: string) {
    const produit = await ProduitModel.findOne({ ...FILTRE_PUBLIC, $or: [{ 'publication.slug': slug }, { 'publication.slugs_precedents': slug }] }, PROJECTION_PRODUIT).lean<DocumentProduit>();
    if (!produit) throw erreurs.ressourceIntrouvable('Produit introuvable.');
    const [formats, images, disponibles] = await Promise.all([
      formatProduitService.lister(String(produit._id)),
      imagesParId(produit.publication?.media_ids ?? []),
      produitsDisponibles([produit]),
    ]);
    return projeterProduit(produit, formats, images, disponibles);
  },

  /** Demande de devis multiproduit sans compte : produits et formats publiés seulement ; reprise sans doublon. */
  async demanderDevis(envoi: EnvoiPublic & { lieu_livraison: string | null; message: string | null; lignes: { produit_id: string; format_id: string | null; quantite: string }[] }, ipHash: string | null) {
    if (!envoi.lignes.length || envoi.lignes.length > 20) throw erreurs.donneesInvalides('Indiquez entre un et vingt articles.', { champ: 'lignes' });
    for (const [index, ligne] of envoi.lignes.entries()) {
      if (!(await ProduitModel.exists({ ...FILTRE_PUBLIC, _id: ligne.produit_id }))) throw erreurs.donneesInvalides('Ce produit n’est pas proposé sur le site.', { champ: `lignes[${index}].produit_id` });
      if (ligne.format_id) {
        const format = await formatProduitService.lirePourProduit(ligne.produit_id, ligne.format_id, undefined, `lignes[${index}].format_id`);
        if (!format.publie || !format.actif) throw erreurs.donneesInvalides('Ce format n’est pas proposé sur le site.', { champ: `lignes[${index}].format_id` });
      }
    }
    const devis = await devisService.creer(null, {
      origine: 'site',
      lignes: envoi.lignes,
      cle_idempotence: cleEnvoi('devis', envoi.cle),
      ip_hash: ipHash,
      demandeur: { nom: envoi.nom, entreprise: envoi.entreprise, telephone: envoi.telephone, email: envoi.email, lieu_livraison: envoi.lieu_livraison, message: envoi.message },
    });
    await notificationService.notifier({
      type: 'devis',
      cle: `devis:${devis.reference}`,
      libelle: `Nouvelle demande de devis · ${devis.reference} · ${envoi.entreprise || envoi.nom}`,
      lien: `/ventes/devis/${devis._id}`,
      module: 'devis',
      activite: 'commercialisation',
    });
    await alerterParEmail(`Nouvelle demande de devis ${devis.reference}`, `${envoi.entreprise || envoi.nom} a demandé un devis pour ${envoi.lignes.length} produit(s). Référence : ${devis.reference}.`);
    return { reference: devis.reference };
  },

  /** Message de contact ou proposition de collaboration ; reprise sans doublon. */
  async envoyerMessage(type: 'contact' | 'collaboration', envoi: EnvoiPublic & { sujet: string; texte: string; sous_type: string | null }) {
    const cle = cleEnvoi(type, envoi.cle);
    const document = {
      type,
      cle,
      nom: envoi.nom,
      entreprise: envoi.entreprise,
      telephone: envoi.telephone,
      email: envoi.email,
      sujet: envoi.sujet,
      texte: envoi.texte,
      sous_type: type === 'collaboration' ? envoi.sous_type : null,
      reference: `MSG-${randomUUID().slice(0, 8).toUpperCase()}`,
    };
    const message = (await MessageSiteModel.findOneAndUpdate({ cle }, { $setOnInsert: document }, { upsert: true, new: true }).lean<{ reference: string; _id: unknown }>())!;
    await notificationService.notifier({
      type,
      cle: `${type}:${message.reference}`,
      libelle: `${type === 'collaboration' ? 'Nouvelle proposition de collaboration' : 'Nouveau message du site'} · ${envoi.entreprise || envoi.nom}`,
      lien: '/site-web/messages',
      module: 'messages_site',
      activite: 'general',
    });
    await alerterParEmail(type === 'collaboration' ? 'Nouvelle proposition de collaboration' : 'Nouveau message du site', `${envoi.entreprise || envoi.nom} : ${envoi.sujet}. Référence : ${message.reference}.`);
    return { reference: message.reference };
  },

  async sitemap(): Promise<{ produits: string[]; actualites: string[] }> {
    const [produits, actualites] = await Promise.all([
      ProduitModel.find(FILTRE_PUBLIC, { 'publication.slug': 1 }).lean<DocumentProduit[]>(),
      SiteActualiteModel.find({ publie: { $ne: null } }, { slug: 1 }).lean<{ slug: string }[]>(),
    ]);
    return { produits: produits.map((p) => p.publication!.slug!).filter(Boolean), actualites: actualites.map((a) => a.slug) };
  },
};
