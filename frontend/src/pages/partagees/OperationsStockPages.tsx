import { useState, type FormEvent } from 'react';

import { clientHttp, type PageResultats } from '../../api/clientHttp';
import { Alerte } from '../../components/Alerte';
import { BlocRequete } from '../../components/BlocRequete';
import { ChampFormulaire } from '../../components/ChampFormulaire';
import { ChampSelection } from '../../components/ChampSelection';
import { DialogueAction } from '../../components/DialogueAction';
import { EnTetePage } from '../../components/EnTetePage';
import { useActiviteCourante } from '../../hooks/useActiviteCourante';
import { useRequete } from '../../hooks/useRequete';
import { useSession } from '../../modules/authentification/hooks/useSession';
import { possedePermission } from '../../modules/authentification/utils/permissions';
import { useProduitsReference } from '../../modules/produits/hooks/useProduitsReference';
import { messageErreur } from '../../utils/erreurs';
import { formaterDate } from '../../utils/formatage';

interface Compatibilite {
  _id: string;
  reference: string;
  date: string;
  produit_id?: string;
  produit_nom?: string;
  statut?: string;
  source?: { quantite: string };
  lignes?: { produit_id: string; quantite: string }[];
}
interface Ligne {
  cle: string;
  produit: string;
  format: string;
  quantite: string;
  cout: string;
}
const nouvelleLigne = (): Ligne => ({ cle: crypto.randomUUID(), produit: '', format: '', quantite: '', cout: '' });

export function StocksInitiauxPage() {
  return <OperationsStock initial />;
}

export function ConditionnementsPage() {
  return <OperationsStock />;
}

