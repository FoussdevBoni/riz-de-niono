import { configuration } from '../config/configuration.js';

/**
 * Garde-fou des bases MongoDB (docs/v2/09-migration.md §1).
 *
 * La V2 partage le cluster Atlas de la V1. Hors production, elle refuse toute connexion à une base
 * protégée (production et tests de la V1), sauf levée explicite AUTORISER_BASE_PROTEGEE=oui.
 * Les scripts qui vident ou remplacent une base n'acceptent en plus qu'une base V2 non protégée.
 */

/**
 * Bases éphémères : seules bases que les scripts peuvent supprimer. Nom court, car Atlas limite
 * les noms de base à 38 octets (rdn_v2_eph_<usage>_<suffixe>).
 */
const MOTIF_BASE_EPHEMERE = /^rdn_v2_eph_[a-z0-9_]+$/;
/** Bases que la V2 peut remplir ou remplacer : développement, tests et bases éphémères de vérification. */
const MOTIF_BASE_V2_INSCRIPTIBLE = /^riz_de_niono_v2_(dev|tests)$|^rdn_v2_eph_[a-z0-9_]+$/;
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
      `Connexion refusée à la base protégée « ${base} » (V1) hors production. ` +
        'Utiliser riz_de_niono_v2_dev ou riz_de_niono_v2_tests (MONGODB_BASE / MONGODB_BASE_TESTS).',
    );
  }
}

/** Vérifie qu'un script peut écrire en masse dans cette base (restauration, copie). */
export function verifierBaseInscriptible(base: string, contexte: ContexteGardeFou = contexteCourant()): void {
  if (estBaseProtegee(base, contexte)) throw new Error(`Écriture refusée : « ${base} » est une base protégée.`);
  if (!MOTIF_BASE_V2_INSCRIPTIBLE.test(base)) {
    throw new Error(
      `Écriture refusée dans « ${base} » : seules riz_de_niono_v2_dev, riz_de_niono_v2_tests ` +
        'et rdn_v2_eph_* sont acceptées par les scripts.',
    );
  }
}

/**
 * Vérifie qu'une base peut servir aux tests automatisés (qui créent et suppriment des données) :
 * nom terminé par « _tests », non protégée, différente de la base de l'application.
 */
export function verifierBaseDeTests(
  base: string,
  baseApplication: string = configuration.mongodbBase,
  contexte: ContexteGardeFou = contexteCourant(),
): void {
  verifierConnexionAutorisee(base, contexte);
  if (estBaseProtegee(base, contexte)) throw new Error(`Tests refusés sur la base protégée « ${base} ».`);
  if (!/_tests$/.test(base)) throw new Error(`Tests refusés : « ${base} » ne se termine pas par _tests.`);
  if (base === baseApplication) throw new Error(`Tests refusés : « ${base} » est aussi la base de l'application.`);
}

/** Vérifie qu'un script peut supprimer cette base : bases éphémères uniquement. */
export function verifierBaseSupprimable(base: string, contexte: ContexteGardeFou = contexteCourant()): void {
  verifierBaseInscriptible(base, contexte);
  if (!MOTIF_BASE_EPHEMERE.test(base)) throw new Error(`Suppression refusée : « ${base} » n'est pas une base éphémère.`);
}

let prochaineBaseFixe = 0;

/**
 * Nom d'une base éphémère unique (38 octets au plus), par exemple rdn_v2_eph_restaurati_mf3k2a1z.
 * Avec BASES_EPHEMERES, les noms sont pris dans cette liste fixe (utilisateur Atlas restreint) :
 * l'appelant doit alors vider la base avant usage (supprimerBaseEphemere).
 */
export function nomBaseEphemere(usage: string): string {
  const fixes = configuration.basesEphemeres;
  if (fixes.length) {
    const nom = fixes[prochaineBaseFixe];
    if (!nom) throw new Error(`BASES_EPHEMERES épuisée (${fixes.length} bases) : en déclarer davantage.`);
    if (!MOTIF_BASE_EPHEMERE.test(nom) || nom.length > LONGUEUR_MAX_NOM_BASE) throw new Error(`Base éphémère invalide : ${nom}`);
    prochaineBaseFixe += 1;
    return nom;
  }
  const suffixe = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
  const libelle = usage.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 12);
  const nom = `rdn_v2_eph_${libelle}_${suffixe}`;
  if (nom.length > LONGUEUR_MAX_NOM_BASE) throw new Error(`Nom de base trop long : ${nom}`);
  return nom;
}
