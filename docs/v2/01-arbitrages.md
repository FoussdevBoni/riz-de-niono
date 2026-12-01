# 01 — Arbitrages validés

Décisions prises le 1er décembre 2026 après examen du rapport de conception technique.

| # | Sujet | Décision [D] | Détail |
|---|---|---|---|
| A1 | Valorisation | Coût moyen pondéré (CMP) | Avec coût inconnu distinct du coût nul, valorisation provisoire et régularisations propagées : [04](04-valorisation-et-couts.md) |
| A2 | Réservations | Sacs disponibles **et** vrac nécessaire aux sacs manquants | Une réservation n'est ni une sortie ni une création de sacs : [03](03-produits-stocks-reservations.md#réservations) |
| A3 | Opérations sans activité | Périmètre « général » | Droit de périmètre dédié sur l'utilisateur : [08](08-site-web-et-transverses.md#périmètre-général) |
| A4 | Facturation | Une facture par livraison (donc par vente) | Devis et bon de commande restent globaux |
| A5 | Opérations agricoles | Validation sans campagne ni site quand les informations essentielles sont présentes | Rattachement ultérieur contrôlé : [07](07-production-transformation.md) |
| A6 | Paiements historiques | Statut « non renseigné » | Aucun paiement supposé |
| A7 | Avances | Affectation automatique par ordre chronologique | Modifiable ensuite, avec traçabilité |
| A8 | Avoirs clients | Utilisables sur de futures ventes ou remboursables | Avoir = document traçable, jamais un montant libre : [05](05-argent-paiements-avoirs.md#avoirs) |
| A9 | Domaines | Site public sur le futur domaine principal, logiciel sur `gestion.` | Domaines techniques conservés provisoirement |
| A10 | Authentification | Cookie HttpOnly + protection CSRF | Compatible avec les domaines et environnements : [13](13-lot-0-fondations.md#authentification) |
| A11 | Téléphones | E.164, indicatif malien (+223) par défaut | Autres pays acceptés |
| A12 | Workspace | Aucun workspace supplémentaire | `backend/`, `frontend/`, `site-web/` |
| A13 | Dépendances | Acceptées quand elles sont effectivement nécessaires | Chaque ajout est justifié dans le lot concerné |
| A14 | Fiscalité | Configurable, aucun taux supposé | Taux et mentions dans les paramètres, appliqués aux documents seulement s'ils sont configurés |
| A15 | Emballages | Suivi facultatif des sacs vides et autres emballages | Par format de vente |
| A16 | Disponibilité publique | Manuelle par défaut, automatique en option | Toujours qualitative, jamais de quantité publiée |

## Corrections du 1er décembre 2026 intégrées

1. **Réservations** : le vrac peut être réservé pour préparer des sacs manquants ; la même quantité n'est jamais promise deux fois ; la mise en sacs transfère atomiquement la réservation du vrac vers le format obtenu. Distinction présente / réservée / libre / à préparer / à obtenir.
2. **Agriculture** : une récolte réelle est disponible pour les autres activités même sans campagne ; les statistiques signalent leur caractère incomplet.
3. **Valorisation** : fondations dès la restructuration des stocks (lot 3) ; un coproduit sans prix n'est jamais supposé de valeur nulle.
4. **Migration des produits** : pas de conversion arbitraire en vrac ; références, unités, quantités et prix préservés ; aucune fusion automatique ; rapprochement ultérieur contrôlé ; unicité des formats y compris au sein d'un même produit.
5. **Argent** : soldes issus d'opérations traçables ; un seul registre des mouvements d'argent ; dépenses et coûts payables en plusieurs fois.
6. **Retenus** : stock initial dédié, dates prévues facultatives, notifications selon permissions **et** périmètre, médias publics séparés des justificatifs privés, documents commerciaux automatiques, recherche globale, modèles de droits, navigation unique, vocabulaire quotidien.
