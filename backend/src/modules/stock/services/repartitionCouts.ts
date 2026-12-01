import { decimal } from '../../../database/decimalMongo.js';
import type { PartsCout } from './stockService.js';

const ZERO = '0';

/**
 * Répartit un montant au prorata de poids, au centime, par la méthode du plus fort reste :
 * la somme des parts égale exactement le total (docs/v2/04 §7).
 */
export function repartirMontant(total: string, poids: readonly string[]): string[] {
  const sommePoids = decimal.additionner(ZERO, ...poids);
  if (poids.length === 0) return [];
  if (decimal.comparer(sommePoids, ZERO) <= 0) return poids.map((_, index) => (index === 0 ? total : ZERO));
  const centimes = BigInt(decimal.multiplier(total, '100').split('.')[0] ?? '0');
  const exactes = poids.map((p) => decimal.diviser(decimal.multiplier(decimal.multiplier(total, '100'), p), sommePoids, 6) ?? ZERO);
  const bases = exactes.map((e) => BigInt(e.split('.')[0] ?? '0'));
  let reste = centimes - bases.reduce((s, b) => s + b, 0n);
  const ordre = exactes
    .map((e, index) => ({ index, fraction: decimal.soustraire(e, String(bases[index])) }))
    .sort((a, b) => decimal.comparer(b.fraction, a.fraction));
  for (const { index } of ordre) {
    if (reste <= 0n) break;
    bases[index] = bases[index]! + 1n;
    reste -= 1n;
  }
  return bases.map((b) => decimal.diviser(String(b), '100', 2) ?? ZERO);
}

/**
 * Parts de coût de produits obtenus à partir des parts d'une sortie (transfert de valeur, sans création) :
 * la valeur connue (augmentée de valeurs ajoutées : emballages, frais) et provisoire se répartissent au prorata
 * des quantités de base ; les fractions inconnue et provisoire de la quantité sont conservées.
 */
export function transfererParts(
  source: { quantite: string; parts: PartsCout },
  destinations: readonly { quantite: string; quantite_base: string }[],
  valeurAjoutee = ZERO,
): PartsCout[] {
  const fractionInconnue = decimal.diviser(source.parts.quantite_cout_inconnu, source.quantite, 8) ?? ZERO;
  const fractionProvisoire = decimal.diviser(source.parts.quantite_cout_provisoire, source.quantite, 8) ?? ZERO;
  const poids = destinations.map((d) => d.quantite_base);
  const connues = repartirMontant(decimal.additionner(source.parts.valeur_connue, valeurAjoutee), poids);
  const provisoires = repartirMontant(source.parts.valeur_provisoire, poids);
  return destinations.map((destination, index) => {
    const inconnu = decimal.diviser(decimal.multiplier(destination.quantite, fractionInconnue), '1', 4) ?? ZERO;
    const provisoire = decimal.diviser(decimal.multiplier(destination.quantite, fractionProvisoire), '1', 4) ?? ZERO;
    return {
      quantite_cout_inconnu: decimal.comparer(inconnu, destination.quantite) > 0 ? destination.quantite : inconnu,
      quantite_cout_provisoire: provisoire,
      valeur_connue: connues[index] ?? ZERO,
      valeur_provisoire: provisoires[index] ?? ZERO,
    };
  });
}

/** Additionne des parts de coût (plusieurs sorties d'une même source). */
export function additionnerParts(liste: readonly PartsCout[]): PartsCout {
  return liste.reduce<PartsCout>(
    (total, p) => ({
      quantite_cout_inconnu: decimal.additionner(total.quantite_cout_inconnu, p.quantite_cout_inconnu),
      quantite_cout_provisoire: decimal.additionner(total.quantite_cout_provisoire, p.quantite_cout_provisoire),
      valeur_connue: decimal.additionner(total.valeur_connue, p.valeur_connue),
      valeur_provisoire: decimal.additionner(total.valeur_provisoire, p.valeur_provisoire),
    }),
    { quantite_cout_inconnu: ZERO, quantite_cout_provisoire: ZERO, valeur_connue: ZERO, valeur_provisoire: ZERO },
  );
}
