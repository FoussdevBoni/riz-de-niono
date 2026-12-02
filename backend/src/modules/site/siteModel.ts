import { model, Schema } from 'mongoose';

const contenuSchema = new Schema({
  titre: { type: String, required: true },
  description: String,
  sections: [{ _id: false, titre: String, texte: String }],
}, { _id: false });

export const PAGES_SITE = ['accueil', 'a-propos', 'activites', 'contact'] as const;
export interface ContenuSite {
  titre: string;
  description?: string;
  sections: { titre: string; texte: string }[];
}

const editorial = () => new Schema({
  slug: { type: String, unique: true, required: true },
  revision: { type: Number, required: true },
  brouillon: { type: contenuSchema, required: true },
  publie: { type: contenuSchema, default: null },
  publie_at: { type: Date, default: null },
  historique: [{ _id: false, revision: Number, contenu: contenuSchema, date: Date }],
}, { timestamps: true, versionKey: false });

export interface DocumentEditorial {
  slug: string;
  revision: number;
  brouillon: ContenuSite;
  publie: ContenuSite | null;
  publie_at: Date | null;
  historique: { revision: number; contenu: ContenuSite; date: Date }[];
}

export const SitePageModel = model('SitePage', editorial(), 'site_pages');
export const SiteActualiteModel = model('SiteActualite', editorial(), 'site_actualites');

export const MessageSiteModel = model('MessageSite', new Schema({
  reference: { type: String, required: true, unique: true },
  type: { type: String, enum: ['contact', 'collaboration'], required: true },
  sujet: { type: String, required: true },
  nom: { type: String, required: true },
  telephone: String,
  email: String,
  texte: { type: String, required: true },
  statut: { type: String, enum: ['nouveau', 'traite'], default: 'nouveau' },
  cle: { type: String, required: true, unique: true },
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false }), 'messages_site');

export const MediaSiteModel = model('MediaSite', new Schema({
  nom: { type: String, required: true },
  url: { type: String, required: true },
  public_id: { type: String, required: true, unique: true },
  octets: Number,
}, { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false }), 'medias_site');
