import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';

import mongoose from 'mongoose';

import { verifierBaseInscriptible, verifierBaseSupprimable } from '../gardeFouBases.js';

/**
 * Sauvegarde et restauration d'une base MongoDB en EJSON canonique (docs/v2/09-migration.md §2).
 *
 * - Un fichier .jsonl par collection, documents triés par _id : le contenu est déterministe.
 * - manifeste.json : base source, date, nombre de documents, empreinte SHA-256 de chaque fichier, index.
 * - La restauration vérifie les empreintes avant d'écrire, recrée les index, puis recalcule l'empreinte
 *   du contenu restauré : elle doit être identique à celle du fichier.
 *
 * La sauvegarde ne fait que des lectures ; elle peut donc viser une base protégée (production V1).
 */

type Db = mongoose.mongo.Db;
type Document = mongoose.mongo.Document;

const { EJSON } = mongoose.mongo.BSON;

/** Collections exclues par défaut : condensats de sessions et de jetons, sans valeur après restauration. */
export const COLLECTIONS_EXCLUES_PAR_DEFAUT = ['sessions', 'jetons_reinitialisation'] as const;

const TAILLE_LOT = 500;

export interface DescriptionIndex {
  name: string;
  key: Record<string, unknown>;
  options: Record<string, unknown>;
}

export interface EntreeManifeste {
  collection: string;
  fichier: string;
  documents: number;
  sha256: string;
  index: DescriptionIndex[];
}

export interface Manifeste {
  format: 'riz-de-niono-sauvegarde/1';
  base_source: string;
  cree_at: string;
  collections_exclues: string[];
  collections: EntreeManifeste[];
}

export interface RapportVerification {
  cible: string;
  collections: { collection: string; attendu: number; obtenu: number; empreinte_identique: boolean }[];
  conforme: boolean;
}

function ligneEjson(document: Document): string {
  return `${EJSON.stringify(document, { relaxed: false })}\n`;
}

async function listerCollections(db: Db): Promise<string[]> {
  return (await db.listCollections({ type: 'collection' }, { nameOnly: true }).toArray())
    .map(({ name }) => name)
    .filter((nom) => !nom.startsWith('system.'))
    .sort();
}

async function lireIndex(db: Db, collection: string): Promise<DescriptionIndex[]> {
  const index = await db.collection(collection).indexes();
  return index
    .filter((description) => description.name !== '_id_')
    .map(({ name, key, v: _v, ns: _ns, ...options }) => ({ name: name!, key: key as Record<string, unknown>, options }));
}

/** Empreinte SHA-256 du contenu d'une collection, calculée exactement comme le fichier de sauvegarde. */
export async function empreinteCollection(db: Db, collection: string): Promise<{ sha256: string; documents: number }> {
  const hachage = createHash('sha256');
  let documents = 0;
  for await (const document of db.collection(collection).find({}, { sort: { _id: 1 } })) {
    hachage.update(ligneEjson(document));
    documents += 1;
  }
  return { sha256: hachage.digest('hex'), documents };
}

async function empreinteFichier(chemin: string): Promise<string> {
  const hachage = createHash('sha256');
  for await (const morceau of createReadStream(chemin)) hachage.update(morceau as Buffer);
  return hachage.digest('hex');
}

/** Exporte toutes les collections de la base dans un nouveau dossier horodaté. Lectures seules. */
export async function sauvegarderBase(options: {
  db: Db;
  dossierRacine: string;
  exclure?: readonly string[];
}): Promise<{ dossier: string; manifeste: Manifeste }> {
  const { db } = options;
  const exclues = [...(options.exclure ?? COLLECTIONS_EXCLUES_PAR_DEFAUT)];
  const horodatage = new Date().toISOString().replace(/[:.]/g, '-');
  const dossier = join(options.dossierRacine, db.databaseName, horodatage);
  await mkdir(dossier, { recursive: true });

  const entrees: EntreeManifeste[] = [];
  for (const collection of await listerCollections(db)) {
    if (exclues.includes(collection)) continue;
    const fichier = `${collection}.jsonl`;
    const flux = createWriteStream(join(dossier, fichier), { encoding: 'utf8' });
    const hachage = createHash('sha256');
    let documents = 0;
    for await (const document of db.collection(collection).find({}, { sort: { _id: 1 } })) {
      const ligne = ligneEjson(document);
      hachage.update(ligne);
      if (!flux.write(ligne)) await once(flux, 'drain');
      documents += 1;
    }
    flux.end();
    await once(flux, 'finish');
    entrees.push({ collection, fichier, documents, sha256: hachage.digest('hex'), index: await lireIndex(db, collection) });
  }

  const manifeste: Manifeste = {
    format: 'riz-de-niono-sauvegarde/1',
    base_source: db.databaseName,
    cree_at: new Date().toISOString(),
    collections_exclues: exclues,
    collections: entrees,
  };
  await writeFile(join(dossier, 'manifeste.json'), `${JSON.stringify(manifeste, null, 2)}\n`, 'utf8');
  return { dossier, manifeste };
}

