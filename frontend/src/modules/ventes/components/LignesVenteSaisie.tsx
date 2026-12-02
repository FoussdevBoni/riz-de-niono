import { ChampFormulaire } from '../../../components/ChampFormulaire';
import { ChampSelection } from '../../../components/ChampSelection';
import { formaterMontant, formaterNombre, formaterQuantite } from '../../../utils/formatage';
import { decimalSaisi } from '../../../utils/saisie';
import type { FormatProduit, Produit } from '../../produits/types/produitTypes';
import { cleStock } from '../../stock/hooks/useStocksDisponibles';
import type { StockProduit } from '../../stock/types/stockTypes';

export interface LigneSaisieVente {
  cle: number;
  produitId: string;
  /** Format vendu (sac de 25 kg, vrac…) ; vide = format d'origine du produit. */
  formatId: string;
  quantite: string;
  /** Vide : le serveur applique le prix du format, sinon celui du produit. */
  prix: string;
  /** Sacs préparés au moment de la vente, à partir du vrac (vente rapide seulement). */
  miseEnSacs: boolean;
}

let compteur = 0;
export const nouvelleLigneVente = (valeurs: Partial<LigneSaisieVente> = {}): LigneSaisieVente => ({
  cle: ++compteur,
  produitId: '',
  formatId: '',
  quantite: '',
  prix: '',
  miseEnSacs: false,
  ...valeurs,
});

export function formatsActifs(produit?: Produit): FormatProduit[] {
  return (produit?.formats ?? []).filter((format) => format.actif);
}

function formatDeLigne(ligne: LigneSaisieVente, produit?: Produit): FormatProduit | undefined {
  const formats = formatsActifs(produit);
  return formats.find((format) => format._id === ligne.formatId) ?? formats.find((format) => format.est_format_origine);
}

/** Prix effectif d'une ligne : saisi, sinon prix du format, sinon du produit (null si aucun). */
export function prixEffectif(ligne: LigneSaisieVente, produit?: Produit): number | null {
  const saisi = decimalSaisi(ligne.prix);
  if (saisi !== null) return Number(saisi);
  const format = formatDeLigne(ligne, produit);
  const catalogue = format?.prix_vente ?? produit?.prix_vente;
  return catalogue ? Number(catalogue) : null;
}

/**
 * Lignes d'une commande ou d'une vente : produit, format de vente, quantité et prix proposé (modifiable).
 * Le stock libre du format s'affiche à titre indicatif ; la sortie est contrôlée par l'API. En vente rapide,
 * les sacs manquants peuvent être préparés à partir du vrac dans la même saisie.
 */
