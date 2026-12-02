import { Types, type ClientSession } from 'mongoose';

import { decimal, depuisDecimal, versDecimal } from '../../../../database/decimalMongo.js';
import { erreurs } from '../../../../http/erreurs/erreurApplication.js';
import { formatProduitService } from '../../../produits/services/formatProduitService.js';
import { stockService } from '../../../stock/services/stockService.js';
import { ReservationModel, type DocumentReservation } from '../models/reservationModel.js';

/**
 * Réservations (docs/v2/03 « Réservations », arbitrage A2) :
 * sacs disponibles d'abord, puis vrac nécessaire aux sacs à préparer ; le reste est « à obtenir ».
 * Chaque réservation est une mise à jour conditionnelle du stock libre : jamais de double promesse.
 */

const ZERO = '0';

function d(valeur: Types.Decimal128 | null | undefined): string {
  return depuisDecimal(valeur) ?? ZERO;
}

export function restantReservation(reservation: DocumentReservation): string {
  return decimal.soustraire(
    decimal.soustraire(decimal.soustraire(d(reservation.quantite), d(reservation.quantite_consommee)), d(reservation.quantite_liberee)),
    d(reservation.quantite_transferee),
  );
}

function plancher(valeur: string): string {
  return valeur.split('.')[0] ?? ZERO;
}

export interface ResultatReservation {
  reserve: string;
  reserve_vrac_pour_preparation: string;
  a_preparer: string;
  a_obtenir: string;
}

export interface SituationLigne {
  ligne_commande_id: string;
  reserve: string;
  a_preparer: string;
  vrac_reserve_base: string;
}

async function incrementer(
  id: Types.ObjectId,
  champ: 'quantite_consommee' | 'quantite_liberee' | 'quantite_transferee',
  quantite: string,
  session: ClientSession,
): Promise<void> {
  await ReservationModel.updateOne({ _id: id }, { $inc: { [champ]: versDecimal(quantite) } }, { session });
  const apres = (await ReservationModel.findById(id, null, { session }).lean<DocumentReservation>())!;
  const restant = restantReservation(apres);
  if (decimal.comparer(restant, ZERO) < 0) throw erreurs.conflit('reservation_incoherente', 'Réservation déjà utilisée par une autre opération.');
  if (decimal.comparer(restant, ZERO) === 0) await ReservationModel.updateOne({ _id: id }, { $set: { statut: 'soldee' } }, { session });
}

async function creerReservation(
  donnees: {
    commande_id: string;
    ligne_commande_id: string;
    produit_id: string;
    format_id: string;
    format_cible_id: string;
    quantite: string;
    reservation_origine_id?: string | null;
  },
  session: ClientSession,
): Promise<boolean> {
  if (!(await stockService.reserverQuantite(donnees.produit_id, donnees.format_id, donnees.quantite, session))) return false;
  await ReservationModel.create([{ ...donnees, quantite: versDecimal(donnees.quantite), reservation_origine_id: donnees.reservation_origine_id ?? null }], { session });
  return true;
}

