# BLENDIT

*Blend in + bandit* : party game multijoueur dans le navigateur, à jouer entre potes en soirée.

Des Voyous se fondent parmi des centaines de passants dans une ville générée au hasard. Ils remplissent des contrats de façon de plus en plus spectaculaire. Le Chasseur, lui, gère la ville vue d'en haut et enquête pour les démasquer.

![Survol de la ville](docs/captures/survol.png)

## Jouer

Il faut [Node.js](https://nodejs.org) 18 ou plus récent.

```bash
npm install
npm start
```

Puis ouvrir <http://localhost:3000>, choisir un pseudo et **Créer une partie**. Partage le lien du salon (`?room=CODE`) avec tes amis sur le même réseau, ou déploie le serveur en ligne (voir plus bas).

- Seul dans le salon, le bouton lance un **entraînement** de 5 min, sans Chasseur.
- À partir de 2 joueurs, un **Chasseur** est désigné (il tourne à chaque partie, en priorité parmi ceux qui le souhaitent), les autres sont **Voyous**.
- **Partie aléatoire** sans personne en ligne : des **IA** (Facile, Moyen, Fort) rejoignent le salon une à une et jouent comme des humains. L'hôte peut aussi en ajouter dans n'importe quel salon.

### Contrôles

| | Voyou | Chasseur / indic |
|---|---|---|
| Se déplacer | ZQSD / WASD / flèches | Glisser la carte, ZQSD, molette pour zoomer |
| Courir (suspect !) | Maj | |
| Actions (affichées à l'écran selon ce qui est à portée) | E, F, R, C : couteau, pousser à l'eau, kidnapper, voler, bombe, incendie, se cacher, sortir | Clic : sélectionner un personnage |
| Outils | | Barre du bas : caméras, contrôles de police, interroger un témoin, jumelles |
| Sauter de la voiture en marche | Espace | |
| Klaxonner / siffler (tout le monde l'entend) | H | |
| Gestes de passant (téléphoner, regarder autour, lacet) | 1, 2, 3 | |
| Micro (chat vocal de proximité) | V | V |
| Couper le son | M | M |
| Aide (toutes les commandes) | Tab ou F1 | Tab ou F1 |

### Options du serveur

| Variable | Effet |
|---|---|
| `PORT` | Port d'écoute (3000 par défaut) |
| `LOCAL_THREE=1` | Sert Three.js depuis `node_modules` au lieu du CDN (jeu hors ligne) |
| `BLENDIT_FAST=1` | Intervalles raccourcis pour tester (indices, dénonciation) |
| `BLENDIT_PRACTICE=75` | Avec `BLENDIT_FAST`, durée de l'entraînement en secondes (pour voir vite le replay de fin) |

### Tests

- `node tools/test-actions.mjs` : vérifie les actions (innocent à 0 point, recharges, bombe, incendie, poussée, cachette et alarme)
- `node tools/simulate.mjs [facile|moyen|fort]` : partie complète entre IA en accéléré, avec la Gazette

### Déployer en ligne

Le jeu tient dans un seul processus Node (fichiers + WebSockets). Trois options prêtes à l'emploi :

| Hébergeur | Comment | Coût |
|---|---|---|
| **Render** (le plus simple) | Sur render.com : *New +* > *Blueprint* > choisir ce dépôt. `render.yaml` fait le reste. Le lien ressemble à `https://blendit.onrender.com` | Gratuit (le serveur s'endort après 15 min sans joueur : la première connexion prend ~30 s) |
| **Fly.io** | `fly launch --copy-config` puis `fly deploy` (`fly.toml`, serveur à Paris) | Quelques euros par mois au plus |
| **Docker** | `docker build -t blendit . && docker run -p 8080:8080 blendit` | Ta machine |

Le chat vocal passe en pair à pair (WebRTC) : il demande le **https** (fourni par Render et Fly) et l'accord du micro dans le navigateur.

### Rôles

- **Les Voyous**, de 6 à 10 joueurs, chacun pour soi : ils sont perdus parmi les passants et doivent passer inaperçus.
- **Le Chasseur**, 1 joueur, uniquement en vue de dessus façon SimCity : il gère la ville et arrête les Voyous.

### Règle de la dénonciation

- Le score de chaque Voyou est visible par tous en temps réel.
- Toutes les 90 s, le Boss **dénonce** au Chasseur le Voyou qui a le moins de points : position exacte pendant 5 s et un indice sur son look.
- Seul le Chasseur élimine, en arrêtant. Les Voyous arrêtés deviennent des **indics** : ils peuvent signaler une zone au Chasseur.
- Fin au bout de 12 min ou quand tous les Voyous sont arrêtés. Le meilleur score parmi les Voyous libres gagne. Le Chasseur gagne s'il en a arrêté au moins la moitié.

### Contrats

- Chaque Voyou reçoit une cible, décrite par ses traits : chapeau, ruban, tenue, accessoire, quartier.
- Il y a plusieurs façons de remplir un contrat, et la méthode demandée multiplie les points :
  - **discrètes** : couteau dans la foule, café empoisonné, bouche d'égout ;
  - **mises en scène** : écraser la cible en voiture, lui lâcher un pot de fleurs ou le conteneur d'une grue dessus ;
  - **signatures**, avec un gros bonus : kidnapping puis voiture jetée dans le port en sautant juste avant (« Plongeon »), kidnapping puis voiture incendiée, accident de grande roue.
- Les petits délits rapportent aussi des points : feu rouge grillé, excès de vitesse, vol de voiture, tag.
- Les témoins augmentent la « chaleur » du Voyou.

### Le Chasseur

- **Enquête** : un nouvel indice sur la prochaine victime arrive toutes les 30 s. Les passants qui correspondent sont mis en évidence sur sa carte.
- **Gestion de la ville** : poser des caméras, installer des contrôles de police, envoyer des patrouilles.
- **Outils débloqués avec le temps** : radars, drone, hélico et barrages, couvre-feu.
- **Pénalité** : arrêter un innocent bloque ses outils pendant 20 s.

### Chaos et ville vivante

- Une jauge de chaos commune à toute la ville.
- Des événements : panne de courant, concert, travaux, marché, match.
- Des passants à caractère : mamie au sac, touriste qui filme, chien qui aboie.
- Des coups bas entre Voyous : piéger un rival, voler sa voiture.
- Une prime sur le leader, dont la position est révélée régulièrement.
- La possibilité de kidnapper le Chasseur s'il descend dans la rue.
- Une « Minute Folie » finale où les points comptent double.
- Un best-of des replays et des titres rigolos en fin de partie.

## Maquette des écrans

| | |
|---|---|
| ![Accueil](docs/maquette/1-accueil-salon.png) | ![Vue Voyou](docs/maquette/2-vue-voyou.png) |
| ![Vue Chasseur](docs/maquette/3-vue-chasseur.png) | ![Balance](docs/maquette/4-balance-du-boss.png) |
| ![Fin de partie](docs/maquette/5-fin-de-partie.png) | ![Minute Folie](docs/maquette/6-minute-folie.png) |

## Technique visée

- **Rendu** : Three.js, ville low-poly générée procéduralement, foule en `InstancedMesh`, style cel-shading avec contours.
- **Multijoueur** : Node.js et Colyseus, avec salons privés par code ou partie aléatoire.
- **Passants** : simulés de façon déterministe à partir de la graine et de l'horloge de la partie. Seuls les joueurs sont synchronisés.
- **Extras** : chat vocal de proximité.

## Prochaines étapes

1. Contrôles jouables : déplacer le Voyou au clavier ou à la manette, poser caméras et contrôles côté Chasseur.
2. Salons multijoueur avec Colyseus.
3. Contrats et méthodes, avec le système de points.
4. Indices du Chasseur et arrestations.
5. Nouvelles cartes : île tropicale, île volcan, station de ski.

## Cartes prévues

Chaque carte garde les règles de base, mais apporte son propre décor, ses méthodes de contrat, ses événements et ses outils pour le Chasseur. Les joueurs votent pour la carte dans le salon, et chaque carte est régénérée au hasard.

| Carte | Méthodes signatures | Événements | Outils du Chasseur |
|---|---|---|---|
| Port-Cité (actuelle) | Plongeon au port, conteneur lâché par la grue, accident de grande roue | Panne de courant, concert, match | Caméras, contrôles de police, patrouilles |
| Île tropicale | Noix de coco, requins depuis le ponton, jet-ski, parasol | Marée haute, tempête tropicale, fête sur la plage | Maîtres-nageurs, garde-côtes, hélico |
| Île volcan | Lave, rocher qui dévale, geyser, téléphérique saboté | Éruption (cendres, foule qui fuit), séisme | Capteurs sismiques, barrages, drone thermique |
| Station de ski | Avalanche, télésiège qui lâche, dameuse, stalactite | Tempête de neige, descente aux flambeaux, course | Pisteurs, caméras de pistes, motoneige |

## Mode « même cible pour tous » (décembre 2026)

Tout le monde est à pied dans la foule, en vue rapprochée. Une seule cible commune, connue de tous (police comprise).

- **Voyous** : `E` tue (couteau, ou pousse à l'eau si c'est à côté, ou colle la bombe ramassée dans une caisse rouge). Foncer en voiture écrase. `F` fumigène (se libère d'un piège, efface le repérage). `G` change de tenue. On peut tuer les autres Voyous et les policiers infiltrés (+30).
- **Policiers infiltrés** : `E` arrête (+25, bavure −10 sur un innocent). `R` piège invisible, `C` caméra « action suspecte », `F` leurre (sosie de la cible), `G` gilet pare-coups sur la cible, `X` flair.
- Mourir ou être arrêté : retour 8 s plus tard avec la moitié de ses points.
- Après chaque meurtre, la foule autour détale dans tous les sens.
- La Gazette ne s'affiche plus pendant la partie.

Tests : `node tools/test-actions.mjs` (règles du mode), `node tools/simulate.mjs moyen` (partie entre IA).

### Sensations « GTA »

Vue de dessus inclinée. Étoiles de recherche ★ pour les Voyous : les témoins les font monter, et à partir de 3 étoiles la police reçoit ta position régulièrement. Gros tampons « CIBLE ÉLIMINÉE ! », « ÉLIMINÉ », « ARRÊTÉ » (écran en noir et blanc pendant qu'on est hors jeu). Les passants crient en fuyant. Une radio s'annonce quand on monte en voiture. `E` vise la personne devant soi. Gestes : 1 téléphone, 2 regarder, 3 lacet, 4 danser, 5 saluer, 6 s'asseoir.

### Modèles 3D

Les immeubles du centre, les voitures et les réverbères viennent du pack **KayKit City Builder Bits** de Kay Lousberg (licence CC0, www.kaylousberg.com), dans `client/kaykit/`. S'ils ne se chargent pas, le jeu retombe sur ses formes simples.
