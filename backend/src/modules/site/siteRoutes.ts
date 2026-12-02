import { createHash, randomUUID } from 'node:crypto';
import { Router, raw, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';

import { executerTransaction } from '../../database/transactionMongo.js';
import { FormatProduitModel } from '../produits/models/formatProduitModel.js';
import { lireListeObjectIds } from '../../http/validation/validationRequete.js';
import { depuisDecimal } from '../../database/decimalMongo.js';
import { erreurs } from '../../http/erreurs/erreurApplication.js';
import { exigerPermission, verificationSessionMiddleware } from '../../http/middlewares/verificationSessionMiddleware.js';
import { lireChaine, lireCorps, lireEmail, lireFiltreValeur, lireIdentifiant, lireListe, lireObjectId, lireQuantite, obligatoire } from '../../http/validation/validationRequete.js';
import { devisService } from '../commercialisation/devis/services/devisService.js';
import { ParametreEntrepriseModel } from '../parametres-entreprise/models/parametreEntrepriseModel.js';
import { produitService } from '../produits/services/produitService.js';
import { lireSession } from '../../http/middlewares/verificationSessionMiddleware.js';
import { lireBooleen } from '../../http/validation/validationRequete.js';
import { StockModel } from '../stock/models/stockModel.js';
import { CategorieProduitModel } from '../categories-produits/models/categorieProduitModel.js';
import { ProduitModel, type DocumentProduit } from '../produits/models/produitModel.js';
import { formatProduitService, type FormatProduitPublic } from '../produits/services/formatProduitService.js';
import { signalerSite } from './siteNotifications.js';
import { mediaService } from '../media/services/mediaService.js';
import { MediaSiteModel, MessageSiteModel, PAGES_SITE, SiteActualiteModel, SitePageModel, type ContenuSite, type DocumentEditorial } from './siteModel.js';

export const siteRoutes = Router();
export const siteGestionRoutes = Router();
const slugValide = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const slug = (valeur: unknown) => {
  if (typeof valeur !== 'string' || valeur.length > 100 || !slugValide.test(valeur)) {
    throw erreurs.donneesInvalides('Utilisez des lettres minuscules, des chiffres et des tirets.', { champ: 'slug' });
  }
  return valeur;
};
const projectionProduit = { nom: 1, categorie_id: 1, publication: 1, prix_vente: 1 };
const filtrePublic = { actif: true, 'publication.publie': true };

async function lireImages(produits: DocumentProduit[]) {
  const ids = produits.flatMap((produit) => produit.publication?.media_ids ?? []);
  const images = ids.length ? await MediaSiteModel.find({ _id: { $in: ids } }, { nom: 1, url: 1 }).lean() : [];
  return new Map(images.map((image) => [String(image._id), image]));
}

async function lireDisponibilite(produits: DocumentProduit[]): Promise<Set<string>> {
  const ids = produits.filter((produit) => produit.publication?.disponibilite_auto).map((produit) => produit._id);
  if (!ids.length) return new Set();
  const formats = await StockModel.find({
    produit_id: { $in: ids }, $expr: { $gt: ['$quantite_presente', '$quantite_reservee'] },
  }, { produit_id: 1 }).lean();
  return new Set(formats.map((format) => String(format.produit_id)));
}

function publicProduit(produit: DocumentProduit, formats: FormatProduitPublic[], imagesParId: Map<string, { nom: string; url: string }>, disponibles: Set<string>) {
  const publication = produit.publication!;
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
    prix: publication.affichage_prix === 'affiche' ? depuisDecimal(produit.prix_vente) : null,
    seo_titre: publication.seo_titre,
    seo_description: publication.seo_description,
    images: (publication.media_ids ?? []).flatMap((id) => {
      const image = imagesParId.get(String(id));
      return image ? [{ url: image.url, texte: image.nom }] : [];
    }),
    formats: formats.filter((format) => format.actif && format.publie).map((format) => ({
      id: format._id, libelle: format.libelle,
      prix: publication.affichage_prix === 'affiche' ? format.prix_vente : null,
    })),
  };
}

