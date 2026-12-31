// Level-Pfad: 500 Level in 25 Kapiteln, nach festen Regeln erzeugt.
// Jedes Level ist für alle gleich (Zufall mit fester Saat), wird von Kapitel zu Kapitel schwerer.
import { label } from './logic.js';

export const LEVELS = 500;
export const PER_CHAPTER = 20;
export const CHAPTERS = [
  'Einwerfen', 'Wohnzimmer', 'Hobbykeller', 'Vereinsheim', 'Kreisliga',
  'Bezirksliga', 'Landesliga', 'Verbandsliga', 'Oberliga', 'Regionalliga',
  'Dritte Liga', 'Zweite Liga', 'Bundesliga', 'Pokalrunde', 'Viertelfinale',
  'Halbfinale', 'Finale', 'Meisterschaft', 'Europa-Tour', 'Grand Prix',
  'Masters', 'Weltrangliste', 'Weltmeisterschaft', 'Hall of Fame', 'Legende',
];
// Schwerpunkt je Kapitel
const FOCUS = [
  'hit', 'hit', 'seq', 'bull', 'hit', 'double', 'seq', 'triple', 'score', 'double',
  'checkout', 'triple', 'score', 'checkout', 'double', 'mixed', 'score', 'checkout', 'triple', 'mixed',
  'checkout', 'score', 'mixed', 'checkout', 'mixed',
];
const FOCUS_NAME = { hit: 'Felder', seq: 'Reihenfolge', bull: 'Bull', double: 'Doppel', triple: 'Triple', score: 'Scoring', checkout: 'Checkout', mixed: 'Alles' };

