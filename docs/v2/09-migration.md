# 09 — Stratégie de migration

## 1. Environnements et bases

| Base | Usage | Écriture par la V2 |
|---|---|---|
| `riz_de_niono` | production V1 (Render) | **interdite** hors production V2 validée |
| `riz_de_niono_tests` | tests V1 | **interdite** |
| `riz_de_niono_v2_dev` | développement V2 | oui |
| `riz_de_niono_v2_tests` | tests automatisés V2 (peut être vidée) | oui |
| `rdn_v2_eph_*` (éphémères, 38 octets max. imposés par Atlas) | vérification des restaurations | oui, éphémère |

Garde-fou (lot 0) : hors `NODE_ENV=production`, le backend V2 et ses scripts refusent de se connecter en écriture à une base listée dans `BASES_PROTEGEES` (par défaut `riz_de_niono,riz_de_niono_tests`). Les scripts destructifs exigent en plus que le nom de la base cible corresponde au motif attendu (`_v2_tests`, `rdn_v2_eph_`). Voir 13.

Les migrations sont jouées d'abord sur `riz_de_niono_v2_dev`, puis sur une **copie** de la production, jamais directement sur la production avant la bascule autorisée.

## 2. Sauvegarde

Git ne sauvegarde pas les données. Le niveau gratuit d'Atlas (M0) n'offre pas de sauvegarde automatique.

Script `npm run base:sauvegarder -- --base <nom>` (lot 0) :
- export EJSON (types MongoDB préservés : ObjectId, Decimal128, dates) de toutes les collections, plus les définitions d'index ;
- manifeste avec nombre de documents et empreinte SHA-256 par fichier ;
- dossier `sauvegardes/<base>/<horodatage>/`, hors Git.

Script `npm run base:restaurer -- --source <dossier> --cible <base>` :
- vérifie les empreintes avant toute écriture ;
- n'accepte comme cible qu'une base vide et non protégée (ou `--remplacer` sur une base `rdn_v2_eph_` / `_v2_dev`) ;
- recrée les index, puis compare les nombres de documents et une empreinte de contenu par collection.

Vérification obligatoire avant chaque migration : sauvegarde, restauration sur une base `rdn_v2_eph_*`, comparaison réussie, suppression de la base éphémère.

## 3. Mécanisme de migration (lot 0)

- Collection `migrations` : `identifiant`, `checksum` du fichier, `statut` (`en_cours`, `appliquee`, `echouee`), dates, durée, rapport.
- Fichiers `backend/migrations/NNN-nom.ts` exportant `identifiant`, `description`, `verifierAvant`, `appliquer`, `verifierApres`, `retourArriere` (facultatif).
- Commandes : `npm run migrations:etat`, `npm run migrations:appliquer` (simulation par défaut, `--confirmer` pour écrire).
- Verrou : un document `migrations_verrou` unique empêche deux exécutions simultanées.
- Idempotence : une migration appliquée n'est jamais rejouée ; un checksum modifié bloque l'exécution ; chaque migration filtre sur `schema_version` et protège ses créations par des clés uniques, pour qu'une reprise après interruption ne crée aucun doublon.
- Ordre strict par numéro ; une migration échouée bloque les suivantes.

## 4. Correspondances

### Produits et formats [D]

Aucun produit n'est converti arbitrairement en vrac et aucun produit n'est fusionné.

Pour chaque produit V1 stockable :
- création d'**un format d'origine** (`est_format_origine: true`, contenance 1, `reference` = code du produit) dont le type dépend de l'unité existante :
  - unité de masse ou de volume continue reconnue (`kg`, `g`, `t`, `l`) → `vrac` ;
  - toute autre unité (`sac`, `pièce`, `carton`, unité inconnue) → `unite` ;
