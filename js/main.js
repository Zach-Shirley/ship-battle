// Screens, controls, saving, and the main loop.
import * as S from './sim.js';
import * as V from './render.js';
import * as A from './audio.js';

const $ = id => document.getElementById(id);
const KEY = 'ship-battle:v1', ROUND_KEY = 'ship-battle:round';
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: play on without saving */ } };
const me = () => s.ships[0];

const opts = Object.assign({ muted: false, level: 'calm', best: {}, wins: {}, tips: 0 }, read(KEY));
if (!S.LEVELS[opts.level]) opts.level = 'calm';
const keep = () => write(KEY, opts);
A.setMuted(opts.muted);

let s, screen = 'title', paused = false, left = 0, saveIn = 0, hudIn = 0, snap = true, overIn = 0, deathAt = 0;
const touch = matchMedia('(pointer: coarse)').matches;
const held = new Set();
const input = { aim: null, stickId: null, sx: 0, sy: 0, fireTouch: false, fireMouse: false, mouse: null, useMouse: false };

V.setup($('sea'), $('dial'));

// ---------- rounds ----------
function attract() { s = S.newRound('choppy'); const p = me(); p.bot = true; p.name = 'Captain Crumb'; p.mind = { t: 0, target: -1, want: p.a, bold: 1, hold: 0, side: 1 }; V.reset(); snap = true; for (let i = 0; i < 600; i++) { S.step(s); s.ev.length = 0; } }
function savedRound() { const r = read(ROUND_KEY); return r && r.v === 1 && !r.over && r.ships?.length === S.BOTS + 1 && S.LEVELS[r.level] ? r : null; }
function saveRound() { if (screen === 'play' && s && !s.over) { s.ev.length = 0; write(ROUND_KEY, s); } }

function begin(saved) {
  A.wake();
  s = saved || S.newRound(opts.level); if (!saved && opts.tips < 4) S.firstRound(s);
  screen = 'play'; paused = false; snap = true; left = 0; tip.reset();
  input.aim = null; input.fireTouch = input.fireMouse = false; held.clear(); input.useMouse = false;
  V.reset(); hidePanel(); $('hud').hidden = false; $('say').innerHTML = ''; hudIn = 0;
  if (!me().alive) showSunk(null);
  saveRound();
}

// ---------- panels ----------
const panel = $('panel');
function show(html, { dim = true, bare = false, low = false } = {}) { panel.className = `show ${dim ? 'dim' : ''} ${low ? 'low' : ''}`; panel.innerHTML = `<div class="sheet ${bare ? 'bare' : ''}">${html}</div>`; }
function hidePanel() { panel.className = ''; panel.innerHTML = ''; }
function on(id, fn) { const b = $(id); if (b) b.onclick = () => { A.wake(); A.play('click'); fn(b); }; }
const soundLabel = () => opts.muted ? '🔇 Sound off' : '🔊 Sound on';
function toggleSound() { opts.muted = !opts.muted; A.setMuted(opts.muted); keep(); const b = $('sound'); if (b) b.textContent = soundLabel(); }

function showTitle() {
  screen = 'title'; paused = false; $('hud').hidden = true; attract();
  const r = savedRound();
  show(`<h1>Ship Battle</h1><p>Line up your cannons. Sink ships to grow.<br><b>Steal the wind</b> from their sails.</p>
    ${r ? `<button class="btn go" id="cont">Continue · ${clock(S.ROUND - r.t)} left</button><button class="btn" id="go">New round</button>` : '<button class="btn go" id="go">Set sail</button>'}
    <div class="chips" role="group" aria-label="Difficulty">${Object.entries(S.LEVELS).map(([k, l]) => `<button class="chip" data-l="${k}" aria-pressed="${opts.level === k}">${l.name}</button>`).join('')}</div>
    <p class="lvl" id="lvl"></p>
    <div class="two"><button class="btn" id="how">How to play</button><button class="btn" id="sound">${soundLabel()}</button></div>
    <small class="fine">11 bots. No other people, no account.</small>`, { dim: true, bare: true });
  const text = () => { const b = opts.best[opts.level]; $('lvl').textContent = S.LEVELS[opts.level].text + (b ? ` Your best: ${b} gold.` : ''); };
  text();
  panel.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { opts.level = b.dataset.l; keep(); A.wake(); A.play('click'); panel.querySelectorAll('[data-l]').forEach(x => x.setAttribute('aria-pressed', x === b)); text(); });
  on('go', () => begin()); on('cont', () => begin(r)); on('how', () => showHow(showTitle)); on('sound', toggleSound);
}

