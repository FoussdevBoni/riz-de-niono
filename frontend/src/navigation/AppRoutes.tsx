import { ModaleEdition } from '../components/ModaleEdition';
import type { ComponentType } from 'react';
import { createBrowserRouter, Outlet, RouterProvider, type RouteObject } from 'react-router';

import { EspaceTravailLayout } from '../layouts/EspaceTravailLayout';
import { PublicLayout } from '../layouts/PublicLayout';
import { FournisseurSession } from '../modules/authentification/components/FournisseurSession';
import { ConnexionPage } from '../modules/authentification/pages/ConnexionPage';
import { MotDePasseOubliePage } from '../modules/authentification/pages/MotDePasseOubliePage';
import { ReinitialiserMotDePassePage } from '../modules/authentification/pages/ReinitialiserMotDePassePage';
import { ClientModifierPage, ClientNouveauPage, ClientPage, ClientsPage } from '../modules/commercialisation/clients/pages/ClientsPages';
import { CommandeClientPage } from '../modules/commercialisation/commandes-clients/pages/CommandeClientPage';
import { CommandeClientModifierPage, CommandeClientNouveauPage, CommandesClientsPage } from '../modules/commercialisation/commandes-clients/pages/CommandesClientsPages';
import { EncaissementModifierPage, EncaissementNouveauPage, EncaissementPage, EncaissementsPage } from '../modules/commercialisation/encaissements/pages/EncaissementsPages';
import { RetourClientModifierPage, RetourClientNouveauPage, RetourClientPage, RetoursClientsPage } from '../modules/commercialisation/retours-clients/pages/RetoursClientsPages';
import { VentePage } from '../modules/ventes/pages/VentePage';
import { VenteModifierPage, VenteNouveauPage, VentesPage } from '../modules/ventes/pages/VentesPages';
import { JournalOperationPage, JournalOperationsPage } from '../modules/journal-operations/pages/JournalOperationsPages';
import { ParametresEntrepriseModifierPage, ParametresEntreprisePage } from '../modules/parametres-entreprise/pages/ParametresEntreprisePages';
import { RoleModifierPage, RoleNouveauPage, RolePage, RolesPage } from '../modules/roles/pages/RolesPages';
import { UtilisateurModifierPage, UtilisateurNouveauPage, UtilisateurPage, UtilisateursPage } from '../modules/utilisateurs/pages/UtilisateursPages';
import { AchatPage } from '../modules/achats/pages/AchatPage';
import { AchatModifierPage, AchatNouveauPage, AchatsPage } from '../modules/achats/pages/AchatsPages';
import { FournisseurModifierPage, FournisseurNouveauPage, FournisseurPage, FournisseursPage } from '../modules/fournisseurs/pages/FournisseursPages';
import { ReglementFournisseurPage } from '../modules/reglements-fournisseurs/pages/ReglementFournisseurPage';
import {
  ReglementFournisseurModifierPage,
  ReglementFournisseurNouveauPage,
  ReglementsFournisseursPage,
} from '../modules/reglements-fournisseurs/pages/ReglementsFournisseursPages';
import {
  CategorieProduitModifierPage,
  CategorieProduitNouveauPage,
  CategorieProduitPage,
  CategoriesProduitsPage,
} from '../modules/categories-produits/pages/CategoriesProduitsPages';
import { ProduitModifierPage, ProduitNouveauPage } from '../modules/produits/pages/ProduitEditionPages';
import { ProduitPage } from '../modules/produits/pages/ProduitPage';
import { ProduitsPage } from '../modules/produits/pages/ProduitsPage';
import { CultureModifierPage, CultureNouveauPage, CulturePage, CulturesPage } from '../modules/production/cultures/pages/CulturesPages';
import {
  EquipeProductionModifierPage,
  EquipeProductionNouveauPage,
  EquipeProductionPage,
  EquipesProductionPage,
} from '../modules/production/equipes-production/pages/EquipesProductionPages';
import { OperationAgricoleModifierPage, OperationAgricoleNouveauPage } from '../modules/production/operations-agricoles/pages/OperationAgricoleEditionPages';
import { OperationAgricolePage } from '../modules/production/operations-agricoles/pages/OperationAgricolePage';
import { OperationsAgricolesPage } from '../modules/production/operations-agricoles/pages/OperationsAgricolesPage';
import {
  TypeOperationAgricoleModifierPage,
  TypeOperationAgricoleNouveauPage,
  TypeOperationAgricolePage,
  TypesOperationsAgricolesPage,
} from '../modules/production/types-operations-agricoles/pages/TypesOperationsAgricolesPages';
import { DepenseModifierPage, DepenseNouveauPage, DepensePage, DepensesPage } from '../modules/depenses/pages/DepensesPages';
import { InventaireModifierPage, InventaireNouveauPage, InventairePage, InventairesPage } from '../modules/inventaires/pages/InventairesPages';
import { MaterielModifierPage, MaterielNouveauPage, MaterielPage, MaterielsPage } from '../modules/materiels/pages/MaterielsPages';
import { TypeDepenseModifierPage, TypeDepenseNouveauPage, TypeDepensePage, TypesDepensesPage } from '../modules/types-depenses/pages/TypesDepensesPages';
import { MouvementsStockPage } from '../modules/stock/pages/MouvementsStockPage';
import { MouvementStockPage } from '../modules/stock/pages/MouvementStockPage';
import { StockPage } from '../modules/stock/pages/StockPage';
import { CampagneAgricoleModifierPage } from '../modules/production/campagnes-agricoles/pages/CampagneAgricoleModifierPage';
import { CampagneAgricoleNouveauPage } from '../modules/production/campagnes-agricoles/pages/CampagneAgricoleNouveauPage';
import { CampagneAgricolePage } from '../modules/production/campagnes-agricoles/pages/CampagneAgricolePage';
import { CampagnesAgricolesPage } from '../modules/production/campagnes-agricoles/pages/CampagnesAgricolesPage';
import { ProductionModifierPage } from '../modules/production/productions/pages/ProductionModifierPage';
import { ProductionNouveauPage } from '../modules/production/productions/pages/ProductionNouveauPage';
import { ProductionPage } from '../modules/production/productions/pages/ProductionPage';
import { ProductionsPage } from '../modules/production/productions/pages/ProductionsPage';
import { SiteProductionModifierPage } from '../modules/production/sites-production/pages/SiteProductionModifierPage';
import { SiteProductionNouveauPage } from '../modules/production/sites-production/pages/SiteProductionNouveauPage';
import { SiteProductionPage } from '../modules/production/sites-production/pages/SiteProductionPage';
import { SitesProductionPage } from '../modules/production/sites-production/pages/SitesProductionPage';
import { ProfilModifierPage } from '../modules/profil/pages/ProfilModifierPage';
import { ProfilMotDePassePage } from '../modules/profil/pages/ProfilMotDePassePage';
import { ProfilPage } from '../modules/profil/pages/ProfilPage';
import { AccesRefusePage } from '../pages/systeme/AccesRefusePage';
import { TableauDeBordCommercialisationPage } from '../modules/commercialisation/tableau-de-bord/pages/TableauDeBordCommercialisationPage';
import { TableauDeBordProductionPage } from '../modules/production/tableau-de-bord/pages/TableauDeBordProductionPage';
import { TableauDeBordTransformationPage } from '../modules/transformation/tableau-de-bord/pages/TableauDeBordTransformationPage';
import { ConditionnementNouveauPage, ConditionnementsPage, StockInitialNouveauPage, StocksInitiauxPage } from '../modules/stock/pages/OperationsStockPages';
import { AvoirPage, AvoirsPage } from '../modules/commercialisation/avoirs/pages/AvoirsPages';
import { DevisFichePage, DevisListePage, DevisNouveauPage } from '../modules/commercialisation/devis/pages/DevisPages';
import { MediasSitePage, MessagesSitePage, ProduitSitePage, SiteGestionPage } from '../modules/site-web/pages/SiteGestionPages';
import { RapportsPage } from '../modules/rapports/pages/RapportsPage';
import { RecherchePage } from '../modules/recherche/pages/RecherchePage';
import { NotificationsPage } from '../modules/notifications/pages/NotificationsPage';
import { TableauDeBordPage } from '../modules/accueil/pages/TableauDeBordPage';
import { OperationTransformationPage } from '../modules/transformation/operations-transformation/pages/OperationTransformationPage';
import {
  OperationsTransformationPage,
  OperationTransformationModifierPage,
  OperationTransformationNouveauPage,
} from '../modules/transformation/operations-transformation/pages/OperationsTransformationPages';
import {
  UniteTransformationModifierPage,
  UniteTransformationNouveauPage,
  UniteTransformationPage,
  UnitesTransformationPage,
} from '../modules/transformation/unites-transformation/pages/UnitesTransformationPages';
import { ADRESSES, cheminModule, groupesMenu, menuParametres, toutesLesEntrees, type EntreeMenu } from './menusNavigation';
import { AncienneAdresse, RedirectionGroupe } from './RedirectionsNavigation';
import { RouteAutorisee } from './RouteAutorisee';
import { RouteConnectee } from './RouteConnectee';
import { RoutePublique } from './RoutePublique';
import type { CodeAction } from '../modules/profil/types/profilTypes';

