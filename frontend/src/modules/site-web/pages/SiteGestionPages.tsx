import { versSlug } from '../utils/versSlug';
import { usePeut } from '../../authentification/hooks/usePeut';
import { ImageIcon, Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Alerte } from '../../../components/Alerte';
import { BlocRequete } from '../../../components/BlocRequete';
import { ChampFormulaire } from '../../../components/ChampFormulaire';
import { ChampSelection } from '../../../components/ChampSelection';
import { EnTetePage } from '../../../components/EnTetePage';
import { EtatVide } from '../../../components/EtatVide';
import { PastilleStatut } from '../../../components/PastilleStatut';
import { useRequete } from '../../../hooks/useRequete';
import { siteGestionService } from '../services/siteGestionService';
import type { ApparenceSite, AppelSite, ContenuSite, EditorialSite, MediaSite, ModeleSectionSite, TypeContenuSite } from '../types/siteTypes';
import { cheminModule } from '../../../navigation/menusNavigation';
import { messageErreur } from '../../../utils/erreurs';
import { formaterDate } from '../../../utils/formatage';
import { ChoixImage } from './ChoixImage';
const PAGES = [
  { slug: 'accueil', titre: 'Accueil' },
  { slug: 'a-propos', titre: 'À propos' },
  { slug: 'activites', titre: 'Nos activités' },
  { slug: 'produits', titre: 'Nos produits' },
  { slug: 'actualites', titre: 'Actualités' },
  { slug: 'contact', titre: 'Contact' },
  { slug: 'devis', titre: 'Demander un devis' },
  { slug: 'collaboration', titre: 'Collaborer avec nous' },
];

const MODELES: { valeur: ModeleSectionSite; libelle: string }[] = [
  { valeur: 'standard', libelle: 'Texte et image' },
  { valeur: 'activite', libelle: 'Carte d’activité (accueil)' },
  { valeur: 'demarche', libelle: 'Démarche : une étape par ligne' },
  { valeur: 'titre_activites', libelle: 'Titre du bloc Activités (accueil)' },
  { valeur: 'titre_produits', libelle: 'Titre du bloc Produits (accueil)' },
];

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

type Onglet = 'pages' | 'actualites' | 'apparence';

/** /site-web : pages, actualités et apparence du site public, avec brouillon séparé de la version publiée. */
export function SiteGestionPage() {
  const [parametres, setParametres] = useSearchParams();
  const onglet: Onglet = (['pages', 'actualites', 'apparence'] as const).find((valeur) => valeur === parametres.get('onglet')) ?? 'pages';
  const medias = useRequete((signal) => siteGestionService.listerMedias(signal), []);
  const peutMessages = usePeut('messages_site');

  return (
    <section>
      <EnTetePage
        titre="Site web"
        sousTitre="Contenus publiés sur le site public. Les modifications restent en brouillon jusqu’à leur publication."
        actions={
          <>
            {peutMessages && (
              <Link className="bouton bouton--secondaire" to={cheminModule('messages-site')}>
                <Mail size={16} aria-hidden="true" /> Messages
              </Link>
            )}
            <Link className="bouton bouton--secondaire" to={cheminModule('medias-site')}>
              <ImageIcon size={16} aria-hidden="true" /> Médiathèque
            </Link>
          </>
        }
      />
      <nav aria-label="Rubriques du site" className="formulaire__actions">
        {(
          [
            ['pages', 'Pages'],
            ['actualites', 'Actualités'],
            ['apparence', 'Apparence'],
          ] as const
        ).map(([valeur, libelle]) => (
          <button key={valeur} type="button" className={onglet === valeur ? 'bouton' : 'bouton bouton--secondaire'} aria-pressed={onglet === valeur} onClick={() => setParametres({ onglet: valeur }, { replace: true })}>
            {libelle}
          </button>
        ))}
      </nav>
      {onglet === 'apparence' ? <Apparence medias={medias.donnees?.items ?? []} /> : <Contenus key={onglet} type={onglet} medias={medias.donnees?.items ?? []} />}
    </section>
  );
}

