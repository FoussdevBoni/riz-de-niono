import { Types, type ClientSession } from 'mongoose';

import { decimal, depuisDecimal, versDecimal } from '../../../../database/decimalMongo.js';
import { STATUTS_OPERATION, type StatutOperation } from '../../../../database/operationValidableSchema.js';
import { executerTransaction } from '../../../../database/transactionMongo.js';
import { erreurs } from '../../../../http/erreurs/erreurApplication.js';
import type { Activite } from '../../../utilisateurs/services/utilisateurService.js';
import { construirePage, type PageResultats, type ParametresPagination } from '../../../../http/pagination/paginationUtils.js';
import type { ContexteSession } from '../../../authentification/services/authentificationService.js';
import { journalOperationService } from '../../../journal-operations/services/journalOperationService.js';
import { venteService, type SituationVente } from '../../../ventes/services/venteService.js';
import { CommandeClientModel, type DocumentCommandeClient } from '../../commandes-clients/models/commandeClientModel.js';
import { clientService } from '../../clients/services/clientService.js';
import { EncaissementModel, type DocumentEncaissement } from '../models/encaissementModel.js';
import { MODES_ENCAISSEMENT, type ModeAffectation, type ModeEncaissement } from '../schemas/encaissementSchema.js';

export { MODES_ENCAISSEMENT, STATUTS_OPERATION, type ModeEncaissement, type StatutOperation };

export interface AffectationPublique {
  affectation_id: string;
  vente_id: string;
  montant: string;
  mode: ModeAffectation;
  date: Date;
  annulee: boolean;
}

