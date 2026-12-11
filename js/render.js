// Draws the sea, the ships and the effects. Reads the game state, never changes it.
import { R, HULLS, TAU, wrap, hull, shadowLen, aimError, windPower, speedOf, leader } from './sim.js';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const cam = { x: 0, y: 0, z: 1, w: 0, h: 0, dpr: 1, shake: 0 };
let pattern, cv, g, dial, dg, seaTile, backdrop, glowWarm, glowCyan, isleArt = new Map();
let wakes = new Map(), bits = [], words = [], gusts = [], clock = 0, low = false, slow = 0;

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

export function setup(main, mini) {
  cv = main; g = cv.getContext('2d', { alpha: false }); dial = mini; dg = dial.getContext('2d');
  seaTile = canvas(512, 512); const c = seaTile.getContext('2d');
  c.lineCap = 'round';
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, w = 12 + Math.random() * 34, b = 3 + Math.random() * 6;
    c.strokeStyle = `rgba(${110 + Math.random() * 60},${190 + Math.random() * 40},255,${.04 + Math.random() * .07})`; c.lineWidth = 1 + Math.random() * 1.6;
    for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) { c.beginPath(); c.moveTo(x + ox - w / 2, y + oy); c.quadraticCurveTo(x + ox, y + oy - b, x + ox + w / 2, y + oy); c.stroke(); }
  }
  glowWarm = glow('255,196,110'); glowCyan = glow('95,227,255');
  addEventListener('resize', resize); resize();
}
function glow(rgb) { const c = canvas(64, 64), x = c.getContext('2d'), q = x.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, `rgba(${rgb},.85)`); q.addColorStop(.35, `rgba(${rgb},.28)`); q.addColorStop(1, `rgba(${rgb},0)`); x.fillStyle = q; x.fillRect(0, 0, 64, 64); return c; }
function resize() {
  cam.dpr = Math.min(low ? 1 : 2, devicePixelRatio || 1); cam.w = innerWidth; cam.h = innerHeight;
  cv.width = Math.round(cam.w * cam.dpr); cv.height = Math.round(cam.h * cam.dpr);
  backdrop = g.createRadialGradient(cv.width * .62, cv.height * .2, 0, cv.width * .5, cv.height * .5, Math.max(cv.width, cv.height) * .8);
  backdrop.addColorStop(0, '#12426a'); backdrop.addColorStop(.45, '#0a2442'); backdrop.addColorStop(1, '#050e20');
}
export function reset() { wakes = new Map(); bits = []; words = []; gusts = []; isleArt = new Map(); }

export function shake(n) { if (!still) cam.shake = Math.min(14, cam.shake + n); }
function bit(x, y, o) { if (bits.length < 340) bits.push({ x, y, vx: 0, vy: 0, t: 0, life: .6, r: 3, grow: 0, col: '255,255,255', a: 1, ...o }); }
const spread = n => (Math.random() - .5) * 2 * n;
export function word(x, y, text, col = '#ffd27a') { words.push({ x, y, text, col, t: 0 }); if (words.length > 14) words.shift(); }
export const fx = {
  shot(e) { for (let i = 0; i < 4; i++) bit(e.x, e.y, { vx: Math.cos(e.a) * 70 * Math.random() + spread(14), vy: Math.sin(e.a) * 70 * Math.random() + spread(14), life: .9, r: 4, grow: 13, col: '190,205,225', a: .34 }); bit(e.x, e.y, { life: .1, r: 13, col: '255,214,130', a: .95 }); },
  hit(e) { for (let i = 0; i < 9; i++) bit(e.x, e.y, { vx: spread(120), vy: spread(120), life: .5, r: 2.2, col: i % 2 ? '255,180,90' : '190,130,80' }); },
  splash(e) { bit(e.x, e.y, { life: .55, r: 3, grow: 24, col: '170,235,255', a: .4, ring: 1 }); for (let i = 0; i < 4; i++) bit(e.x, e.y, { vx: spread(45), vy: spread(45), life: .4, r: 1.8, col: '190,240,255' }); },
  thud(e) { for (let i = 0; i < 6; i++) bit(e.x, e.y, { vx: spread(60), vy: spread(60), life: .5, r: 2.5, col: '200,180,140' }); },
  sink(e) { for (let i = 0; i < 34; i++) bit(e.x, e.y, { vx: spread(150), vy: spread(150), life: .6 + Math.random() * .8, r: 3 + Math.random() * 3, grow: i % 3 ? 0 : 18, col: i % 3 ? '255,170,80' : '120,130,150', a: i % 3 ? 1 : .4 }); for (let i = 0; i < 3; i++) bit(e.x, e.y, { life: 1 + i * .3, r: 10, grow: 80, col: '150,230,255', a: .5, ring: 1 }); },
  loot(e) { for (let i = 0; i < 6; i++) bit(e.x, e.y, { vx: spread(60), vy: spread(60), life: .5, r: 2, col: '255,214,122' }); },
  grow(e) { for (let i = 0; i < 2; i++) bit(e.x, e.y, { life: .9 + i * .25, r: 20, grow: 90, col: '255,214,122', a: .7, ring: 1 }); },
  gust(e) { for (let i = 0; i < 14; i++) bit(e.x + spread(20), e.y + spread(20), { vx: spread(90), vy: spread(90), life: .7, r: 2.4, col: '140,240,255' }); },
};

