import { actionTransactionAutorisee, useActionListe } from '../../components/ActionsTransaction';
import { useState } from 'react';
import { Link, useParams } from 'react-router';

import { Alerte } from '../../components/Alerte';
import { BlocRequete } from '../../components/BlocRequete';
import { CarteIndicateur } from '../../components/CarteIndicateur';
import { ChampFormulaire } from '../../components/ChampFormulaire';
import { ChampSelection } from '../../components/ChampSelection';
import type { TraitementRetour } from '../../modules/achats/types/achatTypes';
import type { ModePaiement } from '../../modules/reglements-fournisseurs/types/reglementFournisseurTypes';
import { DialogueAction } from '../../components/DialogueAction';
import { EnTetePage } from '../../components/EnTetePage';
import { FicheDonnees } from '../../components/FicheDonnees';
import { PastilleStatut } from '../../components/PastilleStatut';
import { usePerimetreOperations } from '../../hooks/useActiviteCourante';
import { useMessageNavigation } from '../../hooks/useMessageNavigation';
import { libelleReference } from '../../hooks/useOptionsReference';
import { useRequete } from '../../hooks/useRequete';
import { achatService } from '../../modules/achats/services/achatService';
import { STATUTS_RECEPTION } from '../../modules/achats/utils/libellesAchats';
import { useSession } from '../../modules/authentification/hooks/useSession';
import { possedePermission } from '../../modules/authentification/utils/permissions';
import { optionsFournisseurs, useFournisseursReference } from '../../modules/fournisseurs/hooks/useFournisseursReference';
import { optionsCampagnes, useCampagnesReference } from '../../modules/production/campagnes-agricoles/hooks/useCampagnesAgricoles';
import { STATUTS_PRODUCTION } from '../../modules/production/productions/utils/statutProduction';
import { optionsSites, useSitesReference } from '../../modules/production/sites-production/hooks/useSitesProduction';
import { useProduitsReference } from '../../modules/produits/hooks/useProduitsReference';
import { LIBELLES_ACTIVITES } from '../../modules/produits/utils/libellesProduits';
import { useReglementsAchat } from '../../modules/reglements-fournisseurs/hooks/useReglementsAchat';
import { LIBELLES_MODES, OPTIONS_MODES } from '../../modules/reglements-fournisseurs/utils/libellesReglements';
import { useMouvementsOrigine } from '../../modules/stock/hooks/useMouvementsOrigine';
import { LIBELLES_SENS } from '../../modules/stock/utils/libellesStock';
import { useUnitesReference } from '../../modules/transformation/unites-transformation/hooks/useUnitesReference';
import { codeErreur, detailsErreur, messageErreur } from '../../utils/erreurs';
import { dateVersSaisie } from '../../utils/saisie';
import { estNul, formaterDate, formaterMontant, formaterQuantite } from '../../utils/formatage';
import { cheminModule } from '../../navigation/menusNavigation';

type Action = 'valider' | 'receptionner' | 'annuler';

const TEXTES: Record<Action, { titre: string; confirmer: string }> = {
  valider: { titre: 'Valider l’achat ?', confirmer: 'Valider' },
  receptionner: { titre: 'Réceptionner les articles', confirmer: 'Enregistrer la réception' },
  annuler: { titre: 'Annuler l’achat ?', confirmer: 'Annuler l’achat' },
};

/**
 * /:activite/achats/:id : fiche d'achat avec les montants de l'API (total, réglé, solde), les lignes,
 * les règlements et, une fois reçu, les mouvements de stock. Actions selon le statut et les droits :
 * Modifier (brouillon, saisie), Valider, Marquer comme reçu et Annuler (validation).
 */
