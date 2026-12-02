# 02 — Architecture cible

## 1. Vue d'ensemble

```
site-web/ (public)                       frontend/ (gestion unique)
React + Vite, pré-rendu SEO              React 19, menu unique, cookie de session
        │  /api/v1/site/*  (public)              │  /api/v1/*  (authentifié)
        └───────────────────┬────────────────────┘
                  backend/  Express 5 (commun)
   Référentiel │ Opérations          │ Argent            │ Site web
   produits,   │ ventes, achats,     │ paiements,        │ pages, actualités,
   formats,    │ stock, production,  │ affectations,     │ médias, messages,
   tiers       │ transformation      │ avoirs, valeurs   │ devis public
   Transverses : accès, journal, notifications, documents, recherche, compteurs
                  MongoDB Atlas — une base par environnement (voir 09)
```

Principes :
- **Un backend, deux routeurs.** `/api/v1` (privé, session obligatoire sauf `/auth` et `/sante`) et `/api/v1/site` (public). Le routeur public a ses propres middlewares : limitation de débit, liste blanche des champs, idempotence, CORS limité au domaine du site.
- Les modules publics n'importent jamais un modèle métier : ils passent par des **projections dédiées** (`produitPublicService`, etc.).
- **Domaines distincts dans le code**, navigation unique dans l'interface.
- **Orchestrateurs** pour les saisies combinées (`venteRapideService`, `achatCompletService`, …) : ils appellent les services existants dans une seule transaction et vérifient la permission de chaque partie.
- Dépôt : `backend/`, `frontend/`, `site-web/`, sans workspace [D A12].

## 2. Cartographie des modules

| Module | Statut | Rôle |
|---|---|---|
| `produits` | Enrichi | référentiel commun, publication, seuil d'alerte, mode de valorisation des coproduits |
| `formats-produits` | **Nouveau** (collection dédiée, voir 03) | formats de vente, contenance figée |
| `categories-produits` | Conservé | |
| `stock` | Restructuré | stock par format, réservations, valeur ; mouvements enrichis |
| `reservations` | **Nouveau** | réservations par commande, transferts lors de la mise en sacs |
| `conditionnements` | **Nouveau** | mettre en sacs, vider des sacs, changer de format |
| `stock-initial` | **Nouveau** | enregistrement du stock d'ouverture, valorisé ou non |
| `inventaires` | Adapté | lignes par format, effet sur les réservations |
| `valorisation` | **Nouveau** | CMP, régularisations, historique des valorisations |
| `clients`, `fournisseurs` | Enrichis | téléphone E.164, e-mail, recherche, rapprochement |
| `devis` | **Nouveau** | manuels et venant du site, conversion unique |
| `commandes-clients` | Restructuré | réservations, cumuls, reliquat |
| `livraisons` | **Nouveau** | partielles, une vente par livraison |
| `ventes` | Adapté | directes ou issues d'une livraison, lignes par format |
| `retours-clients` | Enrichi | avoir ou remboursement |
| `achats` | Adapté | validation immédiate, cumuls reçus et payés |
| `receptions-achats` | **Nouveau** | réceptions partielles |
| `retours-fournisseurs` | **Nouveau** | |
| `paiements` | **Nouveau** (remplace `encaissements` et `reglements-fournisseurs`, routes de compatibilité conservées) | registre unique de l'argent, affectations |
| `avoirs` | **Nouveau** | avoirs clients et fournisseurs |
| `depenses` | Adapté | coût engagé, contexte facultatif, paiements séparés |
| `types-depenses`, `materiels` | Conservés | matériel commun |
| Production (7 modules) | Conservés et adaptés | opérations validables sans campagne, rattachement ultérieur |
| `operations-transformation` | Enrichi | plusieurs entrées et sorties, formats, frais, écarts qualifiés |
| `unites-transformation` | Conservé | libellé « Ateliers » à l'écran |
| `site-pages`, `site-actualites`, `medias`, `messages-site`, `site-parametres` | **Nouveaux** | administration du site |
| `site-public` | **Nouveau** | lectures publiques, demandes de devis, contact, collaborations |
| `notifications`, `taches-email` | **Nouveaux** | |
| `documents` | **Nouveau** | PDF numérotés et figés |
| `recherche` | **Nouveau** | recherche globale filtrée par droits et périmètre |
| `accueil`, `rapports` | Nouveaux (reprennent les trois tableaux de bord) | |
| `roles` | Enrichi | modèles de droits, nouveaux modules |
| `journal-operations` | Enrichi | phrase en langage courant |
| `parametres-entreprise` | Enrichi | logo, WhatsApp, informations fiscales configurables |
| `compteurs` | **Nouveau** (technique) | numérotation séquentielle |
| `migrations` | **Nouveau** (technique, lot 0) | suivi des migrations |

## 3. Organisation des API

