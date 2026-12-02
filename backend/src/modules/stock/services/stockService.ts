import { Types, type ClientSession } from 'mongoose';

import { decimal, depuisDecimal, versDecimal } from '../../../database/decimalMongo.js';
import { executerTransaction } from '../../../database/transactionMongo.js';
import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { construirePage, type PageResultats, type ParametresPagination } from '../../../http/pagination/paginationUtils.js';
import type { ContexteSession } from '../../authentification/services/authentificationService.js';
import { journalOperationService } from '../../journal-operations/services/journalOperationService.js';
import { ProduitModel } from '../../produits/models/produitModel.js';
import { formatProduitService, type FormatProduitPublic } from '../../produits/services/formatProduitService.js';
import { produitService } from '../../produits/services/produitService.js';
import { MouvementStockModel, type DocumentMouvementStock } from '../models/mouvementStockModel.js';
import { StockModel, type DocumentStock } from '../models/stockModel.js';
import {
  SENS_MOUVEMENT,
  STATUTS_COUT,
  TYPES_ORIGINE,
  type SensMouvement,
  type StatutCout,
  type TypeOrigine,
} from '../schemas/mouvementStockSchema.js';

export { SENS_MOUVEMENT, STATUTS_COUT, TYPES_ORIGINE, type SensMouvement, type StatutCout, type TypeOrigine };

/**
 * Service Stock (docs/v2/03 et 04) : registre des mouvements, stock par produit et format,
 * réservations et valeurs au coût moyen pondéré. Les modules métier l'appellent dans leur transaction.
 */

export interface StockPublic {
  _id: string;
  produit_id: string;
  format_id: string;
  format_libelle: string;
  format_type: string;
  /** Format d'origine du produit (quantités en unité de base). */
  format_origine: boolean;
  contenance: string;
  unite_stock: string | null;
  quantite_presente: string;
  quantite_reservee: string;
  quantite_libre: string;
  /** Compatibilité V1 : quantité libre. */
  quantite_disponible: string;
  quantite_base: string;
  valeur_connue: string;
  quantite_cout_inconnu: string;
  quantite_cout_provisoire: string;
  /** Coût moyen par unité de format sur la part connue ; null sans part connue. */
  cout_moyen: string | null;
  version: number;
  updated_at: Date;
}

export interface MouvementStockPublic {
  _id: string;
  produit_id: string;
  format_id: string;
  sens: SensMouvement;
  quantite: string;
  contenance_appliquee: string;
  quantite_base: string;
  statut_cout: StatutCout;
  valeur: string;
  valeur_provisoire: string;
  quantite_cout_inconnu: string;
  date_mouvement: Date;
  origine_type: TypeOrigine;
  origine_id: string;
  ligne_id: string | null;
  reservation_id: string | null;
  cle_mouvement: string;
  annule_mouvement_id: string | null;
  motif: string | null;
  utilisateur_id: string | null;
  created_at: Date;
}

export interface FicheMouvementStock extends MouvementStockPublic {
  origine: { type: TypeOrigine; id: string };
  contre_ecriture_id: string | null;
}

/** Coût d'une entrée : valeur totale de la quantité entrée. Inconnu n'est jamais zéro. */
export type CoutEntree =
  | { statut: 'connu'; valeur: string }
  | { statut: 'provisoire'; valeur: string }
  | { statut: 'inconnu' }
  | { statut: 'parts'; parts: PartsCout };

/** Répartition d'une quantité entre coût connu, provisoire et inconnu. */
export interface PartsCout {
  quantite_cout_inconnu: string;
  quantite_cout_provisoire: string;
  valeur_connue: string;
  valeur_provisoire: string;
}

export interface MouvementDemande {
  produit_id: string;
  /** Format concerné ; format d'origine du produit si absent. */
  format_id?: string | null;
  sens: SensMouvement;
  /** Quantité positive, en unités du format. */
  quantite: string;
  ligne_id?: string | null;
  /** Entrées seulement ; inconnu par défaut. */
  cout?: CoutEntree;
  /** Sortie consommant une réservation : la quantité réservée diminue d'autant. */
  reservation_id?: string | null;
  /** Distingue deux mouvements d'une même ligne et d'un même format (part réservée / part libre). */
  cle_suffixe?: string;
}

export interface ResultatMouvement {
  mouvement_id: string;
  produit_id: string;
  format_id: string;
  ligne_id: string | null;
  sens: SensMouvement;
  quantite: string;
  quantite_base: string;
  parts: PartsCout;
}

