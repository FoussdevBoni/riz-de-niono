/** Types de l'administration du site public (docs/v2/08). */

export type TypeContenuSite = 'pages' | 'actualites';

export type ModeleSectionSite = 'standard' | 'activite' | 'demarche' | 'titre_activites' | 'titre_produits';

export interface SectionSite {
  titre: string;
  texte: string;
  image_id?: string | null;
  modele?: ModeleSectionSite;
}

export interface AppelSite {
  titre?: string | null;
  texte?: string | null;
  bouton?: string | null;
  image_id?: string | null;
}

export interface ContenuSite {
  titre: string;
  description?: string | null;
  image_id?: string | null;
  sections: SectionSite[];
  appel?: AppelSite | null;
  seo_titre?: string | null;
  seo_description?: string | null;
}

export interface EditorialSite {
  slug: string;
  revision: number;
  publie: ContenuSite | null;
  publie_at?: string | null;
  brouillon: ContenuSite | null;
  historique?: { revision: number; date: string; contenu: ContenuSite }[];
}

export interface ApparenceSite {
  slogan: string | null;
  couleur_principale: string;
  logo_id: string | null;
  image_accueil_id: string | null;
  seo_titre: string | null;
  seo_description: string | null;
  reseaux: { facebook: string | null; instagram: string | null; linkedin: string | null };
}

export interface MessageSite {
  _id: string;
  reference: string;
  type: 'contact' | 'collaboration';
  sous_type?: string | null;
  nom: string;
  entreprise?: string | null;
  email?: string | null;
  telephone?: string | null;
  sujet: string;
  texte: string;
  statut: 'nouveau' | 'traite';
  fournisseur_id?: string | null;
  client_id?: string | null;
  created_at: string;
  traite_at?: string | null;
}

export interface MediaSite {
  _id: string;
  nom: string;
  url: string;
  octets?: number;
  texte_alternatif?: string | null;
  utilisee?: boolean;
}

export interface PublicationProduitSite {
  media_ids: string[];
  slug: string;
  publie: boolean;
  nom_public: string;
  resume: string;
  description: string;
  affichage_prix: string;
  disponibilite: string;
  disponibilite_auto: boolean;
  mise_en_avant: boolean;
  seo_titre: string;
  seo_description: string;
}

export interface FicheProduitSite {
  nom: string;
  actif: boolean;
  publication?: Partial<PublicationProduitSite> | null;
  formats?: { _id: string; libelle: string; actif: boolean; publie: boolean }[];
}
