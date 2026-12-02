import { ExternalLink, ImageIcon, Mail, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { Alerte } from '../../components/Alerte';
import { BlocRequete } from '../../components/BlocRequete';
import { ChampFormulaire } from '../../components/ChampFormulaire';
import { ChampSelection } from '../../components/ChampSelection';
import { EnTetePage } from '../../components/EnTetePage';
import { EtatVide } from '../../components/EtatVide';
import { PastilleStatut } from '../../components/PastilleStatut';
import { useRequete } from '../../hooks/useRequete';
import { useSession } from '../../modules/authentification/hooks/useSession';
import { possedePermission } from '../../modules/authentification/utils/permissions';
import { useClientsReference } from '../../modules/commercialisation/clients/hooks/useClientsReference';
import { useFournisseursReference } from '../../modules/fournisseurs/hooks/useFournisseursReference';
import { siteGestionService } from '../../modules/site-web/services/siteGestionService';
import type { ApparenceSite, ContenuSite, EditorialSite, FicheProduitSite, MediaSite, MessageSite, PublicationProduitSite, TypeContenuSite } from '../../modules/site-web/types/siteTypes';
import { cheminModule } from '../../navigation/menusNavigation';
import { messageErreur } from '../../utils/erreurs';
import { formaterDate } from '../../utils/formatage';

const PAGES = [
  { slug: 'accueil', titre: 'Accueil' },
  { slug: 'a-propos', titre: 'À propos' },
  { slug: 'activites', titre: 'Nos activités' },
  { slug: 'contact', titre: 'Contact' },
];

const SOUS_TYPES: Record<string, string> = {
  fourniture: 'Fourniture',
  distribution: 'Distribution',
  service: 'Prestation de service',
  partenariat: 'Partenariat',
  autre: 'Autre',
};

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function versSlug(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100);
}

/** Choix d'une image de la médiathèque (ou aucune). */
function ChoixImage({ libelle, valeur, medias, onChange, disabled }: { libelle: string; valeur?: string | null; medias: MediaSite[]; onChange: (id: string | null) => void; disabled?: boolean }) {
  return (
    <ChampSelection
      libelle={libelle}
      value={valeur ?? ''}
      disabled={disabled}
      libelleVide="Aucune image"
      onChange={(event) => onChange(event.target.value || null)}
      options={medias.map((media) => ({ valeur: media._id, libelle: media.nom }))}
    />
  );
}

type Onglet = 'pages' | 'actualites' | 'apparence';