type OrigineOperation = Exclude<TypeOrigine, 'manuel' | 'correction'>;

const ZERO = '0';
const vide = (): PartsCout => ({ quantite_cout_inconnu: ZERO, quantite_cout_provisoire: ZERO, valeur_connue: ZERO, valeur_provisoire: ZERO });

function d(valeur: Types.Decimal128 | null | undefined): string {
  return depuisDecimal(valeur) ?? ZERO;
}

function negatif(valeur: string): Types.Decimal128 {
  return versDecimal(decimal.soustraire(ZERO, valeur));
}

function min(a: string, b: string): string {
  return decimal.comparer(a, b) <= 0 ? a : b;
}

function statutDesParts(quantite: string, parts: PartsCout): StatutCout {
  if (decimal.comparer(parts.quantite_cout_inconnu, quantite) === 0) return 'inconnu';
  if (decimal.comparer(parts.quantite_cout_provisoire, quantite) === 0) return 'provisoire';
  if (decimal.comparer(parts.quantite_cout_inconnu, ZERO) === 0 && decimal.comparer(parts.quantite_cout_provisoire, ZERO) === 0) return 'connu';
  return 'mixte';
}

function partsEntree(quantite: string, cout: CoutEntree | undefined): PartsCout {
  if (!cout || cout.statut === 'inconnu') return { ...vide(), quantite_cout_inconnu: quantite };
  if (cout.statut === 'connu') return { ...vide(), valeur_connue: decimal.normaliser(cout.valeur) };
  if (cout.statut === 'provisoire') return { ...vide(), quantite_cout_provisoire: quantite, valeur_provisoire: decimal.normaliser(cout.valeur) };
  return cout.parts;
}

/**
 * Parts de coût d'une sortie, au prorata des parts du stock (docs/v2/04 §2) :
 * on ne sait pas quels sacs sortent, la proportion d'incertitude est donc conservée.
 */
export function partsSortie(stock: { presente: string; inconnu: string; provisoire: string; valeurConnue: string; valeurProvisoire: string }, quantite: string): PartsCout {
  if (decimal.comparer(quantite, stock.presente) >= 0) {
    return {
      quantite_cout_inconnu: stock.inconnu,
      quantite_cout_provisoire: stock.provisoire,
      valeur_connue: stock.valeurConnue,
      valeur_provisoire: stock.valeurProvisoire,
    };
  }
  let qi = min(decimal.diviser(decimal.multiplier(quantite, stock.inconnu), stock.presente, 4) ?? ZERO, stock.inconnu);
  const qp = min(decimal.diviser(decimal.multiplier(quantite, stock.provisoire), stock.presente, 4) ?? ZERO, stock.provisoire);
  const connuStock = decimal.soustraire(decimal.soustraire(stock.presente, stock.inconnu), stock.provisoire);
  let qc = decimal.soustraire(decimal.soustraire(quantite, qi), qp);
  if (decimal.comparer(qc, connuStock) > 0) {
    qi = decimal.additionner(qi, decimal.soustraire(qc, connuStock));
    qc = connuStock;
  }
  if (decimal.comparer(qc, ZERO) < 0) qc = ZERO;
  const vc = decimal.comparer(qc, connuStock) === 0 ? stock.valeurConnue : (decimal.diviser(decimal.multiplier(stock.valeurConnue, qc), connuStock, 2) ?? ZERO);
  const vp = decimal.comparer(qp, stock.provisoire) === 0 ? stock.valeurProvisoire : (decimal.diviser(decimal.multiplier(stock.valeurProvisoire, qp), stock.provisoire, 2) ?? ZERO);
  return { quantite_cout_inconnu: qi, quantite_cout_provisoire: qp, valeur_connue: vc, valeur_provisoire: vp };
}

