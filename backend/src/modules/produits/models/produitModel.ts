import { model, type Types } from 'mongoose';

import type { Activite } from '../../utilisateurs/schemas/utilisateurSchema.js';
import { produitSchema, type ModeValorisation } from '../schemas/produitSchema.js';

export interface PublicationProduit {
  publie: boolean;
  slug: string | null;
  slugs_precedents: string[];
  nom_public: string | null;
  resume: string | null;
  description: string | null;
  media_ids: Types.ObjectId[];
  affichage_prix: 'masque' | 'affiche' | 'sur_demande';
  disponibilite: 'disponible' | 'sur_commande' | 'indisponible';
  disponibilite_auto: boolean;
  mise_en_avant: boolean;
  seo_titre: string | null;
  seo_description: string | null;
  publie_at: Date | null;
}

export interface DocumentProduit {
  _id: Types.ObjectId;
  code: string;
  nom: string;
  categorie_id: Types.ObjectId;
  unite_stock: string;
  activites: Activite[];
  stockable: boolean;
  prix_vente: Types.Decimal128 | null;
  actif: boolean;
  seuil_alerte?: Types.Decimal128 | null;
  mode_valorisation_coproduit?: ModeValorisation;
  valeur_reference?: Types.Decimal128 | null;
  publication?: PublicationProduit;
  created_at: Date;
  updated_at: Date;
}

export const ProduitModel = model('Produit', produitSchema, 'produits');
