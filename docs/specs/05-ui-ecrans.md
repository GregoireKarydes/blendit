# 05 — Interface et écrans

Les maquettes sont dans [`docs/maquette/`](../maquette/).

## Accueil

- Logo BLENDIT, accroche : « Fonds-toi dans la foule. Fais des bêtises. Sois le dernier en liberté. »
- Champ **pseudo** (mémorisé dans le navigateur).
- Boutons : **Créer une partie**, **Partie aléatoire** (rejoint un salon public en attente, sinon en crée un), **Rejoindre** avec un code de 4 lettres.
- Un lien `?room=CODE` rejoint directement.
- Rappel des règles en 3 lignes.

## Salon

- Code du salon en grand, bouton **Copier le lien**.
- Liste des joueurs (pastille de couleur, pseudo, « Hôte »), places libres en pointillés.
- Réglages de l'hôte : durée de partie, intervalle de balance, carte (V1), salon public ou privé, modificateurs (V1).
- **IA** (hôte) : ajouter une IA Facile, Moyen ou Fort, changer son niveau, la retirer. Dans le salon seulement, une étiquette « IA » les signale ; en jeu, rien ne les distingue des humains.
- **Rôle souhaité** : Peu importe, Voyou ou Chasseur. Le Chasseur est choisi en priorité parmi ceux qui le souhaitent.
- **Lancer la partie** (hôte). À 1 joueur, le lancement démarre un **entraînement solo**.

## HUD du Voyou

| Zone | Contenu |
|---|---|
| Haut gauche | Badge VOYOU, pseudo, score en gros, multiplicateur, chaleur en étoiles |
| Sous le score | Carte du **contrat** : traits de la cible, méthode demandée et multiplicateur, temps restant |
| Haut centre | Chrono de la prochaine balance, message d'alerte si on est dernier ou avant-dernier |
| Sous le chrono | Bandeau des événements en cours |
| Haut droite | Classement en direct, avec mention PRIME et DANGER |
| Bas gauche | Fil des événements (délits, éliminations, balances) |
| Bas centre | Action possible : touche + texte + effet (« E · Couteau · +10 pts, bruit faible ») |
| Bas droite | Mini-carte (V1), indicateur du chat de proximité (V1) |

Étiquettes 3D au-dessus de la tête : « Toi », « Cible » quand elle est proche, « ! » au-dessus des témoins, gains de points qui s'envolent.

## HUD du Chasseur

| Zone | Contenu |
|---|---|
| Haut gauche | Badge CHASSEUR, Voyous en liberté, arrestations restantes, chaos |
| Gauche | Panneau **Enquête** : indices reçus par contrat, nombre de suspects |
| Droite | **La ville en direct** : événements en cours, fil des alertes |
| Bas | Barre **Gestion de la ville** : Arrestation, Caméras (n/4), Contrôles (n/2), outils verrouillés avec leur minute de déblocage |
| Carte | Cercles d'alerte, repères jaunes sur les suspects, cônes des caméras, barrages, fiche du personnage sélectionné |

## Balance du Boss

- **Côté Voyous** : bandeau 3 s, « Le Boss a balancé Chloé au Chasseur ! 39 pts : la plus sage de la bande ». La dénoncée voit en plus « Le Chasseur sait où tu es : bouge ! ».
- **Côté Chasseur** : un cercle rouge de 16 m apparaît sur la carte, avec le signe distinctif du dénoncé.

## Arrestation

Bandeau 3 s : « Nico a arrêté Max ! », puis « Max devient indic ». Si c'était un innocent : « Bavure ! Outils bloqués 20 s ».

## Fin de partie

- Gagnant en grand, classement final.
- **Best-of** : 3 replays des moments les plus fous (V1 : enregistrement des positions des 10 dernières secondes avant chaque gros événement).
- **Titres rigolos** : Chauffard de l'année (feux grillés), Kidnappeur en série, Chasseur myope (innocents arrêtés), Roi de la diversion, Noyé de la soirée…
- Boutons : **Rejouer avec une nouvelle ville**, **Retour au salon**.

## Son (V1)

- **Chat vocal de proximité** : on entend les joueurs proches de soi, et ils nous entendent. Les indics et le Chasseur parlent entre eux.
- Ambiance de ville, klaxons, cris de dessin animé, sirènes, musique du camion de glaces, coffre qui tape.

## Accessibilité

- Toutes les informations de couleur ont aussi un texte ou une forme (étoiles, libellés).
- Textes du HUD d'au moins 13 px, contraste suffisant sur fond sombre.
- Options : réduire les mouvements de caméra, sous-titres des sons importants (V1).
