# 03 — Le Chasseur

## Vue et contrôles

- **Vue de dessus uniquement**, façon SimCity. Le Chasseur ne descend jamais dans la rue en caméra rapprochée.
- Déplacer la vue : glisser avec la souris, ou ZQSD / flèches.
- Zoomer : molette, de la ville entière jusqu'au niveau d'une rue.
- Cliquer sur un personnage le **sélectionne** : une fiche affiche ses traits visibles. Un bouton **Arrêter** confirme.
- Les outils de gestion se choisissent dans une barre en bas, puis se posent d'un clic sur la carte.

## L'enquête

### Indices sur les victimes

- Au début de chaque contrat, le Chasseur **ne sait rien** de la cible.
- Toutes les **30 s**, il reçoit un **indice** sur la cible d'un contrat en cours, choisi au hasard parmi les contrats actifs : un trait par indice (chapeau, ruban, manteau, accessoire, puis quartier).
- Les passants qui correspondent à **tous les indices reçus** pour ce contrat sont marqués d'un repère jaune. Le nombre de suspects s'affiche : « 23 passants correspondent ».
- Il peut alors **surveiller** les victimes probables et prendre le tueur sur le fait.
- Quand un contrat est rempli, le Chasseur le voit (« Trop tard : la victime a été éliminée ») et les indices de ce contrat sont effacés.

### Alertes

- Délits et éliminations génèrent des alertes (voir 02, Témoins et alertes) : cercles sur la carte et lignes dans un fil d'alertes.
- Un délit vu par une **caméra** donne la position exacte et marque le coupable en rouge pendant **5 s**.
- Les signalements des indics apparaissent en jaune.
- Toutes les 90 s, la **dénonciation du Boss** montre un cercle de 16 m où se trouve le dernier du classement, avec un signe distinctif de son look. C'est la meilleure occasion d'arrestation, à condition de le reconnaître dans la foule.

## Gestion de la ville

Le Chasseur dispose d'outils qu'il pose sur la carte. Leur nombre est limité, et ils se débloquent avec le temps.

| Outil | Effet | Quantité | Déblocage | MVP |
|---|---|---|---|---|
| Arrestation | Arrête le personnage sélectionné | 3, +1 / 2 min | Début | Oui |
| Caméra | Cône de vision de 35 m. Tout délit dans le cône donne la position exacte du coupable | 4 | Début | Oui |
| Contrôle de police | Barrage sur une rue : chaque voiture s'arrête 2 s. Un kidnappé dans le coffre provoque l'arrestation | 2 | Début | Oui |
| Patrouille | Une voiture de police suit un trajet. Un délit à moins de 15 m d'elle est vu comme par une caméra | 2 | 3 min | V1 |
| Radars | Toutes les rues : les excès de vitesse donnent la position exacte | — | 6 min | V1 |
| Drone | Vue rapprochée d'une zone pendant 10 s : les gestes anormaux (courir) s'affichent | 1 / 60 s | 9 min | V1 |
| Hélico et barrages | Projecteur qui suit une zone, routes de sortie fermées | 1 | 12 min | V1 |
| Couvre-feu | Un quartier se vide de ses passants pendant 30 s | 1 | 12 min | V1 |

- Un outil posé peut être **déplacé** (il revient dans la barre puis se repose) avec un délai de 10 s.
- Les outils sont bloqués pendant 20 s après l'arrestation d'un innocent.

## Descendre dans la rue (V1)

- Le Chasseur peut envoyer **sa** voiture de police à un endroit : elle y va seule, et il arrête au contact (sans consommer d'arrestation) les personnages marqués en rouge.
- Pendant ce temps, il peut se faire kidnapper (voir 02).

## Ce que voit le Chasseur

- Tous les personnages se ressemblent vus d'en haut. Les Voyous ont des looks tirés du même catalogue que les passants : rien ne les distingue, sauf leur comportement.
- Il voit le classement et les scores, mais pas qui est où.
- Il voit le chrono de balance, les événements de la ville et le niveau de chaos.


## Outils d'enquête

| Outil | Effet | Recharge |
|---|---|---|
| Interroger | Clique sur un passant. S'il a été témoin d'un crime dans les 45 dernières secondes, il donne un signe distinctif du coupable. Sinon, il raconte n'importe quoi (« J'ai rien vu, je cherchais mon chat. ») | 15 s |
| Jumelles | Clique sur une zone de 35 m : pendant 5 s, ceux qui courent ou pressent le pas sont surlignés | 40 s |
| Fientes de pigeon | Les indics marquent quelqu'un (vrai suspect ou fausse piste) : il est surligné 10 s | 20 s par pigeon |

## Deux Chasseurs

À partir de 8 joueurs, deux Chasseurs font équipe : ils partagent les arrestations, les caméras, les contrôles et les indices, et se parlent au micro sans limite de distance.
