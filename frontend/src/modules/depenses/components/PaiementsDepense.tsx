import { useState } from 'react';

import { depenseService } from '../services/depenseService';
import { ChampFormulaire } from '../../../components/ChampFormulaire';
import { ChampSelection } from '../../../components/ChampSelection';
import { DialogueAction } from '../../../components/DialogueAction';
import { messageErreur } from '../../../utils/erreurs';
import { formaterDate, formaterMontant } from '../../../utils/formatage';
import { decimalSaisi } from '../../../utils/saisie';
import { LIBELLES_MODES, OPTIONS_MODES } from '../../reglements-fournisseurs/utils/libellesReglements';
import type { ModePaiement } from '../../reglements-fournisseurs/types/reglementFournisseurTypes';
import type { Depense } from '../types/depenseTypes';

const libelles = { non_renseigne: 'Non renseigné', a_payer: 'À payer', partiel: 'Payé en partie', paye: 'Payé' };

export function PaiementsDepense({ depense, peutValider, onChange }: {
  depense: Depense; peutValider: boolean; onChange: () => void;
}) {
  const [ouvrir, setOuvrir] = useState(false);
  const [aAnnuler, setAAnnuler] = useState('');
  const [montant, setMontant] = useState('');
  const [mode, setMode] = useState<ModePaiement>('especes');
  const [date, setDate] = useState(() => new Date().toLocaleDateString('sv-SE'));
  const [cle, setCle] = useState(() => crypto.randomUUID());

  if (depense.statut === 'brouillon') return null;
  return <section className="carte">
    <h2>Paiements</h2>
    <p>{libelles[depense.statut_paiement]}{depense.montant_paye ? ` · ${formaterMontant(depense.montant_paye)} payés` : ''}</p>
    {depense.paiements?.length > 0 && <ul>
      {depense.paiements.map((paiement) => <li key={paiement._id}>
        {formaterDate(paiement.date)} · {formaterMontant(paiement.montant)} · {LIBELLES_MODES[paiement.mode as ModePaiement] ?? paiement.mode}
        {paiement.annule_at ? ` · Annulé : ${paiement.motif_annulation}` : peutValider && (
          <button className="bouton bouton--secondaire bouton--petit" type="button" onClick={() => setAAnnuler(paiement._id)}>Annuler le paiement</button>
        )}
      </li>)}
    </ul>}
    {peutValider && depense.statut === 'validee' && depense.statut_paiement !== 'paye' && (
      <button type="button" className="bouton bouton--secondaire" onClick={() => setOuvrir(true)}>Saisir un paiement</button>
    )}
    {ouvrir && <DialogueAction titre="Paiement de la dépense" libelleConfirmer="Enregistrer le paiement"
      onFermer={() => setOuvrir(false)} onConfirmer={async () => {
        try {
          await depenseService.ajouterPaiement(depense._id, { cle_idempotence: cle, date, mode, montant: decimalSaisi(montant) ?? '' });
        } catch (cause) {
          throw new Error(messageErreur(cause));
        }
        setOuvrir(false);
        setMontant('');
        setCle(crypto.randomUUID());
        onChange();
      }}>
      <ChampFormulaire libelle="Montant payé (FCFA)" value={montant} inputMode="decimal" onChange={(event) => setMontant(event.target.value)} />
      <ChampFormulaire libelle="Date du paiement" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      <ChampSelection libelle="Mode de paiement" value={mode} options={OPTIONS_MODES} onChange={(event) => setMode(event.target.value as ModePaiement)} />
    </DialogueAction>}
    {aAnnuler && <DialogueAction titre="Annuler ce paiement ?" libelleConfirmer="Annuler le paiement" motif danger
      onFermer={() => setAAnnuler('')} onConfirmer={async (motif) => {
        try { await depenseService.annulerPaiement(depense._id, aAnnuler, motif); }
        catch (cause) { throw new Error(messageErreur(cause)); }
        setAAnnuler('');
        onChange();
      }} />}
  </section>;
}
