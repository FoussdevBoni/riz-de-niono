import { Navigate, useLocation } from 'react-router';

import { useSession } from '../modules/authentification/hooks/useSession';
import { PageIntrouvablePage } from '../pages/systeme/PageIntrouvablePage';
import { ADRESSES, filtrerSections, groupesMenu, menuParametres, redirectionAncienneUrl } from './menusNavigation';

/** Entrée d'un groupe du menu (/production, /parametres…) : première page autorisée, sinon accès refusé. */
export function RedirectionGroupe({ groupe }: { groupe: string }) {
  const { profil } = useSession();
  const sections = groupe === 'parametres' ? [menuParametres] : (groupesMenu.find((g) => g.code === groupe)?.sections ?? []);
  const premiere = filtrerSections(profil, sections)[0]?.entrees[0];
  return <Navigate to={premiere ? ADRESSES[premiere.chemin]! : '/403'} replace state={{ depuis: `/${groupe}` }} />;
}

/** Adresse inconnue : redirection des anciennes adresses V1 (/:activite/…), sinon page introuvable. */
export function AncienneAdresse() {
  const { pathname, search } = useLocation();
  const cible = redirectionAncienneUrl(pathname, search);
  return cible ? <Navigate to={cible} replace /> : <PageIntrouvablePage />;
}
