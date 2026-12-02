import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { devisService } from '../services/devisService';
import { Alerte } from '../../../../components/Alerte';
import { BlocRequete } from '../../../../components/BlocRequete';
import { ChampFormulaire } from '../../../../components/ChampFormulaire';
import { ChampSelection } from '../../../../components/ChampSelection';
import { EnTetePage } from '../../../../components/EnTetePage';
import { useRequete } from '../../../../hooks/useRequete';
import { useSession } from '../../../authentification/hooks/useSession';
import { possedePermission } from '../../../authentification/utils/permissions';
import { useProduitsReference } from '../../../produits/hooks/useProduitsReference';
import { messageErreur } from '../../../../utils/erreurs';
import { formaterDate, formaterMontant } from '../../../../utils/formatage';
import { cheminModule } from '../../../../navigation/menusNavigation';

const base = cheminModule('devis');
const statuts: Record<string, string> = {
  nouvelle: 'Nouveau', en_traitement: 'En traitement', envoye: 'Envoyé',
  accepte: 'Accepté', refuse: 'Refusé', expire: 'Expiré', converti: 'Converti', abandonne: 'Abandonné',
};
const transitions: Record<string, string[]> = {
  nouvelle: ['en_traitement', 'envoye', 'accepte', 'refuse', 'abandonne'],
  en_traitement: ['envoye', 'accepte', 'refuse', 'abandonne'], envoye: ['accepte', 'refuse', 'expire', 'en_traitement'],
  accepte: ['en_traitement', 'refuse'], refuse: ['en_traitement'], expire: ['en_traitement'], abandonne: ['en_traitement'],
};

interface Ligne {
  ligne_id?: string;
  produit_id: string;
  format_id: string | null;
  quantite: string;
  prix_propose: string | null;
  nom_produit?: string;
}
interface Devis {
  _id: string;
  reference: string;
  origine: 'manuel' | 'site';
  demandeur: { nom: string; telephone?: string; email?: string; message?: string; entreprise?: string; lieu_livraison?: string };
  lignes: Ligne[];
  statut: string;
  montant_total: string | null;
  commande_id: string | null;
  client_id: string | null;
  notes_internes: { texte: string; date: string }[];
  rapprochements?: { _id: string; nom: string }[];
}

export function DevisListePage() {
  const { profil } = useSession();
  const [statut, setStatut] = useState('');
  const [page, setPage] = useState(1);
  const requete = useRequete((signal) => devisService.lister<Devis>({
    statut: statut || undefined, page, taille_page: 25,
  }, signal), [statut, page]);
  return <section>
    <EnTetePage titre="Devis" actions={possedePermission(profil, 'devis', 'saisie') && (
      <Link className="bouton" to={`${base}/nouveau`}>Nouveau devis</Link>
    )} />
    <ChampSelection libelle="Statut" libelleVide="Tous les statuts" value={statut}
      options={Object.entries(statuts).map(([valeur, libelle]) => ({ valeur, libelle }))}
      onChange={(event) => { setStatut(event.target.value); setPage(1); }} />
    <BlocRequete {...requete} libelleChargement="Chargement des devis…">
      {({ items, total }) => (
        <>
          {items.length ? <table className="tableau"><thead><tr><th>Référence</th><th>Demandeur</th><th>Origine</th><th>Statut</th></tr></thead>
            <tbody>{items.map((devis) => <tr key={devis._id}>
              <th scope="row"><Link to={`${base}/${devis._id}`}>{devis.reference}</Link></th>
              <td>{devis.demandeur.entreprise || devis.demandeur.nom}</td>
              <td>{devis.origine === 'site' ? 'Site web' : 'Saisie'}</td>
              <td>{statuts[devis.statut]}</td>
            </tr>)}</tbody></table> : <p>Aucun devis.</p>}
          {total > 25 && <div className="formulaire__actions">
            <button className="bouton bouton--secondaire" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédent</button>
            <button className="bouton bouton--secondaire" disabled={page * 25 >= total} onClick={() => setPage(page + 1)}>Suivant</button>
          </div>}
        </>
      )}
    </BlocRequete>
  </section>;
}

