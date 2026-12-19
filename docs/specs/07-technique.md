# 07 — Technique

## Architecture

```
blendit/
├── shared/          Code commun client et serveur (ES modules, sans dépendance)
│   ├── config.js    Toutes les valeurs d'équilibrage
│   ├── rng.js       Générateur pseudo-aléatoire déterministe
│   ├── city.js      Génération de la ville (données pures : pâtés, rues, passants, voitures garées)
│   └── protocol.js  Types de messages réseau
├── server/
│   ├── index.js     Serveur HTTP (fichiers statiques) + WebSocket
│   ├── room.js      Un salon : joueurs, réglages, boucle de partie
│   └── game.js      Règles : contrats, éliminations, délits, chaleur, balance, outils du Chasseur
├── client/
│   ├── index.html   Accueil, salon, jeu
│   ├── main.js      Écrans et réseau
│   ├── render.js    Rendu Three.js de la ville à partir des données de city.js
│   ├── voyou.js     Contrôles et HUD du Voyou
│   └── chasseur.js  Contrôles et HUD du Chasseur
└── demo.html        Prototype visuel animé (autonome)
```

- **Client** : HTML + ES modules sans étape de build. Three.js chargé depuis jsDelivr (version figée).
- **Serveur** : Node.js 18+, un seul paquet (`ws`). Il sert aussi les fichiers du client.
- Le serveur et le client importent les mêmes fichiers de `shared/`.

## Déterminisme

- La ville, les looks et les trajets des passants dérivent de la **graine** de la partie.
- La position d'un passant est une **fonction pure** `pnjAt(id, t)` du temps de partie. Le serveur et tous les clients la calculent sans échange réseau.
- Les voitures PNJ du décor sont simulées sur chaque client (pas d'enjeu de jeu). Les voitures **conduites par des joueurs** et celles impliquées dans une élimination sont synchronisées.
- L'horloge de partie est envoyée par le serveur. Le client la corrige en continu (décalage moyen calculé à chaque message).

## Réseau

- WebSocket, messages JSON.
- **Client → serveur**, 15 fois par seconde : état du joueur (position, orientation, à pied ou en voiture, vitesse, course). Les actions (E, Espace, clics du Chasseur) sont envoyées à part, quand elles ont lieu.
- **Serveur → clients**, 15 fois par seconde : instantané (positions des joueurs, voitures de joueurs, passants éliminés, temps). Les événements (élimination, alerte, balance, indice) sont envoyés à part.
- **Filtrage par rôle** : le Chasseur reçoit les positions des Voyous comme celles de personnages ordinaires, sans leur pseudo. Il ne reçoit jamais les cibles des contrats, seulement les indices.

### Autorité

- Le **mouvement** est calculé par le client (fluidité, jeu entre amis). Le serveur limite la vitesse et rejette les téléportations.
- Les **règles** sont sur le serveur : il valide chaque action (distance réelle à la cible, voiture à portée, vitesse d'impact), compte les témoins, attribue les points, décide des arrestations et des balances.

## Messages principaux

| Sens | Type | Contenu |
|---|---|---|
| C→S | `hello` | pseudo |
| C→S | `create` / `join` / `quick` | code du salon |
| C→S | `settings` / `start` | réglages, lancement (hôte) |
| C→S | `state` | x, z, yaw, mode (pied, voiture), vitesse, course, id de voiture |
| C→S | `act` | action contextuelle (couteau, kidnapping, monter, descendre, sauter) |
| C→S | `hunter` | arrestation, pose de caméra, pose de contrôle, déplacement d'outil |
| C→S | `ping` | signalement d'un indic |
| S→C | `lobby` | joueurs, réglages, code |
| S→C | `start` | graine, rôle, contrat, temps de départ |
| S→C | `snap` | instantané |
| S→C | `event` | élimination, délit, alerte, indice, balance, arrestation, fin |

## Sécurité et anti-triche

- Les codes de salon (4 lettres) ne donnent accès à rien d'autre que le salon.
- Le serveur ne fait jamais confiance au client pour une élimination, une arrestation ou des points.
- Pseudos limités à 16 caractères, affichés comme du texte (jamais comme du HTML).
- Un salon vide est détruit après 5 minutes.

## Performance

- Passants et arbres en `InstancedMesh` (une instance par personnage, une matrice par partie du corps).
- Ville statique fusionnée par couleur : quelques dizaines d'appels de dessin.
- Cible : 60 images/s sur un portable récent, 30 sur un PC modeste. Ombres sur une zone limitée autour de la caméra.
- Mobile (V2) : moins de passants affichés, ombres coupées.

## Déploiement

- En local : `npm install` puis `npm start`, ouvrir `http://localhost:3000`.
- En ligne : n'importe quel hébergeur Node avec WebSocket (Render, Fly.io, Railway). Un seul processus sert le client et le jeu.
- GitHub Pages ne peut héberger que le prototype visuel (`demo.html`), pas le serveur de jeu.
