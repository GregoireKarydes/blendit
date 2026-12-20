# 02 — Le Voyou

## Contrôles

| Action | Clavier / souris | Mobile (V2) |
|---|---|---|
| Se déplacer | ZQSD / WASD ou flèches | Joystick gauche |
| Courir (suspect !) | Maj maintenue | Double appui joystick |
| Actions possibles (jusqu'à 4 à la fois) | E, F, R, C | Boutons d'action |
| Sauter hors du véhicule | Espace | Bouton saut |
| Faire le passant : s'asseoir, téléphoner (V1) | A | Bouton geste |
| Coup bas (V1) | G | Menu |
| Parler (chat de proximité, V1) | Appui sur V ou voix ouverte | Micro |

Les actions possibles selon ce qui est à portée s'affichent en bas de l'écran, chacune avec sa touche (E, F, R, C) : couteau, pousser à l'eau, kidnapper, voler une voiture, poser une bombe, incendier, se cacher dans une maison, sortir de sa cachette. Une action en recharge est grisée avec le temps restant. Viser un passant qui n'est pas sa cible est permis, mais rapporte 0 point.

### Conduite

- Monter dans une voiture garée ou à l'arrêt : E à moins de 3 m. Le conducteur PNJ est éjecté (vol de voiture, c'est un délit).
- Avancer, freiner, reculer et tourner avec les mêmes touches que la marche. La physique est arcade.
- E pour descendre, Espace pour sauter en marche (roulade, et la voiture continue sur sa lancée).
- Une voiture qui touche l'eau coule. Le conducteur encore à bord perd 10 points et réapparaît sur le quai 5 s plus tard (« Noyé ! »).

## Les contrats

- Chaque Voyou reçoit un **contrat** dès le début : une **cible** parmi les passants, décrite par **3 à 4 traits** (ex. : chapeau à ruban vert, parapluie rose, manteau beige, quartier du port).
- Le contrat indique une **méthode demandée**, qui multiplie les points.
- Durée : **3 min**. Un contrat raté ou expiré est remplacé par un nouveau, sans points.
- Un contrat rempli est remplacé par un nouveau après **10 s**.
- Le Voyou voit sa cible marquée d'un repère discret quand il est à moins de 25 m. Au-delà, il ne connaît que ses traits.
- Deux Voyous ne reçoivent jamais la même cible.

### Méthodes d'élimination

Une cible éliminée disparaît dans un nuage d'étoiles. Les points sont les **points de base** ; si la méthode est celle demandée par le contrat, on applique le **multiplicateur** du contrat (x2 ou x3).

| Méthode | Comment | Base | Bruit | MVP |
|---|---|---|---|---|
| Couteau | À pied, à moins de 2 m de la cible | 10 | Faible (rayon témoins 10 m) | Oui |
| Écraser | Toucher la cible avec une voiture à plus de 6 m/s | 20 | Moyen (18 m) | Oui |
| Pousser à l'eau | À moins de 2,4 m d'une cible qui longe un quai (mer ou rivière) | 25 | Faible (12 m) | Oui |
| Voiture piégée | Poser une bombe sur une voiture libre : **BOUM 10 s plus tard**, rayon 7,5 m. Tout le monde autour y passe (seule la cible rapporte). Si quelqu'un vole la voiture entre-temps, il saute avec (−10 pts) | 35 | Très fort (40 m) | Oui |
| Kidnapping + incendie | Kidnapper, garer la voiture, en descendre et y mettre le feu : la voiture brûle 6 s | 40 | Fort (24 m) | Oui |
| Plongeon | Kidnapper la cible (une voiture libre à moins de 7 m), conduire jusqu'à l'eau (port ou rivière), **sauter** avant que la voiture tombe | 50 | Fort (30 m) | Oui |
| Café empoisonné | Échanger le café d'un passant au comptoir d'un café | 15 | Très faible | V1 |
| Bouche d'égout | Ouvrir une plaque et y pousser la cible | 20 | Faible | V1 |
| Pot de fleurs | Faire tomber un pot depuis un balcon quand la cible passe dessous | 25 | Moyen | V1 |
| Conteneur de grue | Prendre le contrôle d'une grue du port et lâcher le conteneur | 40 | Fort | V1 |
| Accident de grande roue | Saboter la nacelle de la cible à la fête foraine | 50 | Fort | V1 |

