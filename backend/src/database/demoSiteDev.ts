/**
 * Contenus initiaux du site public (pages, actualités, produits, images), réservés à la base de tests.
 * Ils passent par les services existants (catégorie, produit, formats, publication) ; aucun stock ni opération commerciale.
 * Les textes sont rédigés comme sur un vrai site : aucune mention « démonstration », « test » ou « exemple ».
 * Une page, une actualité ou une image déjà enregistrée n'est pas écrasée, sauf si son texte publié mentionne
 * encore une démonstration (ancienne version de ce script). Relance sans doublon.
 * Utilisation : npm run demo:site
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { configuration } from '../config/configuration.js';
import { connecterMongo, deconnecterMongo } from './connexionMongo.js';
import { authentificationService } from '../modules/authentification/services/authentificationService.js';
import { categorieProduitService } from '../modules/categories-produits/services/categorieProduitService.js';
import { produitService } from '../modules/produits/services/produitService.js';
import { formatProduitService } from '../modules/produits/services/formatProduitService.js';
import { siteGestionService } from '../modules/site-web/services/siteGestionService.js';
import { MediaSiteModel, SiteActualiteModel, SitePageModel, type ContenuSite, type ModeleSection } from '../modules/site-web/models/siteModels.js';
import { FormatProduitModel } from '../modules/produits/models/formatProduitModel.js';
import { ProduitModel } from '../modules/produits/models/produitModel.js';
import { CategorieProduitModel } from '../modules/categories-produits/models/categorieProduitModel.js';

const BASE_AUTORISEE = 'riz_de_niono_tests';

const SITE = resolve(import.meta.dirname, '../../../site-web');

/** `ancien` : code donné par la première version du script, repris pour corriger le produit sans le dupliquer. Prix en XOF. */
const PRODUITS = [
  {
    code: 'RIZ-BLANC-LOCAL', ancien: 'DEMO-SITE-RIZ-BLANC', categorie: 'CEREALES', nom: 'Riz blanc local', slug: 'riz-blanc-local', image: 'riz-blanc', prix_kg: '500', disponibilite: 'disponible', vedette: true,
    resume: 'Riz blanc décortiqué et trié, cultivé dans les casiers de l’Office du Niger.',
    description: 'Notre riz blanc est récolté dans la zone de Niono, séché, décortiqué puis trié pour retirer impuretés et grains noirs. Grain tendre, il gonfle bien à la cuisson et convient au riz au gras, au riz sauce et au tô de riz.\n\nConditionné en sacs neufs cousus, avec date de transformation.',
    formats: [['Sac de 5 kg', '2750'], ['Sac de 25 kg', '12500'], ['Sac de 50 kg', '24500']],
  },
  {
    code: 'RIZ-LONG-GRAIN', ancien: 'DEMO-SITE-LONG-GRAIN', categorie: 'CEREALES', nom: 'Riz long grain', slug: 'riz-long-grain', image: 'riz-long-grain', prix_kg: '550', disponibilite: 'disponible', vedette: true,
    resume: 'Grain long et fin, qui reste bien détaché à la cuisson.',
    description: 'Variété à grain long sélectionnée pour sa tenue : les grains restent séparés, même pour les préparations en grande quantité. Très demandé par les restaurants et les traiteurs.\n\nTaux de brisures inférieur à 5 %.',
    formats: [['Sac de 25 kg', '13750'], ['Sac de 50 kg', '27000']],
  },
  {
    code: 'RIZ-ETUVE', ancien: 'DEMO-SITE-RIZ-ETUVE', categorie: 'CEREALES', nom: 'Riz étuvé', slug: 'riz-etuve', image: 'riz-etuve', prix_kg: '575', disponibilite: 'sur_commande', vedette: true,
    resume: 'Riz trempé et passé à la vapeur avant décorticage, plus ferme et plus nourrissant.',
    description: 'L’étuvage fait migrer les éléments nutritifs de l’enveloppe vers le cœur du grain. Le riz étuvé se conserve mieux, colle peu et garde sa fermeté après réchauffage.\n\nPréparé à la demande par les étuveuses partenaires de la coopérative : comptez une à deux semaines selon la quantité.',
    formats: [['Sac de 25 kg', '14500']],
  },
  {
    code: 'RIZ-COMPLET', ancien: 'DEMO-SITE-COMPLET', categorie: 'CEREALES', nom: 'Riz complet', slug: 'riz-complet', image: 'riz-complet', prix_kg: '550', disponibilite: 'sur_commande', vedette: true,
    resume: 'Riz décortiqué qui garde son enveloppe de son, riche en fibres.',
    description: 'Seule la balle est retirée : le grain garde son son, ses fibres et son goût de noisette. Cuisson un peu plus longue que le riz blanc (35 à 40 minutes).',
    formats: [['Sac de 5 kg', '3000'], ['Sac de 25 kg', '13750']],
  },
  {
    code: 'PADDY-VRAC', ancien: 'DEMO-SITE-PADDY', categorie: 'CEREALES', nom: 'Riz paddy', slug: 'riz-paddy', image: 'riz-paddy', prix_kg: '250', disponibilite: 'sur_commande', vedette: false,
    resume: 'Riz non décortiqué, séché, pour les rizeries et les étuveuses.',
    description: 'Paddy de la dernière campagne, séché à moins de 14 % d’humidité et vanné. Vendu au kilogramme, en sacs de 80 kg environ, à partir d’une tonne.',
    formats: [],
  },
  {
    code: 'BRISURES-RIZ', ancien: 'DEMO-SITE-BRISURES', categorie: 'SOUS-PRODUITS', nom: 'Brisures de riz', slug: 'brisures-de-riz', image: 'brisures-de-riz', prix_kg: '350', disponibilite: 'disponible', vedette: false,
    resume: 'Grains brisés au décorticage, idéals pour les bouillies et le riz au gras.',
    description: 'Les brisures cuisent vite et absorbent bien les sauces. Elles sont triées et dépoussiérées avant ensachage.',
    formats: [['Sac de 25 kg', '8750'], ['Sac de 50 kg', '17000']],
  },
  {
    code: 'FARINE-RIZ', ancien: 'DEMO-SITE-FARINE', categorie: 'CEREALES', nom: 'Farine de riz', slug: 'farine-de-riz', image: 'farine-de-riz', prix_kg: '700', disponibilite: 'sur_commande', vedette: false,
    resume: 'Farine fine sans gluten, pour bouillies, beignets et pâtisseries.',
    description: 'Moulue à partir de riz blanc trié, tamisée finement. Naturellement sans gluten, elle s’utilise pour la bouillie des enfants, les galettes et les beignets.',
    formats: [['Sachet de 1 kg', '750'], ['Sac de 25 kg', '17500']],
  },
  {
    code: 'SON-RIZ-SAC', ancien: 'DEMO-SITE-SON', categorie: 'SOUS-PRODUITS', nom: 'Son de riz', slug: 'son-de-riz', image: 'son-de-riz', prix_kg: '120', disponibilite: 'indisponible', vedette: false,
    resume: 'Son issu du blanchiment, pour l’alimentation du bétail et de la volaille.',
    description: 'Aliment énergétique apprécié des éleveurs pour l’embouche bovine et ovine. Prochaine disponibilité à la fin du décorticage de la campagne en cours.',
    formats: [['Sac de 50 kg', '6000']],
  },
] as const;