API privée `/api/v1` : routes V1 conservées (même format d'erreur `{erreur:{code,message,details}}`, actions en `POST /ressource/:id/action`). Ajouts prévus :

```
POST /ventes/rapide                       vente + mise en sacs + paiement
POST /achats/complet                      achat + réception + paiement
POST /achats/:id/receptions               POST /achats/:id/retours
GET|POST /devis   POST /devis/:id/conversion   POST /devis/:id/statut
POST /commandes-clients/:id/livraisons    POST /commandes-clients/:id/reliquat/annulation
GET|POST /paiements   POST /paiements/:id/affectations   POST /paiements/:id/annulation
GET|POST /avoirs  POST /avoirs/:id/utilisations   POST /avoirs/:id/remboursements
POST /conditionnements   POST /stock-initial
PATCH /productions/:id/rattachement       PATCH /operations-agricoles/:id/rattachement
GET  /clients/rapprochement?telephone=&email=&nom=
GET  /recherche?q=   GET /accueil   GET /a-traiter   GET /rapports/:type
GET  /notifications  POST /notifications/:id/lecture
POST /documents/:type/:sourceId           GET /documents/:id/pdf
/site/admin/pages | actualites | medias | messages | parametres
GET  /roles/modeles
```

Toute création combinée ou publique accepte l'en-tête `Idempotency-Key` (voir 03 §6).

API publique `/api/v1/site` (sans session, contenus publiés uniquement, champs en liste blanche) :

```
GET  /site/pages/:cle   GET /site/actualites[/:slug]
GET  /site/produits[?q&categorie]   GET /site/produits/:slug
POST /site/devis   POST /site/contact   POST /site/collaborations
GET  /site/sitemap.xml   GET /site/parametres
```

## 4. Frontend de gestion

### Routes

```
/                Accueil (indicateurs, actions rapides, à traiter)
/ventes  /ventes/devis  /ventes/commandes  /ventes/clients  /ventes/paiements  /ventes/retours  /ventes/avoirs
/achats  /achats/fournisseurs  /achats/receptions  /achats/paiements  /achats/retours
/stock   /stock/produits  /stock/categories  /stock/mouvements  /stock/inventaires  /stock/mise-en-sacs
/depenses
/production   (récoltes, travaux, campagnes, champs, cultures, équipes, types de travaux)
/transformation (transformations, ateliers, résultats)
/site-web     (pages, actualités, médias, messages, collaborations, apparence)
/rapports
/parametres   (entreprise, profil, utilisateurs, droits, journal, matériel, types de dépenses)
Chaque module : /x, /x/nouveau, /x/:id (fiche), /x/:id/modifier
```

Les anciennes URL `/:activite/<module>/...` sont redirigées vers la nouvelle route, avec `?activite=` conservé comme filtre.

### Layout et navigation

- `EspaceTravailLayout` réutilisé avec un menu unique filtré par permission. `menusNavigation.ts` reste la source commune des menus et des gardes.
- Barre latérale : Accueil, Ventes, Achats, Produits et stocks, Dépenses, Production, Transformation, Site web, Rapports ; zone secondaire : Paramètres et profil.
- Téléphone : Accueil, Ventes, **Ajouter** (feuille d'actions rapides), Stock, Plus.

### Organisation interne

`src/modules/<module>/{pages,composants,services,types}` ; la règle ESLint pages → services → `clientHttp` est conservée.

### Composants nouveaux (limités au nécessaire)

| Composant | Rôle |
|---|---|
| `SelecteurAvecCreation` | recherche + création rapide en modale ; le formulaire parent est conservé, l'élément créé est sélectionné |
| `LignesArticles` | produit, format, quantité, prix proposé, stock libre affiché |
| `BlocPaiement` | payé entièrement, en partie, plus tard ; mode ; montant ; utilisation d'un avoir |
| `BlocReception` | reçu entièrement, en partie, plus tard |
| `BlocMiseEnSacs` | sacs par taille et reste en vrac, contrôle du total |
| `ChampActivite` | valeur déduite et modifiable |
| `ActionsFiche` | actions restantes depuis une fiche |
| `ListeATraiter`, `CentreNotifications` | accueil et notifications |

Les composants V1 (`ModaleEdition`, `BrouillonFormulaire`, `ChampCode`, `ChampSelection`, `Referentiel*`, `ActionGroupee`) sont conservés.

### Données, permissions, états

- TanStack Query introduit progressivement (lot 1 ou 2) pour l'invalidation croisée après les saisies combinées et l'interrogation des notifications [D A13].
- `RouteAutorisee` conservé ; hook `usePeut(module, action)` pour masquer les blocs combinés non autorisés. Le serveur reste l'unique garant.
- Messages d'erreur : `message` du serveur, rédigé pour indiquer l'action utile.
- Authentification par cookie HttpOnly et jeton CSRF en mémoire (lot 0, voir 13).

## 5. Site public `site-web/`

Pré-rendu des pages fixes et des fiches produits, panier de devis en `localStorage` sans compte client et hébergement sur un second site Firebase. Le client HTTP public omet les cookies de session.

### Arbitrage du 2 décembre 2026

Le site public utilise React, TypeScript strict, Vite, Tailwind CSS, React Router et TanStack Query. Les pages, composants, layouts, hooks, services API, types, navigation et utilitaires ont des responsabilités séparées. Les services API portent les appels HTTP. Le pré-rendu statique et l’hydratation partagent le rendu des pages publiques. Le chargement côté navigateur utilise TanStack Query.

La gestion conserve sa stack et son identité visuelle. Les pages et les composants spécifiques rejoignent leurs modules métier. TanStack Query porte les requêtes, le cache et les invalidations. Le hook `usePeut` centralise les vérifications côté interface. Le serveur continue de contrôler les droits.
