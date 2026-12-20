// La une de la Gazette de Blendit : une image à partager, générée à la fin de chaque partie.
const HEAD = {
  couteau: (n) => `${n} SORT LE COUTEAU À FROMAGE`,
  ecraser: (n) => `${n} TRANSFORME UN PASSANT EN CRÊPE`,
  pousser: (n) => `BAIGNADE FORCÉE : ${n} FRAPPE AU BORD DE L’EAU`,
  bombe: (n) => `BOUM ! ${n} FAIT SAUTER UNE VOITURE`,
  incendie: (n) => `BARBECUE DE COFFRE : ${n} MET LE FEU`,
  plongeon: (n) => `${n} SAUTE, LA VOITURE COULE`,
  noye: (n) => `${n} OUBLIE DE SAUTER`,
  alarme: (n) => `${n} SURPRIS DANS UN PLACARD`,
  arrest: (n) => `LA POLICE ATTRAPE ${n}`,
  bavure: (n) => `${n} MENOTTE UNE GRAND-MÈRE`,
};
const wrap = (ctx, text, w) => { const out = []; let line = ''; for (const word of text.split(' ')) { const t = line ? line + ' ' + word : word; if (ctx.measureText(t).width > w && line) { out.push(line); line = word; } else line = t; } if (line) out.push(line); return out; };

export function headlineFor(h) {
  if (!h) return 'CALME PLAT À BLENDIT (OU PRESQUE)';
  const name = (h.title.split(/ :| se | élimine | grille | arrête | oublie /)[0] || 'UN INCONNU').toUpperCase();
  return (HEAD[h.kind] || ((n) => `${n} SÈME LE CHAOS`))(name);
}

export async function makeUne(end, photo, best) {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#F4F1E8'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#241b3a'; x.textAlign = 'center';
  x.font = '900 92px Georgia, "Times New Roman", serif'; x.fillText('La Gazette de Blendit', W / 2, 120);
  x.fillRect(60, 145, W - 120, 6); x.fillRect(60, 200, W - 120, 2);
  x.font = 'italic 26px Georgia, serif';
  const d = new Date(); x.fillText(`${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · édition du soir · 1,20 €`, W / 2, 185);
  // gros titre
  x.font = '900 70px Georgia, serif'; const lines = wrap(x, headlineFor(best), W - 140).slice(0, 3);
  lines.forEach((l, i) => x.fillText(l, W / 2, 290 + i * 78));
  let y = 290 + lines.length * 78;
  // photo
  if (photo) {
    const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = photo; });
    if (img) { const ph = 560, pw = W - 120, r = Math.max(pw / img.width, ph / img.height), sw = pw / r, sh = ph / r; x.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 60, y, pw, ph); x.lineWidth = 6; x.strokeRect(60, y, pw, ph); y += ph; }
  }
  x.font = 'italic 24px Georgia, serif'; x.textAlign = 'left'; x.fillText(best ? 'Notre photographe était sur place : ' + best.title + '.' : 'Rien à signaler. Suspect.', 60, y + 36);
  y += 70; x.fillRect(60, y, W - 120, 2); y += 40;
  // colonnes : gagnant et titres de la soirée
  x.font = '900 34px Georgia, serif'; x.fillText(end.winner ? `${end.winner} remporte la soirée` : 'Tous les Voyous sous les verrous', 60, y);
  x.font = '26px Georgia, serif';
  const t = (end.titles || []).slice(0, 4).map((k) => `${k.title} : ${k.name} (${k.why})`);
  if (end.hunter) t.unshift(`Le Chasseur ${end.hunter.name} : ${end.hunter.arrested} arrestation(s)${end.hunter.innocents ? `, ${end.hunter.innocents} bavure(s)` : ''}`);
  t.forEach((l, i) => { const ls = wrap(x, '• ' + l, W - 120); ls.slice(0, 2).forEach((s, j) => x.fillText(s, 60, y + 46 + i * 70 + j * 30)); });
  x.textAlign = 'center'; x.font = '900 26px Georgia, serif'; x.fillStyle = '#C1121F';
  x.fillText('Joue à BLENDIT : ' + location.host, W / 2, H - 40);
  return c.toDataURL('image/jpeg', 0.9);
}
