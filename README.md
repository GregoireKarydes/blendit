# BLENDIT

*Blend in + bandit* : party game multijoueur dans le navigateur, à jouer entre potes en soirée.

Des Voyous se fondent parmi des centaines de passants dans une ville générée au hasard. Ils remplissent des contrats de façon de plus en plus spectaculaire. Le Chasseur, lui, gère la ville vue d'en haut et enquête pour les démasquer.

![Survol de la ville](docs/captures/survol.png)

## État actuel

`demo.html` est un **prototype visuel animé**, pas encore jouable. Il montre :

- une ville 3D low-poly générée à partir d'une graine, différente à chaque partie ;
- une scène de contrat jouée en boucle ;
- les trois caméras du jeu : survol, vue Voyou, vue Chasseur.

Pour le lancer, ouvrir `demo.html` dans un navigateur récent. Three.js est chargé depuis jsDelivr, donc il faut une connexion internet. On peut aussi servir le dossier avec n'importe quel serveur statique (`python3 -m http.server`) ou via GitHub Pages.

Paramètres d'URL :

- `?seed=12345` : génère une ville précise ;
- `?view=voyou` ou `?view=chasseur` : ouvre directement sur une vue.

## Le concept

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
