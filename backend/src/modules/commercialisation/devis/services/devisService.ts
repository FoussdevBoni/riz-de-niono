import { Types, type ClientSession } from 'mongoose';

import { prochaineReference } from '../../../../database/compteurs.js';
import { decimal, depuisDecimal, versDecimal } from '../../../../database/decimalMongo.js';
import { normaliserEmail, normaliserTelephone } from '../../../../database/tiers.js';
import { executerTransaction } from '../../../../database/transactionMongo.js';
import { erreurs } from '../../../../http/erreurs/erreurApplication.js';
import { construirePage, type PageResultats, type ParametresPagination } from '../../../../http/pagination/paginationUtils.js';
import type { ContexteSession } from '../../../authentification/services/authentificationService.js';
import { journalOperationService } from '../../../journal-operations/services/journalOperationService.js';
import { formatProduitService } from '../../../produits/services/formatProduitService.js';
import { produitService } from '../../../produits/services/produitService.js';
import { clientService } from '../../clients/services/clientService.js';
import { commandeClientService } from '../../commandes-clients/services/commandeClientService.js';
import { DevisModel, STATUTS_DEVIS, type DocumentDevis, type StatutDevis } from '../models/devisModel.js';

export { STATUTS_DEVIS, type StatutDevis };

const ZERO = '0';
const versChaine = (id: unknown) => (id ? String(id) : null);

export interface LigneDevisSaisie {
  produit_id: string;
  format_id?: string | null;
  quantite: string;
  prix_propose?: string | null;
}

export interface DemandeurDevis {
  nom: string;
  entreprise?: string | null;
  telephone?: string | null;
  email?: string | null;
  lieu_livraison?: string | null;
  message?: string | null;
}

export interface DevisPublic {
  _id: string;
  reference: string;
  origine: 'site' | 'manuel';
  demandeur: DocumentDevis['demandeur'];
  client_id: string | null;
  lignes: { ligne_id: string; produit_id: string; format_id: string | null; quantite: string; prix_propose: string | null; montant: string | null; nom_produit: string; libelle_format: string | null }[];
  montant_total: string | null;
  statut: StatutDevis;
  valide_jusqu_au: Date | null;
  notes_internes: { texte: string; date: Date }[];
  historique: { statut: string; date: Date }[];
  commande_id: string | null;
  created_at: Date;
  updated_at: Date;
}

function formater(devis: DocumentDevis): DevisPublic {
  return {
    _id: String(devis._id),
    reference: devis.reference,
    origine: devis.origine,
    demandeur: devis.demandeur,
    client_id: versChaine(devis.client_id),
    lignes: devis.lignes.map((ligne) => {
      const quantite = depuisDecimal(ligne.quantite)!;
      const prix = depuisDecimal(ligne.prix_propose);
      return {
        ligne_id: String(ligne.ligne_id),
        produit_id: String(ligne.produit_id),
        format_id: versChaine(ligne.format_id),
        quantite,
        prix_propose: prix,
        montant: prix === null ? null : decimal.multiplier(quantite, prix),
        nom_produit: ligne.nom_produit,
        libelle_format: ligne.libelle_format,
      };
    }),
    montant_total: depuisDecimal(devis.montant_total),
    statut: devis.statut,
    valide_jusqu_au: devis.valide_jusqu_au,
    notes_internes: devis.notes_internes.map((n) => ({ texte: n.texte, date: n.date })),
    historique: devis.historique.map((h) => ({ statut: h.statut, date: h.date })),
    commande_id: versChaine(devis.commande_id),
    created_at: devis.created_at,
    updated_at: devis.updated_at,
  };
}

async function trouver(id: string, session?: ClientSession): Promise<DocumentDevis> {
  const devis = await DevisModel.findById(id, null, { session }).lean<DocumentDevis>();
  if (!devis) throw erreurs.ressourceIntrouvable('Devis introuvable.');
  return devis;
}

