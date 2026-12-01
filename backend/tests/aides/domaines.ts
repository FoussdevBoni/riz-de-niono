/**
 * Aide des tests de configuration des domaines (docs/v2/13-lot-0-fondations.md).
 * Chaque fichier de test tourne dans son propre processus : les variables d'environnement
 * sont fixées ici avant le premier chargement de la configuration (imports dynamiques).
 */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface ScenarioDomaines {
  frontend: string;
  env: Record<string, string>;
}

export interface Reponse {
  statut: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  corps: any;
  cookies: string[];
  entetes: Headers;
}

export async function demarrerScenario(scenario: ScenarioDomaines) {
  Object.assign(process.env, scenario.env);
  const { creerApplication } = await import('../../src/app.js');
  const { configuration } = await import('../../src/config/configuration.js');
  const { connecterMongo, deconnecterMongo } = await import('../../src/database/connexionMongo.js');
  const { initialiserComptesTests } = await import('../../src/database/comptesTests.js');

  await connecterMongo(configuration.mongodbBaseTests);
  const { administrateur } = await initialiserComptesTests();
  const serveur: Server = creerApplication().listen(0);
  const url = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/api/v1`;

  async function appel(
    methode: string,
    chemin: string,
    { corps, entetes = {} }: { corps?: unknown; entetes?: Record<string, string> } = {},
  ): Promise<Reponse> {
    const reponse = await fetch(url + chemin, {
      method: methode,
      headers: { ...(corps === undefined ? {} : { 'Content-Type': 'application/json' }), ...entetes },
      body: corps === undefined ? undefined : JSON.stringify(corps),
    });
    const texte = await reponse.text();
    return { statut: reponse.status, corps: texte ? JSON.parse(texte) : undefined, cookies: reponse.headers.getSetCookie(), entetes: reponse.headers };
  }

  /** Connexion depuis le frontend déclaré : cookie de session et jeton CSRF. */
  async function connexion(): Promise<{ reponse: Reponse; cookie: string; csrf: string }> {
    const reponse = await appel('POST', '/auth/connexion', {
      corps: { email: administrateur.email, mot_de_passe: administrateur.mot_de_passe },
      entetes: { Origin: scenario.frontend },
    });
    assert.equal(reponse.statut, 200, JSON.stringify(reponse.corps));
    const ligne = reponse.cookies.find((element) => element.startsWith(`${configuration.cookieSession.nom}=`));
    assert.ok(ligne, 'cookie de session absent');
    return { reponse, cookie: ligne.split(';')[0], csrf: reponse.corps.csrf };
  }

  async function arreter(): Promise<void> {
    serveur.close();
    await deconnecterMongo();
  }

  return { appel, connexion, arreter, configuration };
}

/** Vérifie la réponse au contrôle préalable CORS d'une requête d'écriture avec identifiants. */
export async function verifierPreflight(appel: (m: string, c: string, o?: { entetes?: Record<string, string> }) => Promise<Reponse>, origine: string) {
  const reponse = await appel('OPTIONS', '/auth/deconnexion', {
    entetes: { Origin: origine, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,x-csrf-token' },
  });
  assert.equal(reponse.statut, 204);
  assert.equal(reponse.entetes.get('access-control-allow-origin'), origine);
  assert.equal(reponse.entetes.get('access-control-allow-credentials'), 'true');
  assert.match(reponse.entetes.get('access-control-allow-headers') ?? '', /X-CSRF-Token/);
  assert.match(reponse.entetes.get('vary') ?? '', /Origin/);
}
