import { model, Schema, type Types } from 'mongoose';

/** Devis et demandes de devis du site (docs/v2/06 §3). Un devis ne réserve rien ; conversion unique. */
export const STATUTS_DEVIS = ['nouvelle', 'en_traitement', 'envoye', 'accepte', 'refuse', 'expire', 'converti', 'abandonne'] as const;
export type StatutDevis = (typeof STATUTS_DEVIS)[number];
export const ORIGINES_DEVIS = ['site', 'manuel'] as const;

const ligneDevisSchema = new Schema(
  {
    ligne_id: { type: Schema.Types.ObjectId, required: true },
    produit_id: { type: Schema.Types.ObjectId, required: true },
    format_id: { type: Schema.Types.ObjectId, default: null },
    quantite: { type: Schema.Types.Decimal128, required: true },
    prix_propose: { type: Schema.Types.Decimal128, default: null },
    nom_produit: { type: String, required: true },
    libelle_format: { type: String, default: null },
  },
  { _id: false },
);

export const devisSchema = new Schema(
  {
    reference: { type: String, required: true },
    origine: { type: String, enum: ORIGINES_DEVIS, required: true },
    demandeur: {
      nom: { type: String, required: true, trim: true },
      entreprise: { type: String, default: null, trim: true },
      telephone: { type: String, default: null, trim: true },
      telephone_normalise: { type: String, default: null },
      email: { type: String, default: null, trim: true, lowercase: true },
      lieu_livraison: { type: String, default: null, trim: true },
      message: { type: String, default: null, trim: true },
    },
    client_id: { type: Schema.Types.ObjectId, default: null, index: true },
    lignes: { type: [ligneDevisSchema], default: [] },
    montant_total: { type: Schema.Types.Decimal128, default: null },
    statut: { type: String, enum: STATUTS_DEVIS, default: 'nouvelle', index: true },
    valide_jusqu_au: { type: Date, default: null },
    assigne_a_id: { type: Schema.Types.ObjectId, default: null },
    notes_internes: { type: [{ _id: false, texte: String, auteur_id: Schema.Types.ObjectId, date: Date }], default: [] },
    historique: { type: [{ _id: false, statut: String, auteur_id: Schema.Types.ObjectId, date: Date }], default: [] },
    commande_id: { type: Schema.Types.ObjectId, default: null },
    cle_idempotence: { type: String, default: null },
    ip_hash: { type: String, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }, versionKey: false },
);

devisSchema.index({ reference: 1 }, { unique: true });
devisSchema.index({ commande_id: 1 }, { unique: true, partialFilterExpression: { commande_id: { $type: 'objectId' } } });
devisSchema.index({ cle_idempotence: 1 }, { unique: true, partialFilterExpression: { cle_idempotence: { $type: 'string' } } });
devisSchema.index({ created_at: -1 });

export interface DocumentLigneDevis {
  ligne_id: Types.ObjectId;
  produit_id: Types.ObjectId;
  format_id: Types.ObjectId | null;
  quantite: Types.Decimal128;
  prix_propose: Types.Decimal128 | null;
  nom_produit: string;
  libelle_format: string | null;
}

export interface DocumentDevis {
  _id: Types.ObjectId;
  reference: string;
  origine: 'site' | 'manuel';
  demandeur: {
    nom: string;
    entreprise: string | null;
    telephone: string | null;
    telephone_normalise: string | null;
    email: string | null;
    lieu_livraison: string | null;
    message: string | null;
  };
  client_id: Types.ObjectId | null;
  lignes: DocumentLigneDevis[];
  montant_total: Types.Decimal128 | null;
  statut: StatutDevis;
  valide_jusqu_au: Date | null;
  assigne_a_id: Types.ObjectId | null;
  notes_internes: { texte: string; auteur_id: Types.ObjectId | null; date: Date }[];
  historique: { statut: string; auteur_id: Types.ObjectId | null; date: Date }[];
  commande_id: Types.ObjectId | null;
  cle_idempotence: string | null;
  created_at: Date;
  updated_at: Date;
}

export const DevisModel = model('Devis', devisSchema, 'devis');