/** /site-web : pages, actualités et apparence du site public, avec brouillon séparé de la version publiée. */
export function SiteGestionPage() {
  const { profil } = useSession();
  const [parametres, setParametres] = useSearchParams();
  const onglet: Onglet = (['pages', 'actualites', 'apparence'] as const).find((valeur) => valeur === parametres.get('onglet')) ?? 'pages';
  const medias = useRequete((signal) => siteGestionService.listerMedias(signal), []);
  const peutMessages = possedePermission(profil, 'messages_site');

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
  const { profil } = useSession();
  const peutSaisir = possedePermission(profil, 'site_web', 'saisie');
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
  const { profil } = useSession();
  const peutSaisir = possedePermission(profil, 'site_web', 'saisie');
  const peutPublier = possedePermission(profil, 'site_web', 'validation');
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
  const { profil } = useSession();
  const autorise = possedePermission(profil, 'site_web', 'validation');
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
export function MessagesSitePage() {
  const { profil } = useSession();
  const [parametres, setParametres] = useSearchParams();
  const statut = parametres.get('statut') ?? 'nouveau';
  const type = parametres.get('type') ?? '';
  const [erreur, setErreur] = useState('');
  const [ouvert, setOuvert] = useState('');
  const requete = useRequete((signal) => siteGestionService.listerMessages({ statut: statut === 'tous' ? undefined : statut, type }, signal), [statut, type]);
  const peutTraiter = possedePermission(profil, 'messages_site', 'saisie');

  function filtrer(champ: string, valeur: string) {
    const suivants = new URLSearchParams(parametres);
    if (valeur) suivants.set(champ, valeur);
    else suivants.delete(champ);
    setParametres(suivants, { replace: true });
  }

  async function agir(action: () => Promise<unknown>) {
    setErreur('');
    try {
      await action();
      requete.recharger();
    } catch (cause) {
      setErreur(messageErreur(cause));
    }
  }

  return (
    <section>
      <EnTetePage titre="Messages du site" sousTitre="Contacts et propositions de collaboration reçus depuis le site public" retour={{ to: cheminModule('site-web'), libelle: 'Site web' }} />
      {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
      <section className="panneau">
        <div className="grille-champs">
          <ChampSelection
            libelle="État"
            value={statut}
            libelleVide="Tous"
            onChange={(event) => filtrer('statut', event.target.value || 'tous')}
            options={[
              { valeur: 'nouveau', libelle: 'À traiter' },
              { valeur: 'traite', libelle: 'Traités' },
            ]}
          />
          <ChampSelection
            libelle="Type"
            value={type}
            libelleVide="Tous"
            onChange={(event) => filtrer('type', event.target.value)}
            options={[
              { valeur: 'contact', libelle: 'Contact' },
              { valeur: 'collaboration', libelle: 'Collaboration' },
            ]}
          />
        </div>
      </section>
      <BlocRequete {...requete} cartes={0} libelleChargement="Chargement des messages…">
        {({ items }) =>
          items.length ? (
            <ul className="liste-notifications">
              {items.map((message) => (
                <li key={message._id} className={`liste-notifications__element liste-messages${message.statut === 'nouveau' ? ' liste-notifications__element--non-lue' : ''}`}>
                  <button type="button" className="liste-messages__entete" aria-expanded={ouvert === message._id} onClick={() => setOuvert(ouvert === message._id ? '' : message._id)}>
                    <strong>{message.sujet}</strong>
                    <span className="texte-doux">
                      {message.entreprise || message.nom} · {message.type === 'collaboration' ? `Collaboration${message.sous_type ? ` (${SOUS_TYPES[message.sous_type] ?? message.sous_type})` : ''}` : 'Contact'} · {formaterDate(message.created_at)}
                    </span>
                  </button>
                  <PastilleStatut libelle={message.statut === 'traite' ? 'Traité' : 'À traiter'} ton={message.statut === 'traite' ? 'neutre' : 'attention'} />
                  {ouvert === message._id && <DetailMessage message={message} peutTraiter={peutTraiter} agir={agir} />}
                </li>
              ))}
            </ul>
          ) : (
            <EtatVide titre={statut === 'nouveau' ? 'Aucun message à traiter' : 'Aucun message'} icone={Mail} />
          )
        }
      </BlocRequete>
    </section>
  );
}

function DetailMessage({ message, peutTraiter, agir }: { message: MessageSite; peutTraiter: boolean; agir: (action: () => Promise<unknown>) => Promise<void> }) {
  const { profil } = useSession();
  const typeTiers: 'fournisseur' | 'client' = message.type === 'collaboration' && message.sous_type !== 'distribution' ? 'fournisseur' : 'client';
  const [choixType, setChoixType] = useState<'fournisseur' | 'client'>(typeTiers);
  const [tiers, setTiers] = useState('');
  const voirFournisseurs = possedePermission(profil, 'fournisseurs');
  const voirClients = possedePermission(profil, 'clients');
  const fournisseurs = useFournisseursReference(peutTraiter && voirFournisseurs ? profil : null);
  const clients = useClientsReference(peutTraiter && voirClients ? profil : null);
  const peutCreer = possedePermission(profil, choixType === 'fournisseur' ? 'fournisseurs' : 'clients', 'saisie');
  const peutVoir = choixType === 'fournisseur' ? voirFournisseurs : voirClients;
  const liste = choixType === 'fournisseur' ? fournisseurs.map((f) => ({ valeur: f._id, libelle: f.nom })) : clients.map((c) => ({ valeur: c._id, libelle: c.nom }));
  const rattache = message.fournisseur_id ? { lien: `${cheminModule('fournisseurs')}/${message.fournisseur_id}`, libelle: 'Voir la fiche fournisseur' } : message.client_id ? { lien: `${cheminModule('clients')}/${message.client_id}`, libelle: 'Voir la fiche client' } : null;

  return (
    <div className="liste-messages__detail">
      <p className="texte-doux">
        {message.reference}
        {message.telephone && (
          <>
            {' · '}
            <a href={`tel:${message.telephone}`}>{message.telephone}</a>
          </>
        )}
        {message.email && (
          <>
            {' · '}
            <a href={`mailto:${message.email}`}>{message.email}</a>
          </>
        )}
      </p>
      <p className="texte-pre">{message.texte}</p>
      {rattache && (
        <p>
          <Link to={rattache.lien}>{rattache.libelle}</Link>
        </p>
      )}
      {peutTraiter && message.statut === 'nouveau' && (
        <div className="grille-champs">
          {(voirFournisseurs || voirClients) && (
            <>
              <ChampSelection
                libelle="Rattacher à"
                value={choixType}
                libelleVide=""
                onChange={(event) => {
                  setChoixType(event.target.value as 'fournisseur' | 'client');
                  setTiers('');
                }}
                options={[...(voirFournisseurs ? [{ valeur: 'fournisseur', libelle: 'Un fournisseur' }] : []), ...(voirClients ? [{ valeur: 'client', libelle: 'Un client' }] : [])]}
              />
              {peutVoir && <ChampSelection libelle="Fiche existante" value={tiers} libelleVide={peutCreer ? 'Créer une nouvelle fiche' : 'Choisir…'} onChange={(event) => setTiers(event.target.value)} options={liste} />}
            </>
          )}
          <div className="formulaire__actions">
            {peutVoir && (tiers || peutCreer) && (
              <button type="button" className="bouton bouton--secondaire" onClick={() => void agir(() => siteGestionService.rattacherMessage(message._id, tiers ? { type: choixType, tiers_id: tiers } : { type: choixType, creer: true }))}>
                {tiers ? 'Rattacher et marquer comme traité' : `Créer la fiche ${choixType} et marquer comme traité`}
              </button>
            )}
            <button type="button" className="bouton" onClick={() => void agir(() => siteGestionService.traiterMessage(message._id))}>
              Marquer comme traité
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** /site-web/medias : images publiques du site, séparées des justificatifs internes. */
export function MediasSitePage() {
  const { profil } = useSession();
  const peutAjouter = possedePermission(profil, 'site_web', 'saisie');
  const peutSupprimer = possedePermission(profil, 'site_web', 'validation');
  const [fichier, setFichier] = useState<File | null>(null);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const requete = useRequete((signal) => siteGestionService.listerMedias(signal), []);

  async function agir(action: () => Promise<unknown>, succes: string) {
    setErreur('');
    setMessage('');
    setEnvoi(true);
    try {
      await action();
      setMessage(succes);
      requete.recharger();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <section>
      <EnTetePage titre="Médiathèque du site" sousTitre="Images publiques utilisables dans les pages, actualités et fiches produits" retour={{ to: cheminModule('site-web'), libelle: 'Site web' }} />
      {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
      {message && <Alerte ton="succes">{message}</Alerte>}
      {peutAjouter && (
        <form
          className="panneau formulaire"
          onSubmit={(event) => {
            event.preventDefault();
            const formulaire = event.currentTarget;
            if (fichier)
              void agir(async () => {
                await siteGestionService.televerserMedia(fichier);
                formulaire.reset();
                setFichier(null);
              }, 'Image ajoutée. Pensez à décrire l’image pour les personnes malvoyantes.');
          }}
        >
          <div className="grille-champs">
            <ChampFormulaire libelle="Image JPEG, PNG ou WebP (4 Mo au plus)" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setFichier(event.target.files?.[0] ?? null)} />
          </div>
          <div className="formulaire__actions">
            <button className="bouton" disabled={envoi || !fichier}>
              {envoi ? 'Envoi…' : 'Ajouter l’image'}
            </button>
          </div>
        </form>
      )}
      <BlocRequete {...requete} cartes={0} libelleChargement="Chargement des images…">
        {({ items }) =>
          items.length ? (
            <ul className="grille-medias">
              {items.map((media) => (
                <CarteMedia key={media._id} media={media} peutModifier={peutAjouter} peutSupprimer={peutSupprimer} occupe={envoi} agir={agir} />
              ))}
            </ul>
          ) : (
            <EtatVide titre="Aucune image dans la médiathèque" icone={ImageIcon} />
          )
        }
      </BlocRequete>
    </section>
  );
}

function CarteMedia({ media, peutModifier, peutSupprimer, occupe, agir }: { media: MediaSite; peutModifier: boolean; peutSupprimer: boolean; occupe: boolean; agir: (action: () => Promise<unknown>, succes: string) => Promise<void> }) {
  const [texte, setTexte] = useState(media.texte_alternatif ?? '');
  const modifie = texte.trim() !== (media.texte_alternatif ?? '');
  return (
    <li className="grille-medias__element">
      <a href={media.url} target="_blank" rel="noreferrer" className="grille-medias__image">
        <img src={media.url} alt={media.texte_alternatif ?? ''} loading="lazy" />
      </a>
      <strong title={media.nom}>{media.nom}</strong>
      <span className="texte-doux">
        {media.octets ? `${Math.round(media.octets / 1024)} Ko · ` : ''}
        {media.utilisee ? 'Utilisée sur le site' : 'Non utilisée'}
      </span>
      {peutModifier ? (
        <form
          className="formulaire"
          onSubmit={(event) => {
            event.preventDefault();
            void agir(() => siteGestionService.modifierMedia(media._id, { texte_alternatif: texte.trim() || null }), 'Description enregistrée.');
          }}
        >
          <ChampFormulaire libelle="Description de l’image" value={texte} maxLength={250} onChange={(event) => setTexte(event.target.value)} />
          <div className="formulaire__actions">
            <button type="submit" className="bouton bouton--secondaire bouton--petit" disabled={occupe || !modifie}>
              Enregistrer
            </button>
            {peutSupprimer && (
              <button
                type="button"
                className="bouton bouton--fantome-sombre bouton--petit"
                disabled={occupe || media.utilisee}
                title={media.utilisee ? 'Retirez d’abord l’image des contenus qui l’utilisent.' : undefined}
                onClick={() => {
                  if (window.confirm(`Supprimer définitivement l’image « ${media.nom} » ?`)) void agir(() => siteGestionService.supprimerMedia(media._id), 'Image supprimée.');
                }}
              >
                <Trash2 size={15} aria-hidden="true" /> Supprimer
              </button>
            )}
          </div>
        </form>
      ) : (
        media.texte_alternatif && <span>{media.texte_alternatif}</span>
      )}
    </li>
  );
}

/** /stock/produits/:id/site : fiche publique d'un produit (texte, images, formats proposés, prix et disponibilité). */
export function ProduitSitePage() {
  const { id = '' } = useParams();
  const requete = useRequete((signal) => siteGestionService.lireProduit(id, signal), [id]);
  return (
    <section>
      <EnTetePage titre="Produit sur le site" retour={{ to: `${cheminModule('produits')}/${id}`, libelle: 'Retour au produit' }} />
      <BlocRequete {...requete} cartes={0} libelleChargement="Chargement de la publication…">
        {(fiche) => <ProduitSiteFormulaire key={id} id={id} fiche={fiche} />}
      </BlocRequete>
    </section>
  );
}

function ProduitSiteFormulaire({ id, fiche }: { id: string; fiche: FicheProduitSite }) {
  const { profil } = useSession();
  const autorise = possedePermission(profil, 'site_web', 'validation');
  const [publication, setPublication] = useState<PublicationProduitSite>(() => ({
    media_ids: [],
    publie: false,
    nom_public: '',
    resume: '',
    description: '',
    affichage_prix: 'sur_demande',
    disponibilite: 'disponible',
    disponibilite_auto: false,
    mise_en_avant: false,
    seo_titre: '',
    seo_description: '',
    ...Object.fromEntries(Object.entries(fiche.publication ?? {}).map(([cle, valeur]) => [cle, valeur ?? (cle === 'media_ids' ? [] : '')])),
    slug: fiche.publication?.slug || versSlug(fiche.nom),
  }));
  const [formats, setFormats] = useState(fiche.formats ?? []);
  const bibliotheque = useRequete((signal) => siteGestionService.listerMedias(signal), []);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState('');
  const [travail, setTravail] = useState(false);
  useEffect(() => {
    setMessage('');
  }, [publication, formats]);

  function changer<K extends keyof PublicationProduitSite>(champ: K, valeur: PublicationProduitSite[K]) {
    setPublication((avant) => ({ ...avant, [champ]: valeur }));
  }

  async function soumettre(event: FormEvent) {
    event.preventDefault();
    setTravail(true);
    setErreur('');
    try {
      const vide = (texte: string) => texte.trim() || undefined;
      await siteGestionService.publierProduit(id, {
        ...publication,
        nom_public: vide(publication.nom_public),
        resume: vide(publication.resume),
        description: vide(publication.description),
        seo_titre: vide(publication.seo_titre),
        seo_description: vide(publication.seo_description),
        formats_publies: formats.filter((format) => format.actif && format.publie).map((format) => format._id),
      });
      setMessage(publication.publie ? 'Fiche publiée sur le site.' : 'Fiche enregistrée sans publication.');
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setTravail(false);
    }
  }

  const medias = bibliotheque.donnees?.items ?? [];
  return (
    <form className="panneau formulaire" onSubmit={(event) => void soumettre(event)}>
      <div className="panneau__entete">
        <div>
          <h2 className="panneau__titre">{fiche.nom}</h2>
          <p className="panneau__sous-titre">Seuls les champs ci-dessous sont visibles du public : jamais les quantités, coûts ou clients.</p>
        </div>
        <PastilleStatut libelle={publication.publie ? 'Publié' : 'Non publié'} ton={publication.publie ? 'succes' : 'neutre'} />
      </div>
      {!fiche.actif && <Alerte ton="attention">Ce produit est archivé : il n’apparaît pas sur le site, même publié.</Alerte>}
      {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
      {message && <Alerte ton="succes">{message}</Alerte>}
      <fieldset className="formulaire" disabled={!autorise}>
        <div className="formulaire__actions">
          <label className="champ-cases__option">
            <input type="checkbox" checked={publication.publie} onChange={(event) => changer('publie', event.target.checked)} /> Publier ce produit
          </label>
          <label className="champ-cases__option">
            <input type="checkbox" checked={publication.mise_en_avant} onChange={(event) => changer('mise_en_avant', event.target.checked)} /> Mettre en avant
          </label>
        </div>
        <div className="grille-champs">
          <ChampFormulaire libelle="Adresse publique" value={publication.slug} required maxLength={100} pattern="[a-z0-9]+(-[a-z0-9]+)*" aide={`/produits/${publication.slug}`} onChange={(event) => changer('slug', event.target.value)} />
          <ChampFormulaire libelle="Nom affiché" placeholder={fiche.nom} value={publication.nom_public} maxLength={140} onChange={(event) => changer('nom_public', event.target.value)} />
          <ChampFormulaire libelle="Résumé" value={publication.resume} maxLength={250} onChange={(event) => changer('resume', event.target.value)} />
          <ChampSelection
            libelle="Affichage du prix"
            value={publication.affichage_prix}
            libelleVide=""
            onChange={(event) => changer('affichage_prix', event.target.value)}
            options={[
              { valeur: 'affiche', libelle: 'Afficher le prix' },
              { valeur: 'sur_demande', libelle: 'Prix sur demande' },
              { valeur: 'masque', libelle: 'Ne pas parler du prix' },
            ]}
          />
          <ChampSelection
            libelle="Disponibilité"
            disabled={publication.disponibilite_auto}
            value={publication.disponibilite}
            libelleVide=""
            onChange={(event) => changer('disponibilite', event.target.value)}
            options={[
              { valeur: 'disponible', libelle: 'Disponible' },
              { valeur: 'sur_commande', libelle: 'Sur commande' },
              { valeur: 'indisponible', libelle: 'Indisponible' },
            ]}
          />
        </div>
        <label className="champ-cases__option">
          <input type="checkbox" checked={publication.disponibilite_auto} onChange={(event) => changer('disponibilite_auto', event.target.checked)} /> Indiquer « disponible » ou « sur commande » d’après le stock libre (sans afficher de quantité)
        </label>
        <label className="champ">
          <span className="champ__libelle">Description du produit</span>
          <textarea className="champ__saisie" value={publication.description} rows={6} maxLength={6000} onChange={(event) => changer('description', event.target.value)} />
        </label>
        <fieldset className="champ">
          <legend className="champ__libelle">Formats proposés sur le site</legend>
          {formats.filter((format) => format.actif).length ? (
            formats
              .filter((format) => format.actif)
              .map((format) => (
                <label className="champ-cases__option" key={format._id}>
                  <input type="checkbox" checked={format.publie} onChange={(event) => setFormats((avant) => avant.map((element) => (element._id === format._id ? { ...element, publie: event.target.checked } : element)))} />
                  {format.libelle}
                </label>
              ))
          ) : (
            <p className="texte-doux">Aucun format actif.</p>
          )}
        </fieldset>
        <fieldset className="champ">
          <legend className="champ__libelle">Images (8 au plus)</legend>
          {medias.length ? (
            <ul className="grille-medias grille-medias--choix">
              {medias.map((media) => (
                <li key={media._id} className="grille-medias__element">
                  <label className="champ-cases__option">
                    <input
                      type="checkbox"
                      checked={publication.media_ids.includes(media._id)}
                      disabled={publication.media_ids.length >= 8 && !publication.media_ids.includes(media._id)}
                      onChange={(event) => changer('media_ids', event.target.checked ? [...publication.media_ids, media._id] : publication.media_ids.filter((element) => element !== media._id))}
                    />
                    <img src={media.url} alt="" loading="lazy" />
                    <span>{media.nom}</span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <Link to={cheminModule('medias-site')}>Ajouter des images à la médiathèque</Link>
          )}
        </fieldset>
        <div className="grille-champs">
          <ChampFormulaire libelle="Titre pour les moteurs de recherche" value={publication.seo_titre} maxLength={140} onChange={(event) => changer('seo_titre', event.target.value)} />
          <ChampFormulaire libelle="Description pour les moteurs de recherche" value={publication.seo_description} maxLength={250} onChange={(event) => changer('seo_description', event.target.value)} />
        </div>
      </fieldset>
      <div className="formulaire__actions">
        <Link className="bouton bouton--secondaire" to={cheminModule('site-web')}>
          <ExternalLink size={16} aria-hidden="true" /> Contenus du site
        </Link>
        {autorise && (
          <button className="bouton" type="submit" disabled={travail}>
            {travail ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        )}
      </div>
    </form>
  );
}
