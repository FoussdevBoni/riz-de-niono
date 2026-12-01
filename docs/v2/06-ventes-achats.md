# 06 — Ventes, clients, achats, fournisseurs

## 1. Relations

```
Devis 1─0..1 Commande 1─* Livraison 1─1 Vente 1─* Retour client ─0..1 Avoir
                 1─* Réservation              Vente *─* Paiement / Avoir   (via affectations)
                 1─* Paiement (avance)
Vente directe (sans commande) ─* Mouvement de stock   ;  Livraison ─* Mouvement de stock
Achat 1─* Réception ─* Mouvement   ;  Achat 1─* Retour fournisseur   ;  Achat *─* Paiement (affectations)
```

## 2. Clients et fournisseurs (enrichis)

Ajouts : `telephone_normalise` (E.164, +223 par défaut, autres pays acceptés [D A11]), `email` (minuscules), `entreprise`, `ville`, `notes`, `type` (`particulier`, `entreprise`), `origine` (`manuel`, `site`, `migration`).

- Index : `telephone_normalise`, `email` (**non uniques**), index texte sur `nom` et `entreprise`.
- Rapprochement (`GET /clients/rapprochement`) : score par même téléphone (fort), même e-mail (fort), nom proche (faible). Le système **propose**, l'utilisateur décide ; jamais de fusion automatique.
- Création rapide depuis une vente, un devis, un achat : formulaire réduit (nom, téléphone), contrôle de doublon avant création.
- Les soldes (argent reçu, à recevoir, avances, avoirs) sont toujours calculés (voir 05).

## 3. Devis (nouveau)

| Champ | Contenu |
|---|---|
| `reference` | `DEV-AAAA-NNNNN` |
| `origine` | `site`, `manuel` |
| `demandeur` | nom, entreprise, téléphone (+ normalisé), e-mail, lieu de livraison, message — photo de la demande |
| `client_id` | nul tant que la demande n'est pas qualifiée |
| `lignes[]` | `ligne_id`, `produit_id`, `format_id`, `quantite`, `prix_propose`, nom et libellé de format figés |
| `statut` | `nouvelle`, `en_traitement`, `envoye`, `accepte`, `refuse`, `expire`, `converti`, `abandonne` |
| `valide_jusqu_au`, `assigne_a_id`, `notes_internes[]`, `historique[]` | |
| `commande_id` | unique partiel : **conversion unique** |
| `cle_idempotence`, `ip_hash` | demandes publiques |

Règles :
- Un devis ne réserve rien [E].
- Conversion : une transaction crée la commande (prix et quantités convenus) et passe le devis à `converti` sous la condition `statut ≠ converti` ; rapprochement ou création du client dans le même parcours.
- Un devis converti est en lecture seule.

## 4. Commandes (restructurées)

Champs : `reference`, `client_id`, `devis_id`, `date_commande`, `date_livraison_prevue` (facultative), `lignes[]{ligne_id, produit_id, format_id, quantite, prix_unitaire, quantite_livree, quantite_annulee}`, `montant_total`, `statut` (`confirmee`, `partiellement_livree`, `livree`, `soldee`, `annulee`), `en_preparation`.

- Quantités réservées, à préparer et à obtenir : calculées depuis `reservations` (voir 03).
- Invariant par ligne : livrée + annulée ≤ quantité (mise à jour conditionnelle).
- Annuler le reliquat (`soldee`) libère les réservations restantes ; les livraisons déjà faites restent [E].
- Depuis la fiche : réserver ce qui manque, mettre en sacs, livrer, recevoir un paiement, imprimer, annuler le reliquat.

## 5. Livraisons (nouveau)

Champs : `reference` `BL-…`, `commande_id`, `date`, `lignes[]{ligne_commande_id, produit_id, format_id, quantite}`, `vente_id`, `cle_idempotence`, statut validable.

Validation, en une transaction :
1. Sorties de stock : consommation des réservations de la commande, puis du stock libre.
2. `quantite_livree += q` sous la condition livrée + q ≤ quantité − annulée.
3. Création de la vente (une par livraison ; `ventes.livraison_id` unique partiel).
4. Affectation automatique des avances de la commande (voir 05 §3).
5. Mise à jour du statut de la commande.
6. Facture générée à la demande ou automatiquement selon les paramètres (une par livraison [D A4]).

Annulation : contre-écritures, annulation de la vente et des affectations automatiques, réservations restaurées si la commande est encore ouverte et le stock présent.

## 6. Ventes (adaptées)

- `livraison_id` (unique partiel) remplace l'unicité de `commande_id` ; `commande_id` est conservé.
- Lignes par format ; prix proposé (prix du format, sinon du produit), modifiable avant validation.
- Vente directe : ne consomme que du stock libre ; peut inclure une mise en sacs réellement effectuée.
- Saisie unique : client (sélection ou création), lignes, paiement (entièrement, en partie, plus tard), utilisation d'un avoir ; reste à payer calculé.

## 7. Retours clients (enrichis)

Ajouts : `traitement` : `avoir`, `remboursement`, `aucun` (échange ou geste sans effet financier) ; `avoir_id` ou `paiement_id`.
Quantité revendable → entrée de stock au coût de la sortie d'origine ; le reste est tracé sans entrée. Liens vers la vente originale conservés [C].

## 8. Achats (adaptés)

- « Enregistrer » valide directement ; brouillon disponible en option.
- `activite` et contexte (site, campagne, unité) facultatifs, déduits quand ils sont certains.
- Lignes : produit et format, ou prestation libre (non stockable) ; `quantite_recue`, `quantite_retournee` par ligne.
- `date_reception_prevue`, `date_paiement_prevue` facultatives.
- `statut_reception` calculé : `aucune`, `partielle`, `complete`, `sans_stock`.
- Saisie unique : fournisseur (sélection ou création), lignes, réception (tout, partie, plus tard), paiement (tout, partie, plus tard).

## 9. Réceptions (nouveau)

`achat_id`, `date`, `lignes[]{ligne_achat_id, format_id, quantite}`, `cle_idempotence`. Chaque réception crée les entrées de stock valorisées (voir 04) ; `quantite_recue` est incrémentée sous la condition reçue + q ≤ commandée − retournée.

## 10. Retours fournisseurs (nouveau)

`achat_id`, lignes limitées à reçue − déjà retournée, sorties de stock au CMP, `traitement` : `avoir`, `remboursement`, `aucun`.

## 11. Documents commerciaux

Devis, bon de commande, bon de livraison, facture et reçu générés à partir des données existantes, sans ressaisie. Numérotation par `compteurs` attribuée **à la validation** (pas de trou dans les factures). Le document produit est figé (`documents.instantane`, empreinte SHA-256). Mentions fiscales seulement si configurées [D A14].