siteRoutes.get('/parametres', async (_req, res) => {
  const entreprise = await ParametreEntrepriseModel.findOne({}, { nom: 1, coordonnees: 1, devise: 1 }).lean();
  res.json({ nom: entreprise?.nom ?? 'Riz de Niono', coordonnees: entreprise?.coordonnees ?? {}, devise: entreprise?.devise ?? 'XOF' });
});
siteRoutes.get('/pages/:slug', async (req, res) => {
  const page = await SitePageModel.findOne({ slug: slug(req.params.slug), publie: { $ne: null } }).lean<DocumentEditorial>();
  if (!page) throw erreurs.ressourceIntrouvable('Page introuvable.');
  res.json(page.publie);
});
siteRoutes.get('/actualites', async (_req, res) => {
  const actus = await SiteActualiteModel.find({ publie: { $ne: null } }).sort({ publie_at: -1 }).limit(100).lean<DocumentEditorial[]>();
  res.json({ items: actus.map(({ slug, publie, publie_at }) => ({ slug, titre: publie!.titre, description: publie!.description, publie_at })) });
});
siteRoutes.get('/actualites/:slug', async (req, res) => {
  const actu = await SiteActualiteModel.findOne({ slug: slug(req.params.slug), publie: { $ne: null } }).lean<DocumentEditorial>();
  if (!actu) throw erreurs.ressourceIntrouvable('Actualité introuvable.');
  res.json(actu.publie);
});
siteRoutes.get('/produits', async (req, res) => {
  const query = lireCorps(req.query);
  const recherche = lireChaine(query, 'q', { max: 100 });
  const categorie = lireObjectId(query, 'categorie_id');
  const motif = recherche ? new RegExp(recherche.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
  const produits = await ProduitModel.find({
    ...filtrePublic,
    ...(categorie ? { categorie_id: categorie } : {}),
    ...(motif ? { $or: [{ nom: motif }, { 'publication.nom_public': motif }, { 'publication.resume': motif }] } : {}),
  }, projectionProduit).sort({ 'publication.mise_en_avant': -1, nom: 1 }).limit(100).lean<DocumentProduit[]>();
  const [formats, images, disponibles, categories] = await Promise.all([
    formatProduitService.listerPourProduits(produits.map((produit) => String(produit._id))),
    lireImages(produits),
    lireDisponibilite(produits),
    CategorieProduitModel.find({ actif: true }, { nom: 1 }).sort({ nom: 1 }).limit(100).lean(),
  ]);
  res.json({
    items: produits.map((produit) => publicProduit(produit, formats.get(String(produit._id)) ?? [], images, disponibles)),
    categories: categories.map((categorie) => ({ id: String(categorie._id), nom: categorie.nom })),
  });
});
siteRoutes.get('/produits/:slug', async (req, res) => {
  const identifiant = slug(req.params.slug);
  const produit = await ProduitModel.findOne({
    ...filtrePublic, $or: [{ 'publication.slug': identifiant }, { 'publication.slugs_precedents': identifiant }],
  }, projectionProduit).lean<DocumentProduit>();
  if (!produit) throw erreurs.ressourceIntrouvable('Produit introuvable.');
  res.json(publicProduit(produit, await formatProduitService.lister(String(produit._id)), await lireImages([produit]), await lireDisponibilite([produit])));
});

function limiteFormulaire() {
  return rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { erreur: { code: 'limite_envois', message: 'Trop d’envois. Réessayez dans quelques minutes.' } },
  });
}

function verifierEnvoi(req: Request, type: string) {
  const cle = req.get('Idempotency-Key');
  const corps = lireCorps(req.body);
  if (!cle || !/^[0-9a-f-]{36}$/i.test(cle) || JSON.stringify(corps).length > 25_000 || corps.site_web) {
    throw erreurs.donneesInvalides('Formulaire invalide.');
  }
  const temps = Number(corps.commence_at);
  if (!Number.isFinite(temps) || Date.now() - temps < 900 || Date.now() - temps > 7_200_000) {
    throw erreurs.donneesInvalides('Rouvrez le formulaire avant de l’envoyer.');
  }
  const nom = obligatoire(lireChaine(corps, 'nom', { max: 120 }), 'nom');
  const telephone = lireChaine(corps, 'telephone', { max: 40 }) ?? null;
  const email = lireEmail(corps) ?? null;
  if (!telephone && !email) throw erreurs.donneesInvalides('Indiquez un téléphone ou un e-mail.');
  return { corps, nom, telephone, email, cle: createHash('sha256').update(`${type}:${cle}`).digest('hex') };
}

