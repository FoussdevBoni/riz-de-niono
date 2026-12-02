import { useState, type FormEvent } from 'react';

import { Alerte } from '../../../components/Alerte';
import { BlocRequete } from '../../../components/BlocRequete';
import { ChampFormulaire } from '../../../components/ChampFormulaire';
import { PastilleStatut } from '../../../components/PastilleStatut';
import { useEnvoiFormulaire } from '../../../hooks/useEnvoiFormulaire';
import { useRequete } from '../../../hooks/useRequete';
import { formaterMontant, formaterQuantite } from '../../../utils/formatage';
import { decimalSaisi } from '../../../utils/saisie';
import { stockService } from '../../stock/services/stockService';
import { produitService } from '../services/produitService';
import type { Produit } from '../types/produitTypes';

/**
 * Formats de vente du produit (CDC §02) : vrac et tailles de sacs, chacun avec son prix et sa référence,
 * et la quantité réellement présente, réservée et libre sous chaque format ; total calculé sans double comptage.
 */
export function FormatsProduit({ produit, peutSaisir, voirStock }: { produit: Produit; peutSaisir: boolean; voirStock: boolean }) {
  const formats = useRequete((signal) => produitService.listerFormats(produit._id, signal), [produit._id]);
  const stocks = useRequete(
    (signal) => (voirStock ? stockService.listerStocks({ produit_id: produit._id, taille_page: 50 }, signal) : Promise.resolve(null)),
    [produit._id, voirStock],
  );
  const [ajout, setAjout] = useState(false);
  const [libelle, setLibelle] = useState('');
  const [contenance, setContenance] = useState('');
  const [prix, setPrix] = useState('');
  const [reference, setReference] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const { envoi, executer, erreurChamp, erreurGenerale } = useEnvoiFormulaire();

  function ajouter(evenement: FormEvent<HTMLFormElement>) {
    evenement.preventDefault();
    void executer(async () => {
      await produitService.creerFormat(produit._id, { libelle: libelle.trim(), contenance: decimalSaisi(contenance) ?? '', prix_vente: decimalSaisi(prix), reference: reference.trim() || null });
      setLibelle('');
      setContenance('');
      setPrix('');
      setReference('');
      setAjout(false);
      setMessage('Format ajouté.');
      formats.recharger();
    });
  }

  async function basculer(formatId: string, actif: boolean) {
    await executer(async () => {
      await produitService.modifierFormat(produit._id, formatId, { actif });
      setMessage(actif ? 'Format réactivé.' : 'Format archivé.');
      formats.recharger();
    });
  }

  const stockParFormat = new Map((stocks.donnees?.items ?? []).map((stock) => [stock.format_id, stock]));
  const totalBase = (stocks.donnees?.items ?? []).reduce((somme, stock) => somme + Number(stock.quantite_base), 0);
  const generale = erreurGenerale(['libelle', 'contenance', 'prix_vente', 'reference', 'actif']);

  return (
    <section className="panneau" aria-labelledby="titre-formats">
      <div className="panneau__entete">
        <div>
          <h2 id="titre-formats" className="panneau__titre">Formats de vente</h2>
          <p className="panneau__sous-titre">Vrac et tailles de sacs, avec leur prix et la quantité réellement présente</p>
        </div>
        {peutSaisir && produit.stockable && !ajout && (
          <button type="button" className="bouton bouton--secondaire bouton--petit" onClick={() => setAjout(true)}>
            Ajouter un format
          </button>
        )}
      </div>
      {message && <Alerte ton="succes" onFermer={() => setMessage(null)}>{message}</Alerte>}
      {generale && <Alerte ton="erreur">{generale}</Alerte>}
      {ajout && (
        <form className="formulaire" onSubmit={ajouter} noValidate>
          <div className="grille-champs">
            <ChampFormulaire libelle="Nom du format" placeholder="Sac de 25 kg" required value={libelle} onChange={(e) => setLibelle(e.target.value)} erreur={erreurChamp('libelle')} />
            <ChampFormulaire
              libelle={`Contenu d’un sac (${produit.unite_stock})`}
              inputMode="decimal"
              required
              value={contenance}
              onChange={(e) => setContenance(e.target.value)}
              erreur={erreurChamp('contenance')}
              aide="Ne pourra plus changer une fois le format utilisé."
            />
            <ChampFormulaire libelle="Prix de vente (FCFA, facultatif)" inputMode="decimal" value={prix} onChange={(e) => setPrix(e.target.value)} erreur={erreurChamp('prix_vente')} />
            <ChampFormulaire libelle="Référence (facultatif)" value={reference} onChange={(e) => setReference(e.target.value)} erreur={erreurChamp('reference')} />
          </div>
          <div className="formulaire__actions">
            <button type="button" className="bouton bouton--secondaire" onClick={() => setAjout(false)}>
              Annuler
            </button>
            <button type="submit" className="bouton" disabled={envoi || !libelle.trim() || !decimalSaisi(contenance)}>
              {envoi ? 'Enregistrement…' : 'Ajouter le format'}
            </button>
          </div>
        </form>
      )}
      <BlocRequete {...formats} cartes={0} libelleChargement="Chargement des formats…">
        {({ items }) => (
          <div className="tableau-defilant">
            <table className="tableau">
              <thead>
                <tr>
                  <th scope="col">Format</th>
                  <th scope="col">Contenu</th>
                  <th scope="col">Prix</th>
                  {voirStock && <th scope="col">En stock</th>}
                  {voirStock && <th scope="col">Réservé</th>}
                  {voirStock && <th scope="col">Disponible</th>}
                  <th scope="col">État</th>
                  {peutSaisir && <th scope="col"><span className="sr-only">Actions</span></th>}
                </tr>
              </thead>
              <tbody>
                {items.map((format) => {
                  const stock = stockParFormat.get(format._id);
                  return (
                    <tr key={format._id}>
                      <td>
                        {format.libelle}
                        {format.reference && <small className="texte-doux"> · {format.reference}</small>}
                      </td>
                      <td>{formaterQuantite(format.contenance, produit.unite_stock)}</td>
                      <td>{format.prix_vente ? formaterMontant(format.prix_vente) : '—'}</td>
                      {voirStock && <td>{formaterQuantite(stock?.quantite_presente ?? '0', '')}</td>}
                      {voirStock && <td>{formaterQuantite(stock?.quantite_reservee ?? '0', '')}</td>}
                      {voirStock && <td>{formaterQuantite(stock?.quantite_libre ?? '0', '')}</td>}
                      <td>
                        <PastilleStatut libelle={format.actif ? (format.publie ? 'Actif · sur le site' : 'Actif') : 'Archivé'} ton={format.actif ? 'succes' : 'neutre'} />
                      </td>
                      {peutSaisir && (
                        <td>
                          {!format.est_format_origine && (
                            <button type="button" className="bouton bouton--fantome-sombre bouton--petit" disabled={envoi} onClick={() => void basculer(format._id, !format.actif)}>
                              {format.actif ? 'Archiver' : 'Réactiver'}
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {voirStock && <p className="texte-doux">Total en stock : {formaterQuantite(String(totalBase), produit.unite_stock)}</p>}
          </div>
        )}
      </BlocRequete>
    </section>
  );
}
