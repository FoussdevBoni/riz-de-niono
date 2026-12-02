import { pages } from './donnees.js';
import { Formulaire } from './Formulaire.jsx';

const navigation = ['/', '/a-propos', '/activites', '/produits', '/actualites', '/contact'];
const disponibilites = { disponible: 'Disponible', sur_commande: 'Sur commande', indisponible: 'Indisponible' };
const vide = [];
const prix = (valeur, affichage, devise = 'XOF') => affichage === 'masque' ? '' : valeur
  ? new Intl.NumberFormat('fr-FR', { style: 'currency', currency: devise }).format(Number(valeur))
  : 'Prix sur demande';
function Image({ image }) {
  return image?.url?.startsWith('https://res.cloudinary.com/') ? <img className="image-produit" src={image.url} alt={image.texte ?? ''} loading="lazy" /> : null;
}
function Catalogue({ produits, devise }) {
  return produits.length ? <div className="grille">{produits.map((produit) => <article key={produit.id} className="carte">
    <Image image={produit.images?.[0]} /><h3><a href={'/produits/' + produit.slug}>{produit.nom}</a></h3>
    {produit.resume && <p>{produit.resume}</p>}<p className="disponibilite">{disponibilites[produit.disponibilite]}</p>
    {prix(produit.prix, produit.affichage_prix, devise) && <p>{prix(produit.prix, produit.affichage_prix, devise)}</p>}
  </article>)}</div> : <p>Aucun produit ne correspond à votre recherche.</p>;
}
export function titrePage(page) { return (page.chemin === '/' && page.entreprise?.apparence?.seo_titre) || page.produit?.seo_titre || page.produit?.nom || page.contenu.titre; }
export function descriptionPage(page) { return (page.chemin === '/' && page.entreprise?.apparence?.seo_description) || page.produit?.seo_description || page.produit?.resume || page.contenu.description || ''; }

export function Site({ page, api, erreur }) {
  if (!page) return <main className="largeur sections">{erreur || 'Chargement…'}</main>;
  const { chemin, entreprise, produit, contenu, catalogue, actualites, selection, introuvable } = page;
  const marque = entreprise?.nom || 'Riz de Niono';
  const devise = entreprise?.devise || 'XOF';
  const coordonnees = entreprise?.coordonnees ?? {};
  const whatsapp = String(coordonnees.whatsapp ?? entreprise?.whatsapp ?? '').replace(/\D/g, '');
  const formulaire = ['/devis', '/contact', '/collaboration'].includes(chemin);
  const apparence = entreprise?.apparence ?? {};
  const couleur = /^#[0-9a-f]{6}$/i.test(apparence.couleur_principale) ? apparence.couleur_principale : undefined;
  const reseaux = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn']];
  return <div style={{ '--accent': couleur }}>
    <a className="evitement" href="#contenu">Aller au contenu</a>
    <header className="entete"><div className="largeur barre"><a className="marque" href="/"><Image image={apparence.logo} />{marque}</a>
      <nav aria-label="Navigation principale">{navigation.map((lien) => <a key={lien} href={lien} aria-current={chemin === lien ? 'page' : undefined}>{pages[lien][0]}</a>)}</nav>
      <a className="bouton secondaire" href="/devis">Demander un devis</a></div></header>
    <main id="contenu">
      <div className={'introduction' + (chemin === '/' ? ' accueil' : '')}><div className="largeur">
        <h1>{produit?.nom || contenu.titre}</h1>
        {(produit?.resume || contenu.description) && <p>{produit?.resume || contenu.description}</p>}
        {chemin === '/' && <div className="actions"><a className="bouton" href="/produits">Voir les produits</a><a className="bouton secondaire" href="/devis">Demander un devis</a></div>}
        {chemin === '/' && entreprise?.apparence?.slogan && <p>{entreprise.apparence.slogan}</p>}
        <Image image={contenu.image ?? (chemin === '/' ? entreprise?.apparence?.image_accueil : null)} />
      </div></div>
      {erreur && <p className="largeur message" role="alert">{erreur}</p>}
      {!!contenu.sections?.length && <div className="largeur sections">{contenu.sections.map((section, index) => <section key={index}>
        <h2>{section.titre}</h2><Image image={section.image} /><p className="prose">{section.texte}</p></section>)}</div>}
      {chemin === '/produits' && <div className="largeur sections">
        <form method="get" className="recherche"><label>Rechercher un produit<input name="q" maxLength={100} defaultValue={page.recherche} /></label>
          <label>Catégorie<select name="categorie_id" defaultValue={page.categorie}><option value="">Toutes</option>
            {catalogue?.categories?.map(({ id, nom }) => <option key={id} value={id}>{nom}</option>)}
          </select></label><button className="bouton">Rechercher</button></form>
        <Catalogue produits={catalogue?.items ?? vide} devise={devise} />
      </div>}
      {chemin === '/' && !!catalogue?.items?.length && <section className="largeur sections">
        <h2>Nos produits</h2><Catalogue produits={catalogue.items.slice(0, 3)} devise={devise} />
      </section>}
      {produit && <section className="largeur sections">
        <div className="grille">{produit.images?.map((image) => <Image key={image.url} image={image} />)}</div>
        <p className="disponibilite">{disponibilites[produit.disponibilite]}</p><p className="prose">{produit.description}</p>
        {prix(produit.prix, produit.affichage_prix, devise) && <p>{prix(produit.prix, produit.affichage_prix, devise)}</p>}
        {!!produit.formats?.length && <><h2>Formats</h2><ul>{produit.formats.map((format) => <li key={format.id}>{format.libelle} {prix(format.prix, produit.affichage_prix, devise)}</li>)}</ul></>}
        <a className="bouton" href={'/devis?produit=' + produit.id}>Ajouter à la demande de devis</a>
      </section>}
      {chemin === '/actualites' && <div className="largeur sections">{actualites?.items?.length ? actualites.items.map((article) => <article key={article.slug} className="carte">
        <h2><a href={'/actualites/' + article.slug}>{article.titre}</a></h2><p>{article.description}</p>
      </article>) : <p>Aucune actualité publiée pour le moment.</p>}</div>}
      {formulaire && <section className="largeur sections contact">
        <Formulaire type={chemin.slice(1)} produits={catalogue?.items ?? vide} selection={selection} api={api} />
        {chemin === '/contact' && <div className="coordonnees">
          {coordonnees.adresse && <p>{coordonnees.adresse}</p>}
          {coordonnees.email && <p><a href={'mailto:' + coordonnees.email}>{coordonnees.email}</a></p>}
          {coordonnees.telephone && <p><a href={'tel:' + coordonnees.telephone}>{coordonnees.telephone}</a></p>}
          {whatsapp && <p><a href={'https://wa.me/' + whatsapp}>WhatsApp</a></p>}
        </div>}
      </section>}
      {introuvable && <p className="largeur sections"><a href="/">Retour à l’accueil</a></p>}
    </main>
    <footer><div className="largeur pied"><strong>{marque}</strong><a href="/collaboration">Collaborer avec nous</a><a href="/contact">Nous contacter</a>
      {reseaux.map(([cle, libelle]) => apparence.reseaux?.[cle]?.startsWith('https://')
        ? <a key={cle} href={apparence.reseaux[cle]}>{libelle}</a> : null)}
    </div></footer>
  </div>;
}