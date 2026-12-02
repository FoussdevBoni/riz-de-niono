import { createHash } from 'node:crypto';
import { reglementFournisseurService, type ModePaiement } from '../../reglements-fournisseurs/services/reglementFournisseurService.js';
import { couvreActivite, couvreSiteOperation } from '../../authentification/services/authentificationService.js';
import mongoose, { Types, type ClientSession } from 'mongoose';

import { prochaineReference } from '../../../database/compteurs.js';

import { decimal, depuisDecimal, versDecimal, versObjectIds } from '../../../database/decimalMongo.js';
import { STATUTS_OPERATION, type StatutOperation } from '../../../database/operationValidableSchema.js';
import { executerTransaction } from '../../../database/transactionMongo.js';
import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { construirePage, type PageResultats, type ParametresPagination } from '../../../http/pagination/paginationUtils.js';
import {
  authentificationService,
  type ContexteSession,
} from '../../authentification/services/authentificationService.js';
import { fournisseurService } from '../../fournisseurs/services/fournisseurService.js';
import { journalOperationService } from '../../journal-operations/services/journalOperationService.js';
import { campagneAgricoleService } from '../../production/campagnes-agricoles/services/campagneAgricoleService.js';
import { siteProductionService } from '../../production/sites-production/services/siteProductionService.js';
import { produitService } from '../../produits/services/produitService.js';
import { formatProduitService } from '../../produits/services/formatProduitService.js';
import { stockService } from '../../stock/services/stockService.js';
import { uniteTransformationService } from '../../transformation/unites-transformation/services/uniteTransformationService.js';
import type { Activite } from '../../utilisateurs/services/utilisateurService.js';
import { AchatModel, type DocumentAchat } from '../models/achatModel.js';
import { STATUTS_RECEPTION, type StatutReception } from '../schemas/achatSchema.js';

export { STATUTS_OPERATION, STATUTS_RECEPTION, type StatutOperation, type StatutReception };

export interface LigneAchatSaisie {
  libelle: string;
  produit_id: string | null;
  format_id?: string | null;
  quantite: string;
  prix_unitaire: string;
}