const PIC = {
  steer: '<svg viewBox="0 0 40 40"><path d="M20 4l9 26-9-6-9 6z" fill="#ffd27a"/></svg>',
  fire: '<svg viewBox="0 0 40 40"><path d="M20 5q7 8 7 17l-3 12h-8l-3-12q0-9 7-17z" fill="#c98b55"/><g fill="#ff9d5c"><circle cx="5" cy="18" r="3"/><circle cx="5" cy="27" r="3"/><circle cx="35" cy="18" r="3"/><circle cx="35" cy="27" r="3"/></g></svg>',
  wind: '<svg viewBox="0 0 40 40" fill="none" stroke="#5fe3ff" stroke-width="3" stroke-linecap="round"><path d="M4 14h20q6 0 6-5t-5-5-5 4M4 21h28q5 0 5 5t-5 5-4-4M4 28h14"/></svg>',
  crate: '<svg viewBox="0 0 40 40"><rect x="8" y="8" width="24" height="24" rx="5" fill="#c0905a"/><path d="M11 11l18 18M29 11L11 29" stroke="#5c3416" stroke-width="3"/></svg>',
};
function showHow(back) {
  show(`<h2>How to play</h2><div class="steps">
    <div>${PIC.steer}<span><b>Steer.</b> ${touch ? 'Drag your thumb where you want to go.' : 'Point the mouse, or use A and D.'} The red arc on your ring is into the wind: slow.</span></div>
    <div>${PIC.fire}<span><b>Fire.</b> Cannons shoot out of your sides. Get a ship beside you, then ${touch ? 'hold FIRE' : 'click or press Space'}.</span></div>
    <div>${PIC.wind}<span><b>Steal the wind.</b> Sail between a ship and the wind. It slows down and your GUST fills up. ${touch ? 'Tap GUST' : 'Press Shift'} for a burst of speed.</span></div>
    <div>${PIC.crate}<span><b>Grow.</b> Sink ships for a bigger hull. Crates give gold and repairs. Most gold after 4 minutes wins. Bots hunt a leader (👑) who pulls away.</span></div>
    </div><button class="btn go" id="ok">Got it</button>`);
  on('ok', back);
}

function pause() {
  if (screen !== 'play' || s.over || paused) return;
  paused = true; saveRound(); A.sleep();
  input.fireTouch = input.fireMouse = false; held.clear();
  show(`<h2>Paused</h2><button class="btn go" id="res">Resume</button><button class="btn" id="how">How to play</button><button class="btn" id="sound">${soundLabel()}</button><button class="btn" id="again">Restart round</button><button class="btn" id="quit">Save and quit</button>`);
  on('res', resume); on('how', () => showHow(() => { paused = false; pause(); })); on('sound', toggleSound); on('again', () => begin()); on('quit', () => { saveRound(); showTitle(); });
}
function resume() { paused = false; A.wake(); hidePanel(); if (!me().alive) showSunk(null); }

function showSunk(by) {
  deathAt = performance.now();
  input.fireTouch = input.fireMouse = false;
  show(`<h2>${by ? `Sunk by ${by}!` : 'You were sunk!'}</h2><p>You spilled some gold and start again in a Skiff.</p><button class="btn go" id="again">Set sail again</button>`, { dim: false, low: true });
  on('again', relaunch);
}
function relaunch() { if (screen !== 'play' || s.over || me().alive || performance.now() - deathAt < 500) return; S.launch(s, me()); input.aim = null; snap = true; hidePanel(); }