function OperationsStock({ initial = false }: { initial?: boolean }) {
  const { profil } = useSession();
  const activite = useActiviteCourante();
  const produits = useProduitsReference(profil, activite, true).filter((produit) => produit.stockable && produit.actif);
  const endpoint = initial ? '/stock/initial' : '/stock/conditionnements';
  const peutSaisir = initial ? possedePermission(profil, 'stock', 'validation') : possedePermission(profil, 'conditionnements', 'saisie');
  const peutAnnuler = !initial && possedePermission(profil, 'conditionnements', 'validation');
  const requete = useRequete((signal) => clientHttp.get<PageResultats<Compatibilite>>(endpoint, { taille_page: 50 }, signal), [endpoint]);
  const [edition, setEdition] = useState(false);
  const [produit, setProduit] = useState('');
  const [source, setSource] = useState('');
  const [quantiteSource, setQuantiteSource] = useState('');
  const [lignes, setLignes] = useState<Ligne[]>(() => [nouvelleLigne()]);
  const [perte, setPerte] = useState('');
  const [motifPerte, setMotifPerte] = useState('');
  const [frais, setFrais] = useState('');
  const [note, setNote] = useState('');
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState('');
  const [travail, setTravail] = useState(false);
  const [cle, setCle] = useState(() => crypto.randomUUID());
  const [aAnnuler, setAAnnuler] = useState('');
  const optionsProduits = produits.map((article) => ({ valeur: article._id, libelle: article.nom }));
  const article = produits.find((element) => element._id === produit);
  const optionsFormats = (id: string) => (produits.find((element) => element._id === id)?.formats ?? [])
    .filter((format) => format.actif).map((format) => ({ valeur: format._id, libelle: format.libelle }));
  const quantite = (valeur: string) => valeur.trim().replace(',', '.');

  function maj(index: number, changement: Partial<Ligne>) {
    setLignes((avant) => avant.map((ligne, i) => i === index ? { ...ligne, ...changement } : ligne));
  }

  async function enregistrer(event: FormEvent) {
    event.preventDefault();
    setTravail(true);
    setErreur('');
    setMessage('');
    try {
      const corps = initial
        ? { note, lignes: lignes.map((ligne) => ({
            produit_id: ligne.produit, ...(ligne.format ? { format_id: ligne.format } : {}),
            quantite: quantite(ligne.quantite), ...(ligne.cout.trim() ? { cout_unitaire: quantite(ligne.cout) } : {}),
          })) }
        : {
            produit_id: produit, source: { format_id: source, quantite: quantite(quantiteSource) },
            destinations: lignes.map((ligne) => ({ format_id: ligne.format, quantite: quantite(ligne.quantite) })),
            ...(perte.trim() ? { perte_base: quantite(perte), motif_perte: motifPerte } : {}),
            ...(frais.trim() ? { frais: quantite(frais) } : {}), note,
          };
      await clientHttp.post(endpoint, corps, { 'Idempotency-Key': cle });
      setEdition(false);
      setCle(crypto.randomUUID());
      setProduit('');
      setSource('');
      setQuantiteSource('');
      setLignes([nouvelleLigne()]);
      setPerte('');
      setMotifPerte('');
      setFrais('');
      setNote('');
      setMessage(initial ? 'Stock initial enregistré.' : 'Conditionnement enregistré.');
      requete.recharger();
    } catch (cause) { setErreur(messageErreur(cause)); }
    finally { setTravail(false); }
  }

  return <section>
    <EnTetePage titre={initial ? 'Stocks initiaux' : 'Conditionnements'} actions={peutSaisir && (
      <button type="button" className="bouton" onClick={() => setEdition(!edition)}>{edition ? 'Fermer' : initial ? 'Saisir le stock initial' : 'Nouveau conditionnement'}</button>
    )} />
    {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
    {message && <Alerte ton="succes">{message}</Alerte>}
    {edition && <form className="formulaire" onSubmit={(event) => void enregistrer(event)}>
      {!initial && <>
        <ChampSelection libelle="Produit" value={produit} required options={optionsProduits} onChange={(event) => {
          setProduit(event.target.value); setSource(''); setLignes([nouvelleLigne()]);
        }} />
        <ChampSelection libelle="Format de départ" value={source} required options={optionsFormats(produit)} onChange={(event) => setSource(event.target.value)} />
        <ChampFormulaire libelle="Quantité de départ" inputMode="decimal" value={quantiteSource} required onChange={(event) => setQuantiteSource(event.target.value)} />
      </>}
      <fieldset className="champ">
        <legend className="champ__libelle">{initial ? 'Articles en stock' : 'Formats obtenus'}</legend>
        {lignes.map((ligne, index) => <div key={ligne.cle} className="champ">
          {initial && <ChampSelection libelle="Produit" value={ligne.produit} required options={optionsProduits}
            onChange={(event) => maj(index, { produit: event.target.value, format: '' })} />}
          <ChampSelection libelle={initial ? 'Format' : 'Format obtenu'} value={ligne.format} required={!initial}
            libelleVide={initial ? 'Format d’origine' : 'Choisir…'} options={optionsFormats(initial ? ligne.produit : produit).filter((format) => initial || format.valeur !== source)}
            onChange={(event) => maj(index, { format: event.target.value })} />
          <ChampFormulaire libelle="Quantité" inputMode="decimal" value={ligne.quantite} required onChange={(event) => maj(index, { quantite: event.target.value })} />
          {initial && <ChampFormulaire libelle="Coût unitaire (FCFA)" inputMode="decimal" value={ligne.cout}
            aide="Laissez vide si le coût est inconnu." onChange={(event) => maj(index, { cout: event.target.value })} />}
          {lignes.length > 1 && <button type="button" className="bouton bouton--secondaire" onClick={() => setLignes(lignes.filter((element) => element.cle !== ligne.cle))}>Retirer la ligne</button>}
        </div>)}
        <button type="button" className="bouton bouton--secondaire" onClick={() => setLignes([...lignes, nouvelleLigne()])}>Ajouter une ligne</button>
      </fieldset>
      {!initial && <>
        <ChampFormulaire libelle={`Quantité perdue${article ? ' (' + article.unite_stock + ')' : ''}`} value={perte}
          inputMode="decimal" onChange={(event) => setPerte(event.target.value)} />
        {Number(quantite(perte)) > 0 && <ChampFormulaire libelle="Motif de la perte" value={motifPerte} required onChange={(event) => setMotifPerte(event.target.value)} />}
        <ChampFormulaire libelle="Frais (FCFA)" inputMode="decimal" value={frais} onChange={(event) => setFrais(event.target.value)} />
      </>}
      <ChampFormulaire libelle="Note" value={note} onChange={(event) => setNote(event.target.value)} />
      <button type="submit" className="bouton" disabled={travail}>Enregistrer</button>
    </form>}
    <BlocRequete {...requete} libelleChargement="Chargement des opérations…">
      {({ items }) => items.length ? <table className="tableau"><thead><tr><th>Référence</th><th>Date</th><th>{initial ? 'Lignes' : 'Produit'}</th><th>Statut</th></tr></thead>
        <tbody>{items.map((operation) => <tr key={operation._id}>
          <th scope="row">{operation.reference}</th><td>{formaterDate(operation.date)}</td>
          <td>{initial ? operation.lignes?.length : operation.produit_nom ?? produits.find((element) => element._id === operation.produit_id)?.nom ?? 'Produit'}</td>
          <td>{operation.statut === 'annulee' ? 'Annulé' : 'Enregistré'}{' '}
            {peutAnnuler && operation.statut !== 'annulee' && <button type="button" className="bouton bouton--secondaire bouton--petit" onClick={() => setAAnnuler(operation._id)}>Annuler</button>}
          </td>
        </tr>)}</tbody></table> : <p>Aucune opération enregistrée.</p>}
    </BlocRequete>
    {aAnnuler && <DialogueAction titre="Annuler le conditionnement ?" libelleConfirmer="Annuler le conditionnement" motif danger
      onFermer={() => setAAnnuler('')} onConfirmer={async (motif) => {
        try { await clientHttp.post(`${endpoint}/${aAnnuler}/annulation`, { motif }); }
        catch (cause) { throw new Error(messageErreur(cause)); }
        setAAnnuler(''); requete.recharger();
      }} />}
  </section>;
}
