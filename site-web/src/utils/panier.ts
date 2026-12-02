import type { LignePanier } from '../types/site';

const cle = 'riz-de-niono.devis';
export function lirePanier(stockage: Storage): LignePanier[] {
  try {
    const lignes = JSON.parse(stockage.getItem(cle) ?? '[]');
    return Array.isArray(lignes) ? lignes.filter((ligne) => ligne && typeof ligne.article === 'string' && typeof ligne.quantite === 'string').slice(0, 20) : [];
  } catch { return []; }
}
export function ecrirePanier(stockage: Storage, lignes: LignePanier[]) {
  try { stockage.setItem(cle, JSON.stringify(lignes)); } catch { /* Le formulaire reste accessible sans stockage. */ }
}
export function lignesDevis(lignes: LignePanier[]) {
  const resultat = [];
  for (const { article, quantite } of lignes) {
    if (!article && !quantite.trim()) continue;
    const [produit_id, format_id] = article.split(':');
    const nombre = quantite.trim().replace(',', '.');
    if (!produit_id || !/^\d+(?:\.\d+)?$/.test(nombre) || Number(nombre) <= 0) throw new Error('Indiquez un produit et une quantité positive pour chaque ligne.');
    resultat.push({ produit_id, ...(format_id ? { format_id } : {}), quantite: nombre });
  }
  if (!resultat.length) throw new Error('Ajoutez au moins un produit.');
  return resultat;
}