function formater(mouvement: DocumentMouvementStock): MouvementStockPublic {
  return {
    _id: String(mouvement._id),
    produit_id: String(mouvement.produit_id),
    format_id: String(mouvement.format_id),
    sens: mouvement.sens,
    quantite: d(mouvement.quantite),
    contenance_appliquee: d(mouvement.contenance_appliquee),
    quantite_base: d(mouvement.quantite_base),
    statut_cout: mouvement.statut_cout ?? 'inconnu',
    valeur: d(mouvement.valeur),
    valeur_provisoire: d(mouvement.valeur_provisoire),
    quantite_cout_inconnu: d(mouvement.quantite_cout_inconnu),
    date_mouvement: mouvement.date_mouvement,
    origine_type: mouvement.origine_type,
    origine_id: String(mouvement.origine_id),
    ligne_id: mouvement.ligne_id ? String(mouvement.ligne_id) : null,
    reservation_id: mouvement.reservation_id ? String(mouvement.reservation_id) : null,
    cle_mouvement: mouvement.cle_mouvement,
    annule_mouvement_id: mouvement.annule_mouvement_id ? String(mouvement.annule_mouvement_id) : null,
    motif: mouvement.motif ?? null,
    utilisateur_id: mouvement.utilisateur_id ? String(mouvement.utilisateur_id) : null,
    created_at: mouvement.created_at,
  };
}

function formaterStock(stock: DocumentStock, format: FormatProduitPublic | undefined, unite: string | null): StockPublic {
  const presente = d(stock.quantite_presente);
  const reservee = d(stock.quantite_reservee);
  const libre = decimal.soustraire(presente, reservee);
  const inconnu = d(stock.quantite_cout_inconnu);
  const provisoire = d(stock.quantite_cout_provisoire);
  const connu = decimal.soustraire(decimal.soustraire(presente, inconnu), provisoire);
  const contenance = format?.contenance ?? '1';
  return {
    _id: String(stock._id),
    produit_id: String(stock.produit_id),
    format_id: String(stock.format_id),
    format_libelle: format?.libelle ?? 'Format inconnu',
    format_type: format?.type ?? 'unite',
    format_origine: format?.est_format_origine ?? false,
    contenance,
    unite_stock: unite,
    quantite_presente: presente,
    quantite_reservee: reservee,
    quantite_libre: libre,
    quantite_disponible: libre,
    quantite_base: decimal.multiplier(presente, contenance),
    valeur_connue: d(stock.valeur_connue),
    quantite_cout_inconnu: inconnu,
    quantite_cout_provisoire: provisoire,
    cout_moyen: decimal.comparer(connu, ZERO) > 0 ? decimal.diviser(d(stock.valeur_connue), connu, 2) : null,
    version: stock.version ?? 0,
    updated_at: stock.updated_at,
  };
}

function sensInverse(sens: SensMouvement): SensMouvement {
  return sens === 'entree' ? 'sortie' : 'entree';
}

function cleMouvement(origineType: TypeOrigine, origineId: string, ligneId: string | null | undefined, formatId: string, sens: SensMouvement): string {
  return `${origineType}:${origineId}:${ligneId ?? '-'}:${formatId}:${sens}`;
}

interface MouvementAAppliquer {
  produit_id: string;
  format_id?: string | null;
  sens: SensMouvement;
  quantite: string;
  origine_type: TypeOrigine;
  origine_id: string;
  ligne_id: string | null;
  cle?: string;
  cle_suffixe?: string;
  annule_mouvement_id: string | null;
  motif: string | null;
  cout?: CoutEntree;
  reservation_id?: string | null;
}

function erreurStockInsuffisant(mouvement: MouvementAAppliquer, format: FormatProduitPublic, libre: string) {
  return erreurs.conflit(
    'stock_insuffisant',
    `Stock insuffisant pour « ${format.libelle} » : ${libre} disponible(s), ${mouvement.quantite} demandé(s).`,
    {
      champ: 'quantite',
      produit_id: mouvement.produit_id,
      format_id: format._id,
      quantite_disponible: libre,
      quantite_demandee: mouvement.quantite,
    },
  );
}

/**
 * Applique un mouvement : met à jour le stock (conditionnellement pour une sortie) puis l'enregistre.
 * Une clé déjà enregistrée (nouvelle tentative) ne réécrit rien.
 */
