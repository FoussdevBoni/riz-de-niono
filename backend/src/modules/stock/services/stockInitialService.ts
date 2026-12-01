import { model, Schema, Types, type ClientSession } from 'mongoose';

import { prochaineReference } from '../../../database/compteurs.js';
import { decimal, depuisDecimal, versDecimal } from '../../../database/decimalMongo.js';
import { executerTransaction } from '../../../database/transactionMongo.js';
import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { construirePage, type PageResultats, type ParametresPagination } from '../../../http/pagination/paginationUtils.js';
import type { ContexteSession } from '../../authentification/services/authentificationService.js';
import { journalOperationService } from '../../journal-operations/services/journalOperationService.js';
import { produitService } from '../../produits/services/produitService.js';
import { stockService } from './stockService.js';

/**
 * Stock initial (docs/v2/03 §8) : quantités présentes au démarrage. Un coût absent est un coût inconnu,
 * jamais zéro. Origine « stock_initial » distincte des corrections manuelles.
 */
const stockInitialSchema = new Schema(
  {
    reference: { type: String, required: true },
    date: { type: Date, required: true },
    lignes: {
      type: [{ _id: false, ligne_id: Schema.Types.ObjectId, produit_id: Schema.Types.ObjectId, format_id: Schema.Types.ObjectId, quantite: Schema.Types.Decimal128, cout_unitaire: Schema.Types.Decimal128 }],
      default: [],
    },
    note: { type: String, default: null },
    cle_idempotence: { type: String, default: null },
    created_by_id: { type: Schema.Types.ObjectId, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false }, versionKey: false },
);
stockInitialSchema.index({ cle_idempotence: 1 }, { unique: true, partialFilterExpression: { cle_idempotence: { $type: 'string' } } });

interface DocumentStockInitial {
  _id: Types.ObjectId;
  reference: string;
  date: Date;
  lignes: { ligne_id: Types.ObjectId; produit_id: Types.ObjectId; format_id: Types.ObjectId; quantite: Types.Decimal128; cout_unitaire: Types.Decimal128 | null }[];
  note: string | null;
  created_at: Date;
}

const StockInitialModel = model('StockInitial', stockInitialSchema, 'stocks_initiaux');

function formater(s: DocumentStockInitial) {
  return {
    _id: String(s._id),
    reference: s.reference,
    date: s.date,
    note: s.note,
    lignes: s.lignes.map((l) => ({
      produit_id: String(l.produit_id),
      format_id: String(l.format_id),
      quantite: depuisDecimal(l.quantite)!,
      cout_unitaire: depuisDecimal(l.cout_unitaire ?? null),
    })),
    created_at: s.created_at,
  };
}

export const stockInitialService = {
  async lister(pagination: ParametresPagination): Promise<PageResultats<ReturnType<typeof formater>>> {
    const [liste, total] = await Promise.all([
      StockInitialModel.find().sort({ date: -1 }).skip(pagination.saut).limit(pagination.taille_page).lean<DocumentStockInitial[]>(),
      StockInitialModel.countDocuments(),
    ]);
    return construirePage(liste.map(formater), total, pagination);
  },

  async creer(
    contexte: ContexteSession,
    donnees: { date: Date; lignes: { produit_id: string; format_id: string | null; quantite: string; cout_unitaire: string | null }[]; note: string | null; cle_idempotence: string | null },
  ) {
    if (donnees.lignes.length === 0) throw erreurs.donneesInvalides('Indiquer au moins un produit.', { champ: 'lignes' });
    for (const [index, ligne] of donnees.lignes.entries()) await produitService.verifierProduitStockable(ligne.produit_id, null, `lignes[${index}].produit_id`);
    const id = await executerTransaction(async (session: ClientSession) => {
      if (donnees.cle_idempotence) {
        const existant = await StockInitialModel.findOne({ cle_idempotence: donnees.cle_idempotence }, { _id: 1 }, { session }).lean<{ _id: Types.ObjectId }>();
        if (existant) return String(existant._id);
      }
      const documentId = new Types.ObjectId();
      const lignes = donnees.lignes.map((l) => ({ ...l, ligne_id: new Types.ObjectId() }));
      const resultats = await stockService.enregistrerMouvements(
        { type: 'stock_initial', id: String(documentId) },
        lignes.map((l) => ({
          produit_id: l.produit_id,
          format_id: l.format_id,
          sens: 'entree' as const,
          quantite: l.quantite,
          ligne_id: String(l.ligne_id),
          cout: l.cout_unitaire !== null ? { statut: 'connu' as const, valeur: decimal.multiplier(l.quantite, l.cout_unitaire) } : { statut: 'inconnu' as const },
        })),
        contexte,
        session,
      );
      await StockInitialModel.create(
        [
          {
            _id: documentId,
            reference: await prochaineReference('INI', session),
            date: donnees.date,
            lignes: lignes.map((l) => ({
              ligne_id: l.ligne_id,
              produit_id: l.produit_id,
              format_id: resultats.find((r) => r.ligne_id === String(l.ligne_id))!.format_id,
              quantite: versDecimal(l.quantite),
              cout_unitaire: versDecimal(l.cout_unitaire),
            })),
            note: donnees.note,
            cle_idempotence: donnees.cle_idempotence,
            created_by_id: contexte.utilisateur_id,
          },
        ],
        { session },
      );
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'creation', collection: 'stocks_initiaux', document_id: String(documentId) }, session);
      return String(documentId);
    });
    return formater((await StockInitialModel.findById(id).lean<DocumentStockInitial>())!);
  },
};