/** Pages livrées d'un module : liste (L), création (N), fiche (D) et modification (M), document 05. */
interface PagesModule {
  liste: ComponentType;
  nouveau?: ComponentType;
  fiche?: ComponentType;
  modifier?: ComponentType;
  /** Modification d'une ressource unique, sans identifiant (B/modifier) : paramètres de l'entreprise. */
  edition?: ComponentType;
  /** Action exigée par la création et la modification : saisie par défaut, administration pour les modules d'accès. */
  actionEcriture?: CodeAction;
}

/** Pages de chaque module, par chemin de module (navigation unique). */
const PAGES_ESPACES: Record<string, PagesModule> = {
  'medias-site': { liste: MediasSitePage },
  utilisateurs: {
    liste: UtilisateursPage,
    nouveau: UtilisateurNouveauPage,
    fiche: UtilisateurPage,
    modifier: UtilisateurModifierPage,
    actionEcriture: 'administration',
  },
  roles: { liste: RolesPage, nouveau: RoleNouveauPage, fiche: RolePage, modifier: RoleModifierPage, actionEcriture: 'administration' },
  'journal-operations': { liste: JournalOperationsPage, fiche: JournalOperationPage },
  avoirs: { liste: AvoirsPage, fiche: AvoirPage },
  devis: { liste: DevisListePage, fiche: DevisFichePage, nouveau: DevisNouveauPage },
  'site-web': { liste: SiteGestionPage },
  'messages-site': { liste: MessagesSitePage },
  'parametres-entreprise': { liste: ParametresEntreprisePage, edition: ParametresEntrepriseModifierPage, actionEcriture: 'administration' },
  'commandes-clients': {
    liste: CommandesClientsPage,
    nouveau: CommandeClientNouveauPage,
    fiche: CommandeClientPage,
    modifier: CommandeClientModifierPage,
  },
  'unites-transformation': {
    liste: UnitesTransformationPage,
    nouveau: UniteTransformationNouveauPage,
    fiche: UniteTransformationPage,
    modifier: UniteTransformationModifierPage,
  },
  'operations-transformation': {
    liste: OperationsTransformationPage,
    nouveau: OperationTransformationNouveauPage,
    fiche: OperationTransformationPage,
    modifier: OperationTransformationModifierPage,
  },
  'sites-production': {
    liste: SitesProductionPage,
    nouveau: SiteProductionNouveauPage,
    fiche: SiteProductionPage,
    modifier: SiteProductionModifierPage,
  },
  'campagnes-agricoles': {
    liste: CampagnesAgricolesPage,
    nouveau: CampagneAgricoleNouveauPage,
    fiche: CampagneAgricolePage,
    modifier: CampagneAgricoleModifierPage,
  },
  'types-operations-agricoles': {
    liste: TypesOperationsAgricolesPage,
    nouveau: TypeOperationAgricoleNouveauPage,
    fiche: TypeOperationAgricolePage,
    modifier: TypeOperationAgricoleModifierPage,
  },
  'equipes-production': {
    liste: EquipesProductionPage,
    nouveau: EquipeProductionNouveauPage,
    fiche: EquipeProductionPage,
    modifier: EquipeProductionModifierPage,
  },
  cultures: { liste: CulturesPage, nouveau: CultureNouveauPage, fiche: CulturePage, modifier: CultureModifierPage },
  'operations-agricoles': {
    liste: OperationsAgricolesPage,
    nouveau: OperationAgricoleNouveauPage,
    fiche: OperationAgricolePage,
    modifier: OperationAgricoleModifierPage,
  },
  productions: {
    liste: ProductionsPage,
    nouveau: ProductionNouveauPage,
    fiche: ProductionPage,
    modifier: ProductionModifierPage,
  },
};

