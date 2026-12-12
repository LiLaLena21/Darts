import { db, sb } from './db.js';
import * as L from './logic.js';
import { boardSVG, heatSVG, lineSVG } from './board.js';

const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 1) => (v == null || Number.isNaN(v) ? '–' : v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (v) => (v == null ? '–' : Math.round(v * 100) + ' %');

const ICON = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>',
  train: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20l7-7M14 4l6 6-5 1-2 2-2-2 2-2z"/></svg>',
  stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 20V11M12 20V5M19 20v-6"/></svg>',
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l-5-5 5-5M5 12h11"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>',
};

const S = {
  user: null, me: null, profiles: [], tab: 'start', statTab: 'overview', range: '30',
  heatTarget: '20', trend: 'avg', mod: 1, game: null, gThrows: [], train: null, tThrows: [],
  pickTrain: null, setup: { opp: null, start: 501, out: 'double', legs: 1 }, hist: null,
  running: [], last: null, dlg: null, busy: false, authMode: 'in', authErr: '', unwatch: null,
};

// Farbe hängt am Profil, damit jeder auf allen Geräten dieselbe Farbe hat
const isPink = (pid) => S.profiles.find((p) => p.id === pid)?.color === 'pink';
const col = (pid) => (isPink(pid) ? 'var(--p1)' : 'var(--t1)');
const cls = (pid) => (isPink(pid) ? 'p' : 't');
const grad = (pid) => (isPink(pid) ? 'gp' : 'gt');
const nameOf = (pid) => S.profiles.find((p) => p.id === pid)?.name || '?';
const opponent = () => S.profiles.find((p) => p.id !== S.me?.id) || null;

/* ---------------- Start / Auth ---------------- */

async function boot() {
  $app.innerHTML = '<div class="splash"><div class="c h1">Darts</div></div>';
  const ses = await db.session();
  sb.auth.onAuthStateChange((ev, s) => {
    if (ev === 'SIGNED_OUT') { S.user = null; S.me = null; render(); }
    if (ev === 'SIGNED_IN' && s && !S.user) afterLogin(s.user);
  });
  if (ses) await afterLogin(ses.user); else render();
}

async function afterLogin(user) {
  S.user = user;
  try {
    S.profiles = await db.profiles();
    S.me = S.profiles.find((p) => p.id === user.id) || null;
    if (S.me) await refreshHome();
  } catch (e) { S.authErr = 'Verbindung fehlgeschlagen. Bitte später erneut versuchen.'; }
  render();
}

async function refreshHome() {
  // Spielerliste jedes Mal neu laden, damit neu registrierte Spieler sofort auftauchen
  const [profiles, running, last] = await Promise.all([db.profiles(), db.runningGames(S.me.id), db.lastMatch(S.me.id)]);
  S.profiles = profiles; S.running = running; S.last = last[0] || null;
}

function authView() {
  if (S.user && !S.me) {
    return `<div class="view" style="justify-content:center;gap:14px">
      <div class="c h1">Wie heißt du?</div>
      <div class="lbl">Dieser Vorname wird in der App angezeigt.</div>
      <div class="field"><input id="nm" maxlength="30" placeholder="Lena" autocomplete="given-name"></div>
      <div class="lbl">Deine Farbe</div>
      <div class="grid2"><button class="btn ${S.pickColor !== 'pink' ? 'gt' : ''}" data-a="pickColor" data-v="teal">Türkis</button><button class="btn ${S.pickColor === 'pink' ? 'gp' : ''}" data-a="pickColor" data-v="pink">Pink</button></div>
      <div class="err">${esc(S.authErr)}</div>
      <button class="btn main" data-a="saveName">Weiter</button></div>`;
  }
  const up = S.authMode === 'up';
  return `<div class="view" style="justify-content:center;gap:14px">
    <div class="c" style="font-size:44px">Darts</div>
    <div class="lbl">${up ? 'Neues Profil anlegen' : 'Anmelden, um zu spielen und Statistiken zu speichern.'}</div>
    <div class="field"><label class="lbl" for="em">E-Mail</label><input id="em" type="email" autocomplete="email" inputmode="email"></div>
    <div class="field"><label class="lbl" for="pw">Passwort</label><input id="pw" type="password" autocomplete="${up ? 'new-password' : 'current-password'}"></div>
    <div class="err">${esc(S.authErr)}</div>
    <button class="btn main" data-a="auth">${up ? 'Registrieren' : 'Anmelden'}</button>
    <button class="btn ghost" data-a="authMode">${up ? 'Ich habe schon ein Profil' : 'Neues Profil anlegen'}</button></div>`;
}

/* ---------------- Render ---------------- */

function render() {
  document.documentElement.dataset.c = S.me && isPink(S.me.id) ? 'pink' : '';
  if (!S.user || !S.me) { $app.innerHTML = authView(); return; }
  let v = '';
  if (S.tab === 'start') v = startView();
  else if (S.tab === 'play') v = S.game ? gameView() : setupView();
  else if (S.tab === 'train') v = S.train ? trainView() : trainListView();
  else v = statsView();
  const inMatch = (S.tab === 'play' && S.game) || (S.tab === 'train' && S.train);
  $app.innerHTML = v + (inMatch ? '' : tabsView()) + (S.dlg ? dialogView() : '');
}