export const toScreen = p => ({ x: (p.x - cam.x) * cam.z + cam.w / 2, y: (p.y - cam.y) * cam.z + cam.h / 2 });

/** On a slow device, draw fewer pixels rather than fewer frames. */
function watchSpeed(dt) {
  if (low || dt <= 0) return;
  slow = dt > .024 ? slow + 1 : Math.max(0, slow - 1);
  if (slow > 45) { low = true; resize(); }
}

export function draw(s, me, dt, opt = {}) {
  clock += dt; watchSpeed(dt);
  const z = Math.sqrt(cam.w * cam.h) / (cam.w < 620 ? 710 : 830) / (1 + (me?.tier ?? 0) * .045) * (opt.zoom || 1);
  cam.z += (z - cam.z) * Math.min(1, dt * 3);
  const f = opt.focus || me;
  const tx = f.x + Math.cos(f.a) * f.v * .35, ty = f.y + Math.sin(f.a) * f.v * .35;
  if (Math.hypot(tx - cam.x, ty - cam.y) > 900 || opt.snap) { cam.x = tx; cam.y = ty; cam.z = z; }
  cam.x += (tx - cam.x) * Math.min(1, dt * 4); cam.y += (ty - cam.y) * Math.min(1, dt * 4);
  cam.shake *= Math.exp(-dt * 7);
  const sx = cam.x + spread(cam.shake), sy = cam.y + spread(cam.shake);
  const k = cam.z * cam.dpr, W = cam.w / cam.z / 2 + 80, H = cam.h / cam.z / 2 + 80;
  const seen = (x, y, pad = 0) => Math.abs(x - sx) < W + pad && Math.abs(y - sy) < H + pad;

  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = backdrop; g.fillRect(0, 0, cv.width, cv.height);
  // two drifting layers of waves
  for (const [m, sp] of low ? [[1.3, 12]] : [[1, 9], [1.7, 20]]) {
    g.save(); g.scale(k * m, k * m);
    const ox = -(sx / m) - 0 + (cam.w / 2) / (cam.z * m) + Math.cos(s.wind.a) * s.t * sp / m, oy = -(sy / m) + (cam.h / 2) / (cam.z * m) + Math.sin(s.wind.a) * s.t * sp / m;
    const x0 = ((ox % 512) + 512) % 512, y0 = ((oy % 512) + 512) % 512;
    g.translate(x0 - 512, y0 - 512); g.fillStyle = pattern || (pattern = g.createPattern(seaTile, 'repeat'));
    g.fillRect(0, 0, cv.width / (k * m) + 1024, cv.height / (k * m) + 1024); g.restore();
  }
  g.setTransform(k, 0, 0, k, cam.w * cam.dpr / 2 - sx * k, cam.h * cam.dpr / 2 - sy * k);

  // the edge of the sea: a wall of fog
  g.lineWidth = 900; g.strokeStyle = 'rgba(4,9,20,.82)'; g.beginPath(); g.arc(0, 0, R + 450, 0, TAU); g.stroke();
  g.lineWidth = 60; g.strokeStyle = 'rgba(150,200,240,.07)'; g.beginPath(); g.arc(0, 0, R - 5, 0, TAU); g.stroke();
  g.lineWidth = 4; g.strokeStyle = 'rgba(150,220,255,.4)'; g.setLineDash([30, 22]); g.lineDashOffset = -clock * 20; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.stroke(); g.setLineDash([]);

  windStreaks(s, dt, sx, sy, W, H);
  for (const o of s.isles) if (seen(o.x, o.y, o.r + 40)) isle(o);
  for (const l of s.loot) if (seen(l.x, l.y)) loot(l);
  for (const p of s.ships) wake(p, dt, seen);
  for (const p of s.ships) if (p.alive && p.safe <= 0 && seen(p.x, p.y, 300) && (p === me || p.inShadow === me?.id || me?.inShadow === p.id)) { const near = p !== me || p.stealing >= 0 || opt.mark?.k === 'wind' || s.ships.some(q => q !== me && q.alive && Math.hypot(q.x - me.x, q.y - me.y) < shadowLen(me) + 200); if (near && !opt.attract) shade(s, p, p === me); }
  if (me?.alive && !opt.attract) { compass(s, me); aim(s, me, opt.mark?.k === 'fire'); }
  if (opt.mark && me?.alive) target(opt.mark);
  for (const p of s.ships) if (p.alive && seen(p.x, p.y, 60)) ship(s, p, p === me && !opt.attract);
  for (const b of s.balls) if (seen(b.x, b.y)) { g.globalCompositeOperation = 'lighter'; g.drawImage(glowWarm, b.x - 11, b.y - 11, 22, 22); g.globalCompositeOperation = 'source-over'; g.fillStyle = b.by === me?.id ? '#fff0c9' : '#ffb98a'; g.beginPath(); g.arc(b.x, b.y, 3.6, 0, TAU); g.fill(); }
  effects(dt);
  if (!opt.attract) { labels(s, me, seen); edgeArrows(s, me, opt.mark); }
}

