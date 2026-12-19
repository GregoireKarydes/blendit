# 08 — Feuille de route

## MVP — première version jouable

Objectif : jouer une vraie partie entre amis sur Port-Cité, de l'accueil à l'écran de fin.

- [x] Prototype visuel animé et maquette des écrans
- [ ] Serveur Node + WebSocket, salons par code, partie aléatoire, entraînement solo
- [ ] Ville et passants générés à partir de la graine, identiques partout
- [ ] Voyou : marche, course, conduite, voitures garées à voler
- [ ] Contrats avec cible décrite par 3 traits
- [ ] Méthodes : couteau (10), écraser (20), plongeon (40)
- [ ] Délits : feu rouge (+1), vol de voiture (+2)
- [ ] Témoins et alertes au Chasseur
- [ ] Chasseur : vue de dessus, sélection, arrestations illimitées avec pénalité « innocent », 3 caméras
- [ ] Indices progressifs et repères sur les suspects
- [ ] Dénonciation du Boss toutes les 90 s (position 5 s + indice de look), indics qui signalent des zones
- [ ] Classement en direct, écran de fin avec titres rigolos
- [ ] Déploiement sur un hébergeur Node

## V1 — le chaos

- Chaleur, méthode demandée avec multiplicateur, excès de vitesse, contrôles de police, arrestations limitées si besoin d'équilibrage

- Méthodes : café empoisonné, bouche d'égout, pot de fleurs, conteneur de grue, voiture incendiée, grande roue
- Délits : tag, distributeur, camion de glaces
- Combo et multiplicateur, diversions (alarme de voiture, alarme incendie)
- Gestes de passant
- Coups bas entre Voyous, kidnapper le Chasseur, prime sur le leader
- Outils du Chasseur : patrouilles, radars, drone, hélico et barrages, couvre-feu
- Événements dynamiques : panne de courant, match, manif, bus qui déraille
- Passants à caractère, panique contagieuse, jauge de chaos, Minute Folie, modificateurs surprise
- Chat vocal de proximité, sons
- Best-of en replays
- Vote de la carte dans le salon

## V2 — les îles et le mobile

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
