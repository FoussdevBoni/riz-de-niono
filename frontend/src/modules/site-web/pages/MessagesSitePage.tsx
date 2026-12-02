import { usePeut } from '../../authentification/hooks/usePeut';
import { Mail } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Alerte } from '../../../components/Alerte';
import { BlocRequete } from '../../../components/BlocRequete';
import { ChampSelection } from '../../../components/ChampSelection';
import { EnTetePage } from '../../../components/EnTetePage';
import { EtatVide } from '../../../components/EtatVide';
import { PastilleStatut } from '../../../components/PastilleStatut';
import { useRequete } from '../../../hooks/useRequete';
import { useSession } from '../../authentification/hooks/useSession';
import { useClientsReference } from '../../commercialisation/clients/hooks/useClientsReference';
import { useFournisseursReference } from '../../fournisseurs/hooks/useFournisseursReference';
import { siteGestionService } from '../services/siteGestionService';
import type { MessageSite } from '../types/siteTypes';
import { cheminModule } from '../../../navigation/menusNavigation';
import { messageErreur } from '../../../utils/erreurs';
import { formaterDate } from '../../../utils/formatage';

const SOUS_TYPES: Record<string, string> = {
  fourniture: 'Fourniture',
  distribution: 'Distribution',
  service: 'Prestation de service',
  partenariat: 'Partenariat',
  autre: 'Autre',
};

export function MessagesSitePage() {
  const [parametres, setParametres] = useSearchParams();
  const statut = parametres.get('statut') ?? 'nouveau';
  const type = parametres.get('type') ?? '';
  const [erreur, setErreur] = useState('');
  const [ouvert, setOuvert] = useState('');
  const requete = useRequete((signal) => siteGestionService.listerMessages({ statut: statut === 'tous' ? undefined : statut, type }, signal), [statut, type]);
  const peutTraiter = usePeut('messages_site', 'saisie');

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
  const voirFournisseurs = usePeut('fournisseurs');
  const voirClients = usePeut('clients');
  const fournisseurs = useFournisseursReference(peutTraiter && voirFournisseurs ? profil : null);
  const clients = useClientsReference(peutTraiter && voirClients ? profil : null);
  const peutCreer = usePeut(choixType === 'fournisseur' ? 'fournisseurs' : 'clients', 'saisie');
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