function windStreaks(s, dt, sx, sy, W, H) {
  const c = Math.cos(s.wind.a), n = Math.sin(s.wind.a);
  while (gusts.length < 26) gusts.push({ x: sx + spread(W), y: sy + spread(H), t: Math.random() * 2, life: 1.6 + Math.random(), l: 36 + Math.random() * 34 });
  g.lineCap = 'round'; g.lineWidth = 1.6;
  for (const q of gusts) {
    q.t += dt; q.x += c * 150 * dt; q.y += n * 150 * dt;
    if (q.t > q.life || Math.abs(q.x - sx) > W || Math.abs(q.y - sy) > H) { q.x = sx + spread(W); q.y = sy + spread(H); q.t = 0; }
    g.strokeStyle = `rgba(190,235,255,${.2 * Math.sin(Math.PI * Math.min(1, q.t / q.life))})`;
    // a ribbon of air with an arrow head, so it reads as wind and shows which way it blows
    g.save(); g.translate(q.x, q.y); g.rotate(s.wind.a);
    g.beginPath(); g.moveTo(-q.l, 0); g.bezierCurveTo(-q.l * .65, -7, -q.l * .35, 7, 0, 0); g.moveTo(-7, -5); g.lineTo(0, 0); g.lineTo(-7, 5); g.stroke(); g.restore();
  }
}

