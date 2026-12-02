import { useState } from 'react';
import { Link, useParams } from 'react-router';

import { clientHttp, type PageResultats } from '../../api/clientHttp';
import { Alerte } from '../../components/Alerte';
import { BlocRequete } from '../../components/BlocRequete';
import { ChampFormulaire } from '../../components/ChampFormulaire';
import { ChampSelection } from '../../components/ChampSelection';
import { DialogueAction } from '../../components/DialogueAction';
import { EnTetePage } from '../../components/EnTetePage';
import { useRequete } from '../../hooks/useRequete';
import { useSession } from '../../modules/authentification/hooks/useSession';
import { possedePermission } from '../../modules/authentification/utils/permissions';
import { optionsClients, useClientsReference } from '../../modules/commercialisation/clients/hooks/useClientsReference';
import { OPTIONS_MODES } from '../../modules/reglements-fournisseurs/utils/libellesReglements';
import { useVentesValidees } from '../../modules/ventes/hooks/useVentes';
import { messageErreur } from '../../utils/erreurs';
import { formaterDate, formaterMontant } from '../../utils/formatage';

const base = '/commercialisation/avoirs';
const statuts: Record<string, string> = { actif: 'Disponible', solde: 'Soldé', annule: 'Annulé' };
interface Avoir {
  _id: string;
  reference: string;
  client_id: string;
  date: string;
  motif: string | null;
  montant_initial: string;
  solde: string;
  statut: string;
  utilisations: { utilisation_id: string; vente_id: string; montant: string; date: string; annulee: boolean }[];
  remboursements: { remboursement_id: string; montant: string; mode: string; date: string; annulee: boolean }[];
}

export function AvoirsPage() {
  const { profil } = useSession();
  const clients = optionsClients(useClientsReference(profil));
  const [client, setClient] = useState('');
  const [creation, setCreation] = useState(false);
  const [clientCreation, setClientCreation] = useState('');
  const [montant, setMontant] = useState('');
  const requete = useRequete((signal) => clientHttp.get<PageResultats<Avoir>>('/avoirs', {
    client_id: client || undefined, taille_page: 100,
  }, signal), [client]);
  return <section>
    <EnTetePage titre="Avoirs clients" actions={possedePermission(profil, 'avoirs', 'validation') && (
      <button type="button" className="bouton" onClick={() => setCreation(true)}>Nouvel avoir</button>
    )} />
    <ChampSelection libelle="Client" libelleVide="Tous les clients" options={clients} value={client} onChange={(event) => setClient(event.target.value)} />
    <BlocRequete {...requete} libelleChargement="Chargement des avoirs…">
      {({ items }) => items.length ? <table className="tableau"><thead><tr><th>Référence</th><th>Client</th><th>Solde</th><th>Statut</th></tr></thead>
        <tbody>{items.map((avoir) => <tr key={avoir._id}>
          <th scope="row"><Link to={`${base}/${avoir._id}`}>{avoir.reference}</Link></th>
          <td>{clients.find((element) => element.valeur === avoir.client_id)?.libelle ?? 'Client'}</td>
          <td>{formaterMontant(avoir.solde)}</td><td>{statuts[avoir.statut]}</td>
        </tr>)}</tbody></table> : <p>Aucun avoir.</p>}
    </BlocRequete>
    {creation && <DialogueAction titre="Créer un avoir client" libelleConfirmer="Créer l’avoir" motif
      onFermer={() => setCreation(false)} onConfirmer={async (motif) => {
        try { await clientHttp.post('/avoirs', { client_id: clientCreation, montant: montant.replace(',', '.'), motif }); }
        catch (cause) { throw new Error(messageErreur(cause)); }
        setCreation(false); setMontant(''); requete.recharger();
      }}>
      <ChampSelection libelle="Client" options={clients} value={clientCreation} onChange={(event) => setClientCreation(event.target.value)} />
      <ChampFormulaire libelle="Montant (FCFA)" inputMode="decimal" value={montant} onChange={(event) => setMontant(event.target.value)} />
    </DialogueAction>}
  </section>;
}

