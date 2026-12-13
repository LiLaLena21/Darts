// Reine Spiellogik ohne DOM und ohne Datenbank.
// Ein Wurf: { player_id, segment (0-25, 0 = Miss), mult (0-3), score }

export const BOARD_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

export function dartScore(segment, mult) {
  if (!segment || !mult) return 0;
  return segment * mult;
}

export function label(segment, mult) {
  if (!segment || !mult) return 'Miss';
  if (segment === 25) return mult === 2 ? 'Bull' : '25';
  return (mult === 3 ? 'T' : mult === 2 ? 'D' : 'S') + segment;
}

const isDouble = (t) => t.mult === 2;

/* ---------- X01 ---------- */

// settings: { start: 501, out: 'double'|'single', legs: 1 (first to) }
export function replayX01(throws, players, settings) {
  const start = settings.start || 501;
  const doubleOut = (settings.out || 'double') === 'double';
  const target = settings.legs || 1;
  const n = players.length;
  const st = {
    leg: 1, legStarter: 0, cur: 0, dart: 0,
    rem: Object.fromEntries(players.map((p) => [p, start])),
    legsWon: Object.fromEntries(players.map((p) => [p, 0])),
    turnStart: start, turn: [], finished: false, winner: null,
    legWins: [], // { player, checkout, darts }
    log: [], // pro Wurf: { ...throw, before, bust, leg, turnIdx, legDart }
    turnIdx: 0,
  };
  const legDarts = Object.fromEntries(players.map((p) => [p, 0]));
  const endTurn = () => {
    st.cur = (st.cur + 1) % n; st.dart = 0; st.turn = [];
    st.turnStart = st.rem[players[st.cur]]; st.turnIdx++;
  };
  for (const t of throws) {
    if (st.finished) break;
    const p = players[st.cur];
    const before = st.rem[p];
    const after = before - t.score;
    legDarts[p]++;
    let bust = after < 0 || (doubleOut && after === 1) || (after === 0 && doubleOut && !isDouble(t));
    const entry = { ...t, before, bust, leg: st.leg, turnIdx: st.turnIdx, player: p };
    st.log.push(entry);
    st.turn.push(entry);
    if (bust) {
      st.rem[p] = st.turnStart;
      st.turn.forEach((e) => (e.bust = true));
      endTurn();
      continue;
    }
    st.rem[p] = after;
    if (after === 0) {
      st.legsWon[p]++;
      st.legWins.push({ player: p, checkout: st.turnStart, darts: legDarts[p], leg: st.leg });
      if (st.legsWon[p] >= target) {
        st.finished = true; st.winner = p; st.turn = [];
        break;
      }
      st.leg++;
      st.legStarter = (st.legStarter + 1) % n;
      players.forEach((q) => { st.rem[q] = start; legDarts[q] = 0; });
      st.cur = st.legStarter; st.dart = 0; st.turn = []; st.turnStart = start; st.turnIdx++;
      continue;
    }
    st.dart++;
    if (st.dart >= 3) endTurn();
  }
  st.current = st.finished ? null : players[st.cur];
  return st;
}

/* ---------- Checkout-Wege ---------- */

const SETUP = [];
for (let i = 20; i >= 10; i--) SETUP.push({ s: i, m: 3 });
SETUP.push({ s: 25, m: 1 });
for (let i = 20; i >= 1; i--) SETUP.push({ s: i, m: 1 });
for (let i = 9; i >= 1; i--) SETUP.push({ s: i, m: 3 });
SETUP.push({ s: 25, m: 2 });
for (let i = 20; i >= 1; i--) SETUP.push({ s: i, m: 2 });
const DBL_PREF = [20, 16, 18, 12, 10, 8, 14, 6, 4, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1].map((s) => ({ s, m: 2 }));
DBL_PREF.push({ s: 25, m: 2 });

const val = (d) => d.s * d.m;

export function checkout(rem, dartsLeft = 3, doubleOut = true) {
  if (rem <= 0 || rem > 170) return null;
  const finals = doubleOut ? DBL_PREF : [...SETUP].sort((a, b) => val(b) - val(a));
  for (let k = 1; k <= dartsLeft; k++) {
    if (k === 1) {
      const f = finals.find((d) => val(d) === rem);
      if (f) return [f];
    } else if (k === 2) {
      for (const a of SETUP) {
        const f = finals.find((d) => val(d) === rem - val(a));
        if (f) return [a, f];
      }
    } else {
      for (const a of SETUP) for (const b of SETUP) {
        const f = finals.find((d) => val(d) === rem - val(a) - val(b));
        if (f) return [a, b, f];
      }
    }
  }
  return null;
}

