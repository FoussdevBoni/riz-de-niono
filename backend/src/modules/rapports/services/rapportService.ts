import mongoose, { Types } from 'mongoose';

import { decimal, depuisDecimal } from '../../../database/decimalMongo.js';
import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { AchatModel } from '../../achats/models/achatModel.js';
import { EXPRESSION_RESTE_A_PAYER } from '../../achats/services/achatService.js';
import { authentificationService, type ContexteSession } from '../../authentification/services/authentificationService.js';
import { AvoirModel } from '../../commercialisation/avoirs/models/avoirModel.js';
import { ClientModel } from '../../commercialisation/clients/models/clientModel.js';
import { CommandeClientModel } from '../../commercialisation/commandes-clients/models/commandeClientModel.js';
import { DevisModel } from '../../commercialisation/devis/models/devisModel.js';
import { RetourClientModel } from '../../commercialisation/retours-clients/models/retourClientModel.js';
import { EncaissementModel } from '../../commercialisation/encaissements/models/encaissementModel.js';
import { DepenseModel } from '../../depenses/models/depenseModel.js';
import { FournisseurModel } from '../../fournisseurs/models/fournisseurModel.js';
import { CampagneAgricoleModel } from '../../production/campagnes-agricoles/models/campagneAgricoleModel.js';
import { OperationAgricoleModel } from '../../production/operations-agricoles/models/operationAgricoleModel.js';
import { ProductionModel } from '../../production/productions/models/productionModel.js';
import { SiteProductionModel } from '../../production/sites-production/models/siteProductionModel.js';
import { FormatProduitModel } from '../../produits/models/formatProduitModel.js';
import { ProduitModel } from '../../produits/models/produitModel.js';
import { ReglementFournisseurModel } from '../../reglements-fournisseurs/models/reglementFournisseurModel.js';
import type { CodeModule } from '../../roles/services/roleService.js';
import { StockModel } from '../../stock/models/stockModel.js';
import { OperationTransformationModel } from '../../transformation/operations-transformation/models/operationTransformationModel.js';
import { TypeDepenseModel } from '../../types-depenses/models/typeDepenseModel.js';
import { VenteModel } from '../../ventes/models/venteModel.js';

/**
 * Rapports (docs/v2/08 §9, 04 §1-2) : chaque chiffre vient d'une seule source et les quatre notions ne sont
 * jamais additionnées — coût engagé (achats, dépenses), coût consommé (sorties valorisées), mouvements
 * d'argent et résultat. Le résultat n'est présenté comme fiable que si la part des quantités vendues au coût
 * connu atteint le seuil (95 %) ; sinon la part manquante est indiquée.
 */

export const TYPES_RAPPORT = ['ventes', 'achats', 'depenses', 'argent', 'creances', 'stocks', 'production', 'transformation', 'resultat', 'site'] as const;
export type TypeRapport = (typeof TYPES_RAPPORT)[number];

/** Module(s) dont la consultation est exigée pour chaque rapport, en plus du module « rapports ». */
const MODULES_RAPPORT: Record<TypeRapport, CodeModule[]> = {
  ventes: ['ventes'],
  achats: ['achats'],
  depenses: ['depenses'],
  argent: [],
  creances: [],
  stocks: ['stock'],
  production: ['productions'],
  transformation: ['operations_transformation'],
  resultat: ['ventes', 'stock'],
  site: ['devis'],
};

export const SEUIL_FIABILITE = 0.95;

export interface FiltresRapport {
  du: Date;
  au: Date;
  activite?: string;
}

type Decimal = Types.Decimal128 | null | undefined;
const ZERO = '0';
const d = (valeur: Decimal | number | string): string => {
  if (valeur === null || valeur === undefined) return ZERO;
  if (typeof valeur === 'number') return decimal.normaliser(String(valeur));
  if (typeof valeur === 'string') return decimal.normaliser(valeur);
  return decimal.normaliser(depuisDecimal(valeur) ?? ZERO);
};
const nombre = (valeur: Decimal | number | string): number => Number(d(valeur));

function idsUniques(valeurs: unknown[]): Types.ObjectId[] {
  return [...new Set(valeurs.filter(Boolean).map(String))].map((id) => new Types.ObjectId(id));
}

async function noms(modele: { find: (filtre: object, projection: object) => { lean: () => Promise<unknown> } }, ids: unknown[], champ = 'nom'): Promise<Map<string, string>> {
  const liste = idsUniques(ids);
  if (!liste.length) return new Map();
  const documents = (await modele.find({ _id: { $in: liste } }, { [champ]: 1 }).lean()) as Record<string, unknown>[];
  return new Map(documents.map((document) => [String(document._id), String(document[champ] ?? '')]));
}

/** Groupement mensuel (UTC) d'un champ date : « 2026-11 ». */
const MOIS = (champ: string) => ({ $dateToString: { format: '%Y-%m', date: `$${champ}` } });

