import mongoose from 'mongoose';

import type { Migration } from '../database/migrations/executeurMigrations.js';

/**
 * 001 — Formats de vente et stock par format (docs/v2/09 §4).
 * - Un format d'origine par produit stockable (vrac pour une unité continue, sinon « à l'unité »),
 *   référence = code du produit ; aucune conversion en vrac, aucune fusion.
 * - Stocks : un document par (produit, format d'origine) ; présente = ancien solde, réservé 0,
 *   coût inconnu sur toute la quantité (aucune valeur supposée).
 * - Mouvements : format d'origine, contenance 1, quantité de base = quantité, coût inconnu.
 * Idempotente : ne traite que les documents sans format.
 */

const { Decimal128, ObjectId } = mongoose.mongo;
const UNITES_CONTINUES = /^(kg|kgs|kilo|kilos|kilogrammes?|g|grammes?|t|tonnes?|l|litres?|ml)$/i;

function normaliser(libelle: string): string {
  return libelle.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function dec(valeur: string) {
  return Decimal128.fromString(valeur);
}

export const migration001: Migration = {
  identifiant: '001-formats-et-stocks',
  description: 'Formats d’origine des produits, stock par format et mouvements enrichis',

  async appliquer({ db, simulation, journal }) {
    const produits = db.collection('produits');
    const formats = db.collection('formats_produits');
    const stocks = db.collection('stocks');
    const mouvements = db.collection('mouvements_stock');
    const rapport = { formats_crees: 0, stocks_migres: 0, mouvements_migres: 0, unites: {} as Record<string, string> };

    const listeProduits = await produits.find({ stockable: { $ne: false } }).toArray();
    const origines = new Map<string, mongoose.mongo.ObjectId>();
    for (const produit of listeProduits) {
      const existant = await formats.findOne({ produit_id: produit._id, est_format_origine: true });
      if (existant) {
        origines.set(String(produit._id), existant._id as mongoose.mongo.ObjectId);
        continue;
      }
      const unite = String(produit.unite_stock ?? '').trim();
      const type = UNITES_CONTINUES.test(unite) ? 'vrac' : 'unite';
      rapport.unites[unite] = type;
      const libelle = type === 'vrac' ? `Vrac (${unite})` : `À l'unité (${unite})`;
      const referenceLibre = !(await formats.findOne({ reference: produit.code }));
      const id = new ObjectId();
      origines.set(String(produit._id), id);
      rapport.formats_crees += 1;
      if (simulation) continue;
      const maintenant = new Date();
      await formats.insertOne({
        _id: id,
        produit_id: produit._id,
        type,
        libelle,
        libelle_normalise: normaliser(libelle),
        reference: referenceLibre ? produit.code : null,
        contenance: dec('1'),
        prix_vente: produit.prix_vente ?? null,
        emballage_produit_id: null,
        est_format_origine: true,
        publie: false,
        actif: true,
        premier_mouvement_at: null,
        created_at: maintenant,
        updated_at: maintenant,
      });
    }

    const anciensStocks = await stocks.find({ format_id: { $exists: false } }).toArray();
    rapport.stocks_migres = anciensStocks.length;
    const anciensMouvements = await mouvements.countDocuments({ format_id: { $exists: false } });
    rapport.mouvements_migres = anciensMouvements;
    journal(`${rapport.formats_crees} formats, ${rapport.stocks_migres} stocks, ${rapport.mouvements_migres} mouvements à migrer`);
    if (simulation) return rapport;

    // L'ancien index unique (un stock par produit) empêcherait plusieurs formats.
    const index = await stocks.indexes().catch(() => []);
    if (index.some((element) => element.name === 'produit_id_1')) await stocks.dropIndex('produit_id_1');

    for (const stock of anciensStocks) {
      const formatId = origines.get(String(stock.produit_id));
      if (!formatId) throw new Error(`Stock d'un produit sans format d'origine : ${String(stock.produit_id)}`);
      const quantite = stock.quantite_disponible ?? dec('0');
      await stocks.updateOne(
        { _id: stock._id, format_id: { $exists: false } },
        {
          $set: {
            format_id: formatId,
            quantite_presente: quantite,
            quantite_reservee: dec('0'),
            quantite_cout_inconnu: quantite,
            quantite_cout_provisoire: dec('0'),
            valeur_connue: dec('0'),
            valeur_provisoire: dec('0'),
            schema_version: 2,
          },
          $unset: { quantite_disponible: '' },
        },
      );
    }
    await stocks.createIndex({ produit_id: 1, format_id: 1 }, { unique: true });

    for (const [produitId, formatId] of origines) {
      const resultat = await mouvements.updateMany({ produit_id: new ObjectId(produitId), format_id: { $exists: false } }, [
        {
          $set: {
            format_id: formatId,
            contenance_appliquee: dec('1'),
            quantite_base: '$quantite',
            statut_cout: 'inconnu',
            valeur: dec('0'),
            valeur_provisoire: dec('0'),
            quantite_cout_inconnu: '$quantite',
            quantite_cout_provisoire: dec('0'),
            reservation_id: null,
          },
        },
      ]);
      if (resultat.matchedCount > 0) {
        await formats.updateOne({ _id: formatId, premier_mouvement_at: null }, { $set: { premier_mouvement_at: new Date() } });
      }
    }
    return rapport;
  },

  async verifierApres({ db }) {
    if (await db.collection('stocks').countDocuments({ format_id: { $exists: false } })) throw new Error('Stocks sans format restants.');
    if (await db.collection('mouvements_stock').countDocuments({ format_id: { $exists: false } })) throw new Error('Mouvements sans format restants.');
    // Σ mouvements = quantité présente, pour chaque (produit, format).
    const sommes = await db
      .collection('mouvements_stock')
      .aggregate([
        {
          $group: {
            _id: { produit_id: '$produit_id', format_id: '$format_id' },
            solde: { $sum: { $cond: [{ $eq: ['$sens', 'entree'] }, '$quantite', { $multiply: ['$quantite', -1] }] } },
          },
        },
      ])
      .toArray();
    for (const somme of sommes) {
      const stock = await db.collection('stocks').findOne({ produit_id: somme._id.produit_id, format_id: somme._id.format_id });
      const presente = Number(stock?.quantite_presente?.toString() ?? '0');
      if (Math.abs(presente - Number(somme.solde.toString())) > 1e-6) {
        throw new Error(`Écart de stock pour le produit ${String(somme._id.produit_id)} : ${presente} ≠ ${somme.solde}`);
      }
    }
  },
};