function isle(o) {
  let art = isleArt.get(o.k);
  if (!art) {
    const m = o.r + 34; art = canvas(m * 2, m * 2); const c = art.getContext('2d'); c.translate(m, m);
    let q = o.k; const rand = () => (q = (q * 16807 + 11) % 2147483647) / 2147483647;
    const blob = (r, wob) => { c.beginPath(); const ph = rand() * 9; for (let i = 0; i <= 60; i++) { const a = i / 60 * TAU, d = r * (1 + wob * Math.sin(a * 3 + ph) + wob * .6 * Math.sin(a * 5 + ph * 2)); c.lineTo(Math.cos(a) * d, Math.sin(a) * d); } c.closePath(); };
    c.fillStyle = 'rgba(95,227,255,.12)'; blob(o.r + 22, .04); c.fill(); c.fillStyle = 'rgba(120,235,255,.2)'; blob(o.r + 10, .04); c.fill();
    c.fillStyle = '#6b6a5d'; blob(o.r, .03); c.fill(); c.fillStyle = '#23453f'; blob(o.r * .84, .05); c.fill(); c.fillStyle = '#1a3533'; blob(o.r * .5, .08); c.fill();
    for (let i = 0; i < o.r / 6; i++) { const a = rand() * TAU, d = Math.sqrt(rand()) * o.r * .72, r = 7 + rand() * 9; c.fillStyle = 'rgba(3,12,16,.4)'; c.beginPath(); c.arc(Math.cos(a) * d + 3, Math.sin(a) * d + 4, r, 0, TAU); c.fill(); const h = 150 + rand() * 24; const lg = c.createRadialGradient(Math.cos(a) * d - r * .3, Math.sin(a) * d - r * .3, 0, Math.cos(a) * d, Math.sin(a) * d, r); lg.addColorStop(0, `hsl(${h},38%,38%)`); lg.addColorStop(1, `hsl(${h},42%,19%)`); c.fillStyle = lg; c.beginPath(); c.arc(Math.cos(a) * d, Math.sin(a) * d, r, 0, TAU); c.fill(); }
    isleArt.set(o.k, art);
  }
  g.drawImage(art, o.x - art.width / 2, o.y - art.height / 2);
  g.globalCompositeOperation = 'lighter'; const p = 60 + 8 * Math.sin(clock * 2 + o.k); g.drawImage(glowWarm, o.x - p / 2, o.y - p / 2, p, p); g.globalCompositeOperation = 'source-over';
}

