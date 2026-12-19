# 04 — Ville, cartes et monde vivant

## Génération de la ville (Port-Cité)

- Une **graine** tirée par le serveur génère toute la ville. Tous les clients et le serveur produisent exactement la même ville à partir de cette graine (générateur pseudo-aléatoire déterministe).
- Grille de **8 × 8 pâtés** de 26 m, séparés par des rues de 12 m. Une colonne côté mer est de l'eau, la suivante est le port.
- Le côté du port change à chaque partie (rotation de la ville par quart de tour).

### Quartiers

Placés par diagramme de Voronoï autour de 5 à 6 graines de quartier, le centre étant toujours près du milieu.

| Quartier | Bâtiments | Ambiance |
|---|---|---|
| Centre d'affaires | Tours de verre (16 à 45 m), antennes, toits techniques | Foule dense, costumes |
| Résidentiel | Maisons à toit en pente, pelouses, arbres, cheminées | Calme, chiens, poussettes |
| Vieux quartier | Façades étroites colorées, auvents, marché dans la cour | Très dense, marché |
| Port | Entrepôts, conteneurs empilés, grues animées, bollards | Peu de passants, dockers |
| Parcs | Pelouse, allées, étang, arbres, bancs | Promeneurs, concerts |

### Lieux remarquables

Banque (dans le centre), commissariat, stade, fête foraine (grande roue, carrousel), parcs. Chacun ouvre des méthodes ou des événements (braquage de banque, accident de grande roue, match au stade).

### Rues et trafic

- Chaque intersection a des feux : 5 s de vert pour un axe, 1 s d'orange, puis l'autre axe.
- Les voitures PNJ roulent à droite, s'arrêtent au rouge, gardent leurs distances selon leur longueur, s'arrêtent aux contrôles de police.
- Passages piétons à chaque intersection, marquages au sol.
- Une autoroute sort de la ville vers la campagne et en ramène du trafic.

## La campagne autour

La ville n'est pas posée sur du vide : un décor généré avec la même graine l'entoure.

- Relief de collines qui monte doucement, puis des montagnes enneigées au loin.
- Champs cultivés en patchwork, forêts de feuillus et de sapins.
- Fermes (grange, silo, bétail), éoliennes animées.
- Côte avec plage, rochers, une île avec un phare dont le faisceau tourne, bateaux qui tanguent.
- Montgolfières et nuages qui projettent leur ombre.

La campagne est un décor : les joueurs restent dans la ville (limites invisibles), sauf l'autoroute en V1.

## Les passants

- **300 passants** par carte au départ.
- La plupart marchent en boucle autour d'un pâté, sur le trottoir. Leur position est une **fonction pure du temps** (point de départ, vitesse, sens), donc identique partout sans réseau.
- Environ 12 % restent sur place (attendent, discutent, dansent au concert).
- Ils ne courent jamais, sauf quand ils paniquent.

### Catalogue de looks

Les Voyous tirent leur look dans ce même catalogue.

| Trait | Valeurs |
|---|---|
| Tenue | Imperméable, sweat à capuche, costume-cravate, robe, t-shirt (plusieurs couleurs chacune) |
| Peau | 6 teintes |
| Cheveux | Courts, longs, chignon, chauve, en 7 couleurs |
| Chapeau | Chapeau à ruban (rouge, vert, bleu, jaune), casquette, bonnet à pompon, aucun |
| Lunettes noires | Oui / non |
| Accessoire | Aucun, parapluie (couleur), mallette, sac à dos, sac de courses, chien |
| Silhouette | Largeur et taille variables, quelques enfants |

Ces traits servent d'indices : ils doivent être lisibles depuis la vue du Chasseur.

### Passants à caractère (V1)

- **Mamie au sac** : assomme le Voyou qui agit près d'elle (étourdi 2 s).
- **Touriste qui filme** : caméra mobile, envoie ce qu'il voit au Chasseur.
- **Chien qui aboie** sur les Voyous à moins de 5 m.
- **Mime** : imite les gestes du Voyou le plus proche et attire les regards.

