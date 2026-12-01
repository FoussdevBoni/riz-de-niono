import { Types, type ClientSession } from 'mongoose';

import { decimal, depuisDecimal, versDecimal } from '../../../database/decimalMongo.js';
import { estErreurDoublon } from '../../../database/erreursMongo.js';
import { executerTransaction } from '../../../database/transactionMongo.js';
import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import type { ContexteSession } from '../../authentification/services/authentificationService.js';
import { journalOperationService } from '../../journal-operations/services/journalOperationService.js';
import { FormatProduitModel, type DocumentFormatProduit } from '../models/formatProduitModel.js';
import { ProduitModel, type DocumentProduit } from '../models/produitModel.js';
import { TYPES_FORMAT, type TypeFormat } from '../schemas/formatProduitSchema.js';
export { TYPES_FORMAT };

export interface FormatProduitPublic {
  _id: string;
  produit_id: string;
  type: TypeFormat;
  libelle: string;
  reference: string | null;
  contenance: string;
  prix_vente: string | null;
  emballage_produit_id: string | null;
  est_format_origine: boolean;
  publie: boolean;
  actif: boolean;
  fige: boolean;
}

export interface DonneesFormat {
  type?: TypeFormat;
  libelle?: string;
  reference?: string | null;
  contenance?: string;
  prix_vente?: string | null;
  emballage_produit_id?: string | null;
  publie?: boolean;
  actif?: boolean;
}

/** Unités mesurées en quantité continue : leur format d'origine est le vrac (docs/v2/09 §4). */
const UNITES_CONTINUES = /^(kg|kgs|kilo|kilos|kilogrammes?|g|grammes?|t|tonnes?|l|litres?|ml)$/i;

export function typeFormatOrigine(unite: string): TypeFormat {
  return UNITES_CONTINUES.test(unite.trim()) ? 'vrac' : 'unite';
}