function loot(l) {
  const bob = Math.sin(clock * 2.4 + l.id) * 1.6;
  g.globalCompositeOperation = 'lighter'; const r = l.gold >= 25 ? 34 : 22; g.drawImage(l.gold >= 25 ? glowWarm : glowCyan, l.x - r, l.y - r, r * 2, r * 2); g.globalCompositeOperation = 'source-over';
  g.save(); g.translate(l.x, l.y + bob); g.rotate(l.id % 7 + Math.sin(clock + l.id) * .2);
  if (l.k === 2) { box(-8, -6, 16, 12, 3, '#a8642c'); g.fillStyle = '#ffd27a'; g.fillRect(-8, -1.2, 16, 2.4); g.beginPath(); g.arc(0, 0, 2.6, 0, TAU); g.fill(); }
  else if (l.k === 1) { box(-8, -5, 16, 10, 5, '#b07a45'); g.fillStyle = 'rgba(40,20,8,.6)'; g.fillRect(-4.5, -5, 1.8, 10); g.fillRect(2.7, -5, 1.8, 10); }
  else { box(-6, -6, 12, 12, 2.5, '#c0905a'); g.strokeStyle = 'rgba(60,32,12,.6)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-5, -5); g.lineTo(5, 5); g.moveTo(5, -5); g.lineTo(-5, 5); g.stroke(); }
  g.restore();
}
function box(x, y, w, h, r, col) { g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }

function wake(p, dt, seen) {
  let t = wakes.get(p.id); if (!t) wakes.set(p.id, t = { wait: 0, pts: [] });
  t.wait -= dt;
  for (const q of t.pts) q.t += dt;
  while (t.pts.length && t.pts[0].t > 1.5) t.pts.shift();
  if (p.alive) { const l = hull(p).len * .4, x = p.x - Math.cos(p.a) * l, y = p.y - Math.sin(p.a) * l; const e = t.pts.at(-1); if (e && Math.hypot(e.x - x, e.y - y) > 200) t.pts = []; if (t.wait <= 0) { t.wait = .07; t.pts.push({ x, y, t: 0, g: p.gustT > 0 }); } }
  if (!seen(p.x, p.y, 260)) return;
  g.lineCap = 'round';
  for (let i = 1; i < t.pts.length; i++) {
    const a = t.pts[i - 1], b = t.pts[i], k = 1 - b.t / 1.5;
    g.strokeStyle = b.g ? `rgba(150,245,255,${k * .5})` : `rgba(95,215,255,${k * .2})`; g.lineWidth = hull(p).len * (.08 + (1 - k) * .3);
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
  }
}

/** The patch of dead air downwind of a ship. */
function shade(s, p, mine) {
  const L = shadowLen(p), w = hull(p).len * .55, w2 = w + L * .22, hot = p.stealing >= 0;
  g.save(); g.translate(p.x, p.y); g.rotate(s.wind.a);
  const q = g.createLinearGradient(0, 0, L, 0), rgb = mine ? '95,227,255' : '255,120,150';
  q.addColorStop(0, `rgba(${rgb},${hot ? .34 : .13})`); q.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = q; g.beginPath(); g.moveTo(8, -w); g.lineTo(L, -w2); g.lineTo(L, w2); g.lineTo(8, w); g.closePath(); g.fill();
  if (hot) { // stolen wind flows back to the thief
    g.strokeStyle = `rgba(${rgb},.7)`; g.lineWidth = 2; g.lineCap = 'round';
    for (let i = 0; i < 7; i++) { const u = 1 - ((clock * 1.3 + i / 7) % 1), y = ((i * 37) % 11 / 11 - .5) * 2 * (w + u * L * .22) * .8; g.globalAlpha = Math.sin(u * Math.PI); g.beginPath(); g.moveTo(u * L, y); g.lineTo(u * L - 22, y * .96); g.stroke(); }
    g.globalAlpha = 1;
  }
  g.restore();
}

/** Ring round your own ship: cyan arrows where the wind comes from, and a red arc over the headings it slows. */
function compass(s, me) {
  const r = hull(me).len * .62 + 30, from = s.wind.a + Math.PI, half = Math.PI * .36, slow = Math.cos(wrap(me.a - from)) > Math.cos(half);
  g.save(); g.translate(me.x, me.y); g.lineCap = 'round';
  g.lineWidth = slow ? 6 : 4; g.strokeStyle = `rgba(255,92,92,${slow ? .9 : .42})`; g.beginPath(); g.arc(0, 0, r, from - half, from + half); g.stroke();
  if (s.wind.warned && Math.sin(clock * 10) > -.2) { g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.arc(0, 0, r, s.wind.to + Math.PI - half, s.wind.to + Math.PI + half); g.stroke(); }
  g.rotate(s.wind.a); g.strokeStyle = 'rgba(125,240,255,.85)'; g.lineWidth = 3;
  for (let i = 0; i < 3; i++) { const u = (clock * .8 + i / 3) % 1, x = -r - 30 + u * 24; g.globalAlpha = Math.sin(u * Math.PI); g.beginPath(); g.moveTo(x - 6, -7); g.lineTo(x, 0); g.lineTo(x - 6, 7); g.stroke(); }
  g.restore();
}

/** Ring on the thing a hint is talking about. */
function target(m) {
  const r = m.r + 5 * Math.sin(clock * 5);
  g.lineWidth = 3; g.strokeStyle = 'rgba(255,226,150,.9)'; g.setLineDash([10, 8]); g.lineDashOffset = -clock * 24; g.beginPath(); g.arc(m.x, m.y, r, 0, TAU); g.stroke(); g.setLineDash([]);
}

/** Where your loaded guns would land. Glows gold when a shot now would hit. */
function aim(s, me, teach) {
  const h = hull(me);
  for (const side of [-1, 1]) {
    const i = side < 0 ? 0 : 1; if (me.load[i] > 0) continue;
    const near = s.ships.some(q => q !== me && q.alive && Math.hypot(q.x - me.x, q.y - me.y) < h.range + 120 && Math.sin(Math.atan2(q.y - me.y, q.x - me.x) - me.a) * side > 0);
    if (!near && !teach) continue;
    const hot = s.ships.some(q => { if (q === me || !q.alive || q.safe > 0) return false; const m = aimError(me, q, side); return m !== null && Math.abs(m) < hull(q).len * .4 + h.len * .3; });
    g.save(); g.translate(me.x, me.y); g.rotate(me.a);
    const q = g.createLinearGradient(0, 0, 0, side * h.range), rgb = hot ? '255,206,110' : '255,240,215';
    q.addColorStop(0, `rgba(${rgb},${hot ? .48 : .2})`); q.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = q;
    g.beginPath(); g.moveTo(-h.len * .36, side * h.len * .15); g.lineTo(h.len * .36, side * h.len * .15); g.lineTo(h.len * .42, side * h.range); g.lineTo(-h.len * .42, side * h.range); g.closePath(); g.fill();
    g.strokeStyle = `rgba(${rgb},${hot ? .9 : .35})`; g.lineWidth = 2.5; g.setLineDash([7, 7]); g.beginPath(); g.moveTo(-h.len * .42, side * h.range); g.lineTo(h.len * .42, side * h.range); g.stroke(); g.setLineDash([]);
    g.restore();
  }
}

function ship(s, p, mine) {
  const h = hull(p), L = h.len, B = L * .19;
  g.save(); g.translate(p.x, p.y);
  if (p.safe > 0) { g.strokeStyle = `rgba(150,235,255,${.35 + .25 * Math.sin(clock * 8)})`; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, L * .68, 0, TAU); g.stroke(); }
  g.rotate(p.a);
  g.globalCompositeOperation = 'lighter'; g.drawImage(mine ? glowWarm : glowCyan, -L * .9, -L * .9, L * 1.8, L * 1.8); g.globalCompositeOperation = 'source-over';
  const body = k => { g.beginPath(); g.moveTo(L * .54 * k, 0); g.bezierCurveTo(L * .36 * k, -B * 1.05 * k, L * .1, -B * 1.15 * k, -L * .12, -B * k); g.lineTo(-L * .44 * k, -B * .78 * k); g.quadraticCurveTo(-L * .52 * k, 0, -L * .44 * k, B * .78 * k); g.lineTo(-L * .12, B * k); g.bezierCurveTo(L * .1, B * 1.15 * k, L * .36 * k, B * 1.05 * k, L * .54 * k, 0); g.closePath(); };
  g.fillStyle = 'rgba(0,4,12,.45)'; g.save(); g.translate(2, 4); body(1.04); g.fill(); g.restore();
  // guns, and how far each side has reloaded
  for (const side of [-1, 1]) {
    const ready = 1 - p.load[side < 0 ? 0 : 1] / 1.5;
    g.fillStyle = ready >= 1 ? '#c9d6e6' : '#4c5a6c';
    for (let i = 0; i < h.guns; i++) { const x = ((i + .5) / h.guns - .5) * L * .72; g.fillRect(x - 1.6, side > 0 ? B * .7 : -B * .7 - 5.5, 3.2, 5.5); }
    if (mine && ready < 1) { g.strokeStyle = 'rgba(255,210,122,.95)'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(-L * .34, side * (B + 10)); g.lineTo(-L * .34 + L * .68 * ready, side * (B + 10)); g.stroke(); }
  }
  const wood = g.createLinearGradient(0, -B, 0, B); wood.addColorStop(0, '#3a2418'); wood.addColorStop(.5, '#6f452a'); wood.addColorStop(1, '#2e1c13');
  g.fillStyle = wood; body(1); g.fill(); g.strokeStyle = `hsl(${p.hue},85%,64%)`; g.lineWidth = mine ? 2.6 : 2; g.stroke();
  g.fillStyle = '#a0754a'; body(.74); g.fill(); g.fillStyle = 'rgba(60,34,16,.35)'; g.fillRect(-L * .34, -B * .28, L * .6, 1); g.fillRect(-L * .34, B * .24, L * .6, 1);
  // sails swing to the wind and fill with it
  const masts = p.tier >= 4 ? [-.28, .02, .28] : p.tier >= 2 ? [-.2, .16] : [.04];
  const loc = wrap(s.wind.a - p.a), yaw = Math.max(-.95, Math.min(.95, loc * .55)), luff = p.inShadow >= 0;
  const fill = luff ? .12 + .1 * Math.sin(clock * 22 + p.id) : .3 + .55 * windPower(loc) + (p.gustT > 0 ? .4 : 0);
  for (const m of masts) {
    g.save(); g.translate(L * m, 0); g.rotate(yaw);
    const w = B * (p.tier >= 2 ? 1.75 : 2) * (m === masts.at(-1) && masts.length > 1 ? .88 : 1), d = w * .55 * fill;
    g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.moveTo(-3, -w + 3); g.quadraticCurveTo(d * 1.5 - 3, 3, -3, w + 3); g.closePath(); g.fill();
    const q = g.createLinearGradient(0, -w, 0, w); q.addColorStop(0, `hsl(${p.hue},78%,${luff ? 42 : 62}%)`); q.addColorStop(.5, `hsl(${p.hue},90%,${luff ? 56 : 80}%)`); q.addColorStop(1, `hsl(${p.hue},75%,${luff ? 38 : 54}%)`);
    g.fillStyle = q; g.beginPath(); g.moveTo(0, -w); g.quadraticCurveTo(d * 2, 0, 0, w); g.quadraticCurveTo(d * .5, 0, 0, -w); g.closePath(); g.fill();
    g.strokeStyle = '#2b1a10'; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, -w); g.lineTo(0, w); g.stroke();
    g.fillStyle = '#2b1a10'; g.beginPath(); g.arc(0, 0, 2.4, 0, TAU); g.fill(); g.restore();
  }
  g.globalCompositeOperation = 'lighter'; g.drawImage(glowWarm, -L * .43 - 9, -9, 18, 18); g.globalCompositeOperation = 'source-over';
  if (p.hp < h.hp * .4 && Math.random() < .25) bit(p.x + spread(L * .25), p.y + spread(L * .25), { vx: Math.cos(s.wind.a) * 40, vy: Math.sin(s.wind.a) * 40, life: 1, r: 4, grow: 10, col: '110,115,130', a: .4 });
  g.restore();
}

