import { Types } from 'mongoose';

import { echapperRegex, normaliserNom, normaliserTelephone } from '../../../database/tiers.js';
import { authentificationService, type ContexteSession } from '../../authentification/services/authentificationService.js';
import { AchatModel } from '../../achats/models/achatModel.js';
import { ClientModel } from '../../commercialisation/clients/models/clientModel.js';
import { CommandeClientModel } from '../../commercialisation/commandes-clients/models/commandeClientModel.js';
import { DevisModel } from '../../commercialisation/devis/models/devisModel.js';
import { LivraisonModel } from '../../commercialisation/livraisons/models/livraisonModel.js';
import { FournisseurModel } from '../../fournisseurs/models/fournisseurModel.js';
import { ProduitModel } from '../../produits/models/produitModel.js';
import type { CodeModule } from '../../roles/services/roleService.js';
import { VenteModel } from '../../ventes/models/venteModel.js';

export interface ResultatRecherche {
  type: string;
  libelle: string;
  detail?: string;
  /** Adresse dans l'interface de gestion. */
  lien: string;
}

/**
 * Recherche globale (docs/v2/08 §5) : clients, fournisseurs, produits, devis, commandes, livraisons,
 * ventes et achats, par nom, téléphone normalisé, e-mail ou référence. Chaque catégorie respecte la
 * permission et le périmètre (activité, sites, opérations générales) de l'utilisateur.
 */
export const rechercheService = {
  async rechercher(contexte: ContexteSession, texte: string): Promise<ResultatRecherche[]> {
    const q = texte.trim();
    if (q.length < 2) return [];
    const peut = (module: CodeModule) => authentificationService.possedePermission(contexte, module, 'consultation');
    const activites = contexte.activites;
    const commercial = activites.includes('commercialisation');
    const vend = activites.some((a) => a === 'commercialisation' || a === 'production');
    const motif = new RegExp(echapperRegex(q), 'i');
    const motifNormalise = new RegExp(echapperRegex(normaliserNom(q)), 'i');
    const telephone = normaliserTelephone(q);
    const chiffres = q.replace(/\D/g, '');
    const filtreTiers = {
      $or: [
        { nom: motif },
        { nom_normalise: motifNormalise },
        { entreprise: motif },
        { email: motif },
        ...(telephone ? [{ telephone_normalise: telephone }] : chiffres.length >= 4 ? [{ telephone_normalise: new RegExp(chiffres) }] : []),
      ],
    };
    const activitesVisibles = contexte.perimetre_general ? [...activites, null] : activites;
    const sites = contexte.site_ids.length ? { site_id: { $in: [...contexte.site_ids.map((s) => new Types.ObjectId(s)), ...(contexte.perimetre_general ? [null] : [])] } } : {};

    const [clients, fournisseurs, produits, devis, commandes, livraisons, ventes] = await Promise.all([
      vend && peut('clients') ? ClientModel.find(filtreTiers, { nom: 1, entreprise: 1, telephone: 1 }).sort({ nom: 1 }).limit(8).lean() : [],
      peut('fournisseurs') ? FournisseurModel.find(filtreTiers, { nom: 1, telephone: 1 }).sort({ nom: 1 }).limit(8).lean() : [],
      peut('produits') ? ProduitModel.find({ activites: { $in: activites }, $or: [{ nom: motif }, { code: motif }] }, { nom: 1, code: 1 }).sort({ nom: 1 }).limit(8).lean() : [],
      commercial && peut('devis')
        ? DevisModel.find({ $or: [{ reference: motif }, { 'demandeur.nom': motif }, { 'demandeur.entreprise': motif }, ...(telephone ? [{ 'demandeur.telephone_normalise': telephone }] : [])] }, { reference: 1, 'demandeur.nom': 1, statut: 1 })
            .sort({ created_at: -1 })
            .limit(8)
            .lean()
        : [],
      commercial && peut('commandes_clients') ? CommandeClientModel.find({ reference: motif }, { reference: 1, statut: 1 }).sort({ created_at: -1 }).limit(8).lean() : [],
      commercial && peut('commandes_clients') ? LivraisonModel.find({ reference: motif }, { reference: 1, commande_id: 1 }).sort({ created_at: -1 }).limit(8).lean() : [],
      vend && peut('ventes') ? VenteModel.find({ activite: { $in: activites }, reference: motif }, { reference: 1 }).sort({ created_at: -1 }).limit(8).lean() : [],
    ]);
    const achats =
      peut('achats') && (fournisseurs.length || Types.ObjectId.isValid(q))
        ? await AchatModel.find(
            {
              activite: { $in: activitesVisibles },
              ...sites,
              $or: [{ fournisseur_id: { $in: fournisseurs.map(({ _id }) => _id) } }, ...(Types.ObjectId.isValid(q) ? [{ _id: new Types.ObjectId(q) }] : [])],
            },
            { date_achat: 1, fournisseur_id: 1 },
          )
            .sort({ date_achat: -1 })
            .limit(8)
            .lean()
        : [];
    const nomsFournisseurs = new Map(fournisseurs.map(({ _id, nom }) => [String(_id), nom]));
    return [
      ...clients.map((c) => ({ type: 'Client', libelle: c.entreprise || c.nom, detail: c.telephone ?? undefined, lien: `/ventes/clients/${c._id}` })),
      ...fournisseurs.map((f) => ({ type: 'Fournisseur', libelle: f.nom, detail: f.telephone ?? undefined, lien: `/achats/fournisseurs/${f._id}` })),
      ...produits.map((p) => ({ type: 'Produit', libelle: p.nom, detail: p.code, lien: `/stock/produits/${p._id}` })),
      ...devis.map((d) => ({ type: 'Devis', libelle: d.reference, detail: d.demandeur?.nom, lien: `/ventes/devis/${d._id}` })),
      ...commandes.map((c) => ({ type: 'Commande', libelle: c.reference ?? '', lien: `/ventes/commandes/${c._id}` })),
      ...livraisons.map((l) => ({ type: 'Livraison', libelle: l.reference, lien: `/ventes/commandes/${l.commande_id}` })),
      ...ventes.map((v) => ({ type: 'Vente', libelle: v.reference ?? '', lien: `/ventes/${v._id}` })),
      ...achats.map((a) => ({
        type: 'Achat',
        libelle: nomsFournisseurs.get(String(a.fournisseur_id)) ?? 'Achat',
        detail: a.date_achat.toISOString().slice(0, 10),
        lien: `/achats/${a._id}`,
      })),
    ];
  },
};
