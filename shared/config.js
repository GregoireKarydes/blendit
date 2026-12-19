// Toutes les valeurs d'équilibrage du jeu. Voir docs/specs/01-regles.md.
export const CFG = {
  // Ville
  N: 8, B: 26, R: 12, S: 38,
  WATER_X: 266,
  NPC_COUNT: 300,
  PARKED_CARS: 44,

  // Partie
  GAME_DURATION: 720,
  PRACTICE_DURATION: 300,
  MAX_PLAYERS: 11,

  // Dénonciation du Boss
  DENOUNCE_EVERY: 90,
  DENOUNCE_REVEAL: 5,
  DENOUNCE_RADIUS: 16,

  // Contrats
  CONTRACT_TIME: 180,
  CONTRACT_COOLDOWN: 10,
  CONTRACT_MULT: 2,
  TARGET_MARKER_RANGE: 25,

  // Chasseur
  CLUE_EVERY: 30,
  ARRESTS_START: 3,
  ARREST_REGEN: 120,
  ARRESTS_MAX: 3,
  INNOCENT_PENALTY: 20,
  CAMERAS: 4,
  CAMERA_RADIUS: 30,
  CHECKPOINTS: 2,
  CHECKPOINT_RADIUS: 5,
  CHECKPOINT_STOP: 2,
  CAMERA_MARK: 5,

  // Indics
  INDIC_PING_EVERY: 60,
  INDIC_PING_RADIUS: 40,

  // Chaleur
  HEAT_MAX: 5,
  HEAT_DECAY: 20,

  // Méthodes d'élimination (points de base et rayon des témoins en m)
  METHODS: {
    couteau: { pts: 10, noise: 10, label: 'Couteau' },
    ecraser: { pts: 20, noise: 18, label: 'Écraser' },
    plongeon: { pts: 50, noise: 30, label: 'Plongeon' },
  },
  KIDNAP_NOISE: 14,

  // Petits délits
  CRIMES: {
    feu: { pts: 1, noise: 22, label: 'Feu rouge grillé' },
    vitesse: { pts: 1, noise: 22, label: 'Excès de vitesse' },
    vol: { pts: 3, noise: 12, label: 'Vol de voiture' },
  },
  CRIME_COOLDOWN: 5,
  SPEED_LIMIT: 14,
  DROWN_PENALTY: 10,

  // Alertes (rayon du cercle selon le nombre de témoins)
  ALERT_R0: 60, ALERT_R1: 35, ALERT_R3: 20,

  // Déplacements (m/s)
  WALK: 2.0, RUN: 6.5, // marcher au rythme des passants (1,2 à 2 m/s) est la meilleure couverture
  CAR_MAX: 21, CAR_ACC: 11, CAR_TURN: 2.4, CAR_COAST: 3,

  // Portées des actions (m)
  KNIFE_RANGE: 2.0,
  KIDNAP_RANGE: 2.4,
  KIDNAP_CAR_RANGE: 7,
  ENTER_CAR_RANGE: 3.4,
  RUNOVER_RANGE: 2.6,
  RUNOVER_SPEED: 6,

  // Feux : vert est-ouest 5 s, orange 1 s, vert nord-sud 5 s, orange 1 s
  LIGHT_CYCLE: 12,
};
