export interface ImageSite { url: string; texte?: string }
export interface SectionSite { titre: string; texte: string; image?: ImageSite; modele?: 'standard' | 'activite' | 'demarche' | 'titre_activites' | 'titre_produits' }
export interface Contenu { titre: string; description?: string; image?: ImageSite; sections?: SectionSite[]; appel?: { titre?: string; texte?: string; bouton?: string; image?: ImageSite } | null; seo_titre?: string; seo_description?: string }
export interface Actualite extends Contenu { slug: string }
export interface Produit {
  id: string;
  slug: string;
  nom: string;
  resume?: string;
  description?: string;
  disponibilite?: 'disponible' | 'sur_commande' | 'indisponible';
  affichage_prix: string;
  prix?: string | null;
  seo_titre?: string;
  seo_description?: string;
  images?: ImageSite[];
  formats?: { id: string; libelle: string; prix?: string | null }[];
}
export interface Catalogue { page_suivante?: boolean; items: Produit[]; categories: { id: string; nom: string }[] }
export interface Entreprise {
  nom?: string;
  devise?: string;
  whatsapp?: string;
  coordonnees?: { adresse?: string; email?: string; telephone?: string; whatsapp?: string };
  apparence?: {
    logo?: ImageSite;
    image_accueil?: ImageSite;
    couleur_principale?: string;
    slogan?: string;
    seo_titre?: string;
    seo_description?: string;
    reseaux?: Partial<Record<'facebook' | 'instagram' | 'linkedin', string>>;
  };
}
export interface PageSite {
  /** Une lecture de l'API a échoué : contenus dynamiques absents, contenus éditoriaux par défaut affichés. */
  indisponible?: boolean;
  chemin: string;
  entreprise: Entreprise | null;
  produit: Produit | null;
  catalogue: Catalogue | null;
  actualites: { items: Actualite[] } | null;
  contenu: Contenu;
  introuvable: boolean;
  numeroPage: number;
  recherche: string;
  categorie: string;
  selection: string;
}
export interface LignePanier { article: string; quantite: string }
export type ApiSite = <T>(chemin: string, options?: RequestInit) => Promise<T | null>;
