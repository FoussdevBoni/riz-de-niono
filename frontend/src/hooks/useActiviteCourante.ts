import { useLocation, useSearchParams } from 'react-router';

import { useSession } from '../modules/authentification/hooks/useSession';
import type { Activite, Profil } from '../modules/profil/types/profilTypes';

const ACTIVITES: Activite[] = ['production', 'transformation', 'commercialisation'];

/**
 * Navigation unique (CDC V2 §09) : l'activité n'est plus un espace mais une donnée des opérations.
 * - useFiltreActivite : filtre facultatif des listes (?activite=…), absent = toutes les activités du périmètre ;
 * - useActiviteCourante : activité proposée pour une saisie (filtre courant, rubrique Production ou
 *   Transformation, sinon activité principale de l'utilisateur), toujours modifiable dans le formulaire.
 */
export function useFiltreActivite(): Activite | 'general' | undefined {
  const [parametres] = useSearchParams();
  const valeur = parametres.get('activite');
  if (valeur === 'general') return 'general';
  return ACTIVITES.includes(valeur as Activite) ? (valeur as Activite) : undefined;
}

export function activitePrincipale(profil: Profil | null, preferees: Activite[] = ['commercialisation', 'production', 'transformation']): Activite {
  return preferees.find((activite) => profil?.activites.includes(activite)) ?? profil?.activites[0] ?? 'production';
}

export function useActiviteCourante(preferees?: Activite[]): Activite {
  const { profil } = useSession();
  const { pathname } = useLocation();
  const filtre = useFiltreActivite();
  if (filtre && filtre !== 'general') return filtre;
  const segment = pathname.split('/')[1];
  if (segment === 'production' || segment === 'transformation') return segment;
  return activitePrincipale(profil, preferees);
}

/** Achats, dépenses et paiements aux fournisseurs : activité proposée ou opérations générales. */
export function usePerimetreOperations(): Activite | 'general' {
  const filtre = useFiltreActivite();
  const activite = useActiviteCourante();
  return filtre === 'general' ? 'general' : activite;
}
