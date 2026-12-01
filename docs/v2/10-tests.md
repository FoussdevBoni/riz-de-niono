# 10 — Stratégie de tests

## 1. Niveaux

| Type | Outil | Contenu |
|---|---|---|
| Unitaires | `node:test` | conversions de format en décimal, CMP et parts connue/provisoire/inconnue, plus fort reste, normalisation E.164, score de rapprochement, numérotation, messages du journal, garde-fou des bases, CSRF |
| Intégration | `node:test` + Atlas (`riz_de_niono_v2_tests`) | chaque route nouvelle ou modifiée ; les ~126 cas V1 rejoués en **non-régression**, adaptés seulement là où une règle change volontairement (documenté dans le test) |
| Transactionnels | idem | panne simulée au milieu d'une saisie combinée : aucune écriture partielle |
| Concurrence | `Promise.all` | voir §3 |
| Migration | base de test + jeu V1 copié | migration jouée deux fois, invariants, restauration |
| Permissions | idem | matrice routes × modèles de droits ; saisie combinée avec droit partiel ; recherche et notifications filtrées par périmètre |
| Sécurité | idem | liste blanche des routes publiques, cookies, CSRF, origines, limite de débit, injection d'opérateurs, justificatifs privés |
| Frontend | Vitest + Testing Library (à installer au lot 1) | composants de saisie, redirections, états d'erreur |
| Bout en bout | Playwright (à installer au lot 2) | scénarios de réception sur ordinateur et téléphone (375 px) |

## 2. Invariants vérifiés après chaque test d'intégration concerné

- Σ mouvements = `quantite_presente` par (produit, format).
- `quantite_reservee` = Σ réservations actives ; `reservee ≤ presente`.
- Cumuls de vente, d'achat, de dépense = Σ affectations actives.
- Solde d'avoir = initial − utilisé − remboursé ≥ 0.
- Trésorerie = Σ paiements valides (entrées − sorties).
- Somme des parts de coût = coût total réparti (au centime).

## 3. Concurrence

1. Deux commandes simultanées sur les derniers sacs et le dernier vrac : une seule réservation réussit pour chaque unité.
2. Deux livraisons simultanées de la même ligne : le cumul livré ne dépasse jamais la quantité.
3. Double conversion d'un devis : une seule commande.
4. Double affectation automatique d'une avance : un seul montant affecté.
5. Inventaire et vente concurrents : `stock_modifie` ou `stock_insuffisant`, jamais un stock incohérent.
6. Double envoi public avec la même `Idempotency-Key` : un seul devis.
7. Mise en sacs et vente directe concurrentes sur le même vrac.
8. Deux exécutions de migration simultanées : la seconde est refusée par le verrou.

## 4. Scénarios critiques avant mise en production (CDC §10 et compléments)

1. Démarrer sans champ, campagne ni atelier : créer un produit, acheter du riz, réceptionner, vendre, recevoir un paiement.
2. Publier puis retirer un produit sans perturber les opérations internes.
3. Vrac et sacs : convertir 250 kg en 10 sacs de 25 kg sans changer le total hors pertes déclarées.
4. Devis multiproduit, rapprochement du client, conversion unique, réservation (sacs + vrac à préparer), mise en sacs avec transfert de réservation, livraisons multiples, avances affectées sans doublon.
5. Achat partiellement reçu et payé, complété plus tard, soldes vérifiés.
6. Récolte et travail avec contexte ; récolte sans campagne puis rattachement ; transformation de paddy acheté sans le module Production.
7. Retour client avec avoir, utilisation de l'avoir sur une vente, remboursement du solde, tentative d'annulation refusée.
8. Dépense payée en trois fois ; trésorerie exacte.
9. Régularisation de coût après clôture d'une campagne dont une partie de la récolte a été transformée et vendue.
10. Permissions, annulations, inventaires, retours, historiques V1 toujours opérationnels.
11. Modifier une page du site, prévisualiser, publier ; aucune donnée privée accessible par les routes publiques.
12. Migration d'une copie de la production : tous les contrôles de 09 §5 verts.

## 5. Lot 0

Tests ajoutés : garde-fou des bases, sauvegarde/restauration sur base éphémère, mécanisme de migration (simulation, application, idempotence, checksum, verrou), cookies et CSRF, en-têtes HTTP, limitation des tentatives de connexion, contrôle d'origine. Détail et résultats : [13](13-lot-0-fondations.md).