export const reservationService = {
  async lireActives(filtre: Record<string, unknown>, session?: ClientSession): Promise<DocumentReservation[]> {
    return ReservationModel.find({ ...filtre, statut: 'active' }, null, { session }).sort({ created_at: 1 }).lean<DocumentReservation[]>();
  },

  /**
   * Réserve pour une ligne le besoin restant (en unités du format demandé) : format demandé libre,
   * puis vrac libre pour les sacs manquants (sacs entiers), le reste « à obtenir ».
   */
  async reserverLigne(
    ligne: { commande_id: string; ligne_commande_id: string; produit_id: string; format_id: string; besoin: string },
    session: ClientSession,
  ): Promise<ResultatReservation> {
    const resultat: ResultatReservation = { reserve: ZERO, reserve_vrac_pour_preparation: ZERO, a_preparer: ZERO, a_obtenir: ligne.besoin };
    if (decimal.comparer(ligne.besoin, ZERO) <= 0) return { ...resultat, a_obtenir: ZERO };
    const format = await formatProduitService.lirePourProduit(ligne.produit_id, ligne.format_id, session);

    const etat = await stockService.lireEtatStock(ligne.produit_id, format._id, session);
    const a = decimal.comparer(etat.libre, ligne.besoin) < 0 ? etat.libre : ligne.besoin;
    if (decimal.comparer(a, ZERO) > 0) {
      if (!(await creerReservation({ ...ligne, format_id: format._id, format_cible_id: format._id, quantite: a }, session))) {
        throw erreurs.conflit('stock_modifie', 'Le stock vient d’être réservé par une autre opération : réessayer.');
      }
      resultat.reserve = a;
    }
    let manque = decimal.soustraire(ligne.besoin, a);
    if (decimal.comparer(manque, ZERO) > 0 && format.type === 'contenant') {
      const vrac = await formatProduitService.lireVrac(ligne.produit_id, session);
      if (vrac) {
        const etatVrac = await stockService.lireEtatStock(ligne.produit_id, vrac._id, session);
        const sacsPossibles = plancher(decimal.diviser(etatVrac.libre, format.contenance, 4) ?? ZERO);
        const sacs = decimal.comparer(sacsPossibles, manque) < 0 ? sacsPossibles : plancher(manque);
        if (decimal.comparer(sacs, ZERO) > 0) {
          const quantiteVrac = decimal.multiplier(sacs, format.contenance);
          if (!(await creerReservation({ ...ligne, format_id: vrac._id, format_cible_id: format._id, quantite: quantiteVrac }, session))) {
            throw erreurs.conflit('stock_modifie', 'Le stock vient d’être réservé par une autre opération : réessayer.');
          }
          resultat.reserve_vrac_pour_preparation = quantiteVrac;
          resultat.a_preparer = sacs;
          manque = decimal.soustraire(manque, sacs);
        }
      }
    }
    resultat.a_obtenir = manque;
    return resultat;
  },

  /**
   * Sorties d'une livraison : réservations du format demandé d'abord (consommées), puis stock libre.
   * Le vrac réservé pour des sacs n'est pas livrable tel quel : il faut d'abord mettre en sacs.
   */
  async allouerLivraison(
    ligne: { commande_id: string; ligne_commande_id: string; produit_id: string; format_id: string; quantite: string },
    session: ClientSession,
  ): Promise<{ format_id: string; quantite: string; reservation_id: string | null }[]> {
    const reservations = await reservationService.lireActives(
      { commande_id: ligne.commande_id, ligne_commande_id: ligne.ligne_commande_id, format_id: ligne.format_id },
      session,
    );
    const sorties: { format_id: string; quantite: string; reservation_id: string | null }[] = [];
    let reste = ligne.quantite;
    for (const reservation of reservations) {
      if (decimal.comparer(reste, ZERO) <= 0) break;
      const disponible = restantReservation(reservation);
      const pris = decimal.comparer(disponible, reste) < 0 ? disponible : reste;
      if (decimal.comparer(pris, ZERO) <= 0) continue;
      await incrementer(reservation._id, 'quantite_consommee', pris, session);
      sorties.push({ format_id: ligne.format_id, quantite: pris, reservation_id: String(reservation._id) });
      reste = decimal.soustraire(reste, pris);
    }
    if (decimal.comparer(reste, ZERO) > 0) sorties.push({ format_id: ligne.format_id, quantite: reste, reservation_id: null });
    return sorties;
  },

  /** Rétablit une réservation consommée (annulation d'une livraison), si le stock le permet. */
  async restaurerConsommation(reservationId: string, quantite: string, session: ClientSession): Promise<void> {
    const reservation = await ReservationModel.findById(reservationId, null, { session }).lean<DocumentReservation>();
    if (!reservation) return;
    if (!(await stockService.reserverQuantite(String(reservation.produit_id), String(reservation.format_id), quantite, session))) return;
    await ReservationModel.updateOne(
      { _id: reservation._id },
      { $inc: { quantite_consommee: versDecimal(decimal.soustraire(ZERO, quantite)) }, $set: { statut: 'active' } },
      { session },
    );
  },

  /** Libère toutes les réservations restantes d'une commande (ou d'une ligne). */
  async liberer(filtre: { commande_id: string; ligne_commande_id?: string }, session: ClientSession): Promise<void> {
    const reservations = await reservationService.lireActives(
      { commande_id: new Types.ObjectId(filtre.commande_id), ...(filtre.ligne_commande_id ? { ligne_commande_id: new Types.ObjectId(filtre.ligne_commande_id) } : {}) },
      session,
    );
    for (const reservation of reservations) {
      const restant = restantReservation(reservation);
      if (decimal.comparer(restant, ZERO) > 0) {
        await stockService.libererQuantite(String(reservation.produit_id), String(reservation.format_id), restant, session);
        await incrementer(reservation._id, 'quantite_liberee', restant, session);
      } else {
        await ReservationModel.updateOne({ _id: reservation._id }, { $set: { statut: 'soldee' } }, { session });
      }
    }
  },

  /**
   * Mise en sacs pour une commande : prélève sur le vrac réservé de la ligne (sorties à passer avec
   * reservation_id), puis, après l'entrée des sacs, réserve les sacs produits (reserverSacsPrepares).
   */
  async prelevementVracReserve(
    ligne: { commande_id: string; ligne_commande_id: string; produit_id: string; format_cible_id: string; quantite_vrac: string },
    session: ClientSession,
  ): Promise<{ reservation_id: string; quantite: string }[]> {
    const vrac = await formatProduitService.lireVrac(ligne.produit_id, session);
    if (!vrac) return [];
    const reservations = await reservationService.lireActives(
      { commande_id: ligne.commande_id, ligne_commande_id: ligne.ligne_commande_id, format_id: vrac._id, format_cible_id: ligne.format_cible_id },
      session,
    );
    const prelevements: { reservation_id: string; quantite: string }[] = [];
    let reste = ligne.quantite_vrac;
    for (const reservation of reservations) {
      if (decimal.comparer(reste, ZERO) <= 0) break;
      const disponible = restantReservation(reservation);
      const pris = decimal.comparer(disponible, reste) < 0 ? disponible : reste;
      if (decimal.comparer(pris, ZERO) <= 0) continue;
      await incrementer(reservation._id, 'quantite_transferee', pris, session);
      prelevements.push({ reservation_id: String(reservation._id), quantite: pris });
      reste = decimal.soustraire(reste, pris);
    }
    return prelevements;
  },

  async reserverSacsPrepares(
    ligne: { commande_id: string; ligne_commande_id: string; produit_id: string; format_id: string; quantite: string; origine_id?: string | null },
    session: ClientSession,
  ): Promise<void> {
    const ok = await creerReservation(
      {
        commande_id: ligne.commande_id,
        ligne_commande_id: ligne.ligne_commande_id,
        produit_id: ligne.produit_id,
        format_id: ligne.format_id,
        format_cible_id: ligne.format_id,
        quantite: ligne.quantite,
        reservation_origine_id: ligne.origine_id ?? null,
      },
      session,
    );
    if (!ok) throw erreurs.conflit('stock_modifie', 'Les sacs préparés n’ont pas pu être réservés : réessayer.');
  },

  /**
   * Après une perte ou un inventaire : si la quantité présente passe sous la quantité réservée,
   * les réservations les plus récentes sont réduites du strict nécessaire (docs/v2/03).
   * Renvoie les commandes concernées.
   */
  async reajusterApresBaisse(produitId: string, formatId: string, session: ClientSession, quantiteApresAjustement?: string): Promise<string[]> {
    const etat = await stockService.lireEtatStock(produitId, formatId, session);
    let exces = decimal.soustraire(etat.reservee, quantiteApresAjustement ?? etat.presente);
    if (decimal.comparer(exces, ZERO) <= 0) return [];
    const reservations = (await reservationService.lireActives({ produit_id: new Types.ObjectId(produitId), format_id: new Types.ObjectId(formatId) }, session)).reverse();
    const commandes = new Set<string>();
    for (const reservation of reservations) {
      if (decimal.comparer(exces, ZERO) <= 0) break;
      const restant = restantReservation(reservation);
      const pris = decimal.comparer(restant, exces) < 0 ? restant : exces;
      if (decimal.comparer(pris, ZERO) <= 0) continue;
      await stockService.libererQuantite(produitId, formatId, pris, session);
      await incrementer(reservation._id, 'quantite_liberee', pris, session);
      commandes.add(String(reservation.commande_id));
      exces = decimal.soustraire(exces, pris);
    }
    return [...commandes];
  },

  /** Libère les réservations créées par une opération (mise en sacs annulée). */
  async libererParOrigine(origineId: string, session: ClientSession): Promise<void> {
    const reservations = await reservationService.lireActives({ reservation_origine_id: new Types.ObjectId(origineId) }, session);
    for (const reservation of reservations) {
      const restant = restantReservation(reservation);
      if (decimal.comparer(restant, ZERO) > 0) {
        await stockService.libererQuantite(String(reservation.produit_id), String(reservation.format_id), restant, session);
        await incrementer(reservation._id, 'quantite_liberee', restant, session);
      }
    }
  },

  /** Réservé (format demandé) et à préparer (vrac réservé, converti en unités demandées) par ligne. */
  async situationCommande(commandeId: string, session?: ClientSession): Promise<Map<string, SituationLigne>> {
    const reservations = await reservationService.lireActives({ commande_id: new Types.ObjectId(commandeId) }, session);
    const formats = await formatProduitService.lireParIds([...new Set(reservations.map((r) => String(r.format_cible_id)))], session);
    const situation = new Map<string, SituationLigne>();
    for (const reservation of reservations) {
      const ligneId = String(reservation.ligne_commande_id);
      const courant = situation.get(ligneId) ?? { ligne_commande_id: ligneId, reserve: ZERO, a_preparer: ZERO, vrac_reserve_base: ZERO };
      const restant = restantReservation(reservation);
      if (String(reservation.format_id) === String(reservation.format_cible_id)) {
        courant.reserve = decimal.additionner(courant.reserve, restant);
      } else {
        const contenance = formats.get(String(reservation.format_cible_id))?.contenance ?? '1';
        courant.vrac_reserve_base = decimal.additionner(courant.vrac_reserve_base, restant);
        courant.a_preparer = decimal.additionner(courant.a_preparer, decimal.diviser(restant, contenance, 4) ?? ZERO);
      }
      situation.set(ligneId, courant);
    }
    return situation;
  },
};