/** Périmètre d'activité : celle demandée (si couverte) ou toutes celles de la session (+ général si autorisé). */
function activites(contexte: ContexteSession, demandee?: string): (string | null)[] {
  const visibles: (string | null)[] = contexte.perimetre_general ? [...contexte.activites, null] : [...contexte.activites];
  if (!demandee) return visibles;
  const cible = demandee === 'general' ? null : demandee;
  if (!visibles.includes(cible)) throw erreurs.accesRefuse('Votre périmètre n’inclut pas cette activité.');
  return [cible];
}

/** Restriction par site pour un utilisateur limité à certains sites (une liste vide = tous les sites). */
function filtreSites(contexte: ContexteSession): Record<string, unknown> {
  return contexte.site_ids.length ? { site_id: { $in: contexte.site_ids.map((id) => new Types.ObjectId(id)) } } : {};
}

function periode(champ: string, filtres: FiltresRapport) {
  return { [champ]: { $gte: filtres.du, $lte: filtres.au } };
}

async function rapportVentes(contexte: ContexteSession, filtres: FiltresRapport) {
  const match = { statut: 'validee', activite: { $in: activites(contexte, filtres.activite).filter((a) => a !== 'transformation') }, ...periode('date_vente', filtres) };
  const [totaux, parMois, parProduit, parClient, parActivite] = await Promise.all([
    VenteModel.aggregate([{ $match: match }, { $group: { _id: null, nombre: { $sum: 1 }, montant: { $sum: '$montant_total' }, retours: { $sum: '$montant_retours' }, encaisse: { $sum: '$montant_encaisse' } } }]),
    VenteModel.aggregate([{ $match: match }, { $group: { _id: MOIS('date_vente'), nombre: { $sum: 1 }, montant: { $sum: '$montant_total' } } }, { $sort: { _id: 1 } }]),
    VenteModel.aggregate([
      { $match: match },
      { $unwind: '$lignes' },
      {
        $group: {
          _id: { produit_id: '$lignes.produit_id', format_id: '$lignes.format_id' },
          quantite: { $sum: '$lignes.quantite' },
          quantite_retournee: { $sum: '$lignes.quantite_retournee' },
          montant: { $sum: { $multiply: ['$lignes.quantite', '$lignes.prix_unitaire'] } },
        },
      },
      { $sort: { montant: -1 } },
      { $limit: 100 },
    ]),
    VenteModel.aggregate([{ $match: match }, { $group: { _id: '$client_id', nombre: { $sum: 1 }, montant: { $sum: '$montant_total' } } }, { $sort: { montant: -1 } }, { $limit: 20 }]),
    VenteModel.aggregate([{ $match: match }, { $group: { _id: '$activite', nombre: { $sum: 1 }, montant: { $sum: '$montant_total' } } }]),
  ]);
  const [nomsProduits, nomsFormats, nomsClients] = await Promise.all([
    noms(ProduitModel, parProduit.map((l) => l._id.produit_id)),
    noms(FormatProduitModel, parProduit.map((l) => l._id.format_id), 'libelle'),
    noms(ClientModel, parClient.map((c) => c._id)),
  ]);
  const t = totaux[0];
  const nombreVentes = t?.nombre ?? 0;
  return {
    nombre: nombreVentes,
    montant: d(t?.montant),
    retours: d(t?.retours),
    montant_net: decimal.soustraire(d(t?.montant), d(t?.retours)),
    encaisse: d(t?.encaisse),
    panier_moyen: nombreVentes ? (decimal.diviser(d(t?.montant), String(nombreVentes), 0) ?? ZERO) : ZERO,
    par_mois: parMois.map((m) => ({ mois: m._id, nombre: m.nombre, montant: d(m.montant) })),
    par_produit: parProduit.map((l) => ({
      produit_id: String(l._id.produit_id),
      produit: nomsProduits.get(String(l._id.produit_id)) ?? 'Produit',
      format: l._id.format_id ? (nomsFormats.get(String(l._id.format_id)) ?? '') : '',
      quantite: d(l.quantite),
      quantite_retournee: d(l.quantite_retournee),
      montant: d(l.montant),
    })),
    par_client: parClient.map((c) => ({ client_id: String(c._id), client: nomsClients.get(String(c._id)) ?? 'Client', nombre: c.nombre, montant: d(c.montant) })),
    par_activite: parActivite.map((a) => ({ activite: a._id, nombre: a.nombre, montant: d(a.montant) })),
  };
}

