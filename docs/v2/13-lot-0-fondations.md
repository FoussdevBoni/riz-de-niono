# 13 — Lot 0 : fondations et sécurité

> **Remplacé le 2 décembre 2026** : le projet utilise deux bases au plus, `riz_de_niono` (principale) et `riz_de_niono_tests` (développement et tests). Les bases V2 et éphémères citées ci-dessous sont historiques ; voir 09.

Réalisé le 1er décembre 2026 sur la branche `v2`. Aucun déploiement, aucune migration de données, aucune écriture dans les bases V1.

## 1. Bases MongoDB

| Base | Rôle | État |
|---|---|---|
| `riz_de_niono` | production V1 | **lue seulement** (sauvegarde) |
| `riz_de_niono_tests` | tests V1 | absente du cluster au 1er décembre 2026 (aucune action) |
| `riz_de_niono_v2_dev` | développement V2 | créée par restauration de la sauvegarde de production (données de démonstration, 395 documents, 29 collections), contrôlée par empreintes |
| `riz_de_niono_v2_tests` | tests automatisés V2 | créée par les tests (comptes de tests et données préfixées) ; 31 collections, 134 documents après la suite finale |
| `rdn_v2_eph_*` | vérifications éphémères | créées puis supprimées par les tests et la vérification de sauvegarde |

Atlas limite les noms de base à 38 octets, d'où le préfixe court `rdn_v2_eph_`.
Le compte Atlas de l'application n'a pas le droit `dropDatabase` : une base éphémère est supprimée en supprimant ses collections.

### Garde-fou (`backend/src/database/gardeFouBases.ts`)

- `BASES_PROTEGEES` (défaut `riz_de_niono,riz_de_niono_tests`) : hors `NODE_ENV=production`, `connecterMongo` refuse ces bases. Levée ponctuelle : `AUTORISER_BASE_PROTEGEE=oui`.
- Écritures en masse (restauration) : uniquement `riz_de_niono_v2_dev`, `riz_de_niono_v2_tests`, `rdn_v2_eph_*`.
- Suppression : uniquement `rdn_v2_eph_*`.
- Bases de tests (`verifierBaseDeTests`, appelé par `initialiserComptesTests`) : nom terminé par `_tests`, non protégé, différent de la base de l'application.
- Script de copie `base:copier-tests` : hors production, cible limitée aux bases V2.
- Migrations : `--base` doit égaler `MONGODB_BASE`, puis garde-fou de connexion.
- Sauvegarde : seule opération autorisée sur une base protégée, en lectures seules.
- `BASES_EPHEMERES` (facultatif) : liste fixe de bases éphémères pour un utilisateur Atlas limité à des bases nommées.
- Valeurs par défaut de la configuration V2 : `riz_de_niono_v2_dev` et `riz_de_niono_v2_tests`.

### Droits MongoDB

Le compte Atlas utilisé a le rôle `readWriteAnyDatabase` (sans `dropDatabase`) : il pourrait techniquement écrire en production. Décision du 1er décembre 2026 : configuration conservée, risque accepté, non bloquant ; la protection repose sur le garde-fou ci-dessus (voir 12, D13).
- Le `.env` local pointait `MONGODB_BASE` sur la production : il vise désormais les bases V2 (voir 12, D6).

## 2. Sauvegarde et restauration

```
npm run base:sauvegarder -- --base <base> [--inclure-sessions] [--dossier <dossier>]
npm run base:verifier-sauvegarde -- --source <dossier>
npm run base:restaurer -- --source <dossier> --cible <base V2> [--remplacer]
```

