/**
 * Configuration transitoire : domaines techniques différents (riz-de-niono.web.app → onrender.com).
 * Le cookie devient un cookie tiers : SameSite=None et Secure obligatoires ; CORS avec identifiants
 * limité aux origines déclarées. Safari/iOS bloque ces cookies (docs/v2/12, D1) : ce test vérifie la
 * configuration serveur, pas le comportement des navigateurs.
 * Vérifie aussi que SameSite=None sans Secure est refusé au démarrage.
 * Utilisation : npm run test:domaines
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { after, before, describe, it } from 'node:test';

import { demarrerScenario, verifierPreflight } from './aides/domaines.js';

const FRONTEND = 'https://riz-de-niono.web.app';
const SECOND_FRONTEND = 'https://riz-de-niono.firebaseapp.com';
let scenario: Awaited<ReturnType<typeof demarrerScenario>>;

before(async () => {
  scenario = await demarrerScenario({
    frontend: FRONTEND,
    env: {
      COOKIE_SAMESITE: 'none',
      COOKIE_SECURISE: 'oui',
      COOKIE_DOMAINE: '',
      ORIGINES_AUTORISEES: `${FRONTEND},${SECOND_FRONTEND}`,
      URL_FRONTEND: FRONTEND,
    },
  });
});

after(async () => {
  await scenario?.arreter();
});

describe('Domaines techniques (cookie tiers)', () => {
  it('pose un cookie HttpOnly, Secure, SameSite=None, sans domaine partagé', async () => {
    const { reponse, cookie, csrf } = await scenario.connexion();
    const ligne = reponse.cookies[0];
    assert.match(ligne, /HttpOnly/i);
    assert.match(ligne, /Secure/i);
    assert.match(ligne, /SameSite=None/i);
    assert.doesNotMatch(ligne, /Domain=/i);
    await scenario.appel('POST', '/auth/deconnexion', { entetes: { Cookie: cookie, 'X-CSRF-Token': csrf, Origin: FRONTEND } });
  });

  it('autorise les deux origines Firebase déclarées, et elles seules', async () => {
    await verifierPreflight(scenario.appel, FRONTEND);
    await verifierPreflight(scenario.appel, SECOND_FRONTEND);
    const autre = await scenario.appel('OPTIONS', '/auth/deconnexion', {
      entetes: { Origin: 'https://riz-de-niono-pirate.web.app', 'Access-Control-Request-Method': 'POST' },
    });
    assert.equal(autre.entetes.get('access-control-allow-origin'), null);
  });

  it('exige le jeton CSRF pour les écritures par cookie', async () => {
    const { cookie, csrf } = await scenario.connexion();
    const sans = await scenario.appel('POST', '/auth/deconnexion', { entetes: { Cookie: cookie, Origin: FRONTEND } });
    assert.equal(sans.statut, 403);
    assert.equal(sans.corps.erreur.code, 'csrf_invalide');
    assert.equal((await scenario.appel('POST', '/auth/deconnexion', { entetes: { Cookie: cookie, 'X-CSRF-Token': csrf, Origin: FRONTEND } })).statut, 204);
  });

  it('refuse au démarrage SameSite=None sans Secure', () => {
    const resultat = spawnSync(
      process.execPath,
      ['--import', 'tsx', '--eval', "import('./src/app.ts').then((m) => m.creerApplication())"],
      { env: { ...process.env, COOKIE_SAMESITE: 'none', COOKIE_SECURISE: 'non' }, encoding: 'utf8' },
    );
    assert.notEqual(resultat.status, 0);
    assert.match(resultat.stderr, /COOKIE_SAMESITE=none exige COOKIE_SECURISE=oui/);
  });
});
