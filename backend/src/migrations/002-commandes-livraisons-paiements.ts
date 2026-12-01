/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from 'mongoose';

import type { Migration } from '../database/migrations/executeurMigrations.js';

/**
 * 002 — Commandes, livraisons, paiements (docs/v2/09 §4).
 * - Ventes : l'unicité passe de commande_id à livraison_id ; format d'origine sur les lignes.
 * - Commandes : référence, cumuls livrés, format d'origine ; une commande livrée reçoit une livraison
 *   rétroactive liée à sa vente existante, sans nouveau mouvement de stock ; les commandes ouvertes
 *   réservent le stock libre, par ordre de date.
 * - Encaissements : client et commande repris de la vente, affectation « migration » vers la vente.
 * Idempotente (schema_version, existence des livraisons et réservations).
 */

const { Decimal128, ObjectId } = mongoose.mongo;
const dec = (valeur: string) => Decimal128.fromString(valeur);
const num = (valeur: unknown) => Number((valeur as { toString(): string } | null | undefined)?.toString() ?? '0');

export const migration002: Migration = {
  identifiant: '002-commandes-livraisons-paiements',
  description: 'Livraisons rétroactives, réservations des commandes ouvertes, affectations des paiements',

  async appliquer({ db, simulation, journal }) {
    const ventes = db.collection('ventes');
    const commandes = db.collection('commandes_clients');
    const livraisons = db.collection('livraisons');
    const encaissements = db.collection('encaissements');
    const formats = db.collection('formats_produits');
    const stocks = db.collection('stocks');
    const reservations = db.collection('reservations');
    const compteurs = db.collection<{ _id: string; valeur: number }>('compteurs');
    const rapport = { commandes: 0, livraisons_creees: 0, reservations_creees: 0, encaissements: 0, ventes: 0 };

    const origine = new Map<string, mongoose.mongo.ObjectId>();
    for (const format of await formats.find({ est_format_origine: true }).toArray()) origine.set(String(format.produit_id), format._id as mongoose.mongo.ObjectId);

    async function reference(prefixe: string, date: Date): Promise<string> {
      const annee = date.getUTCFullYear();
      const resultat = await compteurs.findOneAndUpdate({ _id: `${prefixe}-${annee}` }, { $inc: { valeur: 1 } }, { upsert: true, returnDocument: 'after' });
      return `${prefixe}-${annee}-${String(resultat?.valeur ?? 1).padStart(5, '0')}`;
    }

    const aMigrer = await commandes.find({ schema_version: { $ne: 2 } }).sort({ date_commande: 1, _id: 1 }).toArray();
    rapport.commandes = aMigrer.length;
    rapport.encaissements = await encaissements.countDocuments({ client_id: { $exists: false } });
    rapport.ventes = await ventes.countDocuments({ 'lignes.format_id': { $exists: false } });
    journal(`${rapport.commandes} commandes, ${rapport.encaissements} encaissements, ${rapport.ventes} ventes à migrer`);
    if (simulation) return rapport;

    const index = await ventes.indexes().catch(() => []);
    if (index.some((element) => element.name === 'commande_id_1' && element.unique)) await ventes.dropIndex('commande_id_1');

    for (const vente of await ventes.find({ 'lignes.format_id': { $exists: false } }).toArray()) {
      const lignes = (vente.lignes as Record<string, unknown>[]).map((ligne) => ({ ...ligne, format_id: origine.get(String(ligne.produit_id)) ?? null }));
      await ventes.updateOne({ _id: vente._id }, { $set: { lignes, livraison_id: vente.livraison_id ?? null } });
    }

    for (const commande of aMigrer) {
      const livree = commande.statut === 'livree';
      const lignes: Record<string, any>[] = (commande.lignes as Record<string, any>[]).map((ligne) => ({
        ...ligne,
        format_id: ligne.format_id ?? origine.get(String(ligne.produit_id)) ?? null,
        quantite_livree: livree ? ligne.quantite : (ligne.quantite_livree ?? dec('0')),
        quantite_annulee: ligne.quantite_annulee ?? dec('0'),
      }));
      const ref = commande.reference ?? (await reference('CMD', commande.date_commande as Date));

      if (livree && commande.vente_id && !(await livraisons.findOne({ vente_id: commande.vente_id }))) {
        const livraisonId = new ObjectId();
        const date = (commande.livree_at as Date) ?? (commande.updated_at as Date) ?? new Date();
        await livraisons.insertOne({
          _id: livraisonId,
          reference: await reference('BL', date),
          commande_id: commande._id,
          client_id: commande.client_id,
          date_livraison: date,
          lignes: lignes.map((ligne) => ({
            ligne_commande_id: ligne.ligne_id,
            produit_id: ligne.produit_id,
            format_id: ligne.format_id,
            quantite: ligne.quantite,
            prix_unitaire: ligne.prix_unitaire,
            reservations: [],
          })),
          montant: commande.montant_total,
          vente_id: commande.vente_id,
          statut: 'validee',
          cle_idempotence: null,
          validated_by_id: commande.livree_par_id ?? null,
          motif_annulation: null,
          annulee_at: null,
          annulee_par_id: null,
          created_at: date,
          updated_at: date,
        });
        await ventes.updateOne({ _id: commande.vente_id }, { $set: { livraison_id: livraisonId } });
        rapport.livraisons_creees += 1;
      }

      if (['en_cours', 'en_expedition'].includes(String(commande.statut)) && !(await reservations.findOne({ commande_id: commande._id }))) {
        for (const ligne of lignes) {
          if (!ligne.format_id) continue;
          const stock = await stocks.findOne({ produit_id: ligne.produit_id, format_id: ligne.format_id });
          const libre = num(stock?.quantite_presente) - num(stock?.quantite_reservee);
          const besoin = num(ligne.quantite) - num(ligne.quantite_livree) - num(ligne.quantite_annulee);
          const quantite = Math.min(libre, besoin);
          if (!stock || quantite <= 0) continue;
          const texte = String(Math.round(quantite * 10000) / 10000);
          await stocks.updateOne({ _id: stock._id }, { $inc: { quantite_reservee: dec(texte), version: 1 } });
          const maintenant = new Date();
          await reservations.insertOne({
            commande_id: commande._id,
            ligne_commande_id: ligne.ligne_id,
            produit_id: ligne.produit_id,
            format_id: ligne.format_id,
            format_cible_id: ligne.format_id,
            quantite: dec(texte),
            quantite_consommee: dec('0'),
            quantite_liberee: dec('0'),
            quantite_transferee: dec('0'),
            reservation_origine_id: null,
            statut: 'active',
            created_at: maintenant,
            updated_at: maintenant,
          });
          rapport.reservations_creees += 1;
        }
      }
      await commandes.updateOne({ _id: commande._id }, { $set: { lignes, reference: ref, schema_version: 2 } });
    }

    for (const encaissement of await encaissements.find({ client_id: { $exists: false } }).toArray()) {
      const vente = encaissement.vente_id ? await ventes.findOne({ _id: encaissement.vente_id }) : null;
      const valide = encaissement.statut === 'validee';
      await encaissements.updateOne(
        { _id: encaissement._id },
        {
          $set: {
            client_id: vente?.client_id ?? null,
            commande_id: vente?.commande_id ?? null,
            affectations:
              valide && vente
                ? [{ affectation_id: new ObjectId(), vente_id: vente._id, montant: encaissement.montant, mode: 'migration', date: encaissement.validated_at ?? encaissement.date_paiement, annulee: false }]
                : [],
            montant_affecte: valide && vente ? encaissement.montant : dec('0'),
            cle_idempotence: null,
          },
        },
      );
    }
    return rapport;
  },

  async verifierApres({ db }) {
    // Montant encaissé de chaque vente = somme des affectations actives.
    for (const vente of await db.collection('ventes').find({ statut: 'validee' }).toArray()) {
      const encaissements = await db.collection('encaissements').find({ 'affectations.vente_id': vente._id, statut: 'validee' }).toArray();
      const somme = encaissements
        .flatMap((e) => (e.affectations as { vente_id: unknown; montant: unknown; annulee: boolean }[]).filter((a) => !a.annulee && String(a.vente_id) === String(vente._id)))
        .reduce((total, a) => total + num(a.montant), 0);
      if (Math.abs(somme - num(vente.montant_encaisse)) > 0.001) throw new Error(`Vente ${String(vente._id)} : encaissé ${num(vente.montant_encaisse)} ≠ affectations ${somme}`);
    }
    // Toute vente issue d'une commande livrée a une livraison.
    const sansLivraison = await db.collection('ventes').countDocuments({ commande_id: { $ne: null }, livraison_id: null });
    if (sansLivraison) throw new Error(`${sansLivraison} ventes de commande sans livraison.`);
    // Quantité réservée = somme des réservations actives restantes.
    for (const stock of await db.collection('stocks').find({ quantite_reservee: { $gt: dec('0') } }).toArray()) {
      const actives = await db.collection('reservations').find({ produit_id: stock.produit_id, format_id: stock.format_id, statut: 'active' }).toArray();
      const somme = actives.reduce((t, r) => t + num(r.quantite) - num(r.quantite_consommee) - num(r.quantite_liberee) - num(r.quantite_transferee), 0);
      if (Math.abs(somme - num(stock.quantite_reservee)) > 0.0001) throw new Error(`Réservations incohérentes pour le stock ${String(stock._id)}`);
    }
  },
};
