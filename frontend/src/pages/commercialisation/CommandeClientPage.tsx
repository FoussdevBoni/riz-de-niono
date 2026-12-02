import { actionTransactionAutorisee, useActionListe } from '../../components/ActionsTransaction';
import { useState } from 'react';
import { Link, useParams } from 'react-router';

import { Alerte } from '../../components/Alerte';
import { BlocRequete } from '../../components/BlocRequete';
import { ChampFormulaire } from '../../components/ChampFormulaire';
import { DialogueAction } from '../../components/DialogueAction';
import { EnTetePage } from '../../components/EnTetePage';
import { FicheDonnees } from '../../components/FicheDonnees';
import { PastilleStatut } from '../../components/PastilleStatut';
import { useMessageNavigation } from '../../hooks/useMessageNavigation';
import { libelleReference } from '../../hooks/useOptionsReference';
import { useRequete } from '../../hooks/useRequete';
import { useSession } from '../../modules/authentification/hooks/useSession';
import { possedePermission } from '../../modules/authentification/utils/permissions';
import { optionsClients, useClientsReference } from '../../modules/commercialisation/clients/hooks/useClientsReference';
import { commandeClientService } from '../../modules/commercialisation/commandes-clients/services/commandeClientService';
import { STATUTS_COMMANDE } from '../../modules/commercialisation/commandes-clients/utils/statutCommande';
import { useProduitsReference } from '../../modules/produits/hooks/useProduitsReference';
import { messageStockInsuffisant } from '../../modules/stock/utils/messageStock';
import { messageErreur } from '../../utils/erreurs';
import { formaterDate, formaterMontant, formaterQuantite } from '../../utils/formatage';
import { cheminModule } from '../../navigation/menusNavigation';

const BASE = cheminModule('commandes-clients');

type Action = 'expedier' | 'livrer' | 'annuler';

const TEXTES: Record<Action, { titre: string; confirmer: string }> = {
  expedier: { titre: 'Passer la commande en expédition ?', confirmer: 'Marquer en expédition' },
  livrer: { titre: 'Livrer la commande ?', confirmer: 'Livrer' },
  annuler: { titre: 'Annuler la commande ?', confirmer: 'Annuler la commande' },
};

/**
 * /commercialisation/commandes-clients/:id : lignes et prix appliqués. En cours : Modifier (saisie),
 * Expédier ; en cours ou en expédition : Livrer et Annuler (validation). La livraison crée la vente validée
 * et sort le stock ; la fiche donne alors accès à la vente.
 */
