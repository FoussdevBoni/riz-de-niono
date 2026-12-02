import { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  BarChart3,
  Bell,
  Boxes,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Contact,
  Ellipsis,
  Factory,
  FileText,
  Globe,
  History,
  House,
  Image,
  LayoutDashboard,
  ListChecks,
  ListTree,
  LogOut,
  Mail,
  MapPin,
  Package,
  PackageOpen,
  PackagePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBasket,
  ShoppingCart,
  Sprout,
  Tags,
  Ticket,
  Tractor,
  Truck,
  Undo2,
  UserRound,
  Users,
  Wallet,
  Wheat,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';

import { Alerte } from '../components/Alerte';
import { useLibellesColonnes } from '../hooks/useLibellesColonnes';
import { useSession } from '../modules/authentification/hooks/useSession';
import { useNotificationsNonLues } from '../modules/notifications/hooks/useNotificationsNonLues';
import { actionsRapides } from '../navigation/actionsRapides';
import { ADRESSES, filtrerSections, groupesAutorises, localiser, menuParametres, toutesLesEntrees, type EntreeMenu, type SectionMenu } from '../navigation/menusNavigation';
import { confirmationEdition, consommerRetour, originesEdition, retourEdition } from '../utils/retourEdition';

const ICONES: Record<string, LucideIcon> = {
  achats: ShoppingBasket,
  avoirs: Ticket,
  'campagnes-agricoles': CalendarDays,
  'categories-produits': Tags,
  clients: Contact,
  'commandes-clients': ClipboardList,
  conditionnements: PackagePlus,
  cultures: Sprout,
  depenses: Receipt,
  devis: FileText,
  encaissements: Wallet,
  'equipes-production': Users,
  fournisseurs: Truck,
  inventaires: ListChecks,
  'journal-operations': History,
  materiels: Wrench,
  'medias-site': Image,
  'messages-site': Mail,
  'mouvements-stock': ArrowLeftRight,
  'operations-agricoles': Tractor,
  'operations-transformation': Factory,
  'parametres-entreprise': Settings,
  productions: Wheat,
  produits: Boxes,
  rapports: BarChart3,
  'reglements-fournisseurs': Banknote,
  'retours-clients': Undo2,
  roles: ShieldCheck,
  'site-web': Globe,
  'sites-production': MapPin,
  stock: Package,
  'stocks-initiaux': PackageOpen,
  'types-depenses': ListTree,
  'types-operations-agricoles': ListTree,
  'unites-transformation': Factory,
  utilisateurs: UserRound,
  ventes: ShoppingCart,
};

/** Adresses préfixes d'autres adresses (/ventes, /achats…) : actives seulement sur leur liste et leurs fiches. */
const ADRESSES_PREFIXES = new Set(
  Object.values(ADRESSES).filter((adresse) => Object.values(ADRESSES).some((autre) => autre !== adresse && autre.startsWith(`${adresse}/`))),
);

function initiales(nom: string | undefined): string {
  return (nom ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((mot) => mot[0]?.toUpperCase())
    .join('');
}

function LienNavigation({ entree }: { entree: EntreeMenu }) {
  const Icone = ICONES[entree.chemin] ?? LayoutDashboard;
  const adresse = ADRESSES[entree.chemin]!;
  const { pathname } = useLocation();
  // /ventes reste actif sur /ventes/123 mais pas sur /ventes/devis.
  const autreEntree = ADRESSES_PREFIXES.has(adresse)
    && toutesLesEntrees().some((autre) => autre !== entree && ADRESSES[autre.chemin]!.startsWith(`${adresse}/`) && pathname.startsWith(ADRESSES[autre.chemin]!));
  return (
    <NavLink className={({ isActive }) => `menu__lien${isActive && !autreEntree ? ' active' : ''}`} title={entree.libelle} to={adresse} end={false}>
      <Icone aria-hidden="true" size={18} strokeWidth={1.9} />
      <span>{entree.libelle}</span>
    </NavLink>
  );
}

function SectionNavigation({ section }: { section: SectionMenu }) {
  return (
    <div className="navigation-section">
      <p className="navigation-section__titre">{section.titre}</p>
      {section.entrees.map((entree) => <LienNavigation key={entree.chemin} entree={entree} />)}
    </div>
  );
}

export function EspaceTravailLayout() {
  const { profil, deconnecter } = useSession();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const contenu = useRef<HTMLElement>(null);
  const panneau = useRef<HTMLDialogElement>(null);
  const panneauAjout = useRef<HTMLDialogElement>(null);
  const compte = useRef<HTMLDetailsElement>(null);
  const titrePlus = useId();
  const titreAjout = useId();
  const [compact, definirCompact] = useState(() => {
    try {
      return localStorage.getItem('riz-sidebar-compact') === 'true';
    } catch {
      return false;
    }
  });
  const [plus, setPlus] = useState(false);
  useLibellesColonnes(contenu);
  const nonLues = useNotificationsNonLues(Boolean(profil), pathname);
  const libelleNotifications = nonLues ? `Notifications (${nonLues} non lue${nonLues > 1 ? 's' : ''})` : 'Notifications';

  const groupes = groupesAutorises(profil);
  const parametres = filtrerSections(profil, [menuParametres]);
  const actions = actionsRapides(profil);
  const { groupe: groupeCourant, entree: entreeCourante } = localiser(pathname);
  const dansParametres = pathname.startsWith('/parametres') || pathname.startsWith('/profil');
  const libelleZone = groupeCourant?.libelle ?? (dansParametres ? 'Paramètres' : 'Accueil');
  const lienVentes = filtrerSections(profil, groupes.find((g) => g.code === 'ventes')?.sections ?? [])[0]?.entrees[0];
  const lienStock = filtrerSections(profil, groupes.find((g) => g.code === 'stock')?.sections ?? [])[0]?.entrees[0];

  useEffect(() => {
    const retour = retourEdition;
    if (retour && retour.url === pathname + search) {
      const zone = contenu.current;
      const restaurer = () => zone?.scrollTo(0, retour.position);
      restaurer();
      const observateur = new ResizeObserver(restaurer);
      if (zone?.firstElementChild) observateur.observe(zone.firstElementChild);
      const delai = window.setTimeout(() => {
        observateur.disconnect();
        consommerRetour();
      }, 2500);
      return () => {
        observateur.disconnect();
        window.clearTimeout(delai);
      };
    }
    contenu.current?.scrollTo(0, 0);
    panneau.current?.close();
    panneauAjout.current?.close();
    setPlus(false);
  }, [pathname]);

  useEffect(() => {
    const ordinateur = window.matchMedia('(min-width: 861px)');
    function fermerSurOrdinateur() {
      if (ordinateur.matches) {
        panneau.current?.close();
        panneauAjout.current?.close();
      }
    }
    ordinateur.addEventListener('change', fermerSurOrdinateur);
    return () => ordinateur.removeEventListener('change', fermerSurOrdinateur);
  }, []);

  useEffect(() => {
    function fermerCompte(evenement: MouseEvent) {
      if (compte.current?.open && !compte.current.contains(evenement.target as Node)) compte.current.open = false;
    }
    document.addEventListener('click', fermerCompte);
    return () => document.removeEventListener('click', fermerCompte);
  }, []);

  async function seDeconnecter() {
    await deconnecter();
    navigate('/connexion', { replace: true });
  }

  function basculerMenu() {
    try {
      localStorage.setItem('riz-sidebar-compact', String(!compact));
    } catch {
      // Préférence non conservée si le stockage est indisponible.
    }
    definirCompact(!compact);
  }

  // Navigation principale validée : un lien par module ; les rubriques secondaires sont dans le module (onglets).
  const navigation = (
    <>
      {groupes.map((groupe) => {
        const premiere = groupe.sections[0]!.entrees[0]!;
        const Icone = ICONES[premiere.chemin] ?? LayoutDashboard;
        return (
          <NavLink
            key={groupe.code}
            className={() => `menu__lien${groupeCourant?.code === groupe.code ? ' active' : ''}`}
            title={groupe.libelle}
            to={ADRESSES[premiere.chemin]!}
          >
            <Icone aria-hidden="true" size={18} strokeWidth={1.9} />
            <span>{groupe.libelle}</span>
          </NavLink>
        );
      })}
    </>
  );
  const barreOnglets = useRef<HTMLElement>(null);
  useEffect(() => {
    // Pastille glissante sous l'onglet actif, onglet actif ramené dans la zone visible, fondus de bord.
    const barre = barreOnglets.current;
    if (!barre) return;
    const actif = barre.querySelector<HTMLElement>('.onglets-module__lien.active');
    const placer = () => {
      if (actif) {
        barre.style.setProperty('--indicateur-x', `${actif.offsetLeft}px`);
        barre.style.setProperty('--indicateur-largeur', `${actif.offsetWidth}px`);
      }
      barre.dataset.debut = barre.scrollLeft <= 1 ? 'oui' : 'non';
      barre.dataset.fin = barre.scrollLeft + barre.clientWidth >= barre.scrollWidth - 1 ? 'oui' : 'non';
    };
    if (actif) {
      const gauche = actif.offsetLeft - 24;
      const droite = actif.offsetLeft + actif.offsetWidth + 24 - barre.clientWidth;
      if (barre.scrollLeft > gauche) barre.scrollLeft = gauche;
      else if (barre.scrollLeft < droite) barre.scrollLeft = droite;
    }
    placer();
    const image = requestAnimationFrame(() => { barre.dataset.pret = ''; });
    const observateur = new ResizeObserver(placer);
    observateur.observe(barre);
    barre.addEventListener('scroll', placer, { passive: true });
    return () => {
      cancelAnimationFrame(image);
      observateur.disconnect();
      barre.removeEventListener('scroll', placer);
    };
  }, [pathname]);
  const ongletsModule = groupes.find((g) => g.code === groupeCourant?.code)?.sections.flatMap((section) => section.entrees) ?? [];

  const marque = (
    <Link to="/" className="marque-travail">
      <span className="marque-travail__symbole" aria-hidden="true">
        <Wheat size={20} strokeWidth={2.2} />
      </span>
      <span className="marque-travail__texte">
        <strong>Riz de Niono</strong>
        <small>Gestion de la filière riz</small>
      </span>
    </Link>
  );

  const menuCompte = (
    <details ref={compte} key={pathname} className="barre__compte">
      <summary aria-label="Options du compte">
        <span className="avatar" aria-hidden="true">{initiales(profil?.nom)}</span>
        <span className="barre__compte-identite">
          <strong>{profil?.nom}</strong>
          <small>{profil?.role?.nom ?? 'Compte'}</small>
        </span>
        <ChevronDown className="compte-chevron" size={15} aria-hidden="true" />
      </summary>
      <nav className="barre__options" aria-label="Options du compte">
        <div className="barre__options-entete">
          <strong>{profil?.nom}</strong>
          <small>{profil?.email}</small>
        </div>
        <Link to="/notifications" className="menu__lien"><Bell size={17} aria-hidden="true" /> {libelleNotifications}</Link>
        <Link to="/profil" className="menu__lien"><UserRound size={17} aria-hidden="true" /> Mon profil</Link>
        {parametres.length > 0 && (
          <Link to="/parametres" className="menu__lien"><Settings size={17} aria-hidden="true" /> Paramètres</Link>
        )}
        <button type="button" className="menu__lien" onClick={seDeconnecter}><LogOut size={17} aria-hidden="true" /> Se déconnecter</button>
      </nav>
    </details>
  );

  const listeActions = (
    <nav className="panneau-plus__liens" aria-label="Actions rapides">
      <div className="navigation-section">
        {actions.map((action) => (
          <Link key={action.lien} to={action.lien} className="menu__lien">
            <Plus size={18} aria-hidden="true" />
            <span>{action.libelle}</span>
          </Link>
        ))}
        {actions.length === 0 && <p className="navigation-section__titre">Aucune saisie autorisée.</p>}
      </div>
    </nav>
  );

  return (
    <div
      className={`espace espace-travail${compact ? ' espace-travail--compact' : ''}`}
      onClickCapture={(event) => {
        const lien = (event.target as HTMLElement).closest('a');
        if (!lien) return;
        const cible = new URL(lien.href);
        if (/\/(nouveau|modifier)$/.test(cible.pathname)) {
          originesEdition.set(cible.pathname, { url: pathname + search, position: contenu.current?.scrollTop ?? 0 });
        }
      }}
    >
      <a href="#contenu" className="lien-evitement">Aller au contenu</a>

      <aside className="navigation-laterale">
        <div className="navigation-laterale__entete">
          {marque}
          <button
            type="button"
            className="navigation-laterale__basculer bouton-icone"
            title={compact ? 'Déployer le menu' : 'Réduire le menu'}
            aria-label={compact ? 'Déployer le menu' : 'Réduire le menu'}
            aria-expanded={!compact}
            onClick={basculerMenu}
          >
            {compact ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
          </button>
        </div>

        <nav className="navigation-laterale__liens" aria-label="Navigation principale">
          <NavLink className="menu__lien" to="/" end title="Accueil">
            <LayoutDashboard aria-hidden="true" size={18} /><span>Accueil</span>
          </NavLink>
          {navigation}
        </nav>
        {parametres.length > 0 && (
          <div className="navigation-laterale__pied">
            <NavLink to="/parametres" className={() => `menu__lien${dansParametres ? ' active' : ''}`} title="Paramètres">
              <Settings size={18} aria-hidden="true" />
              <span>Paramètres</span>
            </NavLink>
          </div>
        )}
      </aside>

      <header className="entete-travail">
        <div className="entete-travail__marque">{marque}</div>
        <nav className="fil-ariane" aria-label="Fil d’Ariane">
          <span>{libelleZone}</span>
          {entreeCourante && entreeCourante.libelle !== libelleZone && (
            <>
              <ChevronRight size={14} aria-hidden="true" />
              <Link
                to={ADRESSES[entreeCourante.chemin]!}
                title={entreeCourante.libelle}
                aria-current={pathname === ADRESSES[entreeCourante.chemin] ? 'page' : undefined}
              >
                {entreeCourante.libelle}
              </Link>
            </>
          )}
        </nav>
        {actions.length > 0 && (
          <button type="button" className="bouton-icone" title="Ajouter" aria-label="Ajouter" aria-haspopup="dialog" onClick={() => panneauAjout.current?.showModal()}>
            <Plus size={19} aria-hidden="true" />
          </button>
        )}
        <Link className="bouton-icone" to="/recherche" title="Rechercher" aria-label="Rechercher"><Search size={19} aria-hidden="true" /></Link>
        <Link className="bouton-icone bouton-icone--compteur" to="/notifications" title={libelleNotifications} aria-label={libelleNotifications}>
          <Bell size={19} aria-hidden="true" />
          {nonLues > 0 && <span className="compteur-notifications" aria-hidden="true">{nonLues > 99 ? '99+' : nonLues}</span>}
        </Link>
        {menuCompte}
      </header>

      <main id="contenu" ref={contenu} className="contenu contenu-travail" tabIndex={-1}>
        {ongletsModule.length > 1 && (
          <div className="contenu-travail__onglets">
            <nav ref={barreOnglets} className="onglets-module" aria-label={`Rubriques : ${groupeCourant!.libelle}`}>
              <span className="onglets-module__indicateur" aria-hidden="true" />
              {ongletsModule.map((entree) => (
                <Link
                  key={entree.chemin}
                  to={ADRESSES[entree.chemin]!}
                  className={`onglets-module__lien${entree === entreeCourante ? ' active' : ''}`}
                  aria-current={entree === entreeCourante ? 'page' : undefined}
                >
                  {entree.libelle}
                </Link>
              ))}
            </nav>
          </div>
        )}
        <div key={pathname} className="contenu-travail__page">
          {confirmationEdition?.origine === pathname + search && (
            <Alerte ton="succes">
              {confirmationEdition.message}
              {confirmationEdition.fiche && <Link to={confirmationEdition.fiche}> Voir la fiche</Link>}
            </Alerte>
          )}
          <Outlet />
        </div>
      </main>

      <nav className="navigation-mobile" aria-label="Navigation sur téléphone">
        <NavLink className="menu__lien" to="/" end aria-label="Accueil">
          <House aria-hidden="true" size={18} /><span>Accueil</span>
        </NavLink>
        {lienVentes && (
          <NavLink className="menu__lien" to={ADRESSES[lienVentes.chemin]!} aria-label="Ventes">
            <ShoppingCart aria-hidden="true" size={18} /><span>Ventes</span>
          </NavLink>
        )}
        {actions.length > 0 && (
          <button type="button" aria-haspopup="dialog" onClick={() => panneauAjout.current?.showModal()}>
            <Plus size={22} aria-hidden="true" />
            <span>Ajouter</span>
          </button>
        )}
        {lienStock && (
          <NavLink className="menu__lien" to={ADRESSES[lienStock.chemin]!} aria-label="Stock">
            <Package aria-hidden="true" size={18} /><span>Stock</span>
          </NavLink>
        )}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={plus}
          onClick={() => {
            panneau.current?.showModal();
            setPlus(true);
          }}
        >
          <Ellipsis size={22} aria-hidden="true" />
          <span>Plus</span>
        </button>
      </nav>

      <dialog ref={panneau} className="panneau-plus" aria-labelledby={titrePlus} onClose={() => setPlus(false)}>
        <div className="panneau-plus__entete">
          <h2 id={titrePlus}>Menu</h2>
          <button type="button" aria-label="Fermer" className="bouton-icone" onClick={() => panneau.current?.close()}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <nav className="panneau-plus__liens" aria-label="Toutes les rubriques">
          <NavLink className="menu__lien" to="/" end><LayoutDashboard aria-hidden="true" size={18} /><span>Accueil</span></NavLink>
          {navigation}
          {parametres.map((section) => <SectionNavigation key={section.titre} section={section} />)}
        </nav>
      </dialog>

      <dialog ref={panneauAjout} className="panneau-plus" aria-labelledby={titreAjout}>
        <div className="panneau-plus__entete">
          <h2 id={titreAjout}>Ajouter</h2>
          <button type="button" aria-label="Fermer" className="bouton-icone" onClick={() => panneauAjout.current?.close()}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {listeActions}
      </dialog>
    </div>
  );
}
