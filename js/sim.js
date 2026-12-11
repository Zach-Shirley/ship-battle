// The whole game as plain data plus functions. No drawing, no sound, no DOM: it also runs headless in tests.
// State is JSON, so a round can be saved and picked up after a reload.

export const R = 1500;            // arena radius
export const ROUND = 240;         // seconds
export const DT = 1 / 60;
export const BALL_SPEED = 430;
export const BALL_DMG = 10;
export const RELOAD = 1.5;
export const GUST_TIME = 2.4;
export const BOTS = 11;

/** Hull sizes. `need` = ships sunk since you last set sail. */
export const HULLS = [
  { name: 'Skiff',    need: 0, len: 46,  hp: 60,  guns: 2, speed: 150, turn: 2.0,  range: 300 },
  { name: 'Sloop',    need: 1, len: 56,  hp: 90,  guns: 3, speed: 146, turn: 1.8,  range: 315 },
  { name: 'Brig',     need: 2, len: 67,  hp: 130, guns: 4, speed: 141, turn: 1.6,  range: 330 },
  { name: 'Frigate',  need: 4, len: 79,  hp: 165, guns: 5, speed: 136, turn: 1.42, range: 345 },
  { name: 'Galleon',  need: 6, len: 92,  hp: 200, guns: 5, speed: 126, turn: 1.15, range: 360 },
  { name: 'Flagship', need: 9, len: 106, hp: 235, guns: 6, speed: 116, turn: .95,  range: 375 },
];

/** Bots sail the same ships by the same rules at every level. Only their skill changes. */
export const LEVELS = {
  calm:   { name: 'Calm',   text: 'Bots aim badly and react slowly. At most one hunts you.', slop: 2.4, hesitate: 0.75, think: 0.55, gang: 1, wind: 0,   flee: 0.2,  sight: 430 },
  choppy: { name: 'Choppy', text: 'Bots line up their shots. Up to two hunt you.',           slop: 1.75, hesitate: 0.5, think: 0.3,  gang: 2, wind: 0.5, flee: 0.28, sight: 620 },
  stormy: { name: 'Stormy', text: 'Bots aim well, steal wind, and chase the leader.',        slop: 1.0, hesitate: 0.08, think: 0.14, gang: 4, wind: 1,   flee: 0.34, sight: 850 },
};

const NAMES = ['Barnacle Bea', 'Old Kelp', 'Miss Fathom', 'Salty Pip', 'Squall', 'Rusty Nell', 'Tide Fox', 'Deckhand Moe', 'Lady Gale', 'Bilge Baron', 'Captain Crumb'];
const HUES = [352, 12, 284, 152, 205, 335, 312, 110, 262, 178, 226]; // gold is yours alone

export const TAU = Math.PI * 2;
export const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

