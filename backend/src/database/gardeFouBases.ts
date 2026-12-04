import { configuration } from '../config/configuration.js';

/**
 * Garde-fou des bases MongoDB (docs/v2/09-migration.md §1).
 *
 * Deux bases : riz_de_niono (principale) et riz_de_niono_tests (développement et tests). Hors production,
 * toute connexion à la base principale est refusée, sauf levée explicite AUTORISER_BASE_PROTEGEE=oui.
 * Les scripts qui vident ou remplacent une base n'acceptent que la base de tests.
 */

/**
 * Bases éphémères : seules bases que les scripts peuvent supprimer. Nom court, car Atlas limite
 * les noms de base à 38 octets (rdn_eph_<usage>_<suffixe>).
 */
const MOTIF_BASE_EPHEMERE = /^rdn_eph_[a-z0-9_]+$/;
/** Bases que les scripts peuvent remplir ou remplacer. */
const MOTIF_BASE_INSCRIPTIBLE = /^riz_de_niono_tests$|^rdn_eph_[a-z0-9_]+$/;
const LONGUEUR_MAX_NOM_BASE = 38;

export interface ContexteGardeFou {
  environnement: string;
  basesProtegees: readonly string[];
  autoriserBaseProtegee: boolean;
}

function contexteCourant(): ContexteGardeFou {
  return {
    environnement: configuration.environnement,
    basesProtegees: configuration.basesProtegees,
    autoriserBaseProtegee: configuration.autoriserBaseProtegee,
  };
}

export function estBaseProtegee(base: string, contexte: ContexteGardeFou = contexteCourant()): boolean {
  return contexte.basesProtegees.includes(base);
}

/** Vérifie qu'une connexion de l'application ou d'un script à cette base est permise. */
export function verifierConnexionAutorisee(base: string, contexte: ContexteGardeFou = contexteCourant()): void {
  if (!base) throw new Error('Nom de base MongoDB manquant.');
  if (contexte.environnement === 'production' || contexte.autoriserBaseProtegee) return;
  if (estBaseProtegee(base, contexte)) {
    throw new Error(
      `Connexion refusée à la base protégée « ${base} » hors production. ` +
        'Utiliser riz_de_niono_tests (MONGODB_BASE / MONGODB_BASE_TESTS).',
    );
  }
}

/** Vérifie qu'un script peut écrire en masse dans cette base (restauration, copie). */
export function verifierBaseInscriptible(base: string, contexte: ContexteGardeFou = contexteCourant()): void {
  if (estBaseProtegee(base, contexte)) throw new Error(`Écriture refusée : « ${base} » est une base protégée.`);
  if (!MOTIF_BASE_INSCRIPTIBLE.test(base)) {
    throw new Error(
      `Écriture refusée dans « ${base} » : seules riz_de_niono_tests ` +
        'et rdn_eph_* (si BASES_EPHEMERES est définie) sont acceptées par les scripts.',
    );
  }
}

/**
 * Vérifie qu'une base peut servir aux tests automatisés (qui créent et suppriment des données) :
 * nom terminé par « _tests », non protégée.
 */
export function verifierBaseDeTests(base: string, contexte: ContexteGardeFou = contexteCourant()): void {
  verifierConnexionAutorisee(base, contexte);
  if (estBaseProtegee(base, contexte)) throw new Error(`Tests refusés sur la base protégée « ${base} ».`);
  if (!/_tests$/.test(base)) throw new Error(`Tests refusés : « ${base} » ne se termine pas par _tests.`);
}

/** Vérifie qu'un script peut supprimer cette base : bases éphémères uniquement. */
export function verifierBaseSupprimable(base: string, contexte: ContexteGardeFou = contexteCourant()): void {
  verifierBaseInscriptible(base, contexte);
  if (!MOTIF_BASE_EPHEMERE.test(base)) throw new Error(`Suppression refusée : « ${base} » n'est pas une base éphémère.`);
}

let prochaineBaseFixe = 0;

/**
 * Nom d'une base éphémère, pris dans la liste fixe BASES_EPHEMERES : sans elle, aucune base n'est créée.
 * L'appelant doit vider la base avant usage (supprimerBaseEphemere).
 */
export function nomBaseEphemere(): string {
  const fixes = configuration.basesEphemeres;
  if (!fixes.length) throw new Error('Aucune base temporaire autorisée : BASES_EPHEMERES est vide.');
  const nom = fixes[prochaineBaseFixe];
  if (!nom) throw new Error(`BASES_EPHEMERES épuisée (${fixes.length} bases) : en déclarer davantage.`);
  if (!MOTIF_BASE_EPHEMERE.test(nom) || nom.length > LONGUEUR_MAX_NOM_BASE) throw new Error(`Base éphémère invalide : ${nom}`);
  prochaineBaseFixe += 1;
  return nom;
}
