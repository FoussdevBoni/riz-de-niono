import { Plus } from 'lucide-react';
import { Link } from 'react-router';

import { ActionsFiche } from '../../../components/MenuModal';
import TableRow from '../../../components/TableRow';

import { BlocRequete } from '../../../components/BlocRequete';
import { EnTetePage } from '../../../components/EnTetePage';
import { EtatVide } from '../../../components/EtatVide';
import { Pagination } from '../../../components/Pagination';
import { PastilleStatut } from '../../../components/PastilleStatut';
import { SelectFiltre } from '../../../components/SelectFiltre';
import { useFiltresUrl } from '../../../hooks/useFiltresUrl';
import { useRequete } from '../../../hooks/useRequete';
import { useSession } from '../../authentification/hooks/useSession';
import { possedePermission } from '../../authentification/utils/permissions';
import { optionsProduits, useProduitsReference } from '../../produits/hooks/useProduitsReference';
import { stockService } from '../services/stockService';
import type { StockProduit } from '../types/stockTypes';
import { cheminModule } from '../../../navigation/menusNavigation';
import { formaterDate, formaterNombre } from '../../../utils/formatage';

const FILTRES = ['produit_id', 'sous_seuil', 'avec_quantite', 'page'] as const;

/** Part du stock dont le coût n'est pas encore connu ou est provisoire (récolte non valorisée, stock de départ sans coût). */
function etatCout(stock: StockProduit): { libelle: string; ton: 'attention' | 'information' } | null {
  if (Number(stock.quantite_cout_inconnu) > 0) return { libelle: 'Coût inconnu', ton: 'attention' };
  if (Number(stock.quantite_cout_provisoire) > 0) return { libelle: 'Coût provisoire', ton: 'information' };
  return null;
}

/** /stock : quantités présentes, réservées et libres par produit et par format, toutes activités confondues. */
export function StockPage() {
  const { profil } = useSession();
  const { filtres, definir } = useFiltresUrl(FILTRES);
  const page = Number(filtres.page ?? 1);
  const requete = useRequete(
    (signal) =>
      stockService.listerStocks(
        { produit_id: filtres.produit_id, sous_seuil: filtres.sous_seuil, avec_quantite: filtres.avec_quantite, page, taille_page: 50 },
        signal,
      ),
    [filtres.produit_id, filtres.sous_seuil, filtres.avec_quantite, page],
  );
  const produits = useProduitsReference(profil);
  const peutMettreEnSacs = possedePermission(profil, 'conditionnements', 'saisie');
  const peutStockDepart = possedePermission(profil, 'stock', 'validation');

  return (
    <section>
      <EnTetePage
        titre="Stock"
        sousTitre="Ce qui est présent, ce qui est réservé pour des commandes et ce qui reste libre, par format."
        actions={
          <>
            {peutMettreEnSacs && (
              <Link className="bouton bouton--secondaire" to={cheminModule('conditionnements', 'nouveau')}>
                <Plus size={16} aria-hidden="true" /> Mettre en sacs
              </Link>
            )}
            {peutStockDepart && (
              <Link className="bouton bouton--secondaire" to={cheminModule('stocks-initiaux', 'nouveau')}>
                <Plus size={16} aria-hidden="true" /> Stock de départ
              </Link>
            )}
          </>
        }
      />
      <div className="barre-filtres" role="search" aria-label="Filtres du stock">
        {produits.length > 0 && (
          <SelectFiltre libelle="Produit" libelleTous="Tous les produits" valeur={filtres.produit_id ?? ''} options={optionsProduits(produits)} onChange={(valeur) => definir('produit_id', valeur)} />
        )}
        <SelectFiltre
          libelle="Niveau"
          libelleTous="Tous les niveaux"
          valeur={filtres.sous_seuil ?? ''}
          options={[{ valeur: 'true', libelle: 'Sous le seuil d’alerte' }]}
          onChange={(valeur) => definir('sous_seuil', valeur)}
        />
        <SelectFiltre
          libelle="Quantité"
          libelleTous="Avec ou sans stock"
          valeur={filtres.avec_quantite ?? ''}
          options={[{ valeur: 'true', libelle: 'En stock seulement' }]}
          onChange={(valeur) => definir('avec_quantite', valeur)}
        />
      </div>
      <BlocRequete {...requete} cartes={0} libelleChargement="Chargement du stock…">
        {(resultats) =>
          resultats.items.length === 0 ? (
            <EtatVide titre={filtres.sous_seuil ? 'Aucun produit sous le seuil d’alerte' : 'Aucun stock'}>
              <p>{filtres.sous_seuil ? 'Les seuils se règlent depuis la fiche de chaque produit.' : 'Les produits apparaissent ici dès leur premier mouvement de stock.'}</p>
            </EtatVide>
          ) : (
            <div className="panneau">
              <div className="tableau-defilant">
                <table className="tableau">
                  <thead>
                    <tr>
                      <th scope="col">Produit</th>
                      <th scope="col">Format</th>
                      <th scope="col" className="nombre">Présent</th>
                      <th scope="col" className="nombre">Réservé</th>
                      <th scope="col" className="nombre">Libre</th>
                      <th scope="col">Dernier mouvement</th>
                      <th scope="col" className="colonne-actions">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultats.items.map((stock, index) => {
                      const produit = produits.find((element) => element._id === stock.produit_id);
                      const nom = produit?.nom ?? stock.produit_nom ?? 'Produit hors catalogue';
                      const memeProduit = index > 0 && resultats.items[index - 1].produit_id === stock.produit_id;
                      const cout = etatCout(stock);
                      const unite = stock.format_origine ? (stock.unite_stock ?? '') : '';
                      return (
                        <TableRow
                          key={stock._id}
                          actions={<ActionsFiche to={`${cheminModule('mouvements-stock')}?produit_id=${stock.produit_id}`} label="Voir les mouvements" contexte={`${nom} · ${stock.format_libelle}`} />}
                        >
                          <th scope="row" className={memeProduit ? 'texte-doux' : undefined}>
                            {produit ? <Link to={`${cheminModule('produits')}/${produit._id}`}>{nom}</Link> : nom}
                            {!memeProduit && produit && <span className="campagne-code">{produit.code}</span>}
                          </th>
                          <td>
                            {stock.format_libelle}
                            {cout && (
                              <>
                                {' '}
                                <PastilleStatut libelle={cout.libelle} ton={cout.ton} />
                              </>
                            )}
                          </td>
                          <td className="nombre">
                            {formaterNombre(stock.quantite_presente, 3)} {unite}
                          </td>
                          <td className="nombre">{Number(stock.quantite_reservee) > 0 ? `${formaterNombre(stock.quantite_reservee, 3)} ${unite}` : '—'}</td>
                          <td className="nombre">
                            <strong>{formaterNombre(stock.quantite_libre, 3)}</strong> {unite}
                          </td>
                          <td>{formaterDate(stock.updated_at)}</td>
                        </TableRow>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination page={resultats.page} taillePage={resultats.taille_page} total={resultats.total} onChange={(suivante) => definir('page', String(suivante))} />
            </div>
          )
        }
      </BlocRequete>
    </section>
  );
}