const nth = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
function finish() {
  screen = 'over'; overIn = 0; write(ROUND_KEY, null); $('hud').hidden = true;
  const rank = S.ranking(s), place = rank.indexOf(me()) + 1, p = me(), lv = s.level;
  const record = p.gold > (opts.best[lv] || 0);
  if (record) opts.best[lv] = p.gold;
  if (place === 1) opts.wins[lv] = (opts.wins[lv] || 0) + 1;
  opts.tips = 9; keep();
  A.play(place <= 3 ? 'prize' : 'lose');
  const rows = rank.slice(0, 5); if (place > 5) rows[4] = p;
  show(`<h2>${place === 1 ? '🏆 You won!' : `${nth(place)} place`}</h2><div class="big">${p.gold}</div><p>gold · ${p.sunk} ship${p.sunk === 1 ? '' : 's'} sunk · ${S.LEVELS[lv].name}${record && place <= 6 ? ' · <b>New best!</b>' : ''}</p>
    <ol class="stand">${rows.map(q => `<li class="${q === p ? 'you' : ''}"><b>${rank.indexOf(q) + 1}</b><span>${q.name}</span><b>${q.gold}</b></li>`).join('')}</ol>
    <button class="btn go" id="again">Play again</button><button class="btn" id="menu">Menu</button>`);
  on('again', () => { opts.level = lv; begin(); }); on('menu', showTitle);
}

// ---------- messages ----------
function say(text, cls = '', secs = 2.6) {
  const box = $('say');
  if ([...box.children].some(d => d.textContent === text)) return;
  const d = document.createElement('div'); d.className = cls; d.textContent = text; box.append(d);
  // one hint, and one piece of news in its place for a moment
  while (box.querySelectorAll(':not(.hint)').length > 1) box.querySelector(':not(.hint)').remove();
  if (secs) setTimeout(() => d.remove(), secs * 1000);
  return d;
}
/** First-round hints, each shown until you have done it. */
const tip = {
  el: null, at: 0, since: 0,
  list: [
    () => [touch ? 'Drag anywhere to steer' : 'Point the mouse to steer (or use A and D)', input.aim !== null && tip.since > 2.5 || tip.since > 12],
    () => ['Red arc = into the wind. Sailing that way is slow.', tip.since > 6],
    () => [`Cannons fire sideways. Turn side-on, then ${touch ? 'hold FIRE' : 'click'}.`, tip.hit],
    () => ['Crates give gold and repairs', tip.looted || tip.since > 20],
    () => ['Steal wind: cover a ship with your blue shadow', tip.since > 5 && me().gust > .15 || tip.since > 30],
    () => [touch ? 'GUST is full. Tap it!' : 'GUST is full. Press Shift!', tip.gusted, () => me().gust >= 1],
  ],
  hit: false, gusted: false, looted: false,
  reset() { this.el?.remove(); this.el = null; this.at = opts.tips; this.since = 0; this.hit = this.gusted = this.looted = false; },
  tick(dt) {
    const f = this.list[this.at]; if (!f || !me().alive) { this.el?.remove(); this.el = null; return; }
    const [text, done, when] = f();
    if (when && !when()) { this.el?.remove(); this.el = null; return; }
    if (!this.el || !this.el.isConnected) { this.el = say(text, 'hint', 0) || null; }
    this.since += dt;
    if (done && this.since > .8) { this.el?.remove(); this.el = null; this.since = 0; this.at++; opts.tips = Math.max(opts.tips, this.at); keep(); }
  },
};