function Contenus({ type, medias }: { type: TypeContenuSite; medias: MediaSite[] }) {
  const peutSaisir = usePeut('site_web', 'saisie');
  const requete = useRequete((signal) => siteGestionService.listerContenus(type, signal), [type]);
  const [slug, setSlug] = useState(type === 'pages' ? 'accueil' : '');
  const [nouveau, setNouveau] = useState('');
  const liste = requete.donnees?.items ?? [];
  const document = liste.find((element) => element.slug === slug);
  const titreInitial = type === 'pages' ? (PAGES.find((page) => page.slug === slug)?.titre ?? '') : nouveau;
  const options =
    type === 'pages'
      ? PAGES.map((page) => ({ valeur: page.slug, libelle: page.titre }))
      : liste.map((element) => ({ valeur: element.slug, libelle: `${element.brouillon?.titre ?? element.publie?.titre ?? element.slug}${element.publie ? '' : ' (non publiée)'}` }));

  return (
    <BlocRequete {...requete} cartes={0} libelleChargement="Chargement des contenus…">
      {() => (
        <>
          <section className="panneau">
            <div className="grille-champs">
              <ChampSelection
                libelle={type === 'pages' ? 'Page' : 'Actualité'}
                value={slug}
                libelleVide={type === 'pages' ? 'Choisir…' : liste.length ? 'Choisir une actualité…' : 'Aucune actualité'}
                onChange={(event) => setSlug(event.target.value)}
                options={options}
              />
              {type === 'actualites' && peutSaisir && (
                <form
                  className="champ"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const adresse = versSlug(nouveau);
                    if (adresse) setSlug(adresse);
                  }}
                >
                  <ChampFormulaire libelle="Titre de la nouvelle actualité" value={nouveau} maxLength={140} onChange={(event) => setNouveau(event.target.value)} aide={nouveau ? `Adresse : /actualites/${versSlug(nouveau)}` : undefined} />
                  <button className="bouton bouton--secondaire" type="submit" disabled={!versSlug(nouveau)}>
                    Créer l’actualité
                  </button>
                </form>
              )}
            </div>
          </section>
          {slug && SLUG.test(slug) && (
            <Editeur key={`${type}/${slug}`} type={type} slug={slug} titre={titreInitial} document={document} medias={medias} rafraichir={requete.recharger} />
          )}
          {type === 'actualites' && !slug && !liste.length && <EtatVide titre="Aucune actualité">Créez une première actualité avec son titre.</EtatVide>}
        </>
      )}
    </BlocRequete>
  );
}