async function rapportAchats(contexte: ContexteSession, filtres: FiltresRapport) {
  const match = { statut: 'validee', activite: { $in: activites(contexte, filtres.activite) }, ...periode('date_achat', filtres) };
  const [totaux, parMois, parFournisseur, reste] = await Promise.all([
    AchatModel.aggregate([{ $match: match }, { $group: { _id: null, nombre: { $sum: 1 }, montant: { $sum: '$montant_total' }, regle: { $sum: '$montant_regle' }, retours: { $sum: { $ifNull: ['$montant_retours', 0] } } } }]),
    AchatModel.aggregate([{ $match: match }, { $group: { _id: MOIS('date_achat'), nombre: { $sum: 1 }, montant: { $sum: '$montant_total' } } }, { $sort: { _id: 1 } }]),
    AchatModel.aggregate([{ $match: match }, { $group: { _id: '$fournisseur_id', nombre: { $sum: 1 }, montant: { $sum: '$montant_total' } } }, { $sort: { montant: -1 } }, { $limit: 20 }]),
    AchatModel.aggregate([{ $match: { ...match, $expr: EXPRESSION_RESTE_A_PAYER } }, { $count: 'nombre' }]),
  ]);
  const nomsFournisseurs = await noms(FournisseurModel, parFournisseur.map((f) => f._id));
  const t = totaux[0];
  return {
    nombre: t?.nombre ?? 0,
    montant: d(t?.montant),
    regle: d(t?.regle),
    retours: d(t?.retours),
    achats_non_soldes: reste[0]?.nombre ?? 0,
    par_mois: parMois.map((m) => ({ mois: m._id, nombre: m.nombre, montant: d(m.montant) })),
    par_fournisseur: parFournisseur.map((f) => ({ fournisseur_id: String(f._id), fournisseur: nomsFournisseurs.get(String(f._id)) ?? 'Fournisseur', nombre: f.nombre, montant: d(f.montant) })),
  };
}

async function rapportDepenses(contexte: ContexteSession, filtres: FiltresRapport) {
  const match = { statut: 'validee', activite: { $in: activites(contexte, filtres.activite) }, ...periode('date_depense', filtres) };
  const [totaux, parType, parMois, parActivite] = await Promise.all([
    DepenseModel.aggregate([{ $match: match }, { $group: { _id: null, nombre: { $sum: 1 }, montant: { $sum: '$montant' }, paye: { $sum: { $ifNull: ['$montant_paye', 0] } }, non_renseigne: { $sum: { $cond: [{ $eq: [{ $ifNull: ['$montant_paye', null] }, null] }, 1, 0] } } } }]),
    DepenseModel.aggregate([{ $match: match }, { $group: { _id: '$type_depense_id', nombre: { $sum: 1 }, montant: { $sum: '$montant' } } }, { $sort: { montant: -1 } }]),
    DepenseModel.aggregate([{ $match: match }, { $group: { _id: MOIS('date_depense'), nombre: { $sum: 1 }, montant: { $sum: '$montant' } } }, { $sort: { _id: 1 } }]),
    DepenseModel.aggregate([{ $match: match }, { $group: { _id: '$activite', nombre: { $sum: 1 }, montant: { $sum: '$montant' } } }]),
  ]);
  const nomsTypes = await noms(TypeDepenseModel, parType.map((t) => t._id));
  const t = totaux[0];
  return {
    nombre: t?.nombre ?? 0,
    montant: d(t?.montant),
    paye: d(t?.paye),
    paiement_non_renseigne: t?.non_renseigne ?? 0,
    par_type: parType.map((p) => ({ type_depense_id: String(p._id), type: nomsTypes.get(String(p._id)) ?? 'Type', nombre: p.nombre, montant: d(p.montant) })),
    par_mois: parMois.map((m) => ({ mois: m._id, nombre: m.nombre, montant: d(m.montant) })),
    par_activite: parActivite.map((a) => ({ activite: a._id, nombre: a.nombre, montant: d(a.montant) })),
  };
}

