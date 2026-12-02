# Avancement de l'implémentation V2

Document unique de suivi et de reprise. Branche `v2`. Référence : CDC V2 + `docs/v2/01` à `13`.

## Règles de reprise

- Bases : `riz_de_niono_v2_dev` (dev), `riz_de_niono_v2_tests` (tests). Jamais `riz_de_niono` (production V1).
- Migrations : sauvegarde (`npm run base:sauvegarder -- --base <base>`), puis `npm run migrations:appliquer -- --base <base> --confirmer`. Base de tests : `MONGODB_BASE=riz_de_niono_v2_tests npm run migrations:appliquer -- --base riz_de_niono_v2_tests --confirmer`.
- Tests : une suite après l'autre (`--test-concurrency=1`), jamais deux exécutions en parallèle (comptes partagés). Atlas est lent (~15 s par test) et le réseau parfois coupé : relancer en cas d'erreur réseau.
- Écrire les gros fichiers avec l'outil d'écriture ou des scripts Python dans le dossier temporaire : les heredocs Bash échouent sur certains contenus.

## Écarts volontaires avec la documentation

- `stocks.quantite_presente` ; l'API expose aussi `quantite_disponible` = quantité libre (compatibilité).
- Registre de l'argent : pas de collection `paiements` unique. Les mouvements d'argent sont les encaissements (entrées clients, avec `affectations` aux ventes), les règlements fournisseurs (sorties) et les remboursements d'avoirs. Chaque somme n'existe qu'une fois ; affecter une avance ou utiliser un avoir n'est jamais un nouveau paiement.
- Livraisons, réservations, avoirs, devis, mise en sacs : collections dédiées. Réceptions et retours fournisseurs : sous-documents de l'achat.
- Statuts de commande V1 conservés (`en_cours`, `en_expedition`) et complétés (`partiellement_livree`, `soldee`).

## Fait (backend, commits sur `v2`)

