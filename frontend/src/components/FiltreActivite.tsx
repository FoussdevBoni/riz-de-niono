import { useSearchParams } from 'react-router';

import { useSession } from '../modules/authentification/hooks/useSession';
import type { Activite } from '../modules/profil/types/profilTypes';
import { ACTIVITES } from '../navigation/menusNavigation';
import { SelectFiltre, type OptionFiltre } from './SelectFiltre';

/**
 * Filtre « Activité » des listes (navigation unique) : vide = toutes les activités du périmètre.
 * « Opérations générales » (sans activité) seulement pour les utilisateurs qui ont ce droit.
 */
export function FiltreActivite({ activites, general = false }: { activites?: Activite[]; general?: boolean }) {
  const { profil } = useSession();
  const [parametres, setParametres] = useSearchParams();
  const options: OptionFiltre[] = ACTIVITES.filter(({ code }) => profil?.activites.includes(code) && (!activites || activites.includes(code))).map(({ code, libelle }) => ({
    valeur: code,
    libelle,
  }));
  if (general && profil?.perimetre_general) options.push({ valeur: 'general', libelle: 'Opérations générales' });
  if (options.length < 2) return null;
  return (
    <SelectFiltre
      libelle="Activité"
      libelleTous="Toutes les activités"
      valeur={parametres.get('activite') ?? ''}
      options={options}
      onChange={(valeur) =>
        setParametres(
          (actuels) => {
            const suivants = new URLSearchParams(actuels);
            if (valeur) suivants.set('activite', valeur);
            else suivants.delete('activite');
            suivants.delete('page');
            return suivants;
          },
          { replace: true },
        )
      }
    />
  );
}