async function appliquer(mouvement: MouvementAAppliquer, utilisateurId: string | null, session: ClientSession): Promise<ResultatMouvement> {
  if (decimal.comparer(mouvement.quantite, ZERO) <= 0) {
    throw erreurs.donneesInvalides('La quantité doit être positive.', { champ: 'quantite' });
  }
  const format = await formatProduitService.lirePourProduit(mouvement.produit_id, mouvement.format_id, session);
  const cle =
    mouvement.cle ??
    `${cleMouvement(mouvement.origine_type, mouvement.origine_id, mouvement.ligne_id, format._id, mouvement.sens)}${mouvement.cle_suffixe ? `:${mouvement.cle_suffixe}` : ''}`;
  const existant = await MouvementStockModel.findOne({ cle_mouvement: cle }, null, { session }).lean<DocumentMouvementStock>();
  if (existant) {
    return {
      mouvement_id: String(existant._id),
      produit_id: mouvement.produit_id,
      format_id: format._id,
      ligne_id: mouvement.ligne_id,
      sens: existant.sens,
      quantite: d(existant.quantite),
      quantite_base: d(existant.quantite_base),
      parts: {
        quantite_cout_inconnu: d(existant.quantite_cout_inconnu),
        quantite_cout_provisoire: d(existant.quantite_cout_provisoire),
        valeur_connue: d(existant.valeur),
        valeur_provisoire: d(existant.valeur_provisoire),
      },
    };
  }

  const produitId = new Types.ObjectId(mouvement.produit_id);
  const formatId = new Types.ObjectId(format._id);
  const maintenant = new Date();
  let parts: PartsCout;

  if (mouvement.sens === 'entree') {
    parts = partsEntree(mouvement.quantite, mouvement.cout);
    await StockModel.collection.updateOne(
      { produit_id: produitId, format_id: formatId },
      {
        $inc: {
          quantite_presente: versDecimal(mouvement.quantite),
          quantite_cout_inconnu: versDecimal(parts.quantite_cout_inconnu),
          quantite_cout_provisoire: versDecimal(parts.quantite_cout_provisoire),
          valeur_connue: versDecimal(parts.valeur_connue),
          valeur_provisoire: versDecimal(parts.valeur_provisoire),
          version: 1,
        },
        $set: { updated_at: maintenant },
        $setOnInsert: { created_at: maintenant, quantite_reservee: versDecimal(ZERO), schema_version: 2 },
      },
      { upsert: true, session },
    );
  } else {
    const stock = await StockModel.findOne({ produit_id: produitId, format_id: formatId }, null, { session }).lean<DocumentStock>();
    const presente = d(stock?.quantite_presente);
    const reservee = d(stock?.quantite_reservee);
    const libre = decimal.soustraire(presente, reservee);
    if (mouvement.reservation_id) {
      if (decimal.comparer(reservee, mouvement.quantite) < 0 || decimal.comparer(presente, mouvement.quantite) < 0) {
        throw erreurStockInsuffisant(mouvement, format, reservee);
      }
    } else if (decimal.comparer(libre, mouvement.quantite) < 0) {
      throw erreurStockInsuffisant(mouvement, format, libre);
    }
    parts = partsSortie(
      {
        presente,
        inconnu: d(stock!.quantite_cout_inconnu),
        provisoire: d(stock!.quantite_cout_provisoire),
        valeurConnue: d(stock!.valeur_connue),
        valeurProvisoire: d(stock!.valeur_provisoire),
      },
      mouvement.quantite,
    );
    const resultat = await StockModel.collection.updateOne(
      { _id: stock!._id, version: stock!.version },
      {
        $inc: {
          quantite_presente: negatif(mouvement.quantite),
          ...(mouvement.reservation_id ? { quantite_reservee: negatif(mouvement.quantite) } : {}),
          quantite_cout_inconnu: negatif(parts.quantite_cout_inconnu),
          quantite_cout_provisoire: negatif(parts.quantite_cout_provisoire),
          valeur_connue: negatif(parts.valeur_connue),
          valeur_provisoire: negatif(parts.valeur_provisoire),
          version: 1,
        },
        $set: { updated_at: maintenant },
      },
      { session },
    );
    if (resultat.modifiedCount === 0) {
      throw erreurs.conflit('stock_modifie', 'Le stock vient d’être modifié par une autre opération : réessayer.', { produit_id: mouvement.produit_id });
    }
  }

  await formatProduitService.marquerUtilise(format._id, session);
  const quantiteBase = decimal.multiplier(mouvement.quantite, format.contenance);
  const [cree] = await MouvementStockModel.create(
    [
      {
        produit_id: produitId,
        format_id: formatId,
        sens: mouvement.sens,
        quantite: versDecimal(mouvement.quantite),
        contenance_appliquee: versDecimal(format.contenance),
        quantite_base: versDecimal(quantiteBase),
        statut_cout: statutDesParts(mouvement.quantite, parts),
        valeur: versDecimal(parts.valeur_connue),
        valeur_provisoire: versDecimal(parts.valeur_provisoire),
        quantite_cout_inconnu: versDecimal(parts.quantite_cout_inconnu),
        quantite_cout_provisoire: versDecimal(parts.quantite_cout_provisoire),
        reservation_id: mouvement.reservation_id ?? null,
        date_mouvement: maintenant,
        origine_type: mouvement.origine_type,
        origine_id: mouvement.origine_id,
        ligne_id: mouvement.ligne_id,
        cle_mouvement: cle,
        annule_mouvement_id: mouvement.annule_mouvement_id,
        motif: mouvement.motif,
        utilisateur_id: utilisateurId,
      },
    ],
    { session },
  );
  return {
    mouvement_id: String(cree._id),
    produit_id: mouvement.produit_id,
    format_id: format._id,
    ligne_id: mouvement.ligne_id,
    sens: mouvement.sens,
    quantite: mouvement.quantite,
    quantite_base: quantiteBase,
    parts,
  };
}