function tabsView() {
  const t = [['start', 'Start', ICON.home], ['play', 'Spielen', ICON.play], ['train', 'Training', ICON.train], ['stats', 'Statistik', ICON.stats]];
  return `<nav class="tabs">${t.map(([k, n, i]) => `<button data-a="tab" data-v="${k}" class="${S.tab === k ? 'on' : ''}">${i}${n}</button>`).join('')}</nav>`;
}

/* ---------------- Start ---------------- */

function startView() {
  const opp = opponent();
  const run = S.running.find((g) => g.mode === 'x01');
  const last = S.last;
  let lastHtml = '<div class="empty">Noch kein Match gespielt.</div>';
  if (last) {
    const [a, b] = last.players;
    lastHtml = `<div class="lbl">Letztes Match · ${new Date(last.finished_at || last.created_at).toLocaleDateString('de-DE')}</div>
      <div class="row" style="margin-top:4px"><span class="c ${cls(a)}" style="font-size:22px">${esc(nameOf(a))}${last.winner === a ? ' ✓' : ''}</span>
      ${b ? `<span class="c ${cls(b)}" style="font-size:22px">${last.winner === b ? '✓ ' : ''}${esc(nameOf(b))}</span>` : ''}</div>`;
  }
  return `<div class="view">
    <div class="row"><div><div class="lbl">Hallo</div><div class="c h1">${esc(S.me.name)}</div></div>
      <button class="iconbtn" data-a="logout" aria-label="Abmelden">${ICON.out}</button></div>
    ${run ? `<button class="card tap" style="text-align:left;border:1.5px solid var(--acc1)" data-a="resume" data-v="${run.id}"><div class="c h2">Laufendes Spiel</div><div style="font-size:13px">${esc(run.players.map(nameOf).join(' gegen '))} · Weiterspielen</div></button>` : ''}
    <button class="card tap ${grad(S.me.id)}" style="text-align:left" data-a="tab" data-v="play"><div class="c" style="font-size:26px">501 starten</div>
      <div style="font-size:13px">${opp ? 'Gegen ' + esc(opp.name) + ' oder allein' : 'Allein oder gegen einen zweiten Spieler'}</div></button>
    <div class="card grow" style="display:flex;flex-direction:column;justify-content:center">
      <div class="c h2" style="margin-bottom:4px">Training</div>
      <div class="list">${Object.entries(L.TRAININGS).map(([k, t]) => `<button data-a="pickTrain" data-v="${k}"><span>${t.name}</span><span class="pill">${t.level}</span></button>`).join('')}</div>
    </div>
    <div class="card">${lastHtml}</div>
  </div>`;
}

/* ---------------- Spiel-Setup ---------------- */

function setupView() {
  const opp = opponent();
  const s = S.setup;
  const opts = (key, list) => `<div class="pills">${list.map(([v, n]) => `<button class="pill ${s[key] === v ? 'on' : ''}" data-a="set" data-k="${key}" data-v="${v}">${n}</button>`).join('')}</div>`;
  const others = S.running.filter((g) => g.mode === 'x01');
  return `<div class="view">
    <div class="c h1">Neues Spiel</div>
    ${others.length ? `<button class="card tap" style="text-align:left;border:1.5px solid var(--acc1)" data-a="resume" data-v="${others[0].id}"><div class="c h2">Laufendes Spiel fortsetzen</div><div style="font-size:13px">${esc(others[0].players.map(nameOf).join(' gegen '))}</div></button>` : ''}
    <div class="card"><div class="lbl" style="margin-bottom:6px">Gegner</div>
      ${opts('opp', [[null, 'Allein'], ...(opp ? [[opp.id, opp.name]] : [])])}
      ${opp ? '' : '<div class="lbl" style="margin-top:6px">Sobald sich ein zweiter Spieler registriert, erscheint er hier.</div>'}</div>
    <div class="card"><div class="lbl" style="margin-bottom:6px">Punkte</div>${opts('start', [[501, '501'], [301, '301']])}</div>
    <div class="card"><div class="lbl" style="margin-bottom:6px">Finish</div>${opts('out', [['double', 'Double-Out'], ['single', 'Single-Out']])}</div>
    <div class="card"><div class="lbl" style="margin-bottom:6px">Legs (wer zuerst gewinnt)</div>${opts('legs', [[1, '1'], [2, '2'], [3, '3']])}</div>
    <div class="grow"></div>
    ${s.opp ? `<div class="lbl" style="text-align:center">${esc(S.me.name)} beginnt. ${esc(nameOf(s.opp))} kann das Spiel auf dem eigenen Handy unter Start öffnen.</div>` : ''}
    <button class="btn main" data-a="startGame">Spiel starten</button>
  </div>`;
}

/* ---------------- Spiel ---------------- */

function keypad(target) {
  const k = ['D', 'T', ...Array.from({ length: 20 }, (_, i) => i + 1), 25, 0];
  return `<div class="keys">${k.map((x) => {
    if (x === 'D') return `<button class="key mod ${S.mod === 2 ? 'on' : ''}" data-a="mod" data-v="2">D</button>`;
    if (x === 'T') return `<button class="key mod tr ${S.mod === 3 ? 'on' : ''}" data-a="mod" data-v="3">T</button>`;
    if (x === 0) return '<button class="key miss" data-a="dart" data-v="0">Miss</button>';
    return `<button class="key ${target === x ? 'target' : ''}" data-a="dart" data-v="${x}">${x}</button>`;
  }).join('')}</div>`;
}

