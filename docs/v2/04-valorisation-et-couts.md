# 04 — Valorisation des stocks et calcul des coûts

Méthode de référence [D A1] : **coût moyen pondéré (CMP)**, tenu par stock `(produit, format)`.
Les fondations (champs de valeur sur les stocks et les mouvements, historique des valorisations) sont posées dès le lot 3 ;
les rapports financiers viennent au lot 7.

## 1. Quatre notions jamais additionnées

| Notion | Source | Exemple |
|---|---|---|
| Coût engagé | achats validés, dépenses | achat de 250 000 F |
| Coût consommé | sorties de stock valorisées, charges de la période | riz vendu au CMP |
| Mouvement d'argent | registre `paiements` (voir 05) | 150 000 F versés + 40 000 F de frais payés = 190 000 F sortis |
| Résultat économique | ventes − coût des marchandises vendues − charges non incorporées | |

Le reste à payer (100 000 F dans l'exemple du CDC) est une créance du fournisseur, jamais une charge supplémentaire.

## 2. Statut du coût : inconnu ≠ nul

Chaque quantité en stock a l'un des statuts suivants :

| Statut | Signification | Exemple |
|---|---|---|
| `connu` | valeur certaine, **y compris zéro** déclaré explicitement | achat, don déclaré à 0 F, coproduit « sans valeur » |
| `provisoire` | estimation qui sera régularisée | récolte d'une campagne non clôturée |
| `inconnu` | aucune information de coût | stock initial sans coût, migration V1, récolte sans campagne |

Un coût inconnu n'est jamais remplacé par zéro. Un coproduit sans prix renseigné n'est jamais supposé de valeur nulle [D].

### Champs sur `stocks`

| Champ | Contenu |
|---|---|
| `valeur_connue` | valeur des quantités au coût connu |
| `valeur_provisoire` | valeur des quantités au coût provisoire |
| `quantite_cout_provisoire` | quantité au coût provisoire |
| `quantite_cout_inconnu` | quantité sans coût |

Quantité au coût connu = présente − provisoire − inconnue.
CMP connu = `valeur_connue / quantité connue` ; CMP provisoire = `(valeur_connue + valeur_provisoire) / (quantité connue + provisoire)`.

### Champs sur `mouvements_stock`

`statut_cout` (`connu`, `provisoire`, `inconnu`, `mixte`), `valeur` (part connue), `valeur_provisoire`, `quantite_cout_provisoire`, `quantite_cout_inconnu`, `cmp_applique`.

### Sorties

Une sortie prélève **au prorata** des trois parts (connue, provisoire, inconnue) du stock. Elle reçoit donc la valeur connue et provisoire correspondantes et transmet la part inconnue telle quelle. Exemple : stock de 100 sacs dont 20 à coût inconnu ; une sortie de 10 sacs porte 8 sacs valorisés au CMP et 2 sacs à coût inconnu.
Raison : avec un CMP, on ne sait pas physiquement quels sacs sortent ; le prorata conserve exactement la proportion d'incertitude.

### Affichage

Un coût par kilogramme, une marge ou une rentabilité ne sont présentés comme fiables que si la part connue atteint un seuil paramétrable (par défaut 95 % de la quantité concernée). Sinon : « Coût incomplet : 12 % des quantités n'ont pas de coût connu », avec un lien vers les opérations à compléter.

## 3. Coûts par origine

| Origine | Coût d'entrée |
|---|---|
| Achat (réception) | prix de la ligne × quantité reçue ; frais d'approche rattachés (transport…) répartis au prorata de la valeur des lignes stockables |
| Stock initial | coût saisi, sinon `inconnu` |
| Retour client revendable | CMP de la sortie d'origine (valeur de la ligne de vente), pas le prix de vente |
| Mise en sacs | valeur transférée du vrac + emballages consommés + frais ; répartie sur les sacs produits |
| Vidage ou changement de format | valeur transférée, sans création de valeur |
| Transformation | coûts des entrées + frais ; répartition entre les produits obtenus (§5) |
| Récolte | coût de campagne réparti (§4) |
| Entrée par inventaire | CMP courant si connu, sinon `inconnu` |

## 4. Récoltes : valorisation provisoire et clôture

Coûts de production d'une campagne (et d'un site si la récolte y est rattachée) :
- intrants consommés par les travaux (valeur des sorties de stock) ;
- main-d'œuvre et frais des travaux (dépenses rattachées) ;
- dépenses rattachées à la campagne ou au site.

Valorisation :
1. **À la validation d'une récolte rattachée à une campagne ouverte** : coût provisoire = coûts enregistrés à date × (quantité de cette récolte / quantité totale récoltée de la campagne à date). Chaque nouvelle récolte ou nouveau coût déclenche une régularisation provisoire (§6).
2. **Récolte sans campagne** [D A5] : coût `inconnu` ; il devient provisoire lors du rattachement à une campagne.
3. **À la clôture de la campagne** : coût définitif = coûts totaux de la campagne répartis au prorata des quantités récoltées ; si plusieurs produits récoltés ont des valeurs différentes, la répartition suit la méthode des coproduits (§5). Les régularisations sont générées et le statut passe à `connu`.

Coûts arrivés après la clôture (facture tardive) : régularisation définitive supplémentaire, rattachée à la campagne, sans réouvrir celle-ci.