export interface AchatPublic {
  _id: string;
  activite: Activite | null;
  fournisseur_id: string;
  date_achat: Date;
  site_id: string | null;
  campagne_id: string | null;
  unite_transformation_id: string | null;
  /** Dates prévues (planning) : alertes de réception et de paiement en retard. */
  date_reception_prevue: Date | null;
  date_paiement_prevue: Date | null;
  lignes: { ligne_id: string; libelle: string; produit_id: string | null; format_id: string | null; quantite: string; quantite_recue: string; quantite_retournee: string; prix_unitaire: string; montant: string }[];
  montant_total: string;
  /** Somme des règlements validés. */
  montant_regle: string;
  solde_restant: string;
  montant_retours: string;
  montant_avoirs_utilises: string;
  avoirs_utilises: { _id: string; achat_source_id: string; montant: string; date: Date; annule_at?: Date }[];
  retours: {
    _id: string;
    date: Date;
    motif: string;
    montant: string;
    traitement: DemandeRetourFournisseur['traitement'];
    avoir: string | null;
    annule: boolean;
    annule_at?: Date;
    motif_annulation?: string;
    reference_financiere?: string;
    remboursement: { montant: string; mode: string; date: Date } | null;
  }[];
  statut: StatutOperation;
  statut_reception: StatutReception | null;
  recu_at: Date | null;
  recu_par_id: string | null;
  validated_at: Date | null;
  validated_by_id: string | null;
  motif_annulation: string | null;
  annulee_at: Date | null;
  annulee_par_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface DemandeRetourFournisseur {
  cle_idempotence: string;
  motif: string;
  traitement: 'aucun' | 'avoir' | 'remboursement';
  mode?: ModePaiement;
  lignes: { ligne_id: string; quantite: string }[];
}

export interface EnregistrementAchat {
  cle_idempotence: string;
  reception?: 'tout' | { index: number; quantite: string }[];
  paiement?: { montant: string; mode: ModePaiement; date_paiement?: Date };
}

export interface DonneesAchat {
  activite?: Activite | null;
  fournisseur_id?: string;
  date_achat?: Date;
  site_id?: string | null;
  campagne_id?: string | null;
  unite_transformation_id?: string | null;
  date_reception_prevue?: Date | null;
  date_paiement_prevue?: Date | null;
  lignes?: LigneAchatSaisie[];
}

const versChaine = (id: unknown) => (id ? String(id) : null);

function quantiteRecue(achat: DocumentAchat, ligne: DocumentAchat['lignes'][number]): string {
  const recue = depuisDecimal(ligne.quantite_recue) ?? '0';
  // Anciennes réceptions complètes, avant l'enregistrement des lots.
  if (achat.statut_reception === 'recu' && !achat.receptions?.length && ligne.produit_id) {
    return depuisDecimal(ligne.quantite)!;
  }
  return recue;
}

function soldeAchat(achat: Pick<DocumentAchat, 'montant_total' | 'montant_regle' | 'montant_retours' | 'montant_recupere' | 'montant_avoirs_utilises'>): string {
  return decimal.soustraire(
    decimal.additionner(depuisDecimal(achat.montant_total) ?? '0', depuisDecimal(achat.montant_recupere) ?? '0'),
    decimal.additionner(depuisDecimal(achat.montant_regle) ?? '0', depuisDecimal(achat.montant_retours) ?? '0',
      depuisDecimal(achat.montant_avoirs_utilises) ?? '0'),
  );
}

function formater(achat: DocumentAchat): AchatPublic {
  const montantTotal = depuisDecimal(achat.montant_total)!;
  const montantRegle = depuisDecimal(achat.montant_regle) ?? '0';
  return {
    _id: String(achat._id),
    activite: achat.activite ?? null,
    fournisseur_id: String(achat.fournisseur_id),
    date_achat: achat.date_achat,
    site_id: versChaine(achat.site_id),
    campagne_id: versChaine(achat.campagne_id),
    unite_transformation_id: versChaine(achat.unite_transformation_id),
    date_reception_prevue: achat.date_reception_prevue ?? null,
    date_paiement_prevue: achat.date_paiement_prevue ?? null,
    lignes: achat.lignes.map((ligne) => {
      const quantite = depuisDecimal(ligne.quantite)!;
      const prixUnitaire = depuisDecimal(ligne.prix_unitaire)!;
      return {
        ligne_id: String(ligne.ligne_id),
        libelle: ligne.libelle,
        produit_id: versChaine(ligne.produit_id),
        format_id: versChaine(ligne.format_id),
        quantite,
        quantite_recue: quantiteRecue(achat, ligne),
        quantite_retournee: depuisDecimal(ligne.quantite_retournee) ?? '0',
        prix_unitaire: prixUnitaire,
        montant: decimal.multiplier(quantite, prixUnitaire),
      };
    }),
    montant_total: decimal.normaliser(montantTotal),
    montant_regle: decimal.normaliser(montantRegle),
    solde_restant: soldeAchat(achat),
    montant_retours: depuisDecimal(achat.montant_retours) ?? '0',
    montant_avoirs_utilises: depuisDecimal(achat.montant_avoirs_utilises) ?? '0',
    avoirs_utilises: (achat.avoirs_utilises ?? []).map((utilisation) => ({
      _id: String(utilisation.utilisation_id), achat_source_id: String(utilisation.achat_source_id),
      montant: depuisDecimal(utilisation.montant)!, date: utilisation.date, annule_at: utilisation.annule_at,
    })),
    retours: (achat.retours ?? []).map((retour) => ({
      _id: String(retour.retour_id),
      date: retour.date,
      motif: retour.motif,
      montant: depuisDecimal(retour.montant)!,
      traitement: retour.traitement,
      avoir: depuisDecimal(retour.avoir),
      annule: Boolean(retour.annule), annule_at: retour.annule_at, motif_annulation: retour.motif_annulation,
      remboursement: retour.remboursement?.montant ? {
        montant: depuisDecimal(retour.remboursement.montant)!,
        mode: retour.remboursement.mode,
        date: retour.remboursement.date,
      } : null,
    })),
    statut: achat.statut,
    statut_reception: achat.statut_reception ?? null,
    recu_at: achat.recu_at ?? null,
    recu_par_id: versChaine(achat.recu_par_id),
    validated_at: achat.validated_at ?? null,
    validated_by_id: versChaine(achat.validated_by_id),
    motif_annulation: achat.motif_annulation ?? null,
    annulee_at: achat.annulee_at ?? null,
    annulee_par_id: versChaine(achat.annulee_par_id),
    created_at: achat.created_at,
    updated_at: achat.updated_at,
  };
}

function montantTotal(lignes: readonly LigneAchatSaisie[]): string {
  return decimal.additionner(...lignes.map((ligne) => decimal.multiplier(ligne.quantite, ligne.prix_unitaire)));
}

function versLignes(lignes: readonly LigneAchatSaisie[]) {
  return lignes.map((ligne) => ({
    ligne_id: new Types.ObjectId(),
    libelle: ligne.libelle,
    produit_id: ligne.produit_id,
    format_id: ligne.format_id ?? null,
    quantite: versDecimal(ligne.quantite),
    prix_unitaire: versDecimal(ligne.prix_unitaire),
  }));
}

/** Achat visible : activité dans le périmètre, et site couvert s'il est affecté à un site. */
function estVisible(contexte: ContexteSession, achat: Pick<DocumentAchat, 'activite' | 'site_id'>): boolean {
  return (
    couvreActivite(contexte, achat.activite) &&
    couvreSiteOperation(contexte, achat.site_id ? String(achat.site_id) : null)
  );
}

async function trouverVisible(contexte: ContexteSession, id: string): Promise<DocumentAchat> {
  const achat = await AchatModel.findById(id).lean<DocumentAchat>();
  if (!achat || !estVisible(contexte, achat)) throw erreurs.ressourceIntrouvable('Achat introuvable.');
  return achat;
}

/** Traduction d'estVisible en filtre de liste ; une activité demandée hors périmètre renvoie 403. */
function filtreVisibilite(contexte: ContexteSession, activite?: Activite | 'general'): Record<string, unknown> {
  if (activite && !couvreActivite(contexte, activite === 'general' ? null : activite)) {
    throw erreurs.accesRefuse(`Votre périmètre n'inclut pas l'activité ${activite}.`);
  }
  const filtre: Record<string, unknown> = { activite: activite === 'general' ? null : activite ?? { $in: contexte.perimetre_general ? [...contexte.activites, null] : contexte.activites } };
  if (authentificationService.estLimiteAuxSites(contexte)) {
    const sites = versObjectIds(contexte.site_ids);
      filtre.site_id = { $in: contexte.perimetre_general ? [...sites, null] : sites };
  }
  return filtre;
}

/**
 * Contrôles d'une saisie complète (création ou état résultant d'une modification) :
 * activité du périmètre, fournisseur actif, rattachements propres à l'activité, produits achetables.
 * nouvelleUnite : l'unité de transformation n'est contrôlée (existante et active) que pour une nouvelle
 * affectation, afin qu'un achat déjà lié à une unité archivée reste modifiable et validable.
 */
async function verifierSaisie(
  contexte: ContexteSession,
  achat: Required<DonneesAchat>,
  { nouvelleUnite = true }: { nouvelleUnite?: boolean } = {},
): Promise<void> {
  if (!achat.site_id && !couvreSiteOperation(contexte, null)) {
    throw erreurs.accesRefuse('Votre périmètre ne couvre pas les opérations sans site.');
  }
  if (!couvreActivite(contexte, achat.activite)) {
    throw erreurs.accesRefuse(achat.activite
      ? `Votre périmètre n'inclut pas l'activité ${achat.activite}.`
      : 'Votre périmètre ne couvre pas les achats généraux.');
  }
  if (achat.lignes.length === 0) {
    throw erreurs.donneesInvalides('Un achat contient au moins une ligne.', { champ: 'lignes' });
  }
  if (achat.activite !== 'production' && (achat.site_id || achat.campagne_id)) {
    throw erreurs.donneesInvalides('Le site et la campagne ne s’appliquent qu’aux achats de production.', {
      champ: achat.site_id ? 'site_id' : 'campagne_id',
    });
  }
  if (achat.activite !== 'transformation' && achat.unite_transformation_id) {
    throw erreurs.donneesInvalides('L’unité de transformation ne s’applique qu’aux achats de transformation.', {
      champ: 'unite_transformation_id',
    });
  }
  await fournisseurService.verifierFournisseurAttribuable(achat.fournisseur_id);
  if (achat.site_id) {
    authentificationService.exigerSite(contexte, achat.site_id);
    await siteProductionService.verifierSitesAttribuables([achat.site_id], 'site_id');
  }
  if (achat.campagne_id) {
    if (achat.site_id) await campagneAgricoleService.verifierRattachement(achat.campagne_id, achat.site_id);
    else await campagneAgricoleService.verifierCampagneUtilisable(achat.campagne_id);
  }
  if (achat.unite_transformation_id && nouvelleUnite) {
    await uniteTransformationService.verifierUniteAttribuable(achat.unite_transformation_id);
  }
  for (const [index, ligne] of achat.lignes.entries()) {
    if (ligne.format_id) {
      const champ = `lignes[${index}].format_id`;
      if (!ligne.produit_id) throw erreurs.donneesInvalides('Sélectionnez le produit associé au format.', { champ });
      const format = await formatProduitService.lirePourProduit(ligne.produit_id, ligne.format_id, undefined, champ);
      if (!format.actif) throw erreurs.donneesInvalides('Ce format est archivé.', { champ });
    }
    if (ligne.produit_id) {
      await produitService.verifierProduitAchetable(ligne.produit_id, achat.activite, `lignes[${index}].produit_id`);
    }
  }
}

function lignesSaisies(achat: DocumentAchat): LigneAchatSaisie[] {
  return achat.lignes.map((ligne) => ({
    libelle: ligne.libelle,
    produit_id: versChaine(ligne.produit_id),
    format_id: versChaine(ligne.format_id),
    quantite: depuisDecimal(ligne.quantite)!,
    prix_unitaire: depuisDecimal(ligne.prix_unitaire)!,
  }));
}

function erreurAchatNonValide(statut: StatutOperation) {
  return erreurs.conflit('achat_non_valide', `L’achat doit être validé (statut actuel : ${statut}).`, { statut });
}

/** Achat validé dont il reste à payer : total + récupéré − (réglé + retours + avoirs utilisés), comme soldeAchat. */
export const EXPRESSION_RESTE_A_PAYER = {
  $gt: [
    { $add: ['$montant_total', { $ifNull: ['$montant_recupere', 0] }] },
    { $add: ['$montant_regle', { $ifNull: ['$montant_retours', 0] }, { $ifNull: ['$montant_avoirs_utilises', 0] }] },
  ],
};

export const SUIVIS_ACHAT = ['a_recevoir', 'reception_en_retard', 'a_payer', 'paiement_en_retard'] as const;
export type SuiviAchat = (typeof SUIVIS_ACHAT)[number];

/** Filtre de suivi : marchandises attendues, réceptions en retard, reste à payer, paiements prévus dépassés. */
export function filtreSuiviAchat(suivi: SuiviAchat, maintenant = new Date()): Record<string, unknown> {
  const valide = { statut: 'validee' };
  if (suivi === 'a_recevoir') return { ...valide, statut_reception: { $in: ['en_cours', 'partiel'] } };
  if (suivi === 'reception_en_retard') return { ...valide, statut_reception: { $in: ['en_cours', 'partiel'] }, date_reception_prevue: { $ne: null, $lte: maintenant } };
  if (suivi === 'a_payer') return { ...valide, $expr: EXPRESSION_RESTE_A_PAYER };
  return { ...valide, $expr: EXPRESSION_RESTE_A_PAYER, date_paiement_prevue: { $ne: null, $lte: maintenant } };
}

/**
 * Service du module achats, partagé par les trois activités.
 * Statut de l'achat : brouillon → validee → annulee. Statut de réception (achats d'articles
 * stockables) : en_cours dès la validation, puis recu ; le passage à recu fait entrer les lignes
 * stockables en stock dans la même transaction. Le montant réglé est tenu à partir des règlements validés.
 */
export const achatService = {
  async lister(
    contexte: ContexteSession,
    filtres: { activite?: Activite | 'general'; fournisseur_id?: string; statut?: StatutOperation; statut_reception?: StatutReception; suivi?: SuiviAchat },
    pagination: ParametresPagination,
  ): Promise<PageResultats<AchatPublic>> {
    const visibilite = filtreVisibilite(contexte, filtres.activite);
    const filtre: Record<string, unknown> = filtres.suivi ? { $and: [visibilite, filtreSuiviAchat(filtres.suivi)] } : visibilite;
    if (filtres.fournisseur_id) filtre.fournisseur_id = filtres.fournisseur_id;
    if (filtres.statut) filtre.statut = filtres.statut;
    if (filtres.statut_reception) filtre.statut_reception = filtres.statut_reception;
    const [achats, total] = await Promise.all([
      AchatModel.find(filtre).sort({ date_achat: -1, _id: -1 }).skip(pagination.saut).limit(pagination.taille_page).lean<DocumentAchat[]>(),
      AchatModel.countDocuments(filtre),
    ]);
    return construirePage(achats.map(formater), total, pagination);
  },

  async consulter(contexte: ContexteSession, id: string): Promise<AchatPublic> {
    const achat = await trouverVisible(contexte, id);
    const fiche = formater(achat);
    const retours = achat.retours ?? [];
    if (!retours.length) return fiche;
    const db = mongoose.connection.db!;
    const ids = retours.map((retour) => retour.retour_id);
    const projection = { projection: { reference: 1 } };
    const [avoirs, paiements] = await Promise.all([
      db.collection('avoirs').find({ _id: { $in: ids }, achat_id: achat._id, 'origine.type': 'retour_fournisseur' }, projection).toArray(),
      db.collection('paiements').find({ _id: { $in: ids }, 'contexte.achat_id': achat._id, nature: 'remboursement_fournisseur' }, projection).toArray(),
    ]);
    const references = new Map([...avoirs, ...paiements].map((operation) => [String(operation._id), String(operation.reference)]));
    for (const retour of fiche.retours) retour.reference_financiere = references.get(retour._id);
    return fiche;
  },

  async creer(
    contexte: ContexteSession,
    donnees: Required<Pick<DonneesAchat, 'fournisseur_id' | 'date_achat' | 'lignes'>> & DonneesAchat,
    enregistrement?: EnregistrementAchat,
  ): Promise<AchatPublic> {
    const achat: Required<DonneesAchat> = {
      activite: donnees.activite ?? null,
      fournisseur_id: donnees.fournisseur_id,
      date_achat: donnees.date_achat,
      site_id: donnees.site_id ?? null,
      campagne_id: donnees.campagne_id ?? null,
      unite_transformation_id: donnees.unite_transformation_id ?? null,
      date_reception_prevue: donnees.date_reception_prevue ?? null,
      date_paiement_prevue: donnees.date_paiement_prevue ?? null,
      lignes: donnees.lignes,
    };
    if (enregistrement && !authentificationService.possedePermission(contexte, 'achats', 'validation')) {
      throw erreurs.accesRefuse('Vous ne pouvez pas valider un achat.');
    }
    if (enregistrement?.paiement && (
      !authentificationService.possedePermission(contexte, 'reglements_fournisseurs', 'saisie') ||
      !authentificationService.possedePermission(contexte, 'reglements_fournisseurs', 'validation')
    )) {
      throw erreurs.accesRefuse('Vous ne pouvez pas enregistrer et valider ce règlement.');
    }
    const cle = enregistrement ? createHash('sha256').update(JSON.stringify([
      contexte.utilisateur_id, enregistrement.cle_idempotence,
    ])).digest('hex') : undefined;
    const empreinte = enregistrement ? createHash('sha256').update(JSON.stringify([achat, enregistrement])).digest('hex') : undefined;
    const retrouver = async () => {
      if (!cle) return null;
      const existe = await AchatModel.findOne({ cle_idempotence: cle }).lean<DocumentAchat>();
      if (!existe) return null;
      if (!estVisible(contexte, existe)) throw erreurs.ressourceIntrouvable('Achat introuvable.');
      if (existe.empreinte_creation !== empreinte) {
        throw erreurs.conflit('cle_idempotence_reutilisee', 'Cette clé correspond à un autre achat.');
      }
      return formater(existe);
    };
    const existant = await retrouver();
    if (existant) return existant;
    await verifierSaisie(contexte, achat);
    const total = montantTotal(achat.lignes);
    const stockables = enregistrement
      ? await produitService.lireStockables(achat.lignes.flatMap((ligne) => ligne.produit_id ? [ligne.produit_id] : []))
      : new Set<string>();
    const lignes = versLignes(achat.lignes);
    const reception = enregistrement?.reception;
    const receptionPartielle = Array.isArray(reception) ? {
      cle_idempotence: enregistrement!.cle_idempotence,
      lignes: reception.map(({ index, quantite }) => {
        const ligne = lignes[index];
        if (!ligne) throw erreurs.donneesInvalides('Cette ligne d’achat est introuvable.', { champ: 'reception' });
        return { ligne_id: String(ligne.ligne_id), quantite };
      }),
    } : undefined;
    const paiement = enregistrement?.paiement;
    if (paiement?.montant === 'tout' && decimal.comparer(total, '0') <= 0) {
      throw erreurs.donneesInvalides('Le montant à régler doit être supérieur à zéro.', { champ: 'montant' });
    }
    try {
      const id = await executerTransaction(async (session) => {
        const [cree] = await AchatModel.create([{
          ...achat,
          lignes,
          montant_total: versDecimal(total),
          montant_regle: versDecimal('0'),
          ...(enregistrement ? {
            statut: 'validee',
            statut_reception: stockables.size ? 'en_cours' : null,
            validated_at: new Date(),
            validated_by_id: contexte.utilisateur_id,
            cle_idempotence: cle,
            empreinte_creation: empreinte,
          } : { statut: 'brouillon' }),
        }], { session });
        const achatId = String(cree._id);
        await journalOperationService.enregistrer({
          utilisateur_id: contexte.utilisateur_id, action: 'creation', collection: 'achats', document_id: achatId,
        }, session);
        if (enregistrement) {
          await journalOperationService.enregistrer({
            utilisateur_id: contexte.utilisateur_id, action: 'validation', collection: 'achats', document_id: achatId,
          }, session);
        }
        if (receptionPartielle || (reception === 'tout' && stockables.size)) {
          await achatService.receptionnerDansTransaction(contexte, achatId, receptionPartielle, session);
        }
        if (paiement) {
          await reglementFournisseurService.enregistrerValideDansTransaction(contexte, {
            ...paiement, montant: paiement.montant === 'tout' ? total : paiement.montant, date_paiement: paiement.date_paiement ?? achat.date_achat,
            achat_id: achatId, activite: achat.activite, site_id: achat.site_id,
          }, session);
        }
        return achatId;
      });
      return achatService.consulter(contexte, id);
    } catch (cause) {
      if ((cause as { code?: number }).code !== 11000) throw cause;
      const concurrent = await retrouver();
      if (!concurrent) throw cause;
      return concurrent;
    }
  },

  /** Seul un brouillon se modifie. Les lignes transmises remplacent toutes les lignes. */
  async modifier(contexte: ContexteSession, id: string, donnees: DonneesAchat): Promise<AchatPublic> {
    const achat = await trouverVisible(contexte, id);
    // Les dates prévues sont du planning, pas de la comptabilité : elles restent modifiables après validation.
    const champsFournis = Object.entries(donnees).filter(([, valeur]) => valeur !== undefined).map(([champ]) => champ);
    if (achat.statut === 'validee' && champsFournis.length > 0 && champsFournis.every((champ) => champ === 'date_reception_prevue' || champ === 'date_paiement_prevue')) {
      await executerTransaction(async (session) => {
        await AchatModel.updateOne({ _id: id, statut: 'validee' }, { $set: Object.fromEntries(champsFournis.map((champ) => [champ, donnees[champ as keyof DonneesAchat]])) }, { session });
        await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'achats', document_id: id }, session);
      });
      return achatService.consulter(contexte, id);
    }
    if (achat.statut !== 'brouillon') {
      throw erreurs.conflit('operation_non_modifiable', `Un achat au statut ${achat.statut} ne peut plus être modifié.`, {
        statut: achat.statut,
      });
    }
    const resultat: Required<DonneesAchat> = {
      activite: donnees.activite === undefined ? achat.activite ?? null : donnees.activite,
      fournisseur_id: donnees.fournisseur_id ?? String(achat.fournisseur_id),
      date_achat: donnees.date_achat ?? achat.date_achat,
      site_id: donnees.site_id !== undefined ? donnees.site_id : versChaine(achat.site_id),
      campagne_id: donnees.campagne_id !== undefined ? donnees.campagne_id : versChaine(achat.campagne_id),
      unite_transformation_id:
        donnees.unite_transformation_id !== undefined ? donnees.unite_transformation_id : versChaine(achat.unite_transformation_id),
      date_reception_prevue: donnees.date_reception_prevue !== undefined ? donnees.date_reception_prevue : (achat.date_reception_prevue ?? null),
      date_paiement_prevue: donnees.date_paiement_prevue !== undefined ? donnees.date_paiement_prevue : (achat.date_paiement_prevue ?? null),
      lignes: donnees.lignes ?? lignesSaisies(achat),
    };
    await verifierSaisie(contexte, resultat, {
      nouvelleUnite: resultat.unite_transformation_id !== versChaine(achat.unite_transformation_id),
    });