siteRoutes.post('/devis', limiteFormulaire(), async (req, res) => {
  const formulaire = verifierEnvoi(req, 'devis');
  const { corps, nom, telephone, email, cle } = formulaire;
  const saisie = obligatoire(lireListe(corps, 'lignes'), 'lignes');
  if (!saisie.length || saisie.length > 20) throw erreurs.donneesInvalides('Indiquez entre un et vingt articles.');
  const lignes = await Promise.all(saisie.map(async (element) => {
    const ligne = lireCorps(element);
    const produit_id = obligatoire(lireObjectId(ligne, 'produit_id'), 'produit_id');
    const format_id = lireObjectId(ligne, 'format_id') ?? null;
    if (!await ProduitModel.exists({ ...filtrePublic, _id: produit_id })) throw erreurs.donneesInvalides('Ce produit n’est pas publié.');
    if (format_id) {
      const format = await formatProduitService.lirePourProduit(produit_id, format_id);
      if (!format.publie || !format.actif) throw erreurs.donneesInvalides('Ce format n’est pas publié.');
    }
    return { produit_id, format_id, quantite: obligatoire(lireQuantite(ligne, 'quantite'), 'quantite') };
  }));
  const devis = await devisService.creer(null, {
    origine: 'site', lignes, cle_idempotence: cle,
    demandeur: {
      nom, telephone, email, entreprise: lireChaine(corps, 'entreprise', { max: 120 }) ?? null,
      lieu_livraison: lireChaine(corps, 'lieu_livraison', { max: 240 }) ?? null,
      message: lireChaine(corps, 'message', { max: 3000 }) ?? null,
    },
  });
  await signalerSite('devis', devis.reference, '/commercialisation/devis/' + devis._id);
  res.status(201).json({ reference: devis.reference });
});

for (const type of ['contact', 'collaboration'] as const) {
  siteRoutes.post(`/${type}`, limiteFormulaire(), async (req, res) => {
    const { corps, cle, nom, telephone, email } = verifierEnvoi(req, type);
    const sujet = obligatoire(lireChaine(corps, 'sujet', { max: 120 }), 'sujet');
    const texte = obligatoire(lireChaine(corps, 'message', { max: 3000 }), 'message');
    const document = { type, cle, nom, telephone, email, sujet, texte, reference: `MSG-${randomUUID().slice(0, 12).toUpperCase()}` };
    const message = await MessageSiteModel.findOneAndUpdate({ cle }, { $setOnInsert: document }, { upsert: true, new: true });
    await signalerSite(type, message.reference, '/administration/messages-site');
    res.status(201).json({ reference: message.reference });
  });
}

function lireContenu(valeur: unknown): ContenuSite {
  const donnees = lireCorps(valeur);
  const sections = lireListe(donnees, 'sections') ?? [];
  if (sections.length > 16) throw erreurs.donneesInvalides('Le contenu est limité à 16 sections.');
  return {
    titre: obligatoire(lireChaine(donnees, 'titre', { max: 140 }), 'titre'),
    description: lireChaine(donnees, 'description', { max: 250 }),
    sections: sections.map((section) => {
      const bloc = lireCorps(section);
      return { titre: obligatoire(lireChaine(bloc, 'titre', { max: 140 }), 'titre'), texte: obligatoire(lireChaine(bloc, 'texte', { max: 6000 }), 'texte') };
    }),
  };
}