function slots(turn, total = 3) {
  let h = '';
  for (let i = 0; i < total; i++) {
    const t = turn[i];
    h += t ? `<div class="slot ${t.bust ? 'bust' : ''}">${L.label(t.segment, t.mult)}</div>` : '<div class="slot empty">' + (i + 1) + '.</div>';
  }
  return h;
}

function gameView() {
  const g = S.game;
  const st = L.replayX01(S.gThrows, g.players, g.settings);
  const doubleOut = (g.settings.out || 'double') === 'double';
  const cur = st.current;
  const turn = st.turn;
  // zuletzt geworfene Aufnahme zeigen, solange die neue noch leer ist
  const shown = turn.length ? turn : (() => {
    const last = st.log[st.log.length - 1];
    return last ? st.log.filter((e) => e.turnIdx === last.turnIdx) : [];
  })();
  const dots = shown.map((e) => ({ ...e, color: col(e.player), seed: e.seq || 1 }));
  const co = cur ? L.checkout(st.rem[cur], 3 - turn.length, doubleOut) : null;
  const avg = (p) => {
    const mine = st.log.filter((e) => e.player === p);
    if (!mine.length) return '–';
    const byT = {}; mine.forEach((e) => (byT[e.turnIdx] ||= []).push(e));
    let pts = 0, d = 0;
    Object.values(byT).forEach((tt) => { d += tt.length; if (!tt.some((e) => e.bust)) pts += tt.reduce((a, e) => a + e.score, 0); });
    return fmt((pts / d) * 3);
  };
  const legs = (g.settings.legs || 1) > 1;
  const box = (p) => `<div class="${p === cur ? grad(p) : 'idle'}">
      <div class="meta"><span>${esc(nameOf(p).toUpperCase())}${p === cur ? ' ▸' : ''}</span><span>${legs ? 'Legs ' + st.legsWon[p] + ' · ' : ''}Ø ${avg(p)}</span></div>
      <div class="c rest ${p === cur ? '' : cls(p)}">${st.rem[p]}</div></div>`;
  return `<div class="view">
    <div class="row"><button class="iconbtn" data-a="menu" aria-label="Spielmenü">${ICON.x}</button>
      <div style="text-align:center"><div class="c h2">${g.settings.start} · ${doubleOut ? 'Double-Out' : 'Single-Out'}</div>${legs ? `<div class="lbl">Leg ${st.leg} · First to ${g.settings.legs}</div>` : ''}</div>
      <button class="iconbtn" data-a="undo" aria-label="Rückgängig">${ICON.undo}</button></div>
    <div class="score" style="${g.players.length === 1 ? 'grid-template-columns:1fr' : ''}">${g.players.map(box).join('')}</div>
    <div class="card play">
      <div class="boardbox">${boardSVG({ dots })}</div>
      <div class="slots">${slots(shown)}
        <div class="hint">${co ? 'Weg<b>' + co.map((d) => L.label(d.s, d.m)).join(' ') + '</b>' : cur && st.rem[cur] <= 170 && doubleOut && turn.length < 3 ? 'Kein Finish<b>möglich</b>' : ''}</div></div>
    </div>
    ${keypad()}
  </div>`;
}

/* ---------------- Training ---------------- */

function trainListView() {
  const p = S.pickTrain;
  const t = p && L.TRAININGS[p];
  const opt = (key, list) => `<div class="pills">${list.map(([v, n]) => `<button class="pill ${S.trainOpt?.[key] === v ? 'on' : ''}" data-a="topt" data-k="${key}" data-v="${v}">${n}</button>`).join('')}</div>`;
  return `<div class="view">
    <div class="c h1">Training</div>
    ${S.running.filter((g) => g.mode !== 'x01').slice(0, 1).map((g) => `<button class="card tap" style="text-align:left;border:1.5px solid var(--acc1)" data-a="resumeTrain" data-v="${g.id}"><div class="c h2">${L.TRAININGS[g.mode].name} fortsetzen</div></button>`).join('')}
    <div class="card"><div class="list">${Object.entries(L.TRAININGS).map(([k, x]) => `<button data-a="pickTrain" data-v="${k}" style="${p === k ? 'color:var(--acc1)' : ''}"><span>${x.name}</span><span class="pill">${x.level}</span></button>`).join('')}</div></div>
    ${t ? `<div class="card" style="display:flex;flex-direction:column;gap:8px">
      <div class="row"><div class="c h2">${t.name}</div><span class="pill">${t.level}</span></div>
      <div class="lbl" style="font-size:13px">${t.info}</div>
      ${p === 'score20' ? '<div class="lbl">Ziel</div>' + opt('target', [[20, '20'], [19, '19']]) : ''}
      ${p === 'c121' ? '<div class="lbl">Darts pro Versuch</div>' + opt('darts', [[12, '12 · Einsteiger'], [9, '9 · Fortgeschritten'], [6, '6 · Profi']]) : ''}
    </div>` : '<div class="empty">Wähle ein Training aus.</div>'}
    <div class="grow"></div>
    ${t ? '<button class="btn main" data-a="startTrain">Training starten</button>' : ''}
  </div>`;
}

