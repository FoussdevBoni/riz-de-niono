import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';

import { clientHttp } from '../../api/clientHttp';
import { Alerte } from '../../components/Alerte';
import { BlocRequete } from '../../components/BlocRequete';
import { ChampFormulaire } from '../../components/ChampFormulaire';
import { ChampSelection } from '../../components/ChampSelection';
import { EnTetePage } from '../../components/EnTetePage';
import { useRequete } from '../../hooks/useRequete';
import { useSession } from '../../modules/authentification/hooks/useSession';
import { possedePermission } from '../../modules/authentification/utils/permissions';
import { messageErreur } from '../../utils/erreurs';
import { formaterDate } from '../../utils/formatage';

interface Contenu {
  titre: string;
  description?: string;
  sections: { titre: string; texte: string }[];
}
interface Editorial {
  slug: string;
  revision: number;
  publie: Contenu | null;
  brouillon: Contenu;
  historique?: { revision: number; date: string; contenu: Contenu }[];
}
interface MessageSite {
  _id: string;
  reference: string;
  type: 'contact' | 'collaboration';
  nom: string;
  email?: string;
  telephone?: string;
  sujet: string;
  texte: string;
  statut: 'nouveau' | 'traite';
  created_at: string;
}

const pages = [
  { slug: 'accueil', titre: 'Accueil' },
  { slug: 'a-propos', titre: 'À propos' },
  { slug: 'activites', titre: 'Nos activités' },
  { slug: 'contact', titre: 'Contact' },
];

function route(type: string, slug?: string) {
  return `/site-gestion/${type}${slug ? '/' + encodeURIComponent(slug) : ''}`;
}

export function SiteGestionPage() {
  const { profil } = useSession();
  const peutSaisir = possedePermission(profil, 'site_web', 'saisie');
  const [type, setType] = useState<'pages' | 'actualites'>('pages');
  const [slug, setSlug] = useState('accueil');
  const [nouveau, setNouveau] = useState('');
  const requete = useRequete((signal) => clientHttp.get<{ items: Editorial[] }>(route(type), undefined, signal), [type]);
  const liste = requete.donnees?.items ?? [];
  const document = liste.find((element) => element.slug === slug);
  const titre = type === 'pages' ? pages.find((page) => page.slug === slug)?.titre ?? '' : '';
  return (
    <section>
      <EnTetePage titre="Site web" actions={<Link className="bouton bouton--secondaire" to="/administration/site-web/medias">Médiathèque</Link>} />
      <div className="formulaire__actions">
        <button type="button" className={type === 'pages' ? 'bouton' : 'bouton bouton--secondaire'} onClick={() => { setType('pages'); setSlug('accueil'); }}>Pages</button>
        <button type="button" className={type === 'actualites' ? 'bouton' : 'bouton bouton--secondaire'} onClick={() => { setType('actualites'); setSlug(''); }}>Actualités</button>
      </div>
      <BlocRequete {...requete} libelleChargement="Chargement des contenus…">
        {() => (
          <>
            <ChampSelection libelle={type === 'pages' ? 'Page' : 'Actualité'} value={slug} onChange={(event) => setSlug(event.target.value)}
              options={(type === 'pages' ? pages : liste.map((element) => ({ slug: element.slug, titre: element.brouillon.titre })))
                .map((element) => ({ valeur: element.slug, libelle: element.titre }))}
            />
            {type === 'actualites' && peutSaisir && (
              <form className="formulaire__actions" onSubmit={(event) => {
                event.preventDefault();
                setSlug(nouveau.trim());
                setNouveau('');
              }}>
                <ChampFormulaire libelle="Adresse de la nouvelle actualité" value={nouveau}
                  onChange={(event) => setNouveau(event.target.value)} required pattern="[a-z0-9]+(-[a-z0-9]+)*" />
                <button className="bouton bouton--secondaire" type="submit">Nouvelle actualité</button>
              </form>
            )}
            {slug && <Editeur key={`${type}/${slug}`} type={type} slug={slug} titre={titre} document={document} rafraichir={requete.recharger} />}
          </>
        )}
      </BlocRequete>
    </section>
  );
}

