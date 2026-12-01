# 08 — Site web public et fonctions transversales

## 1. Site public

Pages [E] : Accueil, À propos, Nos activités, Nos produits, Détail produit, Demande de devis, Actualités, Contact.

Inspiré de Kolon Agri, sans le reproduire :
- pages fixes à sections typées (aucun HTML libre), brouillon séparé de la version publiée, prévisualisation, historique limité à 20 versions, contrôle de révision concurrente ;
- médiathèque avec vérification du type réel, taille limitée, protection des médias utilisés ;
- catalogue alimenté par `produits.publication` et `formats_produits.publie` : recherche, filtres, prix affiché ou « Prix sur demande », disponibilité qualitative manuelle par défaut, automatique en option [D A16] ;
- demande de devis multiproduit sans compte, référence renvoyée, notification à l'équipe ;
- contact, WhatsApp, formulaire « Collaborer avec nous » (fourniture, distribution, service, partenariat). Pas de CRM partenaires.

Non repris de Kolon Agri : mise en relation, annuaire de partenaires, rôles CMS séparés, second dashboard.

## 2. Administration intégrée

| Donnée du site | Où elle se gère |
|---|---|
| Produits publiés | Produits (onglet « Sur le site ») |
| Demandes de devis | Ventes → Devis |
| Clients, fournisseurs issus du site | leurs fiches |
| Pages, actualités, médias, messages, collaborations, apparence, SEO | Site web |
| Coordonnées officielles | Paramètres de l'entreprise (mutualisées) |

Collections : `site_pages`, `site_actualites`, `medias`, `messages_site`, `site_parametres`.

## 3. Sécurité du site

- Routeur `/api/v1/site` distinct ; projections en liste blanche testées ; contenus publiés uniquement.
- Jamais exposés : quantités, coûts, prix d'achat, clients, fournisseurs, commandes, utilisateurs.
- Limite de débit par IP (10 envois / 15 min par formulaire), champ piège, délai minimal de saisie, taille de requête limitée, `Idempotency-Key`.
- Médias publics et justificatifs privés strictement séparés : dossiers Cloudinary distincts, justificatifs en diffusion authentifiée et URL signées de courte durée, collections distinctes.

## 4. Notifications

- Collection `notifications` : `type`, `lien`, `cle_dedoublonnage` (unique), `destinataires` résolus à la création, `lu_par[]`.
- Destinataires : utilisateurs actifs ayant la **permission** du module concerné **et** le **périmètre** (activité, site, périmètre général) couvrant le document [D].
- Événements : nouvelle demande de devis, message, collaboration (interne + e-mail) ; stock sous le seuil, livraisons prévues, marchandises attendues, paiements prévus (interne, e-mail configurable).
- Rappels de date seulement si la date est réellement enregistrée.
- E-mails envoyés par une file `taches_email` (tentatives, état), jamais dans la transaction métier.

## 5. Recherche globale

`GET /recherche?q=` interroge clients, fournisseurs, produits, devis, commandes, ventes, achats par référence, nom, téléphone normalisé. Chaque résultat est filtré par permission et périmètre côté serveur, avec les mêmes fonctions que les listes.

## 6. Accès et droits

- Matrice module × action et périmètres activité / site conservés [C].
- Modèles de droits modifiables : responsable, commercial, gestionnaire de stock, agent de production, agent de transformation, gestionnaire du site (`modeles_roles`, copiés dans `roles` à la création d'un rôle).
- Nouveaux modules de permission : devis, livraisons, réceptions, conditionnements, stock initial, paiements, avoirs, valorisation, site web, notifications, rapports, documents.

### Périmètre général

[D A3] Champ `perimetre_general` sur l'utilisateur. Une opération sans activité (ou sans site, pour le filtrage par site) n'est visible et modifiable que par les utilisateurs ayant ce droit. Les filtres de liste ajoutent `{activite: null}` uniquement pour eux.

## 7. Paramètres

Identité, logo, coordonnées, WhatsApp, devise, informations fiscales configurables (aucun taux supposé [D A14]). Paramètres éditoriaux du site séparés.

## 8. Journal

Chaque entrée garde ses champs techniques et reçoit un `message` en langage courant généré à partir d'un modèle par action (« Awa a reçu un paiement de 50 000 F de Boubacar Traoré pour la commande CMD-2026-00012 »).

## 9. Rapports et accueil

Accueil : ventes, argent reçu et dépensé, reste à recevoir, à payer, tâches à traiter, actions rapides personnalisables. Rapports : ventes, achats, dépenses, paiements, argent à recevoir et à payer, stocks par format et réservations, production, transformation, coûts, résultats issus du site (lien demande → commande → vente). Rentabilité affichée seulement si les coûts sont suffisamment fiables (voir 04 §2) ; les flux d'argent ne sont jamais présentés comme un bénéfice.

## 10. Sécurité des API privées

Cookie HttpOnly + CSRF, en-têtes HTTP, limitation des tentatives de connexion, contrôle d'origine : réalisés au lot 0 (voir 13).
