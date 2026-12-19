# 01 — Règles du jeu

## Rôles

| Rôle | Nombre | Objectif | Vue |
|---|---|---|---|
| Voyou | 3 à 10 (1 en entraînement) | Être le dernier en liberté | Caméra rapprochée, à la 3e personne |
| Chasseur | 1 | Arrêter tous les Voyous avant la fin | Vue de dessus uniquement, façon SimCity |
| Indic | Voyous éliminés | Se venger : aider le Chasseur | Vue de dessus, en spectateur |

Le jeu est en **chacun pour soi** : aucun Voyou n'a d'allié, sauf alliance d'un soir (voir 02).

## Déroulé d'une partie

1. **Salon.** Les joueurs rejoignent avec un code ou un lien. L'hôte règle la partie et vote la carte (V1).
2. **Attribution.** Le serveur désigne le Chasseur (rotation, sinon au hasard). Chaque Voyou reçoit un look tiré du même catalogue que les passants.
3. **Placement.** Les Voyous apparaissent sur des trottoirs au hasard, loin les uns des autres. Le Chasseur voit la ville d'en haut.
4. **Jeu.** Contrats, délits, enquête, arrestations. Toutes les 90 s, la balance du Boss.
5. **Fin.** Quand il ne reste qu'un Voyou, quand tous sont arrêtés, ou au bout du temps limite (15 min).
6. **Écran de fin.** Classement, best-of, titres rigolos. On relance avec une nouvelle ville.

## Score

- Les points viennent des **contrats** (gros) et des **délits** (petits). Détail dans 02.
- Le score de chaque Voyou est **visible par tous en direct**. Personne ne sait *où* sont les autres, seulement *combien* ils ont.
- Un multiplicateur de combo récompense les délits enchaînés sans être repéré (V1).

## La balance du Boss

- Toutes les **90 s**, le Voyou en liberté qui a le **moins de points** est éliminé.
- En cas d'égalité, c'est celui qui a marqué son dernier point le plus tôt qui part.
- La balance ne s'applique que s'il reste **au moins 2 Voyous**.
- Un compte à rebours est toujours affiché. Les 10 dernières secondes, le dernier du classement voit un avertissement.

## Arrestations

- Le Chasseur arrête en cliquant sur un personnage.
- **Voyou arrêté** : il est éliminé et devient indic.
- **Passant arrêté (innocent)** : tous les outils du Chasseur sont bloqués pendant **20 s**. Il perd aussi une arrestation.
- Le Chasseur dispose de **3 arrestations**, et en regagne une toutes les **2 min** (maximum 3).

## Conditions de victoire

| Situation | Gagnant |
|---|---|
| Il ne reste qu'un Voyou en liberté | Ce Voyou |
| Tous les Voyous ont été arrêtés ou balancés, et le dernier a été **arrêté** | Le Chasseur |
| Temps limite atteint | Le Voyou en tête au score. Le Chasseur gagne s'il en a arrêté la moitié ou plus |

En entraînement solo, la partie dure 5 min et sert à faire le meilleur score.

## Chaleur

Chaque Voyou a une jauge de **chaleur** de 0 à 5 étoiles :

- elle monte avec les délits et contrats vus par des **témoins** ou des **caméras** ;
- elle redescend d'une étoile toutes les **20 s** sans délit ;
- plus elle est haute, plus les alertes envoyées au Chasseur sont précises (zone plus petite, centrée plus près).

## Valeurs de départ

| Paramètre | Valeur |
|---|---|
| Durée de partie | 15 min (5 min en entraînement) |
| Intervalle de balance | 90 s |
| Arrestations du Chasseur | 3, +1 toutes les 2 min |
| Pénalité « innocent » | 20 s d'outils bloqués |
| Baisse de chaleur | 1 étoile / 20 s |