function rnd(s) { // mulberry32 kept in the state
  s.seed = (s.seed + 0x6D2B79F5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const range = (s, a, b) => a + (b - a) * rnd(s);

/** How much of your top speed the wind gives you. `off` = angle between your bow and where the wind blows. */
const POLAR = [[0, .9], [Math.PI * .25, 1.08], [Math.PI * .5, 1], [Math.PI * .67, .78], [Math.PI * .83, .52], [Math.PI, .42]];
export function windPower(off) {
  off = Math.abs(wrap(off));
  for (let i = 1; i < POLAR.length; i++) if (off <= POLAR[i][0] + 1e-9) {
    const [a, x] = POLAR[i - 1], [b, y] = POLAR[i];
    return x + (y - x) * (off - a) / (b - a);
  }
  return POLAR[POLAR.length - 1][1];
}

export const hull = p => HULLS[p.tier];

export function newRound(level = 'choppy', seed = (Math.random() * 2 ** 31) | 0) {
  const s = { v: 1, seed, level, t: 0, over: false, wind: { a: 0, to: 0, next: 22, warned: false }, ships: [], balls: [], loot: [], isles: [], nextId: 1, ev: [] };
  s.wind.a = s.wind.to = range(s, -Math.PI, Math.PI);
  for (let tries = 0; s.isles.length < 7 && tries < 400; tries++) {
    const a = range(s, 0, TAU), d = range(s, 320, R - 330), r = range(s, 62, 125);
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    if (s.isles.every(i => Math.hypot(i.x - x, i.y - y) > i.r + r + 230)) s.isles.push({ x, y, r, k: (rnd(s) * 1e6) | 0 });
  }
  addShip(s, 'You', 46, false);
  for (let i = 0; i < BOTS; i++) addShip(s, NAMES[i], HUES[i], true);
  for (let i = 0; i < 46; i++) addLoot(s);
  return s;
}

/** A first round: for 30 seconds nobody goes for you, and a slow ship starts close by to practise on. */
export function firstRound(s) {
  const p = s.ships[0], q = s.ships[8];
  s.easy = 30; s.tame = q.id;
  let best = null;
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * TAU, x = p.x + Math.cos(a) * 270, y = p.y + Math.sin(a) * 270;
    if (Math.hypot(x, y) > R - 150 || s.isles.some(o => Math.hypot(o.x - x, o.y - y) < o.r + 90)) continue;
    const v = Math.cos(a - p.a); // as near to dead ahead as the rocks allow
    if (!best || v > best.v) best = { x, y, v };
  }
  if (best) Object.assign(q, { x: best.x, y: best.y, a: p.a, want: p.a, safe: 0 });
  q.mind.want = q.a; q.mind.t = 1;
  return s;
}

function addShip(s, name, hue, bot) {
  const p = { id: s.ships.length, name, hue, bot, gold: 0, sunk: 0, lost: 0, mind: bot ? { t: rnd(s), target: -1, want: 0, bold: range(s, .6, 1.3), hold: 0, side: 1 } : null };
  s.ships.push(p);
  launch(s, p);
}

/** Put a ship (back) on the water in the smallest hull, away from everyone. */
export function launch(s, p) {
  let best = null, bestD = -1;
  for (let i = 0; i < 24; i++) {
    const a = range(s, 0, TAU), d = Math.sqrt(rnd(s)) * (R - 180);
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    if (s.isles.some(o => Math.hypot(o.x - x, o.y - y) < o.r + 70)) continue;
    let near = 1e9;
    for (const q of s.ships) if (q !== p && q.alive) near = Math.min(near, Math.hypot(q.x - x, q.y - y));
    near = Math.min(near, 600); // far enough is far enough
    if (near > bestD) { bestD = near; best = { x, y }; }
  }
  best = best || { x: 0, y: 0 };
  const a = wrap(Math.atan2(-best.y, -best.x));
  Object.assign(p, { x: best.x, y: best.y, a, v: 60, want: a, fire: false, useGust: false, alive: true, tier: 0, run: 0, hp: HULLS[0].hp, load: [0.4, 0.4], volley: [], gust: 0, gustT: 0, safe: 4, dead: 0, hurt: 0, foe: -1, inShadow: -1, stealing: -1 });
}

function addLoot(s, x, y, gold) {
  if (x === undefined) {
    for (let i = 0; i < 20; i++) {
      const a = range(s, 0, TAU), d = Math.sqrt(rnd(s)) * (R - 70);
      x = Math.cos(a) * d; y = Math.sin(a) * d;
      if (s.isles.every(o => Math.hypot(o.x - x, o.y - y) > o.r + 24)) break;
    }
    gold = rnd(s) < .12 ? 25 : 8;
  }
  s.loot.push({ id: s.nextId++, x, y, gold, k: gold >= 25 ? 2 : s.nextId % 2 });
}

export const ranking = s => [...s.ships].sort((a, b) => b.gold - a.gold || b.sunk - a.sunk || a.id - b.id);
export const speedOf = (s, p) => hull(p).speed * (p.id === s.tame && s.t < s.easy ? .6 : 1) * windPower(p.a - s.wind.a) * (p.inShadow >= 0 ? .55 : 1) * (p.gustT > 0 ? 1.75 : 1);
export const shadowLen = p => 130 + hull(p).len * 2;
export function inWindShadow(s, from, p) {
  const dx = p.x - from.x, dy = p.y - from.y, c = Math.cos(s.wind.a), n = Math.sin(s.wind.a);
  const along = dx * c + dy * n, across = Math.abs(dy * c - dx * n);
  return along > 10 && along < shadowLen(from) && across < hull(from).len * .55 + along * .22;
}

/** Where your guns on one side (-1 left, 1 right) would put a ball relative to a target. Null = out of reach. */
export function aimError(p, q, side) {
  const nx = Math.cos(p.a + side * Math.PI / 2), ny = Math.sin(p.a + side * Math.PI / 2), hx = Math.cos(p.a), hy = Math.sin(p.a);
  const dx = q.x - p.x, dy = q.y - p.y, out = dx * nx + dy * ny;
  if (out < 0 || out > hull(p).range + 10) return null;
  const t = out / BALL_SPEED;
  const vx = Math.cos(q.a) * q.v - hx * p.v * .4, vy = Math.sin(q.a) * q.v - hy * p.v * .4;
  return (dx + vx * t) * hx + (dy + vy * t) * hy;
}

/** The side to fire: the one facing the nearest enemy, else whichever is loaded. */
export function fireSide(s, p) {
  let near = null, nd = 560;
  for (const q of s.ships) if (q !== p && q.alive) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < nd) { nd = d; near = q; } }
  if (near) return Math.sin(Math.atan2(near.y - p.y, near.x - p.x) - p.a) >= 0 ? 1 : -1;
  return p.load[1] <= 0 ? 1 : -1;
}

