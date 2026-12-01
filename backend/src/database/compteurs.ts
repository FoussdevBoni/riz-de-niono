import type { ClientSession } from 'mongoose';
import mongoose from 'mongoose';

/**
 * Numérotation séquentielle par type et par année (docs/v2/06 §11) : CMD-2026-00012, BL-…, DEV-…, FAC-….
 * $inc atomique sur la collection « compteurs », dans la transaction de l'appelant.
 */
export async function prochaineReference(prefixe: string, session?: ClientSession, date = new Date()): Promise<string> {
  const annee = date.getUTCFullYear();
  const resultat = await mongoose.connection
    .db!.collection<{ _id: string; valeur: number }>('compteurs')
    .findOneAndUpdate({ _id: `${prefixe}-${annee}` }, { $inc: { valeur: 1 } }, { upsert: true, returnDocument: 'after', session });
  const valeur = resultat?.valeur ?? 1;
  return `${prefixe}-${annee}-${String(valeur).padStart(5, '0')}`;
}
