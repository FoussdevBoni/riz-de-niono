# Avancement de l'implémentation V2

Document unique de suivi et de reprise. Branche `v2`. Référence : CDC V2 + `docs/v2/01` à `13`.

## Règles de reprise

- Bases : `riz_de_niono_v2_dev` (dev), `riz_de_niono_v2_tests` (tests). Jamais `riz_de_niono` (production V1).
- Migrations : `npm run migrations:appliquer -- --base <base> --confirmer` (sauvegarde d'abord : `npm run base:sauvegarder -- --base <base>`). Pour la base de tests : `MONGODB_BASE=riz_de_niono_v2_tests npm run migrations:appliquer -- --base riz_de_niono_v2_tests --confirmer`.
- Tests : suites l'une après l'autre (`--test-concurrency=1`), jamais deux exécutions en parallèle (comptes de tests partagés).
- Écart volontaire avec la doc : champ `stocks.quantite_presente` (l'API expose aussi `quantite_disponible` = quantité libre, pour compatibilité).

## Fait

- Lot 0 : fondations et sécurité (voir 13).
- Formats de vente (`formats_produits`, format d'origine créé avec le produit), stock par (produit, format) avec réservé et parts de coût (connu / provisoire / inconnu), mouvements enrichis (format, contenance figée, quantité de base, valeur). Migration `001-formats-et-stocks` appliquée sur dev et tests.

## En cours

- Branchement des modules existants sur le nouveau stock (tests ciblés).

## Reste à faire

- Backend : API formats, mise en sacs, stock initial, réservations, devis, commandes V2, livraisons, paiements/affectations/avoirs, réceptions, retours fournisseurs, dépenses payées, opérations agricoles sans campagne, transformation enrichie, valorisation, notifications, recherche, documents PDF, rapports, modèles de droits, périmètre général, site web (CMS, médias, messages, API publique).
- Frontend : navigation unifiée, accueil global, formulaires combinés, créations rapides, pages des nouveaux modules, administration du site.
- Site public `site-web/`.
- Vérification globale, non-régression, navigateur, commit et push.

## Blocages

Aucun.