function shoot(s, p, side) {
  const i = side < 0 ? 0 : 1;
  if (p.load[i] > 0) return false;
  p.load[i] = RELOAD; p.safe = 0;
  for (let g = 0; g < hull(p).guns; g++) p.volley.push({ t: g * .05, side, g });
  return true;
}

function fireBall(s, p, side, g) {
  const h = hull(p), off = ((g + .5) / h.guns - .5) * h.len * .72;
  const a = p.a + side * Math.PI / 2 + range(s, -.035, .035) + side * -off / h.len * .06;
  const w = h.len * .17;
  const x = p.x + Math.cos(p.a) * off + Math.cos(p.a + side * Math.PI / 2) * w, y = p.y + Math.sin(p.a) * off + Math.sin(p.a + side * Math.PI / 2) * w;
  s.balls.push({ id: s.nextId++, x, y, vx: Math.cos(a) * BALL_SPEED + Math.cos(p.a) * p.v * .4, vy: Math.sin(a) * BALL_SPEED + Math.sin(p.a) * p.v * .4, life: h.range / BALL_SPEED, by: p.id });
  s.ev.push({ k: 'shot', x, y, a, by: p.id });
}

export function hitsShip(q, x, y, pad = 4) {
  const dx = x - q.x, dy = y - q.y, c = Math.cos(q.a), n = Math.sin(q.a), L = hull(q).len;
  return Math.abs(dx * c + dy * n) < L * .5 + pad && Math.abs(dy * c - dx * n) < L * .18 + pad;
}

/** Bigger ships pay more. Picking on a ship two sizes smaller pays half. */
export const prizeFor = (p, q) => (50 + 50 * q.tier) / (p.tier - q.tier >= 2 ? 2 : 1);

/** Who is winning, and how far they have pulled away from second place (0 to 1). */
export function leader(s) {
  const [a, b] = ranking(s);
  return a.gold < 200 ? null : { ship: a, gap: clamp((a.gold / Math.max(100, b.gold) - 1) / .5, 0, 1) };
}

