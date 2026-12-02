import { filtreSuiviAchat, type SuiviAchat } from '../../achats/services/achatService.js';
import { Types } from 'mongoose';

import { decimal, depuisDecimal } from '../../../database/decimalMongo.js';
import { authentificationService, type ContexteSession } from '../../authentification/services/authentificationService.js';
import { AchatModel } from '../../achats/models/achatModel.js';
import { AvoirModel } from '../../commercialisation/avoirs/models/avoirModel.js';
import { CommandeClientModel } from '../../commercialisation/commandes-clients/models/commandeClientModel.js';
import { DevisModel } from '../../commercialisation/devis/models/devisModel.js';
import { EncaissementModel } from '../../commercialisation/encaissements/models/encaissementModel.js';
import { DepenseModel } from '../../depenses/models/depenseModel.js';
import { ProductionModel } from '../../production/productions/models/productionModel.js';
import { ProduitModel } from '../../produits/models/produitModel.js';
import { ReglementFournisseurModel } from '../../reglements-fournisseurs/models/reglementFournisseurModel.js';
import type { CodeModule } from '../../roles/services/roleService.js';
import { MessageSiteModel } from '../../site-web/models/siteModels.js';
import { stockService } from '../../stock/services/stockService.js';
import { VenteModel } from '../../ventes/models/venteModel.js';

const ZERO = '0';
const d = (v: unknown) => (v ? (depuisDecimal(v as Types.Decimal128) ?? ZERO) : ZERO);

export interface ElementATraiter {
  code: string;
  libelle: string;
  nombre: number;
  chemin: string;
  parametres?: Record<string, string>;
  ton: 'attention' | 'info';
}

export interface Accueil {
  periode: { debut: Date; fin: Date };
  ventes: { nombre: number; montant: string };
  argent_recu: string;
  argent_depense: string;
  reste_a_recevoir: string;
  reste_a_payer: string;
  a_traiter: ElementATraiter[];
}

function moisCourant(): { debut: Date; fin: Date } {
  const maintenant = new Date();
  const debut = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), 1));
  const fin = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() + 1, 1) - 1);
  return { debut, fin };
}

/** Activités de la session, avec les opérations générales (sans activité) si le droit est accordé. */
function activitesVisibles(contexte: ContexteSession): (string | null)[] {
  return contexte.perimetre_general ? [...contexte.activites, null] : [...contexte.activites];
}

async function sommer(modele: { aggregate: (pipeline: object[]) => Promise<{ total?: Types.Decimal128 }[]> }, pipeline: object[]): Promise<string> {
  const [resultat] = await modele.aggregate(pipeline);
  return decimal.normaliser(d(resultat?.total));
}

/**
 * Accueil (CDC §09) : vue globale de l'entreprise dans le périmètre de l'utilisateur, sans confondre
 * ventes (chiffre d'affaires), argent reçu et argent dépensé (mouvements réels), et sommes restant dues.
 * Chaque bloc n'apparaît que si l'utilisateur peut consulter le module concerné.
 */