function trainView() {
  const g = S.train;
  const r = L.replayTraining(g.mode, S.tThrows, g.settings);
  const t = L.TRAININGS[g.mode];
  const heat = heatSVG(L.heatCounts(S.tThrows), col(S.me.id));
  let info = '', target = null;
  const n = S.tThrows.length;
  const recent = n ? r.log.slice(-((n % 3) || 3)) : [];
  if (g.mode === 'atc' || g.mode === 'doubles') {
    target = r.target;
    const tl = r.target == null ? '–' : g.mode === 'doubles' ? (r.target === 25 ? 'Bull' : 'D' + r.target) : r.target === 25 ? 'Bull' : r.target;
    info = `<div class="grid2"><div class="card"><div class="lbl">Ziel</div><div class="c t" style="font-size:40px">${tl}</div></div>
      <div class="card"><div class="lbl">Darts · Quote</div><div class="c" style="font-size:40px">${r.darts}<span class="mut" style="font-size:18px"> · ${pct(r.rate)}</span></div></div></div>`;
  } else if (g.mode === 'score20') {
    target = r.target;
    info = `<div class="card"><div class="row"><span class="lbl">Aufnahme ${r.round} von ${r.rounds} · Ziel ${r.target}</span><span class="c t" style="font-size:24px">${r.points} Pkt.</span></div><div class="bar"><i style="width:${Math.round(r.progress * 100)}%"></i></div></div>
      <div class="grid2"><div class="card"><div class="lbl">Treffer ${r.target}</div><div class="c" style="font-size:26px">${pct(r.rate)}</div></div><div class="card"><div class="lbl">Triple ${r.target}</div><div class="c" style="font-size:26px">${pct(r.trebleRate)}</div></div></div>`;
  } else if (g.mode === 'c121') {
    const co = L.checkout(r.rem, Math.min(3 - r.inTurn, r.dartsLeft), true);
    info = `<div class="grid2"><div class="card"><div class="lbl">Ziel ${r.target} · Rest</div><div class="c t" style="font-size:40px">${r.rem}</div><div class="lbl">${co ? co.map((d) => L.label(d.s, d.m)).join(' ') : 'Kein Finish'}</div></div>
      <div class="card"><div class="lbl">Darts übrig</div><div class="c" style="font-size:40px">${r.dartsLeft}</div><div class="lbl">Geschafft ${r.success} von ${r.attempts}</div></div></div>`;
  }
  return `<div class="view">
    <div class="row"><button class="iconbtn" data-a="endTrain" aria-label="Training beenden">${ICON.x}</button>
      <div class="c h2">${t.name}</div><button class="iconbtn" data-a="undoTrain" aria-label="Rückgängig">${ICON.undo}</button></div>
    ${info}
    <div class="card play" style="grid-template-columns:minmax(0,1fr) 80px">
      <div class="boardbox">${heat}</div>
      <div class="slots">${slots(recent)}</div>
    </div>
    ${keypad(target)}
  </div>`;
}

/* ---------------- Statistik ---------------- */

function filterRange(games, days, offset = 0) {
  if (!days) return games;
  const now = Date.now(), from = now - (days + offset) * 864e5, to = now - offset * 864e5;
  return games.filter((g) => { const t = new Date(g.created_at).getTime(); return t >= from && t < to; });
}

function statsView() {
  const tabs = [['overview', 'Übersicht'], ['heat', 'Heatmap'], ['trend', 'Verlauf'], ['duel', 'Duell']];
  let body = '<div class="empty">Lade Statistik…</div>';
  if (S.hist) {
    const days = S.range === '30' ? 30 : 0;
    const games = filterRange(S.hist, days);
    if (S.statTab === 'overview') body = statOverview(games, days);
    else if (S.statTab === 'heat') body = statHeat(games);
    else if (S.statTab === 'trend') body = statTrend(games);
    else body = statDuel(games);
  }
  return `<div class="view">
    <div class="row"><div class="c h1">Statistik</div><div class="pills">
      <button class="pill ${S.range === '30' ? 'on' : ''}" data-a="range" data-v="30">30 Tage</button>
      <button class="pill ${S.range === 'all' ? 'on' : ''}" data-a="range" data-v="all">Gesamt</button></div></div>
    <div class="sub">${tabs.map(([k, n]) => `<button class="${S.statTab === k ? 'on' : ''}" data-a="stab" data-v="${k}">${n}</button>`).join('')}</div>
    ${body}
  </div>`;
}

function trainingOf(games, mode, me = S.me.id) {
  return games.filter((g) => g.mode === mode && g.players[0] === me);
}