function effects(dt) {
  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i]; b.t += dt; if (b.t > b.life) { bits.splice(i, 1); continue; }
    b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 1 - dt * 2; b.vy *= 1 - dt * 2;
    const a = b.a * (1 - b.t / b.life), r = b.r + b.grow * b.t;
    g.beginPath(); g.arc(b.x, b.y, r, 0, TAU);
    if (b.ring) { g.strokeStyle = `rgba(${b.col},${a})`; g.lineWidth = 2.5; g.stroke(); } else { g.fillStyle = `rgba(${b.col},${a})`; g.fill(); }
  }
}

function labels(s, me, seen) {
  const top = leader(s)?.ship;
  const d = cam.dpr; g.setTransform(d, 0, 0, d, 0, 0); g.textAlign = 'center';
  for (const p of s.ships) if (p.alive && p !== me && seen(p.x, p.y)) {
    const q = toScreen(p), y = q.y - hull(p).len * cam.z * .62 - 8, w = 26 + p.tier * 4, f = p.hp / hull(p).hp;
    g.font = '600 12px Outfit, sans-serif'; g.fillStyle = 'rgba(225,238,255,.85)'; g.fillText((p === top ? '👑 ' : '') + p.name, q.x, y - 6);
    g.fillStyle = 'rgba(0,8,20,.65)'; g.beginPath(); g.roundRect(q.x - w / 2, y, w, 5, 3); g.fill();
    g.fillStyle = f > .5 ? '#5fe8b0' : f > .25 ? '#ffc65c' : '#ff6b6b'; g.beginPath(); g.roundRect(q.x - w / 2, y, w * f, 5, 3); g.fill();
  }
  if (me?.alive) { // what the wind is doing to you, said once, under your own ship
    const into = windPower(me.a - s.wind.a) < .7, t = me.gustT > 0 ? ['Gust!', '#8ff0ff'] : me.inShadow >= 0 ? [`${s.ships[me.inShadow].name} has your wind`, '#ff9db0'] : into ? ['Into the wind: slow', '#ff9d9d'] : null;
    if (t) { const q = toScreen(me), y = q.y + (hull(me).len * .62 + 30) * cam.z + 22; g.font = '600 14px Outfit, sans-serif'; g.lineWidth = 4; g.strokeStyle = 'rgba(2,8,20,.8)'; g.strokeText(t[0], q.x, y); g.fillStyle = t[1]; g.fillText(t[0], q.x, y); }
  }
  for (let i = words.length - 1; i >= 0; i--) {
    const t = words[i]; t.t += 1 / 60; if (t.t > 1.3) { words.splice(i, 1); continue; }
    const q = toScreen(t); g.globalAlpha = Math.min(1, 2.6 - t.t * 2); g.font = '800 18px Outfit, sans-serif'; g.lineWidth = 4; g.strokeStyle = 'rgba(2,8,20,.75)'; g.strokeText(t.text, q.x, q.y - 18 - t.t * 34); g.fillStyle = t.col; g.fillText(t.text, q.x, q.y - 18 - t.t * 34); g.globalAlpha = 1;
  }
}