- Lot 0 : fondations et sécurité (voir 13).
- Formats de vente (`formats_produits`, format d'origine créé avec le produit, routes `/produits/:id/formats`).
- Stock par (produit, format) : présent, réservé, libre, parts de coût connu / provisoire / inconnu, CMP au prorata ; mouvements enrichis ; migration `001` appliquée sur dev et tests.
- Réservations (sacs puis vrac pour sacs à préparer, réajustement après baisse), commandes V2 (réservation à la création, « réserver ce qui manque », livraisons partielles `POST /commandes-clients/:id/livraisons`, reliquat), livraisons (`/livraisons`, annulation tracée), une vente par livraison ; migration `002` appliquée sur dev et tests.
- Paiements reçus : avances sur commande ou client, affectation automatique chronologique à la livraison, affectation manuelle (`/encaissements/:id/affectations`).
- Mise en sacs / vidage / changement de format avec transfert de valeur et de réservation (`/stock/conditionnements`), stock initial (`/stock/initial`), stock par produits (`/stock/par-produits`).
- Clients et fournisseurs enrichis : téléphone E.164, e-mail, recherche `?q=`, rapprochement (`/rapprochement`).
- Devis (`/devis`) : manuels, statuts, notes, conversion unique en commande avec création ou rapprochement du client.
- Avoirs (`/avoirs`) : création (retour, geste commercial), utilisation sur vente, remboursement, annulation contrôlée ; retours clients avec traitement `avoir` / `remboursement`.
- Vente rapide (`POST /ventes/rapide`) : client existant ou nouveau, mise en sacs, paiement, avoir, en une transaction.
- Nouveaux modules de permission : devis, conditionnements, avoirs, retours_fournisseurs, site_web, messages_site, rapports.
- Achats : schéma préparé (format par ligne, quantités reçues/retournées, réceptions et retours en sous-documents) ; règlement validé dans une transaction (`enregistrerValideDansTransaction`).
- A3 : l'API et les pages « Opérations générales » couvrent les achats et dépenses sans activité, avec un droit explicite sur l'utilisateur. Les règlements fournisseurs héritent du périmètre de l'achat. Le filtre `activite=general` cible ces opérations. Le formulaire utilisateur expose le droit. La migration 003 attribue le droit aux administrateurs existants sans écraser une attribution explicite.
- Vérifications A3 : tests API des achats, règlements et dépenses générales réussis sur `riz_de_niono_v2_tests`. Migration 003 appliquée sur dev et tests après sauvegardes et contrôle des empreintes.
- Démarrage de l'API rétabli après correction des sous-schémas Mongoose des conditionnements et des avoirs.
- Réceptions d'achat par lots depuis la fiche. Les quantités, les entrées en stock valorisées et le journal sont enregistrés en une transaction. Le test ciblé vérifie le reliquat, le dépassement et l'absence d'entrée en double après reprise.
- Choix du format dans les lignes d'achat. Le test ciblé vérifie le format du mouvement, la conversion en quantité de base et la valorisation. Les lignes existantes sans format utilisent le format d'origine.

- Achat combiné depuis le formulaire existant : brouillon en option, validation, réception totale ou partielle et règlement dans une même transaction. Tests V2 réussis sur la reprise idempotente et l’annulation complète en cas de dépassement du solde.
- Retours fournisseurs depuis la fiche : quantités plafonnées au reçu, sorties au CMP par format, historique, incidence sur le solde et traçabilité du remboursement ou de l’avoir. Test V2 réussi pour un retour sur achat réglé et sa reprise sans double remboursement.

- Navigation commune dans le menu existant et tableau de bord à l’accueil. Les anciennes URL de tableau de bord redirigent vers la vue filtrée correspondante.

- Site public React/Vite dans `site-web/`, avec panier de devis en localStorage, rendu HTML au build, sitemap et hébergement statique Firebase. Le catalogue consulte l’API publique à l’ouverture de la page. Selon l’arbitrage validé, le HTML indexable est régénéré lors du prochain build contrôlé. Pour le build, `SITE_API_URL` désigne l’API publique, `VITE_SITE_API_URL` son adresse pour le navigateur et `SITE_URL` l’origine du site. Aucun déploiement effectué.
- Administration intégrée : édition, aperçu et historique des pages et actualités, brouillon distinct, publication avec contrôle de révision, catalogue et formats depuis la fiche produit, médiathèque publique séparée, messages et notifications internes. Devis publics et manuels accessibles dans Ventes, avec notes, prix et conversion en commande.
- Tests V2 réussis pour les contenus publiés, la projection du catalogue, les devis et messages publics et leur reprise sans doublon. Migration 004 appliquée sur dev et tests après sauvegarde et contrôle des empreintes. Elle complète le rôle administrateur ; les autres rôles restent configurables depuis l’interface existante.

- Dépenses : paiements successifs et annulation tracée depuis la fiche. La dépense et ses règlements sont distincts. Les anciens dossiers sans paiement saisi restent « Non renseigné ». Le test V2 vérifie le cumul, le dépassement, la reprise et la contre-écriture.

- Commandes : réservation du stock depuis la fiche, livraison totale ou partielle, historique des livraisons, annulation d’une livraison ou du reliquat. L’avance est saisissable depuis la commande ou le client et affectée à la livraison. Un test V2 vérifie réservation, avance, livraison partielle idempotente et avoir sans double comptage.
- Avoirs clients : liste, création, utilisation, remboursement et annulation depuis la gestion. Stocks initiaux et conditionnements : saisie et historique accessibles dans les rubriques Stock existantes.

## Revue des travaux repris après `79c823f`

Constats :
- Les fonctionnalités métier ajoutées sont globalement correctes : 151 tests sur 152 réussis.
- Le test manquant était un test du site placé dans la suite Achats, déplacé depuis.
- Les récoltes et travaux sans campagne, ainsi que leur rattachement ultérieur, sont conservés tels quels.

Écarts corrigés :
- **Site public.** La logique du site était concentrée dans `modules/site/siteRoutes.ts`, sans contrôleur ni service. Elle est désormais découpée en couches dans `modules/site-web` : modèles, services public et gestion, contrôleurs, routes.
- **Limite d'envois.** Elle était calculée sur l'adresse du serveur du site, si bien que tous les visiteurs partageaient la même limite. Elle porte maintenant sur l'adresse du visiteur, que le serveur du site transmet avec la clé partagée `SITE_CLE_SERVEUR` (en-têtes `X-Site-Cle` et `X-Site-Client`).
- **Notifications et recherche globale.** Ces fichiers ponctuels sont devenus des modules en couches (`modules/notifications`, `modules/recherche`). Les liens pointent vers les nouvelles adresses.
- **Navigation.** Elle conservait les espaces par activité. Elle est remplacée par la navigation unique du CDC §09 (Ventes, Achats, Produits et stocks, Dépenses, Production, Transformation, Site web, Rapports, Paramètres), avec les mêmes classes visuelles. L'activité devient un filtre de liste (`?activite=`). Les anciennes adresses `/:activite/<module>` sont redirigées.
- **Accès direct à l'API.** Sept pages appelaient `clientHttp` directement, contrairement à la règle ESLint. Elles passent désormais par des services de module : avoirs, devis, opérations de stock, gestion du site, notifications, recherche, paiements de dépenses.
- **Accueil global.** Ajout de `GET /accueil` : ventes, argent reçu, argent dépensé, reste à recevoir, reste à payer, et liste « À traiter » filtrée par droits et périmètre. Les tableaux de bord par activité restent disponibles en onglets.
- **Stock par format dans les formulaires de vente.** Choix du format, quantité libre par format, mise en sacs pendant la vente, client créé à la volée avec rapprochement, paiement total, partiel ou plus tard. La fiche produit liste les formats avec le stock présent, réservé et libre.
- **Paramètres de l'entreprise.** Ajout du WhatsApp et des informations fiscales (NIF, RCCM, taux de TVA facultatif, mentions). Aucun taux n'est supposé.
- **Tests.** Nouvelle suite `tests/siteWeb.test.ts` (`npm run test:site`) : brouillon et publication avec révision, projection publique, devis et messages idempotents, champ piège, limite par visiteur relayé, notifications, recherche et accueil.

- **Suite (2 déc. 2026).** Stock par format avec filtres « sous le seuil » et « en stock ». Mise en sacs et stock de départ en fenêtres de saisie. Dates prévues de réception et de paiement des achats, avec un filtre de suivi partagé avec l'accueil. Création rapide de fournisseur. Commandes avec date et lieu de livraison. Paramètres WhatsApp et fiscaux. Administration complète du site : apparence, retrait, images, messages rattachables, médiathèque. Notifications avec compteur.
- **Rapports.** Le module `/rapports/:type` couvre dix rapports. Le coût des ventes est rattaché à la date de la vente ou du retour. Le résultat est masqué tant que moins de 95 % du coût est connu. La page Rapports permet l'export CSV. Tests `tests/rapports.test.ts`, dont la vente rapide. Vérifié dans le navigateur sur ordinateur et téléphone.

- Journal : phrases générées par action et par type de document dans la liste et la fiche. Les anciens événements sont couverts. Deux tests API ciblés réussis sur la base V2 de tests.

- **Retours fournisseurs (2 déc. 2026).** Les nouveaux avoirs et remboursements sont enregistrés dans `avoirs` et `paiements` pendant la transaction de retour. La fiche Achat affiche la référence et permet d’annuler le retour. Le rapport Argent reprend les remboursements reçus depuis le registre des paiements. La migration 005 conserve les identifiants et les affectations historiques, sans réécrire les achats ni les mouvements de stock. Simulation, insertion et rejeu vérifiés sur une base V2 éphémère. La simulation sur `riz_de_niono_v2_dev` n’a trouvé aucun avoir ni remboursement historique à reprendre. Sur la base de tests V2, le scénario ciblé a vérifié les annulations, le refus tant que l’avoir est utilisé et le rétablissement du stock.

## Reprise des frontends après audit

- Les arbitrages du 2 décembre 2026 figurent dans la conception V2. Les pages métier de gestion ont rejoint leurs modules. Le changement conserve les classes visuelles du dashboard.
- TanStack Query est raccordé aux lectures génériques, aux disponibilités et au compteur de notifications. Le hook `usePeut` est utilisé par les gardes et les écrans d’administration du site. La migration des autres contrôles et des invalidations par domaine reste à poursuivre.
- Le code applicatif du site public est passé à TypeScript strict, avec Tailwind CSS, React Router et TanStack Query. Le build utilise toujours un pré-rendu statique. Le catalogue public est paginé, le devis charge les pages suivantes, et le build exige les trois URL de configuration du site.
- L’inventaire relève et valide les quantités physiques par format, avec compatibilité pour les lignes historiques sans format. Le test multi-format et la suite Inventaires/Dépenses (14 tests) ont réussi sur la base V2 de tests. Il reste à couvrir la réduction d’une réservation active pendant un comptage.

- Une dépense avec paiement peut être validée en une seule transaction. Le test ciblé a vérifié le plafond et la reprise sans doublon sur la base V2 de tests.

## Reste à faire

- Achats : vérifier dans le navigateur l’annulation des retours et le rapprochement du rapport Argent avec le registre des remboursements. Le remboursement ultérieur d’un avoir fournisseur reste à relier au registre des paiements.
- Modèles de rôles modifiables pour les fonctions métier.
- Tests d'intégration des nouveaux parcours et non-régression complète. Les scénarios de commercialisation ont été alignés sur les réservations et la modification avant livraison. Vérification globale en cours.
- Rejouer les suites Achats et Inventaires/Dépenses après les corrections du test de visibilité des achats sans site et de l'ordre de validation des dépenses de production. Les tests ciblés ajoutés après la première exécution ont réussi.
- Dépenses : vérifier en recette la saisie unique avec paiement et consolider les flux dans les rapports. Valorisation provisoire des récoltes et régularisations propagées (lot 7) ; vérifier la transformation enrichie.
- Transverses : documents PDF, modèles de droits, alertes (stock bas, livraisons et réceptions en retard) en notifications.
- Site web : authentification et URL signées pour les justificatifs privés historiques, notifications e-mail, tests de téléversement et validation complète dans le navigateur.
- Frontend de gestion : création rapide de produit dans les formulaires.
- Vérification globale, navigateur, build, push.

## Blocages

- Arbitrage validé pour la reprise des avoirs et remboursements fournisseurs historiques dans les registres.