/** Pages partagées (pages/partagees), servies sous /:activite/… dans chaque espace dont le menu les contient. */
const PAGES_PARTAGEES: Record<string, PagesModule> = {
  rapports: { liste: RapportsPage },
  'vue-ventes': { liste: TableauDeBordCommercialisationPage },
  'vue-production': { liste: TableauDeBordProductionPage },
  'vue-transformation': { liste: TableauDeBordTransformationPage },
  produits: { liste: ProduitsPage, nouveau: ProduitNouveauPage, fiche: ProduitPage, modifier: ProduitModifierPage },
  'categories-produits': {
    liste: CategoriesProduitsPage,
    nouveau: CategorieProduitNouveauPage,
    fiche: CategorieProduitPage,
    modifier: CategorieProduitModifierPage,
  },
  fournisseurs: { liste: FournisseursPage, nouveau: FournisseurNouveauPage, fiche: FournisseurPage, modifier: FournisseurModifierPage },
  conditionnements: { liste: ConditionnementsPage, nouveau: ConditionnementNouveauPage },
  'stocks-initiaux': { liste: StocksInitiauxPage, nouveau: StockInitialNouveauPage, actionEcriture: 'validation' },
  achats: { liste: AchatsPage, nouveau: AchatNouveauPage, fiche: AchatPage, modifier: AchatModifierPage },
  'reglements-fournisseurs': {
    liste: ReglementsFournisseursPage,
    nouveau: ReglementFournisseurNouveauPage,
    fiche: ReglementFournisseurPage,
    modifier: ReglementFournisseurModifierPage,
  },
  ventes: { liste: VentesPage, nouveau: VenteNouveauPage, fiche: VentePage, modifier: VenteModifierPage },
  clients: { liste: ClientsPage, nouveau: ClientNouveauPage, fiche: ClientPage, modifier: ClientModifierPage },
  encaissements: { liste: EncaissementsPage, nouveau: EncaissementNouveauPage, fiche: EncaissementPage, modifier: EncaissementModifierPage },
  'retours-clients': { liste: RetoursClientsPage, nouveau: RetourClientNouveauPage, fiche: RetourClientPage, modifier: RetourClientModifierPage },
  inventaires: { liste: InventairesPage, nouveau: InventaireNouveauPage, fiche: InventairePage, modifier: InventaireModifierPage },
  materiels: { liste: MaterielsPage, nouveau: MaterielNouveauPage, fiche: MaterielPage, modifier: MaterielModifierPage },
  'types-depenses': { liste: TypesDepensesPage, nouveau: TypeDepenseNouveauPage, fiche: TypeDepensePage, modifier: TypeDepenseModifierPage },
  depenses: { liste: DepensesPage, nouveau: DepenseNouveauPage, fiche: DepensePage, modifier: DepenseModifierPage },
  stock: { liste: StockPage },
  'mouvements-stock': { liste: MouvementsStockPage, fiche: MouvementStockPage },
};

