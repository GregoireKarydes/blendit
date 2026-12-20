# 01 — Règles du jeu

## Équilibre Chasseur / chassés

Le contenu du jeu est riche, mais le duel reste simple à lire : chaque camp a trois armes, et chacune a sa parade.

| Le Chasseur s'informe par… | Le Voyou se protège par… |
|---|---|
| Les **alertes des témoins** et des caméras | La **discrétion** : agir sans témoin, hors des caméras, ne pas courir |
| Les **indices** sur les cibles | Le **bluff** : diversions, faux comportements, pièges, fausses pistes |
| La **dénonciation** du dernier | Le **timing** : marquer avant la balance pour ne pas être dernier |

- Plus un coup rapporte, plus il fait de bruit : le Voyou choisit lui-même son risque.
- Le Chasseur a beaucoup d'informations, mais chacune est partielle ou retardée. Il ne gagne qu'en les recoupant.
- La pénalité « innocent » punit l'arrestation au hasard : le bluff des Voyous a un vrai effet.
- Repères de départ : avec 6 Voyous, le Chasseur doit en arrêter 3 en 12 min et reçoit 8 dénonciations. Tous les leviers (fréquence des indices, intervalle de dénonciation, pénalité, outils, rayon des témoins) sont dans `shared/config.js`, à régler après les premières parties.

## Joueurs IA

- Quand personne n'est en ligne, la **partie aléatoire** se remplit d'IA qui arrivent une à une, comme des joueurs qui se connectent. Elles cèdent leur place dès qu'un humain rejoint le salon.
- L'hôte peut aussi ajouter, retirer ou changer le niveau des IA dans n'importe quel salon.
- Les IA doivent **ressembler le plus possible à des humains** : pseudos crédibles et aucune étiquette en jeu, temps de réaction variables, hésitations, pauses, petits détours, erreurs. Elles passent par les mêmes actions que les joueurs et n'utilisent que ce qu'un humain voit à l'écran.

| Niveau | En Voyou | En Chasseur |
|---|---|---|
| Facile | Impulsif : court, coupe à travers les rues, frappe devant témoins, se laisse distraire, oublie parfois de sauter de la voiture | Réagit lentement, ignore les signes distinctifs, finit par arrêter quelqu'un au hasard (beaucoup de bavures) |
| Moyen | Suit les trottoirs, évite les caméras, attend d'avoir peu de témoins, tente parfois le plongeon | Pose des caméras, recoupe dénonciation et signe distinctif, se trompe de temps en temps |
| Fort | Marche au rythme des passants, coupe la route de sa cible, frappe sans témoin, prépare ses plongeons, fuit quand il est dénoncé, remonte au classement avant la balance | Réagit vite, déplace ses caméras vers les zones chaudes, pose des contrôles près du port, n'arrête que quand il est sûr |

## Rôles

| Rôle | Nombre | Objectif | Vue |
|---|---|---|---|
| Voyou | 3 à 10 (1 en entraînement) | Être le dernier en liberté | Caméra rapprochée, à la 3e personne |
| Chasseur | 1 (2 à partir de 8 joueurs, qui partagent leurs outils) | Arrêter les Voyous avant la fin | Vue de dessus uniquement, façon SimCity |
| Policier recrue | Voyous arrêtés (et ceux éliminés en fin de partie) | Rejoindre la police et attraper les autres | Vue du Chasseur, mêmes outils et arrestations partagées : plus la partie avance, plus la police est nombreuse |

Le jeu est en **chacun pour soi** : aucun Voyou n'a d'allié, sauf alliance d'un soir (voir 02).

## Déroulé d'une partie