// kleiner Zufallsgenerator mit Saat
function rng(seed) {
  // Saat gut durchmischen, damit benachbarte Level verschiedene Aufgaben bekommen
  let h = (seed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  let s = (h ^ (h >>> 16)) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const pick = (r, list) => list[Math.floor(r() * list.length)];

const POPULAR = [20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
const GOOD_DOUBLES = [20, 16, 8, 10, 12, 18, 4, 2, 14, 6];

export function chapterOf(n) { return Math.ceil(n / PER_CHAPTER); }

// Aufgabe für Level n (1..500); seed erlaubt Varianten (Tages-Challenge)
// Kennung einer Aufgabe, um Wiederholungen zu erkennen
const levelKey = (lv) => [lv.type, lv.seg, lv.mult, lv.seq && lv.seq[0], lv.start, lv.points].join(':');
const cache = new Map();

// Level n so erzeugen, dass es sich von den drei Leveln davor unterscheidet
export function makeLevel(n, seed = n) {
  if (seed !== n) return rawLevel(n, seed);
  if (cache.has(n)) return cache.get(n);
  const recent = [];
  for (let i = 1; i <= 3 && n - i >= 1; i++) { const p = makeLevel(n - i); recent.push(levelKey(p), p.seg); }
  let lv = rawLevel(n, n);
  for (let tryNo = 1; tryNo < 25 && (recent.includes(levelKey(lv)) || (lv.seg && recent.includes(lv.seg))); tryNo++) lv = rawLevel(n, n + tryNo * 1000);
  cache.set(n, lv);
  return lv;
}

function rawLevel(n, seed) {
  const tier = chapterOf(n) - 1;               // 0..24
  const r01 = ((n - 1) % PER_CHAPTER) / (PER_CHAPTER - 1); // 0..1 innerhalb des Kapitels
  const r = rng(seed * 7919 + 17);
  let type = FOCUS[tier];
  // etwa jede dritte Aufgabe wiederholt einen früheren Schwerpunkt
  if (type === 'mixed' || (tier > 0 && r() < 0.3)) type = pick(r, FOCUS.slice(0, Math.max(1, tier)).filter((x) => x !== 'mixed'));
  // schon im ersten Kapitel ab und zu Bull oder eine kurze Reihenfolge
  else if (tier <= 1 && r() < 0.4) type = pick(r, ['bull', 'seq']);
  // in den ersten 10 Leveln noch keine Reihenfolge-Aufgaben
  if (n <= 10 && type === 'seq') type = r() < 0.5 ? 'hit' : 'bull';
  const ease = Math.max(0.45, 1 - tier * 0.022 - r01 * 0.12); // kleiner = schwerer
  const lv = { n, type, tier };
  if (type === 'hit') {
    lv.seg = tier < 2 ? pick(r, [20, 19, 18, 16, 1, 5]) : pick(r, POPULAR);
    lv.k = 2 + Math.round(r01 * 2) + Math.floor(tier / 5);
    lv.darts = Math.max(6, Math.round(lv.k * 6.5 * ease));
  } else if (type === 'bull') {
    lv.seg = 25; lv.k = 1 + Math.round(r01 * 2) + Math.floor(tier / 8);
    lv.darts = Math.max(6, Math.round(lv.k * 15 * ease));
  } else if (type === 'double') {
    lv.seg = pick(r, tier < 8 ? GOOD_DOUBLES.slice(0, 4) : GOOD_DOUBLES); lv.mult = 2;
    lv.k = 1 + Math.round(r01 * 2) + Math.floor(tier / 9);
    lv.darts = Math.max(6, Math.round(lv.k * 20 * ease));
  } else if (type === 'triple') {
    lv.seg = pick(r, tier < 10 ? [20, 19, 18] : POPULAR.slice(0, 10)); lv.mult = 3;
    lv.k = 1 + Math.round(r01 * 2) + Math.floor(tier / 9);
    lv.darts = Math.max(6, Math.round(lv.k * 17 * ease));
  } else if (type === 'seq') {
    const len = 3 + Math.round(r01 * 2) + Math.floor(tier / 6);
    const start = 1 + Math.floor(r() * (21 - len));
    lv.seq = Array.from({ length: len }, (_, i) => start + i);
    lv.darts = Math.max(len * 3, Math.round(len * 4.5 * ease));
  } else if (type === 'score') {
    lv.darts = pick(r, [9, 12, 15]);
    const perTurn = 30 + tier * 3.2 + r01 * 10;
    lv.points = Math.round((perTurn * lv.darts) / 3 / 5) * 5;
  } else { // checkout
    const lo = 2 + tier * 2, hi = Math.min(170, 30 + tier * 6 + Math.round(r01 * 20));
    let v = lo + Math.floor(r() * (hi - lo + 1));
    if ([169, 168, 166, 165, 163, 162, 159].includes(v)) v = 160;
    if (v < 2) v = 2;
    lv.start = v;
    lv.darts = Math.max(3, Math.round((v <= 40 ? 9 : v <= 100 ? 12 : 15) * Math.max(0.6, ease + 0.15)));
  }
  return lv;
}

export function levelText(lv) {
  const x = (k) => (k === 1 ? 'ein Mal' : k === 2 ? 'zwei Mal' : k === 3 ? 'drei Mal' : `${k} Mal`);
  switch (lv.type) {
    case 'hit': return { title: `Triff die ${lv.seg} ${x(lv.k)}`, sub: `in höchstens ${lv.darts} Darts, jedes Feld der Zahl zählt` };
    case 'bull': return { title: `Triff das Bull ${x(lv.k)}`, sub: `in höchstens ${lv.darts} Darts, 25 und 50 zählen` };
    case 'double': return { title: `Triff ${label(lv.seg, 2)} ${x(lv.k)}`, sub: `in höchstens ${lv.darts} Darts` };
    case 'triple': return { title: `Triff ${label(lv.seg, 3)} ${x(lv.k)}`, sub: `in höchstens ${lv.darts} Darts` };
    case 'seq': return { title: `Triff ${lv.seq[0]} bis ${lv.seq[lv.seq.length - 1]} der Reihe nach`, sub: `in höchstens ${lv.darts} Darts` };
    case 'score': return { title: `Wirf ${lv.points} Punkte`, sub: `mit ${lv.darts} Darts` };
    default: return { title: `Checke ${lv.start} aus`, sub: `mit Double-Out in höchstens ${lv.darts} Darts` };
  }
}

export const focusName = (tier) => FOCUS_NAME[FOCUS[tier]];

// Zielfeld für Hervorhebung auf Scheibe und Tastatur
export function levelTarget(lv, ev) {
  if (lv.type === 'seq') return ev && ev.next ? { segment: ev.next, mult: 0 } : null;
  if (lv.type === 'score' || lv.type === 'checkout') return null;
  return { segment: lv.seg, mult: lv.mult || 0 };
}

// Würfe auswerten: geschafft, gescheitert oder noch offen
export function evalLevel(lv, throws) {
  const used = Math.min(throws.length, lv.darts);
  const t = throws.slice(0, lv.darts);
  const res = { used, left: lv.darts - used, done: false, passed: false, stars: 0 };
  let passedAt = null;
  if (lv.type === 'hit' || lv.type === 'bull' || lv.type === 'double' || lv.type === 'triple') {
    let hits = 0;
    t.forEach((d, i) => {
      const ok = d.segment === lv.seg && (lv.mult ? d.mult === lv.mult : d.mult > 0);
      if (ok) { hits++; if (hits === lv.k && passedAt == null) passedAt = i + 1; }
    });
    Object.assign(res, { hits: Math.min(hits, lv.k), need: lv.k });
  } else if (lv.type === 'seq') {
    let idx = 0;
    t.forEach((d, i) => { if (idx < lv.seq.length && d.segment === lv.seq[idx] && d.mult > 0) { idx++; if (idx === lv.seq.length) passedAt = i + 1; } });
    Object.assign(res, { hits: idx, need: lv.seq.length, next: lv.seq[idx] || null });
  } else if (lv.type === 'score') {
    const pts = t.reduce((a, d) => a + d.score, 0);
    res.points = pts; res.need = lv.points;
    if (used >= lv.darts && pts >= lv.points) passedAt = used;
  } else {
    let rem = lv.start, turnStart = rem, inTurn = 0;
    t.forEach((d, i) => {
      if (passedAt != null) return;
      const after = rem - d.score;
      const bust = after < 0 || after === 1 || (after === 0 && d.mult !== 2);
      inTurn++;
      if (bust) { rem = turnStart; inTurn = 3; } else rem = after;
      if (rem === 0) passedAt = i + 1;
      if (inTurn >= 3) { inTurn = 0; turnStart = rem; }
    });
    res.rem = rem; res.inTurn = inTurn;
  }
  if (passedAt != null) {
    res.done = true; res.passed = true; res.used = passedAt; res.left = lv.darts - passedAt;
    if (lv.type === 'score') { const over = res.points / lv.points; res.stars = over >= 1.25 ? 3 : over >= 1.1 ? 2 : 1; }
    else { const f = res.left / lv.darts; res.stars = f >= 0.4 ? 3 : f >= 0.15 ? 2 : 1; }
  } else if (used >= lv.darts) res.done = true;
  return res;
}

// Tages-Challenge: eine Aufgabe auf deinem aktuellen Niveau, jeden Tag anders
export function dailyLevel(dateStr, currentLevel) {
  const seed = Number(dateStr.replace(/-/g, '')) % 100000;
  const n = Math.max(1, Math.min(LEVELS, currentLevel));
  return { ...makeLevel(n, seed), daily: dateStr };
}