export function damage(s, q, n, by) {
  if (!q.alive || q.safe > 0) return;
  q.hp -= n; q.hurt = 4; q.foe = by;
  if (q.hp > 0) return;
  q.alive = false; q.dead = 3; q.lost++; q.volley = [];
  const p = s.ships[by];
  const spill = Math.floor(q.gold * .4);
  q.gold -= spill;
  const n2 = 4 + q.tier * 2, each = Math.max(10, Math.round(spill / n2));
  for (let i = 0; i < n2; i++) { const a = range(s, 0, TAU), d = range(s, 8, 34 + q.tier * 8); addLoot(s, q.x + Math.cos(a) * d, q.y + Math.sin(a) * d, each); }
  let prize = 0;
  if (p && p !== q) {
    prize = prizeFor(p, q);
    p.gold += prize; p.sunk++;
    if (p.alive) {
      p.run++;
      const up = HULLS.findLastIndex(h => p.run >= h.need);
      if (up > p.tier) { const was = hull(p).hp; p.tier = up; p.hp = Math.min(hull(p).hp, p.hp + hull(p).hp - was + hull(p).hp * .25); s.ev.push({ k: 'grow', id: p.id, x: p.x, y: p.y }); }
      else p.hp = Math.min(hull(p).hp, p.hp + hull(p).hp * (p.tier >= 3 ? .08 : .15));
    }
  }
  s.ev.push({ k: 'sink', id: q.id, by, x: q.x, y: q.y, tier: q.tier, prize });
}

// ---------- one tick ----------
export function step(s, dt = DT) {
  if (s.over) return;
  s.t += dt;
  const w = s.wind;
  if (s.t > w.next - 3 && !w.warned) { w.warned = true; w.to = wrap(w.a + (rnd(s) < .5 ? -1 : 1) * range(s, .7, 1.7)); s.ev.push({ k: 'windsoon' }); }
  if (s.t > w.next) { w.next = s.t + range(s, 20, 30); w.warned = false; }
  // the wind swings slowly round to its new heading
  if (!w.warned) { const d = wrap(w.to - w.a); w.a = wrap(w.a + clamp(d, -.35 * dt, .35 * dt)); }

  for (const p of s.ships) { p.inShadow = -1; p.stealing = -1; }
  for (const p of s.ships) if (p.alive) for (const q of s.ships) if (q !== p && q.alive && q.safe <= 0 && p.safe <= 0 && inWindShadow(s, p, q)) { q.inShadow = p.id; p.stealing = q.id; }

  for (const p of s.ships) {
    if (!p.alive) { p.dead -= dt; if (p.bot && p.dead <= 0) launch(s, p); continue; }
    if (p.bot) think(s, p, dt);
    sail(s, p, dt);
  }
  bump(s);

  for (let i = s.balls.length - 1; i >= 0; i--) {
    const b = s.balls[i];
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    let gone = false;
    if (b.life <= 0) { gone = true; s.ev.push({ k: 'splash', x: b.x, y: b.y }); }
    else if (s.isles.some(o => Math.hypot(o.x - b.x, o.y - b.y) < o.r)) { gone = true; s.ev.push({ k: 'thud', x: b.x, y: b.y }); }
    else for (const q of s.ships) if (q.alive && q.id !== b.by && hitsShip(q, b.x, b.y)) {
      gone = true;
      s.ev.push({ k: 'hit', x: b.x, y: b.y, id: q.id, by: b.by, safe: q.safe > 0 });
      damage(s, q, BALL_DMG, b.by);
      break;
    }
    if (gone) s.balls.splice(i, 1);
  }

  const dx = Math.cos(w.a) * 10 * dt, dy = Math.sin(w.a) * 10 * dt;
  for (let i = s.loot.length - 1; i >= 0; i--) {
    const l = s.loot[i];
    if (Math.hypot(l.x + dx, l.y + dy) < R - 50 && s.isles.every(o => Math.hypot(o.x - l.x - dx, o.y - l.y - dy) > o.r + 22)) { l.x += dx; l.y += dy; }
    for (const p of s.ships) if (p.alive && Math.hypot(p.x - l.x, p.y - l.y) < hull(p).len * .5 + 16) {
      p.gold += l.gold;
      p.hp = Math.min(hull(p).hp, p.hp + 4 + hull(p).hp * .03);
      s.ev.push({ k: 'loot', id: p.id, x: l.x, y: l.y, gold: l.gold });
      s.loot.splice(i, 1);
      break;
    }
  }
  if (s.loot.length < 46 && rnd(s) < dt * 1.4) addLoot(s);

  if (s.t >= ROUND) { s.over = true; s.ev.push({ k: 'over' }); }
}

