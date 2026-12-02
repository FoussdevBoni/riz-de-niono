import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { pages } from '../services/donnees';
import type { Entreprise } from '../types/site';
import { Image } from '../components/Image';

const navigation = ['/', '/a-propos', '/activites', '/produits', '/actualites', '/contact'];

export function LayoutSite({ chemin, entreprise, children }: { chemin: string; entreprise: Entreprise | null; children: ReactNode }) {
  const marque = entreprise?.nom || 'Riz de Niono';
  const apparence = entreprise?.apparence ?? {};
  const couleur = /^#[0-9a-f]{6}$/i.test(apparence.couleur_principale ?? '') ? apparence.couleur_principale : undefined;
  const reseaux = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn']] as const;
  return <div style={{ '--accent': couleur } as CSSProperties}>
    <a className="evitement focus-visible:outline-2" href="#contenu">Aller au contenu</a>
    <header className="entete"><div className="largeur barre"><Link className="marque" to="/"><Image image={apparence.logo} />{marque}</Link>
      <nav aria-label="Navigation principale">{navigation.map((lien) => <Link key={lien} to={lien} aria-current={chemin === lien ? 'page' : undefined}>{pages[lien][0]}</Link>)}</nav>
      <Link className="bouton secondaire" to="/devis">Demander un devis</Link></div></header>
    {children}
    <footer><div className="largeur pied"><strong>{marque}</strong><a href="/collaboration">Collaborer avec nous</a><a href="/contact">Nous contacter</a>
      {reseaux.map(([cle, libelle]) => apparence.reseaux?.[cle]?.startsWith('https://')
        ? <a key={cle} href={apparence.reseaux[cle]}>{libelle}</a> : null)}
    </div></footer>
  </div>;
}