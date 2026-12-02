import {
  AlertTriangle, ArrowDownLeft, ArrowUpRight, CircleDollarSign, ClipboardList, Factory, FileText, HandCoins, Package, PackagePlus, Plus,
  ShoppingBag, ShoppingCart, Tractor, Wallet, Wheat, type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router';

import { BlocRequete } from '../../../components/BlocRequete';
import { CarteIndicateur } from '../../../components/CarteIndicateur';
import { EnTetePage } from '../../../components/EnTetePage';
import { useRequete } from '../../../hooks/useRequete';
import { accueilService } from '../services/accueilService';
import { useSession } from '../../authentification/hooks/useSession';
import { actionsRapides } from '../../../navigation/actionsRapides';
import { cheminModule } from '../../../navigation/menusNavigation';
import { formaterMontant } from '../../../utils/formatage';


/**
 * Accueil (CDC §09) : un seul tableau de bord. Vue globale (ventes, argent reçu et dépensé, reste à recevoir
 * et à payer), opérations à traiter, actions rapides ; les indicateurs détaillés par activité sont dans chaque module (Vue d’ensemble) et dans les rapports.
 */
/** Présentation des actions rapides sur l'accueil : libellé court et icône (le libellé complet reste accessible). */
const PRESENTATION_ACTIONS: Record<string, { court: string; Icone: LucideIcon }> = {
  Vendre: { court: 'Vendre', Icone: ShoppingCart },
  'Recevoir un paiement': { court: 'Encaisser', Icone: HandCoins },
  'Nouvelle commande': { court: 'Commande', Icone: ClipboardList },
  'Nouveau devis': { court: 'Devis', Icone: FileText },
  Acheter: { court: 'Acheter', Icone: ShoppingBag },
  'Enregistrer une dépense': { court: 'Dépense', Icone: Wallet },
  'Mettre en sacs': { court: 'Mise en sacs', Icone: Package },
  'Nouveau produit': { court: 'Produit', Icone: PackagePlus },
  'Enregistrer une récolte': { court: 'Récolte', Icone: Wheat },
  'Enregistrer des travaux': { court: 'Travaux', Icone: Tractor },
  'Transformer du riz': { court: 'Transformer', Icone: Factory },
};

export function TableauDeBordPage() {
  const { profil } = useSession();
  const requete = useRequete((signal) => accueilService.lire(signal), []);
  const actions = actionsRapides(profil).slice(0, 6);

  return (
    <section className="accueil">
      <EnTetePage titre="Accueil" sousTitre="Ventes, argent reçu et dépensé, sommes à recevoir et à payer, et ce qu’il reste à faire." />

      {actions.length > 0 && (
        <nav className="actions-accueil" aria-label="Actions rapides">
          {actions.map((action) => {
            const { court, Icone } = PRESENTATION_ACTIONS[action.libelle] ?? { court: action.libelle, Icone: Plus };
            return (
              <Link key={action.lien} to={action.lien} className="actions-accueil__tuile" title={action.libelle} aria-label={action.libelle}>
                <span className="actions-accueil__icone" aria-hidden="true"><Icone size={20} strokeWidth={2} /></span>
                <span className="actions-accueil__libelle">{court}</span>
              </Link>
            );
          })}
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

    </section>
  );
}