export function CommandeClientPage() {
  const { id = '' } = useParams();
  const { profil } = useSession();
  const messageInitial = useMessageNavigation();
  const [message, setMessage] = useState(messageInitial);
  const actionListe = useActionListe<Action>(['expedier', 'livrer', 'annuler']);
  const [action, setAction] = useState<Action | null>(actionListe);
  const [partielle, setPartielle] = useState(false);
  const [quantites, setQuantites] = useState<Record<string, string>>({});
  const [cleLivraison, setCleLivraison] = useState(() => crypto.randomUUID());
  const [reliquat, setReliquat] = useState(false);
  const [livraisonAAnnuler, setLivraisonAAnnuler] = useState('');
  const [reservation, setReservation] = useState(false);
  const [erreur, setErreur] = useState('');
  const requete = useRequete((signal) => commandeClientService.consulter(id, signal), [id]);
  const clients = optionsClients(useClientsReference(profil));
  const produits = useProduitsReference(profil, 'commercialisation', true);
  const commande = requete.donnees;
  const peutValider = possedePermission(profil, 'commandes_clients', 'validation');
  const modifiable = commande?.statut === 'en_cours' || commande?.statut === 'en_expedition';
  const ouverte = modifiable || commande?.statut === 'partiellement_livree';
  const produit = (produitId: string) => produits.find((element) => element._id === produitId);

  async function confirmer(choix: Action, motif: string) {
    try {
      if (choix === 'expedier') await commandeClientService.expedier(id);
      else if (choix === 'livrer') {
        const lignes = partielle ? Object.entries(quantites).flatMap(([ligne_id, valeur]) => {
          const quantite = valeur.trim().replace(',', '.');
          return quantite && Number(quantite) !== 0 ? [{ ligne_id, quantite }] : [];
        }) : undefined;
        if (lignes && !lignes.length) throw new Error('Indiquez au moins une quantité à livrer.');
        await commandeClientService.livrer(id, cleLivraison, lignes);
        setPartielle(false);
        setQuantites({});
        setCleLivraison(crypto.randomUUID());
      }
      else await commandeClientService.annuler(id, motif);
    } catch (cause) {
      const stock = messageStockInsuffisant(cause, produits, 'La commande n’a pas changé.');
      if (stock) throw new Error(stock.message);
      throw cause;
    }
    setAction(null);
    setMessage(
      choix === 'expedier'
        ? 'Commande en expédition.'
        : choix === 'livrer'
          ? 'Livraison enregistrée. La vente et le stock sont à jour.'
          : 'Commande annulée.',
    );
    requete.recharger();
  }

  return (
    <section>
      <EnTetePage
        retour={{ to: BASE, libelle: 'Retour aux commandes' }}
        titre={commande ? `Commande · ${libelleReference(clients, commande.client_id, 'Nom du client indisponible')}` : 'Commande client'}
        sousTitre={commande ? formaterDate(commande.date_commande) : undefined}
        actions={
          commande && (
            <>
              {commande.vente_id && (
                <Link to={`${cheminModule('ventes')}/${commande.vente_id}`} className="bouton">
                  Voir la vente
                </Link>
              )}
              {modifiable && possedePermission(profil, 'commandes_clients', 'saisie') && (
                <Link to={`${BASE}/${id}/modifier`} className="bouton bouton--secondaire">
                  Modifier
                </Link>
              )}
              {commande.statut === 'en_cours' && peutValider && (
                <button type="button" className="bouton bouton--secondaire" onClick={() => setAction('expedier')}>
                  Expédier
                </button>
              )}
              {ouverte && possedePermission(profil, 'encaissements', 'saisie') && (
                <Link className="bouton bouton--secondaire" to={`${cheminModule('encaissements')}/nouveau?commande_id=${id}`}>Recevoir une avance</Link>
              )}
              {ouverte && peutValider && (
                <button type="button" className="bouton" onClick={() => setAction('livrer')}>
                  Livrer
                </button>
              )}
              {ouverte && possedePermission(profil, 'commandes_clients', 'saisie') && (
                <button type="button" className="bouton bouton--secondaire" disabled={reservation} onClick={async () => {
                  setReservation(true);
                  setErreur('');
                  try {
                    await commandeClientService.reserver(id);
                    requete.recharger();
                  } catch (cause) {
                    setErreur(messageErreur(cause));
                  } finally { setReservation(false); }
                }}>Réserver le stock disponible</button>
              )}
              {commande.statut === 'partiellement_livree' && peutValider && (
                <button type="button" className="bouton bouton--secondaire" onClick={() => setReliquat(true)}>Annuler le reste à livrer</button>
              )}
              {modifiable && peutValider && (
                <button type="button" className="bouton bouton--danger" onClick={() => setAction('annuler')}>
                  Annuler
                </button>
              )}
            </>
          )
        }
      />
      {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
      {message && <Alerte ton="succes">{message}</Alerte>}
      <BlocRequete {...requete} cartes={0} libelleChargement="Chargement de la commande…">
        {(fiche) => (
          <>
            <div className="page-etroite">
              <FicheDonnees
                lignes={[
                  ['Statut', <PastilleStatut key="statut" {...STATUTS_COMMANDE[fiche.statut]} />],
                  [
                    'Client',
                    <Link key="client" to={`${cheminModule('clients')}/${fiche.client_id}`}>
                      {libelleReference(clients, fiche.client_id, 'Nom du client indisponible')}
                    </Link>,
                  ],
                  ['Référence', fiche.reference],
                  ['Date', formaterDate(fiche.date_commande)],
                  ['Livraison prévue le', fiche.date_livraison_prevue ? formaterDate(fiche.date_livraison_prevue) : null],
                  ['Lieu de livraison', fiche.lieu_livraison],
                  ['Montant', formaterMontant(fiche.montant_total)],
                  ['Argent reçu', formaterMontant(fiche.paiements.recu)],
                  ['Avance disponible', formaterMontant(fiche.paiements.non_affecte)],
                  ['Reste à payer sur les livraisons', formaterMontant(fiche.reste_a_payer)],
                  ['Expédiée le', fiche.expediee_at ? formaterDate(fiche.expediee_at) : null],
                  ['Livrée le', fiche.livree_at ? formaterDate(fiche.livree_at) : null],
                  ['Vente (ancienne commande)', fiche.vente_id && !fiche.livraisons.length ? <Link key="vente" to={`${cheminModule('ventes')}/${fiche.vente_id}`}>Ouvrir la vente créée</Link> : null],
                  ['Annulée le', fiche.annulee_at ? formaterDate(fiche.annulee_at) : null],
                  ['Motif d’annulation', fiche.motif_annulation],
                  ['Note', fiche.note],
                ]}
              />
            </div>
            <div className="section-fiche panneau">
              <h2 className="panneau__titre">Lignes</h2>
              <table className="tableau">
                <thead>
                  <tr>
                    <th scope="col">Produit</th>
                    <th scope="col" className="nombre">Quantité</th>
                    <th scope="col" className="nombre">Réservé</th>
                    <th scope="col" className="nombre">Livré</th>
                    <th scope="col" className="nombre">Reste à livrer</th>
                    <th scope="col" className="nombre">Prix appliqué</th>
                    <th scope="col" className="nombre">Montant</th>
                  </tr>
                </thead>
                <tbody>
                  {fiche.lignes.map((ligne) => (
                    <tr key={ligne.ligne_id}>
                      <th scope="row">{produit(ligne.produit_id)?.nom ?? ligne.produit_nom ?? 'Produit hors catalogue'}</th>
                      <td className="nombre">{formaterQuantite(ligne.quantite, produit(ligne.produit_id)?.formats?.find((format) => format._id === ligne.format_id)?.libelle)}</td>
                      <td className="nombre">{ligne.quantite_reservee}</td>
                      <td className="nombre">{ligne.quantite_livree}</td>
                      <td className="nombre">{ligne.quantite_restante}</td>
                      <td className="nombre">{formaterMontant(ligne.prix_unitaire)}</td>
                      <td className="nombre">{formaterMontant(ligne.montant)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" colSpan={6}>
                      Total
                    </th>
                    <td className="nombre">{formaterMontant(fiche.montant_total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            {!!fiche.livraisons.length && <div className="section-fiche panneau">
              <h2 className="panneau__titre">Livraisons</h2>
              <ul>{fiche.livraisons.map((livraison) => <li key={livraison._id}>
                {livraison.reference} · {formaterDate(livraison.date_livraison)} · {formaterMontant(livraison.montant)}
                {livraison.statut === 'annulee' ? ' · Annulée' : <>
                  {' '}<Link to={`${cheminModule('ventes')}/${livraison.vente_id}`}>Voir la vente</Link>
                  {peutValider && <button type="button" className="bouton bouton--secondaire bouton--petit" onClick={() => setLivraisonAAnnuler(livraison._id)}>Annuler la livraison</button>}
                </>}
              </li>)}</ul>
            </div>}
          </>
        )}
      </BlocRequete>
      {reliquat && <DialogueAction titre="Annuler le reste à livrer ?" libelleConfirmer="Annuler le reliquat" motif danger
        onFermer={() => setReliquat(false)} onConfirmer={async (motif) => {
          try { await commandeClientService.annulerReliquat(id, motif); }
          catch (cause) { throw new Error(messageErreur(cause)); }
          setReliquat(false);
          requete.recharger();
        }}>
        <p>Les articles réservés pour le reliquat sont libérés. Les livraisons enregistrées sont conservées.</p>
      </DialogueAction>}
      {livraisonAAnnuler && <DialogueAction titre="Annuler cette livraison ?" libelleConfirmer="Annuler la livraison" motif danger
        onFermer={() => setLivraisonAAnnuler('')} onConfirmer={async (motif) => {
          try { await commandeClientService.annulerLivraison(livraisonAAnnuler, motif); }
          catch (cause) { throw new Error(messageErreur(cause)); }
          setLivraisonAAnnuler('');
          requete.recharger();
        }} />}
      {action && commande && actionTransactionAutorisee(action, peutValider, 'commandes', commande) && (
        <DialogueAction
          titre={TEXTES[action].titre}
          libelleConfirmer={TEXTES[action].confirmer}
          danger={action === 'annuler'}
          motif={action === 'annuler' ? 'facultatif' : false}
          onFermer={() => setAction(null)}
          onConfirmer={(motif) => confirmer(action, motif)}
        >
          <p>
            {action === 'expedier'
              ? 'La commande reste modifiable jusqu’à sa première livraison.'
              : action === 'livrer'
                ? 'Une vente validée sera créée avec ces lignes et ces prix, et les produits sortiront du stock.'
                : 'Une commande annulée ne se livre plus. Après une livraison, utilisez les retours clients.'}
          </p>
          {action === 'livrer' && <>
            <label className="champ-cases__option">
              <input type="checkbox" checked={partielle} onChange={(event) => setPartielle(event.target.checked)} />
              <span>Saisir une livraison partielle</span>
            </label>
            {partielle && commande.lignes.filter((ligne) => Number(ligne.quantite_restante) > 0).map((ligne) => (
              <ChampFormulaire key={ligne.ligne_id} libelle={`À livrer · ${ligne.produit_nom ?? produit(ligne.produit_id)?.nom ?? 'Produit'} (${ligne.quantite_restante} restantes)`}
                inputMode="decimal" value={quantites[ligne.ligne_id] ?? ''}
                onChange={(event) => setQuantites((avant) => ({ ...avant, [ligne.ligne_id]: event.target.value }))} />
            ))}
          </>}
        </DialogueAction>
      )}
    </section>
  );
}