/* ---------- Training ---------- */

export const TRAININGS = {
  atc: { name: 'Around the Clock', level: 'Einsteiger', info: 'Triff 1 bis 20 der Reihe nach, zum Schluss das Bull. Jedes Feld der Zahl zählt.' },
  score20: { name: 'Scoring', level: 'Einsteiger', info: '10 Aufnahmen auf ein Ziel. Punkte und Trefferquote zählen.' },
  c121: { name: '121 Checkout', level: 'Fortgeschritten', info: 'Checke ab 121 mit Double-Out aus. Geschafft: Ziel +1. Nicht geschafft: zurück auf 121.' },
  doubles: { name: 'Doppel-Training', level: 'Profi', info: 'Triff D1 bis D20 der Reihe nach, zum Schluss das Bullseye.' },
};

const ATC_SEQ = [...Array.from({ length: 20 }, (_, i) => i + 1), 25];

export function replayTraining(mode, throws, settings = {}) {
  if (mode === 'atc' || mode === 'doubles') {
    let idx = 0, hits = 0;
    const log = [];
    for (const t of throws) {
      if (idx >= ATC_SEQ.length) break;
      const tgt = ATC_SEQ[idx];
      const hit = t.segment === tgt && (mode === 'atc' ? t.mult > 0 : t.mult === 2);
      log.push({ ...t, target: tgt, hit });
      if (hit) { idx++; hits++; }
    }
    const done = idx >= ATC_SEQ.length;
    return {
      log, done, darts: log.length, hits,
      target: done ? null : ATC_SEQ[idx],
      targetMult: mode === 'doubles' ? 2 : 0,
      progress: idx / ATC_SEQ.length,
      rate: log.length ? hits / log.length : 0,
    };
  }
  if (mode === 'score20') {
    const tgt = settings.target || 20;
    const rounds = settings.rounds || 10;
    const log = throws.slice(0, rounds * 3).map((t) => ({ ...t, target: tgt, hit: t.segment === tgt }));
    const points = log.reduce((a, t) => a + t.score, 0);
    const hits = log.filter((t) => t.hit).length;
    // beim Bull zählt das Bullseye (50) als "Volltreffer", sonst das Triple
    const trebles = log.filter((t) => t.hit && t.mult === (tgt === 25 ? 2 : 3)).length;
    return {
      log, done: log.length >= rounds * 3, darts: log.length, points, hits, trebles,
      round: Math.min(Math.floor(log.length / 3) + 1, rounds), rounds, target: tgt,
      progress: log.length / (rounds * 3),
      rate: log.length ? hits / log.length : 0,
      trebleRate: log.length ? trebles / log.length : 0,
    };
  }
  if (mode === 'c121') {
    const limit = settings.darts || 12;
    let target = 121, rem = 121, used = 0, turnStart = 121, inTurn = 0;
    let attempts = 0, success = 0, best = 0;
    const log = [];
    for (const t of throws) {
      const after = rem - t.score;
      const bust = after < 0 || after === 1 || (after === 0 && t.mult !== 2);
      log.push({ ...t, before: rem, target, bust });
      used++; inTurn++;
      if (bust) { rem = turnStart; inTurn = 3; }
      else rem = after;
      if (rem === 0) {
        attempts++; success++; best = Math.max(best, target);
        target++; rem = target; used = 0; turnStart = rem; inTurn = 0;
        continue;
      }
      if (used >= limit) {
        attempts++; target = 121; rem = 121; used = 0; turnStart = 121; inTurn = 0;
        continue;
      }
      if (inTurn >= 3) { inTurn = 0; turnStart = rem; }
    }
    return {
      log, done: false, darts: log.length, target, rem, used, limit,
      dartsLeft: limit - used, inTurn, attempts, success, best,
      rate: attempts ? success / attempts : 0,
      progress: used / limit,
    };
  }
  return { log: [], done: false };
}

/* ---------- Statistik ---------- */

// Reihenfolge der Spieler eines Spiels: Profil-IDs und Gäste ("g1", "g2" ...)
export const lineupKeys = (g) => (g.settings && g.settings.lineup ? g.settings.lineup.map((p) => p.key) : g.players);
export const throwKey = (t) => t.player_id || t.guest;