type Contexte = Parameters<typeof siteGestionService.publier>[0];
interface ImageSite { url: string; texte?: string }
interface ContenuParDefaut {
  titre: string;
  description?: string;
  image?: ImageSite;
  sections?: { titre: string; texte: string; image?: ImageSite; modele?: ModeleSection }[];
  appel?: { titre?: string; texte?: string; bouton?: string; image?: ImageSite } | null;
  seo_titre?: string;
  seo_description?: string;
}

const image = (nom: string, texte: string): ImageSite => ({ url: `/images/${nom}.jpg`, texte });

const ACTUALITES: Record<string, ContenuParDefaut> = {
  'du-paddy-au-riz-blanc': {
    titre: 'Du paddy au riz blanc',
    description: 'Séchage, décorticage, blanchiment, tri : ce que devient le grain entre la rizière et votre cuisine.',
    image: image('rizerie', 'Transformation du riz'),
    sections: [
      { titre: 'Le paddy', texte: 'Le paddy est le grain récolté, encore entouré de son enveloppe. Il est séché avant d’être transformé.', image: image('riz-paddy', 'Riz paddy') },
      { titre: 'Le décorticage', texte: 'Le décorticage retire l’enveloppe du grain. Le riz complet garde son enveloppe de son ; le riz blanc en est débarrassé.', image: image('riz-blanc', 'Grains de riz blanc') },
    ],
  },
  'riz-etuve-riz-blanc-quelle-difference': {
    titre: 'Riz étuvé, riz blanc : quelle différence ?',
    description: 'Deux préparations du même grain, deux usages en cuisine : comment choisir.',
    image: image('riz-etuve', 'Riz étuvé au séchage'),
    sections: [{ titre: 'Une étape avant le décorticage', texte: 'Le riz étuvé est trempé, passé à la vapeur puis séché avant le décorticage. Ses grains restent plus fermes à la cuisson.' }],
  },
  'demander-un-devis-en-ligne': {
    titre: 'Demander un devis en ligne',
    description: 'Produits, quantités, livraison : préparez votre demande en quelques minutes.',
    image: image('mise-en-sacs', 'Mise en sacs du riz'),
    sections: [{ titre: 'Trois étapes', texte: 'Choisissez les produits et les quantités, envoyez la demande, puis conservez la référence affichée pour le suivi.' }],
  },
};

