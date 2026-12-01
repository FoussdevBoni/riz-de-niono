# 05 — Argent : paiements, affectations, avances, avoirs, remboursements

## 1. Constat V1 [C]

- `encaissements` (`vente_id` obligatoire) et `reglements_fournisseurs` (`achat_id`) : un paiement = une opération, plafonnée au solde.
- `ventes.montant_encaisse` et `achats.montant_regle` sont des cumuls tenus dans la transaction du paiement.
- Les dépenses n'ont aucune notion de paiement ; `operations_agricoles.cout_main_oeuvre` est un champ isolé.
- Le trop-perçu client est calculé, pas tracé comme une opération.

## 2. Principe : un registre unique de l'argent

**Toute somme qui entre ou sort réellement est un document `paiements`, et seulement un.**
Les affectations, utilisations d'avoirs et rattachements ne sont **jamais** des mouvements d'argent.
La trésorerie, l'argent reçu et l'argent dépensé se calculent uniquement à partir de `paiements`.

### Collection `paiements` (nouvelle ; reprend `encaissements` et `reglements_fournisseurs`)

| Champ | Contenu |
|---|---|
| `reference` | `PAI-AAAA-NNNNN` (compteur) |
| `sens` | `entree`, `sortie` |
| `nature` | `client`, `fournisseur`, `depense`, `remboursement_client`, `remboursement_fournisseur`, `autre` |
| `tiers` | `{type: client | fournisseur | aucun, id}` |
| `montant` | > 0 |
| `date_paiement`, `mode` (`especes`, `virement`, `cheque`, `mobile_money`), `reference_externe` | |
| `contexte` | `{commande_id?, achat_id?, depense_id?, avoir_id?}` : document à l'origine, pour l'affichage et les avances |
| `montant_affecte` | Σ des affectations actives (cumul tenu en transaction) |
| `activite` | facultative |
| `cle_idempotence` | unique partiel |
| `statut` | `valide`, `annule` (+ `motif_annulation`, `annule_at`, `annule_par_id`) |
| `migre_de` | `{collection, id}` pour les paiements repris de la V1 |

Invariants : `0 ≤ montant_affecte ≤ montant` ; un paiement annulé n'a plus d'affectation active.

### Collection `affectations` (nouvelle)

| Champ | Contenu |
|---|---|
| `paiement_id` ou `avoir_id` | source : argent réel ou avoir |
| `cible` | `{type: vente | achat | depense, id}` |
| `montant` | > 0 |
| `mode` | `manuel`, `automatique` (avance à la livraison), `migration` |
| `statut` | `active`, `annulee` |
| `cle` | unique : `source:cible:origine` (empêche une double affectation par rejeu) |

Cumuls tenus dans la même transaction (mises à jour conditionnelles) :
- `ventes.montant_encaisse` = Σ affectations actives vers la vente (paiements **et** avoirs, ventilés en `montant_paye` / `montant_avoir`) ≤ total − retours ;
- `achats.montant_regle` ≤ total − retours fournisseur ;
- `depenses.montant_paye` ≤ montant.

Le solde d'un client ou d'un fournisseur est **toujours calculé** à partir de ces documents : aucun champ de solde librement modifiable.

## 3. Avances [D A7]