/** Small arrows at the screen edge for the three nearest ships you cannot see. */
function edgeArrows(s, me, mark) {
  if (!me) return;
  const off = s.ships.filter(p => p.alive && p !== me).map(p => ({ p, q: toScreen(p), d: Math.hypot(p.x - me.x, p.y - me.y) })).filter(o => o.d < 1100 && (o.q.x < 0 || o.q.y < 0 || o.q.x > cam.w || o.q.y > cam.h)).sort((a, b) => a.d - b.d).slice(0, 3);
  if (mark) { const q = toScreen(mark); if (q.x < 0 || q.y < 0 || q.x > cam.w || q.y > cam.h) off.push({ p: { hue: 46 }, q, d: 0 }); }
  for (const { p, q, d } of off) {
    const a = Math.atan2(q.y - cam.h / 2, q.x - cam.w / 2), m = 16, k = Math.min((cam.w / 2 - m) / Math.abs(Math.cos(a) || 1e-6), (cam.h / 2 - m) / Math.abs(Math.sin(a) || 1e-6));
    g.save(); g.translate(cam.w / 2 + Math.cos(a) * k, cam.h / 2 + Math.sin(a) * k); g.rotate(a); g.globalAlpha = Math.max(.35, 1 - d / 1200);
    g.fillStyle = `hsl(${p.hue},85%,66%)`; g.beginPath(); g.moveTo(9, 0); g.lineTo(-6, -7); g.quadraticCurveTo(-2, 0, -6, 7); g.closePath(); g.fill(); g.restore();
  }
}

