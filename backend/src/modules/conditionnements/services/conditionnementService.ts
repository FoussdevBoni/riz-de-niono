import { Types, type ClientSession } from 'mongoose';

import { prochaineReference } from '../../../database/compteurs.js';
import { decimal, depuisDecimal, versDecimal } from '../../../database/decimalMongo.js';
import { executerTransaction } from '../../../database/transactionMongo.js';
import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { construirePage, type PageResultats, type ParametresPagination } from '../../../http/pagination/paginationUtils.js';
import type { ContexteSession } from '../../authentification/services/authentificationService.js';
import { reservationService } from '../../commercialisation/reservations/services/reservationService.js';
import { journalOperationService } from '../../journal-operations/services/journalOperationService.js';
import { formatProduitService, type FormatProduitPublic } from '../../produits/services/formatProduitService.js';
import { produitService } from '../../produits/services/produitService.js';
import { additionnerParts, transfererParts } from '../../stock/services/repartitionCouts.js';
import { stockService, type MouvementDemande } from '../../stock/services/stockService.js';
import { ConditionnementModel, type DocumentConditionnement, type TypeConditionnement } from '../models/conditionnementModel.js';

const ZERO = '0';
const d = (v: Types.Decimal128 | null | undefined) => depuisDecimal(v ?? null) ?? ZERO;

export interface DonneesConditionnement {
  type?: TypeConditionnement;
  produit_id: string;
  date?: Date;
  source: { format_id: string; quantite: string };
  destinations: { format_id: string; quantite: string }[];
  perte_base?: string;
  motif_perte?: string | null;
  emballages?: { produit_id: string; format_id?: string | null; quantite: string }[];
  frais?: string;
  commande?: { commande_id: string; ligne_commande_id: string } | null;
  origine?: { type: string; id: string } | null;
  note?: string | null;
  cle_idempotence?: string | null;
}

export interface ConditionnementPublic {
  _id: string;
  reference: string;
  type: TypeConditionnement;
  produit_id: string;
  date: Date;
  source: { format_id: string; quantite: string };
  destinations: { format_id: string; quantite: string }[];
  perte_base: string;
  motif_perte: string | null;
  emballages: { produit_id: string; format_id: string; quantite: string }[];
  frais: string;
  commande_id: string | null;
  statut: string;
  note: string | null;
  created_at: Date;
}

function formater(c: DocumentConditionnement): ConditionnementPublic {
  return {
    _id: String(c._id),
    reference: c.reference,
    type: c.type,
    produit_id: String(c.produit_id),
    date: c.date,
    source: { format_id: String(c.source.format_id), quantite: d(c.source.quantite) },
    destinations: c.destinations.map((x) => ({ format_id: String(x.format_id), quantite: d(x.quantite) })),
    perte_base: d(c.perte_base),
    motif_perte: c.motif_perte,
    emballages: c.emballages.map((e) => ({ produit_id: String(e.produit_id), format_id: String(e.format_id), quantite: d(e.quantite) })),
    frais: d(c.frais),
    commande_id: c.commande_id ? String(c.commande_id) : null,
    statut: c.statut,
    note: c.note,
    created_at: c.created_at,
  };
}

/**
 * Mettre en sacs, vider des sacs, changer de format (docs/v2/03 §7) : mouvements, emballages,
 * transfert de valeur et de réservation dans une seule transaction ; conservation exacte de la matière.
 */