function statOverview(games, days) {
  const me = S.me.id;
  const s = L.x01Stats(games, me);
  const prev = days ? L.x01Stats(filterRange(S.hist, days, days), me) : null;
  const delta = (a, b, d = 1, mul = 1) => (a == null || b == null ? '' : `<span class="${a >= b ? 'up' : 'down'}" style="font-size:15px"> ${a >= b ? '▲' : '▼'} ${fmt(Math.abs(a - b) * mul, d)}</span>`);
  const dbl = trainingOf(games, 'doubles').map((g) => L.replayTraining('doubles', g.throws));
  const dDarts = dbl.reduce((a, r) => a + r.darts, 0), dHits = dbl.reduce((a, r) => a + r.hits, 0);
  const sc = trainingOf(games, 'score20').map((g) => L.replayTraining('score20', g.throws, g.settings));
  const scD = sc.reduce((a, r) => a + r.darts, 0), scH = sc.reduce((a, r) => a + r.hits, 0);
  const bars = [
    ['Erste 9 Ø', s.first9, fmt(s.first9), 100],
    ['Treffer im Doppel-Training', dDarts ? dHits / dDarts : null, pct(dDarts ? dHits / dDarts : null), 1],
    ['Treffer im Scoring-Training', scD ? scH / scD : null, pct(scD ? scH / scD : null), 1],
    ['Bust-Quote', s.bustRate, pct(s.bustRate), 1],
  ];
  return `<div class="grid2">
      <div class="card"><div class="lbl">3-Dart-Ø</div><div class="c" style="font-size:30px">${fmt(s.avg)}${delta(s.avg, prev?.avg)}</div></div>
      <div class="card"><div class="lbl">Checkout-Quote</div><div class="c" style="font-size:30px">${pct(s.checkoutRate)}${delta(s.checkoutRate, prev?.checkoutRate, 0, 100)}</div></div>
      <div class="card"><div class="lbl">Höchster Checkout</div><div class="c" style="font-size:30px">${s.bestCheckout ?? '–'}</div></div>
      <div class="card"><div class="lbl">Spiele · gewonnen</div><div class="c" style="font-size:30px">${s.played}<span class="mut" style="font-size:18px"> · ${s.won}</span></div></div></div>
    <div class="card grow" style="display:flex;flex-direction:column;justify-content:space-around">${bars.map(([n, v, t, max]) => `<div><div class="row" style="font-size:13px"><span>${n}</span><span>${t}</span></div><div class="bar"><i style="width:${v == null ? 0 : Math.min(100, (v / max) * 100)}%"></i></div></div>`).join('')}
    ${prev ? '<div class="lbl">Pfeile: Vergleich zu den 30 Tagen davor</div>' : ''}</div>`;
}

function heatThrows(games, pid, target) {
  if (target === 'all') return games.flatMap((g) => g.throws.filter((t) => t.player_id === pid));
  if (target === 'd') return trainingOf(games, 'doubles', pid).flatMap((g) => g.throws);
  return trainingOf(games, 'score20', pid).filter((g) => String(g.settings.target || 20) === target).flatMap((g) => g.throws);
}

function statHeat(games) {
  const th = heatThrows(games, S.me.id, S.heatTarget);
  const opts = [['20', '20'], ['19', '19'], ['d', 'Doppel'], ['all', 'Alle Würfe']];
  return `<div class="card grow" style="display:flex;flex-direction:column;gap:8px">
    <div class="row"><span class="lbl">Ziel</span><div class="pills">${opts.map(([v, n]) => `<button class="pill ${S.heatTarget === v ? 'on' : ''}" data-a="heat" data-v="${v}">${n}</button>`).join('')}</div></div>
    <div class="boardbox">${th.length ? heatSVG(L.heatCounts(th), col(S.me.id)) : '<div class="empty">Noch keine Würfe für dieses Ziel. Daten kommen aus dem Scoring- bzw. Doppel-Training.</div>'}</div>
    <div class="lbl" style="text-align:center">${th.length} Darts · je kräftiger, desto öfter getroffen</div></div>`;
}

function statTrend(games) {
  const me = S.me.id;
  const opts = [['avg', '3-Dart-Ø'], ['co', 'Checkout %'], ['atc', 'Around the Clock'], ['score', 'Scoring']];
  let chart = '', title = '', note = '';
  if (S.trend === 'avg' || S.trend === 'co') {
    const w = L.x01Stats(games, me).weeks.slice(-12);
    const vals = w.map((x) => (S.trend === 'avg' ? x.avg : x.co == null ? null : x.co * 100));
    title = S.trend === 'avg' ? '3-Dart-Ø pro Woche' : 'Checkout-Quote pro Woche (%)';
    chart = lineSVG([{ values: vals, color: col(me) }], [w[0]?.week.slice(5), w[w.length - 1]?.week.slice(5)]);
  } else if (S.trend === 'atc') {
    const r = trainingOf(games, 'atc').map((g) => ({ g, r: L.replayTraining('atc', g.throws) })).filter((x) => x.r.done).slice(-15);
    title = 'Darts bis zum Bull (weniger ist besser)';
    chart = lineSVG([{ values: r.map((x) => x.r.darts), color: col(me) }], [r[0] && new Date(r[0].g.created_at).toLocaleDateString('de-DE'), r.length && new Date(r[r.length - 1].g.created_at).toLocaleDateString('de-DE')]);
    note = `${r.length} abgeschlossene Runden`;
  } else {
    const r = trainingOf(games, 'score20').map((g) => ({ g, r: L.replayTraining('score20', g.throws, g.settings) })).filter((x) => x.r.done).slice(-15);
    title = 'Punkte pro Scoring-Training';
    chart = lineSVG([{ values: r.map((x) => x.r.points), color: col(me) }], [r[0] && new Date(r[0].g.created_at).toLocaleDateString('de-DE'), r.length && new Date(r[r.length - 1].g.created_at).toLocaleDateString('de-DE')]);
    note = `${r.length} abgeschlossene Trainings`;
  }
  return `<div class="pills">${opts.map(([v, n]) => `<button class="pill ${S.trend === v ? 'on' : ''}" data-a="trend" data-v="${v}">${n}</button>`).join('')}</div>
    <div class="card grow" style="display:flex;flex-direction:column;justify-content:center;gap:8px"><div class="lbl">${title}</div>${chart}<div class="lbl">${note}</div></div>`;
}