function sail(s, p, dt) {
  const h = hull(p);
  p.safe = Math.max(0, p.safe - dt); p.hurt = Math.max(0, p.hurt - dt); p.gustT = Math.max(0, p.gustT - dt);
  p.load[0] = Math.max(0, p.load[0] - dt); p.load[1] = Math.max(0, p.load[1] - dt);
  if (p.stealing >= 0 && p.gustT <= 0 && p.gust < 1) { p.gust = Math.min(1, p.gust + dt * .4); if (p.gust >= 1) s.ev.push({ k: 'gustready', id: p.id }); }
  if (p.useGust) { p.useGust = false; if (p.gust >= 1) { p.gust = 0; p.gustT = GUST_TIME; s.ev.push({ k: 'gust', id: p.id, x: p.x, y: p.y }); } }
  const turn = h.turn * (.45 + .55 * Math.min(1, p.v / h.speed)) * dt;
  p.a = wrap(p.a + clamp(wrap(p.want - p.a), -turn, turn));
  const goal = speedOf(s, p);
  p.v += (goal - p.v) * Math.min(1, dt * (p.gustT > 0 ? 3 : 1.4));
  p.x += Math.cos(p.a) * p.v * dt; p.y += Math.sin(p.a) * p.v * dt;
  if (p.fire) shoot(s, p, fireSide(s, p));
  for (let i = p.volley.length - 1; i >= 0; i--) { const q = p.volley[i]; q.t -= dt; if (q.t <= 0) { fireBall(s, p, q.side, Math.min(q.g, h.guns - 1)); p.volley.splice(i, 1); } }
}

function bump(s) {
  for (const p of s.ships) if (p.alive) {
    const rad = hull(p).len * .36;
    for (const o of s.isles) { const d = Math.hypot(p.x - o.x, p.y - o.y) || 1, m = o.r + rad; if (d < m) { p.x = o.x + (p.x - o.x) / d * m; p.y = o.y + (p.y - o.y) / d * m; p.v *= .97; } }
    const d = Math.hypot(p.x, p.y), m = R - rad;
    if (d > m) { p.x *= m / d; p.y *= m / d; p.v *= .985; }
    for (const q of s.ships) if (q.id > p.id && q.alive) {
      const gap = rad + hull(q).len * .36, ex = q.x - p.x, ey = q.y - p.y, e = Math.hypot(ex, ey) || 1;
      if (e < gap) { const k = (gap - e) / 2 / e; p.x -= ex * k; p.y -= ey * k; q.x += ex * k; q.y += ey * k; }
    }
  }
}

// ---------- bots ----------
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function think(s, p, dt) {
  const m = p.mind, L = LEVELS[s.level];
  m.t -= dt; m.hold = Math.max(0, m.hold - dt);
  p.fire = false;
  if (m.t <= 0) { m.t = L.think * range(s, .8, 1.3); decide(s, p, L); }
  p.want = m.want;
  // guns: shoot when the ball would land near a hull, after a human sort of pause
  if (m.hold <= 0) for (const side of [-1, 1]) {
    if (p.load[side < 0 ? 0 : 1] > 0) continue;
    for (const q of s.ships) {
      if (q === p || !q.alive || q.safe > 0 || !q.bot && s.t < s.easy) continue;
      const miss = aimError(p, q, side);
      if (miss === null || Math.abs(miss) > (hull(q).len * .35 + hull(p).len * .25) * L.slop) continue;
      if (blocked(s, p, q)) continue;
      m.hold = .1;
      if (rnd(s) < L.hesitate) m.hold = range(s, .25, .7); // missed the moment
      else { shoot(s, p, side); m.hold = range(s, .05, .3); }
      return;
    }
  }
}

function blocked(s, p, q) {
  const dx = q.x - p.x, dy = q.y - p.y, d2 = dx * dx + dy * dy || 1;
  return s.isles.some(o => { const k = clamp(((o.x - p.x) * dx + (o.y - p.y) * dy) / d2, 0, 1); return Math.hypot(p.x + dx * k - o.x, p.y + dy * k - o.y) < o.r; });
}

