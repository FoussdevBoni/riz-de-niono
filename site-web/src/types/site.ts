export interface ImageSite { url: string; texte?: string }
export interface Contenu { titre: string; description?: string; image?: ImageSite; sections?: { titre: string; texte: string; image?: ImageSite }[] }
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
