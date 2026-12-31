import { db, sb } from './db.js';
import * as L from './logic.js';
import { boardSVG, heatSVG, lineSVG, miniSVG } from './board.js';
import * as LV from './levels.js';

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
  pickTrain: null, setup: { lineup: null, start: 501, out: 'double', legs: 1 }, hist: null,
  running: [], last: null, dlg: null, busy: false, authMode: 'in', authErr: '', unwatch: null,
};

// Farbpalette: Name -> [hell, dunkel, Schrift auf Verlauf]
const COLORS = {
  teal: ['#1de9c8', '#0b9fd6', '#04201c', 'Türkis'], pink: ['#ff4fa0', '#b02fe0', '#ffffff', 'Pink'],
  yellow: ['#ffd84a', '#f5a300', '#2a1d00', 'Gelb'], violet: ['#b49bff', '#6d3ae0', '#ffffff', 'Violett'],
  orange: ['#ff9a4d', '#e8461e', '#2a0e00', 'Orange'], green: ['#8ff06a', '#1f9d55', '#06240f', 'Grün'],
  blue: ['#6ab4ff', '#2f5bea', '#ffffff', 'Blau'], red: ['#ff6b6b', '#c81e3c', '#ffffff', 'Rot'],
};
// Farbe hängt am Profil, damit jeder auf allen Geräten dieselbe Farbe hat
const pc = (pid) => S.profiles.find((p) => p.id === pid)?.color || 'teal';
const cHex = (c) => (COLORS[c] || COLORS.teal)[0];
const cGrad = (c) => `grad k-${c in COLORS ? c : 'teal'}`;
const cTxt = (c) => `txt k-${c in COLORS ? c : 'teal'}`;
const col = (pid) => cHex(pc(pid));
const cls = (pid) => cTxt(pc(pid));
const grad = (pid) => cGrad(pc(pid));
// Spieler eines Spiels inkl. Gäste: [{ key, id?, name, color }]
const lineup = (g) => g.settings?.lineup || g.players.map((id) => ({ key: id, id, name: nameOf(id), color: pc(id) }));
const who = (g, key) => lineup(g).find((p) => p.key === key) || { key, name: '?', color: 'teal' };
// aktives Dart-Set eines Spielers (nur wenn es noch existiert)
const activeSet = (pid) => { const id = S.profiles.find((p) => p.id === pid)?.active_set; return id && (S.sets || []).some((x) => x.id === id) ? id : null; };
const setName = (id) => { const x = (S.sets || []).find((y) => y.id === id); return x ? x.name + (x.weight ? ` · ${fmt(Number(x.weight), 0)} g` : '') : null; };
// Anzeige für Scoring-Ziele: 25 heißt Bull
const tName = (t) => (Number(t) === 25 ? 'Bull' : String(t));
const topName = (t) => (Number(t) === 25 ? 'Bullseye' : 'Triple ' + t);
const names = (g) => lineup(g).map((p) => p.name).join(', ');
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
  const [profiles, running, last, sets] = await Promise.all([db.profiles(), db.runningGames(S.me.id), db.lastMatch(S.me.id), db.sets()]);
  S.profiles = profiles; S.sets = sets; S.me = profiles.find((p) => p.id === S.me.id) || S.me; S.running = running; S.last = last[0] || null;
  // Verlauf für die Kennzahlen auf der Startseite und in der Statistik
  db.history(S.me.id).then((h) => { S.hist = h; if (['start', 'stats', 'train'].includes(S.tab) && !(S.tab === 'train' && S.train)) render(); }).catch(() => {});
}

