import { decimal, depuisDecimal } from '../../../../database/decimalMongo.js';
import { executerTransaction } from '../../../../database/transactionMongo.js';
import { erreurs } from '../../../../http/erreurs/erreurApplication.js';
import { construirePage, type PageResultats, type ParametresPagination } from '../../../../http/pagination/paginationUtils.js';
import type { ContexteSession } from '../../../authentification/services/authentificationService.js';
import { journalOperationService } from '../../../journal-operations/services/journalOperationService.js';
import { stockService } from '../../../stock/services/stockService.js';
import { venteService } from '../../../ventes/services/venteService.js';
import { commandeClientService } from '../../commandes-clients/services/commandeClientService.js';
import { encaissementService } from '../../encaissements/services/encaissementService.js';
import { reservationService } from '../../reservations/services/reservationService.js';
import { LivraisonModel, type DocumentLivraison } from '../models/livraisonModel.js';

export interface LivraisonPublique {
  _id: string;
  reference: string;
  commande_id: string;
  client_id: string;
  date_livraison: Date;
  lignes: { ligne_commande_id: string; produit_id: string; format_id: string; quantite: string; prix_unitaire: string; montant: string }[];
  montant: string;
  vente_id: string;
  statut: string;
  motif_annulation: string | null;
  annulee_at: Date | null;
  created_at: Date;
}

function formater(livraison: DocumentLivraison): LivraisonPublique {
  return {
    _id: String(livraison._id),
    reference: livraison.reference,
    commande_id: String(livraison.commande_id),
    client_id: String(livraison.client_id),
    date_livraison: livraison.date_livraison,
    lignes: livraison.lignes.map((ligne) => {
      const quantite = depuisDecimal(ligne.quantite)!;
      const prix = depuisDecimal(ligne.prix_unitaire)!;
      return {
        ligne_commande_id: String(ligne.ligne_commande_id),
        produit_id: String(ligne.produit_id),
        format_id: String(ligne.format_id),
        quantite,
        prix_unitaire: prix,
        montant: decimal.multiplier(quantite, prix),
      };
    }),
    montant: depuisDecimal(livraison.montant)!,
    vente_id: String(livraison.vente_id),
    statut: livraison.statut,
    motif_annulation: livraison.motif_annulation ?? null,
    annulee_at: livraison.annulee_at ?? null,
    created_at: livraison.created_at,
  };
}

/** Livraisons (docs/v2/06 §5) : consultation et annulation tracée (contre-écritures, rien n'est effacé). */
export const livraisonService = {
  async lister(filtres: { commande_id?: string; client_id?: string }, pagination: ParametresPagination): Promise<PageResultats<LivraisonPublique>> {
    const filtre: Record<string, unknown> = {};
    if (filtres.commande_id) filtre.commande_id = filtres.commande_id;
    if (filtres.client_id) filtre.client_id = filtres.client_id;
    const [livraisons, total] = await Promise.all([
      LivraisonModel.find(filtre).sort({ date_livraison: -1, _id: -1 }).skip(pagination.saut).limit(pagination.taille_page).lean<DocumentLivraison[]>(),
      LivraisonModel.countDocuments(filtre),
    ]);
    return construirePage(livraisons.map(formater), total, pagination);
  },

  async consulter(id: string): Promise<LivraisonPublique> {
    const livraison = await LivraisonModel.findById(id).lean<DocumentLivraison>();
    if (!livraison) throw erreurs.ressourceIntrouvable('Livraison introuvable.');
    return formater(livraison);
  },

  /**
   * Annule une livraison : les marchandises rentrent (contre-écritures), les réservations consommées
   * sont rétablies si possible, les avances affectées redeviennent disponibles, la vente est annulée.
   */
  async annuler(contexte: ContexteSession, id: string, motif: string): Promise<LivraisonPublique> {
    const livraison = await LivraisonModel.findById(id).lean<DocumentLivraison>();
    if (!livraison) throw erreurs.ressourceIntrouvable('Livraison introuvable.');
    if (livraison.statut === 'annulee') return formater(livraison);
    await executerTransaction(async (session) => {
      const maj = await LivraisonModel.updateOne(
        { _id: id, statut: 'validee' },
        { $set: { statut: 'annulee', motif_annulation: motif, annulee_at: new Date(), annulee_par_id: contexte.utilisateur_id } },
        { session },
      );
      if (maj.matchedCount === 0) return;
      await encaissementService.retirerAffectationsVente(String(livraison.vente_id), session);
      await venteService.annulerDepuisLivraison(contexte, String(livraison.vente_id), motif, session);
      await stockService.contrepasserOrigine({ type: 'livraison', id }, motif, contexte, session);
      await commandeClientService.retablirApresAnnulationLivraison(livraison, session);
      for (const ligne of livraison.lignes) {
        for (const reservation of ligne.reservations) {
          await reservationService.restaurerConsommation(String(reservation.reservation_id), depuisDecimal(reservation.quantite)!, session);
        }
      }
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'annulation', collection: 'livraisons', document_id: id }, session);
    });
    return livraisonService.consulter(id);
  },
};
