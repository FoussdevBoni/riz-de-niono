/**
 * Tests de sécurité du lot 0 (docs/v2/13-lot-0-fondations.md) : en-têtes HTTP, cookie de session
 * HttpOnly, protection CSRF, contrôle d'origine, limitation des tentatives.
 * Base Atlas de tests V2 (MONGODB_BASE_TESTS) ; les sessions ouvertes sont fermées à la fin.
 * Utilisation : npm run test:securite
 */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';

import { creerApplication, type OptionsApplication } from '../src/app.js';
import { configuration } from '../src/config/configuration.js';
import { connecterMongo, deconnecterMongo } from '../src/database/connexionMongo.js';
import { initialiserComptesTests, type CompteTest } from '../src/database/comptesTests.js';

interface Reponse {
  statut: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  corps: any;
  cookies: string[];
  entetes: Headers;
}

const serveurs: Server[] = [];
let urlApi: string;
let administrateur: CompteTest;

function demarrer(options?: OptionsApplication): string {
  const serveur = creerApplication(options).listen(0);
  serveurs.push(serveur);
  return `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/api/v1`;
}

async function appel(
  url: string,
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

/** Valeur « nom=valeur » du cookie de session, à renvoyer dans l'en-tête Cookie. */
function cookieSession(reponse: Reponse): string {
  const cookie = reponse.cookies.find((ligne) => ligne.startsWith(`${configuration.cookieSession.nom}=`));
  assert.ok(cookie, 'cookie de session absent');
  return cookie.split(';')[0];
}

async function connexionNavigateur(url = urlApi): Promise<{ cookie: string; csrf: string }> {
  const reponse = await appel(url, 'POST', '/auth/connexion', {
    corps: { email: administrateur.email, mot_de_passe: administrateur.mot_de_passe },
  });
  assert.equal(reponse.statut, 200, JSON.stringify(reponse.corps));
  return { cookie: cookieSession(reponse), csrf: reponse.corps.csrf };
}

before(async () => {
  await connecterMongo(configuration.mongodbBaseTests);
  ({ administrateur } = await initialiserComptesTests());
  urlApi = demarrer();
});

after(async () => {
  for (const serveur of serveurs) serveur.close();
  await deconnecterMongo();
});

describe('En-têtes HTTP', () => {
  it('pose les en-têtes de sécurité et masque la technologie du serveur', async () => {
    const reponse = await appel(urlApi, 'GET', '/sante');
    assert.equal(reponse.statut, 200);
    assert.equal(reponse.entetes.get('x-content-type-options'), 'nosniff');
    assert.match(reponse.entetes.get('content-security-policy') ?? '', /default-src 'none'/);
    assert.match(reponse.entetes.get('strict-transport-security') ?? '', /max-age=/);
    assert.equal(reponse.entetes.get('x-powered-by'), null);
  });
});

describe('Session par cookie HttpOnly et CSRF', () => {
  it('connexion navigateur : cookie HttpOnly, jeton absent du corps, jeton CSRF renvoyé', async () => {
    const reponse = await appel(urlApi, 'POST', '/auth/connexion', {
      corps: { email: administrateur.email, mot_de_passe: administrateur.mot_de_passe },
    });
    assert.equal(reponse.statut, 200);
    const cookie = reponse.cookies.find((ligne) => ligne.startsWith(`${configuration.cookieSession.nom}=`))!;
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.match(cookie, /Path=\/api\/v1/);
    assert.equal(reponse.corps.jeton, undefined);
    assert.equal(typeof reponse.corps.csrf, 'string');
    assert.equal(reponse.corps.profil.email, administrateur.email);
    await appel(urlApi, 'POST', '/auth/deconnexion', { entetes: { Cookie: cookieSession(reponse), 'X-CSRF-Token': reponse.corps.csrf } });
  });

  it('relit la session au rechargement de la page (profil et même jeton CSRF)', async () => {
    const { cookie, csrf } = await connexionNavigateur();
    const reponse = await appel(urlApi, 'GET', '/auth/session', { entetes: { Cookie: cookie } });
    assert.equal(reponse.statut, 200);
    assert.equal(reponse.corps.csrf, csrf);
    assert.equal(reponse.corps.profil.email, administrateur.email);
    assert.equal((await appel(urlApi, 'GET', '/profil', { entetes: { Cookie: cookie } })).statut, 200);
    await appel(urlApi, 'POST', '/auth/deconnexion', { entetes: { Cookie: cookie, 'X-CSRF-Token': csrf } });
  });

  it('refuse une écriture par cookie sans jeton CSRF ou avec un jeton faux', async () => {
    const { cookie, csrf } = await connexionNavigateur();
    const sans = await appel(urlApi, 'POST', '/auth/deconnexion', { entetes: { Cookie: cookie } });
    assert.equal(sans.statut, 403);
    assert.equal(sans.corps.erreur.code, 'csrf_invalide');
    const faux = await appel(urlApi, 'PATCH', '/profil', { corps: { nom: 'Pirate' }, entetes: { Cookie: cookie, 'X-CSRF-Token': `${csrf}x` } });
    assert.equal(faux.statut, 403);
    assert.equal(faux.corps.erreur.code, 'csrf_invalide');
    await appel(urlApi, 'POST', '/auth/deconnexion', { entetes: { Cookie: cookie, 'X-CSRF-Token': csrf } });
  });

  it('déconnexion : session révoquée et cookie effacé', async () => {
    const { cookie, csrf } = await connexionNavigateur();
    const reponse = await appel(urlApi, 'POST', '/auth/deconnexion', { entetes: { Cookie: cookie, 'X-CSRF-Token': csrf } });
    assert.equal(reponse.statut, 204);
    assert.ok(reponse.cookies.some((ligne) => ligne.startsWith(`${configuration.cookieSession.nom}=;`) && /Expires=Thu, 01 Jan 1970/.test(ligne)));
    const apres = await appel(urlApi, 'GET', '/auth/session', { entetes: { Cookie: cookie } });
    assert.equal(apres.statut, 401);
    assert.equal(apres.corps.erreur.code, 'session_invalide');
  });

  it('mode jeton (scripts) : jeton dans le corps, sans cookie, sans CSRF requis', async () => {
    const connexion = await appel(urlApi, 'POST', '/auth/connexion', {
      corps: { email: administrateur.email, mot_de_passe: administrateur.mot_de_passe, mode: 'jeton' },
    });
    assert.equal(connexion.statut, 200);
    assert.equal(typeof connexion.corps.jeton, 'string');
    assert.equal(connexion.cookies.length, 0);
    const entetes = { Authorization: `Bearer ${connexion.corps.jeton}` };
    assert.equal((await appel(urlApi, 'GET', '/profil', { entetes })).statut, 200);
    assert.equal((await appel(urlApi, 'POST', '/auth/deconnexion', { entetes })).statut, 204);
  });

  it('refuse un mode de connexion inconnu et une session absente', async () => {
    const mode = await appel(urlApi, 'POST', '/auth/connexion', {
      corps: { email: administrateur.email, mot_de_passe: administrateur.mot_de_passe, mode: 'autre' },
    });
    assert.equal(mode.statut, 422);
    assert.equal((await appel(urlApi, 'GET', '/auth/session')).statut, 401);
  });
});

describe("Contrôle d'origine", () => {
  it('refuse une écriture venant d’une origine inconnue, même avant la connexion', async () => {
    const reponse = await appel(urlApi, 'POST', '/auth/connexion', {
      corps: { email: administrateur.email, mot_de_passe: administrateur.mot_de_passe },
      entetes: { Origin: 'https://site-malveillant.example' },
    });
    assert.equal(reponse.statut, 403);
    assert.equal(reponse.corps.erreur.code, 'origine_refusee');
    assert.equal(reponse.entetes.get('access-control-allow-origin'), null);
  });

  it('accepte la même origine que l’API (relais du frontend en développement)', async () => {
    const origine = new URL(urlApi).origin;
    const reponse = await appel(urlApi, 'POST', '/auth/connexion', {
      corps: { email: administrateur.email, mot_de_passe: 'mauvais-mot-de-passe' },
      entetes: { Origin: origine },
    });
    assert.equal(reponse.statut, 401);
  });

  it('laisse passer les lectures quelle que soit l’origine (sans en-têtes CORS)', async () => {
    const reponse = await appel(urlApi, 'GET', '/sante', { entetes: { Origin: 'https://site-malveillant.example' } });
    assert.equal(reponse.statut, 200);
    assert.equal(reponse.entetes.get('access-control-allow-origin'), null);
  });
});

describe('Limitation des tentatives', () => {
  it('bloque après trop de connexions échouées ; les connexions réussies ne comptent pas', async () => {
    const url = demarrer({ limites: { connexionsEchouees: 3, reinitialisations: 2 } });
    for (let i = 0; i < 4; i += 1) {
      const { cookie, csrf } = await connexionNavigateur(url);
      await appel(url, 'POST', '/auth/deconnexion', { entetes: { Cookie: cookie, 'X-CSRF-Token': csrf } });
    }
    const echec = { corps: { email: administrateur.email, mot_de_passe: 'mauvais-mot-de-passe' } };
    for (let i = 0; i < 3; i += 1) assert.equal((await appel(url, 'POST', '/auth/connexion', echec)).statut, 401);
    const bloque = await appel(url, 'POST', '/auth/connexion', echec);
    assert.equal(bloque.statut, 429);
    assert.equal(bloque.corps.erreur.code, 'trop_de_tentatives');
    // Même avec le bon mot de passe, l'adresse reste bloquée pendant la fenêtre.
    const bonMotDePasse = await appel(url, 'POST', '/auth/connexion', {
      corps: { email: administrateur.email, mot_de_passe: administrateur.mot_de_passe },
    });
    assert.equal(bonMotDePasse.statut, 429);
  });

  it('limite les demandes de réinitialisation du mot de passe', async () => {
    const url = demarrer({ limites: { connexionsEchouees: 3, reinitialisations: 2 } });
    const demande = { corps: { email: `inconnu.${Date.now().toString(36)}@riz-de-niono.test` } };
    assert.equal((await appel(url, 'POST', '/auth/reinitialisation', demande)).statut, 202);
    assert.equal((await appel(url, 'POST', '/auth/reinitialisation', demande)).statut, 202);
    const bloque = await appel(url, 'POST', '/auth/reinitialisation', demande);
    assert.equal(bloque.statut, 429);
    assert.equal(bloque.corps.erreur.code, 'trop_de_tentatives');
  });
});
