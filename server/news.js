// « La Gazette de Blendit » : le journal local commente avec humour ce qui se passe en ville.
// Les brèves arrivent avec quelques secondes de retard et ne citent qu'un quartier : elles amusent sans trahir les joueurs.
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');

const T = {
  couteau: [
    'Un passant {q} meurt d’un « petit coup de canif ». Le maire rappelle que les couteaux, c’est pour le fromage.',
    'Coup de couteau {q} : les témoins décrivent « quelqu’un d’absolument normal ». Merci, très utile.',
    'Drame {q} : la victime « n’a rien vu venir ». La police non plus, d’ailleurs.',
  ],
  ecraser: [
    'Un piéton aplati {q}. Le conducteur ne s’est pas arrêté, le feu non plus d’ailleurs.',
    'Accident {q} : la victime a désormais l’épaisseur d’une crêpe bretonne.',
    'Rappel de la mairie : les trottoirs sont réservés aux piétons. Un automobiliste {q} n’était pas au courant.',
  ],
  pousser: [
    'PLOUF ! Un passant a fait « une chute malencontreuse » dans l’eau {q}. Il a été aidé. Beaucoup aidé.',
    'Baignade interdite {q} : un promeneur n’a visiblement pas eu le choix.',
  ],
  bombe: [
    'BOUM ! Une voiture a explosé {q}. Le concessionnaire parle d’un « défaut de fabrication très ciblé ».',
    'Explosion {q} : les voisins pensaient à un feu d’artifice en avance. Il n’en était rien.',
    'Une voiture piégée saute {q}. L’assureur a déjà fait savoir que « non ».',
  ],
  incendie: [
    'Une voiture flambe {q} avec quelqu’un dans le coffre. Les pompiers dénoncent « un barbecue très mal organisé ».',
    'Incendie {q} : le propriétaire de la voiture cherche toujours ses clés. Et son coffre.',
  ],
  plongeon: [
    'Une voiture plonge dans l’eau {q} avec un passager dans le coffre. Le conducteur, lui, a sauté. Style : 9/10.',
    'Nouvelle mode {q} : garer sa voiture au fond de l’eau. La capitainerie n’apprécie pas.',
  ],
  innocent: [
    'Un passant tué {q} « pour rien ». Le Boss serait furieux : « On n’est pas payés pour ça ! »',
    'Victime au hasard {q}. Les experts parlent d’une « diversion » ou d’un « très mauvais jour ».',
  ],
  noye: [
    'Un automobiliste a oublié de sauter avant l’eau {q}. Il est trempé et vexé.',
    'Plongeon raté {q} : un conducteur est ressorti de l’eau en maillot de corps. Il nie tout.',
  ],
  incendieVide: [
    'Une voiture vide prend feu {q}. Les marshmallows sont arrivés avant les pompiers.',
  ],
  vol: [
    'Encore une voiture volée {q}. Le propriétaire est sûr de l’avoir garée « juste là ».',
    'Vol de voiture {q}. Le voleur a, paraît-il, réglé les rétroviseurs avant de partir.',
  ],
  alarme: [
    'Un habitant {q} a trouvé un inconnu caché dans son placard. L’intrus a prétendu « chercher les toilettes ».',
    'Cambriolage raté {q} : le propriétaire rentrait plus tôt pour une histoire de fromage oublié.',
    'Alarme {q} : un intrus surpris sous un lit. Il affirme être « le nouveau tapis ».',
  ],
  bavure: [
    'Le Chasseur arrête un innocent {q}. La victime : « Je promenais juste mon chien ! » Le chien n’a pas fait de commentaire.',
    'Nouvelle bavure : un citoyen modèle menotté {q}. Il exige des excuses et un croissant.',
    'Erreur judiciaire {q} : la police a arrêté une grand-mère « qui avait un regard louche ».',
  ],
  arrest: [
    '{name} arrêté ! En garde à vue, il réclame « un avocat et des chips ».',
    'Coup de filet : {name} est tombé. Ses voisins le décrivent comme « bizarre, mais poli ».',
  ],
  pkill: [
    'Règlement de comptes {q} : {name} se faisait passer pour un passant. Un collègue l’a reconnu.',
    'Guerre des gangs {q} : {name} est hors jeu. « Il était sur mon contrat », plaide le suspect.',
  ],
  denounce: [
    'Le Boss balance {name} à la police. Motif : « Trop sage, ça fait mauvais genre. »',
    'Règlement de comptes : le Boss reproche à {name} de « ne rien faire de sa vie ».',
  ],
  feu: [
    'Un chauffard grille un feu rouge {q}. Le feu, vexé, est passé au orange.',
  ],
  event: {
    pointe: ['Heure de pointe au centre : les costumes envahissent les trottoirs. On ne distingue plus personne.'],
    mariage: ['Mariage à la mairie ! Les invités sont priés de ne pas tuer les mariés. Merci.'],
    tournage: ['Un film se tourne en ville. Le réalisateur cherche des figurants « au regard innocent ».'],
    braderie: ['Braderie dans le vieux quartier : des bonnes affaires et beaucoup, beaucoup de monde.'],
    parade: ['La parade est en ville ! Confettis, fanfare, et peut-être quelques criminels déguisés.'],
    accident: ['Accident de la circulation : une dépanneuse est sur place. Pour une fois, personne n’est mort.'],
    livraison: ['Une livraison de 400 canapés bloque une rue. Le livreur : « C’est pas moi qui ai commandé ».'],
    concert: ['Concert gratuit au parc ! Ça danse, ça chante, et ça cache sans doute quelques suspects.'],
    match: ['Fin du match au stade : les supporters rentrent chez eux. Bonne chance au Chasseur.'],
  },
  ambiance: {
    pluie: 'Météo : il pleut. Les parapluies sont de sortie, les criminels aussi.',
    brouillard: 'Météo : brouillard épais. La police conseille de « plisser les yeux ».',
    neige: 'Météo : il neige ! Les bonnets sont de sortie. Bonne chance pour reconnaître quelqu’un.',
    canicule: 'Météo : canicule. Tout le monde est en t-shirt et lunettes de soleil. Pratique.',
    clair: 'Météo : grand soleil. Une belle journée pour ne rien faire de mal. Ou pas.',
  },
  calm: [
    'Insolite : un chat élu « habitant le plus suspect » de l’année.',
    'Le maire assure que « la ville est parfaitement sûre ». Il ne sort plus sans casque.',
    'Sondage : 87 % des habitants trouvent leurs voisins « un peu louches ».',
    'Petite annonce : vends coffre de voiture, très spacieux, quelques taches.',
    'La boulangerie du vieux quartier lance la baguette « anti-kidnapping ». Personne ne sait ce que c’est.',
    'Record : 3 jours sans incident. Ah non, pardon, 3 minutes.',
  ],
};

export function headline(kind, vars = {}) {
  const list = T[kind]; if (!list) return null;
  return fill(pick(list), vars);
}
export function eventHeadline(kind) { const l = T.event[kind]; return l ? pick(l) : null; }
export function weatherHeadline(w) { return T.ambiance[w] || null; }
export function calmHeadline() { return pick(T.calm); }
