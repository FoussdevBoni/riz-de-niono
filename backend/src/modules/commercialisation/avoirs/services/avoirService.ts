import { Types, type ClientSession } from 'mongoose';

import { prochaineReference } from '../../../../database/compteurs.js';
import { decimal, depuisDecimal, versDecimal } from '../../../../database/decimalMongo.js';
import { executerTransaction } from '../../../../database/transactionMongo.js';
import { erreurs } from '../../../../http/erreurs/erreurApplication.js';
import { construirePage, type PageResultats, type ParametresPagination } from '../../../../http/pagination/paginationUtils.js';
import type { ContexteSession } from '../../../authentification/services/authentificationService.js';
import { journalOperationService } from '../../../journal-operations/services/journalOperationService.js';
import { venteService } from '../../../ventes/services/venteService.js';
import { AvoirModel, type DocumentAvoir, type OrigineAvoir } from '../models/avoirModel.js';

const ZERO = '0';
const d = (v: Types.Decimal128 | null | undefined) => depuisDecimal(v ?? null) ?? ZERO;

export interface AvoirPublic {
  _id: string;
  reference: string;
  client_id: string;
  origine: { type: OrigineAvoir; id: string | null };
  motif: string | null;
  date: Date;
  montant_initial: string;
  montant_utilise: string;
  montant_rembourse: string;
  solde: string;
  utilisations: { utilisation_id: string; vente_id: string; montant: string; date: Date; annulee: boolean }[];
  remboursements: { remboursement_id: string; montant: string; mode: string; date: Date; reference: string | null; annulee: boolean }[];
  statut: string;
  created_at: Date;
}

function formater(a: DocumentAvoir): AvoirPublic {
  return {
    _id: String(a._id),
    reference: a.reference,
    client_id: String(a.client_id),
    origine: { type: a.origine.type, id: a.origine.id ? String(a.origine.id) : null },
    motif: a.motif,
    date: a.date,
    montant_initial: d(a.montant_initial),
    montant_utilise: d(a.montant_utilise),
    montant_rembourse: d(a.montant_rembourse),
    solde: decimal.soustraire(decimal.soustraire(d(a.montant_initial), d(a.montant_utilise)), d(a.montant_rembourse)),
    utilisations: a.utilisations.map((u) => ({ utilisation_id: String(u.utilisation_id), vente_id: String(u.vente_id), montant: d(u.montant), date: u.date, annulee: u.annulee })),
    remboursements: a.remboursements.map((r) => ({ remboursement_id: String(r.remboursement_id), montant: d(r.montant), mode: r.mode, date: r.date, reference: r.reference ?? null, annulee: r.annulee })),
    statut: a.statut,
    created_at: a.created_at,
  };
}

async function trouver(id: string, session?: ClientSession): Promise<DocumentAvoir> {
  const avoir = await AvoirModel.findOne({ _id: id, client_id: { $exists: true } }, null, { session }).lean<DocumentAvoir>();
  if (!avoir) throw erreurs.ressourceIntrouvable('Avoir introuvable.');
  return avoir;
}

/** Vérifie l'invariant solde ≥ 0 après une écriture et met à jour le statut. */
async function controlerSolde(id: Types.ObjectId, session: ClientSession): Promise<void> {
  const avoir = (await AvoirModel.findOne({ _id: id, client_id: { $exists: true } }, null, { session }).lean<DocumentAvoir>())!;
  const solde = decimal.soustraire(decimal.soustraire(d(avoir.montant_initial), d(avoir.montant_utilise)), d(avoir.montant_rembourse));
  if (decimal.comparer(solde, ZERO) < 0) throw erreurs.conflit('avoir_insuffisant', 'Le montant dépasse ce qui reste sur l’avoir.', { solde: decimal.additionner(solde, ZERO) });
  if (avoir.statut !== 'annule') await AvoirModel.updateOne({ _id: id }, { $set: { statut: decimal.comparer(solde, ZERO) === 0 ? 'solde' : 'actif' } }, { session });
}

/**
 * Avoirs clients (A8) : créés par une opération source (retour, trop-perçu, geste commercial),
 * utilisés sur de futures ventes ou remboursés. Rien n'est modifiable librement ; tout est tracé.
 */
