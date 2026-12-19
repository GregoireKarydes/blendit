# 01 — Règles du jeu

## Les règles en une minute (MVP)

**Voyous** — Tu as un contrat : une cible parmi les passants, décrite par 3 traits. Élimine-la : couteau (10 pts), écrasée en voiture (20 pts) ou plongeon au port (40 pts). Griller un feu (+1) ou voler une voiture (+2) rapporte un peu. Si des passants te voient, ils alertent le Chasseur. Toutes les 90 s, le Boss dénonce le dernier du classement au Chasseur.

**Chasseur** — Tu vois la ville d'en haut. Tu reçois les alertes des témoins, un indice sur une cible toutes les 30 s et la dénonciation du Boss toutes les 90 s. Tu as 3 caméras à poser. Clique sur quelqu'un pour l'arrêter. Si c'est un innocent, tu es bloqué 20 s.

**Fin** — Au bout de 10 min, ou quand tous les Voyous sont arrêtés. Le Chasseur gagne s'il en a arrêté au moins la moitié. Parmi les Voyous libres, le meilleur score gagne.

Tout le reste de ces specs (chaleur, contrôles, combos, coups bas…) est prévu pour la V1, une fois ce noyau équilibré.

## Équilibre Chasseur / chassés

| Le Chasseur s'informe par… | Le Voyou se protège par… |
|---|---|
| Les alertes des témoins | La discrétion : agir sans témoin, ne pas courir |
| Les indices sur les cibles | Le choix de la méthode : discrète (peu de points) ou spectaculaire (beaucoup de bruit) |
| La dénonciation du dernier | Le timing : marquer avant la balance pour ne pas être dernier |

Repères de départ : avec 6 Voyous, le Chasseur doit en arrêter 3 en 10 min et reçoit 6 dénonciations. Les leviers d'équilibrage (fréquence des indices, intervalle de dénonciation, pénalité, nombre de caméras, rayon des témoins) sont tous dans `shared/config.js`.

## Rôles

| Rôle | Nombre | Objectif | Vue |
|---|---|---|---|
| Voyou | 3 à 10 (1 en entraînement) | Être le dernier en liberté | Caméra rapprochée, à la 3e personne |
| Chasseur | 1 | Arrêter tous les Voyous avant la fin | Vue de dessus uniquement, façon SimCity |
| Indic | Voyous arrêtés | Se venger : aider le Chasseur | Vue de dessus, en spectateur |

Le jeu est en **chacun pour soi** : aucun Voyou n'a d'allié, sauf alliance d'un soir (voir 02).

## Déroulé d'une partie

1. **Salon.** Les joueurs rejoignent avec un code ou un lien. L'hôte règle la partie et vote la carte (V1).
2. **Attribution.** Le serveur désigne le Chasseur (rotation, sinon au hasard). Chaque Voyou reçoit un look tiré du même catalogue que les passants.
3. **Placement.** Les Voyous apparaissent sur des trottoirs au hasard, loin les uns des autres. Le Chasseur voit la ville d'en haut.
4. **Jeu.** Contrats, délits, enquête, arrestations. Toutes les 90 s, le Boss dénonce le plus sage.
5. **Fin.** Quand tous les Voyous sont arrêtés, ou au bout du temps limite (10 min).
6. **Écran de fin.** Classement, best-of, titres rigolos. On relance avec une nouvelle ville.

## Score

- Les points viennent des **contrats** (gros) et des **délits** (petits). Détail dans 02.
- Le score de chaque Voyou est **visible par tous en direct**. Personne ne sait *où* sont les autres, seulement *combien* ils ont.
- Un multiplicateur de combo récompense les délits enchaînés sans être repéré (V1).

## La balance du Boss

- Toutes les **90 s**, le Boss dénonce au Chasseur le Voyou en liberté qui a le **moins de points**.
- Le Chasseur voit sa **position exacte pendant 5 s** et reçoit **un indice sur son look** (« porte une casquette jaune »).
- La balance **n'élimine personne** : seul le Chasseur peut éliminer, en arrêtant. Si le Chasseur ne fait rien, personne ne sort.
- En cas d'égalité, c'est celui qui a marqué son dernier point le plus tôt qui est dénoncé.
- Un compte à rebours est toujours affiché. Les 10 dernières secondes, le dernier du classement voit un avertissement.
- Être dernier n'est donc pas mortel, mais très dangereux : pour ne plus l'être, il faut marquer, donc prendre des risques.

## Arrestations

- Le Chasseur arrête en cliquant sur un personnage.
- **Voyou arrêté** : il est éliminé et devient indic.
- **Passant arrêté (innocent)** : tous les outils du Chasseur sont bloqués pendant **20 s**.
- Les arrestations sont **illimitées** : seule la pénalité « innocent » freine le Chasseur. (V1 : nombre limité si le Chasseur est trop fort.)

## Fin de partie et victoire

La partie se termine au **temps limite (10 min)** ou quand **tous les Voyous sont arrêtés**.

| Résultat | Gagnant |
|---|---|
| Classement des Voyous | Les Voyous encore libres sont classés au score. Le premier gagne. Les Voyous arrêtés sont classés après, au score |
| Chasseur | Il gagne s'il a arrêté **au moins la moitié** des Voyous |

Le Chasseur et le meilleur Voyou peuvent donc gagner tous les deux.

En entraînement solo, il n'y a pas de Chasseur : la partie dure 5 min et sert à faire le meilleur score.

## Chaleur (V1)

Chaque Voyou a une jauge de **chaleur** de 0 à 5 étoiles :

- elle monte avec les délits et contrats vus par des **témoins** ou des **caméras** ;
- elle redescend d'une étoile toutes les **20 s** sans délit ;
- plus elle est haute, plus les alertes envoyées au Chasseur sont précises (zone plus petite, centrée plus près).

## Valeurs de départ

| Paramètre | Valeur |
|---|---|
| Durée de partie | 10 min (5 min en entraînement) |
| Intervalle de balance (dénonciation) | 90 s |
| Position révélée au Chasseur | 5 s |
| Arrestations du Chasseur | Illimitées |
| Pénalité « innocent » | 20 s d'outils bloqués |
| Baisse de chaleur | 1 étoile / 20 s |