- Un paiement reçu sur une commande (avant livraison) est un paiement `client` avec `contexte.commande_id` et **sans affectation** : c'est une avance.
- À chaque livraison, la transaction de livraison affecte automatiquement les avances non affectées de la commande à la vente créée, **par ordre chronologique des paiements**, jusqu'au montant de la vente.
- L'affectation ne crée aucun paiement : l'argent n'est compté qu'une fois, à sa réception.
- L'utilisateur peut ensuite modifier une affectation depuis la fiche (annulation + nouvelle affectation, tracées).
- Un paiement reçu sans commande ni vente (client qui laisse de l'argent) est une avance au niveau du client, affectable à toute vente du client.
- Côté fournisseur : symétrique (avance sur un achat, affectée à la réception ou au paiement de l'achat).

## 4. Trop-perçu

Un montant payé non affecté reste visible sur la fiche client : « Argent déjà reçu, pas encore utilisé ». Il peut être :
- affecté à une vente ultérieure ;
- remboursé (paiement `remboursement_client` de sens `sortie`, avec affectation inverse du paiement d'origine via `contexte`) ;
- converti en avoir **uniquement** par une opération explicite et tracée (création d'avoir d'origine `trop_percu`, qui consomme la part non affectée du paiement).

## Avoirs

Collection `avoirs` (nouvelle) — clients et fournisseurs :

| Champ | Contenu |
|---|---|
| `reference` | `AV-AAAA-NNNNN` |
| `tiers` | client ou fournisseur |
| `origine` | `{type: retour_client | retour_fournisseur | trop_percu | geste_commercial, id}` |
| `montant_initial` | > 0, fixé à la création, **jamais modifiable** |
| `montant_utilise`, `montant_rembourse` | cumuls tenus en transaction |
| `statut` | `actif`, `solde`, `annule` |
| `date`, `motif`, `cle_idempotence`, auteur | |

Solde disponible = initial − utilisé − remboursé ≥ 0.

Cycle de vie :
- **Création** : uniquement par une opération source validée (retour avec option « avoir », conversion de trop-perçu, geste commercial avec permission `avoirs.validation`). Le montant est déduit de la source (valeur des lignes retournées, part non affectée du paiement).
- **Utilisation** : affectation `avoir_id → vente`, dans la transaction de la vente ou depuis la fiche vente. Aucun mouvement d'argent.
- **Remboursement** : paiement de sortie `remboursement_client` avec `contexte.avoir_id` ; `montant_rembourse` augmente dans la même transaction.
- **Annulation** : possible seulement si l'avoir n'a jamais été utilisé ni remboursé ; sinon, annuler d'abord les utilisations ou remboursements (contre-opérations tracées). L'annulation du retour source annule l'avoir dans la même transaction, sous la même condition.
- Les avoirs fournisseurs suivent les mêmes règles (utilisation sur un achat, remboursement par un paiement d'entrée `remboursement_fournisseur`).

## 5. Dépenses et coûts d'opérations payés en plusieurs fois

- Une **dépense** est un coût engagé : `montant`, contexte facultatif, `montant_paye` (cumul des affectations), `statut_paiement` calculé : `a_payer`, `partiel`, `paye`, `non_renseigne` (reprise V1 [D A6]).
- Chaque versement est un `paiement` `depense` de sortie, affecté à la dépense. Saisie rapide : « Payé maintenant » crée la dépense, le paiement et l'affectation dans une transaction.
- Les coûts d'opérations (main-d'œuvre d'un travail agricole, frais de transformation, frais de mise en sacs) **sont** des dépenses rattachées (`origine` et `incorporation`, voir 04 §8) : un seul document de coût, payé une ou plusieurs fois, retrouvé dans Dépenses sans ressaisie.
- Une dépense peut être liée à un fournisseur ; elle apparaît alors dans « Argent à payer » de ce fournisseur.

## 6. Annulations

- Annuler un paiement : statut `annule`, annulation de toutes ses affectations et recalcul des cumuls dans la même transaction. Le paiement reste dans l'historique ; les rapports à date restent reproductibles grâce à `annule_at`.
- Annuler une vente ou un achat : refusé tant que des affectations actives existent ; l'interface propose de les annuler (l'argent redevient une avance) ou de rembourser.
- Annuler une livraison : annule la vente et ses affectations automatiques ; les avances redeviennent non affectées.

## 7. Compatibilité V1

- `encaissements` et `reglements_fournisseurs` sont migrés dans `paiements` en conservant leurs `_id` (voir 09), avec une affectation `migration` vers la vente ou l'achat d'origine.
- Les routes `/encaissements` et `/reglements-fournisseurs` restent servies (façade sur `paiements`) jusqu'à la fin de la migration du frontend.
- Les permissions `encaissements.*` et `reglements_fournisseurs.*` restent valables et sont associées à la nature du paiement.

## 8. Permissions des saisies combinées

Chaque partie exige son droit : une vente rapide avec paiement exige `ventes.saisie`, `ventes.validation` et `encaissements.saisie`/`validation`. Sans le droit de paiement, l'interface masque le bloc et le serveur refuse toute requête qui le contient (`403`), sans enregistrer la vente.