export const accueilService = {
  async lire(contexte: ContexteSession): Promise<Accueil> {
    const peut = (module: CodeModule) => authentificationService.possedePermission(contexte, module, 'consultation');
    const { debut, fin } = moisCourant();
    const activites = activitesVisibles(contexte);
    const ventesActivites = contexte.activites.filter((a) => a !== 'transformation');
    const commercial = contexte.activites.includes('commercialisation');

    const [ventes, argentRecu, reglements, depensesPayees, rembourse, resteRecevoir, resteAchats, resteDepenses] = await Promise.all([
      peut('ventes')
        ? VenteModel.aggregate<{ nombre: number; total: Types.Decimal128 }>([
            { $match: { statut: 'validee', activite: { $in: ventesActivites }, date_vente: { $gte: debut, $lte: fin } } },
            { $group: { _id: null, nombre: { $sum: 1 }, total: { $sum: '$montant_total' } } },
          ])
        : Promise.resolve([]),
      peut('encaissements')
        ? sommer(EncaissementModel as never, [
            { $match: { statut: 'validee', activite: { $in: ventesActivites }, date_paiement: { $gte: debut, $lte: fin } } },
            { $group: { _id: null, total: { $sum: '$montant' } } },
          ])
        : Promise.resolve(ZERO),
      peut('reglements_fournisseurs')
        ? sommer(ReglementFournisseurModel as never, [
            { $match: { statut: 'validee', activite: { $in: activites }, date_paiement: { $gte: debut, $lte: fin } } },
            { $group: { _id: null, total: { $sum: '$montant' } } },
          ])
        : Promise.resolve(ZERO),
      peut('depenses')
        ? sommer(DepenseModel as never, [
            { $match: { statut: 'validee', activite: { $in: activites } } },
            { $unwind: '$paiements' },
            { $match: { 'paiements.annule_at': null, 'paiements.date': { $gte: debut, $lte: fin } } },
            { $group: { _id: null, total: { $sum: '$paiements.montant' } } },
          ])
        : Promise.resolve(ZERO),
      peut('avoirs')
        ? sommer(AvoirModel as never, [
            { $unwind: '$remboursements' },
            { $match: { 'remboursements.annulee': false, 'remboursements.date': { $gte: debut, $lte: fin } } },
            { $group: { _id: null, total: { $sum: '$remboursements.montant' } } },
          ])
        : Promise.resolve(ZERO),
      peut('ventes')
        ? sommer(VenteModel as never, [
            { $match: { statut: 'validee', activite: { $in: ventesActivites } } },
            {
              $project: {
                solde: {
                  $subtract: [
                    { $add: ['$montant_total', { $ifNull: ['$montant_avoirs_emis', 0] }] },
                    { $add: ['$montant_encaisse', '$montant_retours'] },
                  ],
                },
              },
            },
            { $match: { solde: { $gt: 0 } } },
            { $group: { _id: null, total: { $sum: '$solde' } } },
          ])
        : Promise.resolve(ZERO),
      peut('achats')
        ? sommer(AchatModel as never, [
            { $match: { statut: 'validee', activite: { $in: activites } } },
            // Même solde que la fiche achat : total + récupéré − (réglé + retours + avoirs utilisés).
            {
              $project: {
                solde: {
                  $subtract: [
                    { $add: ['$montant_total', { $ifNull: ['$montant_recupere', 0] }] },
                    { $add: ['$montant_regle', { $ifNull: ['$montant_retours', 0] }, { $ifNull: ['$montant_avoirs_utilises', 0] }] },
                  ],
                },
              },
            },
            { $match: { solde: { $gt: 0 } } },
            { $group: { _id: null, total: { $sum: '$solde' } } },
          ])
        : Promise.resolve(ZERO),
      peut('depenses')
        ? sommer(DepenseModel as never, [
            { $match: { statut: 'validee', activite: { $in: activites }, montant_paye: { $exists: true, $ne: null } } },
            { $project: { solde: { $subtract: ['$montant', '$montant_paye'] } } },
            { $match: { solde: { $gt: 0 } } },
            { $group: { _id: null, total: { $sum: '$solde' } } },
          ])
        : Promise.resolve(ZERO),
    ]);

    const aTraiter = await accueilService.aTraiter(contexte, { peut, activites, commercial, ventesActivites });
    return {
      periode: { debut, fin },
      ventes: { nombre: ventes[0]?.nombre ?? 0, montant: decimal.normaliser(d(ventes[0]?.total)) },
      argent_recu: argentRecu,
      argent_depense: decimal.additionner(reglements, depensesPayees, rembourse),
      reste_a_recevoir: resteRecevoir,
      reste_a_payer: decimal.additionner(resteAchats, resteDepenses),
      a_traiter: aTraiter,
    };
  },

  async aTraiter(
    contexte: ContexteSession,
    o: { peut: (module: CodeModule) => boolean; activites: (string | null)[]; commercial: boolean; ventesActivites: string[] },
  ): Promise<ElementATraiter[]> {
    const maintenant = new Date();
    const elements: ElementATraiter[] = [];
    const ajouter = (element: ElementATraiter) => {
      if (element.nombre > 0) elements.push(element);
    };
    const filtreSites = contexte.site_ids.length ? { site_id: { $in: [...contexte.site_ids.map((id) => new Types.ObjectId(id)), ...(contexte.perimetre_general ? [null] : [])] } } : {};

    const taches: Promise<void>[] = [];
    if (o.commercial && o.peut('devis')) {
      taches.push(DevisModel.countDocuments({ statut: 'nouvelle' }).then((n) => ajouter({ code: 'devis_nouveaux', libelle: 'demande(s) de devis à traiter', nombre: n, chemin: 'devis', parametres: { statut: 'nouvelle' }, ton: 'attention' })));
      taches.push(DevisModel.countDocuments({ statut: 'accepte' }).then((n) => ajouter({ code: 'devis_acceptes', libelle: 'devis accepté(s) à transformer en commande', nombre: n, chemin: 'devis', parametres: { statut: 'accepte' }, ton: 'info' })));
    }
    if (o.commercial && o.peut('commandes_clients')) {
      const ouvertes = ['en_cours', 'en_expedition', 'partiellement_livree'];
      taches.push(CommandeClientModel.countDocuments({ statut: { $in: ouvertes } }).then((n) => ajouter({ code: 'commandes_a_livrer', libelle: 'commande(s) à livrer', nombre: n, chemin: 'commandes-clients', parametres: { ouvertes: 'true' }, ton: 'info' })));
      taches.push(
        CommandeClientModel.countDocuments({ statut: { $in: ouvertes }, date_livraison_prevue: { $ne: null, $lte: maintenant } }).then((n) =>
          ajouter({ code: 'livraisons_en_retard', libelle: 'livraison(s) prévue(s) aujourd’hui ou en retard', nombre: n, chemin: 'commandes-clients', parametres: { ouvertes: 'true' }, ton: 'attention' }),
        ),
      );
    }
    if (o.peut('ventes')) {
      taches.push(VenteModel.countDocuments({ statut: 'brouillon', activite: { $in: o.ventesActivites } }).then((n) => ajouter({ code: 'ventes_brouillon', libelle: 'vente(s) en brouillon', nombre: n, chemin: 'ventes', parametres: { statut: 'brouillon' }, ton: 'info' })));
    }
    if (o.peut('achats')) {
      const achatsVisibles = { activite: { $in: o.activites }, ...filtreSites };
      const suivis: [SuiviAchat, string, string, 'info' | 'attention'][] = [
        ['a_recevoir', 'achats_a_recevoir', 'achat(s) avec des marchandises attendues', 'info'],
        ['reception_en_retard', 'receptions_en_retard', 'réception(s) prévue(s) dépassée(s)', 'attention'],
        ['paiement_en_retard', 'paiements_fournisseurs_en_retard', 'paiement(s) fournisseur prévu(s) dépassé(s)', 'attention'],
      ];
      for (const [suivi, code, libelle, ton] of suivis) {
        taches.push(
          AchatModel.countDocuments({ ...achatsVisibles, ...filtreSuiviAchat(suivi, maintenant) }).then((n) => ajouter({ code, libelle, nombre: n, chemin: 'achats', parametres: { suivi }, ton })),
        );
      }
      taches.push(AchatModel.countDocuments({ statut: 'brouillon', activite: { $in: o.activites }, ...filtreSites }).then((n) => ajouter({ code: 'achats_brouillon', libelle: 'achat(s) en brouillon', nombre: n, chemin: 'achats', parametres: { statut: 'brouillon' }, ton: 'info' })));
    }
    if (o.peut('depenses')) {
      taches.push(DepenseModel.countDocuments({ statut: 'brouillon', activite: { $in: o.activites } }).then((n) => ajouter({ code: 'depenses_brouillon', libelle: 'dépense(s) en brouillon', nombre: n, chemin: 'depenses', parametres: { statut: 'brouillon' }, ton: 'info' })));
    }
    if (contexte.activites.includes('production') && o.peut('productions')) {
      taches.push(
        ProductionModel.countDocuments({ statut: 'validee', $or: [{ campagne_id: null }, { site_id: null }, { superficie_recoltee_ha: null }] }).then((n) =>
          ajouter({ code: 'recoltes_a_completer', libelle: 'récolte(s) à rattacher ou compléter', nombre: n, chemin: 'productions', ton: 'info' }),
        ),
      );
    }
    if (o.peut('stock') && o.peut('produits')) {
      taches.push(
        (async () => {
          const produits = await ProduitModel.find({ actif: true, seuil_alerte: { $ne: null } }, { _id: 1, seuil_alerte: 1 }).lean<{ _id: Types.ObjectId; seuil_alerte: Types.Decimal128 }[]>();
          if (!produits.length) return;
          const totaux = await stockService.totauxProduits(produits.map((p) => String(p._id)));
          const bas = produits.filter((p) => decimal.comparer(totaux.get(String(p._id))?.libre_base ?? ZERO, d(p.seuil_alerte)) < 0).length;
          ajouter({ code: 'stocks_bas', libelle: 'produit(s) sous le seuil d’alerte', nombre: bas, chemin: 'stock', parametres: { sous_seuil: 'true' }, ton: 'attention' });
        })(),
      );
    }
    if (contexte.perimetre_general && o.peut('messages_site')) {
      taches.push(MessageSiteModel.countDocuments({ statut: 'nouveau' }).then((n) => ajouter({ code: 'messages_site', libelle: 'message(s) du site à lire', nombre: n, chemin: 'messages-site', ton: 'attention' })));
    }
    await Promise.all(taches);
    const ordre = (e: ElementATraiter) => (e.ton === 'attention' ? 0 : 1);
    return elements.sort((a, b) => ordre(a) - ordre(b));
  },
};