Les méthodes propres aux autres cartes (îles) sont décrites dans 04.

### Kidnapping

- E près de la cible, avec une voiture à moins de 6 m : la cible est jetée dans le coffre et le Voyou passe au volant.
- La cible dans le coffre tape et crie : les passants proches l'entendent, ce qui augmente la chaleur.
- Un **contrôle de police** traversé avec une cible dans le coffre provoque une arrestation immédiate.
- Si le Voyou sort de la voiture sans finir le contrat, la cible s'échappe au bout de 10 s.

## Petits délits

Ils rapportent peu, mais aident à ne pas être dernier. Chaque délit a un délai de **5 s** avant de pouvoir rapporter à nouveau.

| Délit | Points | Détection |
|---|---|---|
| Griller un feu rouge en voiture | 1 | Témoins, caméras |
| Excès de vitesse (> 14 m/s en ville) | 1 | Radars (V1), caméras |
| Vol de voiture | 3 | Témoins |
| Tag sur un mur (V1) | 2 | Témoins |
| Braquer un distributeur (V1) | 5 | Fort |
| Voler le camion de glaces (V1) | 5, x2 en Minute Folie | Sa musique s'entend de loin |

## Témoins et alertes

- Au moment d'un délit ou d'une élimination, chaque passant dans le **rayon de bruit** et dans le champ de vision devient **témoin** : il crie, pointe du doigt, puis s'enfuit.
- Chaque témoin ajoute **1 étoile de chaleur** (2 au maximum par événement).
- Le Chasseur reçoit une **alerte** : un cercle sur la carte. Son rayon dépend du nombre de témoins et de la chaleur du Voyou. 0 témoin donne un grand cercle flou (60 m), un témoin ou plus resserre (35 m, puis 20 m), et une caméra donne la position exacte.
- Le centre du cercle est décalé au hasard dans un rayon égal à la moitié du cercle : le Chasseur sait *autour d'où*, pas *où*.

## Se fondre dans la foule

- Les passants ne courent jamais, s'arrêtent aux passages piétons, attendent au feu.
- Un Voyou qui court, coupe la route n'importe où ou fonce en voiture se repère depuis le ciel.
- Gestes de passant (V1) : s'asseoir sur un banc, téléphoner, regarder une vitrine.

## Le bluff

Le bluff est au cœur du jeu : le Chasseur voit tout d'en haut, mais ne sait jamais à quoi se fier.

- **Faire le passant** : marcher au rythme de la foule, attendre au feu, s'asseoir, téléphoner.
- **Diversions** : déclencher une alarme ou un délit bruyant à un endroit pour agir à l'autre bout de la ville.
- **Fausses pistes** : se balader près des cibles des autres pour attirer les soupçons ; changer de quartier après un coup.
- **Pièges** : glisser un butin sur un innocent pour provoquer une bavure du Chasseur.
- **Indics menteurs** : les Voyous arrêtés peuvent signaler n'importe quoi au Chasseur.
- **Dénonciation** : celui qui vient d'être dénoncé peut se mettre à imiter parfaitement les passants… ou piéger un innocent à côté de lui.

## Coups bas entre Voyous (V1)

- **Balancer** un rival une fois par partie : le Chasseur reçoit sa zone.
- **Racketter** un Voyou démasqué : lui voler la moitié de ses points.
- **Piéger** : glisser un butin sur un innocent ou sur un rival pour attirer le Chasseur.
- **Voler la voiture** d'un rival avec son kidnappé dans le coffre, et donc son contrat.
- **Faux flic** : voler l'uniforme d'un policier et « arrêter » un Voyou.
- **Alliance d'un soir** : la banque ne se braque qu'à deux. Le butin se partage… sauf si l'un part avec la voiture.

## Retourner la situation (V1)

- **Kidnapper le Chasseur** : s'il descend dans la rue en voiture de police, un Voyou peut le mettre dans un coffre. Le Chasseur est bloqué 30 s et le Voyou gagne 40 points.

## Les indics

- Un Voyou arrêté devient **indic** : il voit la ville d'en haut comme le Chasseur, sans les indices.
- Toutes les **60 s**, il peut **signaler une zone** au Chasseur (cercle jaune de 40 m).
- Rien ne l'oblige à dire la vérité.
