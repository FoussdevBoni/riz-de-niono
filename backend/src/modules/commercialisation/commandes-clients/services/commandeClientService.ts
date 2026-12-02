import { createHash } from 'node:crypto';
import { Types, type ClientSession } from 'mongoose';

import { prochaineReference } from '../../../../database/compteurs.js';
import { decimal, depuisDecimal, versDecimal } from '../../../../database/decimalMongo.js';
import { executerTransaction } from '../../../../database/transactionMongo.js';
import { erreurs } from '../../../../http/erreurs/erreurApplication.js';
import { construirePage, type PageResultats, type ParametresPagination } from '../../../../http/pagination/paginationUtils.js';
import type { ContexteSession } from '../../../authentification/services/authentificationService.js';
import { journalOperationService } from '../../../journal-operations/services/journalOperationService.js';
import { formatProduitService } from '../../../produits/services/formatProduitService.js';
import { stockService } from '../../../stock/services/stockService.js';
import { montantTotal, venteService, type LigneVenteSaisie, type VentePublique } from '../../../ventes/services/venteService.js';
import { clientService } from '../../clients/services/clientService.js';
import { encaissementService } from '../../encaissements/services/encaissementService.js';
import { LivraisonModel, type DocumentLivraison } from '../../livraisons/models/livraisonModel.js';
import { reservationService, type ResultatReservation } from '../../reservations/services/reservationService.js';
import { CommandeClientModel, type DocumentCommandeClient, type DocumentLigneCommande } from '../models/commandeClientModel.js';
import { STATUTS_COMMANDE, type StatutCommande } from '../schemas/commandeClientSchema.js';

export { STATUTS_COMMANDE, type StatutCommande };

const ZERO = '0';
const ACTIVITE = 'commercialisation' as const;
const OUVERTES: StatutCommande[] = ['en_cours', 'en_expedition', 'partiellement_livree'];
const versChaine = (id: unknown) => (id ? String(id) : null);
const d = (valeur: Types.Decimal128 | null | undefined) => depuisDecimal(valeur ?? null) ?? ZERO;

export interface LigneCommandePublique {
  ligne_id: string;
  produit_id: string;
  format_id: string | null;
  quantite: string;
  prix_unitaire: string;
  montant: string;
  quantite_livree: string;
  quantite_annulee: string;
  /** Reste à livrer = quantité − livrée − annulée. */
  quantite_restante: string;
  quantite_reservee: string;
  quantite_a_preparer: string;
  quantite_a_obtenir: string;
}