export function AchatPage() {
  const { id = '' } = useParams();
  const { profil } = useSession();
  const activite = usePerimetreOperations();
  const base = `${cheminModule('achats')}`;
  const messageInitial = useMessageNavigation();
  const [message, setMessage] = useState(messageInitial);
  const actionListe = useActionListe<Action>(['valider', 'annuler', 'receptionner']);
  const [action, setAction] = useState<Action | null>(actionListe);
  const [ouvrirAvoir, setOuvrirAvoir] = useState(false);
  const [avoirChoisi, setAvoirChoisi] = useState('');
  const [montantAvoir, setMontantAvoir] = useState('');
  const [cleAvoir, setCleAvoir] = useState(() => crypto.randomUUID());
  const [annulerAvoir, setAnnulerAvoir] = useState('');
  const [retourAAnnuler, setRetourAAnnuler] = useState('');
  const [retourOuvert, setRetourOuvert] = useState(false);
  const [quantitesRetour, setQuantitesRetour] = useState<Record<string, string>>({});
  const [traitementRetour, setTraitementRetour] = useState<TraitementRetour>('aucun');
  const [modeRetour, setModeRetour] = useState<ModePaiement>('especes');
  const [cleRetour, setCleRetour] = useState(() => crypto.randomUUID());
  const [partielle, setPartielle] = useState(false);
  const [quantitesRecues, setQuantitesRecues] = useState<Record<string, string>>({});
  const [cleReception, setCleReception] = useState(() => crypto.randomUUID());
  const requete = useRequete((signal) => achatService.consulter(id, signal), [id]);
  const achat = requete.donnees;
  const enProduction = achat?.activite === 'production';
  const fournisseurs = optionsFournisseurs(useFournisseursReference(profil));
  const produits = useProduitsReference(profil, undefined, true);
  const sites = optionsSites(useSitesReference(enProduction ? profil : null));
  const campagnes = optionsCampagnes(useCampagnesReference(enProduction ? profil : null));
  const unites = useUnitesReference(achat?.activite === 'transformation' ? profil : null);
  const reglements = useReglementsAchat(profil, id, achat?.updated_at);
  const consulteStock = possedePermission(profil, 'stock');
  const aRecu = achat?.statut_reception === 'partiel' || achat?.statut_reception === 'recu';
  const mouvements = useMouvementsOrigine(achat && aRecu ? { type: 'achat', id, version: achat.updated_at } : null, consulteStock);

  const peutValider = possedePermission(profil, 'achats', 'validation');
  const peutUtiliserAvoir = peutValider && possedePermission(profil, 'retours_fournisseurs', 'validation');
  const avoirs = useRequete((signal) => ouvrirAvoir ? achatService.avoirsDisponibles(id, signal) : Promise.resolve({ items: [] }), [id, ouvrirAvoir]);
  const peutRegler =
    achat?.statut === 'validee' &&
    Number(achat.solde_restant) > 0 &&
    possedePermission(profil, 'reglements_fournisseurs', 'saisie');
  const produit = (produitId: string | null) => produits.find((element) => element._id === produitId);

  const lignesRetournables = achat?.lignes.filter((ligne) =>
    produit(ligne.produit_id)?.stockable && Number(ligne.quantite_recue) > Number(ligne.quantite_retournee),
  ) ?? [];

  async function retourner(motif: string) {
    const lignes = Object.entries(quantitesRetour).flatMap(([ligne_id, valeur]) => {
      const quantite = valeur.trim().replace(',', '.');
      return quantite && Number(quantite) !== 0 ? [{ ligne_id, quantite }] : [];
    });
    try {
      await achatService.retourner(id, {
        cle_idempotence: cleRetour, lignes, motif, traitement: traitementRetour,
        ...(traitementRetour === 'remboursement' ? { mode: modeRetour } : {}),
      });
    } catch (cause) {
      throw new Error(messageErreur(cause));
    }
    setRetourOuvert(false);
    setQuantitesRetour({});
    setCleRetour(crypto.randomUUID());
    setMessage('Retour fournisseur enregistré.');
    requete.recharger();
  }

  async function executer(choix: Action, motif: string) {
    try {
      if (choix === 'valider') await achatService.valider(id);
      else if (choix === 'receptionner') {
        const lignes = Object.entries(quantitesRecues)
          .filter(([, valeur]) => valeur.trim() && Number(valeur.replace(',', '.')) !== 0)
          .map(([ligne_id, valeur]) => ({ ligne_id, quantite: valeur.trim().replace(',', '.') }));
        await achatService.receptionner(id, partielle ? { cle_idempotence: cleReception, lignes } : undefined);
        setPartielle(false);
        setQuantitesRecues({});
        setCleReception(crypto.randomUUID());
      }
      else await achatService.annuler(id, motif);
    } catch (cause) {
      if (codeErreur(cause) === 'stock_insuffisant') {
        const details = detailsErreur(cause);
        const concerne = typeof details.produit_id === 'string' ? produit(details.produit_id) : undefined;
        throw new Error(
          `Stock insuffisant${concerne ? ` pour ${concerne.nom}` : ''} pour contrepasser la réception : ${formaterQuantite(
            typeof details.quantite_disponible === 'string' ? details.quantite_disponible : '0',
            concerne?.unite_stock,
          )} disponibles. L’achat n’a pas changé.`,
        );
      }
      throw new Error(messageErreur(cause));
    }
    setAction(null);
    setMessage(
      choix === 'valider'
        ? 'Achat validé.'
        : choix === 'receptionner'
          ? 'Réception enregistrée. Les quantités reçues sont entrées en stock.'
          : 'Achat annulé.',
    );
    requete.recharger();
  }

  return (
    <section>
      <EnTetePage
        retour={{ to: base, libelle: 'Retour aux achats' }}
        titre={achat ? `Achat · ${libelleReference(fournisseurs, achat.fournisseur_id, 'Nom du fournisseur indisponible')}` : 'Achat'}
        sousTitre={achat ? `${formaterDate(achat.date_achat)} · ${achat.activite ? LIBELLES_ACTIVITES[achat.activite] : 'Général'}` : undefined}
        actions={
          achat && (
            <>
              {achat.statut === 'brouillon' && possedePermission(profil, 'achats', 'saisie') && (
                <Link to={`${base}/${id}/modifier`} className="bouton bouton--secondaire">
                  Modifier
                </Link>
              )}
              {achat.statut === 'validee' && Number(achat.solde_restant) > 0 && peutUtiliserAvoir && (
                <button type="button" className="bouton bouton--secondaire" onClick={() => setOuvrirAvoir(true)}>Utiliser un avoir</button>
              )}
              {peutRegler && (
                <Link to={`${cheminModule('reglements-fournisseurs')}/nouveau?achat_id=${id}`} className="bouton bouton--secondaire">
                  Saisir un règlement
                </Link>
              )}
              {achat.statut === 'brouillon' && peutValider && (
                <button type="button" className="bouton" onClick={() => setAction('valider')}>
                  Valider
                </button>
              )}
              {achat.statut === 'validee' && (achat.statut_reception === 'en_cours' || achat.statut_reception === 'partiel') && peutValider && (
                <button type="button" className="bouton" onClick={() => setAction('receptionner')}>
                  Réceptionner
                </button>
              )}
              {achat.statut === 'validee' && lignesRetournables.length > 0 && possedePermission(profil, 'retours_fournisseurs', 'validation') && (
                <button type="button" className="bouton bouton--secondaire" onClick={() => setRetourOuvert(true)}>
                  Retour fournisseur
                </button>
              )}
              {achat.statut !== 'annulee' && peutValider && !achat.retours?.some((retour) => !retour.annule) && !achat.avoirs_utilises?.some((avoir) => !avoir.annule_at) && (
                <button type="button" className="bouton bouton--danger" onClick={() => setAction('annuler')}>
                  Annuler
                </button>
              )}
            </>
          )
        }
      />
      {message && <Alerte ton="succes">{message}</Alerte>}
      <BlocRequete {...requete} cartes={3} libelleChargement="Chargement de l’achat…">
        {(fiche) => (
          <>
            <div className="grille-indicateurs">
              <CarteIndicateur libelle="Montant total" valeur={formaterMontant(fiche.montant_total)} />
              <CarteIndicateur libelle="Montant réglé" valeur={formaterMontant(fiche.montant_regle)} precision="Règlements validés" />
              <CarteIndicateur
                libelle="Solde dû"
                valeur={formaterMontant(fiche.solde_restant)}
                ton={fiche.statut === 'validee' && !estNul(fiche.solde_restant) ? 'accent' : undefined}
              />
            </div>
            <div className="page-etroite">
              <FicheDonnees
                lignes={[
                  [
                    'Statut',
                    <span key="statut">
                      <PastilleStatut {...STATUTS_PRODUCTION[fiche.statut]} />
                      {fiche.statut_reception && <> <PastilleStatut {...STATUTS_RECEPTION[fiche.statut_reception]} /></>}
                    </span>,
                  ],
                  [
                    'Fournisseur',
                    activite !== 'general' && possedePermission(profil, 'fournisseurs') ? (
                      <Link key="fournisseur" to={`${cheminModule('fournisseurs')}/${fiche.fournisseur_id}`}>
                        {libelleReference(fournisseurs, fiche.fournisseur_id, 'Nom du fournisseur indisponible')}
                      </Link>
                    ) : (
                      libelleReference(fournisseurs, fiche.fournisseur_id, 'Nom du fournisseur indisponible')
                    ),
                  ],
                  ['Activité', fiche.activite ? LIBELLES_ACTIVITES[fiche.activite] : 'Général'],
                  ...(fiche.activite === 'production'
                    ? ([
                        ['Site', fiche.site_id ? libelleReference(sites, fiche.site_id, 'Nom du site indisponible') : null],
                        ['Campagne', fiche.campagne_id ? libelleReference(campagnes, fiche.campagne_id, 'Nom de la campagne indisponible') : null],
                      ] as [string, string | null][])
                    : []),
                  ...(fiche.activite === 'transformation'
                    ? ([['Unité', fiche.unite_transformation_id ? (unites.find((u) => u._id === fiche.unite_transformation_id)?.nom ?? null) : null]] as [string, string | null][])
                    : []),
                  ['Marchandises attendues le', fiche.date_reception_prevue && fiche.statut_reception !== 'recu' ? formaterDate(fiche.date_reception_prevue) : null],
                  ['Paiement prévu le', fiche.date_paiement_prevue && Number(fiche.solde_restant) > 0 ? formaterDate(fiche.date_paiement_prevue) : null],
                  ['Validé le', fiche.validated_at ? formaterDate(fiche.validated_at) : null],
                  ['Reçu le', fiche.recu_at ? formaterDate(fiche.recu_at) : null],
                  ['Annulé le', fiche.annulee_at ? formaterDate(fiche.annulee_at) : null],
                  ['Motif d’annulation', fiche.motif_annulation],
                ]}
              />
              {fiche.statut === 'validee' && possedePermission(profil, 'achats', 'saisie') && (fiche.statut_reception !== 'recu' || Number(fiche.solde_restant) > 0) && (
                <DatesPrevues
                  key={`${fiche.date_reception_prevue ?? ''}|${fiche.date_paiement_prevue ?? ''}`}
                  reception={fiche.statut_reception !== 'recu' ? dateVersSaisie(fiche.date_reception_prevue) : null}
                  paiement={Number(fiche.solde_restant) > 0 ? dateVersSaisie(fiche.date_paiement_prevue) : null}
                  onEnregistrer={async (dates) => {
                    await achatService.modifier(fiche._id, dates);
                    setMessage('Dates prévues enregistrées.');
                    requete.recharger();
                  }}
                />
              )}
            </div>

            <div className="section-fiche panneau">
              <h2 className="panneau__titre">Lignes</h2>
              <div className="tableau-defilant">
                <table className="tableau">
                  <thead>
                    <tr>
                      <th scope="col">Libellé</th>
                      <th scope="col">Nature</th>
                      <th scope="col" className="nombre">Quantité</th>
                      <th scope="col" className="nombre">Prix unitaire</th>
                      <th scope="col" className="nombre">Montant</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fiche.lignes.map((ligne) => {
                      const article = produit(ligne.produit_id);
                      return (
                        <tr key={ligne.ligne_id}>
                          <th scope="row">{ligne.libelle}</th>
                          <td>{ligne.produit_id ? (article ? `${article.nom}${article.stockable ? '' : ' (non stocké)'}` : 'Article') : 'Prestation'}</td>
                          <td className="nombre">
                            {formaterQuantite(ligne.quantite, ligne.format_id
                              ? article?.formats?.find((format) => format._id === ligne.format_id)?.libelle
                              : article?.unite_stock)}
                          </td>
                          <td className="nombre">{formaterMontant(ligne.prix_unitaire)}</td>
                          <td className="nombre">{formaterMontant(ligne.montant)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row" colSpan={4}>
                        Total
                      </th>
                      <td className="nombre">{formaterMontant(fiche.montant_total)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {possedePermission(profil, 'reglements_fournisseurs') && fiche.statut !== 'brouillon' && (
              <div className="section-fiche panneau">
                <h2 className="panneau__titre">Règlements</h2>
                {reglements.length === 0 ? (
                  <p className="texte-doux">Aucun règlement saisi pour cet achat.</p>
                ) : (
                  <table className="tableau">
                    <thead>
                      <tr>
                        <th scope="col">Date</th>
                        <th scope="col">Mode</th>
                        <th scope="col" className="nombre">Montant</th>
                        <th scope="col">Statut</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reglements.map((reglement) => (
                        <tr key={reglement._id}>
                          <th scope="row">
                            <Link to={`${cheminModule('reglements-fournisseurs')}/${reglement._id}`}>{formaterDate(reglement.date_paiement)}</Link>
                          </th>
                          <td>{LIBELLES_MODES[reglement.mode]}</td>
                          <td className="nombre">{formaterMontant(reglement.montant)}</td>
                          <td>
                            <PastilleStatut {...STATUTS_PRODUCTION[reglement.statut]} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {fiche.recu_at && consulteStock && (
              <div className="section-fiche panneau">
                <h2 className="panneau__titre">Mouvements de stock</h2>
                {mouvements.length === 0 ? (
                  <p className="texte-doux">Aucun mouvement trouvé pour cet achat.</p>
                ) : (
                  <table className="tableau">
                    <thead>
                      <tr>
                        <th scope="col">Date</th>
                        <th scope="col">Produit</th>
                        <th scope="col">Sens</th>
                        <th scope="col" className="nombre">Quantité</th>
                        <th scope="col">Nature</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mouvements.map((mouvement) => (
                        <tr key={mouvement._id}>
                          <th scope="row">
                            {activite === 'general' ? formaterDate(mouvement.date_mouvement) : (
                              <Link to={`${cheminModule('mouvements-stock')}/${mouvement._id}`}>{formaterDate(mouvement.date_mouvement)}</Link>
                            )}
                          </th>
                          <td>{produit(mouvement.produit_id)?.nom ?? mouvement.produit_nom ?? 'Produit hors catalogue'}</td>
                          <td className={mouvement.sens}>{LIBELLES_SENS[mouvement.sens]}</td>
                          <td className="nombre">
                            {formaterQuantite(mouvement.quantite, produit(mouvement.produit_id)?.formats
                              ?.find((format) => format._id === mouvement.format_id)?.libelle)}
                          </td>
                          <td>{mouvement.annule_mouvement_id ? 'Contre-écriture (annulation)' : 'Réception'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </>
        )}
      </BlocRequete>
      {!!achat?.avoirs_utilises?.length && <div className="carte">
        <h2>Avoirs utilisés</h2>
        <ul>{achat.avoirs_utilises.map((avoir) => <li key={avoir._id}>
          {formaterDate(avoir.date)} · {formaterMontant(avoir.montant)}
          {avoir.annule_at ? ' · Utilisation annulée' : peutUtiliserAvoir && (
            <button className="bouton bouton--secondaire bouton--petit" type="button" onClick={() => setAnnulerAvoir(avoir._id)}>Annuler l’utilisation</button>
          )}
        </li>)}</ul>
      </div>}
      {ouvrirAvoir && <DialogueAction titre="Utiliser un avoir fournisseur" libelleConfirmer="Utiliser l’avoir"
        onFermer={() => setOuvrirAvoir(false)} onConfirmer={async () => {
          const avoir = avoirs.donnees?.items.find((element) => element.retour_id === avoirChoisi);
          if (!avoir) throw new Error('Choisissez un avoir disponible.');
          try {
            await achatService.utiliserAvoir(id, {
              achat_source_id: avoir.achat_source_id, retour_id: avoir.retour_id, cle_idempotence: cleAvoir,
              montant: montantAvoir.trim().replace(',', '.'),
            });
          } catch (cause) { throw new Error(messageErreur(cause)); }
          setOuvrirAvoir(false); setAvoirChoisi(''); setMontantAvoir(''); setCleAvoir(crypto.randomUUID());
          setMessage('Avoir appliqué à l’achat.'); requete.recharger();
        }}>
        <BlocRequete {...avoirs} libelleChargement="Chargement des avoirs…">
          {({ items }) => items.length ? <>
            <ChampSelection libelle="Avoir disponible" value={avoirChoisi} onChange={(event) => {
              setAvoirChoisi(event.target.value);
              const avoir = items.find((element) => element.retour_id === event.target.value);
              setMontantAvoir(avoir && achat ? Number(avoir.solde) <= Number(achat.solde_restant) ? avoir.solde : achat.solde_restant : '');
            }} options={items.map((avoir) => ({ valeur: avoir.retour_id, libelle: `${avoir.motif} · ${formaterMontant(avoir.solde)}` }))} />
            <ChampFormulaire libelle="Montant à utiliser (FCFA)" inputMode="decimal" value={montantAvoir} onChange={(event) => setMontantAvoir(event.target.value)} />
          </> : <p>Aucun avoir disponible pour ce fournisseur.</p>}
        </BlocRequete>
      </DialogueAction>}
      {annulerAvoir && <DialogueAction titre="Annuler l’utilisation de l’avoir ?" libelleConfirmer="Annuler l’utilisation" danger motif
        onFermer={() => setAnnulerAvoir('')} onConfirmer={async (motif) => {
          try { await achatService.annulerAvoir(id, annulerAvoir, motif); }
          catch (cause) { throw new Error(messageErreur(cause)); }
          setAnnulerAvoir(''); requete.recharger();
        }} />}
      {!!achat?.retours?.length && (
        <div className="carte">
          <h2>Retours fournisseurs</h2>
          <ul>
            {achat.retours.map((retour) => (
              <li key={retour._id}>
                {formaterDate(retour.date)} · {retour.motif}
                {retour.reference_financiere && ` · ${retour.reference_financiere}`}
                {retour.avoir && Number(retour.avoir) > 0 ? ` · Avoir de ${formaterMontant(retour.avoir)}` : ''}
                {retour.remboursement ? ` · Remboursement de ${formaterMontant(retour.remboursement.montant)}` : ''}
                {retour.annule ? <span> · Annulé{retour.motif_annulation ? ` · ${retour.motif_annulation}` : ''}</span>
                  : achat.statut === 'validee' && possedePermission(profil, 'retours_fournisseurs', 'validation') && (
                    <button type="button" className="bouton bouton--secondaire" onClick={() => setRetourAAnnuler(retour._id)}>
                      Annuler le retour
                    </button>
                  )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {retourAAnnuler && (
        <DialogueAction titre="Annuler le retour fournisseur ?" libelleConfirmer="Annuler le retour" danger motif
          onFermer={() => setRetourAAnnuler('')} onConfirmer={async (motif) => {
            try { await achatService.annulerRetour(id, retourAAnnuler, motif); }
            catch (cause) { throw new Error(messageErreur(cause)); }
            setRetourAAnnuler(''); requete.recharger();
          }}>
          <p>Le stock et le solde de l’achat seront recalculés. Si le retour comporte un remboursement, son enregistrement sera annulé.</p>
        </DialogueAction>
      )}
      {retourOuvert && (
        <DialogueAction titre="Retour fournisseur" libelleConfirmer="Enregistrer le retour" motif
          onFermer={() => setRetourOuvert(false)} onConfirmer={retourner}>
          {lignesRetournables.map((ligne) => (
            <ChampFormulaire key={ligne.ligne_id} libelle={`Quantité à retourner · ${ligne.libelle}`} inputMode="decimal"
              value={quantitesRetour[ligne.ligne_id] ?? ''}
              onChange={(event) => setQuantitesRetour((actuel) => ({ ...actuel, [ligne.ligne_id]: event.target.value }))} />
          ))}
          <ChampSelection libelle="Suite donnée au retour" value={traitementRetour}
            options={[{ valeur: 'aucun', libelle: 'Sans effet financier' }, { valeur: 'avoir', libelle: 'Avoir fournisseur' },
              { valeur: 'remboursement', libelle: 'Remboursement reçu' }]}
            onChange={(event) => setTraitementRetour(event.target.value as TraitementRetour)} />
          {traitementRetour === 'remboursement' && <ChampSelection libelle="Mode du remboursement" options={OPTIONS_MODES}
            value={modeRetour} onChange={(event) => setModeRetour(event.target.value as ModePaiement)} />}
        </DialogueAction>
      )}
      {action && achat && actionTransactionAutorisee(action, peutValider, 'achats', achat) && (
        <DialogueAction
          titre={TEXTES[action].titre}
          libelleConfirmer={TEXTES[action].confirmer}
          danger={action === 'annuler'}
          motif={action === 'annuler'}
          onFermer={() => setAction(null)}
          onConfirmer={(motif) => executer(action, motif)}
        >
          <p>
            {action === 'valider'
              ? achat.lignes.some((ligne) => produit(ligne.produit_id)?.stockable)
                ? 'L’achat ne sera plus modifiable. Ses articles stockables seront à réceptionner pour entrer en stock.'
                : 'L’achat ne sera plus modifiable. Il ne comporte pas d’article stockable.'
              : action === 'receptionner'
                ? 'Toutes les quantités restantes seront reçues, sauf si vous indiquez les quantités par article.'
                : aRecu
                  ? 'L’achat reste dans l’historique et les quantités reçues sortent du stock, si le stock le permet. Un achat réglé exige d’abord l’annulation de ses règlements.'
                  : 'L’achat reste dans l’historique. Un achat réglé exige d’abord l’annulation de ses règlements.'}
          </p>
          {action === 'receptionner' && (
            <fieldset className="champ champ-cases">
              <legend className="champ__libelle">Quantités reçues</legend>
              <label className="champ-cases__option">
                <input type="checkbox" checked={partielle} onChange={(event) => setPartielle(event.target.checked)} />
                <span>Saisir les quantités par article</span>
              </label>
              {partielle && achat.lignes.filter((ligne) => produit(ligne.produit_id)?.stockable).map((ligne) => (
                <label key={ligne.ligne_id} className="champ">
                  <span className="champ__libelle">{ligne.libelle} · {ligne.quantite_recue} sur {ligne.quantite} reçus</span>
                  <input
                    inputMode="decimal"
                    value={quantitesRecues[ligne.ligne_id] ?? ''}
                    onChange={(event) => setQuantitesRecues((actuel) => ({ ...actuel, [ligne.ligne_id]: event.target.value }))}
                  />
                </label>
              ))}
            </fieldset>
          )}
        </DialogueAction>
      )}
    </section>
  );
}

/** Dates prévues de réception et de paiement : planning modifiable après validation, sans toucher aux montants. */
function DatesPrevues({ reception, paiement, onEnregistrer }: { reception: string | null; paiement: string | null; onEnregistrer: (dates: { date_reception_prevue?: string | null; date_paiement_prevue?: string | null }) => Promise<void> }) {
  const [dateReception, setDateReception] = useState(reception ?? '');
  const [datePaiement, setDatePaiement] = useState(paiement ?? '');
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');
  const modifie = (reception !== null && dateReception !== reception) || (paiement !== null && datePaiement !== paiement);
  return (
    <form
      className="formulaire panneau"
      onSubmit={(evenement) => {
        evenement.preventDefault();
        setEnvoi(true);
        setErreur('');
        onEnregistrer({
          ...(reception !== null ? { date_reception_prevue: dateReception || null } : {}),
          ...(paiement !== null ? { date_paiement_prevue: datePaiement || null } : {}),
        })
          .catch((cause: unknown) => setErreur(messageErreur(cause)))
          .finally(() => setEnvoi(false));
      }}
    >
      {erreur && <Alerte ton="erreur">{erreur}</Alerte>}
      <div className="grille-champs">
        {reception !== null && <ChampFormulaire libelle="Marchandises attendues le" type="date" value={dateReception} onChange={(evenement) => setDateReception(evenement.target.value)} />}
        {paiement !== null && <ChampFormulaire libelle="Paiement prévu le" type="date" value={datePaiement} onChange={(evenement) => setDatePaiement(evenement.target.value)} />}
      </div>
      <div className="formulaire__actions">
        <button type="submit" className="bouton bouton--secondaire bouton--petit" disabled={envoi || !modifie}>
          {envoi ? 'Enregistrement…' : 'Enregistrer les dates prévues'}
        </button>
      </div>
    </form>
  );
}