export async function lireManifeste(dossier: string): Promise<Manifeste> {
  const manifeste = JSON.parse(await readFile(join(dossier, 'manifeste.json'), 'utf8')) as Manifeste;
  if (manifeste.format !== 'riz-de-niono-sauvegarde/1') throw new Error('Format de sauvegarde inconnu.');
  return manifeste;
}

/** Vérifie que chaque fichier correspond à son empreinte, sans rien écrire. */
export async function verifierFichiers(dossier: string, manifeste: Manifeste): Promise<void> {
  const ecarts: string[] = [];
  for (const entree of manifeste.collections) {
    if ((await empreinteFichier(join(dossier, entree.fichier))) !== entree.sha256) ecarts.push(entree.fichier);
  }
  if (ecarts.length) throw new Error(`Fichiers de sauvegarde altérés : ${ecarts.join(', ')}.`);
}

/** Compare le contenu d'une base au manifeste (nombre de documents et empreinte par collection). */
export async function comparerAuManifeste(db: Db, manifeste: Manifeste): Promise<RapportVerification> {
  const collections: RapportVerification['collections'] = [];
  for (const entree of manifeste.collections) {
    const { sha256, documents } = await empreinteCollection(db, entree.collection);
    collections.push({
      collection: entree.collection,
      attendu: entree.documents,
      obtenu: documents,
      empreinte_identique: sha256 === entree.sha256,
    });
  }
  return {
    cible: db.databaseName,
    collections,
    conforme: collections.every((element) => element.empreinte_identique && element.attendu === element.obtenu),
  };
}

/**
 * Restaure une sauvegarde dans une base V2 (développement, tests ou éphémère).
 * La base cible doit être vide, sauf remplacer=true (ses collections sont alors supprimées).
 */
export async function restaurerSauvegarde(options: {
  db: Db;
  dossier: string;
  remplacer?: boolean;
}): Promise<RapportVerification> {
  const { db, dossier } = options;
  verifierBaseInscriptible(db.databaseName);
  const manifeste = await lireManifeste(dossier);
  await verifierFichiers(dossier, manifeste);

  const existantes = await listerCollections(db);
  if (existantes.length && !options.remplacer) {
    throw new Error(`La base « ${db.databaseName} » n'est pas vide (${existantes.length} collections). Utiliser --remplacer.`);
  }
  for (const collection of existantes) await db.collection(collection).drop();

  for (const entree of manifeste.collections) {
    const destination = db.collection(entree.collection);
    await db.createCollection(entree.collection);
    let lot: Document[] = [];
    const lignes = createInterface({ input: createReadStream(join(dossier, entree.fichier), { encoding: 'utf8' }), crlfDelay: Infinity });
    for await (const ligne of lignes) {
      if (!ligne) continue;
      lot.push(EJSON.parse(ligne, { relaxed: false }) as Document);
      if (lot.length === TAILLE_LOT) {
        await destination.insertMany(lot, { ordered: true });
        lot = [];
      }
    }
    if (lot.length) await destination.insertMany(lot, { ordered: true });
    for (const index of entree.index) {
      await destination.createIndex(index.key as mongoose.mongo.IndexSpecification, { ...index.options, name: index.name });
    }
  }

  return comparerAuManifeste(db, manifeste);
}

/**
 * Supprime une base éphémère en supprimant ses collections : MongoDB retire une base vide,
 * et le compte Atlas de l'application n'a pas le droit dropDatabase.
 */
export async function supprimerBaseEphemere(db: Db): Promise<void> {
  verifierBaseSupprimable(db.databaseName);
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    await db.collection(name).drop();
  }
}
