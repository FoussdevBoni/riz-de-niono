# 07 — Production agricole et transformation

## 1. Constat V1 [C]

- `productions` (récoltes) : `campagne_id`, `site_id`, `superficie_recoltee_ha` obligatoires.
- `operations_agricoles` : `campagne_id`, `site_id`, `type_operation_id` obligatoires ; la campagne doit être ouverte pour valider.
- Dépense de production : site **et** campagne obligatoires.
- Transformation : un seul produit consommé (`paddy_produit_id`), sorties sans format, `note_ecart` libre.

## 2. Indépendance

Aucune donnée agricole n'est un préalable aux achats, ventes, stocks, transformations ou au site [E].
Aucune donnée fictive (site, campagne, surface) n'est jamais créée par le système [E].

## 3. Validation sur informations essentielles [D A5]

| Opération | Informations essentielles pour valider | Facultatives, complétables plus tard |
|---|---|---|
| Récolte | produit, format (vrac par défaut), quantité, date | campagne, site, culture, surface récoltée |
| Travail agricole | type de travail, date | campagne, site, équipe, travailleurs, intrants, coûts |

- Les effets physiques (entrée de stock de la récolte, sortie des intrants) ont lieu **à la validation** : une récolte réelle est immédiatement disponible pour la transformation et la vente.
- Si une campagne est renseignée : elle doit être ouverte et le site doit appartenir à la campagne (règles V1 conservées).
- Une opération validée sans contexte est marquée `a_completer: true` avec `champs_manquants[]` ; elle apparaît dans « À traiter ».

### Rattachement ultérieur

`PATCH /productions/:id/rattachement` et `PATCH /operations-agricoles/:id/rattachement` :
- permission `production.saisie` (ou `validation` pour une opération validée) et périmètre de site couvrant le site visé ;
- cohérence : site membre de la campagne ; date de l'opération comprise dans les dates de la campagne ;
- état : campagne `ouverte` ; rattachement à une campagne clôturée refusé (message indiquant pourquoi) ;
- un rattachement déjà fait ne se modifie que par la même route, tracée dans le journal (ancien et nouveau contexte) ;
- aucun mouvement de stock n'est modifié ; la valorisation est régularisée (récolte inconnue → provisoire, voir 04).

### Périmètre de site

Un utilisateur limité à certains sites doit renseigner un site de son périmètre (prérempli s'il n'en a qu'un). Les opérations sans site relèvent du périmètre « général » [D A3].

### Statistiques incomplètes

Rendements et coûts de campagne ne portent que sur les opérations rattachées et, pour le rendement, avec surface. L'écran le dit : « 1 200 kg récoltés ne sont rattachés à aucune campagne et ne sont pas inclus ».

## 4. Travaux et frais

- `travailleurs[]{nom, journees, cout}` (facultatif) en plus de l'équipe.
- Le coût de main-d'œuvre et les frais génèrent une **dépense rattachée** (`origine` = travail, `incorporation` = campagne si connue) : un seul document de coût, payé une ou plusieurs fois (voir 05).
- Équipes, types de travaux, produits, champs, campagnes et cultures sont créables sans quitter le formulaire.
- Préremplissage d'un contexte unique et certain ; en cas de choix multiple, valeur proposée modifiable.

## 5. Transformation (enrichie)

| Champ | Contenu |
|---|---|
| `unite_transformation_id` | atelier (proposé s'il est unique) |
| `entrees[]` | `{produit_id, format_id, quantite}` (reprend `paddy_produit_id` / `quantite_paddy`) |
| `resultats[]` | `{produit_id, format_id, quantite, mise_en_sacs[]{format_id, quantite}, part_cout, statut_cout}` |
| `ecart_base`, `nature_ecart` | `perte`, `sechage`, `pesee`, `non_explique` ; note obligatoire au-delà d'un seuil paramétrable |
| `frais[]` | `{libelle, montant, depense_id}` : frais non encore enregistrés, créés comme dépenses rattachées |
| `depenses_rattachees[]` | dépenses déjà enregistrées reprises dans le coût (sans ressaisie, sans double incorporation) |

Règles :
- Conservation : Σ entrées (base) = Σ sorties (base) + écart ; l'écart n'est pas supposé être une perte [E].
- Mise en sacs intégrée : sacs par taille + reste en vrac = quantité obtenue ; le système alimente directement les stocks par format (conditionnement créé dans la même transaction, voir 03 §7).
- Aucun champ ni campagne requis ; le paddy peut venir d'achats, de récoltes ou du stock initial.
- Coût : valeur des entrées + emballages + frais, réparti selon 04 §5.
- Annulation par contre-écritures, refusée si des produits obtenus ne sont plus présents.

## 6. Matériel

Le matériel est commun (champ `activites` conservé comme filtre) et accessible depuis les dépenses, les travaux et les ateliers.