export function normaliserLibelle(libelle: string): string {
  return libelle
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function formaterFormat(format: DocumentFormatProduit): FormatProduitPublic {
  return {
    _id: String(format._id),
    produit_id: String(format.produit_id),
    type: format.type,
    libelle: format.libelle,
    reference: format.reference ?? null,
    contenance: depuisDecimal(format.contenance)!,
    prix_vente: depuisDecimal(format.prix_vente),
    emballage_produit_id: format.emballage_produit_id ? String(format.emballage_produit_id) : null,
    est_format_origine: format.est_format_origine,
    publie: format.publie,
    actif: format.actif,
    fige: format.premier_mouvement_at !== null,
  };
}

function libelleOrigine(type: TypeFormat, unite: string): string {
  return type === 'vrac' ? `Vrac (${unite})` : `À l'unité (${unite})`;
}

function erreurDoublon() {
  return erreurs.conflit('format_deja_existant', 'Ce produit a déjà un format de vente avec ce nom ou cette référence.', { champ: 'libelle' });
}

/**
 * Formats de vente (docs/v2/03 §3). Chaque produit stockable a un format d'origine, créé avec lui ;
 * sa contenance et son type sont figés dès le premier mouvement de stock.
 */
export const formatProduitService = {
  /** Crée le format d'origine d'un produit stockable, dans la transaction de création du produit. */
  async creerFormatOrigine(
    produit: Pick<DocumentProduit, '_id' | 'code' | 'unite_stock' | 'prix_vente'>,
    session: ClientSession,
  ): Promise<string> {
    const type = typeFormatOrigine(produit.unite_stock);
    const libelle = libelleOrigine(type, produit.unite_stock);
    const [format] = await FormatProduitModel.create(
      [
        {
          produit_id: produit._id,
          type,
          libelle,
          libelle_normalise: normaliserLibelle(libelle),
          reference: produit.code,
          contenance: versDecimal('1'),
          prix_vente: produit.prix_vente ?? null,
          est_format_origine: true,
        },
      ],
      { session },
    );
    return String(format._id);
  },

  async lister(produitId: string, session?: ClientSession): Promise<FormatProduitPublic[]> {
    const formats = await FormatProduitModel.find({ produit_id: produitId }, null, { session })
      .sort({ est_format_origine: -1, contenance: 1 })
      .lean<DocumentFormatProduit[]>();
    return formats.map(formaterFormat);
  },

  async listerPourProduits(produitIds: readonly string[]): Promise<Map<string, FormatProduitPublic[]>> {
    const formats = await FormatProduitModel.find({ produit_id: { $in: produitIds } })
      .sort({ est_format_origine: -1, contenance: 1 })
      .lean<DocumentFormatProduit[]>();
    const parProduit = new Map<string, FormatProduitPublic[]>(produitIds.map((id) => [id, []]));
    for (const format of formats) parProduit.get(String(format.produit_id))?.push(formaterFormat(format));
    return parProduit;
  },

  async lireParIds(ids: readonly string[], session?: ClientSession): Promise<Map<string, FormatProduitPublic>> {
    const formats = await FormatProduitModel.find({ _id: { $in: ids } }, null, { session }).lean<DocumentFormatProduit[]>();
    return new Map(formats.map((format) => [String(format._id), formaterFormat(format)]));
  },

  /** Format d'origine du produit : utilisé quand une opération ne précise pas de format. */
  async formatParDefaut(produitId: string, session?: ClientSession): Promise<FormatProduitPublic> {
    const format = await FormatProduitModel.findOne({ produit_id: produitId, est_format_origine: true }, null, { session })
      .lean<DocumentFormatProduit>();
    if (!format) throw erreurs.donneesInvalides('Ce produit n’a pas de format de stock.', { champ: 'produit_id', produit_id: produitId });
    return formaterFormat(format);
  },

  async lireVrac(produitId: string, session?: ClientSession): Promise<FormatProduitPublic | null> {
    const format = await FormatProduitModel.findOne({ produit_id: produitId, type: 'vrac' }, null, { session }).lean<DocumentFormatProduit>();
    return format ? formaterFormat(format) : null;
  },

  /** Format d'un produit donné ; 422 s'il appartient à un autre produit ou est inconnu. */
  async lirePourProduit(produitId: string, formatId: string | null | undefined, session?: ClientSession, champ = 'format_id'): Promise<FormatProduitPublic> {
    if (!formatId) return formatProduitService.formatParDefaut(produitId, session);
    const format = await FormatProduitModel.findById(formatId, null, { session }).lean<DocumentFormatProduit>();
    if (!format || String(format.produit_id) !== produitId) {
      throw erreurs.donneesInvalides('Ce format de vente ne correspond pas au produit.', { champ, format_id: formatId });
    }
    return formaterFormat(format);
  },

  /** Fige le format au premier mouvement (contenance historique conservée). */
  async marquerUtilise(formatId: string, session: ClientSession): Promise<void> {
    await FormatProduitModel.updateOne({ _id: formatId, premier_mouvement_at: null }, { $set: { premier_mouvement_at: new Date() } }, { session });
  },

  async creer(contexte: ContexteSession, produitId: string, donnees: DonneesFormat): Promise<FormatProduitPublic> {
    const produit = await ProduitModel.findById(produitId).lean<DocumentProduit>();
    if (!produit) throw erreurs.ressourceIntrouvable('Produit introuvable.');
    if (!produit.stockable) throw erreurs.donneesInvalides('Un produit non stocké n’a pas de format de vente.', { champ: 'type' });
    const type = donnees.type ?? 'contenant';
    if (type !== 'contenant') {
      throw erreurs.donneesInvalides('Seuls des contenants (sacs, cartons…) peuvent être ajoutés ; le format d’origine existe déjà.', { champ: 'type' });
    }
    const libelle = donnees.libelle?.trim();
    if (!libelle) throw erreurs.donneesInvalides('Indiquer le nom du format, par exemple « Sac de 25 kg ».', { champ: 'libelle' });
    const contenance = donnees.contenance;
    if (!contenance || decimal.comparer(contenance, '0') <= 0) {
      throw erreurs.donneesInvalides(`Indiquer le contenu d’une unité de ce format, en ${produit.unite_stock}.`, { champ: 'contenance' });
    }
    const memeContenance = (await FormatProduitModel.find({ produit_id: produitId, type: 'contenant', actif: true }).lean<DocumentFormatProduit[]>())
      .some((format) => decimal.comparer(depuisDecimal(format.contenance)!, contenance) === 0);
    if (memeContenance) {
      throw erreurs.conflit('format_deja_existant', 'Un format actif de même contenu existe déjà pour ce produit.', { champ: 'contenance' });
    }
    try {
      const id = await executerTransaction(async (session) => {
        const [format] = await FormatProduitModel.create(
          [
            {
              produit_id: produitId,
              type,
              libelle,
              libelle_normalise: normaliserLibelle(libelle),
              reference: donnees.reference || null,
              contenance: versDecimal(contenance),
              prix_vente: versDecimal(donnees.prix_vente ?? null),
              emballage_produit_id: donnees.emballage_produit_id ?? null,
              publie: donnees.publie ?? false,
            },
          ],
          { session },
        );
        await journalOperationService.enregistrer(
          { utilisateur_id: contexte.utilisateur_id, action: 'creation', collection: 'formats_produits', document_id: String(format._id) },
          session,
        );
        return String(format._id);
      });
      return formaterFormat((await FormatProduitModel.findById(id).lean<DocumentFormatProduit>())!);
    } catch (erreur) {
      if (estErreurDoublon(erreur)) throw erreurDoublon();
      throw erreur;
    }
  },

  async modifier(contexte: ContexteSession, id: string, donnees: DonneesFormat): Promise<FormatProduitPublic> {
    const format = await FormatProduitModel.findById(id).lean<DocumentFormatProduit>();
    if (!format) throw erreurs.ressourceIntrouvable('Format de vente introuvable.');
    const modifications: Record<string, unknown> = {};
    if (donnees.type !== undefined && donnees.type !== format.type) {
      throw erreurs.conflit('format_verrouille', 'Le type d’un format ne change pas : créer un nouveau format.', { champ: 'type' });
    }
    if (donnees.contenance !== undefined && decimal.comparer(donnees.contenance, depuisDecimal(format.contenance)!) !== 0) {
      if (format.premier_mouvement_at || format.type !== 'contenant') {
        throw erreurs.conflit(
          'format_verrouille',
          'Ce format a déjà servi : son contenu ne change plus. Créer un nouveau format et archiver celui-ci.',
          { champ: 'contenance' },
        );
      }
      if (decimal.comparer(donnees.contenance, '0') <= 0) throw erreurs.donneesInvalides('Le contenu doit être positif.', { champ: 'contenance' });
      modifications.contenance = versDecimal(donnees.contenance);
    }
    if (donnees.libelle !== undefined) {
      modifications.libelle = donnees.libelle.trim();
      modifications.libelle_normalise = normaliserLibelle(donnees.libelle);
    }
    if (donnees.reference !== undefined) modifications.reference = donnees.reference || null;
    if (donnees.prix_vente !== undefined) modifications.prix_vente = versDecimal(donnees.prix_vente);
    if (donnees.emballage_produit_id !== undefined) modifications.emballage_produit_id = donnees.emballage_produit_id;
    if (donnees.publie !== undefined) modifications.publie = donnees.publie;
    if (donnees.actif !== undefined) {
      if (!donnees.actif && format.est_format_origine) {
        throw erreurs.conflit('format_origine', 'Le format d’origine du produit ne s’archive pas.', { champ: 'actif' });
      }
      modifications.actif = donnees.actif;
      if (!donnees.actif) modifications.publie = false;
    }
    if (Object.keys(modifications).length) {
      try {
        await executerTransaction(async (session) => {
          await FormatProduitModel.updateOne({ _id: id }, { $set: modifications }, { session });
          await journalOperationService.enregistrer(
            { utilisateur_id: contexte.utilisateur_id, action: 'modification', collection: 'formats_produits', document_id: id },
            session,
          );
        });
      } catch (erreur) {
        if (estErreurDoublon(erreur)) throw erreurDoublon();
        throw erreur;
      }
    }
    return formaterFormat((await FormatProduitModel.findById(id).lean<DocumentFormatProduit>())!);
  },

  /** Retire du site tous les formats d'un produit archivé ou dépublié. */
  async depublierProduit(produitId: string, session: ClientSession): Promise<void> {
    await FormatProduitModel.updateMany({ produit_id: new Types.ObjectId(produitId) }, { $set: { publie: false } }, { session });
  },
};