// ---------- controls ----------
const sea = $('sea');
sea.addEventListener('pointerdown', e => {
  A.wake(); e.preventDefault();
  if (screen !== 'play' || paused) return;
  if (e.pointerType === 'mouse') { if (e.button === 0) input.fireMouse = true; if (e.button === 2 && me().alive) me().useGust = true; input.mouse = { x: e.clientX, y: e.clientY }; input.useMouse = true; return; }
  if (input.stickId !== null) return;
  input.stickId = e.pointerId; input.sx = e.clientX; input.sy = e.clientY;
  try { sea.setPointerCapture(e.pointerId); } catch { /* synthetic touch */ }
  const st = $('stick'); st.style.display = 'block'; st.style.left = e.clientX + 'px'; st.style.top = e.clientY + 'px'; st.firstElementChild.style.transform = '';
});
addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') { const m = input.mouse; if (m && Math.hypot(m.x - e.clientX, m.y - e.clientY) < 4) return; input.mouse = { x: e.clientX, y: e.clientY }; input.useMouse = true; return; }
  if (e.pointerId !== input.stickId) return;
  let dx = e.clientX - input.sx, dy = e.clientY - input.sy; const d = Math.hypot(dx, dy);
  if (d > 12) input.aim = Math.atan2(dy, dx);
  // the stick follows a thumb that wanders off
  if (d > 70) { input.sx += dx * (d - 70) / d; input.sy += dy * (d - 70) / d; const st = $('stick'); st.style.left = input.sx + 'px'; st.style.top = input.sy + 'px'; }
  const k = Math.min(1, 46 / (d || 1)); $('stick').firstElementChild.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
});
const lift = e => { if (e.pointerType === 'mouse') input.fireMouse = false; if (e.pointerId === input.stickId) { input.stickId = null; $('stick').style.display = 'none'; } };
addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
addEventListener('contextmenu', e => e.preventDefault());
const fb = $('firebtn');
fb.addEventListener('pointerdown', e => { e.preventDefault(); A.wake(); try { fb.setPointerCapture(e.pointerId); } catch { /* synthetic touch */ } input.fireTouch = true; fb.classList.add('on'); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) fb.addEventListener(t, () => { input.fireTouch = false; fb.classList.remove('on'); });
$('gustbtn').addEventListener('pointerdown', e => { e.preventDefault(); A.wake(); if (me().alive) me().useGust = true; });
$('pausebtn').onclick = () => { A.wake(); pause(); };

addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  A.wake();
  const c = e.code;
  if (c === 'KeyM' && !e.repeat) toggleSound();
  if ((c === 'Escape' || c === 'KeyP') && !e.repeat) { if (paused) { if ($('res')) resume(); else $('ok')?.click(); } else pause(); return; }
  if (screen !== 'play' || paused) return;
  if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(c)) e.preventDefault();
  if (!me().alive) { if (!e.repeat && (c === 'Space' || c === 'Enter')) relaunch(); return; }
  if (['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'].includes(c)) { input.useMouse = false; input.aim = null; }
  held.add(c);
  if ((c.startsWith('Shift') || c === 'KeyE') && !e.repeat) me().useGust = true;
});
addEventListener('keyup', e => held.delete(e.code));
addEventListener('blur', () => { held.clear(); input.fireMouse = input.fireTouch = false; });
addEventListener('visibilitychange', () => { if (document.hidden) { if (screen === 'play') pause(); A.sleep(); } });
addEventListener('pagehide', saveRound);

function steer() {
  const p = me(); if (!p.alive || p.bot) return;
  const turn = (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0) - (held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0);
  if (turn) { p.want = S.wrap(p.a + turn * 1.2); input.aim = p.a; }
  else if (input.useMouse && input.mouse) { const q = V.toScreen(p); if (Math.hypot(input.mouse.x - q.x, input.mouse.y - q.y) > 18) input.aim = p.want = Math.atan2(input.mouse.y - q.y, input.mouse.x - q.x); }
  else if (input.aim !== null) p.want = input.aim;
  p.fire = input.fireTouch || input.fireMouse || held.has('Space');
}

// ---------- what happened this tick ----------
function react() {
  const p = me(), live = screen === 'play';
  const vol = e => e.x === undefined ? 1 : Math.max(0, 1 - Math.hypot(e.x - V.cam.x, e.y - V.cam.y) / 850);
  for (const e of s.ev) {
    V.fx[e.k]?.(e);
    if (!live) continue;
    const v = vol(e);
    if (e.k === 'shot') A.play('shot', e.by === 0 ? .9 : v * .5);
    if (e.k === 'hit') { A.play('hit', v); if (e.id === 0) V.shake(4); if (e.by === 0 && !e.safe) tip.hit = true; }
    if (e.k === 'splash') A.play('splash', v * .6);
    if (e.k === 'loot' && e.id === 0) { A.play('loot'); tip.looted = true; V.word(e.x, e.y, '+' + e.gold); }
    if (e.k === 'sink') {
      A.play('sink', v);
      if (e.id === 0) { V.shake(12); A.play('lose'); showSunk(s.ships[e.by].name); }
      else if (e.by === 0) { V.shake(6); A.play('prize'); V.word(e.x, e.y, '+' + e.prize); say(`You sank ${s.ships[e.id].name}!`, 'good'); }
    }
    if (e.k === 'grow' && e.id === 0) say(`Your ship is now a ${S.hull(p).name}!`, 'good', 3);
    if (e.k === 'gust') { if (e.id === 0) { A.play('gust'); tip.gusted = true; } }
    if (e.k === 'gustready' && e.id === 0) { A.play('ready'); }
    if (e.k === 'windsoon') { A.play('wind'); say('The wind is changing', '', 2); }
    if (e.k === 'over') { finish(); }
  }
  s.ev.length = 0;
}

