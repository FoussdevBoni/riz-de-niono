import { clientHttp } from '../../../api/clientHttp';

export interface ElementATraiter {
  code: string;
  libelle: string;
  nombre: number;
  /** Module de navigation de la liste concernée et filtres à appliquer. */
  chemin: string;
  parametres?: Record<string, string>;
  ton: 'attention' | 'info';
}

export interface Accueil {
  periode: { debut: string; fin: string };
  ventes: { nombre: number; montant: string };
  argent_recu: string;
  argent_depense: string;
  reste_a_recevoir: string;
  reste_a_payer: string;
  a_traiter: ElementATraiter[];
}

/** Service de l'accueil : vue globale et actions à traiter (GET /accueil). */
export const accueilService = {
  lire: (signal?: AbortSignal) => clientHttp.get<Accueil>('/accueil', undefined, signal),
};