/** Lignes figées (nom du produit et du format au moment de la demande), prix facultatifs. */
async function preparerLignes(lignes: readonly LigneDevisSaisie[]) {
  if (lignes.length === 0) throw erreurs.donneesInvalides('Indiquer au moins un produit.', { champ: 'lignes' });
  const noms = await produitService.lireNoms(lignes.map((l) => l.produit_id));
  const resultat = [];
  let total: string | null = ZERO;
  for (const [index, ligne] of lignes.entries()) {
    const nom = noms.get(ligne.produit_id);
    if (!nom) throw erreurs.donneesInvalides('Produit introuvable.', { champ: `lignes[${index}].produit_id` });
    const format = ligne.format_id ? await formatProduitService.lirePourProduit(ligne.produit_id, ligne.format_id, undefined, `lignes[${index}].format_id`) : null;
    const prix = ligne.prix_propose ?? format?.prix_vente ?? null;
    if (prix === null) total = null;
    else if (total !== null) total = decimal.additionner(total, decimal.multiplier(ligne.quantite, prix));
    resultat.push({
      ligne_id: new Types.ObjectId(),
      produit_id: ligne.produit_id,
      format_id: format?._id ?? null,
      quantite: versDecimal(ligne.quantite),
      prix_propose: versDecimal(prix),
      nom_produit: nom,
      libelle_format: format?.libelle ?? null,
    });
  }
  return { lignes: resultat, montant_total: versDecimal(total) };
}

const TRANSITIONS: Record<StatutDevis, StatutDevis[]> = {
  nouvelle: ['en_traitement', 'envoye', 'accepte', 'refuse', 'abandonne'],
  en_traitement: ['envoye', 'accepte', 'refuse', 'abandonne'],
  envoye: ['accepte', 'refuse', 'expire', 'en_traitement'],
  accepte: ['en_traitement', 'refuse'],
  refuse: ['en_traitement'],
  expire: ['en_traitement'],
  converti: [],
  abandonne: ['en_traitement'],
};

/**
 * Devis (docs/v2/06 §3) : saisis dans Ventes ou reçus du site. Un devis ne réserve rien ;
 * après accord, il devient une commande une seule fois (index unique sur commande_id).
 */
