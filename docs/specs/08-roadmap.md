# 08 — Feuille de route

Tout le contenu décrit dans ces specs fait partie du jeu. Cette feuille de route ne fixe que **l'ordre de développement** : chaque étape ajoute une couche à un jeu déjà jouable, pour pouvoir tester et équilibrer au fur et à mesure.

## Étape 1 (MVP) — première version jouable

Objectif : jouer une vraie partie entre amis sur Port-Cité, de l'accueil à l'écran de fin.

- [x] Prototype visuel animé et maquette des écrans
- [x] Serveur Node + WebSocket, salons par code, partie aléatoire, entraînement solo
- [x] Ville et passants générés à partir de la graine, identiques partout
- [x] Voyou : marche, course, conduite, voitures garées à voler
- [x] Contrats avec cible décrite par ses traits, méthode demandée et multiplicateur
- [x] Méthodes : couteau, écraser, plongeon (kidnapping + saut avant l'eau)
- [x] Délits : feu rouge, excès de vitesse, vol de voiture
- [x] Témoins, chaleur, alertes au Chasseur
- [x] Chasseur : vue de dessus, sélection, arrestation, caméras, contrôles de police
- [x] Indices progressifs et repères sur les suspects
- [x] Dénonciation du Boss toutes les 90 s (cercle de 16 m + signe distinctif), indics qui signalent des zones
- [ ] Premières parties de test et réglage de l'équilibre (`shared/config.js`)
- [x] Classement en direct, écran de fin avec titres rigolos
- [x] Joueurs IA (Facile, Moyen, Fort) au comportement humain, qui remplissent la partie aléatoire
- [x] Méthodes en plus : pousser à l'eau, voiture piégée (compte à rebours), kidnapping + incendie ; temps de recharge par méthode ; innocent tué = 0 point
- [x] Se cacher dans une maison : alarme si elle est occupée, risque croissant que le propriétaire rentre
- [x] Monde différent à chaque partie : taille, saison, heure, météo, rivière et ponts, 15 lieux, foule à habitudes, événements de décor, bus, tram, vélos (voir 09)
- [x] Humour : morts cartoon et fantômes, onomatopées, Gazette de Blendit en direct, Gazette du lendemain, replay des meilleurs moments
- [x] Cible repérable d'un coup d'œil (panneau CIBLE, flèche pour le dernier), cibles partagées, Voyous qui s'éliminent entre eux
- [x] Flash info télé sur la scène du crime, sound design synthétisé, menu animé sur la ville
- [x] Parties de 8 min en 3 actes + panique générale, méthodes débloquées au fil de la partie
- [x] Pigeon indic (fientes), retour en jeu après élimination par un rival, bonus « trop tard », prime sur le meneur, Boss qui balance aussi le meneur
- [x] Foule qui s'arrête et fait des gestes, gestes du Voyou
- [x] Chasseur : interroger les témoins, jumelles ; deux Chasseurs à partir de 8 joueurs
- [x] Zoom et tremblement au meurtre, réactions, chat vocal de proximité, tenues à débloquer, aide (Tab)
- [x] Fichiers de déploiement : Render (render.yaml), Fly.io (fly.toml), Docker
- [ ] Mise en ligne (fichiers prêts : il reste à créer le service sur Render ou Fly.io)

## Étape 2 (V1) — le chaos et le bluff

- Méthodes : café empoisonné, bouche d'égout, pot de fleurs, conteneur de grue, grande roue
- Délits : tag, distributeur, camion de glaces
- Combo et multiplicateur, diversions (alarme de voiture, alarme incendie)
- Coups bas entre Voyous, kidnapper le Chasseur, prime sur le leader
- Outils du Chasseur : patrouilles, radars, drone, hélico et barrages, couvre-feu
- Événements dynamiques : panne de courant, match, manif, bus qui déraille
- Passants à caractère, panique contagieuse, jauge de chaos, Minute Folie, modificateurs surprise
- Vote de la carte dans le salon

## Étape 3 (V2) — les îles et le mobile

- Cartes Île tropicale, Île volcan, Station de ski, avec leurs méthodes, événements et outils
- Contrôles mobiles et téléphone-manette
- Comptes, statistiques, cosmétiques

## Risques et points ouverts

| Sujet | Risque | Piste |
|---|---|---|
| Équilibrage Chasseur / Voyous | Le Chasseur trop fort avec beaucoup d'indices, ou trop faible | Tests de jeu, valeurs dans `shared/config.js` |
| Désynchronisation des passants | Écart entre clients | Positions en fonction pure du temps, horloge serveur |
| Performance navigateur | Trop de personnages et de décor sur un PC modeste | Instanciation, niveaux de détail, option « qualité » |
| Ton | Thème d'élimination | Rester cartoon : poofs, bulles, pas de sang |
| Nom | BLENDIT déjà déposé quelque part | Vérifier la marque (INPI, EUIPO) et le nom de domaine |
