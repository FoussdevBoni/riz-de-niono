/**
 * Configuration cible de production (docs/v2/13-lot-0-fondations.md, A9) :
 * logiciel sur gestion.<domaine>, API sur api.<domaine> (même site) → cookie SameSite=Lax, Secure,
 * domaine partagé ; CORS limité au frontend déclaré ; CSRF obligatoire.
 * Domaine d'exemple réservé (exemple.test), aucune requête externe.
 * Utilisation : npm run test:domaines
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { demarrerScenario, verifierPreflight } from './aides/domaines.js';

const FRONTEND = 'https://gestion.riz-de-niono.exemple.test';
let scenario: Awaited<ReturnType<typeof demarrerScenario>>;

before(async () => {
  scenario = await demarrerScenario({
    frontend: FRONTEND,
    env: {
      COOKIE_SAMESITE: 'lax',
      COOKIE_SECURISE: 'oui',
      COOKIE_DOMAINE: '.riz-de-niono.exemple.test',
      ORIGINES_AUTORISEES: FRONTEND,
      URL_FRONTEND: FRONTEND,
    },
  });
});

after(async () => {
  await scenario?.arreter();
});

describe('Domaines cibles (gestion.<domaine> / api.<domaine>)', () => {
  it('pose un cookie HttpOnly, Secure, SameSite=Lax, limité à /api/v1 et au domaine partagé', async () => {
    const { reponse, cookie, csrf } = await scenario.connexion();
    const ligne = reponse.cookies[0];
    assert.match(ligne, /HttpOnly/i);
    assert.match(ligne, /Secure/i);
    assert.match(ligne, /SameSite=Lax/i);
    assert.match(ligne, /Domain=\.?riz-de-niono\.exemple\.test/i);
    assert.match(ligne, /Path=\/api\/v1/);
    assert.match(ligne, /Expires=/);
    assert.equal(reponse.corps.jeton, undefined);
    await scenario.appel('POST', '/auth/deconnexion', { entetes: { Cookie: cookie, 'X-CSRF-Token': csrf, Origin: FRONTEND } });
  });

  it('autorise le frontend déclaré en CORS avec identifiants', async () => {
    await verifierPreflight(scenario.appel, FRONTEND);
    const lecture = await scenario.appel('GET', '/sante', { entetes: { Origin: FRONTEND } });
    assert.equal(lecture.entetes.get('access-control-allow-origin'), FRONTEND);
  });

  it('refuse une autre origine, y compris un sous-domaine non déclaré', async () => {
    for (const origine of ['https://riz-de-niono.exemple.test', 'https://pirate.riz-de-niono.exemple.test', 'http://gestion.riz-de-niono.exemple.test']) {
      const preflight = await scenario.appel('OPTIONS', '/auth/connexion', { entetes: { Origin: origine, 'Access-Control-Request-Method': 'POST' } });
      assert.equal(preflight.entetes.get('access-control-allow-origin'), null, origine);
      const ecriture = await scenario.appel('POST', '/auth/connexion', { corps: { email: 'x@exemple.test', mot_de_passe: 'y' }, entetes: { Origin: origine } });
      assert.equal(ecriture.statut, 403, origine);
      assert.equal(ecriture.corps.erreur.code, 'origine_refusee');
    }
  });

  it('exige le jeton CSRF pour les écritures du frontend, même depuis l’origine déclarée', async () => {
    const { cookie, csrf } = await scenario.connexion();
    const sans = await scenario.appel('POST', '/auth/deconnexion', { entetes: { Cookie: cookie, Origin: FRONTEND } });
    assert.equal(sans.statut, 403);
    assert.equal(sans.corps.erreur.code, 'csrf_invalide');
    const avec = await scenario.appel('POST', '/auth/deconnexion', { entetes: { Cookie: cookie, 'X-CSRF-Token': csrf, Origin: FRONTEND } });
    assert.equal(avec.statut, 204);
    assert.match(avec.cookies[0] ?? '', /Domain=\.?riz-de-niono\.exemple\.test/i);
  });
});
