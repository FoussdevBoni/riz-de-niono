import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';

import { useSession } from '../modules/authentification/hooks/useSession';
import { usePeut } from '../modules/authentification/hooks/usePeut';
import type { CodeAction } from '../modules/profil/types/profilTypes';
import { satisfaitActivite, type ExigenceActivite } from './menusNavigation';

/**
 * Garde d'une page : mêmes droits que l'entrée de menu (activité exigée par l'API et consultation du module),
 * plus l'action exigée par la page (saisie pour la création et la modification).
 * Une URL ouverte directement sans ces droits mène à la page d'accès refusé. L'API contrôle à nouveau chaque appel.
 */
export function RouteAutorisee({
  activite,
  module,
  action,
  children,
}: {
  activite?: ExigenceActivite;
  module: string;
  action?: CodeAction;
  children: ReactNode;
}) {
  const { profil } = useSession();
  const location = useLocation();
  const peutConsulter = usePeut(module);
  const peutAgir = usePeut(module, action);
  const autorise = satisfaitActivite(profil, activite) && peutConsulter && peutAgir;
  if (!autorise) return <Navigate to="/403" replace state={{ depuis: location.pathname }} />;
  return <>{children}</>;
}