/** Little round map; the arrow on its rim is the wind. */
export function drawDial(s, me) {
  const c = dg, m = 92, r = 74; c.clearRect(0, 0, 184, 184);
  c.fillStyle = 'rgba(6,18,36,.75)'; c.beginPath(); c.arc(m, m, r, 0, TAU); c.fill();
  const k = (r - 4) / R;
  c.fillStyle = 'rgba(110,160,140,.6)'; for (const o of s.isles) { c.beginPath(); c.arc(m + o.x * k, m + o.y * k, o.r * k, 0, TAU); c.fill(); }
  for (const p of s.ships) if (p.alive) { c.fillStyle = p === me ? '#ffd27a' : `hsl(${p.hue},75%,66%)`; c.beginPath(); c.arc(m + p.x * k, m + p.y * k, p === me ? 6 : 3 + p.tier * .5, 0, TAU); c.fill(); }
  const top = leader(s)?.ship; if (top && top !== me && top.alive) { c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.beginPath(); c.arc(m + top.x * k, m + top.y * k, 8, 0, TAU); c.stroke(); }
  c.strokeStyle = 'rgba(140,200,255,.25)'; c.lineWidth = 3; c.beginPath(); c.arc(m, m, r, 0, TAU); c.stroke();
  const arrow = (a, col, big) => { c.save(); c.translate(m, m); c.rotate(a); c.fillStyle = col; c.beginPath(); c.moveTo(r + 17, 0); c.lineTo(r - 5, -11 * big); c.lineTo(r, 0); c.lineTo(r - 5, 11 * big); c.closePath(); c.fill(); c.restore(); };
  if (s.wind.warned && Math.sin(clock * 10) > -.3) arrow(s.wind.to, 'rgba(255,255,255,.45)', .8);
  arrow(s.wind.a, '#7df0ff', 1);
}
