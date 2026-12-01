# 03 — Produits, formats, stocks et réservations

## 1. Constat V1 [C]

- `produits` : `code` unique, `nom`, `categorie_id`, `unite_stock` (libre : kg, sac, pièce, litre…), `activites`, `stockable`, `prix_vente`, `actif`. L'unité est figée dès le premier mouvement.
- `stocks` : un solde global par produit (`quantite_disponible`, `version`), mis à jour par `$inc` atomique ; sortie conditionnelle `$gte` → `409 stock_insuffisant`.
- `mouvements_stock` : `sens`, `quantite` positive, `origine_type` / `origine_id` / `ligne_id`, `cle_mouvement` unique (idempotence), `annule_mouvement_id` (contre-écriture), auteur.
- Aucune notion de format, de réservation ni de valeur.

## 2. Produits

`produits` est **conservé et enrichi** :

| Champ ajouté | Rôle |
|---|---|
| `seuil_alerte` | en unité de base, facultatif |
| `mode_valorisation_coproduit` | `non_defini` (défaut), `valeur_reference`, `sans_valeur` (voir 04) |
| `valeur_reference` | valeur unitaire de référence pour répartir les coûts, facultative |
| `publication` | `publie`, `slug`, `slugs_precedents[]`, `nom_public`, `description`, `media_ids[]`, `affichage_prix` (`masque`, `affiche`, `sur_demande`), `disponibilite_publique` (`manuelle` : `disponible`, `sur_commande`, `indisponible` ; ou `auto`), `seo`, `publie_at` |
| `schema_version` | suivi des migrations |

Règles :
- `unite_stock` reste l'**unité de base** du produit et reste figée après le premier mouvement [C].
- La publication est explicite et indépendante de l'usage interne ; archiver un produit le dépublie sans effacer son historique ni son slug.
- Index : `code` unique (existant), `publication.slug` unique partiel, `publication.publie`.

## 3. Formats de vente : collection `formats_produits`

Les formats sont une **collection dédiée** et non un tableau intégré au produit.
Raison : un index unique MongoDB sur un champ de tableau n'empêche pas les doublons **à l'intérieur d'un même document** ;
une collection permet des index composés qui garantissent l'unicité à la fois entre produits et au sein d'un produit, et donne aux stocks et mouvements une référence stable.

| Champ | Contenu |
|---|---|
| `_id` | identifiant du format |
| `produit_id` | produit |
| `type` | `vrac` (quantité libre en unité de base) ou `contenant` (sac, carton, bidon…) ou `unite` (le produit est déjà compté dans sa propre unité : pièce, sac historique, litre…) |
| `libelle`, `libelle_normalise` | « Sac de 25 kg » ; forme normalisée pour l'unicité |
| `reference` | référence de vente, unique |
| `contenance` | quantité en unité de base par unité de format ; `1` pour `vrac` et `unite` |
| `prix_vente` | facultatif |
| `emballage_produit_id`, `emballage_format_id` | sac vide consommé à la mise en sacs, facultatif [D A15] |
| `est_format_origine` | vrai pour le format créé par la migration à partir du produit V1 |
| `publie`, `actif` | |
| `premier_mouvement_at` | renseigné au premier mouvement ; fige `contenance`, `type` et `produit_id` |

Index et unicité :
- `(produit_id, libelle_normalise)` unique ;
- `reference` unique partiel (si renseignée) ;
- `(produit_id)` unique partiel `{type: 'vrac'}` : un seul vrac par produit ;
- `(produit_id)` unique partiel `{est_format_origine: true}` ;
- `(produit_id, type, contenance)` unique partiel `{actif: true, type: 'contenant'}` : pas deux sacs actifs de même contenance.

Règles :
- Contenance > 0, en Decimal128. **Figée dès le premier mouvement** : pour changer de contenance, créer un nouveau format et archiver l'ancien. Les anciens mouvements gardent leur `contenance_appliquee` [E].
- Un format utilisé ne peut être qu'archivé.
- Le vrac n'existe que si le produit se mesure en quantité continue ; il n'est jamais créé d'office pour un produit compté en pièces ou en sacs (voir 09).
- Produits non stockables (prestations) : aucun format, aucun mouvement.

## 4. Stock par format : collection `stocks` restructurée

Un document par couple `(produit_id, format_id)` :

| Champ | Contenu |
|---|---|
| `quantite_presente` | unités du format physiquement présentes (sacs, ou unité de base pour le vrac) |
| `quantite_reservee` | somme des réservations actives portant sur ce stock |
| `valeur_connue`, `quantite_cout_inconnu`, `quantite_cout_provisoire`, `valeur_provisoire` | fondations de la valorisation (voir 04) |
| `version` | incrémentée à chaque modification (inventaires, contrôles de concurrence) |

