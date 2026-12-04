import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { pages } from '../services/donnees';
import type { Entreprise } from '../types/site';
import { Image } from '../components/Image';
import { LOGO_PAR_DEFAUT, NOM_PAR_DEFAUT } from '../services/contenusParDefaut';

const navigation = ['/', '/a-propos', '/activites', '/produits', '/actualites', '/contact'];
/** Photographies d'illustration par défaut (Wikimedia Commons, licences CC BY et CC BY-SA) : attribution obligatoire. */
const credits = [
  ['Rizière de l’Office du Niger, région de Ségou', 'Fred van der Kraaij (ASC Leiden)', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:ASC_Leiden_-_F._van_der_Kraaij_Collection_-_27_-_034_-_Une_rizi%C3%A8re_de_l%27Office_du_Niger_(une_agence_gouvernementale_d%27irrigation_%C3%A0_grande_%C3%A9chelle)_-_R%C3%A9gion_de_S%C3%A9gou,_Mali,_1984.tif'],
  ['Rizière, Office du Niger', 'Fred van der Kraaij (ASC Leiden)', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:ASC_Leiden_-_F._van_der_Kraaij_Collection_-_27_-_033_-_Un_groupe_de_personnes_en_tenue_occidentale_et_indig%C3%A8ne_inspectant_une_rizi%C3%A8re._Office_de_Niger_-_R%C3%A9gion_de_S%C3%A9gou,_Mali,_1984.tif'],
  ['Battage du riz', 'Doaa Adel', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Rice_Harvest.jpg'],
  ['Récolte du riz', 'Yousef Naser Mohamed Mohamed', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Rice_harvesting_1.jpg'],
  ['Travail en rizière', 'Yousef Naser Mohamed Mohamed', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Rice_harvesting_2.jpg'],
  ['Étal de riz', 'QueenCityCebu', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Toledo_Market_Traditional_Rice_Stall.jpg'],
  ['Battage au village', 'Friday musa', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Rice_threshing_at_Dan_Daura_village,_Kaduna_State_01.jpg'],
  ['Riz blanc', 'VinhNguyen.1257', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Uncooked_ST25_rice_on_bamboo_surface.jpg'],
  ['Riz long grain', 'Sum overseas', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Plain_white_rice-min-min.jpg'],
  ['Riz étuvé au séchage', 'Oklo2020', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Parboiled_rice_drying.jpg'],
  ['Riz paddy', 'Ramesh bethi', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Rice_5.jpg'],
  ['Brisures de riz', 'BHARATHESHA ALASANDEMAJALU', 'CC BY 3.0', 'https://commons.wikimedia.org/wiki/File:Broken_Rice_.jpg'],
  ['Son de riz', 'Palagiri', 'CC BY-SA 3.0', 'https://commons.wikimedia.org/wiki/File:Rice_bran.jpg'],
  ['Riz complet', 'Billjones94', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Brown_rice_(whole_grain_rice)_photographed_in_West_Bengal,_India.jpg'],
  ['Farine de riz', 'Thamizhpparithi Maari', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Rice_flour.jpg'],
  ['Épis de riz', 'Photobyamin', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:A_healthy_rice_grain.jpg'],
  ['Transformation du riz', 'Chukwukajustice', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Rice_processing_in_South_East_Nigeria21.jpg'],
  ['Mise en sacs', 'Chukwukajustice', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Rice_processing_in_South_East_Nigeria25.jpg'],
] as const;
const reseaux = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn']] as const;

export function LayoutSite({ chemin, entreprise, children }: { chemin: string; entreprise: Entreprise | null; children: ReactNode }) {
  const marque = entreprise?.nom || NOM_PAR_DEFAUT;
  const apparence = entreprise?.apparence ?? {};
  const coordonnees = entreprise?.coordonnees ?? {};
  const couleur = /^#[0-9a-f]{6}$/i.test(apparence.couleur_principale ?? '') ? apparence.couleur_principale : undefined;
  const liens = navigation.map((lien) => <Link key={lien} to={lien} aria-current={chemin === lien ? 'page' : undefined}>{pages[lien][0]}</Link>);
  const logo = <Link className="marque" to="/" aria-label={marque + ' — accueil'}><Image image={{ ...(apparence.logo ?? LOGO_PAR_DEFAUT), texte: marque }} className="marque__logo" eager /></Link>;
  return <div className="site" style={{ '--accent': couleur } as CSSProperties}>
    <a className="evitement" href="#contenu">Aller au contenu</a>
    <header className="entete">
      <div className="largeur barre">
        {logo}
        <nav className="navigation" aria-label="Navigation principale">{liens}</nav>
        <div className="entete__actions">
          <Link className="bouton bouton--petit" to="/devis">Demander un devis</Link>
          <details className="menu-mobile">
            <summary aria-label="Ouvrir le menu"><span className="menu-mobile__icone" aria-hidden="true" /></summary>
            <nav className="menu-mobile__panneau" aria-label="Navigation mobile" onClick={(evenement) => { (evenement.currentTarget.parentElement as HTMLDetailsElement).open = false; }}>
              {liens}
              <Link className="bouton" to="/devis">Demander un devis</Link>
            </nav>
          </details>
        </div>
      </div>
    </header>
    {children}
    <footer className="pied">
      <div className="largeur pied__grille">
        <div className="pied__marque">
          {logo}
          {apparence.slogan && <p>{apparence.slogan}</p>}
        </div>
        <nav className="pied__colonne" aria-label="Plan du site">
          <h2>Navigation</h2>
          {navigation.map((lien) => <Link key={lien} to={lien}>{pages[lien][0]}</Link>)}
        </nav>
        <div className="pied__colonne">
          <h2>Travailler avec nous</h2>
          <Link to="/devis">Demander un devis</Link>
          <Link to="/collaboration">Collaborer avec nous</Link>
          <Link to="/contact">Nous contacter</Link>
        </div>
        {(coordonnees.adresse || coordonnees.email || coordonnees.telephone || reseaux.some(([cle]) => apparence.reseaux?.[cle]?.startsWith('https://'))) && <address className="pied__colonne">
          <h2>Contact</h2>
          {coordonnees.adresse && <span>{coordonnees.adresse}</span>}
          {coordonnees.telephone && <a href={'tel:' + coordonnees.telephone}>{coordonnees.telephone}</a>}
          {coordonnees.email && <a href={'mailto:' + coordonnees.email}>{coordonnees.email}</a>}
          {reseaux.map(([cle, libelle]) => apparence.reseaux?.[cle]?.startsWith('https://') ? <a key={cle} href={apparence.reseaux[cle]}>{libelle}</a> : null)}
        </address>}
      </div>
      <div className="pied__bas"><div className="largeur">
        © {new Date().getFullYear()} {marque}
        <details className="pied__credits"><summary>Crédits photographiques (illustrations)</summary>
          <ul>{credits.map(([titre, auteur, licence, lien]) => <li key={lien}><a href={lien} rel="noopener">{titre}</a> — {auteur}, {licence}</li>)}</ul>
        </details>
      </div></div>
    </footer>
  </div>;
}
