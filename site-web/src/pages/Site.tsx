import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Formulaire } from '../components/Formulaire';

import { LayoutSite } from '../layouts/LayoutSite';
import { Image } from '../components/Image';
import { PHOTOS, photoParDefaut } from '../services/contenusParDefaut';
import type { ApiSite, PageSite, Produit } from '../types/site';

const disponibilites = { disponible: 'Disponible', sur_commande: 'Sur commande', indisponible: 'Indisponible' };
const ICONES = ['M12 21V11m0 0c0-4 3-7 7-7 0 4-3 7-7 7Zm0 0C12 7 9 4 5 4c0 4 3 7 7 7Z', 'M3 21V10l5 3V10l5 3V6l8 4v11H3Zm4-4h2m4 0h2', 'M6 8h12l-1 13H7L6 8Zm3 0V6a3 3 0 0 1 6 0v2'];
const vide: Produit[] = [];
const prix = (valeur: string | null | undefined, affichage: string, devise = 'XOF') => affichage === 'masque' ? '' : valeur
  ? new Intl.NumberFormat('fr-FR', { style: 'currency', currency: devise }).format(Number(valeur))
  : 'Prix sur demande';
/** Prix d'appel d'une carte : le format le moins cher, sinon le prix au kilogramme. */
function prixCarte(produit: Produit, devise: string): { montant: string; unite?: string; depuis?: boolean } | null {
  if (produit.affichage_prix === 'masque') return null;
  const formats = (produit.formats ?? []).filter((format) => format.prix).sort((a, b) => Number(a.prix) - Number(b.prix));
  if (formats.length) return { montant: prix(formats[0].prix, produit.affichage_prix, devise), unite: formats[0].libelle.toLowerCase(), depuis: formats.length > 1 };
  if (produit.prix) return { montant: prix(produit.prix, produit.affichage_prix, devise), unite: 'kg' };
  return { montant: 'Prix sur demande' };
}
function Catalogue({ produits, devise }: { produits: Produit[]; devise: string }) {
  return produits.length ? <div className="grille-produits">{produits.map((produit) => {
    const tarif = prixCarte(produit, devise);
    const indisponible = produit.disponibilite === 'indisponible';
    return <article key={produit.id} className={'carte-produit' + (indisponible ? ' carte-produit--epuise' : '')}>
      <a className="carte-produit__visuel" href={'/produits/' + produit.slug} tabIndex={-1} aria-hidden="true">
        <Image image={produit.images?.[0] ?? PHOTOS.sacs} className="carte-produit__image" />
        {produit.disponibilite && <span className={'pastille pastille--' + produit.disponibilite}>{indisponible ? 'Rupture de stock' : disponibilites[produit.disponibilite]}</span>}
      </a>
      <div className="carte-produit__corps">
        <h3><a href={'/produits/' + produit.slug}>{produit.nom}</a></h3>
        {produit.resume && <p className="carte-produit__resume">{produit.resume}</p>}
        {!!produit.formats?.length && <ul className="carte-produit__formats" aria-label="Conditionnements">{produit.formats.map((format) => <li key={format.id}>{format.libelle.replace(/^(Sac|Sachet) de /, '')}</li>)}</ul>}
        <div className="carte-produit__pied">
          {tarif && <p className="carte-produit__prix">{tarif.depuis && <small>À partir de</small>}<strong>{tarif.montant}</strong>{tarif.unite && <small>{' / ' + tarif.unite}</small>}</p>}
          {indisponible
            ? <span className="carte-produit__action carte-produit__action--inactive">Bientôt de retour</span>
            : <a className="carte-produit__action" href={'/devis?produit=' + produit.id}>Ajouter au devis</a>}
        </div>
      </div>
    </article>;
  })}</div> : <p className="vide">Aucun produit ne correspond à votre recherche.</p>;
}
function Icone({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
function Etapes({ texte }: { texte: string }) {
  return <ul className="etapes">{texte.split('\n').filter((ligne) => ligne.trim()).map((ligne, index) => <li key={index}>{ligne}</li>)}</ul>;
}
function EnTete({ surtitre, titre, children }: { surtitre?: string; titre: string; children?: ReactNode }) {
  return <div className="en-tete-section">{surtitre && <p className="surtitre">{surtitre}</p>}<h2>{titre}</h2>{children}</div>;
}
export function titrePage(page: PageSite) { return (page.chemin === '/' && page.entreprise?.apparence?.seo_titre) || page.produit?.seo_titre || page.produit?.nom || page.contenu.seo_titre || page.contenu.titre; }
export function descriptionPage(page: PageSite) { return (page.chemin === '/' && page.entreprise?.apparence?.seo_description) || page.produit?.seo_description || page.produit?.resume || page.contenu.seo_description || page.contenu.description || ''; }

export function Site({ page, api, erreur }: { page: PageSite | null; api?: ApiSite; erreur?: string }) {
  const numeroPage = page?.numeroPage ?? 1;
  function urlCatalogue(numero: number) {
    const recherche = new URLSearchParams();
    if (page?.recherche) recherche.set('q', page.recherche);
    if (page?.categorie) recherche.set('categorie_id', page.categorie);
    if (numero > 1) recherche.set('page', String(numero));
    else recherche.delete('page');
    return '/produits' + (recherche.size ? '?' + recherche : '');
  }
  if (!page) return <main className="largeur sections">{erreur || 'Chargement…'}</main>;
  const { chemin, entreprise, produit, contenu, catalogue, actualites, selection, introuvable } = page;
  const devise = entreprise?.devise || 'XOF';
  const coordonnees = entreprise?.coordonnees ?? {};
  const whatsapp = String(coordonnees.whatsapp ?? entreprise?.whatsapp ?? '').replace(/\D/g, '');
  const formulaire = ['/devis', '/contact', '/collaboration'].includes(chemin);
  const accueil = chemin === '/';
  const imageEntete = contenu.image ?? (accueil ? entreprise?.apparence?.image_accueil : null);
  const photoDefaut = photoParDefaut(chemin);
  const indisponible = page.indisponible ? <p className="message" role="status">Le catalogue et les actualités sont momentanément indisponibles. Réessayez dans quelques instants.</p> : null;
  const sections = contenu.sections ?? [];
  const activites = sections.filter(({ modele }) => modele === 'activite');
  const demarche = sections.find(({ modele }) => modele === 'demarche');
  const standards = sections.filter(({ modele }) => !modele || modele === 'standard');
  const titreActivites = sections.find(({ modele }) => modele === 'titre_activites');
  const titreProduits = sections.find(({ modele }) => modele === 'titre_produits');
  const article = chemin.startsWith('/actualites/');
  const boutonDevis = contenu.appel?.bouton || 'Demander un devis';
  const avecCoordonnees = chemin === '/contact' && Boolean(coordonnees.adresse || coordonnees.email || coordonnees.telephone || whatsapp);
  const resume = produit?.resume || contenu.description;
  return <LayoutSite chemin={chemin} entreprise={entreprise}>
    <main id="contenu">
      {accueil ? <section className="hero hero--image">
        <Image image={imageEntete ?? photoDefaut} className="hero__image" eager />
        <div className="largeur hero__contenu">
          {entreprise?.apparence?.slogan && <p className="surtitre surtitre--clair">{entreprise.apparence.slogan}</p>}
          <h1>{contenu.titre}</h1>
          {resume && <p className="hero__texte">{resume}</p>}
          <div className="actions"><a className="bouton bouton--or" href="/produits">Voir les produits</a><a className="bouton bouton--contour" href="/devis">{boutonDevis}</a></div>
        </div>
      </section> : <section className="introduction">
        <Image image={imageEntete ?? produit?.images?.[0] ?? photoDefaut} className="introduction__photo" eager />
        <div className="largeur introduction__contenu">
          <p className="surtitre surtitre--clair">{produit ? 'Produit' : entreprise?.nom || 'Riz de Niono'}</p>
          <h1>{produit?.nom || contenu.titre}</h1>
          {resume && <p className="introduction__texte">{resume}</p>}
        </div>
      </section>}
      {accueil && activites.length > 0 && <>
        <section className="piliers"><div className="largeur piliers__grille">
          {activites.map((activite, index) => <a key={index} className="pilier" href="/activites">
            <span className="pilier__icone"><Icone d={ICONES[index % ICONES.length]} /></span>
            <span><strong>{activite.titre}</strong><small>{activite.texte}</small></span>
          </a>)}
        </div></section>
        <section className="largeur sections">
          <div className="en-tete-ligne"><EnTete surtitre={titreActivites?.texte} titre={titreActivites?.titre ?? 'Nos activités'} /><a className="lien-fleche" href="/activites">Découvrir nos activités</a></div>
          <div className="grille-activites">{activites.map((activite, index) => <a key={index} className="carte-activite" href="/activites">
            <Image image={activite.image} className="carte-activite__image" />
            <span className="carte-activite__numero">{String(index + 1).padStart(2, '0')}</span>
            <span className="carte-activite__titre">{activite.titre}<span aria-hidden="true">→</span></span>
          </a>)}</div>
        </section>
      </>}
      {erreur && <p className="largeur message" role="alert">{erreur}</p>}
      {standards.length > 0 && <div className="largeur sections">{standards.map((section, index) => <section key={index} className={'bloc' + (section.image?.url ? ' bloc--image' : '') + (index % 2 ? ' bloc--inverse' : '')}>
        <div className="bloc__texte">{!article && <p className="surtitre">{String(index + 1).padStart(2, '0')}</p>}<h2>{section.titre}</h2><p className="prose">{section.texte}</p></div>
        <Image image={section.image} className="bloc__image" /></section>)}</div>}
      {chemin === '/produits' && <div className="largeur sections">
        <form method="get" className="recherche"><label>Rechercher un produit<input name="q" maxLength={100} defaultValue={page.recherche} /></label>
          <label>Catégorie<select name="categorie_id" defaultValue={page.categorie}><option value="">Toutes</option>
            {catalogue?.categories?.map(({ id, nom }) => <option key={id} value={id}>{nom}</option>)}
          </select></label><button className="bouton">Rechercher</button></form>
        {indisponible ?? (catalogue ? <Catalogue produits={catalogue.items} devise={devise} /> : <div className="attente" />)}
        {(numeroPage > 1 || catalogue?.page_suivante) && <nav aria-label="Pages du catalogue" className="actions pagination">
          {numeroPage > 1 && <Link className="bouton bouton--secondaire" to={urlCatalogue(numeroPage - 1)}>Précédente</Link>}
          {catalogue?.page_suivante && <Link className="bouton bouton--secondaire" to={urlCatalogue(numeroPage + 1)}>Suivante</Link>}
        </nav>}
      </div>}
      {accueil && !!catalogue?.items?.length && <section className="largeur sections">
        <div className="en-tete-ligne"><EnTete surtitre={titreProduits?.texte} titre={titreProduits?.titre ?? 'Nos produits'} /><a className="lien-fleche" href="/produits">Tout le catalogue</a></div>
        <Catalogue produits={catalogue.items.slice(0, 4)} devise={devise} />
      </section>}
      {accueil && demarche && <section className="largeur sections"><div className="partage">
        <Image image={demarche.image ?? PHOTOS.battage} className="partage__photo" />
        <div className="partage__texte">
          <p className="surtitre surtitre--clair">Devis en ligne</p>
          <h2>{demarche.titre}</h2>
          <Etapes texte={demarche.texte} />
          <a className="bouton bouton--or" href="/devis">{boutonDevis}</a>
        </div>
      </div></section>}
      {produit && <section className="largeur sections fiche-produit">
        <div className="fiche-produit__galerie">{(produit.images?.length ? produit.images : [PHOTOS.sacs]).map((image) => <Image key={image.url} image={image} className="fiche-produit__image" />)}</div>
        <div className="fiche-produit__details">
          {produit.disponibilite && <span className={'pastille pastille--' + produit.disponibilite}>{disponibilites[produit.disponibilite]}</span>}
          {prix(produit.prix, produit.affichage_prix, devise) && <p className="fiche-produit__prix">{prix(produit.prix, produit.affichage_prix, devise)}{produit.prix && <small> / kg</small>}</p>}
          {produit.description && <p className="prose">{produit.description}</p>}
          {!!produit.formats?.length && <><h2>Formats</h2><ul className="formats">{produit.formats.map((format) => <li key={format.id}><span>{format.libelle}</span><span>{prix(format.prix, produit.affichage_prix, devise)}</span></li>)}</ul></>}
          <a className="bouton bouton--large" href={'/devis?produit=' + produit.id}>Ajouter à la demande de devis</a>
        </div>
      </section>}
      {chemin === '/actualites' && <div className="largeur sections">{indisponible ?? (!actualites ? <div className="attente" /> : actualites.items.length ? <div className="grille-actualites">{actualites.items.map((article) => <article key={article.slug} className="carte-actualite">
        <Image image={article.image} className="carte-actualite__image" />
        <div><h2><a href={'/actualites/' + article.slug}>{article.titre}</a></h2>{article.description && <p>{article.description}</p>}</div>
      </article>)}</div> : <p className="vide">Aucune actualité publiée pour le moment.</p>)}</div>}
      {formulaire && <section className={'largeur sections contact' + (demarche || avecCoordonnees ? '' : ' contact--seul')}>
        <div className="panneau-formulaire"><Formulaire type={chemin.slice(1)} produits={catalogue?.items ?? vide} selection={selection} api={api} /></div>
        {(demarche || avecCoordonnees) && <aside className="contact__complement">
          {demarche && <div className="coordonnees">
            <Image image={demarche.image} className="coordonnees__photo" />
            <h2>{demarche.titre}</h2>
            <Etapes texte={demarche.texte} />
          </div>}
          {avecCoordonnees && <div className="coordonnees">
          <h2>Nos coordonnées</h2>
          {coordonnees.adresse && <p><span>Adresse</span>{coordonnees.adresse}</p>}
          {coordonnees.email && <p><span>E-mail</span><a href={'mailto:' + coordonnees.email}>{coordonnees.email}</a></p>}
          {coordonnees.telephone && <p><span>Téléphone</span><a href={'tel:' + coordonnees.telephone}>{coordonnees.telephone}</a></p>}
          {whatsapp && <a className="bouton bouton--or" href={'https://wa.me/' + whatsapp}>Écrire sur WhatsApp</a>}
          </div>}
        </aside>}
      </section>}
      {!formulaire && !introuvable && <section className="appel"><Image image={contenu.appel?.image ?? PHOTOS.riziere} className="appel__photo" /><div className="largeur appel__contenu">
        <h2>{contenu.appel?.titre || 'Demander un devis'}</h2>{contenu.appel?.texte && <p>{contenu.appel.texte}</p>}
        <div className="actions"><a className="bouton bouton--or" href="/devis">{boutonDevis}</a><a className="bouton bouton--contour" href="/contact">Nous contacter</a></div>
      </div></section>}
      {introuvable && <p className="largeur sections"><a className="bouton" href="/">Retour à l’accueil</a></p>}
    </main>
  </LayoutSite>;
}