/**
 * Routes protégées d'une entrée de menu, à son adresse unique : liste, nouveau et modifier (action saisie),
 * fiche. Les droits sont ceux de l'entrée (activité exigée par l'API et consultation du module).
 */
function routesEntree(entree: EntreeMenu): RouteObject[] {
  const chemin = ADRESSES[entree.chemin]!;
  const pages = PAGES_ESPACES[entree.chemin] ?? PAGES_PARTAGEES[entree.chemin];
  const garde = (Page: ComponentType, action?: CodeAction, edition = false) => (
    <RouteAutorisee activite={entree.activite} module={entree.module} action={action}>
      {edition ? <ModaleEdition base={chemin}><Page /></ModaleEdition> : <Page />}
    </RouteAutorisee>
  );
  if (!pages) return [];
  const ecriture = pages.actionEcriture ?? 'saisie';
  const routes: RouteObject[] = [{ path: chemin, element: garde(pages.liste) }];
  if (pages.nouveau) routes.push({ path: `${chemin}/nouveau`, element: garde(pages.nouveau, ecriture, true) });
  if (pages.edition) routes.push({ path: `${chemin}/modifier`, element: garde(pages.edition, ecriture, true) });
  if (pages.fiche) routes.push({ path: `${chemin}/:id`, element: garde(pages.fiche) });
  if (pages.modifier) routes.push({ path: `${chemin}/:id/modifier`, element: garde(pages.modifier, ecriture, true) });
  return routes;
}

