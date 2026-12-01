import type { ClientSession } from 'mongoose';

import { executerTransaction } from '../../../database/transactionMongo.js';
import {
  filtreRechercheTiers,
  normaliserEmail,
  normaliserNom,
  normaliserTelephone,
  scorerCandidat,
  type CandidatRapprochement,
} from '../../../database/tiers.js';
import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { construirePage, type PageResultats, type ParametresPagination } from '../../../http/pagination/paginationUtils.js';
import type { ContexteSession } from '../../authentification/services/authentificationService.js';
import { journalOperationService, type ActionJournal } from '../../journal-operations/services/journalOperationService.js';
import { FournisseurModel, type DocumentFournisseur } from '../models/fournisseurModel.js';

export interface FournisseurPublic {
  _id: string;
  nom: string;
  type: string;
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

export interface DonneesFournisseur {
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

function formater(f: DocumentFournisseur): FournisseurPublic {
  return {
    _id: String(f._id),
    nom: f.nom,
    type: f.type ?? 'entreprise',
    entreprise: f.entreprise ?? null,
    telephone: f.telephone ?? null,
    telephone_normalise: f.telephone_normalise ?? null,
    email: f.email ?? null,
    adresse: f.adresse ?? null,
    ville: f.ville ?? null,
    notes: f.notes ?? null,
    origine: f.origine ?? 'manuel',
    actif: f.actif,
    created_at: f.created_at,
    updated_at: f.updated_at,
  };
}

async function trouver(id: string): Promise<DocumentFournisseur> {
  const f = await FournisseurModel.findById(id).lean<DocumentFournisseur>();
  if (!f) throw erreurs.ressourceIntrouvable('Fournisseur introuvable.');
  return f;
}

function champsNormalises(donnees: DonneesFournisseur): Record<string, unknown> {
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
 * Fournisseurs (docs/v2/06 §2). Achats, paiements et marchandises attendues se consultent par leurs filtres.
 * Un fournisseur archivé reste lié à ses achats mais ne peut plus en recevoir de nouveaux.
 */
export const fournisseurService = {
  async lister(filtres: { actif?: boolean; q?: string }, pagination: ParametresPagination): Promise<PageResultats<FournisseurPublic>> {
    const filtre: Record<string, unknown> = filtres.actif === undefined ? {} : { actif: filtres.actif };
    if (filtres.q) Object.assign(filtre, filtreRechercheTiers(filtres.q));
    const [liste, total] = await Promise.all([
      FournisseurModel.find(filtre).sort({ nom: 1 }).skip(pagination.saut).limit(pagination.taille_page).lean<DocumentFournisseur[]>(),
      FournisseurModel.countDocuments(filtre),
    ]);
    return construirePage(liste.map(formater), total, pagination);
  },

  async consulter(id: string): Promise<FournisseurPublic> {
    return formater(await trouver(id));
  },

  async creer(contexte: ContexteSession, donnees: { nom: string } & DonneesFournisseur, session?: ClientSession): Promise<FournisseurPublic> {
    const executer = async (s: ClientSession) => {
      const [f] = await FournisseurModel.create([{ ...champsNormalises(donnees), actif: true }], { session: s });
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action: 'creation', collection: 'fournisseurs', document_id: String(f._id) }, s);
      return String(f._id);
    };
    const id = session ? await executer(session) : await executerTransaction(executer);
    if (session) return formater((await FournisseurModel.findById(id, null, { session }).lean<DocumentFournisseur>())!);
    return fournisseurService.consulter(id);
  },

  async modifier(contexte: ContexteSession, id: string, donnees: DonneesFournisseur): Promise<FournisseurPublic> {
    const f = await trouver(id);
    const modifications = champsNormalises(donnees);
    if (donnees.actif !== undefined && donnees.actif !== f.actif) modifications.actif = donnees.actif;
    if (Object.keys(modifications).length === 0) return formater(f);
    const action: ActionJournal = modifications.actif === undefined ? 'modification' : modifications.actif ? 'reactivation' : 'archivage';
    await executerTransaction(async (session) => {
      await FournisseurModel.updateOne({ _id: id }, { $set: modifications }, { session });
      await journalOperationService.enregistrer({ utilisateur_id: contexte.utilisateur_id, action, collection: 'fournisseurs', document_id: id }, session);
    });
    return fournisseurService.consulter(id);
  },

  async rapprocher(demande: { nom?: string | null; telephone?: string | null; email?: string | null }): Promise<CandidatRapprochement[]> {
    const conditions: Record<string, unknown>[] = [];
    const tel = normaliserTelephone(demande.telephone);
    const email = normaliserEmail(demande.email);
    if (tel) conditions.push({ telephone_normalise: tel });
    if (email) conditions.push({ email });
    if (demande.nom && normaliserNom(demande.nom).length >= 3) conditions.push(filtreRechercheTiers(demande.nom));
    if (conditions.length === 0) return [];
    const liste = await FournisseurModel.find({ $or: conditions, actif: true }).limit(20).lean<DocumentFournisseur[]>();
    return liste
      .map((f) => ({ f, ...scorerCandidat(demande, { nom: f.nom, telephone_normalise: f.telephone_normalise, email: f.email }) }))
      .filter((c) => c.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(({ f, score, raisons }) => ({ _id: String(f._id), nom: f.nom, telephone: f.telephone, email: f.email ?? null, score, raisons }));
  },

  async verifierFournisseurAttribuable(id: string): Promise<void> {
    if (!(await FournisseurModel.exists({ _id: id, actif: true }))) {
      throw erreurs.donneesInvalides('Le fournisseur indiqué est introuvable ou archivé.', { champ: 'fournisseur_id' });
    }
  },
};