function statDuel(games) {
  const opp = opponent();
  if (!opp) return '<div class="empty">Sobald ein zweiter Spieler registriert ist, siehst du hier euer Duell.</div>';
  const me = S.me.id;
  const shared = games.filter((g) => g.mode === 'x01' && g.players.length === 2 && g.players.includes(opp.id));
  const fin = shared.filter((g) => g.status === 'finished');
  const wMe = fin.filter((g) => g.winner === me).length, wOp = fin.filter((g) => g.winner === opp.id).length;
  const thr = (pid) => shared.flatMap((g) => g.throws.filter((t) => t.player_id === pid));
  const sMe = L.x01Stats(shared, me), sOp = L.x01Stats(shared, opp.id);
  return `<div class="score" style="text-align:center">
      <div class="${grad(me)}"><div style="font-size:12px;font-weight:600">${esc(S.me.name.toUpperCase())} · Ø ${fmt(sMe.avg)}</div><div class="c" style="font-size:40px">${wMe}</div></div>
      <div class="${grad(opp.id)}"><div style="font-size:12px;font-weight:600">${esc(opp.name.toUpperCase())} · Ø ${fmt(sOp.avg)}</div><div class="c" style="font-size:40px">${wOp}</div></div></div>
    <div class="grid2 grow" style="grid-template-rows:minmax(0,1fr)">
      <div class="card boardbox" style="padding:6px">${heatSVG(L.heatCounts(thr(me)), col(me))}</div>
      <div class="card boardbox" style="padding:6px">${heatSVG(L.heatCounts(thr(opp.id)), col(opp.id))}</div></div>
    <div class="lbl" style="text-align:center">Alle Würfe aus euren gemeinsamen Spielen · ${fin.length} Spiele</div>`;
}

/* ---------------- Dialoge ---------------- */

function dialogView() {
  const d = S.dlg;
  return `<div class="ov"><div class="dlg">${d.html}</div></div>`;
}

function resultDialog() {
  const g = S.game;
  const st = L.replayX01(S.gThrows, g.players, g.settings);
  const s = (p) => L.x01Stats([{ ...g, created_at: g.created_at, throws: S.gThrows }], p);
  return `<div class="c h1 ${cls(st.winner)}">${esc(nameOf(st.winner))} gewinnt</div>
    ${g.players.map((p) => { const x = s(p); return `<div class="row"><span>${esc(nameOf(p))}</span><span class="mut">Ø ${fmt(x.avg)} · ${x.darts} Darts</span></div>`; }).join('')}
    <button class="btn main" data-a="rematch">Revanche</button>
    <button class="btn ghost" data-a="closeGame">Fertig</button>`;
}

/* ---------------- Aktionen ---------------- */

async function loadGame(id) {
  S.game = await db.game(id);
  S.gThrows = await db.throws(id);
  S.mod = 1;
  watchGame(id, async () => {
    if (!S.game || S.game.id !== id) return;
    const [g, t] = await Promise.all([db.game(id), db.throws(id)]);
    S.game = g; S.gThrows = t;
    if (g.status === 'aborted') { closeGame(); S.dlg = { html: '<div class="c h2">Spiel wurde abgebrochen</div><button class="btn" data-a="dlgClose">OK</button>' }; }
    else checkFinished();
    render();
  });
}

function watchGame(id, fn) {
  if (S.unwatch) S.unwatch();
  S.unwatch = db.watch(id, fn);
}

function closeGame() {
  if (S.unwatch) { S.unwatch(); S.unwatch = null; }
  S.game = null; S.gThrows = []; S.dlg = null;
}

function checkFinished() {
  const g = S.game;
  const st = L.replayX01(S.gThrows, g.players, g.settings);
  if (st.finished && !S.dlg) {
    S.dlg = { html: resultDialog() };
    if (g.status !== 'finished') {
      g.status = 'finished';
      db.updateGame(g.id, { status: 'finished', winner: st.winner, finished_at: new Date().toISOString() }).catch(() => {});
      S.hist = null;
    }
  }
}

let queue = Promise.resolve();
function addDart(list, game, segment) {
  let mult = segment === 0 ? 0 : S.mod;
  if (segment === 25 && mult === 3) { flash('Triple-Bull gibt es nicht'); return null; }
  S.mod = 1;
  const seq = (list.length ? list[list.length - 1].seq : 0) + 1;
  return { game_id: game.id, seq, segment, mult, score: L.dartScore(segment, mult) };
}

async function throwX01(segment) {
  const g = S.game;
  const st = L.replayX01(S.gThrows, g.players, g.settings);
  if (st.finished) return;
  const t = addDart(S.gThrows, g, segment);
  if (!t) return;
  t.player_id = st.current;
  t.turn = st.turnIdx;
  t.dart = st.dart + 1;
  t.bust = false;
  S.gThrows = [...S.gThrows, { ...t, id: null }];
  checkFinished();
  render();
  queue = queue.then(async () => {
    try { await db.addThrow(t); } catch (e) { flash('Wurf nicht gespeichert, lade neu'); }
    const fresh = await db.throws(g.id);
    if (S.game && S.game.id === g.id) { S.gThrows = fresh; render(); }
  });
}

