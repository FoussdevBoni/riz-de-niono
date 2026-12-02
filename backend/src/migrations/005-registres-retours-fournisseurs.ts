import { verifierBaseInscriptible } from '../database/gardeFouBases.js';
import type { ContexteMigration, Migration } from '../database/migrations/executeurMigrations.js';
import { decimal, versDecimal } from '../database/decimalMongo.js';
import type { DocumentAchat } from '../modules/achats/models/achatModel.js';

type UtilisationHistorique = NonNullable<DocumentAchat['avoirs_utilises']>[number] & {
  achat_id: DocumentAchat['_id'];
  annulee: boolean;
};

const montant = (valeur: { toString(): string } | null | undefined) => valeur?.toString() ?? '0';

async function reprendre({ db, simulation }: ContexteMigration, verifier = false) {
  verifierBaseInscriptible(db.databaseName);
  const achats = db.collection<DocumentAchat>('achats');
  const avoirs = db.collection('avoirs');
  const paiements = db.collection('paiements');
  const rapport = { avoirs: 0, remboursements: 0, insertions: 0 };

  for await (const achat of achats.find({ 'retours.0': { $exists: true } })) {
    for (const retour of achat.retours ?? []) {
      const origine = { type: 'retour_fournisseur', id: retour.retour_id };
      const tiers = { type: 'fournisseur', id: achat.fournisseur_id };
      const principal = {
        tiers,
        cle_idempotence: null,
        created_at: retour.date,
        updated_at: retour.date,
        created_by_id: null,
        motif_annulation: retour.motif_annulation ?? null,
        migre_de: { collection: 'achats', id: achat._id, retour_id: retour.retour_id },
      };
      if (retour.traitement === 'avoir' && decimal.comparer(montant(retour.avoir), '0') > 0) {
        const utilisations: UtilisationHistorique[] = [];
        for await (const cible of achats.find({ avoirs_utilises: { $elemMatch: {
          achat_source_id: achat._id, retour_id: retour.retour_id,
        } } })) {
          if (!cible.fournisseur_id.equals(achat.fournisseur_id)) throw new Error(`Fournisseur incompatible pour le retour ${retour.retour_id}`);
          for (const utilisation of cible.avoirs_utilises ?? []) {
            if (utilisation.achat_source_id.equals(achat._id) && utilisation.retour_id.equals(retour.retour_id)) {
              utilisations.push({ ...utilisation, achat_id: cible._id, annulee: Boolean(utilisation.annule_at) });
            }
          }
        }
        const utilise = decimal.additionner(...utilisations.filter((u) => !u.annulee).map((u) => montant(u.montant)));
        const solde = decimal.soustraire(montant(retour.avoir), utilise);
        if (decimal.comparer(utilise, montant(retour.avoir_utilise)) !== 0 || decimal.comparer(solde, '0') < 0) {
          throw new Error(`Solde historique incohérent pour le retour ${retour.retour_id}`);
        }
        const document = {
          ...principal, origine, fournisseur_id: achat.fournisseur_id, achat_id: achat._id,
          reference: `AVF-H-${retour.retour_id}`, motif: retour.motif, date: retour.date, annulee_at: retour.annule_at ?? null,
          montant_initial: retour.avoir, montant_utilise: versDecimal(utilise), montant_rembourse: versDecimal('0'),
          utilisations, remboursements: [], statut: retour.annule ? 'annule' : solde === '0' ? 'solde' : 'actif',
        };
        const filtre = { _id: retour.retour_id, 'origine.type': origine.type, 'origine.id': origine.id };
        if (verifier) {
          const enregistre = await avoirs.findOne(filtre);
          if (!enregistre || decimal.comparer(montant(enregistre.montant_initial), montant(retour.avoir)) !== 0 ||
              decimal.comparer(montant(enregistre.montant_utilise), utilise) !== 0 || enregistre.statut !== document.statut ||
              enregistre.utilisations.length !== utilisations.length) throw new Error(`Avoir non repris : ${retour.retour_id}`);
          const lignes = new Map<string, UtilisationHistorique>(enregistre.utilisations.map((u: UtilisationHistorique) => [String(u.utilisation_id), u]));
          for (const utilisation of utilisations) {
            const reprise = lignes.get(String(utilisation.utilisation_id));
            if (!reprise || String(reprise.achat_id) !== String(utilisation.achat_id) ||
                decimal.comparer(montant(reprise.montant), montant(utilisation.montant)) !== 0 ||
                reprise.annulee !== utilisation.annulee) throw new Error(`Utilisation non reprise : ${utilisation.utilisation_id}`);
          }
        } else if (!simulation) {
          const resultat = await avoirs.updateOne(filtre, { $setOnInsert: document }, { upsert: true });
          rapport.insertions += resultat.upsertedCount;
        }
        rapport.avoirs += 1;
      }
      if (retour.traitement === 'remboursement' && retour.remboursement) {
        const remboursement = retour.remboursement;
        const document = {
          ...principal, reference: `PAI-H-${retour.retour_id}`, sens: 'entree', nature: 'remboursement_fournisseur',
          contexte: { achat_id: achat._id, retour_id: retour.retour_id }, activite: achat.activite, site_id: achat.site_id,
          montant: remboursement.montant, montant_affecte: versDecimal('0'), mode: remboursement.mode,
          date_paiement: remboursement.date, annule_at: retour.annule_at ?? null, statut: retour.annule ? 'annule' : 'valide',
        };
        const filtre = { _id: retour.retour_id, nature: document.nature, 'contexte.retour_id': retour.retour_id };
        if (verifier) {
          const enregistre = await paiements.findOne(filtre);
          if (!enregistre || decimal.comparer(montant(enregistre.montant), montant(remboursement.montant)) !== 0 ||
              enregistre.mode !== remboursement.mode || enregistre.statut !== document.statut) {
            throw new Error(`Remboursement non repris : ${retour.retour_id}`);
          }
        } else if (!simulation) {
          const resultat = await paiements.updateOne(filtre, { $setOnInsert: document }, { upsert: true });
          rapport.insertions += resultat.upsertedCount;
        }
        rapport.remboursements += 1;
      }
    }
  }
  return rapport;
}

export const migration005: Migration = {
  identifiant: '005-registres-retours-fournisseurs',
  description: 'Reprendre les avoirs et remboursements fournisseurs historiques',
  appliquer: (contexte) => reprendre(contexte),
  async verifierApres(contexte) { await reprendre(contexte, true); },
};