export function AvoirPage() {
  const { id = '' } = useParams();
  const { profil } = useSession();
  const requete = useRequete((signal) => clientHttp.get<Avoir>(`/avoirs/${id}`, undefined, signal), [id]);
  const ventes = useVentesValidees(profil, 'commercialisation');
  const [action, setAction] = useState<'utiliser' | 'rembourser' | 'annuler' | null>(null);
  const [mouvement, setMouvement] = useState('');
  const [vente, setVente] = useState('');
  const [montant, setMontant] = useState('');
  const [mode, setMode] = useState('especes');
  const [message, setMessage] = useState('');
  const peutValider = possedePermission(profil, 'avoirs', 'validation');
  const fiche = requete.donnees;
  async function enregistrer(motif: string) {
    const url = `/avoirs/${id}`;
    try {
      if (action === 'utiliser') await clientHttp.post(`${url}/utilisations`, { vente_id: vente, montant: montant.replace(',', '.') });
      else if (action === 'rembourser') await clientHttp.post(`${url}/remboursements`, { mode, montant: montant.replace(',', '.') });
      else if (mouvement) await clientHttp.post(`${url}/mouvements/${mouvement}/annulation`);
      else await clientHttp.post(`${url}/annulation`, { motif });
    } catch (cause) { throw new Error(messageErreur(cause)); }
    setAction(null); setMouvement(''); setMontant(''); setMessage('Avoir mis à jour.'); requete.recharger();
  }
  return <section>
    <EnTetePage titre={fiche?.reference ?? 'Avoir client'} retour={{ to: base, libelle: 'Retour aux avoirs' }} />
    {message && <Alerte ton="succes">{message}</Alerte>}
    <BlocRequete {...requete} libelleChargement="Chargement de l’avoir…">
      {(avoir) => <>
        <p>{formaterDate(avoir.date)} · {statuts[avoir.statut]} · Solde {formaterMontant(avoir.solde)} sur {formaterMontant(avoir.montant_initial)}</p>
        {avoir.motif && <p>{avoir.motif}</p>}
        <Link to={`/commercialisation/clients/${avoir.client_id}`}>Voir le client</Link>
        <div className="formulaire__actions">
          {avoir.statut === 'actif' && possedePermission(profil, 'avoirs', 'saisie') && <button className="bouton" onClick={() => setAction('utiliser')}>Utiliser sur une vente</button>}
          {avoir.statut === 'actif' && peutValider && <button className="bouton bouton--secondaire" onClick={() => setAction('rembourser')}>Rembourser</button>}
          {avoir.statut !== 'annule' && peutValider && <button className="bouton bouton--danger" onClick={() => setAction('annuler')}>Annuler l’avoir</button>}
        </div>
        <h2>Historique</h2>
        <ul>
          {avoir.utilisations.map((u) => <li key={u.utilisation_id}>
            {formaterDate(u.date)} · {formaterMontant(u.montant)} · <Link to={`/commercialisation/ventes/${u.vente_id}`}>Vente</Link>
            {u.annulee ? ' · Annulée' : peutValider && <button className="bouton bouton--secondaire bouton--petit" onClick={() => { setMouvement(u.utilisation_id); setAction('annuler'); }}>Annuler l’utilisation</button>}
          </li>)}
          {avoir.remboursements.map((r) => <li key={r.remboursement_id}>
            {formaterDate(r.date)} · Remboursement de {formaterMontant(r.montant)}
            {r.annulee ? ' · Annulé' : peutValider && <button className="bouton bouton--secondaire bouton--petit" onClick={() => { setMouvement(r.remboursement_id); setAction('annuler'); }}>Annuler le remboursement</button>}
          </li>)}
        </ul>
      </>}
    </BlocRequete>
    {action && <DialogueAction titre={action === 'utiliser' ? 'Utiliser l’avoir' : action === 'rembourser' ? 'Rembourser l’avoir' : mouvement ? 'Annuler ce mouvement ?' : 'Annuler l’avoir ?'}
      libelleConfirmer={action === 'annuler' ? 'Confirmer l’annulation' : 'Enregistrer'} danger={action === 'annuler'}
      motif={action === 'annuler' && !mouvement}
      onFermer={() => { setAction(null); setMouvement(''); }} onConfirmer={enregistrer}>
      {action === 'utiliser' && <ChampSelection libelle="Vente" value={vente} onChange={(event) => setVente(event.target.value)}
        options={ventes.filter((element) => element.client_id === fiche?.client_id && Number(element.solde) > 0)
          .map((element) => ({ valeur: element._id, libelle: `${formaterDate(element.date_vente)} · ${formaterMontant(element.solde)} dus` }))} />}
      {action === 'rembourser' && <ChampSelection libelle="Mode de remboursement" options={OPTIONS_MODES} value={mode} onChange={(event) => setMode(event.target.value)} />}
      {action !== 'annuler' && <ChampFormulaire libelle="Montant (FCFA)" inputMode="decimal" value={montant} onChange={(event) => setMontant(event.target.value)} />}
    </DialogueAction>}
  </section>;
}