async function undoX01() {
  const last = S.gThrows[S.gThrows.length - 1];
  if (!last) return;
  S.gThrows = S.gThrows.slice(0, -1);
  render();
  queue = queue.then(async () => {
    let id = last.id;
    if (!id) { const f = await db.throws(S.game.id); id = f.find((x) => x.seq === last.seq)?.id; }
    if (id) await db.deleteThrow(id).catch(() => flash('Rückgängig fehlgeschlagen'));
    if (S.game) { S.gThrows = await db.throws(S.game.id); render(); }
  });
}

async function throwTrain(segment) {
  const g = S.train;
  const r = L.replayTraining(g.mode, S.tThrows, g.settings);
  if (r.done) return;
  const t = addDart(S.tThrows, g, segment);
  if (!t) return;
  t.player_id = S.me.id;
  t.turn = Math.floor(S.tThrows.length / 3);
  t.dart = (S.tThrows.length % 3) + 1;
  t.bust = false;
  S.tThrows = [...S.tThrows, { ...t, id: null }];
  const r2 = L.replayTraining(g.mode, S.tThrows, g.settings);
  if (r2.done) finishTrain(r2);
  render();
  queue = queue.then(async () => {
    try { await db.addThrow(t); } catch (e) { flash('Wurf nicht gespeichert'); }
    if (S.train && S.train.id === g.id) S.tThrows = await db.throws(g.id);
  });
}

function finishTrain(r) {
  const g = S.train;
  queue = queue.then(() => db.updateGame(g.id, { status: 'finished', finished_at: new Date().toISOString() }).catch(() => {}));
  S.hist = null;
  let lines = '';
  if (g.mode === 'atc' || g.mode === 'doubles') lines = `<div class="row"><span>Darts</span><b>${r.darts}</b></div><div class="row"><span>Trefferquote</span><b>${pct(r.rate)}</b></div>`;
  if (g.mode === 'score20') lines = `<div class="row"><span>Punkte</span><b>${r.points}</b></div><div class="row"><span>Ø pro Aufnahme</span><b>${fmt(r.points / r.rounds)}</b></div><div class="row"><span>Treffer ${r.target}</span><b>${pct(r.rate)}</b></div><div class="row"><span>Triple ${r.target}</span><b>${pct(r.trebleRate)}</b></div>`;
  if (g.mode === 'c121') lines = `<div class="row"><span>Geschafft</span><b>${r.success} von ${r.attempts}</b></div><div class="row"><span>Höchstes Ziel</span><b>${r.best || '–'}</b></div>`;
  S.dlg = { html: `<div class="c h1 t">Training beendet</div>${lines}<button class="btn main" data-a="trainAgain">Nochmal</button><button class="btn ghost" data-a="closeTrain">Fertig</button>` };
}

async function startTrain(mode, settings) {
  S.busy = true;
  try {
    S.train = await db.createGame({ mode, settings, players: [S.me.id], status: 'running', created_by: S.me.id });
    S.tThrows = []; S.mod = 1; S.dlg = null;
  } catch (e) { flash('Training konnte nicht gestartet werden'); }
  S.busy = false; render();
}

async function startGame(settings, players) {
  S.busy = true;
  try {
    const g = await db.createGame({ mode: 'x01', settings, players, status: 'running', created_by: S.me.id });
    S.dlg = null;
    await loadGame(g.id);
  } catch (e) { flash('Spiel konnte nicht gestartet werden'); }
  S.busy = false; render();
}

async function loadHist() {
  try { S.hist = await db.history(S.me.id); } catch (e) { S.hist = []; flash('Statistik konnte nicht geladen werden'); }
  if (S.tab === 'stats') render();
}

function flash(msg) {
  const el = document.createElement('div');
  el.textContent = msg;
  el.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 16px);transform:translateX(-50%);background:#ffb547;color:#2a1a00;padding:8px 14px;border-radius:12px;font-size:14px;z-index:20;font-weight:600';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}

