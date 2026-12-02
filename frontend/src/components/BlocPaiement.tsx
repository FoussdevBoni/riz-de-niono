import { ChampFormulaire } from './ChampFormulaire';
import { ChampSelection } from './ChampSelection';
import { formaterMontant } from '../utils/formatage';

export type ChoixPaiement = 'total' | 'partiel' | 'plus_tard';

export interface SaisiePaiement {
  choix: ChoixPaiement;
  montant: string;
  mode: string;
  reference: string;
}

export const paiementInitial = (choix: ChoixPaiement = 'total'): SaisiePaiement => ({ choix, montant: '', mode: 'especes', reference: '' });

export const MODES_PAIEMENT = [
  { valeur: 'especes', libelle: 'Espèces' },
  { valeur: 'mobile_money', libelle: 'Mobile money' },
  { valeur: 'virement', libelle: 'Virement' },
  { valeur: 'cheque', libelle: 'Chèque' },
];

/** Montant réellement payé maintenant (null : rien n'est payé). */
export function montantPaye(saisie: SaisiePaiement, total: number): string | null {
  if (saisie.choix === 'plus_tard') return null;
  if (saisie.choix === 'total') return total > 0 ? String(Math.round(total * 100) / 100) : null;
  const montant = saisie.montant.replace(',', '.').trim();
  return montant && Number(montant) > 0 ? montant : null;
}

/**
 * « Le client a payé entièrement, en partie ou plus tard » (CDC §03) : le mode n'est demandé que si de
 * l'argent est reçu ; le reste à payer est calculé.
 */
export function BlocPaiement({
  titre = 'Paiement',
  saisie,
  onChange,
  total,
  deja = 0,
  erreurChamp,
  libelles = { total: 'Payé entièrement', partiel: 'Payé en partie', plus_tard: 'Payé plus tard' },
}: {
  titre?: string;
  saisie: SaisiePaiement;
  onChange: (saisie: SaisiePaiement) => void;
  total: number;
  /** Montant déjà couvert (avoir utilisé…) déduit du total à payer. */
  deja?: number;
  erreurChamp: (nom: string) => string | null;
  libelles?: Record<ChoixPaiement, string>;
}) {
  const aPayer = Math.max(0, total - deja);
  const paye = Number(montantPaye(saisie, aPayer) ?? 0);
  const reste = Math.max(0, aPayer - paye);
  return (
    <fieldset className="champ champ-cases">
      <legend className="champ__libelle">{titre}</legend>
      <div className="champ-cases__liste">
        {(Object.keys(libelles) as ChoixPaiement[]).map((choix) => (
          <label key={choix} className="champ-cases__option">
            <input type="radio" name={`paiement-${titre}`} checked={saisie.choix === choix} onChange={() => onChange({ ...saisie, choix })} />
            <span>{libelles[choix]}</span>
          </label>
        ))}
      </div>
      {saisie.choix !== 'plus_tard' && (
        <div className="grille-champs">
          {saisie.choix === 'partiel' && (
            <ChampFormulaire
              libelle="Montant reçu (FCFA)"
              inputMode="decimal"
              value={saisie.montant}
              onChange={(evenement) => onChange({ ...saisie, montant: evenement.target.value })}
              erreur={erreurChamp('paiement.montant')}
            />
          )}
          <ChampSelection libelle="Mode de paiement" options={MODES_PAIEMENT} value={saisie.mode} onChange={(evenement) => onChange({ ...saisie, mode: evenement.target.value })} libelleVide="Choisir…" />
          <ChampFormulaire libelle="Référence (facultatif)" value={saisie.reference} onChange={(evenement) => onChange({ ...saisie, reference: evenement.target.value })} />
        </div>
      )}
      <p className="texte-doux">
        {saisie.choix === 'total' ? `Montant reçu : ${formaterMontant(String(aPayer))}` : `Reste à payer : ${formaterMontant(String(Math.round(reste)))}`}
      </p>
    </fieldset>
  );
}
