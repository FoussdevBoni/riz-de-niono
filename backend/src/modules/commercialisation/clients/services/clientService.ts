import type { ClientSession } from 'mongoose';

import { executerTransaction } from '../../../../database/transactionMongo.js';
import {
  filtreRechercheTiers,
  normaliserEmail,
  normaliserNom,
  normaliserTelephone,
  scorerCandidat,
  type CandidatRapprochement,
} from '../../../../database/tiers.js';
import { erreurs } from '../../../../http/erreurs/erreurApplication.js';
import { construirePage, type PageResultats, type ParametresPagination } from '../../../../http/pagination/paginationUtils.js';
import type { ContexteSession } from '../../../authentification/services/authentificationService.js';
import { journalOperationService, type ActionJournal } from '../../../journal-operations/services/journalOperationService.js';
import { venteService } from '../../../ventes/services/venteService.js';
import { ClientModel, type DocumentClient } from '../models/clientModel.js';

export interface ClientPublic {
  _id: string;
  nom: string;
  type: 'particulier' | 'entreprise';
  entreprise: string | null;
  telephone: string | null;
  telephone_normalise: string | null;
  email: string | null;
  adresse: string | null;
  ville: string | null;
  notes: string | null;
  origine: string;
  actif: boolean;
  created_at: Date;
  updated_at: Date;
}

/** Fiche client : coordonnées, situation des ventes et argent reçu non encore affecté. */
export interface FicheClient extends ClientPublic {
  ventes: { montant_total: string; montant_encaisse: string; montant_retours: string; solde: string; trop_percu: string };
}

export interface DonneesClient {
  nom?: string;
  type?: 'particulier' | 'entreprise';
  entreprise?: string | null;
  telephone?: string | null;
  email?: string | null;
  adresse?: string | null;
  ville?: string | null;
  notes?: string | null;
  origine?: 'manuel' | 'site' | 'migration';
  actif?: boolean;
}

function formater(client: DocumentClient): ClientPublic {
  return {
    _id: String(client._id),
    nom: client.nom,
    type: client.type ?? 'particulier',
    entreprise: client.entreprise ?? null,
    telephone: client.telephone ?? null,
    telephone_normalise: client.telephone_normalise ?? null,
    email: client.email ?? null,
    adresse: client.adresse ?? null,
    ville: client.ville ?? null,
    notes: client.notes ?? null,
    origine: client.origine ?? 'manuel',
    actif: client.actif,
    created_at: client.created_at,
    updated_at: client.updated_at,
  };
}

async function trouver(id: string): Promise<DocumentClient> {
  const client = await ClientModel.findById(id).lean<DocumentClient>();
  if (!client) throw erreurs.ressourceIntrouvable('Client introuvable.');
  return client;
}

function champsNormalises(donnees: DonneesClient): Record<string, unknown> {
  const champs: Record<string, unknown> = {};
  if (donnees.nom !== undefined) {
    champs.nom = donnees.nom;
    champs.nom_normalise = normaliserNom(donnees.nom);
  }
  if (donnees.telephone !== undefined) {
    if (donnees.telephone && !normaliserTelephone(donnees.telephone)) {
      throw erreurs.donneesInvalides('Numéro de téléphone illisible : 8 chiffres au Mali, ou indicatif du pays (+225…).', { champ: 'telephone' });
    }
    champs.telephone = donnees.telephone;
    champs.telephone_normalise = normaliserTelephone(donnees.telephone);
  }
  if (donnees.email !== undefined) champs.email = normaliserEmail(donnees.email);
  for (const champ of ['type', 'entreprise', 'adresse', 'ville', 'notes', 'origine'] as const) {
    if (donnees[champ] !== undefined) champs[champ] = donnees[champ];
  }
  return champs;
}

/**
 * Clients (docs/v2/06 §2) : recherche par nom, téléphone ou e-mail ; rapprochement proposé, jamais imposé.
 * Un client archivé reste lié à ses ventes mais ne reçoit plus de nouvelle commande ni vente.
 */