export const devisService = {
  async lister(filtres: { statut?: StatutDevis; origine?: 'site' | 'manuel'; client_id?: string; a_traiter?: boolean }, pagination: ParametresPagination): Promise<PageResultats<DevisPublic>> {
    const filtre: Record<string, unknown> = {};
    if (filtres.statut) filtre.statut = filtres.statut;
    else if (filtres.a_traiter) filtre.statut = { $in: ['nouvelle', 'en_traitement', 'accepte'] };
    if (filtres.origine) filtre.origine = filtres.origine;
    if (filtres.client_id) filtre.client_id = filtres.client_id;
    const [liste, total] = await Promise.all([
      DevisModel.find(filtre).sort({ created_at: -1 }).skip(pagination.saut).limit(pagination.taille_page).lean<DocumentDevis[]>(),
      DevisModel.countDocuments(filtre),
    ]);
    return construirePage(liste.map(formater), total, pagination);
  },

  async consulter(id: string): Promise<DevisPublic & { rapprochements: Awaited<ReturnType<typeof clientService.rapprocher>> }> {
    const devis = await trouver(id);
    const rapprochements = devis.client_id ? [] : await clientService.rapprocher(devis.demandeur);
    return { ...formater(devis), rapprochements };
  },

  /** Devis saisi dans le logiciel (client existant ou simple demandeur). */
  async creer(
    contexte: ContexteSession | null,
    donnees: { origine: 'site' | 'manuel'; demandeur: DemandeurDevis; client_id?: string | null; lignes: LigneDevisSaisie[]; valide_jusqu_au?: Date | null; cle_idempotence?: string | null; ip_hash?: string | null },
  ): Promise<DevisPublic> {
    if (!donnees.demandeur.nom?.trim()) throw erreurs.donneesInvalides('Indiquer le nom ou l’entreprise.', { champ: 'demandeur.nom' });
    if (!donnees.demandeur.telephone && !donnees.demandeur.email) {
      throw erreurs.donneesInvalides('Indiquer un téléphone ou un e-mail pour vous recontacter.', { champ: 'demandeur.telephone' });
    }
    if (donnees.client_id) await clientService.verifierClientAttribuable(donnees.client_id);
    const preparees = await preparerLignes(donnees.lignes);
    const id = await executerTransaction(async (session) => {
      if (donnees.cle_idempotence) {
        const existant = await DevisModel.findOne({ cle_idempotence: donnees.cle_idempotence }, { _id: 1 }, { session }).lean<{ _id: Types.ObjectId }>();
        if (existant) return String(existant._id);
      }
      const statut: StatutDevis = donnees.origine === 'site' ? 'nouvelle' : 'en_traitement';
      const [devis] = await DevisModel.create(
        [
          {
            reference: await prochaineReference('DEV', session),
            origine: donnees.origine,
            demandeur: {
              ...donnees.demandeur,
              telephone_normalise: normaliserTelephone(donnees.demandeur.telephone),
              email: normaliserEmail(donnees.demandeur.email),
            },
            client_id: donnees.client_id ?? null,
            ...preparees,
            statut,
            valide_jusqu_au: donnees.valide_jusqu_au ?? null,
            historique: [{ statut, auteur_id: contexte?.utilisateur_id ?? null, date: new Date() }],
            cle_idempotence: donnees.cle_idempotence ?? null,
            ip_hash: donnees.ip_hash ?? null,
          },
        ],
        { session },
      );
      await journalOperationService.enregistrer({ utilisateur_id: contexte?.utilisateur_id ?? null, action: 'creation', collection: 'devis', document_id: String(devis._id) }, session);
      return String(devis._id);
    });
    return formater(await trouver(id));
  },

  /** Modifie lignes, prix, validité ou client tant que le devis n'est pas converti. */
  async modifier(contexte: ContexteSession, id: string, donnees: { lignes?: LigneDevisSaisie[]; client_id?: string | null; valide_jusqu_au?: Date | null; demandeur?: Partial<DemandeurDevis> }): Promise<DevisPublic> {
    const devis = await trouver(id);
    if (devis.statut === 'converti') throw erreurs.conflit('devis_converti', 'Un devis converti en commande ne se modifie plus.');
    const modifications: Record<string, unknown> = {};
    if (donnees.lignes) Object.assign(modifications, await preparerLignes(donnees.lignes));
    if (donnees.client_id !== undefined) {
      if (donnees.client_id) await clientService.verifierClientAttribuable(donnees.client_id);
      modifications.client_id = donnees.client_id;
    }
    if (donnees.valide_jusqu_au !== undefined) modifications.valide_jusqu_au = donnees.valide_jusqu_au;
    if (donnees.demandeur) {
      for (const [champ, valeur] of Object.entries(donnees.demandeur)) modifications[`demandeur.${champ}`] = valeur;
      if (donnees.demandeur.telephone !== undefined) modifications['demandeur.telephone_normalise'] = normaliserTelephone(donnees.demandeur.telephone);
    }
    await executerTransaction(async (session) => {
      const maj = await DevisModel.updateOne({ _id: id, statut: { $ne: 'converti' } }, { $set: modifications }, { session });
      if (maj.matchedCount === 0) throw erreurs.conflit('devis_converti', 'Un devis converti en commande ne se modifie plus.');
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'devis', document_id: id }, session);
    });
    return formater(await trouver(id));
  },

  async changerStatut(contexte: ContexteSession, id: string, statut: StatutDevis, note?: string | null): Promise<DevisPublic> {
    const devis = await trouver(id);
    if (devis.statut === statut) return formater(devis);
    if (!TRANSITIONS[devis.statut].includes(statut)) {
      throw erreurs.conflit('transition_invalide', `Un devis « ${devis.statut} » ne peut pas passer à « ${statut} ».`, { statut: devis.statut });
    }
    await executerTransaction(async (session) => {
      const maj = await DevisModel.updateOne(
        { _id: id, statut: devis.statut },
        {
          $set: { statut },
          $push: {
            historique: { statut, auteur_id: contexte.utilisateur_id, date: new Date() },
            ...(note ? { notes_internes: { texte: note, auteur_id: contexte.utilisateur_id, date: new Date() } } : {}),
          },
        },
        { session },
      );
      if (maj.matchedCount === 0) throw erreurs.conflit('statut_modifie', 'Le devis vient d’être modifié : relire la fiche.');
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'devis', document_id: id }, session);
    });
    return formater(await trouver(id));
  },

  async ajouterNote(contexte: ContexteSession, id: string, texte: string): Promise<DevisPublic> {
    await DevisModel.updateOne({ _id: id }, { $push: { notes_internes: { texte, auteur_id: contexte.utilisateur_id, date: new Date() } } });
    return formater(await trouver(id));
  },

  /**
   * Conversion unique en commande (prix et quantités convenus) : rapprochement d'un client existant ou
   * création du client dans la même transaction ; le devis devient « converti » sous condition.
   */
  async convertir(
    contexte: ContexteSession,
    id: string,
    choix: { client_id?: string | null; creer_client?: boolean; date_livraison_prevue?: Date | null },
  ): Promise<{ devis: DevisPublic; commande_id: string }> {
    const devis = await trouver(id);
    if (devis.statut === 'converti' && devis.commande_id) return { devis: formater(devis), commande_id: String(devis.commande_id) };
    if (['refuse', 'abandonne', 'expire'].includes(devis.statut)) throw erreurs.conflit('transition_invalide', 'Ce devis n’est plus actif : le remettre en traitement avant de le convertir.');
    for (const [index, ligne] of devis.lignes.entries()) {
      if (ligne.prix_propose === null) throw erreurs.donneesInvalides('Indiquer le prix convenu de chaque produit avant de convertir.', { champ: `lignes[${index}].prix_propose` });
    }
    const commandeId = await executerTransaction(async (session) => {
      const actuel = await trouver(id, session);
      if (actuel.statut === 'converti' && actuel.commande_id) return String(actuel.commande_id);
      let clientId = choix.client_id ?? (actuel.client_id ? String(actuel.client_id) : null);
      if (!clientId) {
        if (!choix.creer_client) throw erreurs.donneesInvalides('Choisir un client existant ou créer le client.', { champ: 'client_id' });
        const client = await clientService.creer(
          contexte,
          {
            nom: actuel.demandeur.entreprise || actuel.demandeur.nom,
            type: actuel.demandeur.entreprise ? 'entreprise' : 'particulier',
            entreprise: actuel.demandeur.entreprise,
            telephone: actuel.demandeur.telephone,
            email: actuel.demandeur.email,
            adresse: actuel.demandeur.lieu_livraison,
            origine: actuel.origine === 'site' ? 'site' : 'manuel',
          },
          session,
        );
        clientId = client._id;
      }
      const commande = await commandeClientService.creer(
        contexte,
        {
          client_id: clientId,
          date_commande: new Date(),
          date_livraison_prevue: choix.date_livraison_prevue ?? null,
          lieu_livraison: actuel.demandeur.lieu_livraison,
          devis_id: id,
          lignes: actuel.lignes.map((l) => ({ produit_id: String(l.produit_id), format_id: versChaine(l.format_id), quantite: depuisDecimal(l.quantite)!, prix_unitaire: depuisDecimal(l.prix_propose)! })),
        },
        session,
      );
      const maj = await DevisModel.updateOne(
        { _id: id, statut: { $ne: 'converti' } },
        {
          $set: { statut: 'converti', commande_id: new Types.ObjectId(commande._id), client_id: new Types.ObjectId(clientId) },
          $push: { historique: { statut: 'converti', auteur_id: contexte.utilisateur_id, date: new Date() } },
        },
        { session },
      );
      if (maj.matchedCount === 0) throw erreurs.conflit('devis_converti', 'Ce devis vient d’être converti par une autre opération.');
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'devis', document_id: id }, session);
      return commande._id;
    });
    return { devis: formater(await trouver(id)), commande_id: commandeId };
  },
};