Définitions affichées :

| Notion | Calcul | Libellé |
|---|---|---|
| Présente | `quantite_presente` | « En stock » |
| Réservée | `quantite_reservee` | « Réservé pour des commandes » |
| Libre | présente − réservée | « Disponible » |
| À préparer | réservations actives sur le vrac dont le format cible est un contenant | « À mettre en sacs » |
| À obtenir | quantité commandée − livrée − annulée − réservée (toutes formes, converties) | « Manque » |
| Total du produit | Σ (présente × contenance) | « Total » (kg) |

Invariants (contrôlés dans le filtre de chaque mise à jour, jamais par lecture puis écriture) :
- `quantite_presente ≥ 0`, `quantite_reservee ≥ 0`, `quantite_reservee ≤ quantite_presente`.
- Sortie **non liée** à une réservation : exige `presente − reservee ≥ q`.
- Sortie **liée** à une réservation : consomme la réservation, `presente −q` et `reservee −q` dans la même mise à jour, sous la condition `reservee ≥ q`.
- Pour chaque `(produit, format)` : Σ entrées − Σ sorties des mouvements = `quantite_presente` (script de contrôle et tests).
- Index : `(produit_id, format_id)` unique.

Mise à jour type d'une sortie libre :

```js
StockModel.updateOne(
  { produit_id, format_id, $expr: { $gte: [{ $subtract: ['$quantite_presente', '$quantite_reservee'] }, q] } },
  { $inc: { quantite_presente: -q, version: 1 } },
  { session },
) // matchedCount = 0 → 409 stock_insuffisant (message : « Il reste N sacs disponibles… »)
```

## 5. Mouvements de stock : `mouvements_stock` enrichi

Ajouts : `format_id`, `contenance_appliquee` (copiée et figée), `quantite_base` (= quantité × contenance), `reservation_id` (si la sortie consomme une réservation), `activite` (facultative), champs de valeur (voir 04 : `statut_cout`, `valeur`, `quantite_cout_inconnu`, `valeur_provisoire`).

Nouvelles origines : `conditionnement`, `livraison`, `reception_achat`, `retour_fournisseur`, `stock_initial`, `rattachement_produit` (rapprochement ultérieur, voir 09). Les origines V1 restent valides.

`cle_mouvement` étendue : `origine:id:ligne:format:sens`. Une même opération ne peut donc jamais produire deux fois le même mouvement.

Annulation : contre-écriture (`annule_mouvement_id`) ; jamais de suppression ni de modification d'un mouvement validé.

## 6. Idempotence et concurrence

- **Clés de mouvements** (existant) + **`Idempotency-Key`** sur toute saisie combinée ou publique : la clé est stockée en index unique partiel sur le document racine (vente, achat, livraison, paiement, devis public…). Un rejeu avec la même clé et le même contenu renvoie le résultat initial ; avec un contenu différent, `409 cle_idempotence_reutilisee`.
- Toutes les décrémentations (stock libre, réservations, cumuls livrés, montants affectés, conversion de devis) sont des mises à jour conditionnelles. Un échec produit un 409 explicite ; les conflits transitoires sont retentés par `executerTransaction` [C].

## Réservations

### Collection `reservations` (nouvelle)

| Champ | Contenu |
|---|---|
| `commande_id`, `ligne_commande_id` | origine |
| `produit_id`, `format_id` | stock réellement réservé |
| `format_cible_id` | format demandé par la commande (égal à `format_id` sauf réservation de vrac pour préparation) |
| `quantite` | quantité réservée, en unités de `format_id` |
| `quantite_consommee`, `quantite_liberee`, `quantite_transferee` | cumuls |
| `reservation_origine_id` | réservation de vrac dont celle-ci est issue après mise en sacs |
| `statut` | `active`, `soldee` |
| `version` | |

Restant actif = quantite − consommée − libérée − transférée ; il est toujours ≥ 0.
Invariant : pour chaque stock, `quantite_reservee` = Σ restants actifs des réservations sur ce stock (contrôle par script et tests). Le compteur sert au contrôle atomique, la collection à la traçabilité.

### Confirmation d'une commande [D A2]

Pour une ligne demandant `n` unités du format F (contenance c) d'un produit P :

1. Réserver `a = min(libre(P,F), n)` sur le stock (P, F).
2. Si F est un contenant et qu'il manque `m = n − a` unités : réserver `b = min(libre(P, vrac), m × c)` sur le vrac de P, avec `format_cible_id = F`. Seules des quantités entières de sacs sont réservées : `b` est arrondi à un multiple de `c` vers le bas.
3. Le reste (`m − b/c` sacs) est signalé « À obtenir ».

