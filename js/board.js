// Stilisierte Dartscheibe als SVG: Punkte im Spiel, Farbstärke in der Heatmap.
import { BOARD_ORDER } from './logic.js';

const C = 150;
const R = { bull: 8, obull: 20, tIn: 72, tOut: 84, dIn: 118, dOut: 130, num: 142 };
const pt = (r, deg) => [C + r * Math.sin(deg * Math.PI / 180), C - r * Math.cos(deg * Math.PI / 180)];
const f = (n) => n.toFixed(1);

function seg(r1, r2, a1, a2, fill, extra = '') {
  const [a, b] = pt(r2, a1), [c, d] = pt(r2, a2), [e, g] = pt(r1, a2), [h, k] = pt(r1, a1);
  return `<path d="M${f(a)} ${f(b)}A${r2} ${r2} 0 0 1 ${f(c)} ${f(d)}L${f(e)} ${f(g)}A${r1} ${r1} 0 0 0 ${f(h)} ${f(k)}Z" fill="${fill}" ${extra}/>`;
}

const rings = (mult) => mult === 3 ? [[R.tIn, R.tOut]] : mult === 2 ? [[R.dIn, R.dOut]] : [[R.obull, R.tIn], [R.tOut, R.dIn]];

function numbers() {
  return BOARD_ORDER.map((n, i) => {
    const [x, y] = pt(R.num, i * 18);
    return `<text x="${f(x)}" y="${f(y + 5)}" text-anchor="middle" class="bn">${n}</text>`;
  }).join('');
}

// Pseudo-Zufall, damit ein Punkt bei jedem Neuzeichnen an derselben Stelle bleibt
function rand(seed) { const x = Math.sin(seed * 9301 + 49297) * 233280; return x - Math.floor(x); }

function dotPos(t, seed) {
  if (t.segment === 25) {
    const r = t.mult === 2 ? rand(seed) * (R.bull - 3) : R.bull + 2 + rand(seed) * (R.obull - R.bull - 4);
    const a = rand(seed + 1) * 360;
    return pt(r, a);
  }
  const i = BOARD_ORDER.indexOf(t.segment);
  const [r1, r2] = rings(t.mult)[t.mult === 1 ? (rand(seed + 2) < 0.5 ? 0 : 1) : 0];
  const r = r1 + 3 + rand(seed) * (r2 - r1 - 6);
  const a = i * 18 - 6 + rand(seed + 1) * 12;
  return pt(r, a);
}

// dots: [{ segment, mult, color, seed }], highlight: { segment, mult } Zielfeld
export function boardSVG({ dots = [], highlight = null } = {}) {
  let s = '';
  BOARD_ORDER.forEach((n, i) => {
    const a1 = i * 18 - 9, a2 = a1 + 18, o = i % 2;
    const base = o ? 'var(--b1)' : 'var(--b2)', ring = o ? 'var(--b3)' : 'var(--b4)';
    s += seg(R.obull, R.tIn, a1, a2, base) + seg(R.tIn, R.tOut, a1, a2, ring) + seg(R.tOut, R.dIn, a1, a2, base) + seg(R.dIn, R.dOut, a1, a2, ring);
    if (highlight && highlight.segment === n) {
      const rs = highlight.mult ? rings(highlight.mult) : [[R.obull, R.dOut]];
      rs.forEach(([r1, r2]) => (s += seg(r1, r2, a1, a2, 'var(--hl)', 'opacity=".35"')));
    }
  });
  s += `<circle cx="${C}" cy="${C}" r="${R.obull}" fill="var(--b4)"/><circle cx="${C}" cy="${C}" r="${R.bull}" fill="var(--ink)"/>`;
  if (highlight && highlight.segment === 25) s += `<circle cx="${C}" cy="${C}" r="${R.obull}" fill="var(--hl)" opacity=".35"/>`;
  s += numbers();
  dots.forEach((d) => {
    if (!d.segment || !d.mult) return;
    const [x, y] = dotPos(d, d.seed || 1);
    s += `<circle cx="${f(x)}" cy="${f(y)}" r="6" fill="${d.color}" stroke="var(--bg)" stroke-width="2.5"/>`;
  });
  return `<svg viewBox="0 0 300 300" class="board">${s}</svg>`;
}