/** Identifiant de l'image dans la médiathèque : téléversée une seule fois, retrouvée par le nom du fichier. */
async function mediaId(source: ImageSite | undefined): Promise<string | null> {
  if (!source) return null;
  const nom = source.url.split('/').pop()!;
  const existant = await MediaSiteModel.findOne({ nom }, { _id: 1 }).lean();
  if (existant) return String(existant._id);
  const contenu = await readFile(resolve(SITE, 'public/images', nom));
  const media = await siteGestionService.televerserMedia({ contenu, type_mime: 'image/jpeg', nom, texte_alternatif: source.texte ?? null });
  console.log(`Image téléversée : ${nom}`);
  return media._id;
}

async function versContenu(source: ContenuParDefaut): Promise<ContenuSite> {
  const sections: ContenuSite['sections'] = [];
  for (const section of source.sections ?? []) {
    sections.push({ titre: section.titre, texte: section.texte, modele: section.modele ?? 'standard', image_id: await mediaId(section.image) });
  }
  const appel = source.appel;
  return {
    titre: source.titre,
    description: source.description ?? null,
    image_id: await mediaId(source.image),
    sections,
    appel: appel ? { titre: appel.titre ?? null, texte: appel.texte ?? null, bouton: appel.bouton ?? null, image_id: await mediaId(appel.image) } : null,
    seo_titre: source.seo_titre ?? null,
    seo_description: source.seo_description ?? null,
  };
}

async function enregistrerContenu(contexte: Contexte, type: 'pages' | 'actualites', slug: string, source: ContenuParDefaut): Promise<void> {
  const existant = await (type === 'pages' ? SitePageModel : SiteActualiteModel).findOne({ slug }, { revision: 1, publie: 1 }).lean<{ revision: number; publie: unknown }>();
  if (existant && !/d[ée]monstration/i.test(JSON.stringify(existant.publie))) { console.log(`Déjà présent : ${type}/${slug}`); return; }
  const { revision } = await siteGestionService.enregistrerBrouillon(contexte, type, slug, existant?.revision ?? 0, await versContenu(source));
  await siteGestionService.publier(contexte, type, slug, revision);
  console.log(`${existant ? 'Corrigé' : 'Créé'} et publié : ${type}/${slug}`);
}

type Definition = (typeof PRODUITS)[number];

