import { clientHttp, ErreurApi } from '../../../api/clientHttp';
import type { Profil } from '../../profil/types/profilTypes';

export interface ResultatConnexion {
  expire_at: string;
  profil: Profil;
  csrf: string;
}

interface SessionCourante {
  profil: Profil;
  csrf: string;
}

/**
 * Service du module authentification : endpoints /api/v1/auth/* (document 04 et docs/v2/13).
 * La session est portée par un cookie HttpOnly posé par l'API ; le service transmet seulement
 * le jeton CSRF au client HTTP.
 */
export const authentificationService = {
  async connecter(email: string, motDePasse: string): Promise<Profil> {
    const resultat = await clientHttp.post<ResultatConnexion>('/auth/connexion', { email, mot_de_passe: motDePasse });
    clientHttp.definirSession(resultat.csrf);
    return resultat.profil;
  },

  /** Au chargement de l'application : relit la session du cookie, ou null s'il n'y en a pas. */
  async restaurerSession(): Promise<Profil | null> {
    try {
      const session = await clientHttp.get<SessionCourante>('/auth/session');
      clientHttp.definirSession(session.csrf);
      return session.profil;
    } catch (erreur) {
      if (erreur instanceof ErreurApi && erreur.statut === 401) return null;
      throw erreur;
    }
  },

  /** Révoque la session côté serveur ; l'état local est oublié même si l'appel échoue. */
  async deconnecter(): Promise<void> {
    try {
      await clientHttp.post<void>('/auth/deconnexion');
    } finally {
      clientHttp.oublierSession();
    }
  },

  /** Réponse 202 que l'adresse corresponde ou non à un compte. */
  demanderReinitialisation: (email: string) => clientHttp.post<void>('/auth/reinitialisation', { email }),

  confirmerReinitialisation: (jeton: string, nouveauMotDePasse: string) =>
    clientHttp.post<void>('/auth/reinitialisation/confirmation', { jeton, nouveau_mot_de_passe: nouveauMotDePasse }),

  /** Action à exécuter quand l'API refuse la session (expirée ou révoquée). */
  surSessionInvalide: (action: () => void) => clientHttp.definirSurSessionInvalide(action),
};