const clock = t => { t = Math.max(0, Math.ceil(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
/** What the current hint is about, so the sea can point at it. */
function mark() {
  if (screen !== 'play' || paused || !me().alive || !tip.el) return null;
  const p = me(), near = list => list.reduce((b, q) => { const d = Math.hypot(q.x - p.x, q.y - p.y); return !b || d < b.d ? { q, d } : b; }, null)?.q;
  if (tip.at === 2 || tip.at === 4) { const q = near(s.ships.filter(q => q !== p && q.alive)); return q && { k: tip.at === 2 ? 'fire' : 'wind', x: q.x, y: q.y, r: S.hull(q).len * .8 }; }
  if (tip.at === 3) { const q = near(s.loot); return q && { k: 'loot', x: q.x, y: q.y, r: 24 }; }
  return null;
}
/** Messages go see-through while a ship is under them. */
function clearView() {
  const rects = [...$('say').children].map(d => [d, d.getBoundingClientRect()]);
  for (const [d, r] of rects) d.classList.toggle('ghost', s.ships.some(q => { if (!q.alive) return false; const c = V.toScreen(q), m = S.hull(q).len * .5 * V.cam.z; return c.x > r.left - m && c.x < r.right + m && c.y > r.top - m && c.y - m - 24 < r.bottom; }));
}
function hud(dt) {
  const p = me(), h = S.hull(p);
  V.drawDial(s, p);
  $('gustring').style.strokeDashoffset = 113.1 * (1 - p.gust); $('gustbtn').classList.toggle('full', p.gust >= 1 && p.alive);
  hudIn -= dt; if (hudIn > 0) return; hudIn = .2; clearView();
  $('hullname').textContent = h.name; $('gold').textContent = p.gold;
  const f = Math.max(0, p.hp / h.hp); $('hp').style.width = f * 100 + '%'; $('hp').parentElement.classList.toggle('low', f < .35);
  const nx = S.HULLS[p.tier + 1]; $('next').textContent = nx ? `Sink ${nx.need - p.run} more: ${nx.name}` : 'Biggest hull!';
  const t = S.ROUND - s.t; $('clock').textContent = clock(t); $('clock').parentElement.classList.toggle('late', t < 30);
  const rank = S.ranking(s), top = S.leader(s)?.ship, n = innerWidth < 620 ? 3 : 5, rows = rank.slice(0, n); if (!rows.includes(p)) rows.push(p);
  $('board').innerHTML = rows.map(q => `<li class="${q === p ? 'you' : ''}">${rank.indexOf(q) + 1}<span>${q === top ? '👑 ' : ''}${q.name}</span><b>${q.gold}</b></li>`).join('');
}

// ---------- loop ----------
let prev = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - prev) / 1000); prev = now;
  if (!paused && !s.over) {
    left += dt;
    let n = 0;
    while (left >= S.DT && n++ < 7) { left -= S.DT; if (screen === 'play') steer(); S.step(s); react(); if (s.over) break; }
    if (n >= 7) left = 0;
    if (screen === 'play') { tip.tick(dt); hud(dt); saveIn -= dt; if (saveIn <= 0) { saveIn = 3; saveRound(); } }
    else if (s.over && screen === 'title') attract();
  }
  const p = me();
  V.draw(s, p, paused ? 0 : dt, { attract: screen !== 'play', mark: mark(), snap, zoom: screen === 'title' ? .85 : 1, focus: !p.alive && screen === 'play' && s.ships[p.foe]?.alive ? s.ships[p.foe] : p });
  snap = false;
}
showTitle();
requestAnimationFrame(frame);
// For automated play-testing only.
if (new URLSearchParams(location.search).has('test')) window.__game = { get s() { return s; }, get screen() { return screen; } };