Chaque réservation est une mise à jour conditionnelle `presente − reservee ≥ q` : deux commandes simultanées ne peuvent jamais réserver la même quantité de vrac ou de sacs. Le résultat est affiché à l'utilisateur (« 6 sacs réservés, 4 sacs à mettre en sacs à partir du vrac réservé, 0 à obtenir »).

Une réservation n'est **ni une sortie physique ni une création de sacs** : seul `quantite_reservee` change.

Réservation automatique à la confirmation ; réévaluation possible depuis la fiche commande (« Réserver ce qui manque ») quand du stock arrive. Pas de réservation automatique en arrière-plan à chaque entrée [P] : elle surprendrait l'utilisateur et créerait des priorités implicites entre commandes.

### Mise en sacs avec transfert de réservation

Lors d'une mise en sacs liée à une commande (depuis la fiche commande ou depuis une transformation), dans **une seule transaction** :

1. Vrac : `presente −(k × c)`, `reservee −(k × c)` (consommation de la réservation de vrac, `quantite_transferee += k × c`).
2. Sacs : `presente +k`, `reservee +k` ; nouvelle réservation active sur (P, F) avec `reservation_origine_id`.
3. Mouvements de stock (sortie vrac, entrée sacs), emballages éventuels, perte éventuelle.

Une mise en sacs non liée à une commande ne prend que du vrac **libre**.

### Livraison, vente directe, annulation

- Une livraison consomme d'abord les réservations de la commande, puis du stock libre si nécessaire et si disponible.
- Une vente directe ne prend que du stock libre : elle ne peut jamais consommer une marchandise promise à une commande.
- L'annulation du reliquat ou de la commande libère les réservations restantes (`quantite_liberee`).

### Pertes et inventaires qui rendraient la réservation impossible

Si une perte ou un inventaire validé ramène `quantite_presente` sous `quantite_reservee`, la réalité physique prime : dans la même transaction, les réservations sont réduites, **de la plus récente à la plus ancienne**, du strict nécessaire ; chaque commande concernée passe la quantité correspondante en « À obtenir » et une notification est créée pour les utilisateurs habilités. Le journal indique quelles réservations ont été réduites. L'invariant `reservee ≤ presente` est ainsi toujours respecté.

## 7. Conditionnements : mise en sacs, vidage, changement de format

Collection `conditionnements` (nouvelle, validable) :

| Champ | Contenu |
|---|---|
| `type` | `mise_en_sacs`, `vidage`, `changement_format` |
| `produit_id`, `date` | |
| `source` | `{format_id, quantite}` |
| `destinations[]` | `{format_id, quantite}` |
| `perte_base`, `motif_perte` | perte déclarée, en unité de base |
| `emballages[]` | `{produit_id, format_id, quantite}` consommés |
| `frais[]` | `{libelle, montant, depense_id}` (voir 04 et 05) |
| `origine` | `null`, `commande_id`, `vente_id`, `operation_transformation_id` |
| `reservations_transferees[]` | réservations concernées |
| `cle_idempotence` | |

Règles :
- Conservation de la matière : source × contenance = Σ (destination × contenance) + perte, en égalité décimale exacte. Exemple : 250 kg de vrac → 10 sacs de 25 kg, perte 0.
- Même produit uniquement. Toute conversion entre produits différents passe par une transformation.
- Mouvements, emballages, frais et transferts de réservation dans une seule transaction.
- Annulation par contre-écritures, refusée si les sacs produits ne sont plus présents (ventes déjà faites) avec un message indiquant pourquoi.
- Une vente peut inclure une mise en sacs réellement effectuée : la vente crée le conditionnement dans la même transaction.

## 8. Stock initial

Collection `stocks_initiaux` (nouvelle, validable) : `date`, `lignes[]{produit_id, format_id, quantite, cout_unitaire | null}`, `note`. Chaque ligne crée un mouvement d'origine `stock_initial`. Coût absent = **coût inconnu**, pas zéro (voir 04). L'opération manuelle V1 reste disponible pour les corrections ; le stock initial est distinct pour que les rapports puissent l'identifier.

## 9. Inventaires et corrections

- Lignes par `(produit, format)` avec quantité théorique, version du stock relevée, quantité comptée, motif d'écart (existant, étendu au format).
- Contrôle `stock_modifie` conservé [C].
- Écritures d'ajustement valorisées au CMP en sortie ; une entrée par inventaire est valorisée au CMP courant ou reste à coût inconnu si le stock n'a pas de coût connu.
- Effet sur les réservations : voir « Pertes et inventaires » ci-dessus.
- « Corriger le stock » (correction manuelle V1) : contre-écriture conservée.