function decide(s, p, L) {
  const m = p.mind, h = hull(p), top = leader(s), lead = top?.ship;
  // who to fight
  let target = null, bestScore = 0;
  for (const q of s.ships) {
    if (q === p || !q.alive || q.safe > 0) continue;
    const d = dist(p, q);
    const hunt = q === lead ? top.gap : 0; // a runaway leader is seen from further off and wanted by everyone
    if (d > L.sight * (1 + hunt)) continue;
    if (!q.bot && s.t < s.easy) continue;
    if (!q.bot && m.target !== q.id && s.ships.filter(o => o.bot && o.alive && o !== p && o.mind.target === q.id).length >= L.gang) continue;
    let v = (1.1 - d / (L.sight * (1 + hunt))) * m.bold + (1 - q.hp / hull(q).hp) * .5 + (p.tier - q.tier) * .1;
    if (q.id === m.target) v += .25;
    if (q.id === p.foe && p.hurt > 0) v += .4;
    if (q === lead) v += .3 * L.wind + .6 * hunt;
    if (v > bestScore) { bestScore = v; target = q; }
  }
  const weak = p.hp / h.hp < L.flee && p.hurt > 0;
  m.target = target && !weak && bestScore > .35 ? target.id : -1;
  let dir;
  if (weak && p.foe >= 0 && s.ships[p.foe]?.alive && dist(p, s.ships[p.foe]) < 520) {
    const f = s.ships[p.foe];
    dir = Math.atan2(p.y - f.y, p.x - f.x);
    if (p.gust >= 1 && L.wind) p.useGust = true;
  } else if (m.target >= 0) {
    const d = dist(p, target), to = Math.atan2(target.y - p.y, target.x - p.x);
    if (d > h.range * .72) {
      const t = Math.min(1.5, d / 260);
      let gx = target.x + Math.cos(target.a) * target.v * t, gy = target.y + Math.sin(target.a) * target.v * t;
      if (L.wind) { gx -= Math.cos(s.wind.a) * 110 * L.wind; gy -= Math.sin(s.wind.a) * 110 * L.wind; } // come in from upwind
      dir = Math.atan2(gy - p.y, gx - p.x);
      if (p.gust >= 1 && L.wind && d > 320 && rnd(s) < .4) p.useGust = true;
    } else {
      // swing side-on, turning in or away to hold a good distance
      const lean = clamp((d - h.range * .5) / (h.range * .5), -.7, .7);
      const pick = side => { const a = to + side * (Math.PI / 2 - lean); return Math.cos(wrap(a - p.a)) + windPower(a - s.wind.a) * .5 * (L.wind + .3) + (side === m.side ? .35 : 0); };
      m.side = pick(1) >= pick(-1) ? 1 : -1;
      dir = to + m.side * (Math.PI / 2 - lean);
    }
  } else {
    let best = null, bv = -1;
    for (const l of s.loot) { const d = Math.hypot(l.x - p.x, l.y - p.y); const v = (l.gold + 6) / (d + 80); if (v > bv) { bv = v; best = l; } }
    dir = best ? Math.atan2(best.y - p.y, best.x - p.x) : Math.atan2(-p.y, -p.x);
  }
  // pick the best heading that is not into rocks, the edge, another ship or the teeth of the wind
  let bestA = p.a, bs = -1e9;
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * TAU, c = Math.cos(a), n = Math.sin(a);
    let v = Math.cos(wrap(a - dir)) * (.55 + .45 * windPower(a - s.wind.a)) + Math.cos(wrap(a - p.a)) * .06;
    for (const far of [60, 120, 190]) {
      const x = p.x + c * far, y = p.y + n * far;
      for (const o of s.isles) if (Math.hypot(o.x - x, o.y - y) < o.r + h.len * .5 + 12) v -= 1.3 * 60 / far + .4;
      if (Math.hypot(x, y) > R - 30) v -= 1.1;
      if (far < 100) for (const q of s.ships) if (q !== p && q.alive && Math.hypot(q.x - x, q.y - y) < (h.len + hull(q).len) * .45) v -= .5;
    }
    if (v > bs) { bs = v; bestA = a; }
  }
  m.want = wrap(bestA);
}
