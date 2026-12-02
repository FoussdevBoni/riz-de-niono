import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Download, HandCoins, Package, Scale, ShoppingCart, Sprout, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { Alerte } from '../../components/Alerte';
import { BlocRequete } from '../../components/BlocRequete';
import { CarteIndicateur } from '../../components/CarteIndicateur';
import { ChampFormulaire } from '../../components/ChampFormulaire';
import { EnTetePage } from '../../components/EnTetePage';
import { EtatVide } from '../../components/EtatVide';
import { FiltreActivite } from '../../components/FiltreActivite';
import { GraphiqueBarres } from '../../components/graphiques/GraphiqueBarres';
import { useRequete } from '../../hooks/useRequete';
import { LIBELLES_ACTIVITES } from '../../modules/produits/utils/libellesProduits';
import { rapportService, type TypeRapport } from '../../modules/rapports/services/rapportService';
import { LIBELLES_MODES } from '../../modules/reglements-fournisseurs/utils/libellesReglements';
import { formaterDate, formaterMontant, formaterNombre } from '../../utils/formatage';

const LIBELLES_RAPPORTS: Record<TypeRapport, string> = {
  ventes: 'Ventes',
  achats: 'Achats',
  depenses: 'Dépenses',
  argent: 'Argent reçu et dépensé',
  creances: 'À recevoir et à payer',
  stocks: 'Stock',
  production: 'Production',
  transformation: 'Transformation',
  resultat: 'Résultat',
  site: 'Site web',
};

/** Rapports qui ne dépendent pas de la période (situation à date). */
const A_DATE: TypeRapport[] = ['creances', 'stocks'];

const LIBELLES_STATUTS_DEVIS: Record<string, string> = {
  nouvelle: 'Nouvelles',
  en_traitement: 'En traitement',
  envoye: 'Devis envoyé',
  accepte: 'Acceptés',
  refuse: 'Refusés',
  expire: 'Expirés',
  converti: 'Devenus commandes',
  abandonne: 'Abandonnées',
};

const aujourdHui = () => new Date().toISOString().slice(0, 10);
const debutMois = (decalage = 0) => {
  const date = new Date();
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + decalage, 1)).toISOString().slice(0, 10);
};
const finMois = (decalage: number) => {
  const date = new Date();
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + decalage + 1, 0)).toISOString().slice(0, 10);
};
const PERIODES = [
  { code: 'mois', libelle: 'Ce mois', du: () => debutMois(), au: aujourdHui },
  { code: 'mois_dernier', libelle: 'Mois dernier', du: () => debutMois(-1), au: () => finMois(-1) },
  { code: 'annee', libelle: 'Cette année', du: () => `${new Date().getUTCFullYear()}-01-01`, au: aujourdHui },
];