/** Mouvements d'argent réels de la période : jamais présentés comme un bénéfice. */
async function rapportArgent(contexte: ContexteSession, filtres: FiltresRapport, peut: (m: CodeModule) => boolean) {
  const toutes = activites(contexte, filtres.activite);
  const [encaissements, reglements, depenses, remboursements, remboursementsFournisseurs] = await Promise.all([
    peut('encaissements')
      ? EncaissementModel.aggregate([{ $match: { statut: 'validee', activite: { $in: toutes }, ...periode('date_paiement', filtres) } }, { $group: { _id: { mode: '$mode', mois: MOIS('date_paiement') }, montant: { $sum: '$montant' } } }])
      : Promise.resolve([]),
    peut('reglements_fournisseurs')
      ? ReglementFournisseurModel.aggregate([{ $match: { statut: 'validee', activite: { $in: toutes }, ...periode('date_paiement', filtres) } }, { $group: { _id: { mode: '$mode', mois: MOIS('date_paiement') }, montant: { $sum: '$montant' } } }])
      : Promise.resolve([]),
    peut('depenses')
      ? DepenseModel.aggregate([
          { $match: { statut: 'validee', activite: { $in: toutes } } },
          { $unwind: '$paiements' },
          { $match: { 'paiements.annule_at': null, ...periode('paiements.date', filtres) } },
          { $group: { _id: { mode: '$paiements.mode', mois: MOIS('paiements.date') }, montant: { $sum: '$paiements.montant' } } },
        ])
      : Promise.resolve([]),
    peut('avoirs') && toutes.includes('commercialisation')
      ? AvoirModel.aggregate([
          { $unwind: '$remboursements' },
          { $match: { 'remboursements.annulee': { $ne: true }, ...periode('remboursements.date', filtres) } },
          { $group: { _id: { mode: '$remboursements.mode', mois: MOIS('remboursements.date') }, montant: { $sum: '$remboursements.montant' } } },
        ])
      : Promise.resolve([]),
    peut('retours_fournisseurs')
      ? mongoose.connection.db!.collection('paiements').aggregate([
          { $match: { nature: 'remboursement_fournisseur', sens: 'entree', statut: 'valide',
            activite: { $in: toutes }, ...filtreSites(contexte), ...periode('date_paiement', filtres) } },
          { $group: { _id: { mode: '$mode', mois: MOIS('date_paiement') }, montant: { $sum: '$montant' } } },
        ]).toArray()
      : Promise.resolve([]),
  ]);
  type Ligne = { _id: { mode: string | null; mois: string }; montant: Types.Decimal128 };
  const parMode = (lignes: Ligne[]) => {
    const carte = new Map<string, string>();
    for (const ligne of lignes) carte.set(ligne._id.mode ?? 'non_renseigne', decimal.additionner(carte.get(ligne._id.mode ?? 'non_renseigne') ?? ZERO, d(ligne.montant)));
    return [...carte.entries()].map(([mode, montant]) => ({ mode, montant }));
  };
  const total = (lignes: Ligne[]) => decimal.additionner(ZERO, ...lignes.map((l) => d(l.montant)));
  const mois = new Map<string, { entrees: string; sorties: string }>();
  const ajouter = (lignes: Ligne[], cle: 'entrees' | 'sorties') => {
    for (const ligne of lignes) {
      const actuel = mois.get(ligne._id.mois) ?? { entrees: ZERO, sorties: ZERO };
      actuel[cle] = decimal.additionner(actuel[cle], d(ligne.montant));
      mois.set(ligne._id.mois, actuel);
    }
  };
  ajouter(encaissements as Ligne[], 'entrees');
  ajouter(remboursementsFournisseurs as Ligne[], 'entrees');
  for (const lignes of [reglements, depenses, remboursements]) ajouter(lignes as Ligne[], 'sorties');
  const entrees = decimal.additionner(total(encaissements as Ligne[]), total(remboursementsFournisseurs as Ligne[]));
  const sorties = decimal.additionner(total(reglements as Ligne[]), total(depenses as Ligne[]), total(remboursements as Ligne[]));
  return {
    entrees: { total: entrees, paiements_clients: parMode(encaissements as Ligne[]), remboursements_fournisseurs: parMode(remboursementsFournisseurs as Ligne[]) },
    sorties: {
      total: sorties,
      fournisseurs: { total: total(reglements as Ligne[]), par_mode: parMode(reglements as Ligne[]) },
      depenses: { total: total(depenses as Ligne[]), par_mode: parMode(depenses as Ligne[]) },
      remboursements_clients: { total: total(remboursements as Ligne[]), par_mode: parMode(remboursements as Ligne[]) },
    },
    difference: decimal.soustraire(entrees, sorties),
    par_mois: [...mois.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([cle, valeur]) => ({ mois: cle, ...valeur })),
    sections: { entrees: peut('encaissements') || peut('retours_fournisseurs'), fournisseurs: peut('reglements_fournisseurs'), depenses: peut('depenses'), remboursements: peut('avoirs') },
  };
}

/** Sommes restant dues à date : clients d'une part, fournisseurs et dépenses d'autre part. */
async function rapportCreances(contexte: ContexteSession, filtres: FiltresRapport, peut: (m: CodeModule) => boolean) {
  const toutes = activites(contexte, filtres.activite);
  const soldeVente = { $subtract: [{ $add: ['$montant_total', { $ifNull: ['$montant_avoirs_emis', 0] }] }, { $add: ['$montant_encaisse', '$montant_retours'] }] };
  const soldeAchat = {
    $subtract: [
      { $add: ['$montant_total', { $ifNull: ['$montant_recupere', 0] }] },
      { $add: ['$montant_regle', { $ifNull: ['$montant_retours', 0] }, { $ifNull: ['$montant_avoirs_utilises', 0] }] },
    ],
  };
  const [clients, fournisseurs, depenses] = await Promise.all([
    peut('ventes')
      ? VenteModel.aggregate([
          { $match: { statut: 'validee', activite: { $in: toutes.filter((a) => a !== 'transformation') } } },
          { $project: { client_id: 1, date_vente: 1, solde: soldeVente } },
          { $match: { solde: { $gt: 0 } } },
          { $group: { _id: '$client_id', montant: { $sum: '$solde' }, nombre: { $sum: 1 }, plus_ancienne: { $min: '$date_vente' } } },
          { $sort: { montant: -1 } },
          { $limit: 100 },
        ])
      : Promise.resolve([]),
    peut('achats')
      ? AchatModel.aggregate([
          { $match: { statut: 'validee', activite: { $in: toutes } } },
          { $project: { fournisseur_id: 1, date_achat: 1, date_paiement_prevue: 1, solde: soldeAchat } },
          { $match: { solde: { $gt: 0 } } },
          { $group: { _id: '$fournisseur_id', montant: { $sum: '$solde' }, nombre: { $sum: 1 }, plus_ancien: { $min: '$date_achat' }, echeance: { $min: '$date_paiement_prevue' } } },
          { $sort: { montant: -1 } },
          { $limit: 100 },
        ])
      : Promise.resolve([]),
    peut('depenses')
      ? DepenseModel.aggregate([
          { $match: { statut: 'validee', activite: { $in: toutes }, montant_paye: { $exists: true, $ne: null } } },
          { $project: { solde: { $subtract: ['$montant', '$montant_paye'] } } },
          { $match: { solde: { $gt: 0 } } },
          { $group: { _id: null, montant: { $sum: '$solde' }, nombre: { $sum: 1 } } },
        ])
      : Promise.resolve([]),
  ]);
  const [nomsClients, nomsFournisseurs] = await Promise.all([noms(ClientModel, clients.map((c) => c._id)), noms(FournisseurModel, fournisseurs.map((f) => f._id))]);
  const total = (lignes: { montant: Types.Decimal128 }[]) => decimal.additionner(ZERO, ...lignes.map((l) => d(l.montant)));
  return {
    a_recevoir: {
      total: total(clients),
      clients: clients.map((c) => ({ client_id: String(c._id), client: nomsClients.get(String(c._id)) ?? 'Client', montant: d(c.montant), ventes: c.nombre, depuis: c.plus_ancienne })),
    },
    a_payer: {
      total: decimal.additionner(total(fournisseurs), d(depenses[0]?.montant)),
      fournisseurs: fournisseurs.map((f) => ({ fournisseur_id: String(f._id), fournisseur: nomsFournisseurs.get(String(f._id)) ?? 'Fournisseur', montant: d(f.montant), achats: f.nombre, depuis: f.plus_ancien, echeance: f.echeance ?? null })),
      depenses: { montant: d(depenses[0]?.montant), nombre: depenses[0]?.nombre ?? 0 },
    },
    sections: { clients: peut('ventes'), fournisseurs: peut('achats'), depenses: peut('depenses') },
  };
}

