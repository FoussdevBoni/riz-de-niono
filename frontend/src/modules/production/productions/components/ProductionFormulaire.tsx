import { useSession } from '../../../authentification/hooks/useSession';
import { ChampsCampagneSite } from '../../campagnes-agricoles/components/ChampsCampagneSite';
import { useChampBrouillon } from '../../../../hooks/useChampBrouillon';
import { useEffect, type FormEvent } from 'react';
import { Link } from 'react-router';

import { Alerte } from '../../../../components/Alerte';
import { ChampFormulaire } from '../../../../components/ChampFormulaire';
import { ChampSelection } from '../../../../components/ChampSelection';
import { useEnvoiFormulaire } from '../../../../hooks/useEnvoiFormulaire';
import { formaterNombre } from '../../../../utils/formatage';
import { dateVersSaisie, decimalSaisi, decimalVersSaisie } from '../../../../utils/saisie';
import type { Produit } from '../../../produits/types/produitTypes';
import type { CampagneAgricole } from '../../campagnes-agricoles/types/campagneAgricoleTypes';
import type { SiteProduction } from '../../sites-production/types/siteProductionTypes';
import type { DonneesProduction, Production } from '../types/productionTypes';

const CHAMPS = ['campagne_id', 'site_id', 'produit_id', 'date_recolte', 'superficie_recoltee_ha', 'quantite'] as const;

/**
 * Saisie d'une récolte (création ou modification d'un brouillon). Les campagnes clôturées ne sont pas
 * proposées ; les sites sont ceux de la campagne choisie dans le périmètre de l'utilisateur ; les produits
 * sont les produits stockables et actifs de la production. L'API contrôle à nouveau chaque règle.
 */
export function ProductionFormulaire({
  production,
  campagnes,
  sites,
  produits,
  campagneInitiale,
  retour,
  onEnregistrer,
}: {
  production?: Production;
  campagnes: CampagneAgricole[];
  sites: SiteProduction[];
  produits: Produit[];
  campagneInitiale?: string;
  retour: string;
  onEnregistrer: (donnees: DonneesProduction) => Promise<void>;
}) {
  const { profil } = useSession();
  const siteFacultatif = profil?.perimetre_general === true;
  const [campagneId, setCampagneId] = useChampBrouillon('campagneId', production?.campagne_id ?? campagneInitiale ?? '');
  const [siteId, setSiteId] = useChampBrouillon('siteId', production?.site_id ?? '');
  const [produitId, setProduitId] = useChampBrouillon('produitId', production?.produit_id ?? '');
  const [dateRecolte, setDateRecolte] = useChampBrouillon('dateRecolte', dateVersSaisie(production?.date_recolte) || new Date().toISOString().slice(0, 10));
  const [superficie, setSuperficie] = useChampBrouillon('superficie', decimalVersSaisie(production?.superficie_recoltee_ha));
  const [quantite, setQuantite] = useChampBrouillon('quantite', decimalVersSaisie(production?.quantite));
  const { envoi, executer, erreurChamp, erreurGenerale } = useEnvoiFormulaire();

  const optionsProduits = produits
    .filter((produit) => (produit.actif && produit.stockable && produit.activites.includes('production')) || produit._id === produitId)
    .map((produit) => ({ valeur: produit._id, libelle: produit.nom }));
  const unite = produits.find((produit) => produit._id === produitId)?.unite_stock;

  const produitEvident = optionsProduits.length === 1 ? optionsProduits[0]?.valeur : undefined;
  useEffect(() => {
    if (!produitId && produitEvident) setProduitId(produitEvident);
  }, [produitEvident, produitId, setProduitId]);

  const rendement = Number(decimalSaisi(quantite) ?? 0) / Number(decimalSaisi(superficie) ?? 0);

  function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    void executer(() =>
      onEnregistrer({
        campagne_id: campagneId || null,
        site_id: siteId || null,
        produit_id: produitId,
        date_recolte: dateRecolte,
        superficie_recoltee_ha: decimalSaisi(superficie) ?? null,
        quantite: decimalSaisi(quantite) ?? '',
      }),
    );
  }

  const generale = erreurGenerale(CHAMPS);
  const complet = (siteId || (siteFacultatif && !campagneId)) && produitId && dateRecolte && quantite.trim();
  return (
    <form className="formulaire formulaire--carte" onSubmit={soumettre} noValidate>
      {generale && <Alerte ton="erreur">{generale}</Alerte>}
      <ChampsCampagneSite campagnes={campagnes} sites={sites} campagneId={campagneId} siteId={siteId}
        campagneFacultative siteFacultatif={siteFacultatif}
        onChange={(valeur) => { setCampagneId(valeur.campagneId); setSiteId(valeur.siteId); }}
        erreurCampagne={erreurChamp('campagne_id')} erreurSite={erreurChamp('site_id')} />
      <div className="grille-champs">
        <ChampSelection
          libelle="Produit récolté"
          required
          options={optionsProduits}
          value={produitId}
          onChange={(evenement) => setProduitId(evenement.target.value)}
          erreur={erreurChamp('produit_id')}
        />
        <ChampFormulaire
          libelle="Date de récolte"
          type="date"
          required
          value={dateRecolte}
          onChange={(evenement) => setDateRecolte(evenement.target.value)}
          erreur={erreurChamp('date_recolte')}
        />
      </div>
      <div className="grille-champs">
        <ChampFormulaire
          libelle={`Quantité récoltée${unite ? ` (${unite})` : ''}`}
          inputMode="decimal"
          required
          value={quantite}
          onChange={(evenement) => setQuantite(evenement.target.value)}
          erreur={erreurChamp('quantite')}
          aide="Strictement positive."
        />
        <ChampFormulaire
          libelle="Superficie récoltée (ha)"
          inputMode="decimal"
          value={superficie}
          onChange={(evenement) => setSuperficie(evenement.target.value)}
          erreur={erreurChamp('superficie_recoltee_ha')}
          aide={unite === 'kg' && Number.isFinite(rendement) && rendement > 0 ? `Rendement obtenu : ${formaterNombre(rendement, 0)} kg/ha.` : 'Facultative. Elle peut être renseignée plus tard.'}
        />
      </div>
      <div className="formulaire__actions">
        <Link to={retour} className="bouton bouton--secondaire">
          Annuler
        </Link>
        <button type="submit" className="bouton" disabled={envoi || !complet}>
          {envoi ? 'Enregistrement…' : 'Enregistrer le brouillon'}
        </button>
      </div>
    </form>
  );
}