1. **Salon.** Les joueurs rejoignent avec un code ou un lien. L'hôte règle la partie et vote la carte (V1).
2. **Attribution.** Le serveur désigne le Chasseur (rotation, sinon au hasard). Chaque Voyou reçoit un look tiré du même catalogue que les passants.
3. **Placement.** Les Voyous apparaissent sur des trottoirs au hasard, loin les uns des autres. Le Chasseur voit la ville d'en haut.
4. **Jeu.** Contrats, délits, enquête, arrestations. Toutes les 90 s, le Boss dénonce le plus sage.
5. **Fin.** Quand tous les Voyous sont arrêtés, ou au bout du temps limite (12 min).
6. **Écran de fin.** Classement, best-of, titres rigolos. On relance avec une nouvelle ville.

## Score

- Les points viennent des **contrats** (gros) et des **délits** (petits). Détail dans 02.
- Le score de chaque Voyou est **visible par tous en direct**. Personne ne sait *où* sont les autres, seulement *combien* ils ont.
- Un multiplicateur de combo récompense les délits enchaînés sans être repéré (V1).
- **Tuer un passant qui n'est pas sa cible ne rapporte rien.** C'est possible avec toutes les méthodes, mais ça ne sert qu'à faire diversion : ça déclenche une alerte comme un vrai meurtre. Si ce passant était la cible d'un autre Voyou, celui-ci reçoit un nouveau contrat.

## Les trois actes et la panique générale

Une partie dure **8 minutes**. Les façons de tuer se débloquent au fil de la partie : personne n'a de règles à lire au départ, et le chaos monte tout seul.

| Moment | Ce qui est possible |
|---|---|
| Acte 1 (0 à 2 min 24) | Couteau, écraser, voler une voiture, klaxonner |
| Acte 2 (à partir de 2 min 24) | + pousser à l'eau, kidnapper (plongeon), se cacher dans les maisons |
| Acte 3 (à partir de 4 min 48) | + voiture piégée, incendie |
| Panique générale (dernière minute) | Tous les points de contrat ×2, la foule s'affole (elle marche presque deux fois plus vite), écran qui pulse en rouge |

## Rattrapage et prime