function Editeur({ type, slug, titre, document, medias, rafraichir }: { type: TypeContenuSite; slug: string; titre: string; document?: EditorialSite; medias: MediaSite[]; rafraichir: () => void }) {
  const peutSaisir = usePeut('site_web', 'saisie');
  const peutPublier = usePeut('site_web', 'validation');
  const [revision, setRevision] = useState(document?.revision ?? 0);
  const [publie, setPublie] = useState(Boolean(document?.publie));
  const [contenu, setContenu] = useState<ContenuSite>(document?.brouillon ?? document?.publie ?? { titre, description: '', image_id: null, sections: [] });
  const [modifie, setModifie] = useState(false);
  const [apercu, setApercu] = useState(false);
  const [travail, setTravail] = useState(false);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState('');
  const historique = useRequete((signal) => (document ? siteGestionService.lireContenu(type, slug, signal) : Promise.resolve(null)), [type, slug, revision]);
  const images = new Map(medias.map((media) => [media._id, media]));

  function changer(changement: Partial<ContenuSite>) {
    setContenu((avant) => ({ ...avant, ...changement }));
    setModifie(true);
    setMessage('');
  }
  function changerSection(index: number, changement: Partial<ContenuSite['sections'][number]>) {
    changer({ sections: contenu.sections.map((bloc, i) => (i === index ? { ...bloc, ...changement } : bloc)) });
  }

  function changerAppel(changement: Partial<AppelSite>) {
    changer({ appel: { ...contenu.appel, ...changement } });
  }

  async function executer(action: 'brouillon' | 'publier' | 'retirer') {
    setTravail(true);
    setErreur('');
    setMessage('');
    try {
      const resultat =
        action === 'publier'
          ? await siteGestionService.publier(type, slug, revision)
          : action === 'retirer'
            ? await siteGestionService.depublier(type, slug)
            : await siteGestionService.enregistrerBrouillon(type, slug, revision, contenu);
      setRevision(resultat.revision);
      setPublie(Boolean(resultat.publie));
      if (resultat.brouillon) setContenu(resultat.brouillon);
      setModifie(false);
      setMessage(action === 'publier' ? 'Contenu publié sur le site.' : action === 'retirer' ? 'Contenu retiré du site.' : 'Brouillon enregistré. Publiez-le pour le rendre visible.');
      rafraichir();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setTravail(false);
    }
  }

  return (
    <form
      className="panneau formulaire"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void executer('brouillon');
      }}
    >
      <div className="panneau__entete">
        <div>
          <h2 className="panneau__titre">{contenu.titre || titre || slug}</h2>
          <p className="panneau__sous-titre">
            Adresse : /{type === 'pages' ? (slug === 'accueil' ? '' : slug) : `actualites/${slug}`}
            {document?.publie_at && ` · publié le ${formaterDate(document.publie_at)}`}
          </p>
        </div>
        <PastilleStatut libelle={publie ? (modifie ? 'Publié · modifications non enregistrées' : 'Publié') : 'Non publié'} ton={publie ? 'succes' : 'neutre'} />
      </div>
      {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
      {message && <Alerte ton="succes">{message}</Alerte>}
      <fieldset className="formulaire" disabled={!peutSaisir}>
        <div className="grille-champs">
          <ChampFormulaire libelle="Titre" value={contenu.titre} maxLength={140} required onChange={(event) => changer({ titre: event.target.value })} />
          <ChoixImage libelle="Image principale" valeur={contenu.image_id} medias={medias} onChange={(image_id) => changer({ image_id })} />
        </div>
        <ChampFormulaire libelle="Description courte" value={contenu.description ?? ''} maxLength={300} onChange={(event) => changer({ description: event.target.value })} aide="Affichée sous le titre et dans les moteurs de recherche." />
        {contenu.sections.map((section, index) => (
          <fieldset className="panneau" key={index}>
            <legend className="champ__libelle">Section {index + 1}</legend>
            <div className="grille-champs">
              <ChampFormulaire libelle="Titre de la section" value={section.titre} maxLength={140} required onChange={(event) => changerSection(index, { titre: event.target.value })} />
              <ChoixImage libelle="Image de la section" valeur={section.image_id} medias={medias} onChange={(image_id) => changerSection(index, { image_id })} />
            </div>
            {type === 'pages' && <ChampSelection libelle="Présentation" value={section.modele ?? 'standard'} onChange={(event) => changerSection(index, { modele: event.target.value as ModeleSectionSite })} options={MODELES} />}
            <label className="champ">
              <span className="champ__libelle">Texte</span>
              <textarea className="champ__saisie" value={section.texte} required rows={6} maxLength={6000} onChange={(event) => changerSection(index, { texte: event.target.value })} />
            </label>
            {peutSaisir && (
              <div className="formulaire__actions">
                <button type="button" className="bouton bouton--fantome-sombre bouton--petit" disabled={index === 0} onClick={() => changer({ sections: contenu.sections.map((bloc, i) => (i === index - 1 ? contenu.sections[index] : i === index ? contenu.sections[index - 1] : bloc)) })}>
                  Monter
                </button>
                <button type="button" className="bouton bouton--fantome-sombre bouton--petit" onClick={() => changer({ sections: contenu.sections.filter((_, i) => i !== index) })}>
                  Retirer la section
                </button>
              </div>
            )}
          </fieldset>
        ))}
        {type === 'pages' && (
          <fieldset className="panneau">
            <legend className="champ__libelle">Appel à l’action en bas de page</legend>
            <div className="grille-champs">
              <ChampFormulaire libelle="Titre de l’appel" value={contenu.appel?.titre ?? ''} maxLength={140} onChange={(event) => changerAppel({ titre: event.target.value })} />
              <ChampFormulaire libelle="Texte du bouton" value={contenu.appel?.bouton ?? ''} maxLength={40} onChange={(event) => changerAppel({ bouton: event.target.value })} />
              <ChampFormulaire libelle="Texte de l’appel" value={contenu.appel?.texte ?? ''} maxLength={300} onChange={(event) => changerAppel({ texte: event.target.value })} />
              <ChoixImage libelle="Image de l’appel" valeur={contenu.appel?.image_id} medias={medias} onChange={(image_id) => changerAppel({ image_id })} />
            </div>
          </fieldset>
        )}
        <fieldset className="panneau">
          <legend className="champ__libelle">Référencement</legend>
          <ChampFormulaire libelle="Titre pour les moteurs de recherche" value={contenu.seo_titre ?? ''} maxLength={70} onChange={(event) => changer({ seo_titre: event.target.value })} />
          <ChampFormulaire libelle="Description pour les moteurs de recherche" value={contenu.seo_description ?? ''} maxLength={170} onChange={(event) => changer({ seo_description: event.target.value })} />
        </fieldset>
      </fieldset>
      <div className="formulaire__actions">
        {peutSaisir && (
          <button type="button" className="bouton bouton--secondaire" disabled={contenu.sections.length >= 16} onClick={() => changer({ sections: [...contenu.sections, { titre: '', texte: '', image_id: null }] })}>
            Ajouter une section
          </button>
        )}
        <button type="button" className="bouton bouton--secondaire" onClick={() => setApercu(!apercu)} aria-expanded={apercu}>
          {apercu ? 'Fermer l’aperçu' : 'Aperçu'}
        </button>
        {peutSaisir && (
          <button type="submit" className="bouton bouton--secondaire" disabled={travail || !modifie}>
            Enregistrer le brouillon
          </button>
        )}
        {peutPublier && publie && (
          <button type="button" className="bouton bouton--secondaire" disabled={travail} onClick={() => void executer('retirer')}>
            Retirer du site
          </button>
        )}
        {peutPublier && (
          <button type="button" className="bouton" disabled={travail || modifie || !revision} title={modifie ? 'Enregistrez d’abord le brouillon.' : undefined} onClick={() => void executer('publier')}>
            Publier
          </button>
        )}
      </div>
      {apercu && (
        <article className="panneau apercu-site">
          {contenu.image_id && images.get(contenu.image_id) && <img src={images.get(contenu.image_id)!.url} alt={images.get(contenu.image_id)!.texte_alternatif ?? ''} />}
          <h2>{contenu.titre}</h2>
          {contenu.description && <p className="texte-doux">{contenu.description}</p>}
          {contenu.sections.map((section, index) => (
            <section key={index}>
              <h3>{section.titre}</h3>
              {section.image_id && images.get(section.image_id) && <img src={images.get(section.image_id)!.url} alt={images.get(section.image_id)!.texte_alternatif ?? ''} />}
              <p className="texte-pre">{section.texte}</p>
            </section>
          ))}
        </article>
      )}
      {peutSaisir && !!historique.donnees?.historique?.length && (
        <details className="panneau">
          <summary>Versions publiées précédemment</summary>
          <ul className="liste-notifications">
            {historique.donnees.historique
              .slice()
              .reverse()
              .map((version) => (
                <li key={version.revision} className="liste-notifications__element">
                  <span>
                    {formaterDate(version.date)} · {version.contenu.titre}
                  </span>
                  <button type="button" className="bouton bouton--secondaire bouton--petit" onClick={() => changer(version.contenu)}>
                    Reprendre dans le brouillon
                  </button>
                </li>
              ))}
          </ul>
        </details>
      )}
    </form>
  );
}