export const avoirService = {
  async lister(filtres: { client_id?: string; actifs?: boolean }, pagination: ParametresPagination): Promise<PageResultats<AvoirPublic>> {
    const filtre: Record<string, unknown> = { client_id: { $exists: true } };
    if (filtres.client_id) filtre.client_id = filtres.client_id;
    if (filtres.actifs) filtre.statut = 'actif';
    const [liste, total] = await Promise.all([
      AvoirModel.find(filtre).sort({ date: -1, _id: -1 }).skip(pagination.saut).limit(pagination.taille_page).lean<DocumentAvoir[]>(),
      AvoirModel.countDocuments(filtre),
    ]);
    return construirePage(liste.map(formater), total, pagination);
  },

  async consulter(id: string): Promise<AvoirPublic> {
    return formater(await trouver(id));
  },

  async creer(
    contexte: ContexteSession,
    donnees: { client_id: string; origine: { type: OrigineAvoir; id: string | null }; montant: string; motif?: string | null; date?: Date },
    session?: ClientSession,
  ): Promise<AvoirPublic> {
    if (decimal.comparer(donnees.montant, ZERO) <= 0) throw erreurs.donneesInvalides('Le montant de l’avoir doit être positif.', { champ: 'montant' });
    if (donnees.origine.type === 'geste_commercial' && !donnees.motif) throw erreurs.donneesInvalides('Indiquer la raison du geste commercial.', { champ: 'motif' });
    const executer = async (s: ClientSession) => {
      const [avoir] = await AvoirModel.create(
        [
          {
            reference: await prochaineReference('AV', s),
            client_id: donnees.client_id,
            origine: donnees.origine,
            motif: donnees.motif ?? null,
            date: donnees.date ?? new Date(),
            montant_initial: versDecimal(donnees.montant),
            created_by_id: contexte.utilisateur_id,
          },
        ],
        { session: s },
      );
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'creation', collection: 'avoirs', document_id: String(avoir._id) }, s);
      return String(avoir._id);
    };
    const id = session ? await executer(session) : await executerTransaction(executer);
    return formater(await trouver(id, session));
  },

  /** Utilise l'avoir sur une vente validée du même client (aucun mouvement d'argent). */
  async utiliser(contexte: ContexteSession, id: string, venteId: string, montant: string, session?: ClientSession): Promise<AvoirPublic> {
    const avoir = await trouver(id, session);
    if (avoir.statut !== 'actif') throw erreurs.conflit('avoir_inactif', 'Cet avoir n’est plus utilisable.');
    const vente = await venteService.lireVentePourOperation(contexte, venteId, session);
    if (vente.client_id !== String(avoir.client_id)) throw erreurs.donneesInvalides('La vente appartient à un autre client.', { champ: 'vente_id' });
    if (vente.statut !== 'validee') throw erreurs.conflit('vente_non_valide', 'Seule une vente validée peut être réglée par un avoir.');
    const executer = async (s: ClientSession) => {
      await AvoirModel.updateOne(
        { _id: id, statut: 'actif' },
        {
          $push: { utilisations: { utilisation_id: new Types.ObjectId(), vente_id: new Types.ObjectId(venteId), montant: versDecimal(montant), date: new Date(), annulee: false } },
          $inc: { montant_utilise: versDecimal(montant) },
        },
        { session: s },
      );
      await controlerSolde(avoir._id, s);
      await venteService.imputerEncaissement(venteId, montant, s);
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'avoirs', document_id: id }, s);
    };
    if (session) await executer(session);
    else await executerTransaction(executer);
    return formater(await trouver(id, session));
  },

  /** Rembourse tout ou partie du solde : argent rendu au client (mouvement d'argent sortant). */
  async rembourser(contexte: ContexteSession, id: string, donnees: { montant: string; mode: string; date?: Date; reference?: string | null }, session?: ClientSession): Promise<AvoirPublic> {
    const avoir = await trouver(id, session);
    if (avoir.statut !== 'actif') throw erreurs.conflit('avoir_inactif', 'Cet avoir n’est plus remboursable.');
    const executer = async (s: ClientSession) => {
      await AvoirModel.updateOne(
        { _id: id, statut: 'actif' },
        {
          $push: {
            remboursements: { remboursement_id: new Types.ObjectId(), montant: versDecimal(donnees.montant), mode: donnees.mode, date: donnees.date ?? new Date(), reference: donnees.reference ?? null, annulee: false },
          },
          $inc: { montant_rembourse: versDecimal(donnees.montant) },
        },
        { session: s },
      );
      await controlerSolde(avoir._id, s);
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'avoirs', document_id: id }, s);
    };
    if (session) await executer(session);
    else await executerTransaction(executer);
    return formater(await trouver(id, session));
  },

  /** Annule une utilisation (la vente redevient due) ou un remboursement (argent revenu). */
  async annulerMouvement(contexte: ContexteSession, id: string, mouvementId: string): Promise<AvoirPublic> {
    const avoir = await trouver(id);
    await executerTransaction(async (session) => {
      const utilisation = avoir.utilisations.find((u) => String(u.utilisation_id) === mouvementId && !u.annulee);
      const remboursement = avoir.remboursements.find((r) => String(r.remboursement_id) === mouvementId && !r.annulee);
      if (utilisation) {
        await AvoirModel.updateOne(
          { _id: id, 'utilisations.utilisation_id': utilisation.utilisation_id },
          { $set: { 'utilisations.$.annulee': true }, $inc: { montant_utilise: versDecimal(decimal.soustraire(ZERO, d(utilisation.montant))) } },
          { session },
        );
        await venteService.imputerEncaissement(String(utilisation.vente_id), decimal.soustraire(ZERO, d(utilisation.montant)), session);
      } else if (remboursement) {
        await AvoirModel.updateOne(
          { _id: id, 'remboursements.remboursement_id': remboursement.remboursement_id },
          { $set: { 'remboursements.$.annulee': true }, $inc: { montant_rembourse: versDecimal(decimal.soustraire(ZERO, d(remboursement.montant))) } },
          { session },
        );
      } else {
        throw erreurs.ressourceIntrouvable('Mouvement d’avoir introuvable ou déjà annulé.');
      }
      if (avoir.statut === 'solde') await AvoirModel.updateOne({ _id: id }, { $set: { statut: 'actif' } }, { session });
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'annulation', collection: 'avoirs', document_id: id }, session);
    });
    return formater(await trouver(id));
  },

  /** Annulation possible seulement si l'avoir n'a jamais été utilisé ni remboursé. */
  async annuler(contexte: ContexteSession, id: string, motif: string, session?: ClientSession): Promise<AvoirPublic> {
    const avoir = await trouver(id, session);
    if (avoir.statut === 'annule') return formater(avoir);
    if (decimal.comparer(d(avoir.montant_utilise), ZERO) > 0 || decimal.comparer(d(avoir.montant_rembourse), ZERO) > 0) {
      throw erreurs.conflit('avoir_utilise', 'Cet avoir a déjà été utilisé ou remboursé : annuler d’abord ces opérations.');
    }
    const executer = async (s: ClientSession) => {
      const maj = await AvoirModel.updateOne(
        { _id: id, statut: { $ne: 'annule' }, montant_utilise: versDecimal(ZERO), montant_rembourse: versDecimal(ZERO) },
        { $set: { statut: 'annule', motif_annulation: motif, annulee_at: new Date() } },
        { session: s },
      );
      if (maj.matchedCount === 0) throw erreurs.conflit('avoir_utilise', 'Cet avoir vient d’être utilisé : annulation impossible.');
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'annulation', collection: 'avoirs', document_id: id }, s);
    };
    if (session) await executer(session);
    else await executerTransaction(executer);
    return formater(await trouver(id, session));
  },

  async lireParOrigine(type: OrigineAvoir, origineId: string, session?: ClientSession): Promise<DocumentAvoir | null> {
    return AvoirModel.findOne({ 'origine.type': type, 'origine.id': new Types.ObjectId(origineId) }, null, { session }).lean<DocumentAvoir>();
  },

  /** Solde disponible de tous les avoirs actifs d'un client. */
  async soldeClient(clientId: string): Promise<string> {
    const avoirs = await AvoirModel.find({ client_id: clientId, statut: 'actif' }).lean<DocumentAvoir[]>();
    return avoirs.reduce((s, a) => decimal.additionner(s, decimal.soustraire(decimal.soustraire(d(a.montant_initial), d(a.montant_utilise)), d(a.montant_rembourse))), ZERO);
  },

  /** Remboursements validés d'une période (mouvements d'argent sortants). */
  async totalRembourse(filtreDate: Record<string, Date> | undefined): Promise<string> {
    const avoirs = await AvoirModel.find({ client_id: { $exists: true }, 'remboursements.0': { $exists: true } }).lean<DocumentAvoir[]>();
    let total = ZERO;
    for (const avoir of avoirs) {
      for (const r of avoir.remboursements) {
        if (r.annulee) continue;
        if (filtreDate?.$gte && r.date < filtreDate.$gte) continue;
        if (filtreDate?.$lte && r.date > filtreDate.$lte) continue;
        total = decimal.additionner(total, d(r.montant));
      }
    }
    return total;
  },
};
