import { usePeut } from '../../authentification/hooks/usePeut';
import { ExternalLink } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { Alerte } from '../../../components/Alerte';
import { BlocRequete } from '../../../components/BlocRequete';
import { ChampFormulaire } from '../../../components/ChampFormulaire';
import { ChampSelection } from '../../../components/ChampSelection';
import { EnTetePage } from '../../../components/EnTetePage';
import { PastilleStatut } from '../../../components/PastilleStatut';
import { useRequete } from '../../../hooks/useRequete';
import { siteGestionService } from '../services/siteGestionService';
import type { FicheProduitSite, PublicationProduitSite } from '../types/siteTypes';
import { cheminModule } from '../../../navigation/menusNavigation';
import { messageErreur } from '../../../utils/erreurs';
import { versSlug } from '../utils/versSlug';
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
  const autorise = usePeut('site_web', 'validation');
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