- Export EJSON canonique (ObjectId, Decimal128, dates préservés), un `.jsonl` par collection trié par `_id`, définitions d'index, `manifeste.json` avec nombres et empreintes SHA-256.
- `sessions` et `jetons_reinitialisation` exclus par défaut.
- Restauration : vérification des empreintes avant écriture, base cible vide (ou `--remplacer`), index recréés, comparaison finale des nombres et empreintes du contenu restauré.
- Dossier `backend/sauvegardes/` exclu de Git (données métier et condensats de mots de passe).
- Première sauvegarde de production : `backend/sauvegardes/riz_de_niono/2026-12-01T20-56-09-588Z`, vérifiée par restauration éphémère (conforme), puis restaurée dans `riz_de_niono_v2_dev` (conforme).

## 3. Migrations

```
npm run migrations:etat -- --base riz_de_niono_tests
npm run migrations:appliquer -- --base riz_de_niono_tests [--confirmer]
npm run migrations:reprendre -- --base riz_de_niono_tests --migration NNN-nom
```

- `--base` doit être identique à `MONGODB_BASE` : la base visée est vérifiée explicitement ; le garde-fou s'applique en plus.
- Exécuteur : `backend/src/database/migrations/executeurMigrations.ts` ; registre : `backend/src/migrations/index.ts` (vide au lot 0).
- Collection `migrations` (empreinte, statut, durée, rapport, erreur) ; verrou `migrations_verrou` (30 min) ; simulation par défaut ; ordre strict ; empreinte modifiée ou échec bloquants ; reprise contrôlée d'un échec.

## Authentification

### Fonctionnement

| Transport | Usage | Écritures |
|---|---|---|
| Cookie HttpOnly `rdn_session` (`Path=/api/v1`) | frontend de gestion | exigent l'en-tête `X-CSRF-Token` |
| `Authorization: Bearer` | scripts, tests (connexion avec `"mode": "jeton"`) | sans CSRF (jamais envoyé automatiquement par un navigateur) |

