import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';

import { Alerte } from '../../../components/Alerte';
import { BlocPaiement, montantPaye, paiementInitial, type SaisiePaiement } from '../../../components/BlocPaiement';
import { ChampFormulaire } from '../../../components/ChampFormulaire';
import { ChampSelection } from '../../../components/ChampSelection';
import { useChampBrouillon } from '../../../hooks/useChampBrouillon';
import { useEnvoiFormulaire } from '../../../hooks/useEnvoiFormulaire';
import { formaterMontant } from '../../../utils/formatage';
import { dateVersSaisie, decimalSaisi, decimalVersSaisie } from '../../../utils/saisie';
import { avoirService } from '../../commercialisation/avoirs/services/avoirService';
import { SelecteurClient, type NouveauClient } from '../../commercialisation/clients/components/SelecteurClient';
import type { Client } from '../../commercialisation/clients/types/clientTypes';
import type { Produit } from '../../produits/types/produitTypes';
import type { StockProduit } from '../../stock/types/stockTypes';
import { messageStockInsuffisant } from '../../stock/utils/messageStock';
import type { ActiviteVente, DonneesVente, Vente } from '../types/venteTypes';
import { LignesVenteSaisie, lignesPourApi, nouvelleLigneVente, totalLignes, type LigneSaisieVente } from './LignesVenteSaisie';

export type ModeEnregistrementVente = 'rapide' | 'brouillon' | 'valider';

export interface EnregistrementVente {
  mode: ModeEnregistrementVente;
  vente: DonneesVente;
  nouveau_client: NouveauClient | null;
  paiement: { montant: string; mode: string; reference: string | null } | null;
  avoir: { avoir_id: string; montant: string } | null;
}

interface AvoirDisponible {
  _id: string;
  reference: string;
  solde: string;
}

/**
 * « Une saisie pour une vente » (CDC §03) : client choisi ou créé, produits par format, prix proposés et
 * modifiables, sacs préparés au besoin, paiement total, partiel ou plus tard, avoir du client.
 * « Enregistrer la vente » enregistre tout en une fois ; le brouillon reste possible.
 */