- `unite_stock`, `code`, `nom`, `prix_vente` (copié sur le format d'origine et conservé sur le produit), catégorie et activités inchangés ;
- liste des unités rencontrées présentée avant la migration ; une unité ambiguë est traitée comme `unite` (aucune hypothèse de contenance).

Produits supposés équivalents (« Riz blanc » en kg et « Riz blanc sac 25 kg ») : aucune fusion. Un **rapprochement contrôlé** sera disponible plus tard (lot 3) :
1. l'utilisateur habilité choisit le produit A, le produit B et le format de B correspondant (contenance déclarée) ;
2. le système affiche l'effet (stock, prix, opérations ouvertes) ;
3. une opération `rattachement_produit` transfère le stock de A vers B par sorties et entrées tracées, avec valeur ;
4. A est archivé avec `rattache_a: {produit_id, format_id}` ; son historique reste intact et consultable ;
5. refus si A a des commandes ou réservations ouvertes.

### Stocks et mouvements

- `stocks` : un document par produit → `(produit, format d'origine)` ; `quantite_presente` = ancien `quantite_disponible` ; réservé = 0 ; coût : `quantite_cout_inconnu` = quantité, sauf valorisation reconstituée (ci-dessous).
- `mouvements_stock` : `format_id` = format d'origine, `contenance_appliquee` = 1, `quantite_base` = quantité ; `statut_cout` = `connu` pour les entrées d'achat (prix de la ligne), `inconnu` sinon.
- Valorisation reconstituée [P] : rejouer chronologiquement les mouvements pour calculer un CMP à partir des achats ; les quantités d'origine inconnue restent inconnues. Résultat comparé à un calcul indépendant dans les tests de migration.

### Ventes, commandes, paiements

- Commandes `en_cours` → `confirmee` ; `en_expedition` → `confirmee` + `en_preparation` ; réservations créées dans la limite du stock libre, dans l'ordre des dates de commande ; le reste « à obtenir ». Commandes `livree` → livraison rétroactive liée à la vente existante (`ventes.livraison_id`), **sans nouveau mouvement**. `annulee` inchangée.
- `encaissements` → `paiements` (`nature: client`, même `_id`, `migre_de`) + affectation `migration` vers la vente ; `ventes.montant_encaisse` doit être identique avant et après.
- `reglements_fournisseurs` → `paiements` (`nature: fournisseur`) + affectation vers l'achat.
- Trop-perçu V1 éventuel : laissé en part non affectée du paiement (aucun avoir créé automatiquement).

### Achats, dépenses, production

- Achats `recu` → une réception rétroactive liée aux mouvements existants (aucun nouveau mouvement), `quantite_recue` = quantité. Achats validés `en_cours` → aucune réception.
- Dépenses → `statut_paiement: non_renseigne` [D A6] ; aucun paiement créé.
- `operations_agricoles.cout_main_oeuvre` non nul → dépense rattachée `non_renseigne` créée, avec `migre_de` ; le champ d'origine est conservé en lecture.
- Récoltes et travaux : inchangés (ils ont tous une campagne en V1).

### Tiers, rôles

- `telephone_normalise` calculé ; numéros non reconnus listés dans le rapport, jamais corrigés automatiquement.
- Rôles : nouveaux modules ajoutés en copiant les droits des modules voisins (commandes → devis, livraisons ; stock → conditionnements, stock initial ; encaissements et règlements → paiements, avoirs), jamais plus larges. `perimetre_general` accordé aux utilisateurs qui avaient les trois activités et tous les sites.

## 5. Contrôles avant et après

Avant : sauvegarde vérifiée ; nombre de documents ; Σ mouvements = solde pour chaque produit ; liste des unités ; liste des anomalies (stocks négatifs, ventes sans mouvement…).

Après (rapport JSON, échec bloquant si un écart) :
- nombres de documents attendus par collection ;
- pour chaque produit : Σ (présente × contenance) avant = après ;
- Σ mouvements = solde, par format ;
- Σ `montant_encaisse` = Σ affectations par vente ; Σ `montant_regle` = Σ affectations par achat ;
- toute vente issue d'une commande a une livraison ;
- `quantite_reservee` = Σ réservations actives ;
- aucune base protégée modifiée (contrôle du nom de base dans le rapport).

Chaque migration est jouée **deux fois** sur la base de test : la seconde exécution ne doit rien changer.

## 6. Retour arrière

- Garantie totale : restauration de la sauvegarde vérifiée.
- `retourArriere` fourni quand il est sûr (ajout de champs) ; jamais pour une migration qui a créé des opérations dérivées.
- La V1 ne lit pas les données V2 : la production reste en V1 jusqu'à la bascule, sur une fenêtre de maintenance annoncée, après migration réussie d'une copie de la production.

## 7. Risques et prévention

| Risque | Prévention |
|---|---|
| Double comptage de stock | aucune création de mouvement lors de la migration ; invariants avant/après |
| Écriture sur une base V1 | garde-fou `BASES_PROTEGEES` + vérification explicite du nom de base dans chaque script |
| Migration interrompue | idempotence par `schema_version` et clés uniques ; verrou |
| Données de démonstration en production | décision avant la bascule [E] ; aucune suppression avant |