### Panique contagieuse (V1)

Un témoin qui fuit fait fuir les passants qu'il croise. Une rue entière peut détaler : couverture parfaite, mais imprévisible.

## Véhicules

| Type | Longueur | Vitesse | Particularité |
|---|---|---|---|
| Berline | 4,5 m | Normale | Coffre (kidnapping) |
| Citadine | 3,5 m | Normale | Petite, se faufile |
| Taxi | 4,5 m | Normale | Jaune, enseigne |
| Camionnette | 5,2 m | Normale | Haute, cache la vue |
| Pick-up | 5 m | Normale | Benne ouverte |
| Bus | 11 m | Lente | Arrêts de bus (V1) |
| Camion de livraison | 7,6 m | Lente | |
| Sportive | 4,6 m | Rapide | Très voyante |
| Camion de glaces | 5,2 m | Normale | Musique audible de loin |
| Police | 4,5 m | Normale | Gyrophare, Chasseur |

## Événements de la ville

Le serveur déclenche des événements toutes les 1 à 2 min. Ils sont annoncés aux deux camps.

| Événement | Effet | MVP |
|---|---|---|
| Concert au parc | Foule dense qui danse : facile de s'y cacher | Décor |
| Travaux | Une voie fermée, pelleteuse animée | Décor |
| Marché du vieux quartier | Plus de passants dans le quartier | Décor |
| Panne de courant | Feux éteints 45 s : carambolages, feux grillés gratuits | V1 |
| Match au stade | Foule qui sort du stade à la fin | V1 |
| Manif ou carnaval | Cortège qui traverse la ville | V1 |
| Bus qui déraille, bouche d'incendie qui explose | Chaos +10 % | V1 |

### Jauge de chaos (V1)

- Commune à toute la ville, elle monte avec les délits, éliminations et événements.
- Paliers : 50 % plus de paniques, 75 % émeute dans un quartier, 100 % Minute Folie anticipée.

### Minute Folie (V1)

La dernière minute de la partie : points x2, le Chasseur a tous ses outils, la ville part en vrille (nuit, émeute, bus qui déraille).

### Modificateurs surprise (V1)

Tirés au hasard à chaque partie : nuit avec lampadaires, pluie et routes glissantes, voitures sans freins, tout le monde en pyjama.

### Prime sur le leader (V1)

Toutes les 30 s, la position du premier au classement est révélée à tous pendant 3 s.

## Cartes

Les règles de base ne changent pas. Chaque carte apporte son décor, ses méthodes, ses événements et ses outils pour le Chasseur. Les joueurs votent la carte dans le salon, et chaque carte est régénérée à partir de la graine.

| Carte | Décor | Méthodes signatures | Événements | Outils du Chasseur |
|---|---|---|---|---|
| **Port-Cité** (MVP) | La ville décrite ci-dessus | Plongeon, conteneur de grue, grande roue | Panne de courant, concert, match | Caméras, contrôles, patrouilles |
| **Île tropicale** (V2) | Ville balnéaire entourée d'eau, plage, ponton, port de plaisance, îlots en jet-ski | Noix de coco, requins depuis le ponton, jet-ski, parasol | Marée haute, tempête tropicale, fête sur la plage | Maîtres-nageurs, garde-côtes, hélico |
| **Île volcan** (V2) | Village au pied du volcan, route en lacets, téléphérique, observatoire, geysers | Lave, rocher qui dévale, geyser, téléphérique saboté | Éruption (cendres, foule qui fuit), séisme | Capteurs sismiques, barrages, drone thermique |
| **Station de ski** (V2) | Chalets, pistes, télésièges, télécabine, patinoire, dameuse | Avalanche, télésiège qui lâche, dameuse, stalactite, bonhomme de neige piégé | Tempête de neige, descente aux flambeaux, course | Pisteurs, caméras de pistes, motoneige |

Sur la station de ski, tout le monde porte combinaison, bonnet et masque : les indices portent sur les couleurs de combinaison et le matériel (skis, snowboard, luge).