async function enrichirStocks(stocks: DocumentStock[]): Promise<StockPublic[]> {
  const [formats, unites] = await Promise.all([
    formatProduitService.lireParIds([...new Set(stocks.map((stock) => String(stock.format_id)))]),
    produitService.lireUnites([...new Set(stocks.map((stock) => String(stock.produit_id)))]),
  ]);
  return stocks.map((stock) => formaterStock(stock, formats.get(String(stock.format_id)), unites.get(String(stock.produit_id)) ?? null));
}

export const stockService = {
  async listerStocks(
    filtres: { produit_id?: string; format_id?: string; produit_ids?: string[]; avec_quantite?: boolean; sous_seuil?: boolean },
    pagination: ParametresPagination,
  ): Promise<PageResultats<StockPublic>> {
    if (filtres.sous_seuil) {
      // Produits dont le total libre (tous formats, en unité de base) est sous le seuil d'alerte.
      const produits = await ProduitModel.find({ actif: true, seuil_alerte: { $ne: null } }, { _id: 1, seuil_alerte: 1 }).lean<{ _id: Types.ObjectId; seuil_alerte: Types.Decimal128 }[]>();
      const totaux = await stockService.totauxProduits(produits.map((p) => String(p._id)));
      filtres = { ...filtres, produit_ids: produits.filter((p) => decimal.comparer(totaux.get(String(p._id))?.libre_base ?? ZERO, d(p.seuil_alerte)) < 0).map((p) => String(p._id)) };
    }
    const filtre: Record<string, unknown> = {};
    if (filtres.produit_id) filtre.produit_id = new Types.ObjectId(filtres.produit_id);
    else if (filtres.produit_ids) filtre.produit_id = { $in: filtres.produit_ids.map((id) => new Types.ObjectId(id)) };
    if (filtres.format_id) filtre.format_id = new Types.ObjectId(filtres.format_id);
    if (filtres.avec_quantite) filtre.quantite_presente = { $gt: versDecimal(ZERO) };
    const [stocks, total] = await Promise.all([
      StockModel.find(filtre).sort({ produit_id: 1, _id: 1 }).skip(pagination.saut).limit(pagination.taille_page).lean<DocumentStock[]>(),
      StockModel.countDocuments(filtre),
    ]);
    return construirePage(await enrichirStocks(stocks), total, pagination);
  },

  /** Tous les stocks des produits demandés (fiches, formulaires, contrôles). */
  async stocksDesProduits(produitIds: readonly string[], session?: ClientSession): Promise<StockPublic[]> {
    const stocks = await StockModel.find({ produit_id: { $in: produitIds.map((id) => new Types.ObjectId(id)) } }, null, { session }).lean<DocumentStock[]>();
    return enrichirStocks(stocks);
  },

  /** Total d'un produit en unité de base, toutes formes confondues, sans double comptage. */
  async totauxProduits(produitIds: readonly string[]): Promise<Map<string, { presente_base: string; libre_base: string; reservee_base: string }>> {
    const stocks = await stockService.stocksDesProduits(produitIds);
    const totaux = new Map(produitIds.map((id) => [id, { presente_base: ZERO, libre_base: ZERO, reservee_base: ZERO }]));
    for (const stock of stocks) {
      const total = totaux.get(stock.produit_id)!;
      total.presente_base = decimal.additionner(total.presente_base, stock.quantite_base);
      total.libre_base = decimal.additionner(total.libre_base, decimal.multiplier(stock.quantite_libre, stock.contenance));
      total.reservee_base = decimal.additionner(total.reservee_base, decimal.multiplier(stock.quantite_reservee, stock.contenance));
    }
    return totaux;
  },

  async listerMouvements(
    filtres: {
      produit_id?: string;
      format_id?: string;
      sens?: SensMouvement;
      origine_type?: TypeOrigine;
      origine_id?: string;
      date_debut?: Date;
      date_fin?: Date;
    },
    pagination: ParametresPagination,
  ): Promise<PageResultats<MouvementStockPublic>> {
    const filtre: Record<string, unknown> = {};
    if (filtres.produit_id) filtre.produit_id = filtres.produit_id;
    if (filtres.format_id) filtre.format_id = filtres.format_id;
    if (filtres.sens) filtre.sens = filtres.sens;
    if (filtres.origine_type) filtre.origine_type = filtres.origine_type;
    if (filtres.origine_id) filtre.origine_id = filtres.origine_id;
    if (filtres.date_debut || filtres.date_fin) {
      filtre.date_mouvement = {
        ...(filtres.date_debut ? { $gte: filtres.date_debut } : {}),
        ...(filtres.date_fin ? { $lte: filtres.date_fin } : {}),
      };
    }
    const [mouvements, total] = await Promise.all([
      MouvementStockModel.find(filtre).sort({ date_mouvement: -1, _id: -1 }).skip(pagination.saut).limit(pagination.taille_page).lean<DocumentMouvementStock[]>(),
      MouvementStockModel.countDocuments(filtre),
    ]);
    return construirePage(mouvements.map(formater), total, pagination);
  },

  async consulterMouvement(id: string): Promise<FicheMouvementStock> {
    const mouvement = await MouvementStockModel.findById(id).lean<DocumentMouvementStock>();
    if (!mouvement) throw erreurs.ressourceIntrouvable('Mouvement de stock introuvable.');
    const contreEcriture = await MouvementStockModel.findOne({ annule_mouvement_id: mouvement._id }, { _id: 1 }).lean<{ _id: Types.ObjectId }>();
    return {
      ...formater(mouvement),
      origine: { type: mouvement.origine_type, id: String(mouvement.origine_id) },
      contre_ecriture_id: contreEcriture ? String(contreEcriture._id) : null,
    };
  },

  /** Contre-écriture unique d'une écriture manuelle (« Corriger le stock »). */
  async corrigerMouvement(contexte: ContexteSession, id: string, motif: string): Promise<FicheMouvementStock> {
    const mouvement = await MouvementStockModel.findById(id).lean<DocumentMouvementStock>();
    if (!mouvement) throw erreurs.ressourceIntrouvable('Mouvement de stock introuvable.');
    if (mouvement.origine_type !== 'manuel') {
      throw erreurs.conflit(
        'correction_par_origine',
        mouvement.origine_type === 'correction'
          ? 'Une contre-écriture ne se corrige pas.'
          : 'Ce mouvement est généré par une opération : corriger ou annuler l’opération d’origine.',
        { origine_type: mouvement.origine_type, origine_id: String(mouvement.origine_id) },
      );
    }
    const dejaCorrige = await MouvementStockModel.findOne({ annule_mouvement_id: mouvement._id }, { _id: 1 }).lean<{ _id: Types.ObjectId }>();
    if (dejaCorrige) return stockService.consulterMouvement(String(dejaCorrige._id));

    const idContreEcriture = await executerTransaction(async (session) => {
      const sens = sensInverse(mouvement.sens);
      const resultat = await appliquer(
        {
          produit_id: String(mouvement.produit_id),
          format_id: String(mouvement.format_id),
          sens,
          quantite: d(mouvement.quantite),
          origine_type: 'correction',
          origine_id: String(mouvement._id),
          ligne_id: null,
          annule_mouvement_id: String(mouvement._id),
          motif,
          cout: sens === 'entree' ? { statut: 'parts', parts: partsDuMouvement(mouvement) } : undefined,
        },
        contexte.utilisateur_id,
        session,
      );
      await journalOperationService.enregistrer(
        { utilisateur_id: contexte.utilisateur_id, action: 'correction', collection: 'mouvements_stock', document_id: resultat.mouvement_id },
        session,
      );
      return resultat.mouvement_id;
    });
    return stockService.consulterMouvement(idContreEcriture);
  },

  /** Enregistre les mouvements d'une opération validée, dans un ordre stable (pas d'interblocage). */
  async enregistrerMouvements(
    origine: { type: OrigineOperation; id: string },
    mouvements: MouvementDemande[],
    contexte: ContexteSession,
    session: ClientSession,
  ): Promise<ResultatMouvement[]> {
    const ordonnes = [...mouvements].sort((a, b) =>
      `${a.produit_id}:${a.format_id ?? ''}:${a.sens}`.localeCompare(`${b.produit_id}:${b.format_id ?? ''}:${b.sens}`),
    );
    const resultats: ResultatMouvement[] = [];
    for (const mouvement of ordonnes) {
      resultats.push(
        await appliquer(
          {
            produit_id: mouvement.produit_id,
            format_id: mouvement.format_id,
            sens: mouvement.sens,
            quantite: mouvement.quantite,
            origine_type: origine.type,
            origine_id: origine.id,
            ligne_id: mouvement.ligne_id ?? null,
            cle_suffixe: mouvement.cle_suffixe,
            annule_mouvement_id: null,
            motif: null,
            cout: mouvement.cout,
            reservation_id: mouvement.reservation_id,
          },
          contexte.utilisateur_id,
          session,
        ),
      );
    }
    return resultats;
  },

  /**
   * Contrepasse les mouvements d'une opération annulée. Une sortie annulée rentre avec ses parts de coût
   * d'origine ; une entrée annulée sort au prorata. Les réservations consommées ne sont pas recréées ici
   * (le service des réservations s'en charge).
   */
  async contrepasserOrigine(
    origine: { type: OrigineOperation; id: string },
    motif: string,
    contexte: ContexteSession,
    session: ClientSession,
  ): Promise<ResultatMouvement[]> {
    const originaux = await MouvementStockModel.find(
      { origine_type: origine.type, origine_id: origine.id, annule_mouvement_id: null },
      null,
      { session },
    ).lean<DocumentMouvementStock[]>();
    // Les entrées des sorties annulées d'abord : une annulation qui libère du stock ne bloque pas la suivante.
    const ordonnes = originaux.sort((a, b) =>
      a.sens === b.sens ? `${a.produit_id}:${a.format_id}`.localeCompare(`${b.produit_id}:${b.format_id}`) : a.sens === 'sortie' ? -1 : 1,
    );
    const deja = new Set(
      (await MouvementStockModel.find({ annule_mouvement_id: { $in: originaux.map((m) => m._id) } }, { annule_mouvement_id: 1 }, { session }).lean<
        { annule_mouvement_id: Types.ObjectId }[]
      >()).map((m) => String(m.annule_mouvement_id)),
    );
    const resultats: ResultatMouvement[] = [];
    for (const original of ordonnes) {
      if (deja.has(String(original._id))) continue;
      const sens = sensInverse(original.sens);
      resultats.push(
        await appliquer(
          {
            produit_id: String(original.produit_id),
            format_id: String(original.format_id),
            sens,
            quantite: d(original.quantite),
            origine_type: origine.type,
            origine_id: origine.id,
            ligne_id: original.ligne_id ? String(original.ligne_id) : null,
            cle: `${original.cle_mouvement}:annulation`,
            annule_mouvement_id: String(original._id),
            motif,
            cout: sens === 'entree' ? { statut: 'parts', parts: partsDuMouvement(original) } : undefined,
          },
          contexte.utilisateur_id,
          session,
        ),
      );
    }
    return resultats;
  },

  /** Écriture manuelle (origine « manuel »), dans sa propre transaction. */
  async enregistrerEcritureManuelle(
    contexte: ContexteSession,
    donnees: { produit_id: string; format_id?: string | null; sens: SensMouvement; quantite: string; motif: string; cout?: CoutEntree },
  ): Promise<FicheMouvementStock> {
    await produitService.verifierProduitStockable(donnees.produit_id, null, 'produit_id');
    const origineId = String(new Types.ObjectId());
    const id = await executerTransaction(async (session) => {
      const resultat = await appliquer(
        {
          produit_id: donnees.produit_id,
          format_id: donnees.format_id,
          sens: donnees.sens,
          quantite: donnees.quantite,
          motif: donnees.motif,
          cout: donnees.cout,
          origine_type: 'manuel',
          origine_id: origineId,
          ligne_id: null,
          annule_mouvement_id: null,
        },
        contexte.utilisateur_id,
        session,
      );
      await journalOperationService.enregistrer(
        { utilisateur_id: contexte.utilisateur_id, action: 'creation', collection: 'mouvements_stock', document_id: resultat.mouvement_id },
        session,
      );
      return resultat.mouvement_id;
    });
    return stockService.consulterMouvement(id);
  },

  /**
   * Quantité présente et version du stock de chaque produit sous son format d'origine
   * (inventaires V1) ; format précisé avec lireEtatsFormats.
   */
  async lireEtats(produitIds: readonly string[], session?: ClientSession): Promise<Map<string, { quantite_disponible: string; version: number }>> {
    const etats = new Map(produitIds.map((id) => [id, { quantite_disponible: ZERO, version: 0 }]));
    for (const id of produitIds) {
      const format = await formatProduitService.formatParDefaut(id, session);
      const stock = await StockModel.findOne({ produit_id: id, format_id: format._id }, null, { session }).lean<DocumentStock>();
      if (stock) etats.set(id, { quantite_disponible: d(stock.quantite_presente), version: stock.version ?? 0 });
    }
    return etats;
  },

  async lireEtatStock(produitId: string, formatId: string, session?: ClientSession): Promise<{ presente: string; reservee: string; libre: string; version: number }> {
    const stock = await StockModel.findOne({ produit_id: produitId, format_id: formatId }, null, { session }).lean<DocumentStock>();
    const presente = d(stock?.quantite_presente);
    const reservee = d(stock?.quantite_reservee);
    return { presente, reservee, libre: decimal.soustraire(presente, reservee), version: stock?.version ?? 0 };
  },

  /** Réserve q unités libres (mise à jour conditionnelle : jamais deux promesses sur la même quantité). */
  async reserverQuantite(produitId: string, formatId: string, quantite: string, session: ClientSession): Promise<boolean> {
    const resultat = await StockModel.collection.updateOne(
      {
        produit_id: new Types.ObjectId(produitId),
        format_id: new Types.ObjectId(formatId),
        $expr: { $gte: [{ $subtract: ['$quantite_presente', '$quantite_reservee'] }, versDecimal(quantite)] },
      },
      { $inc: { quantite_reservee: versDecimal(quantite), version: 1 }, $set: { updated_at: new Date() } },
      { session },
    );
    return resultat.modifiedCount === 1;
  },

  /** Libère q unités réservées. */
  async libererQuantite(produitId: string, formatId: string, quantite: string, session: ClientSession): Promise<void> {
    const resultat = await StockModel.collection.updateOne(
      { produit_id: new Types.ObjectId(produitId), format_id: new Types.ObjectId(formatId), quantite_reservee: { $gte: versDecimal(quantite) } },
      { $inc: { quantite_reservee: negatif(quantite), version: 1 }, $set: { updated_at: new Date() } },
      { session },
    );
    if (resultat.modifiedCount !== 1) throw erreurs.conflit('reservation_incoherente', 'Quantité réservée insuffisante pour cette libération.');
  },

  async produitADesMouvements(produitId: string): Promise<boolean> {
    return (await MouvementStockModel.exists({ produit_id: produitId })) !== null;
  },

  /** Valeur et parts de coût du stock (rapports). */
  async valeurStocks(): Promise<{ valeur_connue: string; valeur_provisoire: string; stocks_cout_incomplet: number }> {
    const stocks = await StockModel.find({ quantite_presente: { $gt: versDecimal(ZERO) } }).lean<DocumentStock[]>();
    let connue = ZERO;
    let provisoire = ZERO;
    let incomplets = 0;
    for (const stock of stocks) {
      connue = decimal.additionner(connue, d(stock.valeur_connue));
      provisoire = decimal.additionner(provisoire, d(stock.valeur_provisoire));
      if (decimal.comparer(d(stock.quantite_cout_inconnu), ZERO) > 0) incomplets += 1;
    }
    return { valeur_connue: connue, valeur_provisoire: provisoire, stocks_cout_incomplet: incomplets };
  },
};

function partsDuMouvement(mouvement: DocumentMouvementStock): PartsCout {
  return {
    quantite_cout_inconnu: d(mouvement.quantite_cout_inconnu),
    quantite_cout_provisoire: d(mouvement.quantite_cout_provisoire),
    valeur_connue: d(mouvement.valeur),
    valeur_provisoire: d(mouvement.valeur_provisoire),
  };
}
