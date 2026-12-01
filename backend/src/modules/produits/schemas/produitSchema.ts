import { Schema } from 'mongoose';

import { ACTIVITES } from '../../utilisateurs/schemas/utilisateurSchema.js';

export const MODES_VALORISATION = ['non_defini', 'valeur_reference', 'sans_valeur'] as const;
export type ModeValorisation = (typeof MODES_VALORISATION)[number];
export const AFFICHAGES_PRIX = ['masque', 'affiche', 'sur_demande'] as const;
export const DISPONIBILITES_PUBLIQUES = ['disponible', 'sur_commande', 'indisponible'] as const;

export const produitSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true },
    nom: { type: String, required: true, trim: true },
    categorie_id: { type: Schema.Types.ObjectId, required: true, index: true },
    /** Unité dans laquelle les quantités du produit sont stockées (kg, sac, litre...). */
    unite_stock: { type: String, required: true, trim: true },
    /** Activités qui utilisent la référence : une même fiche peut servir à plusieurs activités. */
    activites: { type: [{ type: String, enum: ACTIVITES }], default: [], index: true },
    stockable: { type: Boolean, default: true },
    /** Prix de vente par unité de stock, en FCFA. */
    prix_vente: { type: Schema.Types.Decimal128, default: null },
    actif: { type: Boolean, default: true },
    /** Seuil d'alerte de stock bas, en unité de base (facultatif). */
    seuil_alerte: { type: Schema.Types.Decimal128, default: null },
    /** Répartition des coûts entre produits obtenus (docs/v2/04 §5) : jamais supposé de valeur nulle. */
    mode_valorisation_coproduit: { type: String, enum: MODES_VALORISATION, default: 'non_defini' },
    valeur_reference: { type: Schema.Types.Decimal128, default: null },
    /** Présentation sur le site public : publication explicite, indépendante de l'usage interne. */
    publication: {
      publie: { type: Boolean, default: false },
      slug: { type: String, default: null },
      slugs_precedents: { type: [String], default: [] },
      nom_public: { type: String, default: null },
      resume: { type: String, default: null },
      description: { type: String, default: null },
      media_ids: { type: [Schema.Types.ObjectId], default: [] },
      affichage_prix: { type: String, enum: AFFICHAGES_PRIX, default: 'sur_demande' },
      disponibilite: { type: String, enum: DISPONIBILITES_PUBLIQUES, default: 'disponible' },
      disponibilite_auto: { type: Boolean, default: false },
      mise_en_avant: { type: Boolean, default: false },
      seo_titre: { type: String, default: null },
      seo_description: { type: String, default: null },
      publie_at: { type: Date, default: null },
    },
    schema_version: { type: Number, default: 2 },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
);

produitSchema.index({ 'publication.slug': 1 }, { unique: true, partialFilterExpression: { 'publication.slug': { $type: 'string' } } });
produitSchema.index({ 'publication.publie': 1 });