- **Trop tard** : quand un rival te vole ta cible, le contrat suivant arrive tout de suite avec un **bonus ×2**.
- **Prime sur le meneur** : dès qu'un Voyou a 30 points d'avance, il porte une PRIME (affichée au classement). Le rival qui l'élimine gagne 30 points de plus ; le Chasseur qui l'arrête récupère une arrestation.
- **Le Boss balance aussi le meneur** une fois sur trois (s'il y a au moins 3 Voyous) : « il prend trop la lumière ».
- **Retour en jeu** : un Voyou éliminé par un rival revient en ville après 60 s avec la moitié de ses points. Un Voyou arrêté par le Chasseur reste pigeon jusqu'à la fin.

## Cibles partagées et règlements de comptes

- **Trouver sa cible est immédiat** : un panneau rouge « CIBLE » flotte au-dessus de sa tête, visible de loin (il reste au bord de l'écran quand elle est hors champ). Le **dernier du classement** a en plus une flèche jaune au sol qui lui montre la direction.
- **Une fois sur deux, la cible est déjà visée par un autre Voyou.** Le contrat l'annonce (« COURSE »). Le premier qui la tue marque ; l'autre voit la scène et arrive **trop tard**.
- **Les Voyous peuvent s'éliminer entre eux.** Toutes les méthodes touchent aussi les joueurs (couteau, écraser, pousser à l'eau, bombe). Rien ne distingue un Voyou d'un passant à l'écran : le tueur le découvre en frappant. Il gagne **30 points**. La victime est **hors jeu** et devient indic. Il faut donc se méfier de quiconque rôde autour de sa cible.
- Le Chasseur doit arrêter la moitié des Voyous **encore en jeu** (ceux éliminés par un rival ne comptent pas).

## Temps de recharge des meurtres

Chaque façon de tuer a son temps de recharge, plus long quand l'action demande de la préparation. Il s'applique que la victime soit la cible ou un innocent.

| Action | Recharge |
|---|---|
| Couteau | 8 s |
| Écraser | 3 s |
| Pousser à l'eau | 10 s |
| Kidnapper | 20 s |
| Incendie (victime dans le coffre) | 25 s |
| Bombe sur une voiture | 45 s |

## Se cacher dans une maison

Les maisons du quartier résidentiel ont une porte côté trottoir. Un Voyou peut y entrer.

- **Quelqu'un est à la maison** : il est jeté dehors aussitôt, avec une **alarme** qui alerte le Chasseur et les témoins.
- **Maison vide** : il est **invisible** (ni le Chasseur ni le Boss ne peuvent l'atteindre) et sa chaleur retombe 4 fois plus vite.
- **Mais le propriétaire peut rentrer à tout moment.** Le risque augmente avec le temps passé caché : environ 1 chance sur 4 d'être surpris après 10 s, 6 sur 10 après 20 s, 9 sur 10 après 30 s. Surpris, il est jeté dehors avec l'alarme. **Stop ou encore ?**
- Personne ne sait d'avance quelles maisons sont occupées : les habitants vont et viennent pendant la partie.

## La balance du Boss

- Toutes les **90 s**, le Boss dénonce au Chasseur le Voyou en liberté qui a le **moins de points**.
- Le Chasseur voit **un cercle de 16 m** autour de lui (centre légèrement décalé) et reçoit **un indice sur son look** (« casquette jaune »). Il doit encore le reconnaître parmi les passants du cercle : la dénonciation aide, mais ne condamne pas d'office.
- La balance **n'élimine personne** : seul le Chasseur peut éliminer, en arrêtant. Si le Chasseur ne fait rien, personne ne sort.
- En cas d'égalité, c'est celui qui a marqué son dernier point le plus tôt qui est dénoncé.
- Un compte à rebours est toujours affiché. Les 10 dernières secondes, le dernier du classement voit un avertissement.
- Être dernier n'est donc pas mortel, mais très dangereux : pour ne plus l'être, il faut marquer, donc prendre des risques.

## Arrestations

- Le Chasseur arrête en cliquant sur un personnage.
- **Voyou arrêté** : il est éliminé et devient indic.
- **Passant arrêté (innocent)** : tous les outils du Chasseur sont bloqués pendant **20 s**. Il perd aussi une arrestation.
- Le Chasseur dispose de **3 arrestations**, et en regagne une toutes les **2 min** (maximum 3).

## Fin de partie et victoire

La partie se termine au **temps limite** ou quand **tous les Voyous sont arrêtés**.

| Résultat | Gagnant |
|---|---|
| Classement des Voyous | Les Voyous encore libres sont classés au score. Le premier gagne. Les Voyous arrêtés sont classés après, au score |
| Chasseur | Il gagne s'il a arrêté **au moins la moitié** des Voyous |

Le Chasseur et le meilleur Voyou peuvent donc gagner tous les deux.

En entraînement solo, il n'y a pas de Chasseur : la partie dure 5 min et sert à faire le meilleur score.

## Chaleur

Chaque Voyou a une jauge de **chaleur** de 0 à 5 étoiles :

- elle monte avec les délits et contrats vus par des **témoins** ou des **caméras** ;
- elle redescend d'une étoile toutes les **20 s** sans délit ;
- plus elle est haute, plus les alertes envoyées au Chasseur sont précises (zone plus petite, centrée plus près).

## Valeurs de départ

| Paramètre | Valeur |
|---|---|
| Durée de partie | 8 min (5 min en entraînement) |
| Intervalle de balance (dénonciation) | 90 s |
| Zone de dénonciation | Cercle de 16 m + 1 signe distinctif |
| Arrestations du Chasseur | 3, +1 toutes les 2 min |
| Pénalité « innocent » | 20 s d'outils bloqués |
| Baisse de chaleur | 1 étoile / 20 s (5 s caché dans une maison) |
| Tuer un innocent | 0 point |
| Éliminer un autre Voyou | +30 points, la victime devient indic |
| Cible partagée avec un autre Voyou | 1 contrat sur 2 |
| Maison occupée au départ | 45 % |
| Compte à rebours de la bombe | 10 s, rayon 7,5 m |
