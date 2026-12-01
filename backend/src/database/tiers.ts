/**
 * Outils communs aux fiches clients et fournisseurs (docs/v2/06 §2, arbitrage A11).
 */

/**
 * Téléphone au format E.164 ; indicatif malien (+223) par défaut pour un numéro local à 8 chiffres.
 * Les autres pays sont acceptés avec leur indicatif (+225…, 00225…). Renvoie null si le numéro est illisible.
 */
export function normaliserTelephone(valeur: string | null | undefined): string | null {
  if (!valeur) return null;
  let chiffres = valeur.replace(/[^\d+]/g, '');
  if (chiffres.startsWith('00')) chiffres = `+${chiffres.slice(2)}`;
  if (chiffres.startsWith('+')) {
    const reste = chiffres.slice(1).replace(/\D/g, '');
    return reste.length >= 8 && reste.length <= 15 ? `+${reste}` : null;
  }
  const local = chiffres.replace(/\D/g, '');
  if (local.length === 8) return `+223${local}`;
  if (local.length === 11 && local.startsWith('223')) return `+${local}`;
  return null;
}

export function normaliserEmail(valeur: string | null | undefined): string | null {
  const email = valeur?.trim().toLowerCase();
  return email ? email : null;
}

/** Forme comparable d'un nom (sans accents ni ponctuation), pour la recherche et le rapprochement. */
export function normaliserNom(nom: string): string {
  return nom
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function echapperRegex(texte: string): string {
  return texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Filtre MongoDB de recherche par nom, entreprise, téléphone ou e-mail. */
export function filtreRechercheTiers(q: string): Record<string, unknown> {
  const texte = q.trim();
  const telephone = normaliserTelephone(texte);
  const motif = new RegExp(echapperRegex(normaliserNom(texte)), 'i');
  const brut = new RegExp(echapperRegex(texte), 'i');
  const conditions: Record<string, unknown>[] = [{ nom_normalise: motif }, { nom: brut }, { entreprise: brut }, { email: brut }, { telephone: brut }];
  if (telephone) conditions.push({ telephone_normalise: telephone });
  return { $or: conditions };
}

export interface CandidatRapprochement {
  _id: string;
  nom: string;
  telephone: string | null;
  email: string | null;
  score: number;
  raisons: string[];
}

/** Score de rapprochement : même téléphone ou e-mail (fort), nom proche (faible). Jamais une fusion. */
export function scorerCandidat(
  demande: { nom?: string | null; telephone?: string | null; email?: string | null },
  candidat: { nom: string; telephone_normalise?: string | null; email?: string | null },
): { score: number; raisons: string[] } {
  let score = 0;
  const raisons: string[] = [];
  const tel = normaliserTelephone(demande.telephone);
  if (tel && candidat.telephone_normalise === tel) {
    score += 60;
    raisons.push('même téléphone');
  }
  const email = normaliserEmail(demande.email);
  if (email && candidat.email === email) {
    score += 50;
    raisons.push('même e-mail');
  }
  if (demande.nom) {
    const a = normaliserNom(demande.nom);
    const b = normaliserNom(candidat.nom);
    if (a && b && (a === b || a.includes(b) || b.includes(a))) {
      score += a === b ? 30 : 15;
      raisons.push(a === b ? 'même nom' : 'nom proche');
    }
  }
  return { score, raisons };
}
