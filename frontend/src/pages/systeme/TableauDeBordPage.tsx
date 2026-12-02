import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CircleDollarSign, HandCoins, Plus, ShoppingCart } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link, useSearchParams } from 'react-router';

import { BlocRequete } from '../../components/BlocRequete';
import { CarteIndicateur } from '../../components/CarteIndicateur';
import { EnTetePage } from '../../components/EnTetePage';
import { useRequete } from '../../hooks/useRequete';
import { accueilService } from '../../modules/accueil/services/accueilService';
import { useSession } from '../../modules/authentification/hooks/useSession';
import { possedeActivite, possedePermission } from '../../modules/authentification/utils/permissions';
import type { Activite } from '../../modules/profil/types/profilTypes';
import { actionsRapides } from '../../navigation/actionsRapides';
import { ACTIVITES, cheminModule } from '../../navigation/menusNavigation';
import { formaterMontant } from '../../utils/formatage';
import { TableauDeBordCommercialisationPage } from '../commercialisation/TableauDeBordCommercialisationPage';
import { TableauDeBordProductionPage } from '../production/TableauDeBordProductionPage';
import { TableauDeBordTransformationPage } from '../transformation/TableauDeBordTransformationPage';

const INDICATEURS: Record<Activite, { module: string; Vue: () => ReactElement }> = {
  commercialisation: { module: 'tableau_de_bord_commercialisation', Vue: TableauDeBordCommercialisationPage },
  production: { module: 'tableau_de_bord_production', Vue: TableauDeBordProductionPage },
  transformation: { module: 'tableau_de_bord_transformation', Vue: TableauDeBordTransformationPage },
};

/**
 * Accueil (CDC §09) : un seul tableau de bord. Vue globale (ventes, argent reçu et dépensé, reste à recevoir
 * et à payer), opérations à traiter, actions rapides, puis indicateurs détaillés par activité.
 */
export function TableauDeBordPage() {
  const { profil } = useSession();
  const [parametres, setParametres] = useSearchParams();
  const requete = useRequete((signal) => accueilService.lire(signal), []);
  const actions = actionsRapides(profil).slice(0, 6);
  const detaillees = ACTIVITES.filter(({ code }) => possedeActivite(profil, code) && possedePermission(profil, INDICATEURS[code].module));
  const choisie = detaillees.find(({ code }) => code === parametres.get('activite'))?.code ?? detaillees[0]?.code;
  const Vue = choisie ? INDICATEURS[choisie].Vue : null;

  return (
    <section>
      <EnTetePage titre="Accueil" sousTitre="Ventes, argent reçu et dépensé, sommes à recevoir et à payer, et ce qu’il reste à faire." />

      {actions.length > 0 && (
        <nav className="formulaire__actions" aria-label="Actions rapides">
          {actions.map((action) => (
            <Link key={action.lien} to={action.lien} className="bouton bouton--secondaire">
              <Plus size={16} aria-hidden="true" /> {action.libelle}
            </Link>
          ))}
        </nav>
      )}

      <BlocRequete {...requete} cartes={5}>
        {(accueil) => (
          <>
            <div className="grille-indicateurs">
              <CarteIndicateur libelle="Ventes du mois" valeur={formaterMontant(accueil.ventes.montant)} precision={`${accueil.ventes.nombre} vente(s)`} icone={ShoppingCart} ton="accent" />
              <CarteIndicateur libelle="Argent reçu ce mois" valeur={formaterMontant(accueil.argent_recu)} icone={ArrowDownLeft} ton="succes" />
              <CarteIndicateur libelle="Argent dépensé ce mois" valeur={formaterMontant(accueil.argent_depense)} icone={ArrowUpRight} />
              <CarteIndicateur libelle="Argent que les clients nous doivent" valeur={formaterMontant(accueil.reste_a_recevoir)} icone={HandCoins} ton={Number(accueil.reste_a_recevoir) > 0 ? 'attention' : undefined} />
              <CarteIndicateur libelle="Argent à payer" valeur={formaterMontant(accueil.reste_a_payer)} icone={CircleDollarSign} ton={Number(accueil.reste_a_payer) > 0 ? 'attention' : undefined} />
            </div>

            <section className="panneau" aria-labelledby="titre-a-traiter">
              <div className="panneau__entete">
                <div>
                  <h2 id="titre-a-traiter" className="panneau__titre">À traiter</h2>
                  <p className="panneau__sous-titre">Opérations en attente, alertes de stock et demandes reçues</p>
                </div>
              </div>
              {accueil.a_traiter.length === 0 ? (
                <p>Rien en attente pour le moment.</p>
              ) : (
                <ul className="liste-a-traiter">
                  {accueil.a_traiter.map((element) => (
                    <li key={element.code}>
                      <Link to={`${cheminModule(element.chemin)}${element.parametres ? `?${new URLSearchParams(element.parametres)}` : ''}`}>
                        {element.ton === 'attention' && <AlertTriangle size={16} aria-hidden="true" />}
                        <strong>{element.nombre}</strong> {element.libelle}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </BlocRequete>

      {detaillees.length > 0 && Vue && (
        <section aria-label="Indicateurs par activité">
          {detaillees.length > 1 && (
            <nav aria-label="Activité des indicateurs" className="formulaire__actions">
              {detaillees.map(({ code, libelle }) => (
                <button
                  key={code}
                  type="button"
                  className={choisie === code ? 'bouton' : 'bouton bouton--secondaire'}
                  aria-pressed={choisie === code}
                  onClick={() => setParametres({ activite: code }, { replace: true })}
                >
                  {libelle}
                </button>
              ))}
            </nav>
          )}
          <Vue key={choisie} />
        </section>
      )}
    </section>
  );
}
