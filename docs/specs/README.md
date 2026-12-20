# BLENDIT — Spécifications

*Blend in + bandit.* Party game multijoueur dans le navigateur. Des Voyous se fondent dans la foule d'une ville générée au hasard et remplissent des contrats de plus en plus spectaculaires. Un Chasseur gère la ville vue du ciel et enquête pour les démasquer.

## Sommaire

| # | Document | Contenu |
|---|---|---|
| 00 | [Vision](00-vision.md) | Pitch, inspirations, piliers, public, plateformes |
| 01 | [Règles du jeu](01-regles.md) | Rôles, déroulé d'une partie, score, dénonciation du Boss, victoire |
| 02 | [Le Voyou](02-voyou.md) | Contrôles, contrats, méthodes, délits, chaleur, coups bas, indics |
| 03 | [Le Chasseur](03-chasseur.md) | Vue de dessus, enquête et indices, gestion de la ville, arrestations |
| 04 | [Ville, cartes et monde vivant](04-ville-et-cartes.md) | Génération, quartiers, campagne, passants, trafic, événements, chaos, cartes îles |
| 05 | [Interface et écrans](05-ui-ecrans.md) | Accueil, salon, HUD, balance, fin de partie, son |
| 06 | [Direction artistique](06-direction-artistique.md) | Style, personnages, véhicules, palette, animation |
| 07 | [Technique](07-technique.md) | Architecture, réseau, déterminisme, sécurité, performance, déploiement |
| 08 | [Feuille de route](08-roadmap.md) | MVP, V1, V2 et au-delà, avec ce qui est livré |
| 09 | [Variété du monde et humour](09-variete-et-humour.md) | Saisons, heures, météo, rivière, lieux, foule, événements, Gazette, replay |

## Conventions

- **Voyou** : joueur qui se cache et remplit des contrats.
- **Chasseur** : joueur qui gère la ville et arrête les Voyous.
- **Passant** : personnage non joueur (PNJ) de la foule.
- **Contrat** : mission d'élimination d'une cible désignée parmi les passants.
- **Graine** (*seed*) : nombre qui génère une ville identique sur tous les clients.
- Les valeurs chiffrées (durées, points, rayons) sont des **valeurs de départ** à équilibrer en test de jeu. Elles sont regroupées dans `shared/config.js`.
- Le ton reste **cartoon** : pas de sang. Une cible éliminée disparaît dans un nuage d'étoiles, une voiture coule avec des bulles.
