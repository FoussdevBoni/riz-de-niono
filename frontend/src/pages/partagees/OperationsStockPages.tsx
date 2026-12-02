import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';

import { Alerte } from '../../components/Alerte';
import { BlocRequete } from '../../components/BlocRequete';
import { ChampFormulaire } from '../../components/ChampFormulaire';
import { ChampSelection } from '../../components/ChampSelection';
import { DialogueAction } from '../../components/DialogueAction';
import { EnTetePage } from '../../components/EnTetePage';
import { EtatVide } from '../../components/EtatVide';
import { PastilleStatut } from '../../components/PastilleStatut';
import { useNavigationEdition } from '../../hooks/useNavigationEdition';
import { useRequete } from '../../hooks/useRequete';
import { useSession } from '../../modules/authentification/hooks/useSession';
import { possedePermission } from '../../modules/authentification/utils/permissions';
import { useProduitsReference } from '../../modules/produits/hooks/useProduitsReference';
import type { Produit } from '../../modules/produits/types/produitTypes';
import { cleStock, useStocksDisponibles } from '../../modules/stock/hooks/useStocksDisponibles';
import { operationsStockService, type OperationStock } from '../../modules/stock/services/operationsStockService';
import { cheminModule } from '../../navigation/menusNavigation';
import { messageErreur } from '../../utils/erreurs';
import { formaterDate, formaterQuantite } from '../../utils/formatage';
import { decimalSaisi } from '../../utils/saisie';

interface OperationListee {
  _id: string;
  reference: string;
  date: string;
  produit_id?: string;
  produit_nom?: string;
  statut?: string;
  source?: { format_id: string; quantite: string };
  destinations?: { format_id: string; quantite: string }[];
  lignes?: { produit_id: string; quantite: string }[];
  perte_base?: string | null;
}

interface Ligne {
  cle: string;
  produit: string;
  format: string;
  quantite: string;
  cout: string;
}

const nouvelleLigne = (): Ligne => ({ cle: crypto.randomUUID(), produit: '', format: '', quantite: '', cout: '' });
const nombre = (valeur: string) => Number(decimalSaisi(valeur) ?? 0);

function formatsActifs(produit?: Produit) {
  return (produit?.formats ?? []).filter((format) => format.actif);
}

function libelleFormat(produits: Produit[], produitId?: string, formatId?: string) {
  return produits.find((produit) => produit._id === produitId)?.formats?.find((format) => format._id === formatId)?.libelle ?? '';
}

/** /stock/stock-initial : quantités de départ, saisies une fois à la mise en service. */
export function StocksInitiauxPage() {
  return <ListeOperations type="initial" />;
}

/** /stock/mise-en-sacs : mises en sacs, vidages et changements de format. */
export function ConditionnementsPage() {
  return <ListeOperations type="conditionnements" />;
}

export function StockInitialNouveauPage() {
  return <SaisieStockInitial />;
}

export function ConditionnementNouveauPage() {
  return <SaisieConditionnement />;
}