- `POST /auth/connexion` : pose le cookie, renvoie `{expire_at, profil, csrf}` (le jeton n'est plus dans le corps, sauf `mode: "jeton"`).
- `GET /auth/session` (nouveau) : au rechargement de la page, renvoie `{profil, csrf}`.
- `POST /auth/deconnexion` : révoque la session et efface le cookie.
- Jeton CSRF dérivé du jeton de session (SHA-256 avec séparateur de domaine) : rien à stocker, stable pour tous les onglets, incalculable par une page tierce.
- Frontend : plus aucun jeton dans `localStorage` (l'ancienne clé est effacée au démarrage) ; requêtes `credentials: 'include'` ; jeton CSRF en mémoire.

### Configuration par environnement

| Environnement | `COOKIE_SAMESITE` | `COOKIE_SECURISE` | `COOKIE_DOMAINE` | Remarque |
|---|---|---|---|---|
| Développement local (relais Vite) | `lax` | `non` | vide | même origine via le relais |
| Domaines techniques (`web.app` / `onrender.com`) | `none` | `oui` | vide | cookie tiers : bloqué par Safari/iOS (voir 12, D1) |
| Cible : `gestion.<domaine>` / `api.<domaine>` | `lax` | `oui` | vide ou `.<domaine>` | recommandé avant toute mise en production V2 |

`SameSite=None` sans `Secure` est refusé au démarrage. `ORIGINES_AUTORISEES` doit contenir l'origine exacte du frontend.

### Autres protections HTTP

- `helmet` : `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `nosniff`, HSTS, etc. `x-powered-by` désactivé.
- Contrôle d'origine des écritures : origines déclarées, `URL_FRONTEND`, même hôte, ou absence d'en-tête Origin (scripts). Sinon `403 origine_refusee`.
- Limitation par adresse IP (`express-rate-limit`, mémoire de l'instance) : 10 connexions **échouées** / 15 min ; 10 demandes de réinitialisation / 15 min. Réponse `429 trop_de_tentatives`.
- CORS : `Access-Control-Allow-Credentials`, en-têtes `X-CSRF-Token`, `Idempotency-Key`, `X-Nom-Fichier` (ce dernier manquait en V1 pour les envois de fichiers entre domaines).
- Relais Vite : `changeOrigin: false` pour conserver l'en-tête Host (même origine reconnue).

## 5. Intégration continue

`.github/workflows/ci.yml` — vérifications seulement, aucun déploiement :
- sur `push` vers `v2`, `pull_request` vers `v2`/`main`, ou déclenchement manuel ;
- backend et frontend : `npm ci`, typecheck, lint, build ;
- base d'application `riz_de_niono_v2_dev` et base de tests `riz_de_niono_v2_tests` distinctes (exigé par le garde-fou) ;
- tests d'intégration (`npm run test:integration`, sans les tests d'envoi réel Resend/Cloudinary) seulement si le secret `MONGODB_URI_TESTS` existe dans GitHub, avec aussi `COMPTE_TEST_*`. Recommandation : utilisateur Atlas dédié, limité aux bases `riz_de_niono_v2_tests` et `rdn_v2_eph_*`.

## 6. Dépendances ajoutées

| Paquet | Version | Raison |
|---|---|---|
| `helmet` | 8.3.0 (exacte) | en-têtes de sécurité HTTP |
| `express-rate-limit` | 8.7.4 (exacte) | limitation des tentatives de connexion et de réinitialisation |

`npm audit` signale des vulnérabilités **préexistantes** dans les outils de développement (`cross-spawn`, `minimatch` via ESLint) ; non corrigées dans ce lot.

## 7. Exclusions Git

- racine : `~$*` (fichiers de verrouillage Office) et `sauvegardes/` (à tout niveau) ;
- `backend/sauvegardes/` ;
- vérifié par `git check-ignore` : `.env`, `.env.*` (sauf `.env.example` et `frontend/.env.production`, sans secret), sauvegardes `.jsonl`, fichiers `~$*`.

## 8. Tests — résultats définitifs (1er décembre 2026)

Suite complète `npm test`, exécutée seule sur `riz_de_niono_v2_tests` et des bases éphémères :
**140 tests, 55 suites : 140 réussis, 0 échec, 0 annulé, 0 ignoré.**

| Suite | Tests | Contenu |
|---|---|---|
| V1 (9 fichiers, dont services externes Resend/Cloudinary) | 105 | non-régression complète |
| `fondations.test.ts` | 15 | garde-fou (dont bases de tests), sauvegarde/restauration, migrations (simulation, ordre, idempotence, empreinte, échec et reprise, verrou, identifiants) |
| `securite.test.ts` | 12 | en-têtes, cookie HttpOnly, CSRF, mode jeton, contrôle d'origine, limitation des tentatives |
| `securiteDomainesCibles.test.ts` | 4 | `gestion.`/`api.` : cookie `Lax` + `Secure` + `Domain`, CORS avec identifiants, autres origines refusées, CSRF |
| `securiteDomainesTechniques.test.ts` | 4 | `web.app`/`onrender.com` : cookie `None` + `Secure`, deux origines Firebase seules, CSRF, refus de `None` sans `Secure` |

Adaptations des tests V1, sans désactivation :
- connexion avec `mode: "jeton"` (transport `Bearer` conservé pour les scripts et tests) ;
- 3 assertions des tableaux de bord complétées par `produit_nom` : comportement V1 voulu (commit `8aed5dc`, `avecNomsProduits` dans les contrôleurs, affiché par les pages), valeurs chiffrées inchangées.

Incidents d'exécution intermédiaires (non liés au code) : coupures DNS/réseau vers Atlas (14 tests annulés lors d'une exécution, tous réussis ensuite) ; interférence entre deux suites lancées simultanément (chaque suite réinitialise les comptes de tests) — les suites doivent être lancées l'une après l'autre (`--test-concurrency=1`).

Autres vérifications : typecheck, lint et build backend et frontend réussis ; parcours navigateur (connexion, rechargement, déconnexion avec CSRF, session refusée ensuite, aucun jeton dans `localStorage`, cookie illisible par la page) vérifié via le relais Vite.
