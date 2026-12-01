# Riz de Niono V2 — Conception technique

Ce dossier consolide la conception technique de la V2 et les arbitrages validés.
La référence fonctionnelle est `../Riz_de_Niono_Cahier_des_charges_fonctionnel_V2.docx` (CDC V2).
En cas de contradiction avec les documents 01 à 06 de la V1, ce dossier et le CDC V2 prévalent.

Repères utilisés :
- **[C]** constat issu du code V1 ;
- **[E]** exigence du CDC V2 ;
- **[D]** décision validée (arbitrage) ;
- **[P]** proposition technique, à confirmer au moment du lot concerné.

| Document | Contenu |
|---|---|
| [01-arbitrages.md](01-arbitrages.md) | Décisions validées (A1 à A16) et corrections du 1er décembre 2026 |
| [02-architecture.md](02-architecture.md) | Architecture cible, modules, API, frontend de gestion, site public |
| [03-produits-stocks-reservations.md](03-produits-stocks-reservations.md) | Produits, formats, stock, réservations, mise en sacs, inventaires |
| [04-valorisation-et-couts.md](04-valorisation-et-couts.md) | Coût moyen pondéré, coût inconnu, régularisations, répartition |
| [05-argent-paiements-avoirs.md](05-argent-paiements-avoirs.md) | Paiements, affectations, avances, avoirs, remboursements, dépenses |
| [06-ventes-achats.md](06-ventes-achats.md) | Devis, commandes, livraisons, ventes, retours ; achats, réceptions |
| [07-production-transformation.md](07-production-transformation.md) | Opérations agricoles souples, transformation, mise en sacs intégrée |
| [08-site-web-et-transverses.md](08-site-web-et-transverses.md) | Site public, administration, notifications, recherche, documents, droits, sécurité |
| [09-migration.md](09-migration.md) | Bases, sauvegardes, mécanisme et plan de migration |
| [10-tests.md](10-tests.md) | Stratégie et scénarios de tests |
| [11-plan-implementation.md](11-plan-implementation.md) | Lots 0 à 10 |
| [12-difficultes-et-risques.md](12-difficultes-et-risques.md) | Difficultés techniques restantes et propositions |
| [13-lot-0-fondations.md](13-lot-0-fondations.md) | Réalisation du lot 0 : bases, sauvegarde, migrations, sécurité, CI |

## Statut

- V1 sauvegardée : branche `v1` et tag `v1.0.0` (commit `da8578d`). `main` reste sur la V1 jusqu'à la validation de la V2.
- Tous les développements V2 se font sur la branche `v2`.
- Lot 0 autorisé le 1er décembre 2026. Les lots suivants nécessitent une autorisation explicite.

## Principe directeur

La complexité doit être prise en charge par le système, et non par l'utilisateur.
Les noms techniques restent dans le code ; les interfaces utilisent un français courant
(« Mettre en sacs », « Format de vente », « Recevoir un paiement », « Argent à payer », « Corriger le stock »).