function ListeOperations({ type }: { type: OperationStock }) {
  const { profil } = useSession();
  const initial = type === 'initial';
  const produits = useProduitsReference(profil, undefined, true);
  const peutSaisir = initial ? possedePermission(profil, 'stock', 'validation') : possedePermission(profil, 'conditionnements', 'saisie');
  const peutAnnuler = !initial && possedePermission(profil, 'conditionnements', 'validation');
  const requete = useRequete((signal) => operationsStockService.lister<OperationListee>(type, signal), [type]);
  const [aAnnuler, setAAnnuler] = useState('');
  const [message, setMessage] = useState('');
  const base = cheminModule(initial ? 'stocks-initiaux' : 'conditionnements');

  return (
    <section>
      <EnTetePage
        titre={initial ? 'Stock de départ' : 'Mise en sacs'}
        sousTitre={initial ? 'Quantités présentes au démarrage, avec leur coût quand il est connu.' : 'Passer du vrac aux sacs, vider des sacs ou changer de taille, sans perdre la valeur du stock.'}
        actions={
          peutSaisir && (
            <Link className="bouton" to={`${base}/nouveau`}>
              <Plus size={16} aria-hidden="true" /> {initial ? 'Saisir du stock de départ' : 'Mettre en sacs'}
            </Link>
          )
        }
      />
      {message && <Alerte ton="succes" onFermer={() => setMessage('')}>{message}</Alerte>}
      <BlocRequete {...requete} cartes={0} libelleChargement="Chargement des opérations…">
        {({ items }) =>
          items.length ? (
            <div className="panneau">
              <div className="tableau-defilant">
                <table className="tableau">
                  <thead>
                    <tr>
                      <th scope="col">Référence</th>
                      <th scope="col">Date</th>
                      <th scope="col">{initial ? 'Articles' : 'Produit'}</th>
                      {!initial && <th scope="col">Opération</th>}
                      <th scope="col">État</th>
                      {peutAnnuler && <th scope="col"><span className="sr-only">Actions</span></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((operation) => {
                      const produit = produits.find((element) => element._id === operation.produit_id);
                      const unite = produit?.unite_stock ?? '';
                      return (
                        <tr key={operation._id}>
                          <th scope="row">{operation.reference}</th>
                          <td>{formaterDate(operation.date)}</td>
                          <td>{initial ? `${operation.lignes?.length ?? 0} article(s)` : (operation.produit_nom ?? produit?.nom ?? 'Produit')}</td>
                          {!initial && (
                            <td>
                              {operation.source && `${formaterQuantite(operation.source.quantite, '')} ${libelleFormat(produits, operation.produit_id, operation.source.format_id)}`}
                              {' → '}
                              {(operation.destinations ?? []).map((destination) => `${formaterQuantite(destination.quantite, '')} ${libelleFormat(produits, operation.produit_id, destination.format_id)}`).join(', ')}
                              {operation.perte_base && Number(operation.perte_base) > 0 && <small className="texte-doux"> · perte {formaterQuantite(operation.perte_base, unite)}</small>}
                            </td>
                          )}
                          <td>
                            <PastilleStatut libelle={operation.statut === 'annulee' ? 'Annulée' : 'Enregistrée'} ton={operation.statut === 'annulee' ? 'neutre' : 'succes'} />
                          </td>
                          {peutAnnuler && (
                            <td>
                              {operation.statut !== 'annulee' && (
                                <button type="button" className="bouton bouton--fantome-sombre bouton--petit" onClick={() => setAAnnuler(operation._id)}>
                                  Annuler
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <EtatVide titre="Aucune opération enregistrée">{initial ? 'Saisissez le stock présent au démarrage.' : 'Les mises en sacs apparaîtront ici.'}</EtatVide>
          )
        }
      </BlocRequete>
      {aAnnuler && (
        <DialogueAction
          titre="Annuler cette mise en sacs ?"
          libelleConfirmer="Annuler l’opération"
          motif
          danger
          onFermer={() => setAAnnuler('')}
          onConfirmer={async (motif) => {
            try {
              await operationsStockService.annulerConditionnement(aAnnuler, motif);
            } catch (cause) {
              throw new Error(messageErreur(cause));
            }
            setAAnnuler('');
            setMessage('Opération annulée : le stock est revenu à son format de départ.');
            requete.recharger();
          }}
        />
      )}
    </section>
  );
}

function useEnvoi(type: OperationStock) {
  const navigate = useNavigationEdition();
  const [erreur, setErreur] = useState('');
  const [travail, setTravail] = useState(false);
  const [cle] = useState(() => crypto.randomUUID());
  async function envoyer(corps: unknown) {
    setTravail(true);
    setErreur('');
    try {
      await operationsStockService.creer(type, corps, cle);
      await navigate(cheminModule(type === 'initial' ? 'stocks-initiaux' : 'conditionnements'));
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setTravail(false);
    }
  }
  return { erreur, travail, envoyer };
}

function SaisieConditionnement() {
  const { profil } = useSession();
  const produits = useProduitsReference(profil, undefined, true).filter((produit) => produit.stockable && produit.actif);
  const stocks = useStocksDisponibles(possedePermission(profil, 'stock'));
  const { erreur, travail, envoyer } = useEnvoi('conditionnements');
  const [produitId, setProduitId] = useState('');
  const [source, setSource] = useState('');
  const [quantiteSource, setQuantiteSource] = useState('');
  const [lignes, setLignes] = useState<Ligne[]>(() => [nouvelleLigne()]);
  const [perte, setPerte] = useState('');
  const [motifPerte, setMotifPerte] = useState('');
  const [emballage, setEmballage] = useState('');
  const [quantiteEmballage, setQuantiteEmballage] = useState('');
  const [frais, setFrais] = useState('');
  const [note, setNote] = useState('');

  const produit = produits.find((element) => element._id === produitId);
  const formats = formatsActifs(produit);
  const contenance = (formatId: string) => Number(formats.find((format) => format._id === formatId)?.contenance ?? 0);
  const libreSource = source ? stocks.get(cleStock(produitId, source))?.quantite_libre : undefined;
  const baseDepart = nombre(quantiteSource) * contenance(source);
  const baseObtenue = lignes.reduce((somme, ligne) => somme + nombre(ligne.quantite) * contenance(ligne.format), 0) + nombre(perte);
  const ecart = source && lignes.every((ligne) => ligne.format && nombre(ligne.quantite) > 0) ? Math.round((baseDepart - baseObtenue) * 1000) / 1000 : null;
  const emballages = produits.filter((element) => element._id !== produitId);

  function maj(index: number, changement: Partial<Ligne>) {
    setLignes((avant) => avant.map((ligne, i) => (i === index ? { ...ligne, ...changement } : ligne)));
  }

  function soumettre(event: FormEvent) {
    event.preventDefault();
    void envoyer({
      produit_id: produitId,
      source: { format_id: source, quantite: decimalSaisi(quantiteSource) },
      destinations: lignes.map((ligne) => ({ format_id: ligne.format, quantite: decimalSaisi(ligne.quantite) })),
      ...(nombre(perte) > 0 ? { perte_base: decimalSaisi(perte), motif_perte: motifPerte.trim() } : {}),
      ...(emballage && nombre(quantiteEmballage) > 0 ? { emballages: [{ produit_id: emballage, quantite: decimalSaisi(quantiteEmballage) }] } : {}),
      ...(nombre(frais) > 0 ? { frais: decimalSaisi(frais) } : {}),
      note: note.trim() || undefined,
    });
  }

  return (
    <form className="formulaire" onSubmit={soumettre} noValidate>
      <EnTetePage titre="Mettre en sacs" sousTitre="La valeur et les réservations suivent le riz dans son nouveau format." />
      {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
      <div className="grille-champs">
        <ChampSelection
          libelle="Produit"
          value={produitId}
          required
          options={produits.filter((element) => formatsActifs(element).length > 1).map((element) => ({ valeur: element._id, libelle: element.nom }))}
          aide={produits.length && !produits.some((element) => formatsActifs(element).length > 1) ? 'Ajoutez d’abord un format (sac de 25 kg…) depuis la fiche du produit.' : undefined}
          onChange={(event) => {
            setProduitId(event.target.value);
            setSource('');
            setLignes([nouvelleLigne()]);
          }}
        />
        <ChampSelection libelle="Prendre dans" value={source} required disabled={!produit} options={formats.map((format) => ({ valeur: format._id, libelle: format.libelle }))} onChange={(event) => setSource(event.target.value)} />
        <ChampFormulaire
          libelle="Quantité prise"
          inputMode="decimal"
          value={quantiteSource}
          required
          onChange={(event) => setQuantiteSource(event.target.value)}
          aide={libreSource !== undefined ? `Disponible : ${formaterQuantite(libreSource, '')}` : undefined}
        />
      </div>
      <fieldset className="panneau">
        <legend className="champ__libelle">Obtenu</legend>
        {lignes.map((ligne, index) => (
          <div key={ligne.cle} className="grille-champs">
            <ChampSelection
              libelle="Format obtenu"
              value={ligne.format}
              required
              disabled={!source}
              options={formats.filter((format) => format._id !== source).map((format) => ({ valeur: format._id, libelle: format.libelle }))}
              onChange={(event) => maj(index, { format: event.target.value })}
            />
            <ChampFormulaire libelle="Nombre obtenu" inputMode="decimal" value={ligne.quantite} required onChange={(event) => maj(index, { quantite: event.target.value })} />
            {lignes.length > 1 && (
              <button type="button" className="bouton bouton--fantome-sombre bouton--petit" onClick={() => setLignes(lignes.filter((element) => element.cle !== ligne.cle))}>
                Retirer
              </button>
            )}
          </div>
        ))}
        <button type="button" className="bouton bouton--secondaire bouton--petit" disabled={formats.length < 3} onClick={() => setLignes([...lignes, nouvelleLigne()])}>
          Ajouter un autre format
        </button>
      </fieldset>
      <div className="grille-champs">
        <ChampFormulaire libelle={`Perte${produit ? ` (${produit.unite_stock})` : ''}`} inputMode="decimal" value={perte} onChange={(event) => setPerte(event.target.value)} aide="Riz renversé, sac abîmé… Laissez vide s’il n’y en a pas." />
        {nombre(perte) > 0 && <ChampFormulaire libelle="Raison de la perte" value={motifPerte} required maxLength={300} onChange={(event) => setMotifPerte(event.target.value)} />}
        <ChampSelection libelle="Sacs vides utilisés (facultatif)" value={emballage} libelleVide="Aucun" options={emballages.map((element) => ({ valeur: element._id, libelle: element.nom }))} onChange={(event) => setEmballage(event.target.value)} />
        {emballage && <ChampFormulaire libelle="Nombre de sacs vides" inputMode="decimal" value={quantiteEmballage} required onChange={(event) => setQuantiteEmballage(event.target.value)} />}
        <ChampFormulaire libelle="Frais de main-d’œuvre (FCFA)" inputMode="decimal" value={frais} onChange={(event) => setFrais(event.target.value)} aide="Ajoutés au coût des sacs obtenus." />
        <ChampFormulaire libelle="Note" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
      </div>
      {ecart !== null && produit && ecart !== 0 && (
        <Alerte ton="attention">
          {ecart > 0
            ? `Il reste ${formaterQuantite(String(ecart), produit.unite_stock)} non répartis : ajoutez-les en perte ou corrigez les quantités.`
            : `Vous obtenez ${formaterQuantite(String(-ecart), produit.unite_stock)} de plus que la quantité prise.`}
        </Alerte>
      )}
      <div className="formulaire__actions">
        <button type="submit" className="bouton" disabled={travail || !produitId || !source || ecart !== 0 || (nombre(perte) > 0 && !motifPerte.trim())}>
          {travail ? 'Enregistrement…' : 'Enregistrer la mise en sacs'}
        </button>
      </div>
    </form>
  );
}

function SaisieStockInitial() {
  const { profil } = useSession();
  const produits = useProduitsReference(profil, undefined, true).filter((produit) => produit.stockable && produit.actif);
  const { erreur, travail, envoyer } = useEnvoi('initial');
  const [lignes, setLignes] = useState<Ligne[]>(() => [nouvelleLigne()]);
  const [note, setNote] = useState('');

  function maj(index: number, changement: Partial<Ligne>) {
    setLignes((avant) => avant.map((ligne, i) => (i === index ? { ...ligne, ...changement } : ligne)));
  }

  function soumettre(event: FormEvent) {
    event.preventDefault();
    void envoyer({
      note: note.trim() || undefined,
      lignes: lignes.map((ligne) => ({
        produit_id: ligne.produit,
        ...(ligne.format ? { format_id: ligne.format } : {}),
        quantite: decimalSaisi(ligne.quantite),
        ...(ligne.cout.trim() ? { cout_unitaire: decimalSaisi(ligne.cout) } : {}),
      })),
    });
  }

  return (
    <form className="formulaire" onSubmit={soumettre} noValidate>
      <EnTetePage titre="Saisir du stock de départ" sousTitre="Quantités déjà présentes avant l’utilisation de l’application." />
      {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
      {lignes.map((ligne, index) => {
        const produit = produits.find((element) => element._id === ligne.produit);
        return (
          <fieldset key={ligne.cle} className="panneau">
            <legend className="champ__libelle">Article {index + 1}</legend>
            <div className="grille-champs">
              <ChampSelection libelle="Produit" value={ligne.produit} required options={produits.map((element) => ({ valeur: element._id, libelle: element.nom }))} onChange={(event) => maj(index, { produit: event.target.value, format: '' })} />
              <ChampSelection libelle="Format" value={ligne.format} libelleVide={produit ? `Vrac (${produit.unite_stock})` : 'Format d’origine'} options={formatsActifs(produit).filter((format) => !format.est_format_origine).map((format) => ({ valeur: format._id, libelle: format.libelle }))} onChange={(event) => maj(index, { format: event.target.value })} />
              <ChampFormulaire libelle="Quantité" inputMode="decimal" value={ligne.quantite} required onChange={(event) => maj(index, { quantite: event.target.value })} />
              <ChampFormulaire libelle="Coût unitaire (FCFA)" inputMode="decimal" value={ligne.cout} aide="Laissez vide si le coût est inconnu : il sera signalé comme tel." onChange={(event) => maj(index, { cout: event.target.value })} />
            </div>
            {lignes.length > 1 && (
              <button type="button" className="bouton bouton--fantome-sombre bouton--petit" onClick={() => setLignes(lignes.filter((element) => element.cle !== ligne.cle))}>
                Retirer l’article
              </button>
            )}
          </fieldset>
        );
      })}
      <button type="button" className="bouton bouton--secondaire bouton--petit" onClick={() => setLignes([...lignes, nouvelleLigne()])}>
        Ajouter un article
      </button>
      <ChampFormulaire libelle="Note" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
      <div className="formulaire__actions">
        <button type="submit" className="bouton" disabled={travail || lignes.some((ligne) => !ligne.produit || !(nombre(ligne.quantite) > 0))}>
          {travail ? 'Enregistrement…' : 'Enregistrer le stock de départ'}
        </button>
      </div>
    </form>
  );
}