siteGestionRoutes.use(verificationSessionMiddleware);
for (const [type, model] of [['pages', SitePageModel], ['actualites', SiteActualiteModel]] as const) {
  siteGestionRoutes.get(`/${type}`, exigerPermission('site_web', 'consultation'), async (_req, res) => {
    res.json({ items: await model.find({}, { historique: 0 }).sort({ slug: 1 }).limit(200).lean() });
  });
  siteGestionRoutes.get(`/${type}/:slug`, exigerPermission('site_web', 'consultation'), async (req, res) => {
    const document = await model.findOne({ slug: slug(req.params.slug) }).lean<DocumentEditorial>();
    if (!document) throw erreurs.ressourceIntrouvable('Contenu introuvable.');
    res.json(document);
  });
  siteGestionRoutes.patch(`/${type}/:slug`, exigerPermission('site_web', 'saisie'), async (req, res) => {
    const identifiant = slug(req.params.slug);
    if (type === 'pages' && !PAGES_SITE.some((page) => page === identifiant)) throw erreurs.ressourceIntrouvable('Page introuvable.');
    const { revision, contenu } = lireCorps(req.body);
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) throw erreurs.donneesInvalides('Révision invalide.');
    const brouillon = lireContenu(contenu);
    try {
      const misAJour = await model.findOneAndUpdate({ slug: identifiant, revision }, {
        $set: { brouillon }, $inc: { revision: 1 },
      }, { new: true, upsert: revision === 0, setDefaultsOnInsert: false });
      if (!misAJour) throw erreurs.conflit('revision_modifiee', 'Le contenu a changé. Rechargez la fiche.');
      res.json(misAJour);
    } catch (cause) {
      if ((cause as { code?: number }).code === 11000) throw erreurs.conflit('revision_modifiee', 'Le contenu a changé. Rechargez la fiche.');
      throw cause;
    }
  });
  siteGestionRoutes.post(`/${type}/:slug/publication`, exigerPermission('site_web', 'validation'), async (req, res) => {
    const identifiant = slug(req.params.slug);
    const { revision } = lireCorps(req.body);
    const document = await model.findOne({ slug: identifiant }).lean<DocumentEditorial>();
    if (!document) throw erreurs.ressourceIntrouvable('Contenu introuvable.');
    if (revision !== document.revision) throw erreurs.conflit('revision_modifiee', 'Le contenu a changé. Rechargez la fiche.');
    const date = new Date();
    const maj = await model.findOneAndUpdate({ slug: identifiant, revision }, {
      $set: { publie: document.brouillon, publie_at: date }, $inc: { revision: 1 },
      $push: { historique: { $each: [{ revision, contenu: document.brouillon, date }], $slice: -20 } },
    }, { new: true });
    if (!maj) throw erreurs.conflit('revision_modifiee', 'Le contenu a changé. Rechargez la fiche.');
    res.json(maj);
  });
}
siteGestionRoutes.get('/messages', exigerPermission('messages_site', 'consultation'), async (_req, res) => {
  res.json({ items: await MessageSiteModel.find({}, { cle: 0 }).sort({ created_at: -1 }).limit(200).lean() });
});
siteGestionRoutes.post('/messages/:id/traitement', exigerPermission('messages_site', 'saisie'), async (req, res) => {
  const message = await MessageSiteModel.findByIdAndUpdate(lireIdentifiant(req.params.id), { $set: { statut: 'traite' } }, { new: true, projection: { cle: 0 } });
  if (!message) throw erreurs.ressourceIntrouvable('Message introuvable.');
  res.json(message);
});