export const conditionnementService = {
  async lister(filtres: { produit_id?: string }, pagination: ParametresPagination): Promise<PageResultats<ConditionnementPublic>> {
    const filtre: Record<string, unknown> = {};
    if (filtres.produit_id) filtre.produit_id = filtres.produit_id;
    const [liste, total] = await Promise.all([
      ConditionnementModel.find(filtre).sort({ date: -1, _id: -1 }).skip(pagination.saut).limit(pagination.taille_page).lean<DocumentConditionnement[]>(),
      ConditionnementModel.countDocuments(filtre),
    ]);
    return construirePage(liste.map(formater), total, pagination);
  },

  async consulter(id: string): Promise<ConditionnementPublic> {
    const c = await ConditionnementModel.findById(id).lean<DocumentConditionnement>();
    if (!c) throw erreurs.ressourceIntrouvable('Opération introuvable.');
    return formater(c);
  },

  async creer(contexte: ContexteSession, donnees: DonneesConditionnement, sessionExterne?: ClientSession): Promise<ConditionnementPublic> {
    const executer = (session: ClientSession) => conditionnementService.enregistrer(contexte, donnees, session);
    const id = sessionExterne ? await executer(sessionExterne) : await executerTransaction(executer);
    if (sessionExterne) return formater((await ConditionnementModel.findById(id, null, { session: sessionExterne }).lean<DocumentConditionnement>())!);
    return conditionnementService.consulter(id);
  },

  /** Cœur de l'opération, dans la transaction fournie (utilisé aussi par la vente et la transformation). */
  async enregistrer(contexte: ContexteSession, donnees: DonneesConditionnement, session: ClientSession): Promise<string> {
    if (donnees.cle_idempotence) {
      const existant = await ConditionnementModel.findOne({ cle_idempotence: donnees.cle_idempotence }, { _id: 1 }, { session }).lean<{ _id: Types.ObjectId }>();
      if (existant) return String(existant._id);
    }
    await produitService.verifierProduitStockable(donnees.produit_id, null, 'produit_id');
    const destinations = donnees.destinations.filter((x) => decimal.comparer(x.quantite, ZERO) > 0);
    if (destinations.length === 0) throw erreurs.donneesInvalides('Indiquer au moins un format obtenu et sa quantité.', { champ: 'destinations' });
    if (decimal.comparer(donnees.source.quantite, ZERO) <= 0) throw erreurs.donneesInvalides('Indiquer la quantité utilisée.', { champ: 'source.quantite' });
    const source = await formatProduitService.lirePourProduit(donnees.produit_id, donnees.source.format_id, session, 'source.format_id');
    const formatsDest: FormatProduitPublic[] = [];
    for (const [index, destination] of destinations.entries()) {
      const format = await formatProduitService.lirePourProduit(donnees.produit_id, destination.format_id, session, `destinations[${index}].format_id`);
      if (format._id === source._id) throw erreurs.donneesInvalides('Le format obtenu doit différer du format utilisé.', { champ: `destinations[${index}].format_id` });
      formatsDest.push(format);
    }
    const perte = donnees.perte_base ?? ZERO;
    if (decimal.comparer(perte, ZERO) < 0) throw erreurs.donneesInvalides('La perte ne peut pas être négative.', { champ: 'perte_base' });
    const baseSource = decimal.multiplier(donnees.source.quantite, source.contenance);
    const basesDest = destinations.map((x, i) => decimal.multiplier(x.quantite, formatsDest[i]!.contenance));
    const totalObtenu = decimal.additionner(ZERO, ...basesDest);
    if (decimal.comparer(baseSource, decimal.additionner(totalObtenu, perte)) !== 0) {
      throw erreurs.donneesInvalides(
        `Le total ne correspond pas : ${baseSource} utilisés, ${totalObtenu} obtenus et ${perte} de perte déclarée.`,
        { champ: 'destinations', quantite_utilisee: baseSource, quantite_obtenue: totalObtenu, perte },
        'quantites_incoherentes',
      );
    }
    if (decimal.comparer(perte, ZERO) > 0 && !donnees.motif_perte) {
      throw erreurs.donneesInvalides('Expliquer la perte (sac déchiré, humidité…).', { champ: 'motif_perte' });
    }
    const type: TypeConditionnement =
      donnees.type ?? (source.type === 'vrac' ? 'mise_en_sacs' : formatsDest.every((f) => f.type === 'vrac') ? 'vidage' : 'changement_format');

    const id = new Types.ObjectId();
    const origine = { type: 'conditionnement' as const, id: String(id) };

    // Sorties de la source : vrac réservé pour la commande d'abord, puis stock libre.
    const sortiesSource: MouvementDemande[] = [];
    let reste = donnees.source.quantite;
    if (donnees.commande && formatsDest.length === 1) {
      const prelevements = await reservationService.prelevementVracReserve(
        { ...donnees.commande, produit_id: donnees.produit_id, format_cible_id: formatsDest[0]!._id, quantite_vrac: baseSource },
        session,
      );
      for (const p of prelevements) {
        sortiesSource.push({ produit_id: donnees.produit_id, format_id: source._id, sens: 'sortie', quantite: p.quantite, reservation_id: p.reservation_id, cle_suffixe: p.reservation_id });
        reste = decimal.soustraire(reste, p.quantite);
      }
    }
    if (decimal.comparer(reste, ZERO) > 0) sortiesSource.push({ produit_id: donnees.produit_id, format_id: source._id, sens: 'sortie', quantite: reste, cle_suffixe: 'libre' });
    const resultatsSource = await stockService.enregistrerMouvements(origine, sortiesSource, contexte, session);

    // Emballages consommés (sacs vides), facultatifs : leur valeur connue s'ajoute au coût des sacs.
    let valeurAjoutee = donnees.frais ?? ZERO;
    for (const [index, emballage] of (donnees.emballages ?? []).entries()) {
      if (decimal.comparer(emballage.quantite, ZERO) <= 0) continue;
      const [sortie] = await stockService.enregistrerMouvements(
        origine,
        [{ produit_id: emballage.produit_id, format_id: emballage.format_id ?? null, sens: 'sortie', quantite: emballage.quantite, cle_suffixe: `emballage${index}` }],
        contexte,
        session,
      );
      valeurAjoutee = decimal.additionner(valeurAjoutee, sortie!.parts.valeur_connue);
    }

    const parts = transfererParts(
      { quantite: donnees.source.quantite, parts: additionnerParts(resultatsSource.map((r) => r.parts)) },
      destinations.map((x, i) => ({ quantite: x.quantite, quantite_base: basesDest[i]! })),
      valeurAjoutee,
    );
    await stockService.enregistrerMouvements(
      origine,
      destinations.map((x, i) => ({ produit_id: donnees.produit_id, format_id: formatsDest[i]!._id, sens: 'entree' as const, quantite: x.quantite, cout: { statut: 'parts' as const, parts: parts[i]! } })),
      contexte,
      session,
    );
    // Les sacs préparés pour une commande lui restent réservés.
    if (donnees.commande && formatsDest.length === 1) {
      await reservationService.reserverSacsPrepares(
        { ...donnees.commande, produit_id: donnees.produit_id, format_id: formatsDest[0]!._id, quantite: destinations[0]!.quantite, origine_id: String(id) },
        session,
      );
    }
    if (decimal.comparer(perte, ZERO) > 0 || source.type !== 'vrac') await reservationService.reajusterApresBaisse(donnees.produit_id, source._id, session);

    await ConditionnementModel.create(
      [
        {
          _id: id,
          reference: await prochaineReference('SAC', session),
          type,
          produit_id: donnees.produit_id,
          date: donnees.date ?? new Date(),
          source: { format_id: source._id, quantite: versDecimal(donnees.source.quantite) },
          destinations: destinations.map((x, i) => ({ format_id: formatsDest[i]!._id, quantite: versDecimal(x.quantite) })),
          perte_base: versDecimal(perte),
          motif_perte: donnees.motif_perte ?? null,
          emballages: (donnees.emballages ?? []).map((e) => ({ produit_id: e.produit_id, format_id: e.format_id ?? null, quantite: versDecimal(e.quantite) })),
          frais: versDecimal(donnees.frais ?? ZERO),
          commande_id: donnees.commande?.commande_id ?? null,
          ligne_commande_id: donnees.commande?.ligne_commande_id ?? null,
          origine: donnees.origine ?? null,
          note: donnees.note ?? null,
          cle_idempotence: donnees.cle_idempotence ?? null,
          created_by_id: contexte.utilisateur_id,
        },
      ],
      { session },
    );
    await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'creation', collection: 'conditionnements', document_id: String(id) }, session);
    return String(id);
  },

  /** Annulation tracée : refusée si les sacs produits ne sont plus présents (déjà vendus). */
  async annuler(contexte: ContexteSession, id: string, motif: string): Promise<ConditionnementPublic> {
    const c = await ConditionnementModel.findById(id).lean<DocumentConditionnement>();
    if (!c) throw erreurs.ressourceIntrouvable('Opération introuvable.');
    if (c.statut === 'annulee') return formater(c);
    await executerTransaction(async (session) => {
      const maj = await ConditionnementModel.updateOne({ _id: id, statut: 'validee' }, { $set: { statut: 'annulee', motif_annulation: motif, annulee_at: new Date() } }, { session });
      if (maj.matchedCount === 0) return;
      if (c.commande_id) await reservationService.libererParOrigine(id, session);
      await stockService.contrepasserOrigine({ type: 'conditionnement', id }, motif, contexte, session);
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'annulation', collection: 'conditionnements', document_id: id }, session);
    });
    return conditionnementService.consulter(id);
  },
};