export interface EncaissementPublic {
  _id: string;
  vente_id: string | null;
  client_id: string | null;
  commande_id: string | null;
  activite: string;
  date_paiement: Date;
  montant: string;
  mode: ModeEncaissement;
  reference: string | null;
  affectations: AffectationPublique[];
  montant_affecte: string;
  /** Avance : partie reçue pas encore affectée à une vente. */
  montant_non_affecte: string;
  statut: StatutOperation;
  validated_at: Date | null;
  validated_by_id: string | null;
  motif_annulation: string | null;
  annulee_at: Date | null;
  annulee_par_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface FicheEncaissement extends EncaissementPublic {
  vente: SituationVente | null;
}

export interface DonneesEncaissement {
  vente_id?: string | null;
  client_id?: string | null;
  commande_id?: string | null;
  date_paiement?: Date;
  montant?: string;
  mode?: ModeEncaissement;
  reference?: string | null;
  cle_idempotence?: string | null;
}

const ZERO = '0';
const versChaine = (id: unknown) => (id ? String(id) : null);

function formater(encaissement: DocumentEncaissement): EncaissementPublic {
  const montant = decimal.normaliser(depuisDecimal(encaissement.montant)!);
  const affecte = decimal.normaliser(depuisDecimal(encaissement.montant_affecte) ?? ZERO);
  return {
    _id: String(encaissement._id),
    vente_id: versChaine(encaissement.vente_id),
    client_id: versChaine(encaissement.client_id),
    commande_id: versChaine(encaissement.commande_id),
    activite: encaissement.activite,
    date_paiement: encaissement.date_paiement,
    montant,
    mode: encaissement.mode,
    reference: encaissement.reference ?? null,
    affectations: (encaissement.affectations ?? []).map((affectation) => ({
      affectation_id: String(affectation.affectation_id),
      vente_id: String(affectation.vente_id),
      montant: depuisDecimal(affectation.montant)!,
      mode: affectation.mode,
      date: affectation.date,
      annulee: affectation.annulee,
    })),
    montant_affecte: affecte,
    montant_non_affecte: encaissement.statut === 'validee' ? decimal.soustraire(montant, affecte) : ZERO,
    statut: encaissement.statut,
    validated_at: encaissement.validated_at ?? null,
    validated_by_id: versChaine(encaissement.validated_by_id),
    motif_annulation: encaissement.motif_annulation ?? null,
    annulee_at: encaissement.annulee_at ?? null,
    annulee_par_id: versChaine(encaissement.annulee_par_id),
    created_at: encaissement.created_at,
    updated_at: encaissement.updated_at,
  };
}

async function trouverVisible(contexte: ContexteSession, id: string): Promise<DocumentEncaissement> {
  const encaissement = await EncaissementModel.findById(id).lean<DocumentEncaissement>();
  if (!encaissement || !contexte.activites.includes(encaissement.activite as never)) {
    throw erreurs.ressourceIntrouvable('Paiement introuvable.');
  }
  return encaissement;
}

/** Ajoute une affectation (sans nouveau paiement) et l'impute sur la vente, dans la transaction. */
async function affecter(encaissementId: Types.ObjectId, venteId: string, montant: string, mode: ModeAffectation, session: ClientSession): Promise<void> {
  const maj = await EncaissementModel.updateOne(
    { _id: encaissementId, statut: 'validee' },
    {
      $push: { affectations: { affectation_id: new Types.ObjectId(), vente_id: new Types.ObjectId(venteId), montant: versDecimal(montant), mode, date: new Date(), annulee: false } },
      $inc: { montant_affecte: versDecimal(montant) },
    },
    { session },
  );
  if (maj.matchedCount === 0) throw erreurs.conflit('statut_modifie', 'Le paiement n’est plus valide.');
  const apres = (await EncaissementModel.findById(encaissementId, { montant: 1, montant_affecte: 1 }, { session }).lean<DocumentEncaissement>())!;
  if (decimal.comparer(depuisDecimal(apres.montant_affecte)!, depuisDecimal(apres.montant)!) > 0) {
    throw erreurs.conflit('montant_superieur_au_solde', 'Le montant affecté dépasse le paiement reçu.', { champ: 'montant' });
  }
  await venteService.imputerEncaissement(venteId, montant, session);
}

/**
 * Paiements reçus des clients (docs/v2/05) : paiement d'une vente, avance sur une commande ou argent laissé
 * par un client. L'argent n'est compté qu'une fois, à sa réception ; affecter une avance à une vente
 * n'est pas un nouveau paiement.
 */
export const encaissementService = {
  async lister(
    contexte: ContexteSession,
    filtres: { vente_id?: string; client_id?: string; commande_id?: string; activite?: Activite; statut?: StatutOperation },
    pagination: ParametresPagination,
  ): Promise<PageResultats<EncaissementPublic>> {
    if (filtres.activite && !contexte.activites.includes(filtres.activite)) {
      throw erreurs.accesRefuse(`Votre périmètre n'inclut pas l'activité ${filtres.activite}.`);
    }
    const filtre: Record<string, unknown> = { activite: filtres.activite ?? { $in: contexte.activites } };
    if (filtres.vente_id) filtre.$or = [{ vente_id: new Types.ObjectId(filtres.vente_id) }, { 'affectations.vente_id': new Types.ObjectId(filtres.vente_id) }];
    if (filtres.client_id) filtre.client_id = filtres.client_id;
    if (filtres.commande_id) filtre.commande_id = filtres.commande_id;
    if (filtres.statut) filtre.statut = filtres.statut;
    const [encaissements, total] = await Promise.all([
      EncaissementModel.find(filtre).sort({ date_paiement: -1, _id: -1 }).skip(pagination.saut).limit(pagination.taille_page).lean<DocumentEncaissement[]>(),
      EncaissementModel.countDocuments(filtre),
    ]);
    return construirePage(encaissements.map(formater), total, pagination);
  },

  async consulter(contexte: ContexteSession, id: string): Promise<FicheEncaissement> {
    const encaissement = await trouverVisible(contexte, id);
    return { ...formater(encaissement), vente: encaissement.vente_id ? await venteService.lireSituation(String(encaissement.vente_id)) : null };
  },

  /** Crée le paiement en brouillon (validerAussi : enregistré et validé dans la même transaction). */
  async creer(
    contexte: ContexteSession,
    donnees: Required<Pick<DonneesEncaissement, 'date_paiement' | 'montant' | 'mode'>> & DonneesEncaissement,
    options: { valider?: boolean; session?: ClientSession } = {},
  ): Promise<FicheEncaissement> {
    if (decimal.comparer(donnees.montant, ZERO) <= 0) throw erreurs.donneesInvalides('Le montant doit être positif.', { champ: 'montant' });
    let activite: string = 'commercialisation';
    let clientId = donnees.client_id ?? null;
    let commandeId = donnees.commande_id ?? null;
    if (donnees.vente_id) {
      const vente = await venteService.lireVentePourOperation(contexte, donnees.vente_id, options.session);
      if (vente.statut !== 'validee' && !options.session) {
        throw erreurs.conflit('vente_non_valide', `Seule une vente validée reçoit un paiement (statut : ${vente.statut}).`, { statut: vente.statut });
      }
      activite = vente.activite;
      clientId = vente.client_id;
      commandeId = vente.commande_id ?? commandeId;
    } else if (commandeId) {
      const commande = await CommandeClientModel.findById(commandeId, null, { session: options.session }).lean<DocumentCommandeClient>();
      if (!commande) throw erreurs.donneesInvalides('La commande indiquée est introuvable.', { champ: 'commande_id' });
      if (['annulee', 'soldee', 'livree'].includes(commande.statut) && !donnees.vente_id) {
        throw erreurs.conflit('commande_terminee', 'Cette commande est terminée : rattacher le paiement à une vente.', { statut: commande.statut });
      }
      clientId = String(commande.client_id);
    } else if (clientId) {
      await clientService.verifierClientAttribuable(clientId);
    } else {
      throw erreurs.donneesInvalides('Indiquer la vente, la commande ou le client concerné.', { champ: 'vente_id' });
    }
    if (!contexte.activites.includes(activite as never)) throw erreurs.accesRefuse(`Votre périmètre n'inclut pas l'activité ${activite}.`);

    const executer = async (session: ClientSession) => {
      if (donnees.cle_idempotence) {
        const existant = await EncaissementModel.findOne({ cle_idempotence: donnees.cle_idempotence }, { _id: 1 }, { session }).lean<{ _id: Types.ObjectId }>();
        if (existant) return String(existant._id);
      }
      const [encaissement] = await EncaissementModel.create(
        [
          {
            vente_id: donnees.vente_id ?? null,
            client_id: clientId,
            commande_id: commandeId,
            activite,
            date_paiement: donnees.date_paiement,
            montant: versDecimal(donnees.montant),
            mode: donnees.mode,
            reference: donnees.reference ?? null,
            cle_idempotence: donnees.cle_idempotence ?? null,
            statut: 'brouillon',
          },
        ],
        { session },
      );
      const id = String(encaissement._id);
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'creation', collection: 'encaissements', document_id: id }, session);
      if (options.valider) await encaissementService.validerDansTransaction(contexte, id, session);
      return id;
    };
    const id = options.session ? await executer(options.session) : await executerTransaction(executer);
    if (options.session) return { ...formater((await EncaissementModel.findById(id, null, { session: options.session }).lean<DocumentEncaissement>())!), vente: null };
    return encaissementService.consulter(contexte, id);
  },

  async modifier(contexte: ContexteSession, id: string, donnees: DonneesEncaissement): Promise<FicheEncaissement> {
    const encaissement = await trouverVisible(contexte, id);
    if (encaissement.statut !== 'brouillon') {
      throw erreurs.conflit('operation_non_modifiable', `Un paiement au statut ${encaissement.statut} ne peut plus être modifié.`, { statut: encaissement.statut });
    }
    if (donnees.vente_id !== undefined && donnees.vente_id !== versChaine(encaissement.vente_id)) {
      throw erreurs.donneesInvalides('Un paiement reste rattaché à sa vente : en saisir un nouveau.', { champ: 'vente_id' });
    }
    const modifications: Record<string, unknown> = {};
    if (donnees.date_paiement !== undefined) modifications.date_paiement = donnees.date_paiement;
    if (donnees.montant !== undefined) modifications.montant = versDecimal(donnees.montant);
    if (donnees.mode !== undefined) modifications.mode = donnees.mode;
    if (donnees.reference !== undefined) modifications.reference = donnees.reference;
    if (Object.keys(modifications).length > 0) {
      await executerTransaction(async (session) => {
        const maj = await EncaissementModel.updateOne({ _id: id, statut: 'brouillon' }, { $set: modifications }, { session });
        if (maj.matchedCount === 0) throw erreurs.conflit('statut_modifie', 'Le statut du paiement a changé : relire la fiche.');
        await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'encaissements', document_id: id }, session);
      });
    }
    return encaissementService.consulter(contexte, id);
  },

  /** Validation dans une transaction existante : affectation à la vente si le paiement en vise une. */
  async validerDansTransaction(contexte: ContexteSession, id: string, session: ClientSession): Promise<void> {
    const reservation = await EncaissementModel.findOneAndUpdate(
      { _id: id, statut: 'brouillon' },
      { $set: { statut: 'validee', validated_at: new Date(), validated_by_id: contexte.utilisateur_id } },
      { session, new: true },
    ).lean<DocumentEncaissement>();
    if (!reservation) return;
    if (reservation.vente_id) await affecter(reservation._id, String(reservation.vente_id), depuisDecimal(reservation.montant)!, 'manuel', session);
    await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'validation', collection: 'encaissements', document_id: id }, session);
  },

  async valider(contexte: ContexteSession, id: string): Promise<FicheEncaissement> {
    const encaissement = await trouverVisible(contexte, id);
    if (encaissement.statut === 'validee') return encaissementService.consulter(contexte, id);
    if (encaissement.statut === 'annulee') {
      throw erreurs.conflit('transition_invalide', 'Un paiement annulé ne peut pas être validé.', { statut: encaissement.statut });
    }
    await executerTransaction((session) => encaissementService.validerDansTransaction(contexte, id, session));
    return terminerTransition(contexte, id, 'validee');
  },

  /** Affecte manuellement une partie non affectée d'un paiement à une vente du même client. */
  async affecterManuellement(contexte: ContexteSession, id: string, venteId: string, montant: string): Promise<FicheEncaissement> {
    const encaissement = await trouverVisible(contexte, id);
    if (encaissement.statut !== 'validee') throw erreurs.conflit('transition_invalide', 'Seul un paiement validé s’affecte.');
    const vente = await venteService.lireVentePourOperation(contexte, venteId);
    if (vente.client_id !== versChaine(encaissement.client_id)) throw erreurs.donneesInvalides('La vente appartient à un autre client.', { champ: 'vente_id' });
    await executerTransaction(async (session) => {
      await affecter(encaissement._id, venteId, montant, 'manuel', session);
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'encaissements', document_id: id }, session);
    });
    return encaissementService.consulter(contexte, id);
  },

  async annuler(contexte: ContexteSession, id: string, motif: string): Promise<FicheEncaissement> {
    const encaissement = await trouverVisible(contexte, id);
    if (encaissement.statut === 'annulee') return encaissementService.consulter(contexte, id);
    await executerTransaction(async (session) => {
      const reservation = await EncaissementModel.updateOne(
        { _id: id, statut: encaissement.statut },
        { $set: { statut: 'annulee', motif_annulation: motif, annulee_at: new Date(), annulee_par_id: contexte.utilisateur_id } },
        { session },
      );
      if (reservation.matchedCount === 0) return;
      for (const affectation of encaissement.affectations ?? []) {
        if (affectation.annulee) continue;
        await venteService.imputerEncaissement(String(affectation.vente_id), decimal.soustraire(ZERO, depuisDecimal(affectation.montant)!), session);
      }
      await EncaissementModel.updateOne(
        { _id: id },
        { $set: { 'affectations.$[].annulee': true, montant_affecte: versDecimal(ZERO) } },
        { session },
      );
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'annulation', collection: 'encaissements', document_id: id }, session);
    });
    return terminerTransition(contexte, id, 'annulee');
  },

  /**
   * Avances à la livraison (A7) : affecte les parts non affectées des paiements validés de la commande
   * (puis du client sans commande), par ordre chronologique, jusqu'au solde de la vente.
   */
  async affecterAvances(commandeId: string, clientId: string, venteId: string, session: ClientSession): Promise<string> {
    let solde = (await venteService.lireSituation(venteId, session)).solde;
    let total = ZERO;
    const candidats = await EncaissementModel.find(
      { statut: 'validee', $or: [{ commande_id: new Types.ObjectId(commandeId) }, { client_id: new Types.ObjectId(clientId), commande_id: null, vente_id: null }] },
      null,
      { session },
    )
      .sort({ commande_id: -1, date_paiement: 1, created_at: 1 })
      .lean<DocumentEncaissement[]>();
    for (const encaissement of candidats) {
      if (decimal.comparer(solde, ZERO) <= 0) break;
      const disponible = decimal.soustraire(depuisDecimal(encaissement.montant)!, depuisDecimal(encaissement.montant_affecte) ?? ZERO);
      if (decimal.comparer(disponible, ZERO) <= 0) continue;
      const montant = decimal.comparer(disponible, solde) < 0 ? disponible : solde;
      await affecter(encaissement._id, venteId, montant, 'automatique', session);
      solde = decimal.soustraire(solde, montant);
      total = decimal.additionner(total, montant);
    }
    return total;
  },

  /** Retire toutes les affectations vers une vente annulée : l'argent redevient une avance. */
  async retirerAffectationsVente(venteId: string, session: ClientSession): Promise<void> {
    const encaissements = await EncaissementModel.find({ 'affectations.vente_id': new Types.ObjectId(venteId), statut: 'validee' }, null, { session }).lean<DocumentEncaissement[]>();
    for (const encaissement of encaissements) {
      for (const affectation of encaissement.affectations) {
        if (affectation.annulee || String(affectation.vente_id) !== venteId) continue;
        const montant = depuisDecimal(affectation.montant)!;
        await EncaissementModel.updateOne(
          { _id: encaissement._id, 'affectations.affectation_id': affectation.affectation_id },
          { $set: { 'affectations.$.annulee': true }, $inc: { montant_affecte: versDecimal(decimal.soustraire(ZERO, montant)) } },
          { session },
        );
        await venteService.imputerEncaissement(venteId, decimal.soustraire(ZERO, montant), session);
      }
      // Un paiement direct d'une vente annulée devient une avance du client.
      if (encaissement.vente_id && String(encaissement.vente_id) === venteId) {
        await EncaissementModel.updateOne({ _id: encaissement._id }, { $set: { vente_id: null } }, { session });
      }
    }
  },

  /** Argent reçu non affecté d'un client (avances, trop-perçu). */
  async avancesClient(clientId: string): Promise<string> {
    const encaissements = await EncaissementModel.find({ client_id: new Types.ObjectId(clientId), statut: 'validee' }, { montant: 1, montant_affecte: 1 }).lean<DocumentEncaissement[]>();
    return encaissements.reduce(
      (somme, e) => decimal.additionner(somme, decimal.soustraire(depuisDecimal(e.montant)!, depuisDecimal(e.montant_affecte) ?? ZERO)),
      ZERO,
    );
  },
};

/** Total des paiements reçus validés (mouvements d'argent : chaque paiement compté une fois). */
export async function totaliserEncaissementsValides(filtre: Record<string, unknown>): Promise<string> {
  const [cumul] = await EncaissementModel.aggregate<{ montant: Types.Decimal128 }>([
    { $match: { ...filtre, statut: 'validee' } },
    { $group: { _id: null, montant: { $sum: '$montant' } } },
  ]);
  return decimal.normaliser(depuisDecimal(cumul?.montant) ?? ZERO);
}

async function terminerTransition(contexte: ContexteSession, id: string, attendu: StatutOperation): Promise<FicheEncaissement> {
  const encaissement = await encaissementService.consulter(contexte, id);
  if (encaissement.statut !== attendu) {
    throw erreurs.conflit('statut_modifie', 'Le statut du paiement a changé : relire la fiche.', { statut: encaissement.statut });
  }
  return encaissement;
}
