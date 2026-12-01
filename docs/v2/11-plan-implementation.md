# 11 — Plan d'implémentation

Chaque lot : non-régression complète, tests propres au lot, aucune migration de production, revue avant le lot suivant.

| Lot | Objectif | Contenu | Migration | Critères de réussite | Risques |
|---|---|---|---|---|---|
| **0. Fondations et sécurité** | Sécuriser | bases V2 dev et tests, garde-fou des bases protégées, sauvegarde et restauration vérifiées, mécanisme de migration, CI sans déploiement, `helmet`, limitation des connexions, cookie HttpOnly + CSRF, contrôle d'origine, exclusions Git | aucune | CI verte, restauration prouvée, tests V1 verts sur la base V2 | régression de connexion |
| **1. Navigation unifiée** | Gain ergonomique sans changer les données | routes et menu uniques, redirections, accueil global, « à traiter » simple, barre mobile, vocabulaire, recherche des tiers, TanStack Query, Vitest | aucune | toutes les capacités V1 joignables, anciennes URL redirigées | gardes de routes |
| **2. Saisie combinée** | Supprimer les doubles saisies | « Enregistrer » qui valide, vente + paiement, achat + réception + paiement complets, créations rapides, activité facultative et déduite, périmètre général, dépenses sans campagne, tiers enrichis et rapprochement, modèles de droits, Playwright | légère (tiers, rôles) | scénario 1 sans production | périmètre général |
| **3. Formats, stock par format, valorisation (fondations)** | Stock réel et valeurs | `formats_produits`, stock par format, mouvements enrichis, statut de coût, CMP, stock initial, conditionnements, inventaires par format, rapprochement contrôlé de produits | **produits, stocks, mouvements** | scénario 3, invariants de stock et de valeur | double comptage |
| **4. Devis, commandes, réservations, livraisons, argent** | Cycle commercial | devis manuels, réservations sacs + vrac, transfert à la mise en sacs, livraisons partielles, `paiements` + `affectations`, avances, avoirs, remboursements, retours enrichis | **commandes, ventes, encaissements** | scénarios 4 et 7, concurrence | concurrence |
| **5. Achats avancés** | Symétrie fournisseurs | réceptions partielles, avances, retours et avoirs fournisseurs, dépenses payées en plusieurs fois, dates prévues | **achats, règlements, dépenses** | scénarios 5 et 8 | moyen |
| **6. Production et transformation** | Usage facultatif | validation sur informations essentielles, rattachement ultérieur, travaux avec travailleurs et dépenses rattachées, transformation multi-entrées/sorties, mise en sacs intégrée, frais, écarts qualifiés | transformations, coûts de main-d'œuvre | scénario 6 | moyen |
| **7. Régularisations et rapports** | Chiffres fiables | valorisation provisoire des récoltes, clôture, régularisations propagées, répartition des coproduits, rapports et rentabilité conditionnelle | aucune | scénario 9, exemple 250 k / 150 k / 40 k | complexité de propagation |
| **8. Site web** | Acquisition | CMS, médiathèque, messages, publication des produits, API publique, `site-web/`, devis public, notifications de demandes | aucune | scénarios 2 et 11 | fuite de données |
| **9. Transverses** | Finition | documents PDF, notifications et e-mails d'alerte, journal lisible, recherche globale | aucune | facture sans ressaisie | numérotation |
| **10. Recette et bascule** | Mise en production | recette avec M. SACKO, migration d'une copie de la production, bascule | **production** | scénario 12 et tous les autres | fenêtre de bascule |

Dépendances : 0 → 1 → 2 → 3 → 4 → 5 → 6 → 7 ; 8 peut démarrer après 1 ; 9 après 4.
Les fondations de valorisation sont dans le lot 3 [D] ; les régularisations complètes et rapports dans le lot 7.
