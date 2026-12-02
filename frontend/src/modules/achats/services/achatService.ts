import { clientHttp, type PageResultats, type ParametresRequete } from '../../../api/clientHttp';
import type { ModePaiement } from '../../reglements-fournisseurs/types/reglementFournisseurTypes';
import type { Achat, DonneesAchat, TraitementRetour } from '../types/achatTypes';

/**
 * Service du module achats : endpoints /api/v1/achats (document 04), partagé par les trois activités,
 * dont la validation, la réception (entrée en stock) et l'annulation avec motif.
 */
export const achatService = {
  lister: (parametres: ParametresRequete = {}, signal?: AbortSignal) => clientHttp.get<PageResultats<Achat>>('/achats', parametres, signal),
  consulter: (id: string, signal?: AbortSignal) => clientHttp.get<Achat>(`/achats/${id}`, undefined, signal),
  creer: (donnees: DonneesAchat) => clientHttp.post<Achat>('/achats', donnees),
  modifier: (id: string, donnees: DonneesAchat) => clientHttp.patch<Achat>(`/achats/${id}`, donnees),
  valider: (id: string) => clientHttp.post<Achat>(`/achats/${id}/validation`),
  receptionner: (id: string, demande?: { cle_idempotence: string; lignes: { ligne_id: string; quantite: string }[] }) =>
    clientHttp.post<Achat>(`/achats/${id}/reception`, demande),
  avoirsDisponibles: (id: string, signal?: AbortSignal) =>
    clientHttp.get<{ items: { achat_source_id: string; retour_id: string; motif: string; date: string; solde: string }[] }>(
      `/achats/${id}/avoirs-disponibles`, undefined, signal,
    ),
  utiliserAvoir: (id: string, demande: { achat_source_id: string; retour_id: string; montant: string; cle_idempotence: string }) =>
    clientHttp.post<Achat>(`/achats/${id}/avoirs`, demande),
  annulerAvoir: (id: string, utilisationId: string, motif: string) =>
    clientHttp.post<Achat>(`/achats/${id}/avoirs/${utilisationId}/annulation`, { motif }),
  annulerRetour: (id: string, retourId: string, motif: string) =>
    clientHttp.post<Achat>(`/achats/${id}/retours/${retourId}/annulation`, { motif }),
  retourner: (id: string, demande: {
    cle_idempotence: string; motif: string; traitement: TraitementRetour; mode?: ModePaiement;
    lignes: { ligne_id: string; quantite: string }[];
  }) => clientHttp.post<Achat>(`/achats/${id}/retours`, demande),
  annuler: (id: string, motif: string) => clientHttp.post<Achat>(`/achats/${id}/annulation`, { motif }),
};