export const clientService = {
  async lister(filtres: { actif?: boolean; q?: string }, pagination: ParametresPagination): Promise<PageResultats<ClientPublic>> {
    const filtre: Record<string, unknown> = filtres.actif === undefined ? {} : { actif: filtres.actif };
    if (filtres.q) Object.assign(filtre, filtreRechercheTiers(filtres.q));
    const [clients, total] = await Promise.all([
      ClientModel.find(filtre).sort({ nom: 1 }).skip(pagination.saut).limit(pagination.taille_page).lean<DocumentClient[]>(),
      ClientModel.countDocuments(filtre),
    ]);
    return construirePage(clients.map(formater), total, pagination);
  },

  async consulter(contexte: ContexteSession, id: string): Promise<FicheClient> {
    const client = await trouver(id);
    return { ...formater(client), ventes: await venteService.lireSituationClient(contexte, id) };
  },

  async creer(contexte: ContexteSession, donnees: { nom: string } & DonneesClient, session?: ClientSession): Promise<FicheClient> {
    const executer = async (s: ClientSession) => {
      const [client] = await ClientModel.create([{ ...champsNormalises(donnees), actif: true }], { session: s });
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'creation', collection: 'clients', document_id: String(client._id) }, s);
      return String(client._id);
    };
    const id = session ? await executer(session) : await executerTransaction(executer);
    if (session) return { ...formater((await ClientModel.findById(id, null, { session }).lean<DocumentClient>())!), ventes: { montant_total: '0', montant_encaisse: '0', montant_retours: '0', solde: '0', trop_percu: '0' } };
    return clientService.consulter(contexte, id);
  },

  async modifier(contexte: ContexteSession, id: string, donnees: DonneesClient): Promise<FicheClient> {
    const client = await trouver(id);
    const modifications = champsNormalises(donnees);
    if (donnees.actif !== undefined && donnees.actif !== client.actif) modifications.actif = donnees.actif;
    if (Object.keys(modifications).length > 0) {
      const action: ActionJournal = modifications.actif === undefined ? 'modification' : modifications.actif ? 'reactivation' : 'archivage';
      await executerTransaction(async (session) => {
        await ClientModel.updateOne({ _id: id }, { $set: modifications }, { session });
        await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action, collection: 'clients', document_id: id }, session);
      });
    }
    return clientService.consulter(contexte, id);
  },

  /** Clients existants proches d'une demande (même téléphone, e-mail, nom proche), triés par score. */
  async rapprocher(demande: { nom?: string | null; telephone?: string | null; email?: string | null }): Promise<CandidatRapprochement[]> {
    const conditions: Record<string, unknown>[] = [];
    const tel = normaliserTelephone(demande.telephone);
    const email = normaliserEmail(demande.email);
    if (tel) conditions.push({ telephone_normalise: tel });
    if (email) conditions.push({ email });
    if (demande.nom && normaliserNom(demande.nom).length >= 3) conditions.push(filtreRechercheTiers(demande.nom));
    if (conditions.length === 0) return [];
    const clients = await ClientModel.find({ $or: conditions, actif: true }).limit(20).lean<DocumentClient[]>();
    return clients
      .map((client) => ({ client, ...scorerCandidat(demande, { nom: client.nom, telephone_normalise: client.telephone_normalise, email: client.email }) }))
      .filter((c) => c.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(({ client, score, raisons }) => ({ _id: String(client._id), nom: client.nom, telephone: client.telephone, email: client.email ?? null, score, raisons }));
  },

  async verifierClientAttribuable(id: string, session?: ClientSession): Promise<void> {
    if (!(await ClientModel.exists({ _id: id, actif: true }).session(session ?? null))) {
      throw erreurs.donneesInvalides('Le client indiqué est introuvable ou archivé.', { champ: 'client_id' });
    }
  },

  async lireNoms(ids: readonly string[]): Promise<Map<string, string>> {
    const clients = await ClientModel.find({ _id: { $in: ids } }, { nom: 1 }).lean<DocumentClient[]>();
    return new Map(clients.map((c) => [String(c._id), c.nom]));
  },
};