    const modifications: Record<string, unknown> = {};
    for (const champ of ['activite', 'fournisseur_id', 'date_achat', 'site_id', 'campagne_id', 'unite_transformation_id', 'date_reception_prevue', 'date_paiement_prevue'] as const) {
      if (donnees[champ] !== undefined) modifications[champ] = donnees[champ];
    }
    if (donnees.lignes !== undefined) {
      modifications.lignes = versLignes(donnees.lignes);
      modifications.montant_total = versDecimal(montantTotal(donnees.lignes));
    }
    if (Object.keys(modifications).length === 0) return formater(achat);

    await executerTransaction(async (session) => {
      const maj = await AchatModel.updateOne({ _id: id, statut: 'brouillon' }, { $set: modifications }, { session });
      if (maj.matchedCount === 0) throw erreurs.conflit('statut_modifie', 'Le statut de l’achat a changé : relire la fiche.');
      await journalOperationService.enregistrer(
        { utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'achats', document_id: id },
        session,
      );
    });
    return achatService.consulter(contexte, id);
  },

  /** brouillon → validee. Un achat d'articles stockables commence avec statut_reception = en_cours. */
  async valider(contexte: ContexteSession, id: string): Promise<AchatPublic> {
    const achat = await trouverVisible(contexte, id);
    if (achat.statut === 'validee') return formater(achat);
    if (achat.statut === 'annulee') {
      throw erreurs.conflit('transition_invalide', 'Un achat annulé ne peut pas être validé.', { statut: achat.statut });
    }
    const lignes = lignesSaisies(achat);
    await verifierSaisie(contexte, {
      activite: achat.activite ?? null,
      fournisseur_id: String(achat.fournisseur_id),
      date_achat: achat.date_achat,
      site_id: versChaine(achat.site_id),
      campagne_id: versChaine(achat.campagne_id),
      unite_transformation_id: versChaine(achat.unite_transformation_id),
      date_reception_prevue: achat.date_reception_prevue ?? null,
      date_paiement_prevue: achat.date_paiement_prevue ?? null,
      lignes,
    }, { nouvelleUnite: false });
    const stockables = await produitService.lireStockables(lignes.flatMap((ligne) => (ligne.produit_id ? [ligne.produit_id] : [])));

    await executerTransaction(async (session) => {
      const reservation = await AchatModel.updateOne(
        { _id: id, statut: 'brouillon' },
        {
          $set: {
            statut: 'validee',
            statut_reception: stockables.size > 0 ? 'en_cours' : null,
            validated_at: new Date(),
            validated_by_id: contexte.utilisateur_id,
          },
        },
        { session },
      );
      if (reservation.matchedCount === 0) return;
      await journalOperationService.enregistrer(
        { utilisateur_id: contexte.utilisateur_id, action: 'validation', collection: 'achats', document_id: id },
        session,
      );
    });
    return terminerTransition(contexte, id, (a) => a.statut === 'validee');
  },

  /** Enregistre les quantités d'une réception et leurs entrées valorisées dans la même transaction. */
  async receptionner(
    contexte: ContexteSession,
    id: string,
    demande?: { lignes: { ligne_id: string; quantite: string }[]; cle_idempotence: string },
  ): Promise<AchatPublic> {
    await executerTransaction((session) => achatService.receptionnerDansTransaction(contexte, id, demande, session));
    return achatService.consulter(contexte, id);
  },

  async receptionnerDansTransaction(
    contexte: ContexteSession,
    id: string,
    demande: { lignes: { ligne_id: string; quantite: string }[]; cle_idempotence: string } | undefined,
    session: ClientSession,
  ): Promise<void> {
    if (demande && (!demande.lignes.length || new Set(demande.lignes.map((l) => l.ligne_id)).size !== demande.lignes.length)) {
      throw erreurs.donneesInvalides('Indiquez une quantité pour chaque ligne réceptionnée, sans doublon.', { champ: 'lignes' });
    }
    const achat = await AchatModel.findById(id).session(session).lean<DocumentAchat>();
    if (!achat || !estVisible(contexte, achat)) throw erreurs.ressourceIntrouvable('Achat introuvable.');
    if (achat.statut !== 'validee') throw erreurAchatNonValide(achat.statut);
    const existante = demande && achat.receptions?.find((r) => r.cle_idempotence === demande.cle_idempotence);
    if (existante && demande) {
      const conforme = existante.lignes.length === demande.lignes.length && demande.lignes.every((ligne) =>
        existante.lignes.some((l) => String(l.ligne_id) === ligne.ligne_id && decimal.comparer(depuisDecimal(l.quantite)!, ligne.quantite) === 0),
      );
      if (!conforme) throw erreurs.conflit('cle_idempotence_reutilisee', 'Cette clé correspond à une autre réception.');
      return;
    }
    if (achat.statut_reception === 'recu' && !demande) return;
    if (achat.statut_reception !== 'en_cours' && achat.statut_reception !== 'partiel') {
      throw erreurs.conflit('reception_sans_objet', 'Cet achat n’a plus d’articles à réceptionner.');
    }
    const produits = achat.lignes.flatMap((l) => l.produit_id ? [String(l.produit_id)] : []);
    const stockables = await produitService.lireStockables(produits);
    const lignesStockables = achat.lignes.filter((l) => l.produit_id && stockables.has(String(l.produit_id)));
    const restant = new Map(lignesStockables.map((l) => [
      String(l.ligne_id),
      decimal.soustraire(depuisDecimal(l.quantite)!, depuisDecimal(l.quantite_recue) ?? '0'),
    ]));
    const lignes = demande?.lignes ?? Array.from(restant, ([ligne_id, quantite]) => ({ ligne_id, quantite }))
      .filter((l) => decimal.comparer(l.quantite, '0') > 0);
    const quantites = new Map(lignes.map((l) => [l.ligne_id, l.quantite]));
    if (!lignes.length) {
      throw erreurs.conflit('reception_sans_objet', 'Cet achat n’a plus d’articles à réceptionner.');
    }
    for (const { ligne_id, quantite } of lignes) {
      const disponible = restant.get(ligne_id);
      if (disponible === undefined || decimal.comparer(quantite, '0') <= 0 || decimal.comparer(quantite, disponible) > 0) {
        throw erreurs.donneesInvalides('Vérifiez la ligne et la quantité restante à réceptionner.', { champ: 'lignes' });
      }
    }
    const complete = Array.from(restant, ([ligneId, q]) => decimal.comparer(q, quantites.get(ligneId) ?? '0') === 0).every(Boolean);
    const receptionId = new Types.ObjectId();
    const date = new Date();
    await AchatModel.updateOne(
      { _id: id },
      {
        $set: {
          lignes: achat.lignes.map((l) => ({
            ...l,
            quantite_recue: versDecimal(decimal.additionner(depuisDecimal(l.quantite_recue) ?? '0', quantites.get(String(l.ligne_id)) ?? '0')),
          })),
          statut_reception: complete ? 'recu' : 'partiel',
          ...(complete ? { recu_at: date, recu_par_id: contexte.utilisateur_id } : {}),
        },
        $push: { receptions: {
          reception_id: receptionId, date, par_id: contexte.utilisateur_id, cle_idempotence: demande?.cle_idempotence,
          lignes: lignes.map((l) => ({ ...l, quantite: versDecimal(l.quantite) })),
        } },
      },
      { session },
    );
    await stockService.enregistrerMouvements(
      { type: 'achat', id },
      lignesStockables.flatMap((l) => {
        const ligneId = String(l.ligne_id);
        const quantite = quantites.get(ligneId);
        return quantite ? [{
          produit_id: String(l.produit_id),
          format_id: versChaine(l.format_id),
          sens: 'entree' as const,
          quantite,
          ligne_id: ligneId,
          cle_suffixe: String(receptionId),
          cout: { statut: 'connu' as const, valeur: decimal.multiplier(quantite, depuisDecimal(l.prix_unitaire)!) },
        }] : [];
      }),
      contexte,
      session,
    );
    await journalOperationService.enregistrer(
      { utilisateur_id: contexte.utilisateur_id, action: 'reception', collection: 'achats', document_id: id },
      session,
    );
  },

  async avoirsDisponibles(contexte: ContexteSession, id: string) {
    const cible = await trouverVisible(contexte, id);
    const avoirs = await mongoose.connection.db!.collection<{
      _id: Types.ObjectId;
      achat_id: Types.ObjectId;
      fournisseur_id: Types.ObjectId;
      statut: string;
      motif: string;
      date: Date;
      montant_initial: Types.Decimal128;
      montant_utilise: Types.Decimal128;
      montant_rembourse: Types.Decimal128;
    }>('avoirs').find({
      achat_id: { $ne: cible._id }, fournisseur_id: cible.fournisseur_id, statut: 'actif',
    }).sort({ date: 1, _id: 1 }).toArray();
    const achats = await AchatModel.find({
      _id: { $in: avoirs.map((avoir) => avoir.achat_id) }, statut: 'validee',
    }).lean<DocumentAchat[]>();
    const visibles = new Set(achats.filter((achat) => estVisible(contexte, achat)).map((achat) => String(achat._id)));
    return avoirs.filter((avoir) => visibles.has(String(avoir.achat_id))).map((avoir) => ({
      achat_source_id: String(avoir.achat_id), retour_id: String(avoir._id), motif: avoir.motif, date: avoir.date,
      solde: decimal.soustraire(
        decimal.soustraire(depuisDecimal(avoir.montant_initial)!, depuisDecimal(avoir.montant_utilise) ?? '0'),
        depuisDecimal(avoir.montant_rembourse) ?? '0',
      ),
    }));
  },

  async utiliserAvoir(contexte: ContexteSession, id: string, donnees: { achat_source_id: string; retour_id: string; montant: string; cle: string }): Promise<AchatPublic> {
    await executerTransaction(async (session) => {
      const cible = await AchatModel.findById(id).session(session).lean<DocumentAchat>();
      if (!cible || !estVisible(contexte, cible)) throw erreurs.ressourceIntrouvable('Achat introuvable.');
      if (cible.statut !== 'validee') throw erreurAchatNonValide(cible.statut);
      const existe = cible.avoirs_utilises?.find((utilisation) => utilisation.cle === donnees.cle);
      if (existe) {
        if (String(existe.retour_id) !== donnees.retour_id || String(existe.achat_source_id) !== donnees.achat_source_id ||
          decimal.comparer(depuisDecimal(existe.montant)!, donnees.montant) !== 0) {
          throw erreurs.conflit('cle_idempotence_reutilisee', 'Cette clé correspond à une autre utilisation.');
        }
        return;
      }
      const source = await AchatModel.findById(donnees.achat_source_id).session(session).lean<DocumentAchat>();
      if (!source || !estVisible(contexte, source) || source.statut !== 'validee' || id === donnees.achat_source_id ||
        String(source.fournisseur_id) !== String(cible.fournisseur_id)) throw erreurs.ressourceIntrouvable('Avoir fournisseur introuvable.');
      const retour = source.retours?.find((element) => String(element.retour_id) === donnees.retour_id && !element.annule && element.traitement === 'avoir');
      if (!retour) throw erreurs.ressourceIntrouvable('Avoir fournisseur introuvable.');
      const disponible = decimal.soustraire(depuisDecimal(retour.avoir) ?? '0', depuisDecimal(retour.avoir_utilise) ?? '0');
      if (decimal.comparer(donnees.montant, '0') <= 0 || decimal.comparer(donnees.montant, disponible) > 0 ||
        decimal.comparer(donnees.montant, soldeAchat(cible)) > 0) {
        throw erreurs.conflit('montant_superieur_au_solde', 'Le montant dépasse le solde disponible de l’avoir ou de l’achat.');
      }
      const montant = versDecimal(donnees.montant);
      const utilisation = {
        achat_source_id: source._id, retour_id: retour.retour_id, cle: donnees.cle,
        montant, utilisation_id: new Types.ObjectId(), date: new Date(),
      };
      const avoirs = mongoose.connection.db!.collection<{ _id: Types.ObjectId; utilisations: Record<string, unknown>[] }>('avoirs');
      const majAvoir = await avoirs.updateOne({ _id: retour.retour_id, fournisseur_id: source.fournisseur_id, statut: 'actif' }, {
        $inc: { montant_utilise: montant },
        $set: { statut: decimal.comparer(disponible, donnees.montant) === 0 ? 'solde' : 'actif', updated_at: utilisation.date },
        $push: { utilisations: { ...utilisation, achat_id: cible._id, annulee: false } },
      }, { session });
      if (!majAvoir.matchedCount) throw erreurs.ressourceIntrouvable('Avoir fournisseur introuvable dans le registre.');
      await AchatModel.updateOne({ _id: source._id, 'retours.retour_id': retour.retour_id }, { $inc: { 'retours.$.avoir_utilise': montant } }, { session });
      await AchatModel.updateOne({ _id: cible._id }, {
        $inc: { montant_avoirs_utilises: montant },
        $push: { avoirs_utilises: utilisation },
      }, { session });
      await journalOperationService.enregistrer({
        utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'achats', document_id: id,
      }, session);
    });
    return achatService.consulter(contexte, id);
  },

  async annulerUtilisationAvoir(contexte: ContexteSession, id: string, utilisationId: string, motif: string): Promise<AchatPublic> {
    await executerTransaction(async (session) => {
      const cible = await AchatModel.findById(id).session(session).lean<DocumentAchat>();
      if (!cible || !estVisible(contexte, cible)) throw erreurs.ressourceIntrouvable('Achat introuvable.');
      const utilisation = cible.avoirs_utilises?.find((element) => String(element.utilisation_id) === utilisationId);
      if (!utilisation) throw erreurs.ressourceIntrouvable('Utilisation introuvable.');
      if (utilisation.annule_at) return;
      const source = await AchatModel.findById(utilisation.achat_source_id).session(session).lean<DocumentAchat>();
      if (!source || !estVisible(contexte, source)) throw erreurs.ressourceIntrouvable('Avoir fournisseur introuvable.');
      const montant = versDecimal(decimal.soustraire('0', depuisDecimal(utilisation.montant)!));
      const annuleAt = new Date();
      const majAvoir = await mongoose.connection.db!.collection('avoirs').updateOne({
        _id: utilisation.retour_id, fournisseur_id: source.fournisseur_id,
        utilisations: { $elemMatch: { utilisation_id: utilisation.utilisation_id, annulee: false } },
      }, {
        $inc: { montant_utilise: montant },
        $set: { statut: 'actif', updated_at: annuleAt, 'utilisations.$.annulee': true,
          'utilisations.$.annule_at': annuleAt, 'utilisations.$.motif_annulation': motif },
      }, { session });
      if (!majAvoir.matchedCount) throw erreurs.ressourceIntrouvable('Utilisation introuvable dans le registre.');
      const resultat = await AchatModel.updateOne({ _id: source._id, 'retours.retour_id': utilisation.retour_id }, {
        $inc: { 'retours.$.avoir_utilise': montant },
      }, { session });
      if (!resultat.matchedCount) throw erreurs.ressourceIntrouvable('Avoir fournisseur introuvable.');
      await AchatModel.updateOne({ _id: cible._id, 'avoirs_utilises.utilisation_id': utilisationId }, {
        $inc: { montant_avoirs_utilises: montant },
        $set: { 'avoirs_utilises.$.annule_at': annuleAt, 'avoirs_utilises.$.motif_annulation': motif },
      }, { session });
      await journalOperationService.enregistrer({
        utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'achats', document_id: id,
      }, session);
    });
    return achatService.consulter(contexte, id);
  },

  async retourner(contexte: ContexteSession, id: string, demande: DemandeRetourFournisseur): Promise<AchatPublic> {
    const quantites = new Map(demande.lignes.map((ligne) => [ligne.ligne_id, ligne.quantite]));
    if (!quantites.size || quantites.size !== demande.lignes.length) {
      throw erreurs.donneesInvalides('Sélectionnez les lignes à retourner sans doublon.', { champ: 'lignes' });
    }
    await executerTransaction(async (session) => {
      const achat = await AchatModel.findById(id).session(session).lean<DocumentAchat>();
      if (!achat || !estVisible(contexte, achat)) throw erreurs.ressourceIntrouvable('Achat introuvable.');
      if (achat.statut !== 'validee') throw erreurAchatNonValide(achat.statut);
      const precedent = achat.retours?.find((retour) => retour.cle_idempotence === demande.cle_idempotence);
      if (precedent) {
        const conforme = precedent.traitement === demande.traitement && precedent.motif === demande.motif &&
          (precedent.remboursement?.mode ?? undefined) === demande.mode &&
          precedent.lignes.length === demande.lignes.length && precedent.lignes.every((l) => {
            const quantite = quantites.get(String(l.ligne_id));
            return quantite !== undefined && decimal.comparer(quantite, depuisDecimal(l.quantite)!) === 0;
          });
        if (!conforme) throw erreurs.conflit('cle_idempotence_reutilisee', 'Cette clé correspond à un autre retour.');
        return;
      }
      const lignes = new Map(achat.lignes.map((ligne) => [String(ligne.ligne_id), ligne]));
      const produits = await produitService.lireStockables(achat.lignes.flatMap((ligne) => ligne.produit_id ? [String(ligne.produit_id)] : []));
      let montant = '0';
      const mouvements = Array.from(quantites, ([ligneId, quantite]) => {
        const ligne = lignes.get(ligneId);
        if (!ligne?.produit_id || !produits.has(String(ligne.produit_id)) ||
          decimal.comparer(quantite, '0') <= 0 ||
          decimal.comparer(quantite, decimal.soustraire(quantiteRecue(achat, ligne), depuisDecimal(ligne.quantite_retournee) ?? '0')) > 0) {
          throw erreurs.donneesInvalides('La quantité à retourner dépasse la quantité reçue disponible pour cette ligne.', { champ: 'lignes' });
        }
        montant = decimal.additionner(montant, decimal.multiplier(quantite, depuisDecimal(ligne.prix_unitaire)!));
        return { produit_id: String(ligne.produit_id), format_id: versChaine(ligne.format_id), ligne_id: ligneId, quantite, sens: 'sortie' as const };
      });
      const impact = demande.traitement === 'aucun' ? '0' : montant;
      const solde = soldeAchat(achat);
      const excedent = decimal.comparer(impact, solde) > 0 ? decimal.soustraire(impact, solde) : '0';
      const aRembourser = demande.traitement === 'remboursement';
      if (aRembourser && (!demande.mode || decimal.comparer(excedent, '0') <= 0)) {
        throw erreurs.donneesInvalides('Un remboursement exige un mode de paiement et un montant déjà payé à récupérer.', { champ: 'mode' });
      }
      const retourId = new Types.ObjectId();
      const date = new Date();
      const db = mongoose.connection.db!;
      const commun = {
        _id: retourId,
        tiers: { type: 'fournisseur', id: achat.fournisseur_id },
        cle_idempotence: null, created_at: date, updated_at: date,
        created_by_id: contexte.utilisateur_id ? new Types.ObjectId(contexte.utilisateur_id) : null,
      };
      if (demande.traitement === 'avoir' && decimal.comparer(excedent, '0') > 0) {
        await db.collection('avoirs').insertOne({
          ...commun, reference: await prochaineReference('AVF', session, date),
          fournisseur_id: achat.fournisseur_id, achat_id: achat._id,
          origine: { type: 'retour_fournisseur', id: retourId }, motif: demande.motif, date,
          montant_initial: versDecimal(excedent), montant_utilise: versDecimal('0'), montant_rembourse: versDecimal('0'),
          utilisations: [], remboursements: [], statut: 'actif',
        }, { session });
      }
      if (aRembourser) {
        await db.collection('paiements').insertOne({
          ...commun, reference: await prochaineReference('PAI', session, date),
          sens: 'entree', nature: 'remboursement_fournisseur',
          contexte: { achat_id: achat._id, retour_id: retourId }, activite: achat.activite, site_id: achat.site_id,
          montant: versDecimal(excedent), montant_affecte: versDecimal('0'), mode: demande.mode,
          date_paiement: date, statut: 'valide',
        }, { session });
      }
      await AchatModel.updateOne({ _id: id }, {
        $set: { lignes: achat.lignes.map((ligne) => ({
          ...ligne,
          quantite_retournee: versDecimal(decimal.additionner(depuisDecimal(ligne.quantite_retournee) ?? '0', quantites.get(String(ligne.ligne_id)) ?? '0')),
        })) },
        $inc: { montant_retours: versDecimal(impact), montant_recupere: versDecimal(excedent) },
        $push: { retours: {
          retour_id: retourId, date, motif: demande.motif, cle_idempotence: demande.cle_idempotence,
          traitement: demande.traitement, montant: versDecimal(montant),
          lignes: demande.lignes.map((ligne) => ({ ...ligne, quantite: versDecimal(ligne.quantite) })),
          avoir: demande.traitement === 'avoir' ? versDecimal(excedent) : null,
          remboursement: aRembourser ? { montant: versDecimal(excedent), mode: demande.mode, date } : undefined,
        } },
      }, { session });
      await stockService.enregistrerMouvements({ type: 'retour_fournisseur', id: String(retourId) }, mouvements, contexte, session);
      await journalOperationService.enregistrer({
        utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'achats', document_id: id,
      }, session);
    });
    return achatService.consulter(contexte, id);
  },

  async annulerRetour(contexte: ContexteSession, id: string, retourId: string, motif: string): Promise<AchatPublic> {
    await executerTransaction(async (session) => {
      const achat = await AchatModel.findById(id).session(session).lean<DocumentAchat>();
      if (!achat || !estVisible(contexte, achat)) throw erreurs.ressourceIntrouvable('Achat introuvable.');
      const retour = achat.retours?.find((element) => String(element.retour_id) === retourId);
      if (!retour) throw erreurs.ressourceIntrouvable('Retour fournisseur introuvable.');
      if (retour.annule) return;
      if (achat.statut !== 'validee') throw erreurAchatNonValide(achat.statut);
      const db = mongoose.connection.db!;
      const date = new Date();
      const trace = { annule_at: date, motif_annulation: motif, updated_at: date };
      if (decimal.comparer(depuisDecimal(retour.avoir) ?? '0', '0') > 0) {
        const maj = await db.collection('avoirs').updateOne({
          _id: retour.retour_id, statut: 'actif', montant_utilise: versDecimal('0'), montant_rembourse: versDecimal('0'),
        }, { $set: { ...trace, statut: 'annule', annulee_at: date } }, { session });
        if (!maj.matchedCount) throw erreurs.conflit('avoir_fournisseur_engage', 'Annulez les utilisations et remboursements de cet avoir avant le retour.');
      }
      if (retour.remboursement) {
        const maj = await db.collection('paiements').updateOne({
          _id: retour.retour_id, nature: 'remboursement_fournisseur', statut: 'valide', montant_affecte: versDecimal('0'),
        }, { $set: { ...trace, statut: 'annule', annule_par_id: contexte.utilisateur_id ? new Types.ObjectId(contexte.utilisateur_id) : null } }, { session });
        if (!maj.matchedCount) throw erreurs.conflit('remboursement_fournisseur_engage', 'Le remboursement ne peut pas être annulé dans le registre.');
      }
      const quantites = new Map(retour.lignes.map((ligne) => [String(ligne.ligne_id), depuisDecimal(ligne.quantite)!]));
      const impact = retour.traitement === 'aucun' ? '0' : depuisDecimal(retour.montant)!;
      const recupere = depuisDecimal(retour.avoir ?? retour.remboursement?.montant) ?? '0';
      await AchatModel.updateOne({ _id: achat._id, 'retours.retour_id': retour.retour_id }, {
        $set: {
          lignes: achat.lignes.map((ligne) => ({
            ...ligne,
            quantite_retournee: versDecimal(decimal.soustraire(depuisDecimal(ligne.quantite_retournee) ?? '0', quantites.get(String(ligne.ligne_id)) ?? '0')),
          })),
          'retours.$.annule': true,
          'retours.$.annule_at': date,
          'retours.$.motif_annulation': motif,
        },
        $inc: {
          montant_retours: versDecimal(decimal.soustraire('0', impact)),
          montant_recupere: versDecimal(decimal.soustraire('0', recupere)),
        },
      }, { session });
      await stockService.contrepasserOrigine({ type: 'retour_fournisseur', id: retourId }, motif, contexte, session);
      await journalOperationService.enregistrer({
        utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'achats', document_id: id,
      }, session);
    });
    return achatService.consulter(contexte, id);
  },

  /**
   * Annule un brouillon ou un achat validé. Un achat réglé exige d'abord l'annulation de ses règlements
   * (409 achat_regle). Un achat reçu est contrepassé par des sorties inverses si le stock le permet.
   */
  async annuler(contexte: ContexteSession, id: string, motif: string): Promise<AchatPublic> {
    const achat = await trouverVisible(contexte, id);
    if (achat.statut === 'annulee') return formater(achat);
    const verifierNonRegle = (montantRegle: string | null) => {
      if (decimal.comparer(montantRegle ?? '0', '0') > 0) {
        throw erreurs.conflit('achat_regle', 'Cet achat est réglé : annuler d’abord ses règlements validés.', {
          montant_regle: montantRegle,
        });
      }
    };
    verifierNonRegle(depuisDecimal(achat.montant_regle));
    if (achat.avoirs_utilises?.some((avoir) => !avoir.annule_at)) {
      throw erreurs.conflit('achat_avec_avoirs', 'Cet achat a été réglé avec un avoir.');
    }
    if (achat.retours?.some((retour) => !retour.annule)) {
      throw erreurs.conflit('achat_avec_retours', 'Cet achat comporte des retours validés.');
    }

    await executerTransaction(async (session) => {
      // La condition sur montant_regle sérialise l'annulation avec une validation de règlement concurrente.
      const reservation = await AchatModel.updateOne(
        { _id: id, statut: achat.statut, statut_reception: achat.statut_reception, avoirs_utilises: { $not: { $elemMatch: { annule_at: null } } }, retours: { $not: { $elemMatch: { annule: false } } }, montant_regle: { $lte: versDecimal('0') } },
        { $set: { statut: 'annulee', motif_annulation: motif, annulee_at: new Date(), annulee_par_id: contexte.utilisateur_id } },
        { session },
      );
      if (reservation.matchedCount === 0) {
        const actuel = await AchatModel.findById(id, { montant_regle: 1 }, { session }).lean<Pick<DocumentAchat, 'montant_regle'>>();
        verifierNonRegle(depuisDecimal(actuel?.montant_regle));
        return;
      }
      if (achat.statut_reception === 'recu' || achat.statut_reception === 'partiel') {
        await stockService.contrepasserOrigine({ type: 'achat', id }, motif, contexte, session);
      }
      await journalOperationService.enregistrer(
        { utilisateur_id: contexte.utilisateur_id, action: 'annulation', collection: 'achats', document_id: id },
        session,
      );
    });
    return terminerTransition(contexte, id, (a) => a.statut === 'annulee');
  },

  /* Opérations internes appelées par le service Règlements fournisseurs. */

  /** Achat visible pour un règlement : renvoie l'activité et le site à recopier sur le règlement. */
  async lireAchatPourReglement(
    contexte: ContexteSession,
    achatId: string,
  ): Promise<{ statut: StatutOperation; activite: Activite | null; site_id: string | null }> {
    const achat = await AchatModel.findById(achatId, { statut: 1, activite: 1, site_id: 1 }).lean<
      Pick<DocumentAchat, 'statut' | 'activite' | 'site_id'>
    >();
    if (!achat || !estVisible(contexte, achat)) {
      throw erreurs.donneesInvalides('L’achat indiqué est introuvable.', { champ: 'achat_id' });
    }
    return { statut: achat.statut, activite: achat.activite ?? null, site_id: versChaine(achat.site_id) };
  },

  async lireSolde(achatId: string): Promise<{ montant_total: string; montant_regle: string; solde_restant: string }> {
    const achat = await AchatModel.findById(achatId, { montant_total: 1, montant_regle: 1, montant_retours: 1, montant_recupere: 1, montant_avoirs_utilises: 1 }).lean<
      Pick<DocumentAchat, 'montant_total' | 'montant_regle' | 'montant_retours' | 'montant_recupere' | 'montant_avoirs_utilises'>
    >();
    const total = depuisDecimal(achat?.montant_total) ?? '0';
    const regle = depuisDecimal(achat?.montant_regle) ?? '0';
    return { montant_total: decimal.normaliser(total), montant_regle: decimal.normaliser(regle), solde_restant: achat ? soldeAchat(achat) : '0' };
  },

  /**
   * Impute un règlement validé (montant positif) ou annulé (montant négatif) sur l'achat, dans la
   * transaction du règlement. Le $inc sur le document d'achat sérialise les règlements concurrents ;
   * un montant réglé supérieur au total annule la transaction (409 montant_superieur_au_solde).
   */
  async imputerReglement(achatId: string, montant: string, session: ClientSession): Promise<void> {
    const maj = await AchatModel.collection.findOneAndUpdate(
      { _id: new Types.ObjectId(achatId), statut: 'validee' },
      { $inc: { montant_regle: versDecimal(montant) }, $set: { updated_at: new Date() } },
      { session, returnDocument: 'after', projection: { montant_total: 1, montant_regle: 1, montant_retours: 1, montant_recupere: 1, montant_avoirs_utilises: 1, statut: 1 } },
    );
    if (!maj) {
      const achat = await AchatModel.findById(achatId, { statut: 1 }, { session }).lean<Pick<DocumentAchat, 'statut'>>();
      throw erreurAchatNonValide(achat?.statut ?? 'annulee');
    }
    const solde = soldeAchat(maj as DocumentAchat);
    if (decimal.comparer(solde, '0') < 0) {
      throw erreurs.conflit('montant_superieur_au_solde', 'Le règlement dépasse le solde restant de l’achat.', {
        champ: 'montant',
        solde_restant: decimal.additionner(solde, montant),
      });
    }
  },
};

async function terminerTransition(
  contexte: ContexteSession,
  id: string,
  attendu: (achat: AchatPublic) => boolean,
): Promise<AchatPublic> {
  const achat = await achatService.consulter(contexte, id);
  if (!attendu(achat)) {
    throw erreurs.conflit('statut_modifie', 'Le statut de l’achat a changé : relire la fiche.', {
      statut: achat.statut,
      statut_reception: achat.statut_reception,
    });
  }
  return achat;
}