siteGestionRoutes.get('/produits/:id', exigerPermission('produits', 'consultation'), exigerPermission('site_web', 'consultation'), async (req, res) => {
  const id = lireIdentifiant(req.params.id);
  const fiche = await produitService.consulter(lireSession(res), id);
  const produit = await ProduitModel.findById(id, { publication: 1 }).lean<DocumentProduit>();
  res.json({ nom: fiche.nom, publication: produit?.publication, formats: fiche.formats });
});
siteGestionRoutes.patch('/produits/:id', exigerPermission('produits', 'consultation'), exigerPermission('site_web', 'validation'), async (req, res) => {
  const id = lireIdentifiant(req.params.id);
  const fiche = await produitService.consulter(lireSession(res), id);
  const donnees = lireCorps(req.body);
  const identifiant = slug(donnees.slug);
  const publie = lireBooleen(donnees, 'publie') ?? false;
  if (publie && !fiche.actif) throw erreurs.donneesInvalides('Un produit archivé ne peut pas être publié.');
  const produit = await ProduitModel.findById(id, { publication: 1 }).lean<DocumentProduit>();
  const ancien = produit?.publication?.slug;
  const formatsPublies = lireListeObjectIds(donnees, 'formats_publies');
  const medias = lireListeObjectIds(donnees, 'media_ids');
  if (medias && (medias.length > 8 || await MediaSiteModel.countDocuments({ _id: { $in: medias } }) !== new Set(medias).size)) {
    throw erreurs.donneesInvalides('Sélectionnez au plus huit images de la médiathèque.');
  }
  const maj = {
    'publication.slug': identifiant,
    ...(medias ? { 'publication.media_ids': medias } : {}),
    'publication.publie': publie,
    'publication.nom_public': lireChaine(donnees, 'nom_public', { max: 140 }) ?? null,
    'publication.resume': lireChaine(donnees, 'resume', { max: 250 }) ?? null,
    'publication.description': lireChaine(donnees, 'description', { max: 6000 }) ?? null,
    'publication.affichage_prix': lireFiltreValeur(donnees, 'affichage_prix', ['masque', 'affiche', 'sur_demande'] as const) ?? 'sur_demande',
    'publication.disponibilite_auto': lireBooleen(donnees, 'disponibilite_auto') ?? false,
    'publication.disponibilite': lireFiltreValeur(donnees, 'disponibilite', ['disponible', 'sur_commande', 'indisponible'] as const) ?? 'disponible',
    'publication.mise_en_avant': lireBooleen(donnees, 'mise_en_avant') ?? false,
    'publication.seo_titre': lireChaine(donnees, 'seo_titre', { max: 140 }) ?? null,
    'publication.seo_description': lireChaine(donnees, 'seo_description', { max: 250 }) ?? null,
    'publication.publie_at': publie ? produit?.publication?.publie_at ?? new Date() : null,
  };
  try {
    const resultat = await executerTransaction(async (session) => {
      const resultat = await ProduitModel.findOneAndUpdate({ _id: id, ...(publie ? { actif: true } : {}) }, {
        $set: maj,
        ...(ancien && ancien !== identifiant ? { $addToSet: { 'publication.slugs_precedents': ancien } } : {}),
      }, { new: true, projection: { publication: 1 }, session });
      if (!resultat) throw erreurs.ressourceIntrouvable('Produit introuvable ou archivé.');
      if (formatsPublies !== undefined) {
        const actifs = await FormatProduitModel.countDocuments({ produit_id: id, _id: { $in: formatsPublies }, actif: true }).session(session);
        if (actifs !== new Set(formatsPublies).size) throw erreurs.donneesInvalides('Les formats doivent être actifs et appartenir à ce produit.');
        await FormatProduitModel.updateMany({ produit_id: id, _id: { $nin: formatsPublies }, publie: true }, { $set: { publie: false } }, { session });
        await FormatProduitModel.updateMany({ produit_id: id, _id: { $in: formatsPublies } }, { $set: { publie: true } }, { session });
      }
      return resultat;
    });
    res.json(resultat.publication);
  } catch (cause) {
    if ((cause as { code?: number }).code === 11000) throw erreurs.conflit('slug_deja_utilise', 'Cette adresse est déjà utilisée.');
    throw cause;
  }
});

siteGestionRoutes.get('/medias', exigerPermission('site_web', 'consultation'), async (_req, res) => {
  res.json({ items: await MediaSiteModel.find({}, { public_id: 0 }).sort({ created_at: -1 }).limit(150).lean() });
});
siteGestionRoutes.put('/medias', exigerPermission('site_web', 'saisie'), raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '4mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body)) throw erreurs.donneesInvalides('Choisissez une image JPEG, PNG ou WebP de moins de 4 Mo.');
  const type = req.get('Content-Type')?.split(';')[0].trim() ?? '';
  let nom = 'Image du site';
  try { nom = decodeURIComponent(req.get('X-Nom-Fichier') ?? '').trim().slice(0, 150) || nom; }
  catch { throw erreurs.donneesInvalides('Le nom du fichier est invalide.'); }
  const fichier = await mediaService.televerser({ contenu: req.body, type_mime: type, nom_original: nom }, 'site-public');
  try {
    const media = await MediaSiteModel.create({ nom, url: fichier.url_securisee, public_id: fichier.public_id, octets: fichier.octets });
    res.status(201).json({ _id: media._id, nom: media.nom, url: media.url, octets: media.octets });
  } catch (cause) {
    await mediaService.supprimer(fichier.public_id, fichier.type_ressource).catch(() => false);
    throw cause;
  }
});