const actions = {
  async auth() {
    const em = document.getElementById('em').value.trim(), pw = document.getElementById('pw').value;
    if (!em || pw.length < 6) { S.authErr = 'E-Mail und ein Passwort mit mindestens 6 Zeichen eingeben.'; return render(); }
    S.authErr = '';
    const res = S.authMode === 'up' ? await db.signUp(em, pw) : await db.signIn(em, pw);
    if (res.error) { S.authErr = res.error.message.includes('Invalid login') ? 'E-Mail oder Passwort stimmt nicht.' : res.error.message; return render(); }
    if (S.authMode === 'up' && !res.data.session) { S.authErr = 'Fast geschafft: Bitte bestätige deine E-Mail und melde dich dann an.'; S.authMode = 'in'; return render(); }
    await afterLogin(res.data.user);
  },
  pickColor(v) { const n = document.getElementById('nm')?.value; S.pickColor = v; render(); const el = document.getElementById('nm'); if (el && n) el.value = n; },
  authMode() { S.authMode = S.authMode === 'up' ? 'in' : 'up'; S.authErr = ''; render(); },
  async saveName() {
    const n = document.getElementById('nm').value.trim();
    if (!n) { S.authErr = 'Bitte einen Vornamen eingeben.'; return render(); }
    try { S.me = await db.createProfile(S.user.id, n, S.pickColor || 'teal'); S.profiles = await db.profiles(); await refreshHome(); S.authErr = ''; }
    catch (e) { S.authErr = 'Speichern fehlgeschlagen.'; }
    render();
  },
  async logout() { closeGame(); S.train = null; await db.signOut(); },
  async tab(v) {
    S.tab = v;
    if (v === 'stats' && !S.hist) loadHist();
    if (v === 'start' || v === 'play' || v === 'train') refreshHome().then(render).catch(() => {});
    render();
  },
  set(v, el) {
    const k = el.dataset.k;
    S.setup[k] = k === 'opp' ? (v === 'null' ? null : v) : k === 'out' ? v : Number(v);
    render();
  },
  startGame() {
    if (S.busy) return;
    const s = S.setup;
    startGame({ start: s.start, out: s.out, legs: s.legs }, s.opp ? [S.me.id, s.opp] : [S.me.id]);
  },
  async resume(v) { S.tab = 'play'; await loadGame(v); checkFinished(); render(); },
  mod(v) { S.mod = S.mod === Number(v) ? 1 : Number(v); render(); },
  dart(v) { const n = Number(v); if (S.tab === 'play' && S.game) throwX01(n); else if (S.train) throwTrain(n); },
  undo: undoX01,
  menu() {
    S.dlg = { html: `<div class="c h2">Spiel</div>
      <button class="btn" data-a="dlgClose">Weiterspielen</button>
      <button class="btn ghost" data-a="leaveGame">Später fortsetzen</button>
      <button class="btn ghost" style="color:var(--warn)" data-a="abortGame">Spiel abbrechen</button>` };
    render();
  },
  dlgClose() { S.dlg = null; render(); },
  leaveGame() { closeGame(); S.tab = 'start'; refreshHome().then(render); render(); },
  async abortGame() {
    const id = S.game.id; closeGame();
    await db.updateGame(id, { status: 'aborted' }).catch(() => {});
    await refreshHome(); render();
  },
  rematch() {
    const g = S.game; closeGame();
    startGame(g.settings, [...g.players].reverse());
  },
  closeGame() { closeGame(); S.tab = 'start'; refreshHome().then(render); render(); },
  pickTrain(v) {
    S.tab = 'train'; S.pickTrain = v;
    S.trainOpt = v === 'score20' ? { target: 20, rounds: 10 } : v === 'c121' ? { darts: 12 } : {};
    render();
  },
  topt(v, el) { S.trainOpt[el.dataset.k] = Number(v); render(); },
  startTrain() { if (!S.busy) startTrain(S.pickTrain, { ...S.trainOpt }); },
  async resumeTrain(v) {
    S.train = await db.game(v); S.tThrows = await db.throws(v); S.mod = 1; render();
  },
  undoTrain() {
    const last = S.tThrows[S.tThrows.length - 1];
    if (!last) return;
    S.tThrows = S.tThrows.slice(0, -1); render();
    queue = queue.then(async () => {
      let id = last.id;
      if (!id) { const f = await db.throws(S.train.id); id = f.find((x) => x.seq === last.seq)?.id; }
      if (id) await db.deleteThrow(id).catch(() => {});
      if (S.train) S.tThrows = await db.throws(S.train.id);
    });
  },
  endTrain() {
    const g = S.train;
    const r = L.replayTraining(g.mode, S.tThrows, g.settings);
    if (g.mode === 'c121' && r.attempts > 0) { finishTrain(r); return render(); }
    S.dlg = { html: `<div class="c h2">Training beenden?</div><div class="lbl">Nicht abgeschlossene Runden zählen nicht in den Verlauf, die Würfe aber in die Heatmap.</div>
      <button class="btn" data-a="dlgClose">Weiter trainieren</button><button class="btn ghost" data-a="quitTrain">Beenden</button>` };
    render();
  },
  async quitTrain() {
    const g = S.train;
    queue = queue.then(() => db.updateGame(g.id, { status: 'finished', finished_at: new Date().toISOString() }).catch(() => {}));
    S.train = null; S.tThrows = []; S.dlg = null; S.hist = null; render();
  },
  trainAgain() { const g = S.train; S.train = null; startTrain(g.mode, g.settings); },
  closeTrain() { S.train = null; S.tThrows = []; S.dlg = null; render(); },
  range(v) { S.range = v; render(); },
  stab(v) { S.statTab = v; render(); },
  heat(v) { S.heatTarget = v; render(); },
  trend(v) { S.trend = v; render(); },
};

$app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el) return;
  const fn = actions[el.dataset.a];
  if (fn) Promise.resolve(fn(el.dataset.v, el)).catch((err) => { console.error(err); flash('Da ist etwas schiefgelaufen'); });
});
$app.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
    const b = $app.querySelector('.btn.main'); if (b) b.click();
  }
});

// Nach dem Zurückkehren in die App den Stand neu holen (Realtime kann im Hintergrund abreißen)
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !S.me) return;
  try {
    if (S.game) { S.gThrows = await db.throws(S.game.id); S.game = await db.game(S.game.id); checkFinished(); }
    else await refreshHome();
    render();
  } catch (e) { /* offline */ }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
boot();