export function VenteFormulaire({
  vente,
  activite,
  activites,
  clients,
  produits,
  stocks,
  clientInitial,
  peutValider,
  peutEncaisser,
  peutCreerClient,
  peutMettreEnSacs,
  retour,
  onEnregistrer,
}: {
  vente?: Vente;
  activite: ActiviteVente;
  /** Activités de vente proposées (production, commercialisation) quand l'utilisateur en a plusieurs. */
  activites?: ActiviteVente[];
  clients: Client[];
  produits: Produit[];
  stocks: Map<string, StockProduit>;
  clientInitial?: string;
  peutValider: boolean;
  peutEncaisser: boolean;
  peutCreerClient: boolean;
  peutMettreEnSacs: boolean;
  retour: string;
  onEnregistrer: (enregistrement: EnregistrementVente) => Promise<void>;
}) {
  const [clientId, setClientId] = useChampBrouillon('clientId', vente?.client_id ?? clientInitial ?? '');
  const [nouveauClient, setNouveauClient] = useChampBrouillon<NouveauClient | null>('nouveauClient', null);
  const [activiteChoisie, setActivite] = useChampBrouillon<ActiviteVente>('activite', vente?.activite ?? activite);
  const [date, setDate] = useChampBrouillon('date', dateVersSaisie(vente?.date_vente) || new Date().toISOString().slice(0, 10));
  const [lignes, setLignes] = useChampBrouillon<LigneSaisieVente[]>('lignes', () =>
    vente
      ? vente.lignes.map((ligne) =>
          nouvelleLigneVente({ produitId: ligne.produit_id, formatId: ligne.format_id ?? '', quantite: decimalVersSaisie(ligne.quantite), prix: decimalVersSaisie(ligne.prix_unitaire) }),
        )
      : [nouvelleLigneVente()],
  );
  const [paiement, setPaiement] = useChampBrouillon<SaisiePaiement>('paiement', () => paiementInitial(peutEncaisser ? 'total' : 'plus_tard'));
  const [avoirId, setAvoirId] = useState('');
  const [montantAvoir, setMontantAvoir] = useState('');
  const [avoirs, setAvoirs] = useState<AvoirDisponible[]>([]);
  const { envoi, executer, erreurChamp, erreurGenerale } = useEnvoiFormulaire();
  const rapide = !vente && peutValider;

  useEffect(() => {
    setAvoirs([]);
    setAvoirId('');
    if (!rapide || !clientId) return;
    const controle = new AbortController();
    avoirService
      .lister<AvoirDisponible>({ client_id: clientId, actifs: true, taille_page: 20 }, controle.signal)
      .then((page) => setAvoirs(page.items.filter((avoir) => Number(avoir.solde) > 0)))
      .catch(() => setAvoirs([]));
    return () => controle.abort();
  }, [clientId, rapide]);

  const total = totalLignes(lignes, produits);
  const avoir = avoirs.find((element) => element._id === avoirId);
  const partAvoir = avoir ? Math.min(Number(decimalSaisi(montantAvoir) ?? avoir.solde), Number(avoir.solde), total) : 0;

  function soumettre(evenement: FormEvent<HTMLFormElement>) {
    evenement.preventDefault();
    const action = ((evenement.nativeEvent as SubmitEvent).submitter?.getAttribute('data-action') ?? 'brouillon') as ModeEnregistrementVente;
    const montant = action === 'rapide' && peutEncaisser ? montantPaye(paiement, Math.max(0, total - partAvoir)) : null;
    void executer(() =>
      onEnregistrer({
        mode: action,
        vente: { client_id: clientId, activite: activiteChoisie, date_vente: date, lignes: lignesPourApi(lignes, action === 'rapide') },
        nouveau_client: nouveauClient,
        paiement: montant ? { montant, mode: paiement.mode, reference: paiement.reference || null } : null,
        avoir: action === 'rapide' && avoir && partAvoir > 0 ? { avoir_id: avoir._id, montant: String(partAvoir) } : null,
      }).catch((cause: unknown) => {
        const stock = messageStockInsuffisant(cause, produits, action === 'brouillon' ? '' : 'La vente n’est pas enregistrée.');
        if (!stock) throw cause;
        const index = lignes.findIndex((ligne) => ligne.produitId === stock.produitId);
        throw { code: 'stock_insuffisant', message: stock.message, details: { champ: index >= 0 ? `lignes[${index}].quantite` : undefined } };
      }),
    );
  }

  const champs = [
    'client_id',
    'activite',
    'date_vente',
    'lignes',
    'paiement.montant',
    ...lignes.flatMap((_, i) => ['produit_id', 'format_id', 'quantite', 'prix_unitaire'].map((nom) => `lignes[${i}].${nom}`)),
  ];
  const generale = erreurGenerale(champs);
  const clientRenseigne = Boolean(clientId || nouveauClient?.nom.trim());
  const complet = Boolean(clientRenseigne && date && lignes.length > 0 && lignes.every((ligne) => ligne.produitId && ligne.quantite.trim()));
  return (
    <form className="formulaire formulaire--carte" onSubmit={soumettre} noValidate>
      {generale && <Alerte ton="erreur">{generale}</Alerte>}
      <div className="grille-champs">
        <SelecteurClient
          clients={clients}
          clientId={clientId}
          onClient={setClientId}
          nouveau={vente ? null : nouveauClient}
          onNouveau={setNouveauClient}
          peutCreer={peutCreerClient && !vente}
          erreur={erreurChamp('client_id')}
        />
        <ChampFormulaire libelle="Date de la vente" type="date" required value={date} onChange={(evenement) => setDate(evenement.target.value)} erreur={erreurChamp('date_vente')} />
        {!vente && activites && activites.length > 1 && (
          <ChampSelection
            libelle="Activité"
            options={activites.map((code) => ({ valeur: code, libelle: code === 'production' ? 'Production (vente directe de récolte)' : 'Commercialisation' }))}
            value={activiteChoisie}
            onChange={(evenement) => setActivite(evenement.target.value as ActiviteVente)}
          />
        )}
      </div>
      <LignesVenteSaisie lignes={lignes} onChange={setLignes} produits={produits} stocks={stocks} erreurChamp={erreurChamp} miseEnSacsPossible={rapide && peutMettreEnSacs} />
      {rapide && avoirs.length > 0 && (
        <fieldset className="champ champ-cases">
          <legend className="champ__libelle">Avoir du client</legend>
          <div className="grille-champs">
            <ChampSelection
              libelle="Utiliser un avoir"
              libelleVide="Ne pas utiliser d’avoir"
              options={avoirs.map((element) => ({ valeur: element._id, libelle: `${element.reference} · reste ${formaterMontant(element.solde)}` }))}
              value={avoirId}
              onChange={(evenement) => setAvoirId(evenement.target.value)}
            />
            {avoir && (
              <ChampFormulaire libelle="Montant utilisé (FCFA)" inputMode="decimal" value={montantAvoir} placeholder={String(Math.min(Number(avoir.solde), total))} onChange={(e) => setMontantAvoir(e.target.value)} />
            )}
          </div>
        </fieldset>
      )}
      {rapide && peutEncaisser && <BlocPaiement saisie={paiement} onChange={setPaiement} total={total} deja={partAvoir} erreurChamp={erreurChamp} />}
      <div className="formulaire__actions">
        <Link to={retour} className="bouton bouton--secondaire">
          Annuler
        </Link>
        <button type="submit" data-action="brouillon" className={peutValider ? 'bouton bouton--secondaire' : 'bouton'} disabled={envoi || !complet}>
          {envoi ? 'Enregistrement…' : 'Enregistrer le brouillon'}
        </button>
        {peutValider && (
          <button type="submit" data-action={rapide ? 'rapide' : 'valider'} className="bouton" disabled={envoi || !complet}>
            {rapide ? 'Enregistrer la vente' : 'Enregistrer et valider'}
          </button>
        )}
      </div>
    </form>
  );
}
