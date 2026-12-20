// Toutes les valeurs d'équilibrage du jeu. Voir docs/specs/01-regles.md.
export const CFG = {
  // Ville
  N: 8, B: 26, R: 12, S: 38,
  WATER_X: 266,
  NPC_COUNT: 300,
  PARKED_CARS: 44,

  // Partie
  GAME_DURATION: 480, // 8 min en 3 actes, puis la panique générale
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
  PLAYER_KILL_PTS: 30, // éliminer un autre Voyou (il sort du jeu et devient indic)
  SHARED_TARGET: 0.45, TARGET_NEAR_RIVAL: 0.5, // probabilité de recevoir la même cible qu'un autre Voyou

  // Chasseur
  CLUE_EVERY: 30,
  ARRESTS_START: 3,
  ARREST_REGEN: 120,
  ARRESTS_MAX: 3,
  INNOCENT_PENALTY: 20,
  CAMERAS: 3,
  CAMERA_RADIUS: 30,
  CHECKPOINTS: 2,
  CHECKPOINT_RADIUS: 5,
  CHECKPOINT_STOP: 2,
  CAMERA_MARK: 5,

  // Indics
  INDIC_PING_EVERY: 60,
  INDIC_PING_RADIUS: 40,
  POOP_EVERY: 20, POOP_RANGE: 30, POOP_MARK: 10, // le pigeon indic marque quelqu'un pour le Chasseur
  VOICE_RANGE: 40, // m : au-delà, on n'entend plus un autre Voyou
  TWO_HUNTERS: 8, ASK_EVERY: 15, ASK_MEMORY: 45, BINO_EVERY: 25, BINO_RADIUS: 30, BINO_TIME: 6,
  RESPAWN: 60, // un Voyou éliminé par un rival revient en jeu après 60 s avec la moitié de ses points
  BOUNTY_LEAD: 30, BOUNTY: 30, // prime sur le meneur quand il a 30 points d'avance
  LEADER_DENOUNCE: 0.34, TOOLATE_BONUS: 2,

  // Chaleur
  HEAT_MAX: 5,
  HEAT_DECAY: 20,

  // Méthodes d'élimination (points de base et rayon des témoins en m)
  // Tuer un passant qui n'est pas sa cible ne rapporte rien : ça ne sert qu'à faire diversion.
  METHODS: {
    couteau: { pts: 10, noise: 10, label: 'Couteau' },
    ecraser: { pts: 20, noise: 18, label: 'Écraser' },
    pousser: { pts: 25, noise: 12, label: 'Poussé à l’eau' },
    bombe: { pts: 35, noise: 40, label: 'Voiture piégée' },
    incendie: { pts: 40, noise: 24, label: 'Kidnapping + incendie' },
    plongeon: { pts: 50, noise: 30, label: 'Plongeon' },
  },
  KIDNAP_NOISE: 14,
  // Temps de recharge (s) de chaque action de meurtre, cohérent avec sa préparation
  COOLDOWNS: { couteau: 8, ecraser: 3, pousser: 10, kidnap: 20, bombe: 45, incendie: 25 },
  BOMB_TIMER: 10, STICKY_TIMER: 6, // bombe collée sur une personne : elle continue de marcher… puis BOUM BOMB_RADIUS: 7.5, BOMB_DRIVER_PENALTY: 10,
  BURN_TIME: 6, PUSH_RANGE: 2.4, PUSH_WATER: 8, ACT_RANGE: 3.4,

  // Se cacher dans une maison : vide = caché, mais le propriétaire peut rentrer ; plus on reste, plus c'est risqué
  HOUSE_OCCUPIED: 0.45, HOUSE_RANGE: 2.6,
  HOUSE_RISK_BASE: 0.004, HOUSE_RISK_GROWTH: 0.0045, // probabilité par seconde = base + croissance × secondes passées
  HOUSE_HEAT_DECAY: 5, HOUSE_ALARM_NOISE: 26,

  // Petits délits
  CRIMES: {
    feu: { pts: 1, noise: 22, label: 'Feu rouge grillé' },
    vitesse: { pts: 1, noise: 22, label: 'Excès de vitesse' },
    vol: { pts: 3, noise: 12, label: 'Vol de voiture' },
    incendie: { pts: 2, noise: 20, label: 'Voiture incendiée' },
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
  KIDNAP_CAR_RANGE: 16, // la voiture libre la plus proche « arrive » : plus besoin de la préparer
  ENTER_CAR_RANGE: 3.4,
  RUNOVER_RANGE: 3.4,
  RUNOVER_SPEED: 5,

  // Feux : vert est-ouest 5 s, orange 1 s, vert nord-sud 5 s, orange 1 s
  LIGHT_CYCLE: 12,

  // Actes : les façons de tuer se débloquent au fil de la partie, le chaos monte tout seul
  ACT2: 0.3, ACT3: 0.6, // fraction de la durée
  PANIC: 60, PANIC_MULT: 2, PANIC_CROWD: 0.9, // dernière minute : points doublés, la foule s'affole
  UNLOCK: { knife: 1, ecraser: 1, enter: 1, honk: 1, push: 2, kidnap: 2, hide: 2, bomb: 3, burn: 3 },
};

export function actAt(t, duration) {
  if (t >= duration - CFG.PANIC) return 4;
  return t >= duration * CFG.ACT3 ? 3 : t >= duration * CFG.ACT2 ? 2 : 1;
}
export const ACT_NAMES = { 1: 'Acte 1 · Mise en jambes', 2: 'Acte 2 · Ça se corse', 3: 'Acte 3 · Le grand chaos', 4: 'PANIQUE GÉNÉRALE' };
export const ACT_UNLOCKS = { 2: 'Débloqué : pousser à l’eau, kidnapper (plongeon) et se cacher dans les maisons', 3: 'Débloqué : voitures piégées et incendies', 4: 'Dernière minute : tous les points ×2 et la foule s’affole !' };

// ---------- « Même cible pour tous » : tout le monde à pied, policiers infiltrés ----------
export const MODE = {
  // une seule touche pour tuer : couteau par défaut, poussée si la victime est au bord de l'eau, bombe collée si on en porte une
  KILL: { couteau: { pts: 10, noise: 10, cd: 5, label: 'Couteau' }, pousser: { pts: 20, noise: 12, cd: 6, label: 'Poussé à l’eau' }, ecraser: { pts: 20, noise: 18, cd: 5, label: 'Poussé sous une voiture' }, bombe: { pts: 30, noise: 40, cd: 0, label: 'Bombe à retardement' } },
  KILL_RANGE: 2.4, PUSH_WATER: 6, STICKY: 6, BOMB_RADIUS: 6.5,
  CRATES_PER_BLOCKS: 0.6, CRATE_RESPAWN: 35, CRATE_RANGE: 1.6, // caisses de bombes à ramasser en passant dessus
  NEXT_TARGET: 4, FAVORED_MULT: 2, // la méthode du moment rapporte ×2
  PLAYER_KILL: 30, POLICE_KILL: 30, // éliminer un autre Voyou ou un policier
  DOWN: 8, // secondes avant de revenir en jeu (avec la moitié de ses points)
  ARREST_PTS: 25, ARREST_MIN: 10, ARREST_RANGE: 2.4, BAVURE_PTS: 10, BAVURE_STUN: 5,
  TRAP_MAX: 3, TRAP_EVERY: 10, TRAP_RANGE: 1.5, TRAP_STUCK: 3.5, // piège à filet invisible posé par la police
  DECOY_EVERY: 40, DECOY_TIME: 30, // leurre : un sosie de la cible ; le Voyou qui l'attaque est pris
  FLAIR_EVERY: 25, FLAIR_RADIUS: 22, FLAIR_TIME: 5, // flair : les Voyous « chauds » ou pressés autour se trahissent
  MARK_TIME: 6, DENOUNCE_EVERY: 60, POLICE_FROM: 6,
  HOLD: 1, FRISK_HOLD: 1.5, FRISK_STUN: 3, MISS_LOCK: 15, DISCOVER: 6, STEALTH_MULT: 1.5, RUN_AFTER: 5,
  SMOKE_EVERY: 30, SMOKE_TIME: 8, SMOKE_R: 6, OUTFIT_EVERY: 45, OUTFIT_TIME: 1.5,
  CAM_MAX: 2, CAM_EVERY: 15, CAM_R: 12, VEST_EVERY: 40, VEST_RANGE: 5, VEST_STUN: 2.5, // 2 policiers à partir de 6 joueurs
};