/** Stock à date par format, avec réservations et valeur ; la part sans coût connu est indiquée, jamais comptée à zéro. */
async function rapportStocks() {
  const stocks = await StockModel.find({ quantite_presente: { $gt: 0 } }).lean<Record<string, Decimal & unknown>[]>();
  const [nomsProduits, formats] = await Promise.all([
    noms(ProduitModel, stocks.map((s) => s.produit_id)),
    FormatProduitModel.find({ _id: { $in: idsUniques(stocks.map((s) => s.format_id)) } }, { libelle: 1, contenance: 1 }).lean<{ _id: Types.ObjectId; libelle: string; contenance: Types.Decimal128 }[]>(),
  ]);
  const formatsParId = new Map(formats.map((f) => [String(f._id), f]));
  let quantiteBase = 0;
  let baseInconnue = 0;
  let baseProvisoire = 0;
  const lignes = stocks
    .map((stock) => {
      const format = formatsParId.get(String(stock.format_id));
      const contenance = nombre(format?.contenance ?? '1');
      const presente = nombre(stock.quantite_presente as Decimal);
      quantiteBase += presente * contenance;
      baseInconnue += nombre(stock.quantite_cout_inconnu as Decimal) * contenance;
      baseProvisoire += nombre(stock.quantite_cout_provisoire as Decimal) * contenance;
      return {
        produit_id: String(stock.produit_id),
        produit: nomsProduits.get(String(stock.produit_id)) ?? 'Produit',
        format: format?.libelle ?? '',
        quantite_presente: d(stock.quantite_presente as Decimal),
        quantite_reservee: d(stock.quantite_reservee as Decimal),
        quantite_libre: decimal.soustraire(d(stock.quantite_presente as Decimal), d(stock.quantite_reservee as Decimal)),
        valeur_connue: d(stock.valeur_connue as Decimal),
        valeur_provisoire: d(stock.valeur_provisoire as Decimal),
        quantite_cout_inconnu: d(stock.quantite_cout_inconnu as Decimal),
        quantite_cout_provisoire: d(stock.quantite_cout_provisoire as Decimal),
      };
    })
    .sort((a, b) => a.produit.localeCompare(b.produit) || a.format.localeCompare(b.format));
  return {
    lignes,
    valeur_connue: decimal.additionner(ZERO, ...lignes.map((l) => l.valeur_connue)),
    valeur_provisoire: decimal.additionner(ZERO, ...lignes.map((l) => l.valeur_provisoire)),
    part_cout_inconnu: quantiteBase ? Math.round((baseInconnue / quantiteBase) * 1000) / 10 : 0,
    part_cout_provisoire: quantiteBase ? Math.round((baseProvisoire / quantiteBase) * 1000) / 10 : 0,
  };
}

