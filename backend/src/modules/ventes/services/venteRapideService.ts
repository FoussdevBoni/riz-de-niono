import { decimal } from '../../../database/decimalMongo.js';
import { executerTransaction } from '../../../database/transactionMongo.js';
import { erreurs } from '../../../http/erreurs/erreurApplication.js';
import { authentificationService, type ContexteSession } from '../../authentification/services/authentificationService.js';
import { avoirService } from '../../commercialisation/avoirs/services/avoirService.js';
import { clientService } from '../../commercialisation/clients/services/clientService.js';
import { encaissementService, type ModeEncaissement } from '../../commercialisation/encaissements/services/encaissementService.js';
import { conditionnementService } from '../../conditionnements/services/conditionnementService.js';
import { formatProduitService } from '../../produits/services/formatProduitService.js';
import { venteService, type LigneVenteSaisie, type VentePublique } from './venteService.js';
import type { ActiviteVente } from '../schemas/venteSchema.js';

export interface DemandeVenteRapide {
  client_id?: string | null;
  nouveau_client?: { nom: string; telephone?: string | null; email?: string | null } | null;
  activite: ActiviteVente;
  date_vente: Date;
  lignes: (LigneVenteSaisie & { mise_en_sacs?: { source_format_id?: string | null; perte_base?: string; motif_perte?: string | null } | null })[];
  paiement?: { montant: string; mode: ModeEncaissement; reference?: string | null } | null;
  avoir?: { avoir_id: string; montant: string } | null;
  cle_idempotence?: string | null;
}

/**
 * « Une saisie pour une vente » (CDC §03, docs/v2/06 §6) : client choisi ou créé, lignes par format,
 * mise en sacs réellement effectuée, paiement total ou partiel et utilisation d'un avoir,
 * dans une seule transaction. Chaque partie exige son droit (docs/v2/05 §8).
 */
export const venteRapideService = {
  async enregistrer(contexte: ContexteSession, demande: DemandeVenteRapide): Promise<VentePublique> {
    const peut = (module: Parameters<typeof authentificationService.possedePermission>[1], action: Parameters<typeof authentificationService.possedePermission>[2]) =>
      authentificationService.possedePermission(contexte, module, action);
    if (!peut('ventes', 'saisie') || !peut('ventes', 'validation')) throw erreurs.accesRefuse('Vous ne pouvez pas enregistrer de vente validée.');
    if (demande.paiement && (!peut('encaissements', 'saisie') || !peut('encaissements', 'validation'))) throw erreurs.accesRefuse('Vous ne pouvez pas recevoir de paiement.');
    if (demande.avoir && !peut('avoirs', 'saisie')) throw erreurs.accesRefuse('Vous ne pouvez pas utiliser d’avoir.');
    if (demande.nouveau_client && !peut('clients', 'saisie')) throw erreurs.accesRefuse('Vous ne pouvez pas créer de client.');
    if (demande.lignes.some((l) => l.mise_en_sacs) && !peut('conditionnements', 'saisie')) throw erreurs.accesRefuse('Vous ne pouvez pas mettre en sacs.');
    if (!demande.client_id && !demande.nouveau_client?.nom) throw erreurs.donneesInvalides('Choisir ou créer le client.', { champ: 'client_id' });
    if (demande.cle_idempotence) {
      const existante = await venteService.trouverParCle(demande.cle_idempotence);
      if (existante) return venteService.consulter(contexte, existante);
    }
    if (demande.client_id) await clientService.verifierClientAttribuable(demande.client_id);
    const tarifees = await venteService.preparerLignes(demande.activite, demande.lignes);
    const total = decimal.additionner('0', ...tarifees.map((l) => decimal.multiplier(l.quantite, l.prix_unitaire)));
    const paye = decimal.additionner(demande.paiement?.montant ?? '0', demande.avoir?.montant ?? '0');
    if (decimal.comparer(paye, total) > 0) throw erreurs.donneesInvalides('Le montant reçu dépasse le total de la vente.', { champ: 'paiement.montant' });

    const id = await executerTransaction(async (session) => {
      let clientId = demande.client_id ?? null;
      if (!clientId) clientId = (await clientService.creer(contexte, { nom: demande.nouveau_client!.nom, telephone: demande.nouveau_client!.telephone ?? null, email: demande.nouveau_client!.email ?? null }, session))._id;
      // Mise en sacs réellement effectuée pour la vente : du vrac (ou d'un autre format) vers le format vendu.
      for (const [index, ligne] of demande.lignes.entries()) {
        if (!ligne.mise_en_sacs) continue;
        const cible = await formatProduitService.lirePourProduit(ligne.produit_id, tarifees[index]!.format_id ?? null, session, `lignes[${index}].format_id`);
        const source = ligne.mise_en_sacs.source_format_id
          ? await formatProduitService.lirePourProduit(ligne.produit_id, ligne.mise_en_sacs.source_format_id, session)
          : await formatProduitService.lireVrac(ligne.produit_id, session);
        if (!source) throw erreurs.donneesInvalides('Ce produit n’a pas de vrac à mettre en sacs.', { champ: `lignes[${index}].mise_en_sacs` });
        const perte = ligne.mise_en_sacs.perte_base ?? '0';
        const baseObtenue = decimal.multiplier(ligne.quantite, cible.contenance);
        const quantiteSource = decimal.diviser(decimal.additionner(baseObtenue, perte), source.contenance, 4)!;
        await conditionnementService.enregistrer(
          contexte,
          {
            produit_id: ligne.produit_id,
            source: { format_id: source._id, quantite: quantiteSource },
            destinations: [{ format_id: cible._id, quantite: ligne.quantite }],
            perte_base: perte,
            motif_perte: ligne.mise_en_sacs.motif_perte ?? null,
            note: 'Mise en sacs pour une vente',
          },
          session,
        );
      }
      const venteId = await venteService.creerValideeDansTransaction(
        contexte,
        { client_id: clientId, activite: demande.activite, date_vente: demande.date_vente, lignes: tarifees, cle_idempotence: demande.cle_idempotence ?? null },
        session,
      );
      if (demande.avoir && decimal.comparer(demande.avoir.montant, '0') > 0) {
        await avoirService.utiliser(contexte, demande.avoir.avoir_id, venteId, demande.avoir.montant, session);
      }
      if (demande.paiement && decimal.comparer(demande.paiement.montant, '0') > 0) {
        await encaissementService.creer(
          contexte,
          { vente_id: venteId, date_paiement: demande.date_vente, montant: demande.paiement.montant, mode: demande.paiement.mode, reference: demande.paiement.reference ?? null },
          { valider: true, session },
        );
      }
      return venteId;
    });
    return venteService.consulter(contexte, id);
  },
};
