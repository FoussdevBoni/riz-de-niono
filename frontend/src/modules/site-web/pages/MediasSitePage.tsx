import { usePeut } from '../../authentification/hooks/usePeut';
import { ImageIcon, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Alerte } from '../../../components/Alerte';
import { BlocRequete } from '../../../components/BlocRequete';
import { ChampFormulaire } from '../../../components/ChampFormulaire';
import { EnTetePage } from '../../../components/EnTetePage';
import { EtatVide } from '../../../components/EtatVide';
import { useRequete } from '../../../hooks/useRequete';
import { siteGestionService } from '../services/siteGestionService';
import type { MediaSite } from '../types/siteTypes';
import { cheminModule } from '../../../navigation/menusNavigation';
import { messageErreur } from '../../../utils/erreurs';

export function MediasSitePage() {
  const peutAjouter = usePeut('site_web', 'saisie');
  const peutSupprimer = usePeut('site_web', 'validation');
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
