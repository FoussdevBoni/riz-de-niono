import { model, Schema, type Types } from 'mongoose';

/**
 * Contenus du site public (docs/v2/08 §1-2) : pages fixes et actualités à brouillon séparé de la version
 * publiée, révision pour les modifications concurrentes, historique des 20 dernières publications ;
 * messages reçus (contact, collaboration) ; médiathèque publique séparée des justificatifs privés ;
 * apparence du site.
 */
/** Présentation d'une section : bloc courant, carte d'activité, démarche en étapes (une par ligne), titres de blocs de l'accueil. */
export const MODELES_SECTION = ['standard', 'activite', 'demarche', 'titre_activites', 'titre_produits'] as const;
export type ModeleSection = (typeof MODELES_SECTION)[number];

const sectionSchema = new Schema(
  {
    titre: { type: String, required: true },
    texte: { type: String, required: true },
    image_id: { type: Schema.Types.ObjectId, default: null },
    modele: { type: String, enum: MODELES_SECTION, default: 'standard' },
  },
  { _id: false },
);

const appelSchema = new Schema({ titre: { type: String, default: null }, texte: { type: String, default: null }, bouton: { type: String, default: null }, image_id: { type: Schema.Types.ObjectId, default: null } }, { _id: false });

const contenuSchema = new Schema(
  {
    titre: { type: String, required: true },
    description: { type: String, default: null },
    image_id: { type: Schema.Types.ObjectId, default: null },
    sections: { type: [sectionSchema], default: [] },
    appel: { type: appelSchema, default: null },
    seo_titre: { type: String, default: null },
    seo_description: { type: String, default: null },
  },
  { _id: false },
);

export interface SectionContenu {
  titre: string;
  texte: string;
  image_id?: Types.ObjectId | string | null;
  modele?: ModeleSection;
}

export interface AppelContenu {
  titre?: string | null;
  texte?: string | null;
  bouton?: string | null;
  image_id?: Types.ObjectId | string | null;
}

export interface ContenuSite {
  titre: string;
  description?: string | null;
  image_id?: Types.ObjectId | string | null;
  sections: SectionContenu[];
  appel?: AppelContenu | null;
  seo_titre?: string | null;
  seo_description?: string | null;
}

export const PAGES_SITE = ['accueil', 'a-propos', 'activites', 'produits', 'actualites', 'contact', 'devis', 'collaboration'] as const;

const editorial = () =>
  new Schema(
    {
      slug: { type: String, unique: true, required: true },
      revision: { type: Number, required: true },
      brouillon: { type: contenuSchema, required: true },
      publie: { type: contenuSchema, default: null },
      publie_at: { type: Date, default: null },
      historique: { type: [{ _id: false, revision: Number, contenu: contenuSchema, date: Date }], default: [] },
    },
    { timestamps: true, versionKey: false },
  );

export interface DocumentEditorial {
  _id: Types.ObjectId;
  slug: string;
  revision: number;
  brouillon: ContenuSite;
  publie: ContenuSite | null;
  publie_at: Date | null;
  historique: { revision: number; contenu: ContenuSite; date: Date }[];
}

export const SitePageModel = model('SitePage', editorial(), 'site_pages');
export const SiteActualiteModel = model('SiteActualite', editorial(), 'site_actualites');

export const TYPES_MESSAGE = ['contact', 'collaboration'] as const;
export const SOUS_TYPES_COLLABORATION = ['fourniture', 'distribution', 'service', 'partenariat', 'autre'] as const;

export const MessageSiteModel = model(
  'MessageSite',
  new Schema(
    {
      reference: { type: String, required: true, unique: true },
      type: { type: String, enum: TYPES_MESSAGE, required: true },
      sous_type: { type: String, enum: [...SOUS_TYPES_COLLABORATION, null], default: null },
      sujet: { type: String, required: true },
      nom: { type: String, required: true },
      entreprise: { type: String, default: null },
      telephone: { type: String, default: null },
      email: { type: String, default: null },
      texte: { type: String, required: true },
      statut: { type: String, enum: ['nouveau', 'traite'], default: 'nouveau' },
      fournisseur_id: { type: Schema.Types.ObjectId, default: null },
      client_id: { type: Schema.Types.ObjectId, default: null },
      traite_par_id: { type: Schema.Types.ObjectId, default: null },
      traite_at: { type: Date, default: null },
      cle: { type: String, required: true, unique: true },
    },
    { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
  ),
  'messages_site',
);

export interface DocumentMessageSite {
  _id: Types.ObjectId;
  reference: string;
  type: 'contact' | 'collaboration';
  sous_type: string | null;
  sujet: string;
  nom: string;
  entreprise: string | null;
  telephone: string | null;
  email: string | null;
  texte: string;
  statut: 'nouveau' | 'traite';
  fournisseur_id: Types.ObjectId | null;
  client_id: Types.ObjectId | null;
  traite_at: Date | null;
  created_at: Date;
}

export const MediaSiteModel = model(
  'MediaSite',
  new Schema(
    {
      nom: { type: String, required: true },
      texte_alternatif: { type: String, default: null },
      url: { type: String, required: true },
      public_id: { type: String, required: true, unique: true },
      type_ressource: { type: String, default: 'image' },
      octets: Number,
    },
    { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
  ),
  'medias_site',
);

export interface DocumentMediaSite {
  _id: Types.ObjectId;
  nom: string;
  texte_alternatif: string | null;
  url: string;
  public_id: string;
  type_ressource: string;
  octets: number;
  created_at: Date;
}

/** Apparence et référencement du site (document unique). */
export const SiteApparenceModel = model(
  'SiteApparence',
  new Schema(
    {
      code: { type: String, required: true, unique: true, default: 'PRINCIPAL' },
      slogan: { type: String, default: null },
      couleur_principale: { type: String, default: '#2f6b3a' },
      logo_id: { type: Schema.Types.ObjectId, default: null },
      image_accueil_id: { type: Schema.Types.ObjectId, default: null },
      seo_titre: { type: String, default: null },
      seo_description: { type: String, default: null },
      reseaux: { facebook: { type: String, default: null }, instagram: { type: String, default: null }, linkedin: { type: String, default: null } },
    },
    { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
  ),
  'site_parametres',
);

export interface DocumentApparence {
  slogan: string | null;
  couleur_principale: string;
  logo_id: Types.ObjectId | null;
  image_accueil_id: Types.ObjectId | null;
  seo_titre: string | null;
  seo_description: string | null;
  reseaux: { facebook: string | null; instagram: string | null; linkedin: string | null };
}
