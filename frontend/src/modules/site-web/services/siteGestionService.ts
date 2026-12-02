import { clientHttp } from '../../../api/clientHttp';
import type { ApparenceSite, ContenuSite, EditorialSite, FicheProduitSite, MediaSite, MessageSite, TypeContenuSite } from '../types/siteTypes';

const base = '/site-gestion';

/** Administration du site intégrée à la gestion : contenus, apparence, messages, médias et fiches produits publiques. */
export const siteGestionService = {
  listerContenus: (type: TypeContenuSite, signal?: AbortSignal) => clientHttp.get<{ items: EditorialSite[] }>(`${base}/${type}`, undefined, signal),
  lireContenu: (type: TypeContenuSite, slug: string, signal?: AbortSignal) => clientHttp.get<EditorialSite>(`${base}/${type}/${slug}`, undefined, signal),
  enregistrerBrouillon: (type: TypeContenuSite, slug: string, revision: number, contenu: ContenuSite) => clientHttp.patch<EditorialSite>(`${base}/${type}/${slug}`, { revision, contenu }),
  publier: (type: TypeContenuSite, slug: string, revision: number) => clientHttp.post<EditorialSite>(`${base}/${type}/${slug}/publication`, { revision }),
  depublier: (type: TypeContenuSite, slug: string) => clientHttp.post<EditorialSite>(`${base}/${type}/${slug}/retrait`, {}),

  lireApparence: (signal?: AbortSignal) => clientHttp.get<ApparenceSite>(`${base}/apparence`, undefined, signal),
  modifierApparence: (modifications: Partial<ApparenceSite>) => clientHttp.patch<ApparenceSite>(`${base}/apparence`, modifications),

  listerMessages: (filtres: { statut?: string; type?: string }, signal?: AbortSignal) =>
    clientHttp.get<{ items: MessageSite[] }>(`${base}/messages`, { statut: filtres.statut || undefined, type: filtres.type || undefined }, signal),
  traiterMessage: (id: string) => clientHttp.post<MessageSite>(`${base}/messages/${id}/traitement`),
  rattacherMessage: (id: string, choix: { type: 'fournisseur' | 'client'; tiers_id?: string | null; creer?: boolean }) =>
    clientHttp.post<MessageSite>(`${base}/messages/${id}/rattachement`, choix),

  listerMedias: (signal?: AbortSignal) => clientHttp.get<{ items: MediaSite[] }>(`${base}/medias`, undefined, signal),
  televerserMedia: (fichier: File) => clientHttp.envoyerFichier<MediaSite>(`${base}/medias`, fichier),
  modifierMedia: (id: string, modifications: { nom?: string; texte_alternatif?: string | null }) => clientHttp.patch<MediaSite>(`${base}/medias/${id}`, modifications),
  supprimerMedia: (id: string) => clientHttp.supprimer<void>(`${base}/medias/${id}`),

  lireProduit: (id: string, signal?: AbortSignal) => clientHttp.get<FicheProduitSite>(`${base}/produits/${id}`, undefined, signal),
  publierProduit: (id: string, corps: unknown) => clientHttp.patch(`${base}/produits/${id}`, corps),
};