## 5. Répartition entre plusieurs produits obtenus (transformation, récolte multiple)

Coût à répartir = valeur des entrées + emballages + frais de l'opération.

Pour chaque produit obtenu, selon `produits.mode_valorisation_coproduit` :

| Mode | Traitement |
|---|---|
| `valeur_reference` | poids = quantité × valeur de référence (ou prix du format vrac) |
| `sans_valeur` | coût **connu** égal à zéro, choix explicite (balles destinées au rebut, par exemple) |
| `non_defini` (défaut) | produit exclu de la répartition ; ses quantités entrent au stock à coût `inconnu` ; l'opération est marquée « répartition incomplète » |

Répartition au prorata de la valeur relative (méthode de la valeur de réalisation) entre les produits `valeur_reference`.

Quand la valeur de référence d'un produit `non_defini` est ensuite renseignée, l'utilisateur peut relancer la répartition des opérations « incomplètes » : une régularisation transfère le coût vers ce produit, avec propagation (§6).

Écart de poids : il ne porte aucun coût propre ; le coût reste réparti sur les quantités réellement obtenues. Une perte est donc incorporée au coût des produits obtenus, conformément à la pratique de gestion.

Les parts calculées sont figées sur l'opération (`resultats[].part_cout`, `resultats[].statut_cout`).

## 6. Régularisations et propagation

Une régularisation est nécessaire quand une valeur d'entrée change après coup : coût provisoire de récolte révisé, clôture de campagne, frais d'achat ajoutés, prix d'achat corrigé par annulation et nouvelle saisie, valeur de référence d'un coproduit renseignée.

### Collection `regularisations_valeur` (nouvelle, immuable)

| Champ | Contenu |
|---|---|
| `source` | `{type, id}` : récolte, réception, opération de transformation, conditionnement |
| `cle` | clé d'idempotence `source:version_calcul` (unique) |
| `ecart` | variation de valeur à répartir (positive ou négative) |
| `repartition[]` | `{cible: stock | cout_ventes | operation_aval, reference, montant}` |
| `parent_id` | régularisation dont celle-ci découle (propagation) |
| `profondeur` | niveau dans la chaîne |
| `created_at`, `utilisateur_id` | |

### Algorithme

Pour l'entrée E dont la valeur change de Δ :
1. **Encore en stock** : la part de Δ correspondant à la quantité de E encore présente dans le stock est ajoutée à `valeur_connue` (ou `valeur_provisoire`) du stock, par un mouvement de **valeur seule** (quantité 0, origine `regularisation_valeur`). Le CMP est ainsi corrigé.
2. **Déjà sortie** : la part de Δ correspondant aux quantités sorties depuis E est répartie selon la nature des sorties, au prorata des quantités sorties depuis la date de E :
   - vente, perte, inventaire → `cout_ventes` (ou `ecarts`) **de la période de la régularisation**, sans modifier les ventes passées ;
   - transformation ou mise en sacs → nouvelle régularisation sur l'opération aval, qui se propage à ses produits obtenus selon les parts figées (étape 1 et 2 récursives).
3. Profondeur maximale de propagation paramétrable (par défaut 5) ; au-delà, l'écart résiduel est porté en `ecarts` de la période et signalé.

Avec le CMP, l'identité physique des lots est perdue : la part « encore en stock » est estimée par `quantité présente / (quantité présente + quantités sorties depuis E)`, bornée à la quantité de E. C'est une approximation documentée, déterministe et rejouable. Elle est testée par des cas chiffrés.

Les régularisations sont calculées dans une transaction et ne modifient jamais un mouvement existant : elles ajoutent des écritures de valeur et des documents de régularisation. Rejouer un même calcul est sans effet grâce à `cle`.

## 7. Arrondis

- Devise sans subdivision (FCFA) : les valeurs internes sont tenues au **centime** (2 décimales) en Decimal128 ; les montants affichés et les documents sont arrondis au franc.
- Répartitions : méthode du **plus fort reste** : chaque part est arrondie au centime vers le bas, puis les centimes restants sont attribués aux parts ayant le plus grand reste ; la somme des parts égale exactement le total.
- Sortie qui vide un stock (`quantite_presente` = 0) : toute valeur résiduelle est soldée par une écriture `ecart_arrondi`, pour qu'aucune valeur ne reste sur un stock vide.

## 8. Aucun double comptage des charges

- Une dépense **incorporée** au coût d'un stock (frais d'achat, main-d'œuvre d'un travail agricole, frais de transformation, frais de mise en sacs) porte `incorporation: {type, id}`.
- Dans le résultat économique, les charges incorporées sont exclues des charges de la période : elles réapparaissent via le coût des marchandises vendues quand le produit est vendu.
- Le registre d'argent est indépendant : un paiement de ces dépenses est un mouvement d'argent, jamais une charge.
- Une même dépense ne peut être incorporée qu'à une seule opération (index unique partiel sur `incorporation.id` + `_id`).

## 9. Historique

- Les mouvements de stock gardent `cmp_applique`, `valeur` et `statut_cout` au moment de l'opération.
- Les régularisations sont immuables ; une erreur se corrige par une régularisation inverse.
- Le journal décrit chaque régularisation en langage courant (« Coût de la récolte du 12 octobre révisé de +18 000 F après clôture de la campagne Hivernage 2026 »).