function authView() {
  if (S.user && !S.me) {
    return `<div class="view" style="justify-content:center;gap:14px">
      <div class="c h1">Wie heißt du?</div>
      <div class="lbl">Dieser Vorname wird in der App angezeigt.</div>
      <div class="field"><input id="nm" maxlength="30" placeholder="Lena" autocomplete="given-name"></div>
      <div class="lbl">Deine Farbe</div>
      <div class="colors">${Object.entries(COLORS).map(([k, c]) => `<button class="sw ${cGrad(k)} ${(S.pickColor || 'teal') === k ? 'on' : ''}" data-a="pickColor" data-v="${k}" aria-label="${c[3]}"></button>`).join('')}</div>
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
  if (S.me) {
    const c = COLORS[pc(S.me.id)] || COLORS.teal, r = document.documentElement.style;
    r.setProperty('--acc1', c[0]); r.setProperty('--acc', `linear-gradient(135deg,${c[0]},${c[1]})`); r.setProperty('--accInk', c[2]);
  }
  if (!S.user || !S.me) { $app.innerHTML = authView(); return; }
  let v = '';
  if (S.profileOpen) v = profileView();
  else if (S.tab === 'start') v = startView();
  else if (S.tab === 'play') v = S.game ? gameView() : setupView();
  else if (S.tab === 'train') v = S.train ? trainView() : trainListView();
  else v = statsView();
  const inMatch = S.profileOpen || (S.tab === 'play' && S.game) || (S.tab === 'train' && S.train);
  $app.innerHTML = v + (inMatch ? '' : tabsView()) + (S.dlg ? dialogView() : '');
}

function tabsView() {
  const t = [['start', 'Start', ICON.home], ['play', 'Spielen', ICON.play], ['train', 'Training', ICON.train], ['stats', 'Statistik', ICON.stats]];
  return `<nav class="tabs">${t.map(([k, n, i]) => `<button data-a="tab" data-v="${k}" class="${S.tab === k ? 'on' : ''}">${i}${n}</button>`).join('')}</nav>`;
}

/* ---------------- Start ---------------- */

// Auswertung für alle Trainingsarten, Level und Tages-Challenge eingeschlossen
const isLevel = (mode) => mode === 'level' || mode === 'daily';
function replay(mode, throws, settings = {}) {
  if (isLevel(mode)) { const r = LV.evalLevel(settings.def, throws); return { ...r, darts: r.used, log: throws }; }
  return L.replayTraining(mode, throws, settings);
}
const trainName = (g) => (g.mode === 'level' ? 'Level ' + g.settings.level : g.mode === 'daily' ? 'Tages-Challenge' : g.mode === 'score20' ? 'Scoring ' + tName(g.settings.target || 20) : L.TRAININGS[g.mode].name);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Fortschritt im Pfad: höchstes geschafftes Level und beste Sterne je Level
function pathProgress() {
  const best = {}; let max = 0;
  for (const g of S.hist || []) {
    if (g.mode !== 'level' || g.players[0] !== S.me.id || g.status !== 'finished') continue;
    const r = LV.evalLevel(g.settings.def, g.throws);
    if (r.passed) { const n = g.settings.level; best[n] = Math.max(best[n] || 0, r.stars); max = Math.max(max, n); }
  }
  return { best, current: Math.min(LV.LEVELS, max + 1) };
}

function dailyState() {
  const mine = (S.hist || []).filter((g) => g.mode === 'daily' && g.players[0] === S.me.id && g.status === 'finished');
  const days = new Set(mine.map((g) => g.settings.daily));
  const done = mine.filter((g) => g.settings.daily === today());
  const passed = done.some((g) => LV.evalLevel(g.settings.def, g.throws).passed);
  let streak = 0; const d = new Date();
  const key = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  if (!days.has(key(d))) d.setDate(d.getDate() - 1);
  while (days.has(key(d))) { streak++; d.setDate(d.getDate() - 1); }
  return { tried: done.length > 0, passed, streak };
}

const stars = (k, max = 3) => '★'.repeat(k) + '☆'.repeat(max - k);

const TRAIN_DEFAULTS = { atc: {}, score20: { target: 20, rounds: 10 }, c121: { darts: 12 }, doubles: {} };

// Abgeschlossene Trainings eines Modus von mir, älteste zuerst
const myTrainings = (mode) => (S.hist || []).filter((x) => x.mode === mode && x.players[0] === S.me.id && x.status === 'finished' && x.throws.length);

function trainResult(mode) {
  const g = myTrainings(mode).pop();
  if (!g) return { text: 'Noch nicht gespielt', settings: null, date: null };
  const r = replay(mode, g.throws, g.settings);
  let text = '';
  if (mode === 'atc' || mode === 'doubles') text = r.done ? `Zuletzt ${r.darts} Darts` : `Zuletzt ${pct(r.rate)} Treffer`;
  else if (mode === 'score20') text = `Zuletzt ${r.points} Pkt. auf ${tName(r.target)}`;
  else text = `Zuletzt ${r.success} von ${r.attempts} geschafft`;
  return { text, settings: g.settings, date: new Date(g.created_at) };
}

function trainBest(mode) {
  const rs = myTrainings(mode).map((g) => replay(mode, g.throws, g.settings));
  if (mode === 'atc' || mode === 'doubles') { const d = rs.filter((r) => r.done).map((r) => r.darts); return d.length ? `${Math.min(...d)} Darts` : '–'; }
  if (mode === 'score20') { const d = rs.filter((r) => r.done).map((r) => r.points); return d.length ? `${Math.max(...d)} Pkt.` : '–'; }
  const d = rs.map((r) => r.best).filter(Boolean); return d.length ? `Ziel ${Math.max(...d)}` : '–';
}

// Tage mit Training: Serie bis heute und Markierung der letzten 7 Tage
function trainDays() {
  const days = new Set((S.hist || []).filter((g) => g.mode !== 'x01' && g.players[0] === S.me.id && g.throws.length).map((g) => new Date(g.created_at).toDateString()));
  const d = new Date(); const last7 = [];
  for (let i = 6; i >= 0; i--) { const x = new Date(); x.setDate(d.getDate() - i); last7.push(days.has(x.toDateString())); }
  let streak = 0; const x = new Date();
  if (!days.has(x.toDateString())) x.setDate(x.getDate() - 1);
  while (days.has(x.toDateString())) { streak++; x.setDate(x.getDate() - 1); }
  return { streak, last7 };
}

// Empfehlung: das Training deines Levels, das am längsten her ist
function recommended() {
  const avg = L.x01Stats(S.hist || [], S.me.id).avg;
  const pool = avg != null && avg >= 45 ? ['score20', 'c121', 'doubles', 'atc'] : ['score20', 'atc'];
  return pool.map((k) => ({ k, d: trainResult(k).date })).sort((a, b) => (a.d ? a.d.getTime() : 0) - (b.d ? b.d.getTime() : 0))[0].k;
}

function trainTile(k, action = 'trainDlg') {
  const t = L.TRAININGS[k];
  return `<button class="tile tap" data-a="${action}" data-v="${k}">
    <span class="c">${t.name}</span><span class="pill">${t.level}</span>
    <span class="tboard">${miniSVG(k, col(S.me.id))}</span>
    <span class="pb">Bestwert <b>${trainBest(k)}</b><span class="last">${trainResult(k).text}</span></span></button>`;
}

function startView() {
  const opp = opponent();
  const me = S.me.id;
  const run = S.running.find((g) => g.mode === 'x01');
  const hist = S.hist || [];
  const s30 = L.x01Stats(filterRange(hist, 30), me), p30 = L.x01Stats(filterRange(hist, 30, 30), me);
  const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const week = hist.filter((g) => new Date(g.created_at) >= monday && g.status === 'finished');
  const gamesWeek = week.filter((g) => g.mode === 'x01').length;
  const trainWeek = week.filter((g) => g.mode !== 'x01').length;
  const best = L.x01Stats(hist, me).bestCheckout;
    // Duell-Bilanz
  let duel = '';
  if (opp) {
    const fin = hist.filter((g) => { const k = L.lineupKeys(g); return g.mode === 'x01' && g.status === 'finished' && k.length === 2 && k.includes(opp.id); });
    const wins = (pid) => fin.filter((g) => L.replayX01(g.throws, L.lineupKeys(g), g.settings).winner === pid).length;
    const a = wins(me), b = wins(opp.id), tot = a + b;
    const last = S.last;
    let lastTxt = 'Noch kein Match gespielt';
    if (last) {
      const st = L.replayX01((last.darts_throws || []).sort((x, y) => x.seq - y.seq), L.lineupKeys(last), last.settings);
      const w = who(last, st.winner || last.winner);
      const d = new Date(last.finished_at || last.created_at);
      const day = d.toDateString() === new Date().toDateString() ? 'heute' : d.toLocaleDateString('de-DE');
      const co = st.legWins.length ? st.log.filter((e) => e.player === w.key).pop() : null;
      lastTxt = `Letztes Match ${day} · ${esc(w.name)} gewinnt${co ? ' mit ' + L.label(co.segment, co.mult) : ''}`;
    }
    duel = `<div class="card">
      <div class="row"><span class="c ${cls(me)}" style="font-size:22px">${esc(S.me.name)} ${a}</span><span class="lbl">Duell</span><span class="c ${cls(opp.id)}" style="font-size:22px">${b} ${esc(opp.name)}</span></div>
      <div class="duelbar">${tot ? `<i class="${grad(me)}" style="width:${(a / tot) * 100}%"></i><i class="${grad(opp.id)}" style="width:${(b / tot) * 100}%"></i>` : '<i style="width:100%;background:var(--card2)"></i>'}</div>
      <div class="lbl">${lastTxt}</div></div>`;
  }
  const delta = s30.avg != null && p30.avg != null ? `<span class="${s30.avg >= p30.avg ? 'up' : 'down'}" style="font-size:16px"> ${s30.avg >= p30.avg ? '▲' : '▼'} ${fmt(Math.abs(s30.avg - p30.avg))}</span>` : '';
  return `<div class="view v-start">
    <div class="row"><div><div class="lbl">Hallo</div><div class="c h1">${esc(S.me.name)}</div></div>
      <div class="row" style="gap:12px"><div style="text-align:right"><div class="lbl">Ø 30 Tage</div><div class="c" style="font-size:28px">${fmt(s30.avg)}${delta}</div></div>
      <button class="iconbtn avatar ${grad(me)}" data-a="profile" aria-label="Profil">${esc(S.me.name.slice(0, 1).toUpperCase())}</button></div></div>
    ${run ? `<button class="card tap ${grad(me)}" style="text-align:left;padding:15px" data-a="resume" data-v="${run.id}"><div class="c" style="font-size:28px">Weiterspielen</div><div style="font-size:13px">${esc(names(run))}</div></button>`
      : `<button class="card tap ${grad(me)}" style="text-align:left;padding:15px" data-a="tab" data-v="play"><div class="c" style="font-size:28px">501 starten</div><div style="font-size:13px">${opp ? 'Mit ' + esc(opp.name) + ', Gästen oder allein' : 'Allein oder mit Gästen'}</div></button>`}
    ${duel}
    <div class="tiles">${Object.keys(L.TRAININGS).map((k) => trainTile(k, 'quickTrain')).join('')}</div>
    <div class="mini3">
      <div class="card"><div class="c" style="font-size:24px">${gamesWeek}</div><div class="lbl">Spiele diese Woche</div></div>
      <div class="card"><div class="c" style="font-size:24px">${best ?? '–'}</div><div class="lbl">Höchster Checkout</div></div>
      <div class="card"><div class="c" style="font-size:24px">${trainWeek}</div><div class="lbl">Trainings diese Woche</div></div>
    </div>
  </div>`;
}

/* ---------------- Profil ---------------- */

// 3-Dart-Average pro Dart-Set: jede Aufnahme zählt für das Set ihres ersten Darts
function setStats(pid) {
  const res = {};
  for (const g of S.hist || []) {
    if (g.mode !== 'x01') continue;
    const keys = L.lineupKeys(g);
    if (!keys.includes(pid)) continue;
    const st = L.replayX01(g.throws, keys, g.settings);
    const byT = {};
    st.log.filter((e) => e.player === pid).forEach((e) => (byT[e.turnIdx] ||= []).push(e));
    for (const tt of Object.values(byT)) {
      const k = tt[0].set_id || 'none';
      res[k] ||= { p: 0, d: 0 };
      res[k].d += tt.length;
      if (!tt.some((e) => e.bust)) res[k].p += tt.reduce((a, e) => a + e.score, 0);
    }
  }
  return res;
}

function profileView() {
  const me = S.me.id;
  const mine = (S.sets || []).filter((x) => x.owner === me);
  const st = setStats(me);
  const row = (x) => {
    const v = st[x.id];
    const on = S.me.active_set === x.id;
    return `<div class="setrow ${on ? 'on' : ''}">
      <button class="setpick" data-a="setActive" data-v="${x.id}"><span class="radio ${on ? grad(me) : ''}"></span>
        <span class="setname"><b>${esc(x.name)}</b><span class="lbl">${x.weight ? fmt(Number(x.weight), 0) + ' g · ' : ''}${v ? `Ø ${fmt((v.p / v.d) * 3)} · ${v.d} Darts` : 'noch keine Würfe'}</span></span></button>
      <button class="mini" data-a="setDel" data-v="${x.id}" aria-label="Set entfernen">✕</button></div>`;
  };
  const other = st.none ? `<div class="lbl" style="padding:4px 2px">Ohne Set: Ø ${fmt((st.none.p / st.none.d) * 3)} · ${st.none.d} Darts</div>` : '';
  return `<div class="view v-profile">
    <div class="row"><button class="iconbtn" data-a="profileClose" aria-label="Zurück">${ICON.left}</button><div class="c h2">Profil</div><span style="width:38px"></span></div>
    <div class="card row" style="padding:14px"><div class="row" style="gap:12px"><span class="avatar big ${grad(me)}">${esc(S.me.name.slice(0, 1).toUpperCase())}</span><div class="c h1">${esc(S.me.name)}</div></div></div>
    <div class="card"><div class="lbl" style="margin-bottom:8px">Farbe</div>
      <div class="colors">${Object.entries(COLORS).map(([k, c]) => `<button class="sw ${cGrad(k)} ${pc(me) === k ? 'on' : ''}" data-a="myColor" data-v="${k}" aria-label="${c[3]}"></button>`).join('')}</div></div>
    <div class="card grow" style="display:flex;flex-direction:column;gap:8px">
      <div class="row"><span class="lbl">Meine Darts · das markierte Set wird beim Werfen gespeichert</span></div>
      <div class="setlist">${mine.length ? mine.slice(0, 5).map(row).join('') : '<div class="empty">Lege dein erstes Dart-Set an, z. B. „Türkis 22 g“.</div>'}${other}</div>
      ${mine.length < 5 ? '<button class="add" data-a="setDlg">+ Dart-Set hinzufügen</button>' : ''}
    </div>
    <button class="btn ghost" data-a="logout">Abmelden</button>
  </div>`;
}

/* ---------------- Spiel-Setup ---------------- */

function setupView() {
  const s = S.setup;
  const me = S.me.id;
  if (!s.lineup) s.lineup = [{ key: me, id: me, name: S.me.name, color: pc(me) }];
  const lu = s.lineup;
  const opp = opponent();
  const run = S.running.find((g) => g.mode === 'x01');
  const seg = (key, list) => `<div class="seg">${list.map(([v, n]) => `<button class="${s[key] === v ? 'on' : ''}" data-a="set" data-k="${key}" data-v="${v}">${n}</button>`).join('')}</div>`;
  const avgOf = (pid) => L.x01Stats(S.hist || [], pid).avg;
  // Schnellstart: letztes Spiel mit nächstem Starter wiederholen
  let quick = '';
  if (run) {
    quick = `<button class="quick tap" data-a="resume" data-v="${run.id}"><div><div class="lbl">Laufendes Spiel</div><div class="c" style="font-size:20px">Weiterspielen</div><div class="lbl">${esc(names(run))}</div></div><span class="c ${cls(me)}" style="font-size:34px">▶</span></button>`;
  } else if (S.last) {
    const ll = lineup(S.last); const next = [...ll]; next.push(next.shift());
    const others = ll.filter((p) => p.key !== me).map((p) => p.name);
    const st = S.last.settings;
    quick = `<button class="quick tap" data-a="quickRematch"><div><div class="lbl">Schnellstart</div><div class="c" style="font-size:20px">${others.length ? 'Revanche ' + (others.length === 1 ? 'gegen ' : 'mit ') + esc(others.join(', ')) : 'Nochmal allein'}</div>
      <div class="lbl">${st.start} · ${(st.out || 'double') === 'double' ? 'Double-Out' : 'Single-Out'}${(st.legs || 1) > 1 ? ' · ' + st.legs + ' Legs' : ''} · ${esc(next[0].name)} beginnt</div></div><span class="c ${cls(me)}" style="font-size:34px">▶</span></button>`;
  }
  const many = lu.length >= 4;
  const cards = lu.map((p, i) => {
    const a = p.id ? avgOf(p.id) : null;
    const set = p.id ? setName(activeSet(p.id)) : null;
    return `<button class="pc ${cGrad(p.color)} tap" data-a="pMenu" data-v="${i}"><span class="num">${i + 1}.</span><span class="av">${esc(p.name.slice(0, 1).toUpperCase())}</span>
      <span><span class="c">${esc(p.name)}</span><span class="s">${p.id ? (a != null ? 'Ø ' + fmt(a) : 'noch kein Ø') + (set && !many ? ' · ' + esc(set) : '') : 'Gast'}</span></span></button>`;
  }).join('');
  const free = S.profiles.filter((p) => !lu.some((x) => x.key === p.id));
  const adds = lu.length < 6 ? free.map((p) => `<button class="addc" data-a="pAdd" data-v="${p.id}">+ ${esc(p.name)}</button>`).join('') + '<button class="addc" data-a="guestDlg">+ Gast</button>' : '';
  // Duell-Vorschau nur bei genau euch beiden
  let duel = '';
  if (opp && lu.length === 2 && lu.some((p) => p.key === opp.id)) {
    const fin = (S.hist || []).filter((g) => { const k = L.lineupKeys(g); return g.mode === 'x01' && g.status === 'finished' && k.length === 2 && k.includes(opp.id) && k.includes(me); })
      .map((g) => L.replayX01(g.throws, L.lineupKeys(g), g.settings).winner);
    const a = fin.filter((w) => w === me).length, b = fin.filter((w) => w === opp.id).length, last = fin[fin.length - 1];
    duel = `<div class="card"><div class="vs"><span class="c ${cls(me)}" style="font-size:26px">${a}</span><div style="text-align:center"><div class="lbl">Euer Duell</div><div style="font-size:13px">${last ? esc(nameOf(last)) + ' hat zuletzt gewonnen' : 'Euer erstes Spiel'}</div></div><span class="c ${cls(opp.id)}" style="font-size:26px;text-align:right">${b}</span></div>
      <div class="duelbar">${a + b ? `<i class="${grad(me)}" style="width:${(a / (a + b)) * 100}%"></i><i class="${grad(opp.id)}" style="width:${(b / (a + b)) * 100}%"></i>` : ''}</div></div>`;
  }
  return `<div class="view v-setup">
    <div class="row"><div class="c h1">Spielen</div><span class="pill">${lu.length} von 6 Spielern</span></div>
    ${quick}
    <div class="pcards ${many ? 'many' : ''}">${cards}${adds}</div>
    ${duel}
    <div class="grow"></div>
    <div class="modes">${[[501, 'Klassisch'], [301, 'Kurz']].map(([v, n]) => `<button class="mode ${s.start === v ? 'on' : ''}" data-a="set" data-k="start" data-v="${v}"><span class="c">${v}</span><span class="lbl">${n}</span></button>`).join('')}</div>
    ${seg('out', [['double', 'Double-Out'], ['single', 'Single-Out']])}
    ${seg('legs', [[1, '1 Leg'], [2, '2 Legs'], [3, '3 Legs']])}
    <button class="btn main big" data-a="startGame">Spiel starten</button>
  </div>`;
}

function guestDialog() {
  const used = new Set(S.setup.lineup.map((p) => p.color));
  const pick = S.guestColor && !used.has(S.guestColor) ? S.guestColor : Object.keys(COLORS).find((c) => !used.has(c));
  S.guestColor = pick;
  return `<div class="c h2">Gast hinzufügen</div>
    <div class="field"><input id="gname" maxlength="20" placeholder="Maresa" autocomplete="off"></div>
    <div class="lbl">Farbe</div>
    <div class="colors">${Object.entries(COLORS).map(([k, c]) => `<button class="sw ${cGrad(k)} ${k === pick ? 'on' : ''}" ${used.has(k) ? 'disabled' : ''} data-a="guestColor" data-v="${k}" aria-label="${c[3]}"></button>`).join('')}</div>
    <div class="err" id="gerr"></div>
    <button class="btn main" data-a="guestAdd">Hinzufügen</button>
    <button class="btn ghost" data-a="dlgClose">Abbrechen</button>`;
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
    const c = t && t.player && S.game ? `style="color:${cHex(who(S.game, t.player).color)}"` : '';
    h += t ? `<div class="slot ${t.bust ? 'bust' : ''}" ${t.bust ? '' : c}>${L.label(t.segment, t.mult)}${t.bust ? ' · Bust' : ''}</div>` : '<div class="slot empty">' + (i + 1) + '.</div>';
  }
  return h;
}

// Finish-Anzeige: Weg zum Auschecken mit den restlichen Darts der Aufnahme
function finishBar(co, rem, thrown) {
  if (co) return `<div class="finish"><span>Finish</span><b>${co.map((d) => L.label(d.s, d.m)).join(' · ')}</b></div>`;
  if (rem && rem <= 170 && thrown < 3) return `<div class="finish none"><span>Finish</span><b>mit ${3 - thrown} Dart${3 - thrown > 1 ? 's' : ''} nicht möglich</b></div>`;
  return '<div class="finish empty"></div>';
}

function gameView() {
  const g = S.game;
  const lu = lineup(g);
  const st = L.replayX01(S.gThrows, lu.map((p) => p.key), g.settings);
  const doubleOut = (g.settings.out || 'double') === 'double';
  const cur = st.current;
  const turn = st.turn;
  // zuletzt geworfene Aufnahme zeigen, solange die neue noch leer ist
  const shown = turn.length ? turn : (() => {
    const last = st.log[st.log.length - 1];
    return last ? st.log.filter((e) => e.turnIdx === last.turnIdx) : [];
  })();
  const dots = shown.map((e) => ({ ...e, color: cHex(who(g, e.player).color), seed: e.seq || 1 }));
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
  const many = lu.length > 2;
  const box = (pl) => { const p = pl.key; return `<div class="${p === cur ? cGrad(pl.color) : 'idle'}">
      <div class="meta"><span class="nm">${esc(pl.name.toUpperCase())}${p === cur ? ' ▸' : ''}</span><span>${legs ? (many ? 'L' : 'Legs ') + st.legsWon[p] + (many ? '' : ' · ') : ''}${many ? '' : 'Ø ' + avg(p)}</span></div>
      <div class="c rest ${p === cur ? '' : cTxt(pl.color)}">${st.rem[p]}</div>${many ? `<div class="avg">Ø ${avg(p)}</div>` : ''}</div>`; };
  return `<div class="view v-game">
    <div class="row ghead"><button class="iconbtn" data-a="menu" aria-label="Spielmenü">${ICON.x}</button>
      <div style="text-align:center"><div class="c h2">${g.settings.start} · ${doubleOut ? 'Double-Out' : 'Single-Out'}</div>${legs ? `<div class="lbl">Leg ${st.leg} · First to ${g.settings.legs}</div>` : ''}</div>
      <button class="iconbtn" data-a="undo" aria-label="Rückgängig">${ICON.undo}</button></div>
    <div class="score ${many ? 'many' : ''}" style="${lu.length === 1 ? 'grid-template-columns:1fr' : ''}">${lu.map(box).join('')}</div>
    <div class="card play">
      <div class="turnrow">${slots(shown)}</div>
      ${finishBar(co, cur ? st.rem[cur] : 0, turn.length)}
      <div class="boardbox">${boardSVG({ dots })}</div>
    </div>
    ${keypad()}
  </div>`;
}

/* ---------------- Training ---------------- */

function trainSubTabs() {
  return `<div class="sub"><button class="${S.trainSub !== 'ex' ? 'on' : ''}" data-a="trainSub" data-v="path">Pfad</button><button class="${S.trainSub === 'ex' ? 'on' : ''}" data-a="trainSub" data-v="ex">Übungen</button></div>`;
}

function pathView() {
  const me = S.me.id;
  if (!S.hist) return `<div class="view v-path"><div class="c h1">Training</div>${trainSubTabs()}<div class="empty">Lade deinen Fortschritt…</div></div>`;
  const { best, current } = pathProgress();
  const page = S.pathPage ?? Math.floor((current - 1) / 10);
  const from = page * 10 + 1;
  const ch = LV.chapterOf(current);
  const daily = dailyState();
  const dl = LV.dailyLevel(today(), current);
  const run = S.running.find((g) => isLevel(g.mode));
  const nodes = Array.from({ length: 10 }, (_, i) => from + i).filter((n) => n <= LV.LEVELS);
  const xs = [24, 50, 76, 50];
  const pts = nodes.map((n, i) => ({ n, x: xs[i % 4], y: 94 - i * (88 / 9) }));
  const pageCh = LV.chapterOf(from);
  return `<div class="view v-path">
    <div class="c h1">Training</div>
    ${trainSubTabs()}
    <div class="chap ${grad(me)}"><div><div class="hl">Kapitel ${ch} von ${LV.CHAPTERS.length}</div><div class="c" style="font-size:26px">${LV.CHAPTERS[ch - 1]}</div>
      <div style="font-size:13px">Level ${current} von ${LV.LEVELS} · Fokus ${LV.focusName(ch - 1)}</div></div><div class="c" style="font-size:36px">${current}</div></div>
    ${run ? `<button class="card row tap" data-a="resumeTrain" data-v="${run.id}"><div style="text-align:left"><div class="lbl">Angefangen</div><div style="font-weight:600">${trainName(run)} weiterspielen</div></div><span class="pill on">Weiter</span></button>`
      : `<button class="card row tap" data-a="dailyDlg"><div style="text-align:left;min-width:0"><div class="lbl">Tages-Challenge · ${daily.streak ? daily.streak + (daily.streak === 1 ? ' Tag' : ' Tage') + ' Serie' : 'starte deine Serie'}</div>
        <div style="font-weight:600">${daily.passed ? 'Heute geschafft ✓' : esc(LV.levelText(dl).title)}</div></div><span class="pill ${daily.passed ? '' : 'on'}">${daily.passed ? 'Nochmal' : 'Los'}</span></button>`}
    <div class="path">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.map((p) => p.x + ',' + p.y).join(' ')}" fill="none" stroke="var(--line)" stroke-linecap="round" vector-effect="non-scaling-stroke" style="stroke-width:5px;stroke-dasharray:1 11"/></svg>
      ${pts.map((p) => { const st = best[p.n]; const cls2 = p.n === current ? 'cur' : st ? 'done ' + grad(me) : p.n < current ? 'done ' + grad(me) : 'locked';
        return `<button class="node ${cls2}" style="left:${p.x}%;top:${p.y}%" data-a="levelDlg" data-v="${p.n}" aria-label="Level ${p.n}">${p.n}${st ? `<span class="st">${'★'.repeat(st)}</span>` : ''}</button>`; }).join('')}
    </div>
    <div class="nav">
      <button class="pill" data-a="pathPage" data-v="${page - 1}" ${page <= 0 ? 'style="visibility:hidden"' : ''}>‹ zurück</button>
      <span class="lbl" style="text-align:center">${LV.CHAPTERS[pageCh - 1]} · Level ${from} bis ${Math.min(from + 9, LV.LEVELS)}</span>
      <button class="pill" data-a="pathPage" data-v="${page + 1}" ${from + 10 > LV.LEVELS ? 'style="visibility:hidden"' : ''}>weiter ›</button>
    </div>
  </div>`;
}

function levelDialog(n, daily) {
  const { best, current } = pathProgress();
  const lv = daily ? LV.dailyLevel(today(), current) : LV.makeLevel(n);
  const t = LV.levelText(lv);
  if (!daily && n > current) {
    return `<div class="c h2">Level ${n}</div><div class="lbl" style="font-size:14px">Noch gesperrt. Schaffe zuerst Level ${current}.</div>
      <div class="card" style="text-align:center"><div class="lbl">Aufgabe</div><div style="font-weight:600">${esc(t.title)}</div><div class="lbl">${esc(t.sub)}</div></div>
      <button class="btn ghost" data-a="dlgClose">Schließen</button>`;
  }
  return `<div class="row"><div class="c h2">${daily ? 'Tages-Challenge' : 'Level ' + n}</div><span class="pill">${daily ? 'Serie ' + dailyState().streak : LV.CHAPTERS[LV.chapterOf(n) - 1]}</span></div>
    <div class="card" style="text-align:center"><div class="lbl">Aufgabe</div><div class="c" style="font-size:26px">${esc(t.title)}</div><div class="lbl">${esc(t.sub)}</div></div>
    ${!daily && best[n] ? `<div class="lbl" style="text-align:center">Bisher: <span class="stars">${stars(best[n])}</span></div>` : '<div class="lbl" style="text-align:center">Für 3 Sterne brauchst du deutlich weniger Darts als erlaubt.</div>'}
    <button class="btn main big" data-a="${daily ? 'startDaily' : 'startLevel'}" data-v="${n}">${daily ? 'Challenge starten' : 'Level starten'}</button>
    <button class="btn ghost" data-a="dlgClose">Abbrechen</button>`;
}

function levelView() {
  const g = S.train, lv = g.settings.def;
  const r = LV.evalLevel(lv, S.tThrows);
  const t = LV.levelText(lv);
  const me = S.me.id;
  const n = S.tThrows.length;
  const recent = n ? S.tThrows.slice(-((n % 3) || 3)).map((x) => ({ ...x })) : [];
  const target = LV.levelTarget(lv, r);
  let prog = '';
  if (r.need != null && lv.type !== 'score') {
    prog = r.need <= 8 ? `<div class="goal">${Array.from({ length: r.need }, (_, i) => `<i class="${i < r.hits ? grad(me) : ''}"></i>`).join('')}</div>` : `<div class="c ${cls(me)}" style="font-size:34px">${r.hits} / ${r.need}</div>`;
    if (lv.type === 'seq') prog += `<div class="lbl" style="margin-top:4px">${r.next ? 'Als Nächstes: ' + r.next : 'Geschafft'}</div>`;
  } else if (lv.type === 'score') {
    prog = `<div class="c ${cls(me)}" style="font-size:34px">${r.points}</div><div class="lbl">von ${lv.points} Punkten</div>`;
  } else {
    const co = L.checkout(r.rem, Math.min(3 - r.inTurn, r.left), true);
    prog = `<div class="c ${cls(me)}" style="font-size:34px">${r.rem}</div><div class="lbl">${co ? co.map((d) => L.label(d.s, d.m)).join(' ') : 'kein Finish möglich'}</div>`;
  }
  const dots = recent.map((x) => ({ ...x, color: col(me), seed: x.seq || 1 }));
  return `<div class="view v-train">
    <div class="row ghead"><button class="iconbtn" data-a="endTrain" aria-label="Beenden">${ICON.x}</button>
      <div class="c h2">${g.mode === 'daily' ? 'Tages-Challenge' : 'Level ' + g.settings.level}</div><button class="iconbtn" data-a="undoTrain" aria-label="Rückgängig">${ICON.undo}</button></div>
    <div class="card" style="text-align:center"><div class="c" style="font-size:clamp(20px,3.2dvh,26px)">${esc(t.title)}</div><div class="lbl">${esc(t.sub)}</div></div>
    <div class="grid2">
      <div class="card"><div class="lbl">${lv.type === 'checkout' ? 'Rest' : lv.type === 'score' ? 'Punkte' : 'Treffer'}</div>${prog}</div>
      <div class="card"><div class="lbl">Darts übrig</div><div class="c" style="font-size:34px">${r.left}</div><div class="bar"><i style="width:${(r.left / lv.darts) * 100}%"></i></div></div></div>
    <div class="card play">
      <div class="turnrow">${slots(recent)}</div>
      <div class="boardbox">${boardSVG({ dots, highlight: target })}</div>
    </div>
    ${keypad(target ? target.segment : null)}
  </div>`;
}

function trainListView() {
  if (S.trainSub !== 'ex') return pathView();
  const me = S.me.id;
  const rec = recommended();
  const { streak, last7 } = trainDays();
  const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const prevMon = new Date(monday); prevMon.setDate(prevMon.getDate() - 7);
  const mineT = (S.hist || []).filter((g) => g.mode !== 'x01' && g.players[0] === me);
  const wk = mineT.filter((g) => new Date(g.created_at) >= monday);
  const rate20 = (list) => { const t = list.filter((g) => g.mode === 'score20' && (g.settings.target || 20) === 20).flatMap((g) => g.throws); return t.length ? t.filter((x) => x.segment === 20).length / t.length : null; };
  const r1 = rate20(wk), r0 = rate20(mineT.filter((g) => { const d = new Date(g.created_at); return d >= prevMon && d < monday; }));
  const run = S.running.find((g) => g.mode !== 'x01' && !isLevel(g.mode));
  const avg = L.x01Stats(S.hist || [], me).avg;
  return `<div class="view v-tlist">
    <div class="row"><div class="c h1">Training</div><span class="pill">${avg != null && avg >= 45 ? 'Fortgeschritten' : 'Einsteiger'}</span></div>
    ${trainSubTabs()}
    ${run ? `<button class="hero ${grad(me)} tap" data-a="resumeTrain" data-v="${run.id}"><div><div class="hl">Angefangen</div><div class="c" style="font-size:28px">${trainName(run)}</div><div style="font-size:13px">Weitermachen, wo du aufgehört hast</div></div><div class="c" style="font-size:40px">▶</div></button>`
      : `<button class="hero ${grad(me)} tap" data-a="trainDlg" data-v="${rec}"><div><div class="hl">Empfohlen für heute</div><div class="c" style="font-size:28px">${rec === 'score20' ? 'Scoring auf die 20' : L.TRAININGS[rec].name}</div>
        <div style="font-size:13px">${streak ? `${streak} ${streak === 1 ? 'Tag' : 'Tage'} in Folge trainiert` : 'Starte heute deine Serie'}</div>
        <div class="streak">${last7.map((x) => `<i class="${x ? 'on' : ''}"></i>`).join('')}</div></div><div class="c" style="font-size:40px">▶</div></button>`}
    <div class="tiles">${Object.keys(L.TRAININGS).map((k) => trainTile(k)).join('')}</div>
    <div class="card row"><div><div class="lbl">Diese Woche</div><div class="c" style="font-size:24px">${wk.length} ${wk.length === 1 ? 'Training' : 'Trainings'}</div><div class="lbl">${wk.reduce((a, g) => a + g.throws.length, 0)} Darts</div></div>
      <div style="text-align:right"><div class="lbl">Treffer 20</div><div class="c ${cls(me)}" style="font-size:24px">${pct(r1)}${r1 != null && r0 != null ? ` <span class="${r1 >= r0 ? 'up' : 'down'}" style="font-size:14px">${r1 >= r0 ? '▲' : '▼'} ${Math.round(Math.abs(r1 - r0) * 100)}</span>` : ''}</div></div></div>
  </div>`;
}

function trainDialog(k) {
  const t = L.TRAININGS[k];
  if (!S.trainOpt || S.pickTrain !== k) { S.pickTrain = k; S.trainOpt = { ...(trainResult(k).settings || TRAIN_DEFAULTS[k]) }; }
  const seg = (key, list) => `<div class="seg">${list.map(([v, n]) => `<button class="${S.trainOpt[key] === v ? 'on' : ''}" data-a="topt" data-k="${key}" data-v="${v}">${n}</button>`).join('')}</div>`;
  return `<div class="row"><div class="c h2">${t.name}</div><span class="pill">${t.level}</span></div>
    <div style="font-size:14px;color:var(--mut)">${t.info}</div>
    ${k === 'score20' ? '<div class="lbl">Ziel</div>' + seg('target', [[20, '20'], [19, '19'], [25, 'Bull']]) : ''}
    ${k === 'c121' ? '<div class="lbl">Darts pro Versuch</div>' + seg('darts', [[12, '12'], [9, '9'], [6, '6']]) : ''}
    <div class="lbl">Bestwert ${trainBest(k)} · ${trainResult(k).text}</div>
    <button class="btn main big" data-a="startTrain">Training starten</button>
    <button class="btn ghost" data-a="dlgClose">Abbrechen</button>`;
}

function trainView() {
  if (isLevel(S.train.mode)) return levelView();
  const g = S.train;
  const r = replay(g.mode, S.tThrows, g.settings);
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
    info = `<div class="card"><div class="row"><span class="lbl">Aufnahme ${r.round} von ${r.rounds} · Ziel ${tName(r.target)}</span><span class="c t" style="font-size:24px">${r.points} Pkt.</span></div><div class="bar"><i style="width:${Math.round(r.progress * 100)}%"></i></div></div>
      <div class="grid2"><div class="card"><div class="lbl">Treffer ${tName(r.target)}</div><div class="c" style="font-size:26px">${pct(r.rate)}</div></div><div class="card"><div class="lbl">${topName(r.target)}</div><div class="c" style="font-size:26px">${pct(r.trebleRate)}</div></div></div>`;
  } else if (g.mode === 'c121') {
    const co = L.checkout(r.rem, Math.min(3 - r.inTurn, r.dartsLeft), true);
    info = `<div class="grid2"><div class="card"><div class="lbl">Ziel ${r.target} · Rest</div><div class="c t" style="font-size:40px">${r.rem}</div><div class="lbl">${co ? co.map((d) => L.label(d.s, d.m)).join(' ') : 'Kein Finish'}</div></div>
      <div class="card"><div class="lbl">Darts übrig</div><div class="c" style="font-size:40px">${r.dartsLeft}</div><div class="lbl">Geschafft ${r.success} von ${r.attempts}</div></div></div>`;
  }
  return `<div class="view v-train">
    <div class="row ghead"><button class="iconbtn" data-a="endTrain" aria-label="Training beenden">${ICON.x}</button>
      <div class="c h2">${t.name}</div><button class="iconbtn" data-a="undoTrain" aria-label="Rückgängig">${ICON.undo}</button></div>
    ${info}
    <div class="card play">
      <div class="turnrow">${slots(recent)}</div>
      <div class="boardbox">${heat}</div>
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

function mySets() { return (S.sets || []).filter((x) => x.owner === S.me.id); }

function statsView() {
  const tabs = [['overview', 'Übersicht'], ['heat', 'Heatmap'], ['trend', 'Verlauf'], ['duel', 'Duell']];
  const sets = mySets();
  if (S.setFilter && !sets.some((x) => x.id === S.setFilter)) S.setFilter = null;
  let body = '<div class="empty">Lade Statistik…</div>';
  if (S.hist) {
    const days = S.range === '30' ? 30 : 0;
    const games = filterRange(S.hist, days);
    if (S.statTab === 'overview') body = statOverview(games, days);
    else if (S.statTab === 'heat') body = statHeat(games);
    else if (S.statTab === 'trend') body = statTrend(games);
    else body = statDuel(games);
  }
  const setBar = sets.length && S.statTab !== 'duel' ? `<div class="pills setbar"><button class="pill ${!S.setFilter ? 'on' : ''}" data-a="setFilter" data-v="">Alle</button>${sets.map((x) => `<button class="pill ${S.setFilter === x.id ? 'on' : ''}" data-a="setFilter" data-v="${x.id}">${esc(x.name.split(' ')[0])}${x.weight ? ' ' + fmt(Number(x.weight), 0) + ' g' : ''}</button>`).join('')}</div>` : '';
  return `<div class="view v-stats">
    <div class="row"><div class="c h1">Statistik</div><div class="pills">
      <button class="pill ${S.range === '30' ? 'on' : ''}" data-a="range" data-v="30">30 Tage</button>
      <button class="pill ${S.range === 'all' ? 'on' : ''}" data-a="range" data-v="all">Gesamt</button></div></div>
    <div class="sub">${tabs.map(([k, n]) => `<button class="${S.statTab === k ? 'on' : ''}" data-a="stab" data-v="${k}">${n}</button>`).join('')}</div>
    ${setBar}
    ${body}
  </div>`;
}

// Ein Training zählt für das Set, mit dem sein erster Dart geworfen wurde
const gameSet = (g) => g.throws.find((t) => t.player_id === S.me.id)?.set_id || null;

function trainingOf(games, mode, me = S.me.id, setId = me === S.me.id ? S.setFilter : null) {
  return games.filter((g) => g.mode === mode && g.players[0] === me && (!setId || gameSet(g) === setId));
}

const arrow = (a, b, d = 1, mul = 1) => (a == null || b == null ? '' : `<div class="${a >= b ? 'up' : 'down'}" style="font-size:12px">${a >= b ? '▲' : '▼'} ${fmt(Math.abs(a - b) * mul, d)}</div>`);

function statOverview(games, days) {
  const me = S.me.id, sf = S.setFilter;
  const s = L.x01Stats(games, me, sf);
  const prev = days ? L.x01Stats(filterRange(S.hist, days, days), me, sf) : null;
  const k = (lbl, val, sub) => `<div class="card"><div class="lbl">${lbl}</div><div class="c">${val}</div>${sub || '<div class="lbl">&nbsp;</div>'}</div>`;
  const ts = s.turnScores;
  const bands = [['0–39', 0, 39], ['40–59', 40, 59], ['60–99', 60, 99], ['100+', 100, 139], ['140+', 140, 179], ['180', 180, 180]];
  const cnt = bands.map(([, lo, hi]) => ts.filter((x) => x >= lo && x <= hi).length);
  const max = Math.max(1, ...cnt);
  return `<div class="k6">
      ${k('3-Dart-Ø', fmt(s.avg), arrow(s.avg, prev?.avg))}
      ${k('Erste 9 Ø', fmt(s.first9), arrow(s.first9, prev?.first9))}
      ${k('Checkout', pct(s.checkoutRate), arrow(s.checkoutRate, prev?.checkoutRate, 0, 100))}
      ${k('Höchster CO', s.bestCheckout ?? '–', s.bestRoute ? `<div class="lbl">${s.bestRoute.join(' ')}</div>` : '')}
      ${k('Beste Aufnahme', s.bestTurn ? s.bestTurn.sc : '–', s.bestTurn ? `<div class="lbl">${s.bestTurn.darts.join(' ')}</div>` : '')}
      ${k('Spiele · Siege', `${s.played} · ${s.won}`, s.played ? `<div class="lbl">${Math.round((s.won / s.played) * 100)} %</div>` : '')}
    </div>
    <div class="card grow dist"><div class="lbl">Aufnahmen-Verteilung${ts.length ? ` · ${ts.length} Aufnahmen` : ''}</div>
      ${ts.length ? bands.map(([n], i) => `<div class="dr"><span>${n}</span><div class="bar"><i style="width:${(cnt[i] / max) * 100}%"></i></div><b>${cnt[i]}</b></div>`).join('') : '<div class="empty">Spiel ein paar Runden 501, dann siehst du hier, wie sich deine Aufnahmen verteilen.</div>'}
    </div>
    <div class="tv"><div class="card"><div class="c ${cls(me)}">${s.count(100)}</div><div class="lbl">100er</div></div><div class="card"><div class="c ${cls(me)}">${s.count(140)}</div><div class="lbl">140er</div></div><div class="card"><div class="c ${cls(me)}">${s.count(180)}</div><div class="lbl">180er</div></div></div>`;
}

function heatThrows(games, pid, target) {
  const sf = pid === S.me.id ? S.setFilter : null;
  if (target === 'all') return games.flatMap((g) => g.throws.filter((t) => t.player_id === pid && (!sf || t.set_id === sf)));
  if (target === 'd') return trainingOf(games, 'doubles', pid).flatMap((g) => g.throws);
  return trainingOf(games, 'score20', pid).filter((g) => String(g.settings.target || 20) === target).flatMap((g) => g.throws);
}

// Beim Bull: in welche Richtung die Darts danebengehen (oben, unten, links, rechts)
function bullSpread(th) {
  const off = th.filter((x) => x.segment && x.segment !== 25);
  if (off.length < 10) return '<div class="lbl">Wirf noch ein paar Darts, dann zeigt sich hier eine Richtung.</div>';
  const dir = { oben: 0, rechts: 0, unten: 0, links: 0 };
  off.forEach((x) => { const i = L.BOARD_ORDER.indexOf(x.segment); const a = i * 18; dir[a < 45 || a >= 315 ? 'oben' : a < 135 ? 'rechts' : a < 225 ? 'unten' : 'links']++; });
  const top = Object.entries(dir).sort((a, b) => b[1] - a[1]);
  const p = (v) => Math.round((v / off.length) * 100) + ' %';
  return `<div class="k4">${Object.entries(dir).map(([k, v]) => `<div><div class="c" style="font-size:22px">${p(v)}</div><div class="lbl">${k}</div></div>`).join('')}</div>
    <div class="lbl" style="margin-top:4px">${top[0][1] / off.length > 0.35 ? `Du landest am häufigsten ${top[0][0]} vom Bull.` : 'Deine Darts verteilen sich gleichmäßig ums Bull.'}</div>`;
}

// Nachbarfelder links und rechts, so wie man sie auf der Scheibe sieht
const NEIGH = { 20: [5, 1], 19: [7, 3] };

function statHeat(games) {
  const me = S.me.id;
  const th = heatThrows(games, me, S.heatTarget);
  const opts = [['20', '20'], ['19', '19'], ['25', 'Bull'], ['d', 'Doppel'], ['all', 'Alle']];
  const n = th.length;
  const share = (f) => (n ? th.filter(f).length / n : null);
  let info = '';
  if (S.heatTarget === '20' || S.heatTarget === '19') {
    const t = Number(S.heatTarget), [l, r] = NEIGH[t];
    const hit = share((x) => x.segment === t), tr = share((x) => x.segment === t && x.mult === 3);
    const sl = share((x) => x.segment === l), sr = share((x) => x.segment === r);
    const hint = n < 15 ? 'Wirf noch ein paar Darts, dann wird die Streuung aussagekräftig.' : sl - sr > 0.05 ? 'Du ziehst eher nach links.' : sr - sl > 0.05 ? 'Du ziehst eher nach rechts.' : 'Deine Streuung ist ausgeglichen.';
    info = `<div class="grid2">
        <div class="card"><div class="lbl">Treffer ${t}</div><div class="c ${cls(me)}" style="font-size:30px">${pct(hit)}</div><div class="bar"><i style="width:${(hit || 0) * 100}%"></i></div></div>
        <div class="card"><div class="lbl">Triple ${t}</div><div class="c" style="font-size:30px">${pct(tr)}</div><div class="bar"><i style="width:${(tr || 0) * 100}%"></i></div></div></div>
      <div class="card"><div class="lbl" style="margin-bottom:6px">Wo deine Darts auf die ${t} landen</div>
        <div class="nb">
          <div class="nbc"><div class="nbn">${l}</div><div class="c">${pct(sl)}</div><div class="lbl">links</div></div>
          <div class="nbc tgt" style="border-color:${col(me)}"><div class="nbn">${t}</div><div class="c ${cls(me)}">${pct(hit)}</div><div class="lbl">Ziel</div></div>
          <div class="nbc"><div class="nbn">${r}</div><div class="c">${pct(sr)}</div><div class="lbl">rechts</div></div>
        </div>
        <div class="row" style="margin-top:6px"><span class="lbl">Woanders: ${pct(n ? 1 - (hit || 0) - (sl || 0) - (sr || 0) : null)}</span><span class="lbl">${hint}</span></div></div>`;
  } else if (S.heatTarget === '25') {
    const hit = share((x) => x.segment === 25), eye = share((x) => x.segment === 25 && x.mult === 2);
    info = `<div class="grid2">
        <div class="card"><div class="lbl">Treffer Bull</div><div class="c ${cls(me)}" style="font-size:30px">${pct(hit)}</div><div class="bar"><i style="width:${(hit || 0) * 100}%"></i></div></div>
        <div class="card"><div class="lbl">Bullseye</div><div class="c" style="font-size:30px">${pct(eye)}</div><div class="bar"><i style="width:${(eye || 0) * 100}%"></i></div></div></div>
      <div class="card"><div class="lbl" style="margin-bottom:4px">Wohin die Darts sonst gehen</div>${bullSpread(th)}</div>`;
  } else if (S.heatTarget === 'd') {
    const runs = trainingOf(games, 'doubles', me).map((g) => replay('doubles', g.throws));
    const hits = runs.reduce((a, r) => a + r.hits, 0), darts = runs.reduce((a, r) => a + r.darts, 0);
    const byD = {}; th.filter((x) => x.mult === 2).forEach((x) => (byD[x.segment] = (byD[x.segment] || 0) + 1));
    const bestD = Object.entries(byD).sort((a, b) => b[1] - a[1])[0];
    info = `<div class="grid2">
      <div class="card"><div class="lbl">Doppel-Treffer</div><div class="c ${cls(me)}" style="font-size:30px">${pct(darts ? hits / darts : null)}</div><div class="bar"><i style="width:${darts ? (hits / darts) * 100 : 0}%"></i></div></div>
      <div class="card"><div class="lbl">Darts pro Doppel</div><div class="c" style="font-size:30px">${hits ? fmt(darts / hits) : '–'}</div><div class="lbl">Lieblingsdoppel ${bestD ? (bestD[0] === '25' ? 'Bull' : 'D' + bestD[0]) : '–'}</div></div></div>`;
  } else {
    info = `<div class="grid2">
      <div class="card"><div class="lbl">Darts</div><div class="c" style="font-size:30px">${n}</div><div class="lbl">Miss ${pct(share((x) => !x.segment))}</div></div>
      <div class="card"><div class="lbl">Triple · Double</div><div class="c" style="font-size:30px">${pct(share((x) => x.mult === 3))}</div><div class="lbl">Double ${pct(share((x) => x.mult === 2))}</div></div></div>`;
  }
  return `<div class="row"><span class="lbl">Ziel</span><div class="pills">${opts.map(([v, t]) => `<button class="pill ${S.heatTarget === v ? 'on' : ''}" data-a="heat" data-v="${v}">${t}</button>`).join('')}</div></div>
    <div class="card grow boardbox" style="padding:6px">${n ? heatSVG(L.heatCounts(th), col(me)) : '<div class="empty">Noch keine Würfe für dieses Ziel. Die Daten kommen aus dem Scoring- bzw. Doppel-Training.</div>'}</div>
    ${info}`;
}

// Trend als Steigung einer Ausgleichsgeraden
function slope(v) {
  const n = v.length; if (n < 2) return null;
  const mx = (n - 1) / 2, my = v.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0; v.forEach((y, x) => { num += (x - mx) * (y - my); den += (x - mx) ** 2; });
  return num / den;
}

function recentList() {
  const me = S.me.id;
  const list = [...(S.hist || [])].filter((g) => g.status === 'finished' && g.throws.length).slice(-5).reverse();
  const day = (d) => { const x = new Date(d), t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1);
    return x.toDateString() === t.toDateString() ? 'Heute' : x.toDateString() === y.toDateString() ? 'Gestern' : x.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' }); };
  return list.map((g) => {
    if (g.mode === 'x01') {
      const lu = lineup(g), keys = lu.map((p) => p.key);
      const st = L.replayX01(g.throws, keys, g.settings);
      const s = L.x01Stats([g], me);
      const others = lu.filter((p) => p.key !== me).map((p) => p.name);
      return `<div class="row"><span>${day(g.created_at)} · ${others.length ? (others.length === 1 ? 'gegen ' : 'mit ') + esc(others.join(', ')) : '501 allein'}</span>
        <span>${others.length ? (st.winner === me ? `<b class="${cls(me)}">Sieg</b>` : '<b class="down">Niederlage</b>') + ' · ' : ''}Ø ${fmt(s.avg)}</span></div>`;
    }
    const r = replay(g.mode, g.throws, g.settings);
    const res = isLevel(g.mode) ? (r.passed ? stars(r.stars) : 'nicht geschafft') : g.mode === 'score20' ? `${r.points} Pkt.` : g.mode === 'c121' ? `${r.success} von ${r.attempts}` : r.done ? `${r.darts} Darts` : pct(r.rate);
    return `<div class="row"><span>${day(g.created_at)} · ${trainName(g)}</span><span>${res}</span></div>`;
  }).join('') || '<div class="empty">Noch nichts gespielt.</div>';
}

function statTrend(games) {
  const me = S.me.id;
  const opts = [['avg', '3-Dart-Ø'], ['co', 'Checkout %'], ['atc', 'Around the Clock'], ['score', 'Scoring']];
  let vals = [], title = '', labels = [], better = 'high', unit = (v) => fmt(v);
  if (S.trend === 'avg') {
    const pg = L.x01Stats(games, me, S.setFilter).perGame.slice(-15);
    vals = pg.map((x) => x.avg); title = 'Ø pro Spiel'; labels = pg.map((x) => x.date);
  } else if (S.trend === 'co') {
    const w = L.x01Stats(games, me, S.setFilter).weeks.filter((x) => x.co != null).slice(-12);
    vals = w.map((x) => x.co * 100); title = 'Checkout-Quote pro Woche'; labels = w.map((x) => x.week); unit = (v) => Math.round(v) + ' %';
  } else if (S.trend === 'atc') {
    const r = trainingOf(games, 'atc').map((g) => ({ g, r: replay('atc', g.throws) })).filter((x) => x.r.done).slice(-15);
    vals = r.map((x) => x.r.darts); title = 'Darts bis zum Bull'; labels = r.map((x) => x.g.created_at); better = 'low'; unit = (v) => Math.round(v);
  } else {
    const r = trainingOf(games, 'score20').map((g) => ({ g, r: replay('score20', g.throws, g.settings) })).filter((x) => x.r.done).slice(-15);
    vals = r.map((x) => x.r.points); title = 'Punkte pro Scoring-Training'; labels = r.map((x) => x.g.created_at); unit = (v) => Math.round(v);
  }
  const lbl = (x) => (!x ? '' : x.includes('-W') ? 'KW ' + x.slice(6) : new Date(x).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' }));
  const sl = slope(vals);
  const good = sl == null ? null : better === 'high' ? sl >= 0 : sl <= 0;
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  const hi = vals.length ? (better === 'high' ? Math.max(...vals) : Math.min(...vals)) : null;
  const lo = vals.length ? (better === 'high' ? Math.min(...vals) : Math.max(...vals)) : null;
  return `<div class="pills">${opts.map(([v, n]) => `<button class="pill ${S.trend === v ? 'on' : ''}" data-a="trend" data-v="${v}">${n}</button>`).join('')}</div>
    <div class="card"><div class="row"><span class="lbl">${title}</span>${sl != null ? `<span class="${good ? 'up' : 'down'}" style="font-size:13px;font-weight:600">${sl >= 0 ? '▲' : '▼'} ${S.trend === 'co' ? Math.round(Math.abs(sl)) + ' %' : fmt(Math.abs(sl))} pro ${S.trend === 'co' ? 'Woche' : 'Mal'}</span>` : ''}</div>
      ${lineSVG([{ values: vals, color: col(me) }], [lbl(labels[0]), lbl(labels[labels.length - 1])])}</div>
    <div class="k3">
      <div class="card"><div class="lbl">Bestwert</div><div class="c">${hi == null ? '–' : unit(hi)}</div></div>
      <div class="card"><div class="lbl">Durchschnitt</div><div class="c">${avg == null ? '–' : unit(avg)}</div></div>
      <div class="card"><div class="lbl">Schlechtester</div><div class="c">${lo == null ? '–' : unit(lo)}</div></div></div>
    <div class="card grow recent"><div class="lbl" style="margin-bottom:2px">Letzte Spiele und Trainings</div>${recentList()}</div>`;
}

function statDuel(games) {
  const opp = opponent();
  if (!opp) return '<div class="empty">Sobald ein zweiter Spieler registriert ist, siehst du hier euer Duell.</div>';
  const me = S.me.id;
  const shared = games.filter((g) => { const k = L.lineupKeys(g); return g.mode === 'x01' && k.length === 2 && k.includes(me) && k.includes(opp.id); });
  const fin = shared.filter((g) => g.status === 'finished').map((g) => ({ g, w: L.replayX01(g.throws, L.lineupKeys(g), g.settings).winner }));
  const wMe = fin.filter((x) => x.w === me).length, wOp = fin.filter((x) => x.w === opp.id).length;
  const last5 = fin.slice(-5);
  let streak = 0; const lastW = fin.length ? fin[fin.length - 1].w : null;
  for (let i = fin.length - 1; i >= 0 && fin[i].w === lastW; i--) streak++;
  const a = L.x01Stats(shared, me), b = L.x01Stats(shared, opp.id);
  const rows = [
    ['3-Dart-Ø', a.avg, b.avg, (v) => fmt(v)], ['Erste 9 Ø', a.first9, b.first9, (v) => fmt(v)],
    ['Checkout', a.checkoutRate, b.checkoutRate, pct], ['Höchster CO', a.bestCheckout, b.bestCheckout, (v) => v ?? '–'],
    ['Beste Aufnahme', a.bestTurn?.sc, b.bestTurn?.sc, (v) => v ?? '–'], ['100+ Aufnahmen', a.count(100), b.count(100), (v) => v],
  ];
  const thr = (pid) => shared.flatMap((g) => g.throws.filter((t) => t.player_id === pid));
  const cell = (v, o, pid, right, f) => { const win = v != null && (o == null || v > o); return `<span class="n ${win ? cls(pid) + ' w' : ''}" style="${right ? 'text-align:right;' : ''}${win ? `background:color-mix(in srgb,${col(pid)} 14%,transparent)` : ''}">${v == null ? '–' : f(v)}</span>`; };
  return `<div class="score" style="text-align:center">
      <div class="${grad(me)}"><div style="font-size:12px;font-weight:600">${esc(S.me.name.toUpperCase())}</div><div class="c" style="font-size:40px">${wMe}</div></div>
      <div class="${grad(opp.id)}"><div style="font-size:12px;font-weight:600">${esc(opp.name.toUpperCase())}</div><div class="c" style="font-size:40px">${wOp}</div></div></div>
    <div class="card row"><div><div class="lbl">Letzte ${last5.length || 5}</div><div class="dots">${last5.length ? last5.map((x) => `<i class="${grad(x.w)}"></i>`).join('') : '<span class="lbl">noch keine Spiele</span>'}</div></div>
      <div style="text-align:right"><div class="lbl">Serie</div><div class="c ${lastW ? cls(lastW) : ''}" style="font-size:22px">${lastW ? `${esc(nameOf(lastW))} ${streak} ${streak === 1 ? 'Sieg' : 'Siege'}` : '–'}</div></div></div>
    <div class="card cmp">${rows.map(([n, x, y, f]) => cell(x, y, me, false, f) + `<span class="l">${n}</span>` + cell(y, x, opp.id, true, f)).join('')}</div>
    <div class="duelheat">
      <div class="card">${heatSVG(L.heatCounts(thr(me)), col(me))}</div>
      <div class="card">${heatSVG(L.heatCounts(thr(opp.id)), col(opp.id))}</div></div>`;
}

/* ---------------- Dialoge ---------------- */

function dialogView() {
  const d = S.dlg;
  return `<div class="ov"><div class="dlg">${d.html}</div></div>`;
}

function resultDialog() {
  const g = S.game;
  const lu = lineup(g);
  const st = L.replayX01(S.gThrows, lu.map((p) => p.key), g.settings);
  const s = (p) => L.x01Stats([{ ...g, created_at: g.created_at, throws: S.gThrows }], p);
  const w = who(g, st.winner);
  return `<div class="c h1 ${cTxt(w.color)}">${esc(w.name)} gewinnt</div>
    ${lu.map((p) => { const x = s(p.key); return `<div class="row"><span>${esc(p.name)}</span><span class="mut">Ø ${fmt(x.avg)} · ${x.darts} Darts</span></div>`; }).join('')}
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
  const st = L.replayX01(S.gThrows, L.lineupKeys(g), g.settings);
  if (st.finished && !S.dlg) {
    S.dlg = { html: resultDialog() };
    if (g.status !== 'finished') {
      g.status = 'finished';
      // winner verweist auf Profile, Gäste bleiben deshalb leer; der Sieger ergibt sich aus den Würfen
      const reg = g.players.includes(st.winner) ? st.winner : null;
      db.updateGame(g.id, { status: 'finished', winner: reg, finished_at: new Date().toISOString() }).catch(() => {});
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
  const st = L.replayX01(S.gThrows, L.lineupKeys(g), g.settings);
  if (st.finished) return;
  const t = addDart(S.gThrows, g, segment);
  if (!t) return;
  const isReg = g.players.includes(st.current);
  t.player_id = isReg ? st.current : null;
  t.set_id = isReg ? activeSet(st.current) : null;
  t.guest = isReg ? null : st.current;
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
  const r = replay(g.mode, S.tThrows, g.settings);
  if (r.done) return;
  const t = addDart(S.tThrows, g, segment);
  if (!t) return;
  t.player_id = S.me.id;
  t.set_id = activeSet(S.me.id);
  t.turn = Math.floor(S.tThrows.length / 3);
  t.dart = (S.tThrows.length % 3) + 1;
  t.bust = false;
  S.tThrows = [...S.tThrows, { ...t, id: null }];
  const r2 = replay(g.mode, S.tThrows, g.settings);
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
  S.running = S.running.filter((x) => x.id !== g.id);
  // Ergebnis sofort in den Verlauf übernehmen, damit Pfad und Statistik stimmen
  if (S.hist) S.hist = [...S.hist.filter((x) => x.id !== g.id), { ...g, status: 'finished', throws: S.tThrows.map((x) => ({ ...x, player_id: S.me.id })) }];
  if (isLevel(g.mode)) {
    const daily = g.mode === 'daily';
    const head = r.passed ? `<div class="c h1 ${cls(S.me.id)}">${daily ? 'Challenge geschafft' : 'Level ' + g.settings.level + ' geschafft'}</div><div class="stars big">${stars(r.stars)}</div>`
      : `<div class="c h1">Nicht geschafft</div><div class="lbl" style="font-size:14px">${esc(LV.levelText(g.settings.def).title)}. Probier es gleich nochmal.</div>`;
    const btns = r.passed && !daily && g.settings.level < LV.LEVELS ? `<button class="btn main big" data-a="levelNext">Nächstes Level</button><button class="btn" data-a="trainAgain">Nochmal für mehr Sterne</button>`
      : `<button class="btn main big" data-a="trainAgain">Nochmal</button>`;
    S.dlg = { html: head + btns + '<button class="btn ghost" data-a="closeTrain">Zum Pfad</button>' };
    return;
  }
  let lines = '';
  if (g.mode === 'atc' || g.mode === 'doubles') lines = `<div class="row"><span>Darts</span><b>${r.darts}</b></div><div class="row"><span>Trefferquote</span><b>${pct(r.rate)}</b></div>`;
  if (g.mode === 'score20') lines = `<div class="row"><span>Punkte</span><b>${r.points}</b></div><div class="row"><span>Ø pro Aufnahme</span><b>${fmt(r.points / r.rounds)}</b></div><div class="row"><span>Treffer ${tName(r.target)}</span><b>${pct(r.rate)}</b></div><div class="row"><span>${topName(r.target)}</span><b>${pct(r.trebleRate)}</b></div>`;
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
  async logout() { closeGame(); S.train = null; S.profileOpen = false; S.setup.lineup = null; await db.signOut(); },
  async tab(v) {
    S.tab = v;
    if (v === 'stats' && !S.hist) loadHist();
    if (v === 'start' || v === 'play' || v === 'train') refreshHome().then(render).catch(() => {});
    render();
  },
  set(v, el) {
    const k = el.dataset.k;
    S.setup[k] = k === 'out' ? v : Number(v);
    render();
  },
  startGame() {
    if (S.busy) return;
    const s = S.setup;
    const lu = s.lineup.map((p) => ({ ...p }));
    startGame({ start: s.start, out: s.out, legs: s.legs, lineup: lu }, lu.filter((p) => p.id).map((p) => p.id));
  },
  pAdd(v) {
    const p = S.profiles.find((x) => x.id === v);
    if (p && S.setup.lineup.length < 6) S.setup.lineup.push({ key: p.id, id: p.id, name: p.name, color: p.color || 'teal' });
    render();
  },
  pMenu(v) {
    const i = Number(v), p = S.setup.lineup[i];
    S.dlg = { html: `<div class="row"><span class="dot ${cGrad(p.color)}"></span><div class="c h2" style="flex:1">${esc(p.name)}</div><span class="lbl">Platz ${i + 1}</span></div>
      ${i > 0 ? `<button class="btn" data-a="pUp" data-v="${i}">Einen Platz nach vorne</button><button class="btn" data-a="pFirst" data-v="${i}">Fängt an</button>` : '<div class="lbl">Fängt an.</div>'}
      ${p.key !== S.me.id ? `<button class="btn ghost" style="color:var(--warn)" data-a="pDel" data-v="${i}">Aus dem Spiel nehmen</button>` : ''}
      <button class="btn ghost" data-a="dlgClose">Fertig</button>` };
    render();
  },
  pFirst(v) { const l = S.setup.lineup; const [p] = l.splice(Number(v), 1); l.unshift(p); S.dlg = null; render(); },
  quickRematch() {
    if (S.busy || !S.last) return;
    const lu = [...lineup(S.last)]; lu.push(lu.shift());
    startGame({ ...S.last.settings, lineup: lu }, S.last.players);
  },
  pDel(v) { S.setup.lineup.splice(Number(v), 1); S.dlg = null; render(); },
  pUp(v) { const i = Number(v), l = S.setup.lineup; [l[i - 1], l[i]] = [l[i], l[i - 1]]; S.dlg = null; render(); },
  guestDlg() { S.dlg = { html: guestDialog() }; render(); setTimeout(() => document.getElementById('gname')?.focus(), 50); },
  guestColor(v) { const n = document.getElementById('gname')?.value || ''; S.guestColor = v; S.dlg = { html: guestDialog() }; render(); const el = document.getElementById('gname'); if (el) el.value = n; },
  guestAdd() {
    const n = document.getElementById('gname').value.trim();
    if (!n) { document.getElementById('gerr').textContent = 'Bitte einen Namen eingeben.'; return; }
    const l = S.setup.lineup;
    let i = 1; while (l.some((p) => p.key === 'g' + i)) i++;
    l.push({ key: 'g' + i, name: n.slice(0, 20), color: S.guestColor });
    S.dlg = null; render();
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
    // Revanche: Reihenfolge einmal weiterschieben, damit der Nächste beginnt
    const lu = [...lineup(g)]; lu.push(lu.shift());
    startGame({ ...g.settings, lineup: lu }, g.players);
  },
  closeGame() { closeGame(); S.tab = 'start'; refreshHome().then(render); render(); },
  profile() { S.profileOpen = true; render(); },
  profileClose() { S.profileOpen = false; render(); },
  async myColor(v) {
    S.me.color = v; const p = S.profiles.find((x) => x.id === S.me.id); if (p) p.color = v;
    if (S.setup.lineup) S.setup.lineup.forEach((x) => { if (x.key === S.me.id) x.color = v; });
    render();
    await db.updateProfile(S.me.id, { color: v }).catch(() => flash('Farbe nicht gespeichert'));
  },
  async setActive(v) {
    const val = S.me.active_set === v ? null : v;
    S.me.active_set = val; const p = S.profiles.find((x) => x.id === S.me.id); if (p) p.active_set = val;
    render();
    await db.updateProfile(S.me.id, { active_set: val }).catch(() => flash('Nicht gespeichert'));
  },
  setDlg() {
    S.dlg = { html: `<div class="c h2">Dart-Set hinzufügen</div>
      <div class="field"><label class="lbl" for="sname">Name</label><input id="sname" maxlength="40" placeholder="Türkis Steel"></div>
      <div class="field"><label class="lbl" for="sw">Gewicht in Gramm</label><input id="sw" type="number" inputmode="decimal" min="10" max="50" step="0.5" placeholder="22"></div>
      <div class="err" id="serr"></div>
      <button class="btn main" data-a="setAdd">Speichern</button><button class="btn ghost" data-a="dlgClose">Abbrechen</button>` };
    render(); setTimeout(() => document.getElementById('sname')?.focus(), 50);
  },
  async setAdd() {
    const n = document.getElementById('sname').value.trim();
    const w = parseFloat(String(document.getElementById('sw').value).replace(',', '.'));
    if (!n) { document.getElementById('serr').textContent = 'Bitte einen Namen eingeben.'; return; }
    if (!Number.isNaN(w) && (w < 10 || w > 50)) { document.getElementById('serr').textContent = 'Gewicht zwischen 10 und 50 g.'; return; }
    try {
      const x = await db.createSet(n, Number.isNaN(w) ? null : w);
      S.sets = [...(S.sets || []), x];
      S.dlg = null;
      if (!S.me.active_set) await actions.setActive(x.id); else render();
    } catch (e) { document.getElementById('serr').textContent = 'Speichern fehlgeschlagen.'; }
  },
  setDel(v) {
    S.dlg = { html: `<div class="c h2">Set entfernen?</div><div class="lbl">Bisherige Würfe bleiben in der Statistik, das Set wird nur ausgeblendet.</div>
      <button class="btn" data-a="setDelYes" data-v="${v}">Entfernen</button><button class="btn ghost" data-a="dlgClose">Abbrechen</button>` };
    render();
  },
  async setDelYes(v) {
    S.dlg = null;
    if (S.me.active_set === v) await actions.setActive(v);
    S.sets = (S.sets || []).filter((x) => x.id !== v); render();
    await db.archiveSet(v).catch(() => flash('Nicht entfernt'));
  },
  trainSub(v) { S.trainSub = v; S.pathPage = null; render(); },
  pathPage(v) { S.pathPage = Math.max(0, Math.min(49, Number(v))); render(); },
  levelDlg(v) { S.dlg = { html: levelDialog(Number(v), false) }; render(); },
  dailyDlg() { S.dlg = { html: levelDialog(0, true) }; render(); },
  startLevel(v) { if (S.busy) return; const n = Number(v); S.dlg = null; S.tab = 'train'; startTrain('level', { level: n, def: LV.makeLevel(n) }); },
  startDaily() { if (S.busy) return; S.dlg = null; S.tab = 'train'; startTrain('daily', { daily: today(), def: LV.dailyLevel(today(), pathProgress().current) }); },
  levelNext() { const n = S.train.settings.level + 1; S.train = null; S.pathPage = null; startTrain('level', { level: n, def: LV.makeLevel(n) }); },
  quickTrain(v) {
    if (S.busy) return;
    const r = trainResult(v);
    S.tab = 'train'; S.pickTrain = v;
    startTrain(v, { ...(r.settings || TRAIN_DEFAULTS[v]) });
  },
  pickTrain(v) { S.tab = 'train'; actions.trainDlg(v); },
  topt(v, el) { S.trainOpt[el.dataset.k] = Number(v); S.dlg = { html: trainDialog(S.pickTrain) }; render(); },
  trainDlg(v) { S.pickTrain = null; S.dlg = { html: trainDialog(v) }; render(); },
  startTrain() { if (!S.busy) { S.tab = 'train'; S.dlg = null; startTrain(S.pickTrain, { ...S.trainOpt }); } },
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
    const r = replay(g.mode, S.tThrows, g.settings);
    if (g.mode === 'c121' && r.attempts > 0) { finishTrain(r); return render(); }
    S.dlg = { html: `<div class="c h2">Training beenden?</div><div class="lbl">Nicht abgeschlossene Runden zählen nicht in den Verlauf, die Würfe aber in die Heatmap.</div>
      <button class="btn" data-a="dlgClose">Weiter trainieren</button><button class="btn ghost" data-a="quitTrain">Beenden</button>` };
    render();
  },
  async quitTrain() {
    const g = S.train;
    queue = queue.then(() => db.updateGame(g.id, { status: 'finished', finished_at: new Date().toISOString() }).catch(() => {}));
    S.running = S.running.filter((x) => x.id !== g.id);
    if (S.hist) S.hist = [...S.hist.filter((x) => x.id !== g.id), { ...g, status: 'finished', throws: S.tThrows.map((x) => ({ ...x, player_id: S.me.id })) }];
    S.train = null; S.tThrows = []; S.dlg = null; render();
  },
  trainAgain() { const g = S.train; S.train = null; startTrain(g.mode, g.settings); },
  closeTrain() { S.train = null; S.tThrows = []; S.dlg = null; render(); },
  range(v) { S.range = v; render(); },
  stab(v) { S.statTab = v; render(); },
  heat(v) { S.heatTarget = v; render(); },
  trend(v) { S.trend = v; render(); },
  setFilter(v) { S.setFilter = v || null; render(); },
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

// Sichtbare Höhe messen: 100dvh ist auf iOS in der installierten App teils zu klein.
// innerHeight ist die Fläche, die der App wirklich zur Verfügung steht.
function fitHeight() {
  // mehrere Messungen, weil iOS je nach Statusleiste und Version unterschiedlich meldet
  const probe = (css) => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;width:1px;visibility:hidden;pointer-events:none;' + css; document.body.appendChild(d); const h = d.getBoundingClientRect().height; d.remove(); return h; };
  const installed = navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
  // 100lvh nur in der installierten App, im Browser liegt der Bereich teils hinter der Safari-Leiste
  const vals = [window.innerHeight, document.documentElement.clientHeight, probe('top:0;bottom:0')];
  if (installed) vals.push(probe('top:0;height:100lvh'));
  if (window.visualViewport) vals.push(window.visualViewport.height);
  let h = Math.max(...vals.filter((v) => v > 0));
  if (screen.height) h = Math.min(h, Math.max(screen.height, screen.width));
  document.documentElement.style.setProperty('--app-h', Math.round(h) + 'px');
}
fitHeight();
window.addEventListener('resize', fitHeight);
window.addEventListener('orientationchange', () => setTimeout(fitHeight, 300));
window.addEventListener('pageshow', fitHeight);
document.addEventListener('visibilitychange', () => setTimeout(fitHeight, 100));
if (window.visualViewport) window.visualViewport.addEventListener('resize', fitHeight);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
boot();