function Editeur({ type, slug, titre, document, rafraichir }: {
  type: string; slug: string; titre: string; document?: Editorial; rafraichir: () => void;
}) {
  const { profil } = useSession();
  const peutSaisir = possedePermission(profil, 'site_web', 'saisie');
  const peutPublier = possedePermission(profil, 'site_web', 'validation');
  const [revision, setRevision] = useState(document?.revision ?? 0);
  const [contenu, setContenu] = useState<Contenu>(document?.brouillon ?? { titre, description: '', sections: [] });
  const [modifie, setModifie] = useState(false);
  const [apercu, setApercu] = useState(false);
  const [travail, setTravail] = useState(false);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState('');
  const historique = useRequete((signal) => document ? clientHttp.get<Editorial>(route(type, slug), undefined, signal) : Promise.resolve(null), [type, slug, document?.revision]);

  function changer(changement: Partial<Contenu>) {
    setContenu((avant) => ({ ...avant, ...changement }));
    setModifie(true);
  }
  async function executer(publier: boolean) {
    setTravail(true);
    setErreur('');
    setMessage('');
    try {
      const resultat = publier
        ? await clientHttp.post<Editorial>(`${route(type, slug)}/publication`, { revision })
        : await clientHttp.patch<Editorial>(route(type, slug), { revision, contenu });
      setRevision(resultat.revision);
      setContenu(resultat.brouillon);
      setModifie(false);
      setMessage(publier ? 'Contenu publié.' : 'Brouillon enregistré.');
      rafraichir();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setTravail(false);
    }
  }
  return (
    <form className="formulaire" onSubmit={(event: FormEvent) => { event.preventDefault(); void executer(false); }}>
      {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
      {message && <Alerte ton="succes">{message}</Alerte>}
      <ChampFormulaire libelle="Titre" value={contenu.titre} maxLength={140} required disabled={!peutSaisir} onChange={(event) => changer({ titre: event.target.value })} />
      <ChampFormulaire libelle="Description" value={contenu.description ?? ''} maxLength={250} disabled={!peutSaisir}
        onChange={(event) => changer({ description: event.target.value })} />
      {contenu.sections.map((section, index) => (
        <fieldset className="champ" key={index}>
          <legend className="champ__libelle">Section</legend>
          <ChampFormulaire libelle="Titre de la section" value={section.titre} required disabled={!peutSaisir}
            onChange={(event) => changer({ sections: contenu.sections.map((bloc, i) => i === index ? { ...bloc, titre: event.target.value } : bloc) })} />
          <label className="champ">
            <span className="champ__libelle">Texte</span>
            <textarea className="champ__saisie" value={section.texte} required rows={5} disabled={!peutSaisir}
              onChange={(event) => changer({ sections: contenu.sections.map((bloc, i) => i === index ? { ...bloc, texte: event.target.value } : bloc) })} />
          </label>
          {peutSaisir && <button type="button" className="bouton bouton--secondaire" onClick={() => changer({ sections: contenu.sections.filter((_, i) => i !== index) })}>Retirer la section</button>}
        </fieldset>
      ))}
      <div className="formulaire__actions">
        {peutSaisir && <button type="button" className="bouton bouton--secondaire" disabled={contenu.sections.length >= 16}
          onClick={() => changer({ sections: [...contenu.sections, { titre: '', texte: '' }] })}>Ajouter une section</button>}
        <button type="button" className="bouton bouton--secondaire" onClick={() => setApercu(!apercu)}>{apercu ? 'Fermer l’aperçu' : 'Aperçu'}</button>
        {peutSaisir && <button type="submit" className="bouton bouton--secondaire" disabled={travail}>Enregistrer le brouillon</button>}
        {peutPublier && <button type="button" className="bouton" disabled={travail || modifie || !revision} onClick={() => void executer(true)}>Publier le contenu</button>}
      </div>
      {apercu && <article className="carte">
        <h2>{contenu.titre}</h2>
        <p>{contenu.description}</p>
        {contenu.sections.map((section, index) => <section key={index}><h3>{section.titre}</h3><p style={{ whiteSpace: 'pre-wrap' }}>{section.texte}</p></section>)}
      </article>}
      {peutSaisir && !!historique.donnees?.historique?.length && <details className="carte">
        <summary>Historique des publications</summary>
        {historique.donnees.historique.slice().reverse().map((version) => (
          <p key={version.revision}>{formaterDate(version.date)} · {version.contenu.titre} {' '}
            <button type="button" className="bouton bouton--secondaire bouton--petit" onClick={() => changer(version.contenu)}>Reprendre dans le brouillon</button>
          </p>
        ))}
      </details>}
    </form>
  );
}

export function MessagesSitePage() {
  const { profil } = useSession();
  const [erreur, setErreur] = useState('');
  const [ouvert, setOuvert] = useState('');
  const requete = useRequete((signal) => clientHttp.get<{ items: MessageSite[] }>(route('messages'), undefined, signal), []);
  async function traiter(id: string) {
    setErreur('');
    try {
      await clientHttp.post(`${route('messages', id)}/traitement`);
      requete.recharger();
    } catch (cause) {
      setErreur(messageErreur(cause));
    }
  }
  return (
    <section>
      <EnTetePage titre="Messages du site" />
      {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
      <BlocRequete {...requete} libelleChargement="Chargement des messages…">
        {({ items }) => items.length ? items.map((message) => (
          <article key={message._id} className="carte">
            <button type="button" className="bouton bouton--secondaire" aria-expanded={ouvert === message._id}
              onClick={() => setOuvert(ouvert === message._id ? '' : message._id)}>
              {message.sujet} · {message.nom} · {message.statut === 'traite' ? 'Traité' : 'Nouveau'}
            </button>
            {ouvert === message._id && <>
              <p>{message.reference} · {formaterDate(message.created_at)} · {message.type === 'collaboration' ? 'Collaboration' : 'Contact'}</p>
              <p>{message.email} {message.telephone}</p>
              <p style={{ whiteSpace: 'pre-wrap' }}>{message.texte}</p>
              {message.statut === 'nouveau' && possedePermission(profil, 'messages_site', 'saisie') && (
                <button type="button" className="bouton" onClick={() => void traiter(message._id)}>Marquer comme traité</button>
              )}
            </>}
          </article>
        )) : <p>Aucun message reçu.</p>}
      </BlocRequete>
    </section>
  );
}

interface MediaSite {
  _id: string;
  nom: string;
  url: string;
}

export function MediasSitePage() {
  const { profil } = useSession();
  const [fichier, setFichier] = useState<File | null>(null);
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const requete = useRequete((signal) => clientHttp.get<{ items: MediaSite[] }>(route('medias'), undefined, signal), []);
  async function ajouter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!fichier) return;
    const formulaire = event.currentTarget;
    setErreur('');
    setEnvoi(true);
    try {
      await clientHttp.envoyerFichier(route('medias'), fichier);
      formulaire.reset();
      setFichier(null);
      requete.recharger();
    } catch (cause) { setErreur(messageErreur(cause)); }
    finally { setEnvoi(false); }
  }
  return <section>
    <EnTetePage titre="Médiathèque du site" retour={{ to: '/administration/site-web', libelle: 'Contenus du site' }} />
    {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
    {possedePermission(profil, 'site_web', 'saisie') && <form className="formulaire__actions" onSubmit={(event) => void ajouter(event)}>
      <ChampFormulaire libelle="Image JPEG, PNG ou WebP" type="file" accept="image/jpeg,image/png,image/webp"
        onChange={(event) => setFichier(event.target.files?.[0] ?? null)} />
      <button className="bouton" disabled={envoi || !fichier}>Ajouter l’image</button>
    </form>}
    <BlocRequete {...requete} libelleChargement="Chargement des médias…">
      {({ items }) => items.length ? <ul>{items.map((media) => <li key={media._id}><a href={media.url} target="_blank" rel="noreferrer">{media.nom}</a></li>)}</ul>
        : <p>Aucune image dans la médiathèque.</p>}
    </BlocRequete>
  </section>;
}

interface Publication {
  media_ids: string[];
  slug: string;
  publie: boolean;
  nom_public: string;
  resume: string;
  description: string;
  affichage_prix: string;
  disponibilite: string;
  disponibilite_auto: boolean;
  mise_en_avant: boolean;
  seo_titre: string;
  seo_description: string;
}
interface ProduitSite {
  nom: string;
  publication?: Partial<Publication>;
  formats?: { _id: string; libelle: string; actif: boolean; publie: boolean }[];
}

export function ProduitSitePage({ espace }: { espace: string }) {
  const { id = '' } = useParams();
  const requete = useRequete((signal) => clientHttp.get<ProduitSite>(route('produits', id), undefined, signal), [id]);
  return <section>
    <EnTetePage titre="Produit sur le site" retour={{ to: `/${espace}/produits/${id}`, libelle: 'Retour au produit' }} />
    <BlocRequete {...requete} libelleChargement="Chargement de la publication…">
      {(fiche) => <ProduitSiteFormulaire key={id} id={id} fiche={fiche} />}
    </BlocRequete>
  </section>;
}

function ProduitSiteFormulaire({ id, fiche }: { id: string; fiche: ProduitSite }) {
  const { profil } = useSession();
  const autorise = possedePermission(profil, 'site_web', 'validation');
  const [publication, setPublication] = useState<Publication>(() => ({
    slug: fiche.nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    media_ids: [], publie: false, nom_public: '', resume: '', description: '', affichage_prix: 'sur_demande', disponibilite: 'disponible', disponibilite_auto: false,
    mise_en_avant: false, seo_titre: '', seo_description: '', ...fiche.publication,
    ...(fiche.publication?.slug ? {} : { slug: fiche.nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') }),
  }));
  const [formats, setFormats] = useState(fiche.formats ?? []);
  const bibliotheque = useRequete((signal) => clientHttp.get<{ items: MediaSite[] }>(route('medias'), undefined, signal), []);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState('');
  const [travail, setTravail] = useState(false);
  useEffect(() => { setMessage(''); }, [publication, formats]);
  function changer<K extends keyof Publication>(champ: K, valeur: Publication[K]) {
    setPublication((avant) => ({ ...avant, [champ]: valeur }));
  }
  async function soumettre(event: FormEvent) {
    event.preventDefault();
    setTravail(true);
    setErreur('');
    try {
      await clientHttp.patch(route('produits', id), { ...publication, formats_publies: formats.filter((format) => format.actif && format.publie).map((format) => format._id) });
      setMessage('Publication enregistrée.');
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setTravail(false);
    }
  }
  return (
    <form className="formulaire" onSubmit={(event) => void soumettre(event)}>
      {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
      {message && <Alerte ton="succes">{message}</Alerte>}
      <fieldset className="champ" disabled={!autorise}>
        <label className="champ-cases__option"><input type="checkbox" checked={publication.publie} onChange={(event) => changer('publie', event.target.checked)} /> Publier ce produit</label>
        <label className="champ-cases__option"><input type="checkbox" checked={publication.mise_en_avant} onChange={(event) => changer('mise_en_avant', event.target.checked)} /> Mettre en avant</label>
        {([
          ['slug', 'Adresse publique'], ['nom_public', 'Nom public'], ['resume', 'Résumé'], ['seo_titre', 'Titre pour les moteurs de recherche'],
          ['seo_description', 'Description pour les moteurs de recherche'],
        ] as const).map(([champ, libelle]) => <ChampFormulaire key={champ} libelle={libelle} value={publication[champ] ?? ''}
          required={champ === 'slug'} onChange={(event) => changer(champ, event.target.value)} />)}
        <label className="champ"><span className="champ__libelle">Description du produit</span>
          <textarea className="champ__saisie" value={publication.description ?? ''} rows={6} onChange={(event) => changer('description', event.target.value)} />
        </label>
        <ChampSelection libelle="Affichage du prix" value={publication.affichage_prix} onChange={(event) => changer('affichage_prix', event.target.value)}
          options={[{ valeur: 'affiche', libelle: 'Afficher le prix' }, { valeur: 'sur_demande', libelle: 'Prix sur demande' }, { valeur: 'masque', libelle: 'Masquer' }]} />
        <label className="champ-cases__option"><input type="checkbox" checked={publication.disponibilite_auto}
          onChange={(event) => changer('disponibilite_auto', event.target.checked)} /> Calculer la disponibilité d’après le stock libre</label>
        <ChampSelection libelle="Disponibilité" disabled={publication.disponibilite_auto} value={publication.disponibilite} onChange={(event) => changer('disponibilite', event.target.value)}
          options={[{ valeur: 'disponible', libelle: 'Disponible' }, { valeur: 'sur_commande', libelle: 'Sur commande' }, { valeur: 'indisponible', libelle: 'Indisponible' }]} />
        <fieldset className="champ">
          <legend className="champ__libelle">Images</legend>
          {(bibliotheque.donnees?.items ?? []).map((media) => (
            <label className="champ-cases__option" key={media._id}>
              <input type="checkbox" checked={publication.media_ids.includes(media._id)}
                onChange={(event) => changer('media_ids', event.target.checked
                  ? [...publication.media_ids, media._id] : publication.media_ids.filter((id) => id !== media._id))}
                disabled={publication.media_ids.length >= 8 && !publication.media_ids.includes(media._id)} />
              {media.nom}
            </label>
          ))}
          {!bibliotheque.donnees?.items.length && <Link to="/administration/site-web/medias">Ajouter des images à la médiathèque</Link>}
        </fieldset>
        {formats.filter((format) => format.actif).map((format) => <label className="champ-cases__option" key={format._id}>
          <input type="checkbox" checked={format.publie} onChange={(event) => setFormats((avant) => avant.map((element) => element._id === format._id ? { ...element, publie: event.target.checked } : element))} />
          {format.libelle}
        </label>)}
      </fieldset>
      {autorise && <button className="bouton" type="submit" disabled={travail}>Enregistrer</button>}
      <Link to="/administration/site-web">Contenus du site</Link>
    </form>
  );
}