async function categorieId(code: string): Promise<string> {
  const trouvee = await CategorieProduitModel.findOne({ code }, { _id: 1 }).lean();
  if (!trouvee) throw new Error(`Catégorie ${code} introuvable.`);
  return String(trouvee._id);
}

function publication(definition: Definition, formats: string[], media: string) {
  return {
    slug: definition.slug, publie: true, nom_public: definition.nom, resume: definition.resume, description: definition.description,
    affichage_prix: 'affiche' as const, disponibilite_auto: false, disponibilite: definition.disponibilite, mise_en_avant: definition.vedette,
    seo_titre: null, seo_description: null, formats_publies: formats, media_ids: [media],
  };
}

/** Formats du produit avec leur prix : existants mis à jour, manquants créés. */
async function formatsAvecPrix(contexte: Contexte, produitId: string, definition: Definition): Promise<string[]> {
  const ids: string[] = [];
  for (const [libelle, prix] of definition.formats) {
    const existant = await FormatProduitModel.findOne({ produit_id: produitId, libelle }, { _id: 1 }).lean();
    const format = existant
      ? await formatProduitService.modifier(contexte, String(existant._id), { prix_vente: prix })
      : await formatProduitService.creer(contexte, produitId, { libelle, contenance: libelle.match(/\d+/)![0], prix_vente: prix });
    ids.push(String(format._id));
  }
  return ids;
}

async function principal(): Promise<void> {
  if (configuration.mongodbBase !== BASE_AUTORISEE) {
    throw new Error(`Contenus initiaux refusés hors de la base ${BASE_AUTORISEE} (base actuelle : ${configuration.mongodbBase}).`);
  }
  await connecterMongo(configuration.mongodbBase);
  const systeme = authentificationService.contexteSysteme();
  const contexte = { ...systeme, activites: ['production', 'transformation', 'commercialisation'] } as typeof systeme;
  const { CONTENUS } = (await import(pathToFileURL(resolve(SITE, 'src/services/contenusParDefaut.ts')).href)) as { CONTENUS: Record<string, ContenuParDefaut> };
  for (const [chemin, contenu] of Object.entries(CONTENUS)) await enregistrerContenu(contexte, 'pages', chemin.slice(1) || 'accueil', contenu);
  for (const [slug, contenu] of Object.entries(ACTUALITES)) await enregistrerContenu(contexte, 'actualites', slug, contenu);
  for (const definition of PRODUITS) {
    const media = (await mediaId(image(definition.image, definition.nom)))!;
    const champs = { nom: definition.nom, categorie_id: await categorieId(definition.categorie), prix_vente: definition.prix_kg };
    const existant = await ProduitModel.findOne({ code: { $in: [definition.code, definition.ancien] } }, { _id: 1, code: 1 }).lean();
    if (existant?.code === definition.code) { console.log(`Déjà présent : ${definition.code}`); continue; }
    const id = existant
      ? String((await produitService.modifier(contexte, String(existant._id), { code: definition.code, ...champs }))._id)
      : String((await produitService.creer(contexte, { code: definition.code, ...champs, unite_stock: 'kg', activites: ['commercialisation'], stockable: true }))._id);
    await siteGestionService.publierProduit(contexte, id, publication(definition, await formatsAvecPrix(contexte, id, definition), media));
    console.log(`${existant ? 'Corrigé' : 'Créé'} et publié : ${definition.code}`);
  }
  // Ancienne catégorie « Riz (démonstration) » : vidée ci-dessus, désactivée (réactivable dans le back-office).
  const ancienne = await CategorieProduitModel.findOne({ code: 'DEMO-SITE', actif: true }, { _id: 1 }).lean();
  if (ancienne && !(await ProduitModel.exists({ categorie_id: ancienne._id }))) {
    await categorieProduitService.modifier(contexte, String(ancienne._id), { actif: false });
    console.log('Catégorie DEMO-SITE désactivée');
  }
}

principal()
  .catch((cause) => { console.error(cause instanceof Error ? cause.message : cause); process.exitCode = 1; })
  .finally(() => deconnecterMongo());