async function rapportProduction(contexte: ContexteSession, filtres: FiltresRapport) {
  if (!contexte.activites.includes('production')) throw erreurs.accesRefuse('Votre périmètre n’inclut pas la production.');
  const sites = filtreSites(contexte);
  const match = { statut: 'validee', ...sites, ...periode('date_recolte', filtres) };
  const [recoltes, parCampagne, intrants, depenses] = await Promise.all([
    ProductionModel.aggregate([
      { $match: match },
      { $group: { _id: { produit_id: '$produit_id', site_id: '$site_id' }, nombre: { $sum: 1 }, quantite: { $sum: '$quantite' }, superficie: { $sum: { $ifNull: ['$superficie_recoltee_ha', 0] } } } },
      { $sort: { quantite: -1 } },
    ]),
    ProductionModel.aggregate([{ $match: match }, { $group: { _id: '$campagne_id', nombre: { $sum: 1 }, quantite: { $sum: '$quantite' } } }]),
    // Intrants consommés par les travaux de la période (valeur des sorties de stock), par campagne.
    OperationAgricoleModel.aggregate([
      { $match: { statut: 'validee', ...sites, ...periode('date_operation', filtres) } },
      { $lookup: { from: 'mouvements_stock', let: { id: '$_id' }, pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$origine_id', '$$id'] }, { $eq: ['$origine_type', 'operation_agricole'] }, { $eq: ['$sens', 'sortie'] }] }, annule_mouvement_id: null } }], as: 'sorties' } },
      { $unwind: '$sorties' },
      { $group: { _id: '$campagne_id', valeur: { $sum: { $add: ['$sorties.valeur', { $ifNull: ['$sorties.valeur_provisoire', 0] }] } } } },
    ]),
    DepenseModel.aggregate([
      { $match: { statut: 'validee', activite: 'production', ...sites, ...periode('date_depense', filtres) } },
      { $group: { _id: '$campagne_id', montant: { $sum: '$montant' } } },
    ]),
  ]);
  const [nomsProduits, nomsSites, nomsCampagnes] = await Promise.all([
    noms(ProduitModel, recoltes.map((r) => r._id.produit_id)),
    noms(SiteProductionModel, recoltes.map((r) => r._id.site_id)),
    noms(CampagneAgricoleModel, [...parCampagne.map((c) => c._id), ...intrants.map((i) => i._id), ...depenses.map((p) => p._id)]),
  ]);
  const campagnes = new Map<string, { recoltes: number; quantite: string; intrants: string; depenses: string }>();
  const ligne = (id: unknown) => {
    const cle = id ? String(id) : '';
    const actuel = campagnes.get(cle) ?? { recoltes: 0, quantite: ZERO, intrants: ZERO, depenses: ZERO };
    campagnes.set(cle, actuel);
    return actuel;
  };
  for (const c of parCampagne) Object.assign(ligne(c._id), { recoltes: c.nombre, quantite: d(c.quantite) });
  for (const i of intrants) ligne(i._id).intrants = d(i.valeur);
  for (const p of depenses) ligne(p._id).depenses = d(p.montant);
  return {
    recoltes: recoltes.map((r) => {
      const superficie = nombre(r.superficie);
      return {
        produit: nomsProduits.get(String(r._id.produit_id)) ?? 'Produit',
        site: r._id.site_id ? (nomsSites.get(String(r._id.site_id)) ?? 'Site') : 'Sans site',
        recoltes: r.nombre,
        quantite: d(r.quantite),
        superficie_ha: d(r.superficie),
        rendement_par_ha: superficie > 0 ? (decimal.diviser(d(r.quantite), d(r.superficie), 0) ?? null) : null,
      };
    }),
    campagnes: [...campagnes.entries()].map(([id, valeur]) => ({
      campagne_id: id || null,
      campagne: id ? (nomsCampagnes.get(id) ?? 'Campagne') : 'Sans campagne',
      ...valeur,
      couts: decimal.additionner(valeur.intrants, valeur.depenses),
    })),
  };
}

async function rapportTransformation(contexte: ContexteSession, filtres: FiltresRapport) {
  if (!contexte.activites.includes('transformation')) throw erreurs.accesRefuse('Votre périmètre n’inclut pas la transformation.');
  const match = { statut: 'validee', ...periode('date_operation', filtres) };
  const [totaux, sorties] = await Promise.all([
    OperationTransformationModel.aggregate([{ $match: match }, { $group: { _id: '$paddy_produit_id', nombre: { $sum: 1 }, paddy: { $sum: '$quantite_paddy' }, incompletes: { $sum: { $cond: ['$repartition_incomplete', 1, 0] } } } }]),
    OperationTransformationModel.aggregate([
      { $match: match },
      { $unwind: '$resultats' },
      { $group: { _id: '$resultats.produit_id', quantite: { $sum: { $ifNull: ['$resultats.quantite_base', '$resultats.quantite'] } }, cout: { $sum: { $ifNull: ['$resultats.part_cout', 0] } } } },
      { $sort: { quantite: -1 } },
    ]),
  ]);
  const nomsProduits = await noms(ProduitModel, [...totaux.map((t) => t._id), ...sorties.map((s) => s._id)]);
  const paddy = totaux.reduce((somme, t) => somme + nombre(t.paddy), 0);
  return {
    operations: totaux.reduce((somme, t) => somme + t.nombre, 0),
    repartitions_incompletes: totaux.reduce((somme, t) => somme + t.incompletes, 0),
    entrees: totaux.map((t) => ({ produit: nomsProduits.get(String(t._id)) ?? 'Produit', operations: t.nombre, quantite: d(t.paddy) })),
    sorties: sorties.map((s) => ({
      produit: nomsProduits.get(String(s._id)) ?? 'Produit',
      quantite: d(s.quantite),
      rendement_pct: paddy > 0 ? Math.round((nombre(s.quantite) / paddy) * 1000) / 10 : null,
      cout: d(s.cout),
    })),
  };
}

/**
 * Résultat de la période : ventes nettes − coût des produits vendus (sorties de vente valorisées, retours
 * déduits) − charges non incorporées au stock (dépenses et prestations hors campagne). Fiable seulement si
 * au moins 95 % des quantités vendues ont un coût connu.
 */
async function rapportResultat(contexte: ContexteSession, filtres: FiltresRapport, peut: (m: CodeModule) => boolean) {
  const ventesActivites = activites(contexte, filtres.activite).filter((a) => a !== 'transformation');
  const toutes = activites(contexte, filtres.activite);
  const ventesPeriode = (await VenteModel.find({ statut: 'validee', activite: { $in: ventesActivites }, ...periode('date_vente', filtres) }, { _id: 1, montant_total: 1, montant_retours: 1 }).lean<{ _id: Types.ObjectId; montant_total: Types.Decimal128; montant_retours: Types.Decimal128 }[]>());
  const chiffre = decimal.additionner(ZERO, ...ventesPeriode.map((v) => decimal.soustraire(d(v.montant_total), d(v.montant_retours))));
  const partInconnue = { $cond: [{ $gt: ['$quantite', 0] }, { $divide: [{ $multiply: ['$quantite_base', { $ifNull: ['$quantite_cout_inconnu', 0] }] }, '$quantite'] }, 0] };
  const partProvisoire = { $cond: [{ $gt: ['$quantite', 0] }, { $divide: [{ $multiply: ['$quantite_base', { $ifNull: ['$quantite_cout_provisoire', 0] }] }, '$quantite'] }, 0] };
  const groupeCout = {
    _id: null,
    valeur: { $sum: { $add: ['$valeur', { $ifNull: ['$valeur_provisoire', 0] }] } },
    provisoire: { $sum: { $ifNull: ['$valeur_provisoire', 0] } },
    base: { $sum: '$quantite_base' },
    inconnue: { $sum: partInconnue },
    base_provisoire: { $sum: partProvisoire },
  };
  const [cout, charges, prestations] = await Promise.all([
    // Coût rattaché à la date de l'opération (vente ou retour), pas à la date de saisie des mouvements :
    // sorties des ventes validées de la période (vente directe ou livraison), entrées des retours validés.
    Promise.all([
      VenteModel.aggregate([
        { $match: { statut: 'validee', activite: { $in: ventesActivites }, ...periode('date_vente', filtres) } },
        {
          $lookup: {
            from: 'mouvements_stock',
            let: { vente: '$_id', livraison: '$livraison_id' },
            pipeline: [
              {
                $match: {
                  annule_mouvement_id: null,
                  sens: 'sortie',
                  $expr: {
                    $or: [
                      { $and: [{ $eq: ['$origine_type', 'vente'] }, { $eq: ['$origine_id', '$$vente'] }] },
                      { $and: [{ $eq: ['$origine_type', 'livraison'] }, { $eq: ['$origine_id', '$$livraison'] }] },
                    ],
                  },
                },
              },
            ],
            as: 'mouvements',
          },
        },
        { $unwind: '$mouvements' },
        { $replaceRoot: { newRoot: '$mouvements' } },
        { $group: groupeCout },
      ]),
      RetourClientModel.aggregate([
        { $match: { statut: 'validee', activite: { $in: ventesActivites }, ...periode('date_retour', filtres) } },
        {
          $lookup: {
            from: 'mouvements_stock',
            let: { retour: '$_id' },
            pipeline: [{ $match: { annule_mouvement_id: null, sens: 'entree', origine_type: 'retour_client', $expr: { $eq: ['$origine_id', '$$retour'] } } }],
            as: 'mouvements',
          },
        },
        { $unwind: '$mouvements' },
        { $replaceRoot: { newRoot: '$mouvements' } },
        { $group: groupeCout },
      ]),
    ]),
    peut('depenses')
      ? DepenseModel.aggregate([{ $match: { statut: 'validee', activite: { $in: toutes }, campagne_id: null, ...periode('date_depense', filtres) } }, { $group: { _id: null, montant: { $sum: '$montant' } } }])
      : Promise.resolve([]),
    peut('achats')
      ? AchatModel.aggregate([
          { $match: { statut: 'validee', activite: { $in: toutes }, campagne_id: null, ...periode('date_achat', filtres) } },
          { $unwind: '$lignes' },
          { $match: { 'lignes.produit_id': null } },
          { $group: { _id: null, montant: { $sum: { $multiply: ['$lignes.quantite', '$lignes.prix_unitaire'] } } } },
        ])
      : Promise.resolve([]),
  ]);
  const sortie = cout[0][0];
  const entree = cout[1][0];
  const coutVentes = decimal.soustraire(d(sortie?.valeur), d(entree?.valeur));
  const baseVendue = nombre(sortie?.base) - nombre(entree?.base);
  const baseInconnue = nombre(sortie?.inconnue) - nombre(entree?.inconnue);
  const baseProvisoire = nombre(sortie?.base_provisoire) - nombre(entree?.base_provisoire);
  const partConnue = baseVendue > 0 ? (baseVendue - baseInconnue) / baseVendue : 1;
  const totalCharges = decimal.additionner(d(charges[0]?.montant), d(prestations[0]?.montant));
  const fiable = partConnue >= SEUIL_FIABILITE && peut('depenses') && peut('achats');
  const marge = decimal.soustraire(chiffre, coutVentes);
  return {
    ventes_nettes: chiffre,
    cout_des_ventes: coutVentes,
    dont_cout_provisoire: decimal.soustraire(d(sortie?.provisoire), d(entree?.provisoire)),
    marge_brute: fiable ? marge : null,
    charges: totalCharges,
    resultat: fiable ? decimal.soustraire(marge, totalCharges) : null,
    fiabilite: {
      fiable,
      part_cout_inconnu: baseVendue > 0 ? Math.round((baseInconnue / baseVendue) * 1000) / 10 : 0,
      part_cout_provisoire: baseVendue > 0 ? Math.round((baseProvisoire / baseVendue) * 1000) / 10 : 0,
      seuil: SEUIL_FIABILITE * 100,
      charges_completes: peut('depenses') && peut('achats'),
    },
  };
}

/** Résultats du site : demandes de devis → commandes → ventes livrées. */
async function rapportSite(filtres: FiltresRapport) {
  const match = { origine: 'site', ...periode('created_at', filtres) };
  const [parStatut, convertis] = await Promise.all([
    DevisModel.aggregate([{ $match: match }, { $group: { _id: '$statut', nombre: { $sum: 1 } } }]),
    DevisModel.find({ ...match, commande_id: { $ne: null } }, { commande_id: 1 }).lean<{ commande_id: Types.ObjectId }[]>(),
  ]);
  const commandes = await CommandeClientModel.find({ _id: { $in: convertis.map((c) => c.commande_id) } }, { montant_total: 1, statut: 1 }).lean<{ _id: Types.ObjectId; montant_total: Types.Decimal128; statut: string }[]>();
  const ventes = await VenteModel.aggregate([{ $match: { statut: 'validee', commande_id: { $in: commandes.map((c) => c._id) } } }, { $group: { _id: null, nombre: { $sum: 1 }, montant: { $sum: '$montant_total' } } }]);
  const demandes = parStatut.reduce((somme, s) => somme + s.nombre, 0);
  return {
    demandes,
    par_statut: parStatut.map((s) => ({ statut: s._id, nombre: s.nombre })),
    commandes: commandes.filter((c) => c.statut !== 'annulee').length,
    montant_commandes: decimal.additionner(ZERO, ...commandes.filter((c) => c.statut !== 'annulee').map((c) => d(c.montant_total))),
    ventes: ventes[0]?.nombre ?? 0,
    montant_ventes: d(ventes[0]?.montant),
    taux_conversion: demandes ? Math.round((commandes.filter((c) => c.statut !== 'annulee').length / demandes) * 1000) / 10 : 0,
  };
}

export const rapportService = {
  /** Rapports accessibles : module « rapports » et module source consultables. */
  typesAutorises(contexte: ContexteSession): TypeRapport[] {
    const peut = (module: CodeModule) => authentificationService.possedePermission(contexte, module, 'consultation');
    if (!peut('rapports')) return [];
    return TYPES_RAPPORT.filter((type) => {
      if (type === 'argent') return ['encaissements', 'reglements_fournisseurs', 'depenses'].some((m) => peut(m as CodeModule));
      if (type === 'creances') return ['ventes', 'achats', 'depenses'].some((m) => peut(m as CodeModule));
      if (type === 'production' && !contexte.activites.includes('production')) return false;
      if (type === 'transformation' && !contexte.activites.includes('transformation')) return false;
      return MODULES_RAPPORT[type].every(peut);
    });
  },

  async lire(contexte: ContexteSession, type: TypeRapport, filtres: FiltresRapport) {
    if (!rapportService.typesAutorises(contexte).includes(type)) throw erreurs.accesRefuse('Vous n’avez pas accès à ce rapport.');
    const peut = (module: CodeModule) => authentificationService.possedePermission(contexte, module, 'consultation');
    const donnees = await (async () => {
      switch (type) {
        case 'ventes':
          return rapportVentes(contexte, filtres);
        case 'achats':
          return rapportAchats(contexte, filtres);
        case 'depenses':
          return rapportDepenses(contexte, filtres);
        case 'argent':
          return rapportArgent(contexte, filtres, peut);
        case 'creances':
          return rapportCreances(contexte, filtres, peut);
        case 'stocks':
          return rapportStocks();
        case 'production':
          return rapportProduction(contexte, filtres);
        case 'transformation':
          return rapportTransformation(contexte, filtres);
        case 'resultat':
          return rapportResultat(contexte, filtres, peut);
        case 'site':
          return rapportSite(filtres);
      }
    })();
    return { type, du: filtres.du, au: filtres.au, activite: filtres.activite ?? null, donnees };
  },
};