export interface CommandeClientPublique {
  _id: string;
  reference: string | null;
  client_id: string;
  devis_id: string | null;
  date_commande: Date;
  date_livraison_prevue: Date | null;
  lieu_livraison: string | null;
  note: string | null;
  lignes: LigneCommandePublique[];
  montant_total: string;
  montant_livre: string;
  statut: StatutCommande;
  expediee_at: Date | null;
  livree_at: Date | null;
  livree_par_id: string | null;
  vente_id: string | null;
  motif_annulation: string | null;
  annulee_at: Date | null;
  annulee_par_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface FicheCommandeClient extends CommandeClientPublique {
  livraisons: { _id: string; reference: string; date_livraison: Date; montant: string; vente_id: string; statut: string }[];
  /** Argent reçu sur la commande, affecté ou non. */
  paiements: { recu: string; non_affecte: string };
  /** Solde des ventes livrées (ce que le client doit encore). */
  reste_a_payer: string;
}

export interface DonneesCommandeClient {
  client_id?: string;
  date_commande?: Date;
  date_livraison_prevue?: Date | null;
  lieu_livraison?: string | null;
  note?: string | null;
  lignes?: LigneVenteSaisie[];
  cle_idempotence?: string | null;
  devis_id?: string | null;
}

function restante(ligne: DocumentLigneCommande): string {
  return decimal.soustraire(decimal.soustraire(d(ligne.quantite), d(ligne.quantite_livree)), d(ligne.quantite_annulee));
}

function formater(commande: DocumentCommandeClient, situation = new Map<string, { reserve: string; a_preparer: string }>()): CommandeClientPublique {
  let montantLivre = ZERO;
  const lignes = commande.lignes.map((ligne) => {
    const quantite = d(ligne.quantite);
    const prix = d(ligne.prix_unitaire);
    const reste = restante(ligne);
    const s = situation.get(String(ligne.ligne_id));
    const reserve = s?.reserve ?? ZERO;
    const aPreparer = s?.a_preparer ?? ZERO;
    const aObtenir = decimal.soustraire(decimal.soustraire(reste, reserve), aPreparer);
    montantLivre = decimal.additionner(montantLivre, decimal.multiplier(d(ligne.quantite_livree), prix));
    return {
      ligne_id: String(ligne.ligne_id),
      produit_id: String(ligne.produit_id),
      format_id: versChaine(ligne.format_id),
      quantite,
      prix_unitaire: prix,
      montant: decimal.multiplier(quantite, prix),
      quantite_livree: d(ligne.quantite_livree),
      quantite_annulee: d(ligne.quantite_annulee),
      quantite_restante: reste,
      quantite_reservee: reserve,
      quantite_a_preparer: aPreparer,
      quantite_a_obtenir: decimal.comparer(aObtenir, ZERO) > 0 && OUVERTES.includes(commande.statut) ? aObtenir : ZERO,
    };
  });
  return {
    _id: String(commande._id),
    reference: commande.reference ?? null,
    client_id: String(commande.client_id),
    devis_id: versChaine(commande.devis_id),
    date_commande: commande.date_commande,
    date_livraison_prevue: commande.date_livraison_prevue ?? null,
    lieu_livraison: commande.lieu_livraison ?? null,
    note: commande.note ?? null,
    lignes,
    montant_total: decimal.normaliser(d(commande.montant_total)),
    montant_livre: montantLivre,
    statut: commande.statut,
    expediee_at: commande.expediee_at ?? null,
    livree_at: commande.livree_at ?? null,
    livree_par_id: versChaine(commande.livree_par_id),
    vente_id: versChaine(commande.vente_id),
    motif_annulation: commande.motif_annulation ?? null,
    annulee_at: commande.annulee_at ?? null,
    annulee_par_id: versChaine(commande.annulee_par_id),
    created_at: commande.created_at,
    updated_at: commande.updated_at,
  };
}

async function trouver(id: string, session?: ClientSession): Promise<DocumentCommandeClient> {
  const commande = await CommandeClientModel.findById(id, null, { session }).lean<DocumentCommandeClient>();
  if (!commande) throw erreurs.ressourceIntrouvable('Commande introuvable.');
  return commande;
}

async function lignesPreparees(lignes: readonly LigneVenteSaisie[]) {
  const tarifees = await venteService.preparerLignes(ACTIVITE, lignes);
  return {
    lignes: tarifees.map((ligne) => ({
      ligne_id: new Types.ObjectId(),
      produit_id: ligne.produit_id,
      format_id: ligne.format_id ?? null,
      quantite: versDecimal(ligne.quantite),
      prix_unitaire: versDecimal(ligne.prix_unitaire),
      quantite_livree: versDecimal(ZERO),
      quantite_annulee: versDecimal(ZERO),
    })),
    montant_total: versDecimal(montantTotal(tarifees)),
  };
}

function erreurTransition(statut: StatutCommande, action: string) {
  return erreurs.conflit('transition_invalide', `Une commande au statut ${statut} ne peut pas être ${action}.`, { statut });
}

/** Réserve le besoin restant de chaque ligne stockable ouverte (A2). */
async function reserverCommande(commande: DocumentCommandeClient, session: ClientSession): Promise<Map<string, ResultatReservation>> {
  const situation = await reservationService.situationCommande(String(commande._id), session);
  const resultats = new Map<string, ResultatReservation>();
  for (const ligne of commande.lignes) {
    if (!ligne.format_id) continue;
    const s = situation.get(String(ligne.ligne_id));
    const deja = decimal.additionner(s?.reserve ?? ZERO, s?.a_preparer ?? ZERO);
    const besoin = decimal.soustraire(restante(ligne), deja);
    if (decimal.comparer(besoin, ZERO) <= 0) continue;
    resultats.set(
      String(ligne.ligne_id),
      await reservationService.reserverLigne(
        { commande_id: String(commande._id), ligne_commande_id: String(ligne.ligne_id), produit_id: String(ligne.produit_id), format_id: String(ligne.format_id), besoin },
        session,
      ),
    );
  }
  return resultats;
}

function statutApresLivraison(lignes: DocumentLigneCommande[]): StatutCommande {
  const toutesSoldees = lignes.every((ligne) => decimal.comparer(restante(ligne), ZERO) <= 0);
  if (!toutesSoldees) return 'partiellement_livree';
  return lignes.some((ligne) => decimal.comparer(d(ligne.quantite_annulee), ZERO) > 0) ? 'soldee' : 'livree';
}

/**
 * Commandes (docs/v2/06 §4) : confirmées et réservées à la création, livrées en une ou plusieurs fois
 * (chaque livraison crée sa vente et consomme ses réservations), payées avant, pendant ou après.
 */
export const commandeClientService = {
  async lister(
    filtres: { client_id?: string; statut?: StatutCommande; ouvertes?: boolean },
    pagination: ParametresPagination,
  ): Promise<PageResultats<CommandeClientPublique>> {
    const filtre: Record<string, unknown> = {};
    if (filtres.client_id) filtre.client_id = filtres.client_id;
    if (filtres.statut) filtre.statut = filtres.statut;
    else if (filtres.ouvertes) filtre.statut = { $in: OUVERTES };
    const [commandes, total] = await Promise.all([
      CommandeClientModel.find(filtre).sort({ date_commande: -1, _id: -1 }).skip(pagination.saut).limit(pagination.taille_page).lean<DocumentCommandeClient[]>(),
      CommandeClientModel.countDocuments(filtre),
    ]);
    const items: CommandeClientPublique[] = [];
    for (const commande of commandes) items.push(formater(commande, await reservationService.situationCommande(String(commande._id))));
    return construirePage(items, total, pagination);
  },

  async consulter(id: string): Promise<FicheCommandeClient> {
    const commande = await trouver(id);
    const [situation, livraisons] = await Promise.all([
      reservationService.situationCommande(id),
      LivraisonModel.find({ commande_id: id }).sort({ date_livraison: 1, created_at: 1 }).lean<DocumentLivraison[]>(),
    ]);
    const publique = formater(commande, situation);
    const recus = await encaissementService.lister(
      { session_id: null, utilisateur_id: null, role_id: null, permissions: [], activites: [ACTIVITE], site_ids: [] },
      { commande_id: id, statut: 'validee' },
      { page: 1, taille_page: 200, saut: 0 },
    );
    let resteAPayer = ZERO;
    for (const livraison of livraisons.filter((l) => l.statut === 'validee')) {
      resteAPayer = decimal.additionner(resteAPayer, (await venteService.lireSituation(String(livraison.vente_id))).solde);
    }
    return {
      ...publique,
      livraisons: livraisons.map((livraison) => ({
        _id: String(livraison._id),
        reference: livraison.reference,
        date_livraison: livraison.date_livraison,
        montant: d(livraison.montant),
        vente_id: String(livraison.vente_id),
        statut: livraison.statut,
      })),
      paiements: {
        recu: recus.items.reduce((somme, p) => decimal.additionner(somme, p.montant), ZERO),
        non_affecte: recus.items.reduce((somme, p) => decimal.additionner(somme, p.montant_non_affecte), ZERO),
      },
      reste_a_payer: resteAPayer,
    };
  },

  /** Confirme la commande et réserve aussitôt le stock libre ; dans la session fournie (conversion d'un devis). */
  async creer(contexte: ContexteSession, donnees: Required<Pick<DonneesCommandeClient, 'client_id' | 'date_commande' | 'lignes'>> & DonneesCommandeClient, sessionExterne?: ClientSession): Promise<FicheCommandeClient> {
    await clientService.verifierClientAttribuable(donnees.client_id, sessionExterne);
    const preparees = await lignesPreparees(donnees.lignes);
    const executer = async (session: ClientSession) => {
      if (donnees.cle_idempotence) {
        const existante = await CommandeClientModel.findOne({ cle_idempotence: donnees.cle_idempotence }, { _id: 1 }, { session }).lean<{ _id: Types.ObjectId }>();
        if (existante) return String(existante._id);
      }
      const [commande] = await CommandeClientModel.create(
        [
          {
            reference: await prochaineReference('CMD', session),
            client_id: donnees.client_id,
            devis_id: donnees.devis_id ?? null,
            date_commande: donnees.date_commande,
            date_livraison_prevue: donnees.date_livraison_prevue ?? null,
            lieu_livraison: donnees.lieu_livraison ?? null,
            note: donnees.note ?? null,
            ...preparees,
            statut: 'en_cours',
            cle_idempotence: donnees.cle_idempotence ?? null,
          },
        ],
        { session },
      );
      await reserverCommande(commande.toObject() as unknown as DocumentCommandeClient, session);
      await journalOperationService.enregistrer(
        { utilisateur_id: contexte.utilisateur_id, action: 'creation', collection: 'commandes_clients', document_id: String(commande._id) },
        session,
      );
      return String(commande._id);
    };
    const id = sessionExterne ? await executer(sessionExterne) : await executerTransaction(executer);
    if (sessionExterne) return { ...formater(await trouver(id, sessionExterne)), livraisons: [], paiements: { recu: ZERO, non_affecte: ZERO }, reste_a_payer: ZERO };
    return commandeClientService.consulter(id);
  },

  /** Modifiable tant que rien n'est livré : les réservations sont libérées puis refaites. */
  async modifier(contexte: ContexteSession, id: string, donnees: DonneesCommandeClient): Promise<FicheCommandeClient> {
    const commande = await trouver(id);
    if (!['en_cours', 'en_expedition'].includes(commande.statut)) {
      throw erreurs.conflit('operation_non_modifiable', `Une commande au statut ${commande.statut} ne peut plus être modifiée.`, { statut: commande.statut });
    }
    if (donnees.client_id !== undefined && donnees.client_id !== String(commande.client_id)) await clientService.verifierClientAttribuable(donnees.client_id);
    const modifications: Record<string, unknown> = {};
    if (donnees.client_id !== undefined) modifications.client_id = donnees.client_id;
    if (donnees.date_commande !== undefined) modifications.date_commande = donnees.date_commande;
    if (donnees.date_livraison_prevue !== undefined) modifications.date_livraison_prevue = donnees.date_livraison_prevue;
    if (donnees.lieu_livraison !== undefined) modifications.lieu_livraison = donnees.lieu_livraison;
    if (donnees.note !== undefined) modifications.note = donnees.note;
    if (donnees.lignes !== undefined) Object.assign(modifications, await lignesPreparees(donnees.lignes));
    if (Object.keys(modifications).length === 0) return commandeClientService.consulter(id);

    await executerTransaction(async (session) => {
      const maj = await CommandeClientModel.updateOne({ _id: id, statut: { $in: ['en_cours', 'en_expedition'] } }, { $set: modifications }, { session });
      if (maj.matchedCount === 0) throw erreurs.conflit('statut_modifie', 'Le statut de la commande a changé : relire la fiche.');
      if (donnees.lignes !== undefined) {
        await reservationService.liberer({ commande_id: id }, session);
        await reserverCommande(await trouver(id, session), session);
      }
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'commandes_clients', document_id: id }, session);
    });
    return commandeClientService.consulter(id);
  },

  /** « Réserver ce qui manque » quand du stock est arrivé. */
  async reserver(contexte: ContexteSession, id: string): Promise<FicheCommandeClient> {
    const commande = await trouver(id);
    if (!OUVERTES.includes(commande.statut)) throw erreurTransition(commande.statut, 'réservée');
    await executerTransaction(async (session) => {
      await reserverCommande(await trouver(id, session), session);
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'commandes_clients', document_id: id }, session);
    });
    return commandeClientService.consulter(id);
  },

  /** Passe la commande « en préparation ». Idempotente. */
  async expedier(contexte: ContexteSession, id: string): Promise<FicheCommandeClient> {
    const commande = await trouver(id);
    if (commande.statut === 'en_expedition') return commandeClientService.consulter(id);
    if (commande.statut !== 'en_cours') throw erreurTransition(commande.statut, 'mise en préparation');
    await executerTransaction(async (session) => {
      const maj = await CommandeClientModel.updateOne({ _id: id, statut: 'en_cours' }, { $set: { statut: 'en_expedition', expediee_at: new Date() } }, { session });
      if (maj.matchedCount === 0) return;
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'expedition', collection: 'commandes_clients', document_id: id }, session);
    });
    return commandeClientService.consulter(id);
  },

  /**
   * Livraison (complète ou partielle) : lignes { ligne_id, quantite } ; sans lignes, tout le reste livrable.
   * Une transaction : sorties de stock (réservations puis libre), cumuls livrés conditionnels, vente,
   * affectation automatique des avances, statut.
   */
  async livrer(
    contexte: ContexteSession,
    id: string,
    demande: { lignes?: { ligne_id: string; quantite: string }[]; date_livraison?: Date; cle_idempotence?: string | null } = {},
  ): Promise<{ commande: FicheCommandeClient; vente: VentePublique; livraison_id: string }> {
    const cle = demande.cle_idempotence
      ? createHash('sha256').update(id + ':' + demande.cle_idempotence).digest('hex')
      : null;
    const resultat = await executerTransaction(async (session) => {
      if (cle) {
        const existante = await LivraisonModel.findOne({
          commande_id: id, cle_idempotence: { $in: [cle, demande.cle_idempotence] },
        }, null, { session }).lean<DocumentLivraison>();
        if (existante) {
          if (demande.lignes && (
            demande.lignes.length !== existante.lignes.length ||
            !demande.lignes.every((ligne) => existante.lignes.some((existante) =>
              String(existante.ligne_commande_id) === ligne.ligne_id && decimal.comparer(d(existante.quantite), ligne.quantite) === 0,
            ))
          )) throw erreurs.conflit('cle_idempotence_reutilisee', 'Cette clé correspond à une autre livraison.');
          return { livraisonId: String(existante._id), venteId: String(existante.vente_id) };
        }
      }
      const commande = await trouver(id, session);
      if (!OUVERTES.includes(commande.statut)) {
        if (commande.statut === 'livree' && !demande.lignes) {
          const derniere = await LivraisonModel.findOne({ commande_id: id, statut: 'validee' }, null, { session })
            .sort({ created_at: -1 }).lean<DocumentLivraison>();
          if (derniere) return { livraisonId: String(derniere._id), venteId: String(derniere.vente_id) };
        }
        throw erreurTransition(commande.statut, 'livrée');
      }
      const parLigne = new Map(commande.lignes.map((ligne) => [String(ligne.ligne_id), ligne]));
      const demandees = demande.lignes ?? commande.lignes.map((ligne) => ({ ligne_id: String(ligne.ligne_id), quantite: restante(ligne) }));
      const aLivrer = demandees.filter((ligne) => decimal.comparer(ligne.quantite, ZERO) > 0);
      if (!aLivrer.length || new Set(aLivrer.map((ligne) => ligne.ligne_id)).size !== aLivrer.length) {
        throw erreurs.donneesInvalides('Indiquer les quantités à livrer sans répéter une ligne.', { champ: 'lignes' });
      }
      for (const [index, ligne] of aLivrer.entries()) {
        const origine = parLigne.get(ligne.ligne_id);
        if (!origine) throw erreurs.donneesInvalides('Ligne de commande inconnue.', { champ: `lignes[${index}].ligne_id` });
        if (decimal.comparer(ligne.quantite, restante(origine)) > 0) {
          throw erreurs.conflit('quantite_livree_depassee', `La quantité livrée dépasse le reste à livrer (${restante(origine)}).`, { champ: `lignes[${index}].quantite` });
        }
      }

      const livraisonId = new Types.ObjectId();
      const lignesLivraison = [];
      const sorties = [];
      for (const ligne of aLivrer) {
        const origine = parLigne.get(ligne.ligne_id)!;
        await CommandeClientModel.updateOne(
          { _id: id, 'lignes.ligne_id': origine.ligne_id },
          { $inc: { 'lignes.$.quantite_livree': versDecimal(ligne.quantite) }, $set: { updated_at: new Date() } },
          { session },
        );
        const formatId = origine.format_id ? String(origine.format_id) : null;
        const reservations: { reservation_id: Types.ObjectId; quantite: Types.Decimal128 }[] = [];
        if (formatId) {
          const allocation = await reservationService.allouerLivraison(
            { commande_id: id, ligne_commande_id: ligne.ligne_id, produit_id: String(origine.produit_id), format_id: formatId, quantite: ligne.quantite },
            session,
          );
          for (const part of allocation) {
            sorties.push({
              produit_id: String(origine.produit_id),
              format_id: formatId,
              sens: 'sortie' as const,
              quantite: part.quantite,
              ligne_id: ligne.ligne_id,
              reservation_id: part.reservation_id,
              cle_suffixe: part.reservation_id ?? 'libre',
            });
            if (part.reservation_id) reservations.push({ reservation_id: new Types.ObjectId(part.reservation_id), quantite: versDecimal(part.quantite) });
          }
        }
        lignesLivraison.push({
          ligne_commande_id: origine.ligne_id,
          produit_id: origine.produit_id,
          format_id: origine.format_id ?? (await formatProduitService.formatParDefaut(String(origine.produit_id), session))._id,
          quantite: versDecimal(ligne.quantite),
          prix_unitaire: origine.prix_unitaire,
          reservations,
        });
      }
      await stockService.enregistrerMouvements({ type: 'livraison', id: String(livraisonId) }, sorties, contexte, session);
      const dateLivraison = demande.date_livraison ?? new Date();
      const venteId = await venteService.creerDepuisLivraison(
        contexte,
        {
          _id: String(livraisonId),
          commande_id: id,
          client_id: String(commande.client_id),
          date: dateLivraison,
          lignes: aLivrer.map((ligne) => {
            const origine = parLigne.get(ligne.ligne_id)!;
            return { ligne_id: ligne.ligne_id, produit_id: String(origine.produit_id), format_id: versChaine(origine.format_id), quantite: ligne.quantite, prix_unitaire: d(origine.prix_unitaire) };
          }),
        },
        session,
      );
      const montant = decimal.additionner(...aLivrer.map((ligne) => decimal.multiplier(ligne.quantite, d(parLigne.get(ligne.ligne_id)!.prix_unitaire))));
      await LivraisonModel.create(
        [
          {
            _id: livraisonId,
            reference: await prochaineReference('BL', session),
            commande_id: id,
            client_id: commande.client_id,
            date_livraison: dateLivraison,
            lignes: lignesLivraison,
            montant: versDecimal(montant),
            vente_id: venteId,
            cle_idempotence: cle,
            validated_by_id: contexte.utilisateur_id,
          },
        ],
        { session },
      );
      await encaissementService.affecterAvances(id, String(commande.client_id), venteId, session);
      const apres = await trouver(id, session);
      const statut = statutApresLivraison(apres.lignes);
      await CommandeClientModel.updateOne(
        { _id: id },
        {
          $set: {
            statut,
            ...(statut !== 'partiellement_livree' ? { livree_at: new Date(), livree_par_id: contexte.utilisateur_id } : {}),
            ...(apres.vente_id ? {} : { vente_id: venteId }),
          },
        },
        { session },
      );
      if (statut !== 'partiellement_livree') await reservationService.liberer({ commande_id: id }, session);
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'livraison', collection: 'commandes_clients', document_id: id }, session);
      return { livraisonId: String(livraisonId), venteId };
    });
    return { commande: await commandeClientService.consulter(id), vente: await venteService.consulter(contexte, resultat.venteId), livraison_id: resultat.livraisonId };
  },

  /** Annule le reliquat : les quantités non livrées sont annulées, les réservations libérées. */
  async annulerReliquat(contexte: ContexteSession, id: string, motif: string | null): Promise<FicheCommandeClient> {
    const commande = await trouver(id);
    if (!OUVERTES.includes(commande.statut)) throw erreurTransition(commande.statut, 'soldée');
    const livrees = commande.lignes.some((ligne) => decimal.comparer(d(ligne.quantite_livree), ZERO) > 0);
    await executerTransaction(async (session) => {
      const actuelle = await trouver(id, session);
      const lignes = actuelle.lignes.map((ligne) => ({ ...ligne, quantite_annulee: versDecimal(decimal.additionner(d(ligne.quantite_annulee), restante(ligne))) }));
      await CommandeClientModel.updateOne(
        { _id: id, statut: { $in: OUVERTES } },
        { $set: { lignes, statut: livrees ? 'soldee' : 'annulee', motif_annulation: motif, annulee_at: new Date(), annulee_par_id: contexte.utilisateur_id } },
        { session },
      );
      await reservationService.liberer({ commande_id: id }, session);
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'annulation', collection: 'commandes_clients', document_id: id }, session);
    });
    return commandeClientService.consulter(id);
  },

  /** Annulation : sans livraison, la commande est annulée ; avec livraisons, seul le reliquat l'est. */
  async annuler(contexte: ContexteSession, id: string, motif: string | null): Promise<FicheCommandeClient> {
    const commande = await trouver(id);
    if (commande.statut === 'annulee') return commandeClientService.consulter(id);
    if (commande.statut === 'livree' || commande.statut === 'soldee') {
      throw erreurs.conflit('commande_livree', 'Une commande livrée ne s’annule pas : enregistrer un retour client.');
    }
    return commandeClientService.annulerReliquat(contexte, id, motif);
  },

  /** Rétablit les quantités d'une livraison annulée et remet la commande en cours. */
  async retablirApresAnnulationLivraison(livraison: DocumentLivraison, session: ClientSession): Promise<void> {
    for (const ligne of livraison.lignes) {
      await CommandeClientModel.updateOne(
        { _id: livraison.commande_id, 'lignes.ligne_id': ligne.ligne_commande_id },
        { $inc: { 'lignes.$.quantite_livree': versDecimal(decimal.soustraire(ZERO, d(ligne.quantite))) } },
        { session },
      );
    }
    const commande = await trouver(String(livraison.commande_id), session);
    const restePositif = commande.lignes.some((ligne) => decimal.comparer(d(ligne.quantite_livree), ZERO) > 0);
    const statut: StatutCommande = commande.statut === 'annulee' ? 'annulee' : restePositif ? 'partiellement_livree' : 'en_cours';
    await CommandeClientModel.updateOne({ _id: commande._id }, { $set: { statut, livree_at: null } }, { session });
  },
};

/** Tableau de bord commercial : commandes livrées (complètement ou soldées) du filtre. */
export async function agregerCommandesLivrees(filtre: Record<string, unknown>): Promise<{ nombre: number; montant_total: string }> {
  const [cumul] = await CommandeClientModel.aggregate<{ nombre: number; montant: Types.Decimal128 }>([
    { $match: { ...filtre, statut: { $in: ['livree', 'soldee'] } } },
    { $group: { _id: null, nombre: { $sum: 1 }, montant: { $sum: '$montant_total' } } },
  ]);
  return { nombre: cumul?.nombre ?? 0, montant_total: decimal.normaliser(depuisDecimal(cumul?.montant) ?? ZERO) };
}