// counts: { "20:3": 5, ... }, color: CSS-Farbe
export function heatSVG(counts, color) {
  const max = Math.max(1, ...Object.values(counts));
  const op = (k) => { const v = counts[k] || 0; return v ? (0.15 + 0.85 * v / max).toFixed(2) : 0; };
  let s = '';
  BOARD_ORDER.forEach((n, i) => {
    const a1 = i * 18 - 9, a2 = a1 + 18;
    const parts = [[R.obull, R.tIn, 1], [R.tIn, R.tOut, 3], [R.tOut, R.dIn, 1], [R.dIn, R.dOut, 2]];
    parts.forEach(([r1, r2, m]) => {
      s += seg(r1, r2, a1, a2, 'var(--card2)', 'stroke="var(--bg)" stroke-width="1"');
      const o = op(`${n}:${m}`);
      if (o) s += seg(r1, r2, a1, a2, color, `opacity="${o}"`);
    });
  });
  s += `<circle cx="${C}" cy="${C}" r="${R.obull}" fill="var(--card2)" stroke="var(--bg)"/>`;
  const ob = op('25:1'), ib = op('25:2');
  if (ob) s += `<circle cx="${C}" cy="${C}" r="${R.obull}" fill="${color}" opacity="${ob}"/>`;
  s += `<circle cx="${C}" cy="${C}" r="${R.bull}" fill="var(--line)"/>`;
  if (ib) s += `<circle cx="${C}" cy="${C}" r="${R.bull}" fill="${color}" opacity="${ib}"/>`;
  s += numbers();
  return `<svg viewBox="0 0 300 300" class="board">${s}</svg>`;
}

// Liniendiagramm: series [{ values: [..], color }], labels: [first, last]
export function lineSVG(series, labels = []) {
  const W = 300, H = 110;
  const all = series.flatMap((s) => s.values).filter((v) => v != null);
  if (all.length < 2) return '<div class="empty">Noch zu wenig Daten für einen Verlauf.</div>';
  let mx = Math.max(...all), mn = Math.min(...all);
  if (mx === mn) { mx += 1; mn -= 1; }
  const pad = (mx - mn) * 0.1; mx += pad; mn -= pad;
  const len = Math.max(...series.map((s) => s.values.length));
  const x = (i) => (len === 1 ? W / 2 : (i * W) / (len - 1));
  const y = (v) => H - ((v - mn) / (mx - mn)) * H;
  let s = [0, 0.5, 1].map((p) => `<line x1="0" x2="${W}" y1="${H * p}" y2="${H * p}" stroke="var(--line)"/>`).join('');
  s += `<text x="2" y="10" class="ax">${Math.round(mx)}</text><text x="2" y="${H - 3}" class="ax">${Math.round(mn)}</text>`;
  for (const se of series) {
    const pts = se.values.map((v, i) => (v == null ? null : `${f(x(i))},${f(y(v))}`)).filter(Boolean);
    s += `<polyline points="${pts.join(' ')}" fill="none" stroke="${se.color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
    const lastI = se.values.length - 1;
    if (se.values[lastI] != null) s += `<circle cx="${f(x(lastI))}" cy="${f(y(se.values[lastI]))}" r="4" fill="${se.color}"/>`;
  }
  return `<svg viewBox="-4 -8 308 126" class="chart">${s}</svg><div class="axl"><span>${labels[0] || ''}</span><span>${labels[1] || ''}</span></div>`;
}

// Kleine Scheibe für die Trainingskacheln: zeigt, worum es im Training geht
export function miniSVG(mode, color) {
  let s = '';
  BOARD_ORDER.forEach((n, i) => {
    const a1 = i * 18 - 9, a2 = a1 + 18, o = i % 2;
    s += seg(R.obull, R.dOut, a1, a2, o ? 'var(--b1)' : 'var(--b2)');
    s += seg(R.tIn, R.tOut, a1, a2, 'var(--b3)') + seg(R.dIn, R.dOut, a1, a2, 'var(--b3)');
    if (mode === 'atc' && n <= 8) s += seg(R.obull, R.dOut, a1, a2, color, `opacity="${(0.2 + n * 0.09).toFixed(2)}"`);
    if (mode === 'score20' && n === 20) s += seg(R.obull, R.dOut, a1, a2, color, 'opacity=".95"');
    if (mode === 'c121' && (n === 20 || n === 19)) s += seg(R.tIn, R.tOut, a1, a2, color, 'opacity=".95"');
    if (mode === 'c121' && n === 12) s += seg(R.dIn, R.dOut, a1, a2, color, 'opacity=".95"');
    if (mode === 'doubles') s += seg(R.dIn, R.dOut, a1, a2, color, 'opacity=".85"');
  });
  s += `<circle cx="${C}" cy="${C}" r="${R.obull}" fill="var(--b4)"/><circle cx="${C}" cy="${C}" r="${R.bull}" fill="${mode === 'doubles' ? color : 'var(--ink)'}"/>`;
  return `<svg viewBox="16 16 268 268" class="mini-board" aria-hidden="true">${s}</svg>`;
}
