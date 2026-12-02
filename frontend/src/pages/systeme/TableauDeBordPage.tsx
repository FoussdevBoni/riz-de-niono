import { Link, useSearchParams } from 'react-router';

import { EnTetePage } from '../../components/EnTetePage';
import { useSession } from '../../modules/authentification/hooks/useSession';
import { espacesAutorises, filtrerSections, CHEMIN_TABLEAU_DE_BORD } from '../../navigation/menusNavigation';
import { TableauDeBordCommercialisationPage } from '../commercialisation/TableauDeBordCommercialisationPage';
import { TableauDeBordProductionPage } from '../production/TableauDeBordProductionPage';
import { TableauDeBordTransformationPage } from '../transformation/TableauDeBordTransformationPage';

const indicateurs = {
  commercialisation: TableauDeBordCommercialisationPage,
  production: TableauDeBordProductionPage,
  transformation: TableauDeBordTransformationPage,
};

export function TableauDeBordPage() {
  const { profil } = useSession();
  const [parametres, setParametres] = useSearchParams();
  const espaces = espacesAutorises(profil);
  const disponibles = espaces.filter((espace) => filtrerSections(profil, espace.sections)
    .some((section) => section.entrees.some((entree) => entree.chemin === CHEMIN_TABLEAU_DE_BORD)));
  const activite = disponibles.find(({ code }) => code === parametres.get('activite'))?.code;
  const Vue = activite ? indicateurs[activite] : null;
  return (
    <section>
      <EnTetePage titre="Tableau de bord" />
      {disponibles.length > 0 && (
        <nav aria-label="Indicateurs du tableau de bord" className="formulaire__actions">
          <button type="button" className={activite ? 'bouton bouton--secondaire' : 'bouton'}
            aria-pressed={!activite} onClick={() => setParametres({})}>Vue d’ensemble</button>
          {disponibles.map(({ code, libelle }) => (
            <button key={code} type="button" className={activite === code ? 'bouton' : 'bouton bouton--secondaire'}
              aria-pressed={activite === code} onClick={() => setParametres({ activite: code })}>{libelle}</button>
          ))}
        </nav>
      )}
      {Vue ? <Vue key={activite} /> : (
        <>
          {disponibles.map(({ code }) => {
            const Indicateurs = indicateurs[code];
            return <Indicateurs key={code} />;
          })}
          {!disponibles.length && espaces.map(({ code, libelle }) => (
            <Link key={code} className="bouton bouton--secondaire" to={`/${code}`}>{libelle}</Link>
          ))}
        </>
      )}
    </section>
  );
}
