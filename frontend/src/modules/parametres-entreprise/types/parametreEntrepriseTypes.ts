export interface CoordonneesEntreprise {
  adresse: string | null;
  telephone: string | null;
  email: string | null;
}

/** Paramètres renvoyés par /parametres-entreprise (document 04). */
export interface ParametresEntreprise {
  _id: string;
  nom: string;
  coordonnees: CoordonneesEntreprise;
  /** Code ISO 4217 de trois lettres, par exemple XOF. */
  devise: string;
  /** Numéro WhatsApp affiché sur le site (format international). */
  whatsapp: string | null;
  /** Mentions légales des documents ; un champ vide n'est pas imprimé (aucun taux supposé). */
  fiscal: InformationsFiscales;
  updated_at: string;
}

export interface InformationsFiscales {
  nif: string | null;
  rccm: string | null;
  taux_tva: number | null;
  mentions: string | null;
}

/** Les coordonnées transmises sont fusionnées avec les existantes ; null efface un champ. */
export interface DonneesParametres {
  nom?: string;
  coordonnees?: Partial<CoordonneesEntreprise>;
  devise?: string;
  whatsapp?: string | null;
  fiscal?: Partial<InformationsFiscales>;
}