const montant = (valeur: string | null | undefined) => formaterMontant(valeur ?? '0');
const mode = (code: string) => LIBELLES_MODES[code as keyof typeof LIBELLES_MODES] ?? (code === 'non_renseigne' ? 'Non renseigné' : code);
const activite = (code: string | null) => (code ? (LIBELLES_ACTIVITES[code as keyof typeof LIBELLES_ACTIVITES] ?? code) : 'Opérations générales');
const mois = (cle: string) => new Date(`${cle}-01T00:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Export CSV (séparateur « ; » et BOM pour Excel en français) des lignes affichées. */
function exporterCsv(nom: string, entetes: string[], lignes: (string | number | null)[][]) {
  const cellule = (valeur: string | number | null) => {
    const texte = valeur === null ? '' : String(valeur);
    return /[";\n]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
  };
  const contenu = '﻿' + [entetes, ...lignes].map((ligne) => ligne.map(cellule).join(';')).join('\r\n');
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(new Blob([contenu], { type: 'text/csv;charset=utf-8' }));
  lien.download = `${nom}.csv`;
  lien.click();
  URL.revokeObjectURL(lien.href);
}

/** Tableau d'un rapport, exportable tel qu'affiché. */
function TableauRapport({ titre, nom, colonnes, lignes, vide = 'Aucune donnée sur la période.' }: { titre: string; nom: string; colonnes: { libelle: string; nombre?: boolean }[]; lignes: { cle: string; cellules: (string | number | null)[]; affichage?: ReactNode[] }[]; vide?: string }) {
  return (
    <section className="panneau">
      <div className="panneau__entete">
        <h2 className="panneau__titre">{titre}</h2>
        {lignes.length > 0 && (
          <button
            type="button"
            className="bouton bouton--secondaire bouton--petit"
            onClick={() =>
              exporterCsv(
                nom,
                colonnes.map((c) => c.libelle),
                lignes.map((l) => l.cellules),
              )
            }
          >
            <Download size={15} aria-hidden="true" /> Exporter
          </button>
        )}
      </div>
      {lignes.length ? (
        <div className="tableau-defilant">
          <table className="tableau">
            <thead>
              <tr>
                {colonnes.map((colonne) => (
                  <th key={colonne.libelle} scope="col" className={colonne.nombre ? 'nombre' : undefined}>
                    {colonne.libelle}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lignes.map((ligne) => (
                <tr key={ligne.cle}>
                  {(ligne.affichage ?? ligne.cellules).map((cellule, index) => (
                    <td key={index} className={colonnes[index]?.nombre ? 'nombre' : undefined}>
                      {cellule ?? '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="texte-doux">{vide}</p>
      )}
    </section>
  );
}

function Evolution({ titre, points }: { titre: string; points: { mois: string; montant: string }[] }) {
  if (points.length < 2) return null;
  return (
    <section className="panneau">
      <h2 className="panneau__titre">{titre}</h2>
      <GraphiqueBarres titre={titre} barres={points.map((p) => ({ cle: p.mois, libelle: mois(p.mois), valeur: Number(p.montant), texte: montant(p.montant) }))} />
    </section>
  );
}

/* eslint-disable @typescript-eslint/no-explicit-any -- les données de rapport sont typées par le serveur, affichées telles quelles. */
function Ventes({ d }: { d: any }) {
  return (
    <>
      <div className="grille-indicateurs">
        <CarteIndicateur libelle="Ventes" valeur={montant(d.montant)} precision={`${d.nombre} vente(s)`} icone={ShoppingCart} ton="accent" />
        <CarteIndicateur libelle="Retours" valeur={montant(d.retours)} />
        <CarteIndicateur libelle="Ventes nettes" valeur={montant(d.montant_net)} />
        <CarteIndicateur libelle="Panier moyen" valeur={montant(d.panier_moyen)} />
      </div>
      <Evolution titre="Ventes par mois" points={d.par_mois} />
      <TableauRapport
        titre="Par produit et format"
        nom="ventes-par-produit"
        colonnes={[{ libelle: 'Produit' }, { libelle: 'Format' }, { libelle: 'Quantité', nombre: true }, { libelle: 'Retournée', nombre: true }, { libelle: 'Montant', nombre: true }]}
        lignes={d.par_produit.map((l: any) => ({ cle: `${l.produit_id}:${l.format}`, cellules: [l.produit, l.format, l.quantite, l.quantite_retournee, l.montant], affichage: [l.produit, l.format || '—', formaterNombre(l.quantite, 3), formaterNombre(l.quantite_retournee, 3), montant(l.montant)] }))}
      />
      <TableauRapport
        titre="Meilleurs clients"
        nom="ventes-par-client"
        colonnes={[{ libelle: 'Client' }, { libelle: 'Ventes', nombre: true }, { libelle: 'Montant', nombre: true }]}
        lignes={d.par_client.map((c: any) => ({ cle: c.client_id, cellules: [c.client, c.nombre, c.montant], affichage: [c.client, c.nombre, montant(c.montant)] }))}
      />
      {d.par_activite.length > 1 && (
        <TableauRapport
          titre="Par activité"
          nom="ventes-par-activite"
          colonnes={[{ libelle: 'Activité' }, { libelle: 'Ventes', nombre: true }, { libelle: 'Montant', nombre: true }]}
          lignes={d.par_activite.map((a: any) => ({ cle: String(a.activite), cellules: [activite(a.activite), a.nombre, a.montant], affichage: [activite(a.activite), a.nombre, montant(a.montant)] }))}
        />
      )}
    </>
  );
}

function Achats({ d }: { d: any }) {
  return (
    <>
      <div className="grille-indicateurs">
        <CarteIndicateur libelle="Achats (coût engagé)" valeur={montant(d.montant)} precision={`${d.nombre} achat(s)`} icone={Package} ton="accent" />
        <CarteIndicateur libelle="Déjà réglé" valeur={montant(d.regle)} />
        <CarteIndicateur libelle="Retours fournisseurs" valeur={montant(d.retours)} />
        <CarteIndicateur libelle="Achats non soldés" valeur={String(d.achats_non_soldes)} ton={d.achats_non_soldes > 0 ? 'attention' : undefined} />
      </div>
      <Evolution titre="Achats par mois" points={d.par_mois} />
      <TableauRapport
        titre="Par fournisseur"
        nom="achats-par-fournisseur"
        colonnes={[{ libelle: 'Fournisseur' }, { libelle: 'Achats', nombre: true }, { libelle: 'Montant', nombre: true }]}
        lignes={d.par_fournisseur.map((f: any) => ({ cle: f.fournisseur_id, cellules: [f.fournisseur, f.nombre, f.montant], affichage: [f.fournisseur, f.nombre, montant(f.montant)] }))}
      />
    </>
  );
}

function Depenses({ d }: { d: any }) {
  return (
    <>
      <div className="grille-indicateurs">
        <CarteIndicateur libelle="Dépenses" valeur={montant(d.montant)} precision={`${d.nombre} dépense(s)`} icone={Wallet} ton="accent" />
        <CarteIndicateur libelle="Déjà payé" valeur={montant(d.paye)} />
        {d.paiement_non_renseigne > 0 && <CarteIndicateur libelle="Paiement non renseigné" valeur={String(d.paiement_non_renseigne)} precision="anciennes dépenses" />}
      </div>
      {d.par_type.length > 0 && (
        <section className="panneau">
          <h2 className="panneau__titre">Par type de dépense</h2>
          <GraphiqueBarres titre="Dépenses par type" barres={d.par_type.map((t: any) => ({ cle: t.type_depense_id, libelle: t.type, detail: `${t.nombre} dépense(s)`, valeur: Number(t.montant), texte: montant(t.montant) }))} />
        </section>
      )}
      <Evolution titre="Dépenses par mois" points={d.par_mois} />
      <TableauRapport
        titre="Détail par type"
        nom="depenses-par-type"
        colonnes={[{ libelle: 'Type' }, { libelle: 'Nombre', nombre: true }, { libelle: 'Montant', nombre: true }]}
        lignes={d.par_type.map((t: any) => ({ cle: t.type_depense_id, cellules: [t.type, t.nombre, t.montant], affichage: [t.type, t.nombre, montant(t.montant)] }))}
      />
    </>
  );
}

function Argent({ d }: { d: any }) {
  const lignesModes = (titre: string, lignes: any[]) => lignes.map((l: any) => ({ cle: `${titre}:${l.mode}`, cellules: [titre, mode(l.mode), l.montant], affichage: [titre, mode(l.mode), montant(l.montant)] }));
  return (
    <>
      <Alerte ton="information">Ces montants sont des mouvements d’argent réels : ils ne constituent pas un bénéfice.</Alerte>
      <div className="grille-indicateurs">
        {d.sections.entrees && <CarteIndicateur libelle="Argent reçu" valeur={montant(d.entrees.total)} icone={ArrowDownLeft} ton="succes" />}
        <CarteIndicateur libelle="Argent dépensé" valeur={montant(d.sorties.total)} icone={ArrowUpRight} />
        {d.sections.fournisseurs && <CarteIndicateur libelle="dont fournisseurs" valeur={montant(d.sorties.fournisseurs.total)} />}
        {d.sections.depenses && <CarteIndicateur libelle="dont dépenses" valeur={montant(d.sorties.depenses.total)} />}
        {d.sections.remboursements && Number(d.sorties.remboursements_clients.total) > 0 && <CarteIndicateur libelle="dont remboursements clients" valeur={montant(d.sorties.remboursements_clients.total)} />}
        {d.sections.entrees && <CarteIndicateur libelle="Différence reçu − dépensé" valeur={montant(d.difference)} icone={Scale} />}
      </div>
      {d.par_mois.length > 1 && (
        <TableauRapport
          titre="Par mois"
          nom="argent-par-mois"
          colonnes={[{ libelle: 'Mois' }, { libelle: 'Reçu', nombre: true }, { libelle: 'Dépensé', nombre: true }]}
          lignes={d.par_mois.map((m: any) => ({ cle: m.mois, cellules: [m.mois, m.entrees, m.sorties], affichage: [mois(m.mois), montant(m.entrees), montant(m.sorties)] }))}
        />
      )}
      <TableauRapport
        titre="Par mode de paiement"
        nom="argent-par-mode"
        colonnes={[{ libelle: 'Flux' }, { libelle: 'Mode' }, { libelle: 'Montant', nombre: true }]}
        lignes={[
          ...lignesModes('Reçu des clients', d.entrees.paiements_clients),
          ...lignesModes('Remboursé par les fournisseurs', d.entrees.remboursements_fournisseurs ?? []),
          ...lignesModes('Payé aux fournisseurs', d.sorties.fournisseurs.par_mode),
          ...lignesModes('Dépenses payées', d.sorties.depenses.par_mode),
          ...lignesModes('Remboursé aux clients', d.sorties.remboursements_clients.par_mode),
        ]}
      />
    </>
  );
}

function Creances({ d }: { d: any }) {
  return (
    <>
      <div className="grille-indicateurs">
        {d.sections.clients && <CarteIndicateur libelle="Argent que les clients nous doivent" valeur={montant(d.a_recevoir.total)} icone={HandCoins} ton={Number(d.a_recevoir.total) > 0 ? 'attention' : undefined} />}
        {(d.sections.fournisseurs || d.sections.depenses) && <CarteIndicateur libelle="Argent à payer" valeur={montant(d.a_payer.total)} icone={Wallet} ton={Number(d.a_payer.total) > 0 ? 'attention' : undefined} />}
        {d.sections.depenses && Number(d.a_payer.depenses.montant) > 0 && <CarteIndicateur libelle="dont dépenses" valeur={montant(d.a_payer.depenses.montant)} precision={`${d.a_payer.depenses.nombre} dépense(s)`} />}
      </div>
      {d.sections.clients && (
        <TableauRapport
          titre="Clients"
          nom="a-recevoir-clients"
          vide="Aucun client ne doit d’argent."
          colonnes={[{ libelle: 'Client' }, { libelle: 'Ventes', nombre: true }, { libelle: 'Depuis le' }, { libelle: 'Montant dû', nombre: true }]}
          lignes={d.a_recevoir.clients.map((c: any) => ({ cle: c.client_id, cellules: [c.client, c.ventes, c.depuis?.slice(0, 10) ?? null, c.montant], affichage: [c.client, c.ventes, formaterDate(c.depuis), montant(c.montant)] }))}
        />
      )}
      {d.sections.fournisseurs && (
        <TableauRapport
          titre="Fournisseurs"
          nom="a-payer-fournisseurs"
          vide="Aucun fournisseur à payer."
          colonnes={[{ libelle: 'Fournisseur' }, { libelle: 'Achats', nombre: true }, { libelle: 'Depuis le' }, { libelle: 'Échéance' }, { libelle: 'Montant à payer', nombre: true }]}
          lignes={d.a_payer.fournisseurs.map((f: any) => ({
            cle: f.fournisseur_id,
            cellules: [f.fournisseur, f.achats, f.depuis?.slice(0, 10) ?? null, f.echeance?.slice(0, 10) ?? null, f.montant],
            affichage: [f.fournisseur, f.achats, formaterDate(f.depuis), f.echeance ? formaterDate(f.echeance) : '—', montant(f.montant)],
          }))}
        />
      )}
    </>
  );
}

function Stocks({ d }: { d: any }) {
  return (
    <>
      <div className="grille-indicateurs">
        <CarteIndicateur libelle="Valeur au coût connu" valeur={montant(d.valeur_connue)} icone={Package} ton="accent" />
        {Number(d.valeur_provisoire) > 0 && <CarteIndicateur libelle="Valeur provisoire" valeur={montant(d.valeur_provisoire)} precision="récoltes non clôturées" />}
        <CarteIndicateur libelle="Quantités sans coût connu" valeur={`${formaterNombre(d.part_cout_inconnu, 1)} %`} ton={d.part_cout_inconnu > 0 ? 'attention' : undefined} />
      </div>
      {d.part_cout_inconnu > 0 && <Alerte ton="attention">Une partie du stock n’a pas de coût connu : elle n’est pas comptée à zéro et n’entre pas dans la valeur affichée.</Alerte>}
      <TableauRapport
        titre="Stock par format"
        nom="stock-par-format"
        vide="Aucun stock."
        colonnes={[{ libelle: 'Produit' }, { libelle: 'Format' }, { libelle: 'Présent', nombre: true }, { libelle: 'Réservé', nombre: true }, { libelle: 'Libre', nombre: true }, { libelle: 'Valeur connue', nombre: true }, { libelle: 'Sans coût', nombre: true }]}
        lignes={d.lignes.map((l: any, index: number) => ({
          cle: `${l.produit_id}:${l.format}:${index}`,
          cellules: [l.produit, l.format, l.quantite_presente, l.quantite_reservee, l.quantite_libre, l.valeur_connue, l.quantite_cout_inconnu],
          affichage: [l.produit, l.format, formaterNombre(l.quantite_presente, 3), formaterNombre(l.quantite_reservee, 3), formaterNombre(l.quantite_libre, 3), montant(l.valeur_connue), Number(l.quantite_cout_inconnu) > 0 ? formaterNombre(l.quantite_cout_inconnu, 3) : '—'],
        }))}
      />
    </>
  );
}

function Production({ d }: { d: any }) {
  return (
    <>
      <TableauRapport
        titre="Récoltes par produit et par site"
        nom="recoltes"
        colonnes={[{ libelle: 'Produit' }, { libelle: 'Site' }, { libelle: 'Récoltes', nombre: true }, { libelle: 'Quantité (kg)', nombre: true }, { libelle: 'Superficie (ha)', nombre: true }, { libelle: 'Rendement (kg/ha)', nombre: true }]}
        lignes={d.recoltes.map((r: any, index: number) => ({
          cle: `${r.produit}:${r.site}:${index}`,
          cellules: [r.produit, r.site, r.recoltes, r.quantite, r.superficie_ha, r.rendement_par_ha],
          affichage: [r.produit, r.site, r.recoltes, formaterNombre(r.quantite, 0), formaterNombre(r.superficie_ha, 2), r.rendement_par_ha ? formaterNombre(r.rendement_par_ha, 0) : '—'],
        }))}
      />
      <TableauRapport
        titre="Coûts par campagne"
        nom="couts-campagnes"
        colonnes={[{ libelle: 'Campagne' }, { libelle: 'Récolté (kg)', nombre: true }, { libelle: 'Intrants consommés', nombre: true }, { libelle: 'Dépenses', nombre: true }, { libelle: 'Coût total', nombre: true }]}
        lignes={d.campagnes.map((c: any) => ({ cle: String(c.campagne_id), cellules: [c.campagne, c.quantite, c.intrants, c.depenses, c.couts], affichage: [c.campagne, formaterNombre(c.quantite, 0), montant(c.intrants), montant(c.depenses), montant(c.couts)] }))}
      />
    </>
  );
}

function Transformation({ d }: { d: any }) {
  return (
    <>
      <div className="grille-indicateurs">
        <CarteIndicateur libelle="Opérations" valeur={String(d.operations)} icone={Sprout} ton="accent" />
        {d.repartitions_incompletes > 0 && <CarteIndicateur libelle="Coûts à compléter" valeur={String(d.repartitions_incompletes)} precision="produits sans valeur de référence" ton="attention" />}
      </div>
      <TableauRapport
        titre="Paddy transformé"
        nom="transformation-entrees"
        colonnes={[{ libelle: 'Produit' }, { libelle: 'Opérations', nombre: true }, { libelle: 'Quantité (kg)', nombre: true }]}
        lignes={d.entrees.map((e: any) => ({ cle: e.produit, cellules: [e.produit, e.operations, e.quantite], affichage: [e.produit, e.operations, formaterNombre(e.quantite, 0)] }))}
      />
      <TableauRapport
        titre="Produits obtenus"
        nom="transformation-sorties"
        colonnes={[{ libelle: 'Produit' }, { libelle: 'Quantité (kg)', nombre: true }, { libelle: 'Rendement', nombre: true }, { libelle: 'Coût réparti', nombre: true }]}
        lignes={d.sorties.map((s: any) => ({ cle: s.produit, cellules: [s.produit, s.quantite, s.rendement_pct, s.cout], affichage: [s.produit, formaterNombre(s.quantite, 0), s.rendement_pct !== null ? `${formaterNombre(s.rendement_pct, 1)} %` : '—', montant(s.cout)] }))}
      />
    </>
  );
}

function Resultat({ d }: { d: any }) {
  const f = d.fiabilite;
  return (
    <>
      <div className="grille-indicateurs">
        <CarteIndicateur libelle="Ventes nettes" valeur={montant(d.ventes_nettes)} icone={ShoppingCart} ton="accent" />
        <CarteIndicateur libelle="Coût des produits vendus" valeur={montant(d.cout_des_ventes)} precision={Number(d.dont_cout_provisoire) > 0 ? `dont ${montant(d.dont_cout_provisoire)} provisoire` : undefined} />
        <CarteIndicateur libelle="Charges de la période" valeur={montant(d.charges)} precision="dépenses et prestations hors campagne" />
        {f.fiable && <CarteIndicateur libelle="Marge brute" valeur={montant(d.marge_brute)} />}
        {f.fiable && <CarteIndicateur libelle="Résultat" valeur={montant(d.resultat)} icone={Scale} ton={Number(d.resultat) >= 0 ? 'succes' : 'attention'} />}
      </div>
      {!f.fiable && (
        <Alerte ton="attention" titre="Résultat non affiché : coût incomplet">
          {f.part_cout_inconnu > 0 && <p>{formaterNombre(f.part_cout_inconnu, 1)} % des quantités vendues n’ont pas de coût connu (seuil : {f.seuil} % de quantités au coût connu). Complétez les coûts du stock de départ ou des récoltes concernées.</p>}
          {!f.charges_completes && <p>Vos droits ne couvrent pas toutes les charges (achats ou dépenses) : le résultat ne peut pas être calculé.</p>}
        </Alerte>
      )}
      {f.fiable && f.part_cout_provisoire > 0 && (
        <Alerte ton="information">
          <AlertTriangle size={16} aria-hidden="true" /> {formaterNombre(f.part_cout_provisoire, 1)} % des quantités vendues ont un coût provisoire (récoltes de campagnes non clôturées) : le résultat sera régularisé à la clôture.
        </Alerte>
      )}
    </>
  );
}

function Site({ d }: { d: any }) {
  return (
    <>
      <div className="grille-indicateurs">
        <CarteIndicateur libelle="Demandes de devis" valeur={String(d.demandes)} ton="accent" />
        <CarteIndicateur libelle="Devenues commandes" valeur={String(d.commandes)} precision={`${formaterNombre(d.taux_conversion, 1)} % des demandes`} />
        <CarteIndicateur libelle="Montant commandé" valeur={montant(d.montant_commandes)} />
        <CarteIndicateur libelle="Ventes livrées" valeur={montant(d.montant_ventes)} precision={`${d.ventes} vente(s)`} />
      </div>
      <TableauRapport
        titre="Demandes par état"
        nom="site-demandes"
        colonnes={[{ libelle: 'État' }, { libelle: 'Demandes', nombre: true }]}
        lignes={d.par_statut.map((s: any) => ({ cle: s.statut, cellules: [LIBELLES_STATUTS_DEVIS[s.statut] ?? s.statut, s.nombre] }))}
      />
    </>
  );
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const VUES: Record<TypeRapport, (props: { d: never }) => ReactNode> = {
  ventes: Ventes,
  achats: Achats,
  depenses: Depenses,
  argent: Argent,
  creances: Creances,
  stocks: Stocks,
  production: Production,
  transformation: Transformation,
  resultat: Resultat,
  site: Site,
};

/** /rapports : un rapport à la fois, sur une période et une activité, exportable en CSV. */
export function RapportsPage() {
  const [parametres, setParametres] = useSearchParams();
  const types = useRequete((signal) => rapportService.types(signal), []);
  const disponibles = types.donnees?.items ?? [];
  const type = disponibles.find((t) => t === parametres.get('rapport')) ?? disponibles[0];
  const du = parametres.get('du') ?? debutMois();
  const au = parametres.get('au') ?? aujourdHui();
  const filtreActivite = parametres.get('activite') ?? undefined;

  function definir(changements: Record<string, string | null>) {
    setParametres(
      (actuels) => {
        const suivants = new URLSearchParams(actuels);
        for (const [cle, valeur] of Object.entries(changements)) {
          if (valeur) suivants.set(cle, valeur);
          else suivants.delete(cle);
        }
        return suivants;
      },
      { replace: true },
    );
  }

  return (
    <section>
      <EnTetePage titre="Rapports" sousTitre="Ventes, achats, argent, stock et résultats, sans jamais confondre argent encaissé et bénéfice." />
      <BlocRequete {...types} cartes={0} libelleChargement="Chargement des rapports…">
        {() =>
          !type ? (
            <EtatVide titre="Aucun rapport accessible">Demandez l’accès aux rapports à un administrateur.</EtatVide>
          ) : (
            <>
              <nav aria-label="Choix du rapport" className="formulaire__actions">
                {disponibles.map((code) => (
                  <button key={code} type="button" className={code === type ? 'bouton' : 'bouton bouton--secondaire'} aria-pressed={code === type} onClick={() => definir({ rapport: code })}>
                    {LIBELLES_RAPPORTS[code]}
                  </button>
                ))}
              </nav>
              <div className="barre-filtres" role="search" aria-label="Période et activité">
                {A_DATE.includes(type) ? (
                  <p className="texte-doux">Situation au {formaterDate(new Date().toISOString())}.</p>
                ) : (
                  <>
                    <ChampFormulaire libelle="Du" type="date" value={du} max={au} onChange={(e) => definir({ du: e.target.value })} />
                    <ChampFormulaire libelle="Au" type="date" value={au} min={du} onChange={(e) => definir({ au: e.target.value })} />
                    <div className="formulaire__actions">
                      {PERIODES.map((p) => (
                        <button key={p.code} type="button" className="bouton bouton--fantome-sombre bouton--petit" onClick={() => definir({ du: p.du(), au: p.au() })}>
                          {p.libelle}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {!['stocks', 'production', 'transformation', 'site'].includes(type) && <FiltreActivite general />}
              </div>
              <Rapport key={`${type}|${du}|${au}|${filtreActivite ?? ''}`} type={type} du={du} au={au} activite={filtreActivite} />
            </>
          )
        }
      </BlocRequete>
    </section>
  );
}

function Rapport({ type, du, au, activite: filtre }: { type: TypeRapport; du: string; au: string; activite?: string }) {
  const requete = useRequete((signal) => rapportService.lire<never>(type, { du, au, activite: filtre }, signal), [type, du, au, filtre]);
  const Vue = VUES[type];
  return (
    <BlocRequete {...requete} cartes={4} libelleChargement="Calcul du rapport…">
      {(reponse) => <Vue d={reponse.donnees} />}
    </BlocRequete>
  );
}