const routesModules: RouteObject[] = [
  ...groupesMenu.map((groupe) => ({ path: `/${groupe.code}`, element: <RedirectionGroupe groupe={groupe.code} /> })).filter(
    ({ path }) => !toutesLesEntrees().some((entree) => ADRESSES[entree.chemin] === path),
  ),
  { path: '/parametres', element: <RedirectionGroupe groupe="parametres" /> },
  ...toutesLesEntrees().flatMap((entree) => routesEntree(entree)),
  {
    path: `${cheminModule('produits')}/:id/site`,
    element: (
      <RouteAutorisee module="produits">
        <RouteAutorisee module="site_web"><ProduitSitePage /></RouteAutorisee>
      </RouteAutorisee>
    ),
  },
];
void menuParametres;

/** Racine : la session enveloppe toutes les routes (elle a besoin du routeur pour rediriger). */
function RacineApplication() {
  return (
    <FournisseurSession>
      <Outlet />
    </FournisseurSession>
  );
}

/**
 * Routes de navigation (document 05). Les segments composés utilisent des tirets.
 * Espace public : connexion et réinitialisation. Espace connecté : profil, espaces métier, administration.
 */
const routeur = createBrowserRouter([
  {
    element: <RacineApplication />,
    children: [
      {
        element: <RoutePublique />,
        children: [
          {
            element: <PublicLayout />,
            children: [
              { path: '/connexion', element: <ConnexionPage /> },
              { path: '/mot-de-passe-oublie', element: <MotDePasseOubliePage /> },
            ],
          },
        ],
      },
      // Accessible connecté ou non : le lien reçu par e-mail ouvre toujours ce formulaire.
      { element: <PublicLayout />, children: [{ path: '/reinitialiser-mot-de-passe', element: <ReinitialiserMotDePassePage /> }] },
      {
        element: <RouteConnectee />,
        children: [
          {
            element: <EspaceTravailLayout />,
            children: [
              { path: '/', element: <TableauDeBordPage /> },
              { path: '/403', element: <AccesRefusePage /> },
              { path: '/recherche', element: <RecherchePage /> },
              { path: '/notifications', element: <NotificationsPage /> },
              { path: '/profil', element: <ProfilPage /> },
              { path: '/profil/modifier', element: <ProfilModifierPage /> },
              { path: '/profil/mot-de-passe', element: <ProfilMotDePassePage /> },
              ...routesModules,
              { path: '*', element: <AncienneAdresse /> },
            ],
          },
        ],
      },
    ],
  },
]);

export function AppRoutes() {
  return <RouterProvider router={routeur} />;
}