function Apparence({ medias }: { medias: MediaSite[] }) {
  const requete = useRequete((signal) => siteGestionService.lireApparence(signal), []);
  return (
    <BlocRequete {...requete} cartes={0} libelleChargement="Chargement de l’apparence…">
      {(apparence) => <ApparenceFormulaire apparence={apparence} medias={medias} />}
    </BlocRequete>
  );
}

function ApparenceFormulaire({ apparence, medias }: { apparence: ApparenceSite; medias: MediaSite[] }) {
  const autorise = usePeut('site_web', 'validation');
  const [valeurs, setValeurs] = useState<ApparenceSite>(apparence);
  const [travail, setTravail] = useState(false);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState('');

  function changer<K extends keyof ApparenceSite>(champ: K, valeur: ApparenceSite[K]) {
    setValeurs((avant) => ({ ...avant, [champ]: valeur }));
    setMessage('');
  }
  const vide = (texte: string) => texte.trim() || null;

  async function enregistrer(event: FormEvent) {
    event.preventDefault();
    setTravail(true);
    setErreur('');
    try {
      setValeurs(await siteGestionService.modifierApparence(valeurs));
      setMessage('Apparence enregistrée. Le site l’affiche dans la minute.');
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setTravail(false);
    }
  }

  return (
    <form className="panneau formulaire" onSubmit={(event) => void enregistrer(event)}>
      <div className="panneau__entete">
        <div>
          <h2 className="panneau__titre">Apparence du site</h2>
          <p className="panneau__sous-titre">Logo, couleur, slogan, réseaux sociaux et référencement. Coordonnées et WhatsApp : Paramètres › Entreprise.</p>
        </div>
      </div>
      {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
      {message && <Alerte ton="succes">{message}</Alerte>}
      <fieldset className="formulaire" disabled={!autorise}>
        <div className="grille-champs">
          <ChampFormulaire libelle="Slogan" value={valeurs.slogan ?? ''} maxLength={160} onChange={(event) => changer('slogan', vide(event.target.value))} />
          <ChampFormulaire libelle="Couleur principale" type="color" value={valeurs.couleur_principale} onChange={(event) => changer('couleur_principale', event.target.value)} />
          <ChoixImage libelle="Logo" valeur={valeurs.logo_id} medias={medias} onChange={(id) => changer('logo_id', id)} />
          <ChoixImage libelle="Image de l’accueil" valeur={valeurs.image_accueil_id} medias={medias} onChange={(id) => changer('image_accueil_id', id)} />
          <ChampFormulaire libelle="Titre pour les moteurs de recherche" value={valeurs.seo_titre ?? ''} maxLength={140} onChange={(event) => changer('seo_titre', vide(event.target.value))} />
          <ChampFormulaire libelle="Description pour les moteurs de recherche" value={valeurs.seo_description ?? ''} maxLength={250} onChange={(event) => changer('seo_description', vide(event.target.value))} />
          {(['facebook', 'instagram', 'linkedin'] as const).map((reseau) => (
            <ChampFormulaire
              key={reseau}
              libelle={`Page ${reseau[0].toUpperCase()}${reseau.slice(1)}`}
              type="url"
              placeholder="https://…"
              maxLength={200}
              value={valeurs.reseaux[reseau] ?? ''}
              onChange={(event) => changer('reseaux', { ...valeurs.reseaux, [reseau]: vide(event.target.value) })}
            />
          ))}
        </div>
      </fieldset>
      {autorise && (
        <div className="formulaire__actions">
          <button className="bouton" type="submit" disabled={travail}>
            {travail ? 'Enregistrement…' : 'Enregistrer l’apparence'}
          </button>
        </div>
      )}
    </form>
  );
}

/** /site-web/messages : messages de contact et propositions de collaboration, rattachables à une fiche. */
export { MessagesSitePage } from './MessagesSitePage';
export { MediasSitePage } from './MediasSitePage';
export { ProduitSitePage } from './ProduitSitePage';