export function DevisNouveauPage() {
  return <section><EnTetePage titre="Nouveau devis" retour={{ to: base, libelle: 'Retour aux devis' }} /><DevisEditeur /></section>;
}

export function DevisFichePage() {
  const { id = '' } = useParams();
  const requete = useRequete((signal) => devisService.consulter<Devis>(id, signal), [id]);
  return <section>
    <EnTetePage titre={requete.donnees?.reference ?? 'Devis'} retour={{ to: base, libelle: 'Retour aux devis' }} />
    <BlocRequete {...requete} libelleChargement="Chargement du devis…">
      {(devis) => <DevisEditeur key={devis._id} devis={devis} />}
    </BlocRequete>
  </section>;
}

function DevisEditeur({ devis: initial }: { devis?: Devis }) {
  const { profil } = useSession();
  const navigate = useNavigate();
  const produits = useProduitsReference(profil, 'commercialisation', true);
  const [devis, setDevis] = useState(initial);
  const [demandeur, setDemandeur] = useState<Devis['demandeur']>(initial?.demandeur ?? { nom: '' });
  const [lignes, setLignes] = useState<Ligne[]>(initial?.lignes ?? [{ produit_id: '', format_id: null, quantite: '1', prix_propose: null }]);
  const [statut, setStatut] = useState('');
  const [note, setNote] = useState('');
  const [client, setClient] = useState(initial?.client_id ?? '');
  const [erreur, setErreur] = useState('');
  const [travail, setTravail] = useState(false);
  const [message, setMessage] = useState('');
  const editable = devis?.statut !== 'converti' && possedePermission(profil, 'devis', 'saisie');
  const convertir = !!devis && !['converti', 'refuse', 'expire', 'abandonne'].includes(devis.statut) &&
    possedePermission(profil, 'devis', 'validation') && possedePermission(profil, 'commandes_clients', 'saisie');

  async function executer(operation: () => Promise<void>) {
    setTravail(true);
    setErreur('');
    setMessage('');
    try { await operation(); }
    catch (cause) { setErreur(messageErreur(cause)); }
    finally { setTravail(false); }
  }

  function enregistrer(event: FormEvent) {
    event.preventDefault();
    void executer(async () => {
      const corps = { demandeur, lignes: lignes.map((ligne) => ({
        produit_id: ligne.produit_id, ...(ligne.format_id ? { format_id: ligne.format_id } : {}),
        quantite: ligne.quantite.replace(',', '.'),
        ...(ligne.prix_propose ? { prix_propose: ligne.prix_propose.replace(',', '.') } : {}),
      })) };
      const resultat = devis ? await devisService.modifier<Devis>(devis._id, corps) : await devisService.creer<Devis>(corps);
      setDevis(resultat);
      setLignes(resultat.lignes);
      if (!devis) navigate(`${base}/${resultat._id}`, { replace: true });
      else setMessage('Devis enregistré.');
    });
  }
  function changerLigne(index: number, patch: Partial<Ligne>) {
    setLignes((avant) => avant.map((ligne, i) => i === index ? { ...ligne, ...patch } : ligne));
  }

  return <>
    {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
    {message && <Alerte ton="succes">{message}</Alerte>}
    {devis && <p>{statuts[devis.statut]} · {devis.montant_total ? formaterMontant(devis.montant_total) : 'Prix à définir'}</p>}
    <form className="formulaire" onSubmit={enregistrer}>
      <fieldset className="champ" disabled={!editable || travail}>
        <legend className="champ__libelle">Demandeur</legend>
        {([['nom', 'Nom'], ['entreprise', 'Entreprise'], ['telephone', 'Téléphone'], ['email', 'E-mail'],
          ['lieu_livraison', 'Lieu de livraison']] as const).map(([champ, libelle]) => (
          <ChampFormulaire key={champ} libelle={libelle} value={demandeur[champ] ?? ''} required={champ === 'nom'}
            onChange={(event) => setDemandeur((avant) => ({ ...avant, [champ]: event.target.value }))} />
        ))}
        {demandeur.message && <p>{demandeur.message}</p>}
      </fieldset>
      <fieldset className="champ" disabled={!editable || travail}>
        <legend className="champ__libelle">Produits</legend>
        {lignes.map((ligne, index) => {
          const produit = produits.find((element) => element._id === ligne.produit_id);
          const options = produits.filter((element) => element.actif || element._id === ligne.produit_id)
            .map((element) => ({ valeur: element._id, libelle: element.nom }));
          if (ligne.produit_id && !produit) options.push({ valeur: ligne.produit_id, libelle: ligne.nom_produit ?? 'Produit' });
          return <div className="champ" key={ligne.ligne_id ?? index}>
            <ChampSelection libelle="Produit" value={ligne.produit_id} required options={options}
              onChange={(event) => changerLigne(index, { produit_id: event.target.value, format_id: null })} />
            {!!produit?.formats?.length && <ChampSelection libelle="Format" value={ligne.format_id ?? ''}
              options={produit.formats.filter((format) => format.actif).map((format) => ({ valeur: format._id, libelle: format.libelle }))}
              onChange={(event) => changerLigne(index, { format_id: event.target.value || null })} />}
            <div className="formulaire__actions">
              <ChampFormulaire libelle="Quantité" value={ligne.quantite} required inputMode="decimal"
                onChange={(event) => changerLigne(index, { quantite: event.target.value })} />
              <ChampFormulaire libelle="Prix unitaire proposé" value={ligne.prix_propose ?? ''} inputMode="decimal"
                onChange={(event) => changerLigne(index, { prix_propose: event.target.value || null })} />
            </div>
            {editable && lignes.length > 1 && <button type="button" className="bouton bouton--secondaire" onClick={() => setLignes(lignes.filter((_, i) => i !== index))}>Retirer</button>}
          </div>;
        })}
        {editable && <button type="button" className="bouton bouton--secondaire" onClick={() => setLignes([...lignes, { produit_id: '', format_id: null, quantite: '1', prix_propose: null }])}>Ajouter un produit</button>}
      </fieldset>
      {editable && <button type="submit" className="bouton" disabled={travail}>Enregistrer le devis</button>}
    </form>
    {devis && <>
      {editable && !!transitions[devis.statut]?.length && <div className="formulaire__actions">
        <ChampSelection libelle="Nouveau statut" value={statut} options={transitions[devis.statut].map((valeur) => ({ valeur, libelle: statuts[valeur] }))}
          onChange={(event) => setStatut(event.target.value)} />
        <button className="bouton bouton--secondaire" disabled={travail || !statut} onClick={() => void executer(async () => {
          setDevis(await devisService.changerStatut<Devis>(devis._id, statut));
          setStatut('');
          setMessage('Statut mis à jour.');
        })}>Mettre à jour</button>
      </div>}
      <h2>Notes internes</h2>
      {devis.notes_internes.map((element, index) => <p key={index}>{formaterDate(element.date)} · {element.texte}</p>)}
      {editable && <form className="formulaire__actions" onSubmit={(event) => {
        event.preventDefault();
        void executer(async () => {
          setDevis(await devisService.ajouterNote<Devis>(devis._id, note));
          setNote('');
        });
      }}>
        <ChampFormulaire libelle="Note" value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} />
        <button className="bouton bouton--secondaire" disabled={travail || !note.trim()}>Ajouter la note</button>
      </form>}
      {convertir && <div className="formulaire__actions">
        <ChampSelection libelle="Client" value={client} libelleVide="Créer un client avec les coordonnées du devis"
          options={[...(devis.client_id ? [{ valeur: devis.client_id, libelle: 'Client associé' }] : []),
            ...(initial?.rapprochements ?? []).filter((element) => element._id !== devis.client_id).map((element) => ({ valeur: element._id, libelle: element.nom }))]}
          onChange={(event) => setClient(event.target.value)} />
        <button className="bouton" disabled={travail} onClick={() => void executer(async () => {
          const resultat = await devisService.convertir<{ devis: Devis; commande_id: string }>(devis._id, {
            ...(client ? { client_id: client } : { creer_client: true }),
          });
          setDevis(resultat.devis);
          navigate(`${cheminModule('commandes-clients')}/${resultat.commande_id}`);
        })}>Convertir en commande</button>
      </div>}
      {devis.commande_id && <Link to={`${cheminModule('commandes-clients')}/${devis.commande_id}`}>Voir la commande</Link>}
    </>}
  </>;
}