export function LignesVenteSaisie({
  lignes,
  onChange,
  produits,
  stocks,
  erreurChamp,
  miseEnSacsPossible = false,
}: {
  lignes: LigneSaisieVente[];
  onChange: (lignes: LigneSaisieVente[]) => void;
  produits: Produit[];
  stocks: Map<string, StockProduit>;
  erreurChamp: (nom: string) => string | null;
  miseEnSacsPossible?: boolean;
}) {
  function changer(cle: number, modification: Partial<LigneSaisieVente>) {
    onChange(lignes.map((ligne) => (ligne.cle === cle ? { ...ligne, ...modification } : ligne)));
  }
  const total = lignes.reduce((somme, ligne) => {
    const prix = prixEffectif(ligne, produits.find((produit) => produit._id === ligne.produitId));
    return somme + (prix ?? 0) * Number(decimalSaisi(ligne.quantite) ?? 0);
  }, 0);

  return (
    <fieldset className="champ champ-cases">
      <legend className="champ__libelle">Produits</legend>
      {erreurChamp('lignes') && <p className="champ__erreur">{erreurChamp('lignes')}</p>}
      {lignes.map((ligne, index) => {
        const produit = produits.find((element) => element._id === ligne.produitId);
        const formats = formatsActifs(produit);
        const format = formatDeLigne(ligne, produit);
        const stock = format ? stocks.get(cleStock(ligne.produitId, format._id)) : undefined;
        const vrac = formats.find((element) => element.type === 'vrac');
        const stockVrac = vrac ? stocks.get(cleStock(ligne.produitId, vrac._id)) : undefined;
        const demande = Number(decimalSaisi(ligne.quantite) ?? 0);
        const libre = Number(stock?.quantite_libre ?? 0);
        const manque = produit?.stockable && stocks.size > 0 && demande > libre;
        const ensachable = miseEnSacsPossible && format?.type === 'contenant' && Boolean(vrac);
        const options = produits
          .filter((element) => element.actif || element._id === ligne.produitId)
          .map((element) => ({ valeur: element._id, libelle: `${element.nom}${element.prix_vente ? ` · ${formaterMontant(element.prix_vente)}` : ''}` }));
        const prix = prixEffectif(ligne, produit);
        const unite = format && format.type === 'contenant' ? format.libelle.toLowerCase() : produit?.unite_stock;
        return (
          <div key={ligne.cle} className="ligne-intrant">
            <ChampSelection
              libelle={`Produit ${index + 1}`}
              options={options}
              value={ligne.produitId}
              onChange={(evenement) => changer(ligne.cle, { produitId: evenement.target.value, formatId: '', miseEnSacs: false })}
              erreur={erreurChamp(`lignes[${index}].produit_id`)}
            />
            {formats.length > 1 && (
              <ChampSelection
                libelle="Format de vente"
                options={formats.map((element) => ({ valeur: element._id, libelle: `${element.libelle}${element.prix_vente ? ` · ${formaterMontant(element.prix_vente)}` : ''}` }))}
                value={format?._id ?? ''}
                onChange={(evenement) => changer(ligne.cle, { formatId: evenement.target.value, miseEnSacs: false })}
                erreur={erreurChamp(`lignes[${index}].format_id`)}
              />
            )}
            <div className="grille-champs">
              <ChampFormulaire
                libelle={`Quantité${unite ? ` (${unite})` : ''}`}
                inputMode="decimal"
                value={ligne.quantite}
                onChange={(evenement) => changer(ligne.cle, { quantite: evenement.target.value })}
                erreur={erreurChamp(`lignes[${index}].quantite`)}
                aide={
                  produit?.stockable && stocks.size > 0
                    ? `Disponible : ${formaterQuantite(stock?.quantite_libre ?? '0', unite ?? '')}${manque && !ligne.miseEnSacs ? ' · quantité insuffisante' : ''}`
                    : undefined
                }
              />
              <ChampFormulaire
                libelle="Prix unitaire (FCFA)"
                inputMode="decimal"
                value={ligne.prix}
                placeholder={prix !== null && !ligne.prix ? `Proposé : ${formaterNombre(prix, 0)}` : undefined}
                onChange={(evenement) => changer(ligne.cle, { prix: evenement.target.value })}
                erreur={erreurChamp(`lignes[${index}].prix_unitaire`)}
                aide={
                  produit && prix === null
                    ? 'Aucun prix proposé : indiquez un prix.'
                    : prix !== null && demande > 0
                      ? `Montant : ${formaterNombre(prix * demande, 0)} FCFA`
                      : undefined
                }
              />
            </div>
            {ensachable && (
              <label className="champ-cases__option">
                <input type="checkbox" checked={ligne.miseEnSacs} onChange={(evenement) => changer(ligne.cle, { miseEnSacs: evenement.target.checked })} />
                <span>
                  Mettre en sacs maintenant à partir du vrac
                  {stockVrac ? ` (vrac disponible : ${formaterQuantite(stockVrac.quantite_libre, produit?.unite_stock ?? '')})` : ''}
                </span>
              </label>
            )}
            <button
              type="button"
              className="bouton bouton--fantome-sombre bouton--petit"
              disabled={lignes.length === 1}
              onClick={() => onChange(lignes.filter((autre) => autre.cle !== ligne.cle))}
              aria-label={`Retirer le produit ${index + 1}`}
            >
              Retirer
            </button>
          </div>
        );
      })}
      <div className="ligne-achat__pied">
        <button type="button" className="bouton bouton--secondaire bouton--petit" onClick={() => onChange([...lignes, nouvelleLigneVente()])}>
          Ajouter un produit
        </button>
        <p className="texte-doux">Total : {formaterMontant(String(Math.round(total)))}</p>
      </div>
    </fieldset>
  );
}

/** Total estimé des lignes (prix saisis ou proposés). */
export function totalLignes(lignes: LigneSaisieVente[], produits: Produit[]): number {
  return lignes.reduce((somme, ligne) => somme + (prixEffectif(ligne, produits.find((p) => p._id === ligne.produitId)) ?? 0) * Number(decimalSaisi(ligne.quantite) ?? 0), 0);
}

/** Lignes prêtes pour l'API : prix vide omis (le serveur applique le prix proposé). */
export function lignesPourApi(lignes: LigneSaisieVente[], avecMiseEnSacs = false) {
  return lignes.map((ligne) => {
    const prix = decimalSaisi(ligne.prix);
    return {
      produit_id: ligne.produitId,
      ...(ligne.formatId ? { format_id: ligne.formatId } : {}),
      quantite: decimalSaisi(ligne.quantite) ?? '',
      ...(prix !== null ? { prix_unitaire: prix } : {}),
      ...(avecMiseEnSacs && ligne.miseEnSacs ? { mise_en_sacs: {} } : {}),
    };
  });
}