// Kalenderwoche (ISO) als Schlüssel "2026-W50"
export function weekKey(d) {
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = x.getUTCDay() || 7;
  x.setUTCDate(x.getUTCDate() + 4 - day);
  const y = x.getUTCFullYear();
  const w = Math.ceil(((x - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}

// games: [{ id, mode, settings, players, created_at, throws: [...] }]
// setId: nur Aufnahmen mit diesem Dart-Set zählen (null = alle)
export function x01Stats(games, me, setId = null) {
  let points = 0, darts = 0, f9p = 0, f9d = 0, turns = 0, busts = 0;
  let coAtt = 0, coHit = 0, best = 0, played = 0, won = 0;
  const turnScores = []; let bestTurn = null, bestRoute = null;
  const perGame = [];
  const weeks = {};
  for (const g of games) {
    const keys = lineupKeys(g);
    if (g.mode !== 'x01' || !keys.includes(me)) continue;
    const st = replayX01(g.throws, keys, g.settings);
    const doubleOut = (g.settings.out || 'double') === 'double';
    if (st.finished) { played++; if (st.winner === me) won++; }
    const wk = weekKey(new Date(g.created_at));
    weeks[wk] ||= { p: 0, d: 0, att: 0, hit: 0 };
    const mine = st.log.filter((e) => e.player === me);
    let gp = 0, gd = 0;
    // nach Aufnahmen gruppieren
    const byTurn = {};
    for (const e of mine) (byTurn[e.turnIdx] ||= []).push(e);
    const legTurnCount = {};
    for (const k of Object.keys(byTurn).sort((a, b) => a - b)) {
      const tt = byTurn[k];
      const leg = tt[0].leg;
      legTurnCount[leg] = (legTurnCount[leg] || 0) + 1;
      if (setId && tt[0].set_id !== setId) continue;
      const bust = tt.some((e) => e.bust);
      const sc = bust ? 0 : tt.reduce((a, e) => a + e.score, 0);
      points += sc; darts += tt.length; turns++; if (bust) busts++;
      weeks[wk].p += sc; weeks[wk].d += tt.length;
      if (legTurnCount[leg] <= 3) { f9p += sc; f9d += tt.length; }
      turnScores.push(sc);
      if (!bestTurn || sc > bestTurn.sc) bestTurn = { sc, darts: tt.map((e) => label(e.segment, e.mult)) };
      gp += sc; gd += tt.length;
    }
    for (const e of mine) {
      if (setId && e.set_id !== setId) continue;
      const canFinish = doubleOut
        ? (e.before <= 40 && e.before % 2 === 0) || e.before === 50
        : e.before <= 60;
      if (canFinish) { coAtt++; weeks[wk].att++; }
    }
    for (const w of st.legWins) if (w.player === me) {
      const lastDart = mine.filter((e) => e.leg === w.leg).pop();
      if (setId && (!lastDart || lastDart.set_id !== setId)) continue;
      coHit++; weeks[wk].hit++;
      if (w.checkout > best) {
        best = w.checkout;
        bestRoute = mine.filter((e) => e.leg === w.leg && e.turnIdx === lastDart.turnIdx).map((e) => label(e.segment, e.mult));
      }
    }
    if (gd) perGame.push({ id: g.id, date: g.created_at, avg: (gp / gd) * 3, won: st.winner === me, finished: st.finished, keys });
  }
  return {
    avg: darts ? (points / darts) * 3 : null,
    first9: f9d ? (f9p / f9d) * 3 : null,
    checkoutRate: coAtt ? coHit / coAtt : null,
    bustRate: turns ? busts / turns : null,
    bestCheckout: best || null, bestRoute, bestTurn, turnScores, perGame, played, won, darts,
    count: (min) => turnScores.filter((x) => x >= min).length,
    weeks: Object.entries(weeks).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({
      week: k, avg: v.d ? (v.p / v.d) * 3 : null, co: v.att ? v.hit / v.att : null,
    })),
  };
}

// Zählt Treffer pro Feld für die Heatmap: Schlüssel "segment:mult"
export function heatCounts(throws) {
  const c = {};
  for (const t of throws) {
    if (!t.segment || !t.mult) continue;
    const m = t.segment === 25 ? (t.mult === 2 ? 2 : 1) : t.mult;
    const k = `${t.segment}:${m}`;
    c[k] = (c[k] || 0) + 1;
  }
  return c;
}
