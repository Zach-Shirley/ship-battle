// Run with:  node --test tests/check.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/sim.js';

const run = (s, secs) => { for (let i = 0; i < secs * 60 && !s.over; i++) { S.step(s); s.ev.length = 0; } };
function duel() { // two ships, side by side, nobody else
  const s = S.newRound('calm', 5);
  s.ships.length = 2; s.ships[1].bot = false; s.ships[1].mind = null; s.isles = []; s.loot = [];
  s.wind.a = s.wind.to = 0; s.wind.next = 1e9;
  const [p, q] = s.ships;
  Object.assign(p, { x: 0, y: 0, a: 0, want: 0, v: 0, safe: 0, load: [0, 0] });
  Object.assign(q, { x: 0, y: 150, a: 0, want: 0, v: 0, safe: 0, load: [0, 0] });
  return { s, p, q };
}

test('wind: across is fast, into it is slow', () => {
  assert.ok(S.windPower(Math.PI / 2) > S.windPower(0));
  assert.ok(S.windPower(Math.PI) < .5);
  assert.equal(S.windPower(1), S.windPower(-1));
  assert.ok(Math.abs(S.windPower(0.3 + Math.PI * 2) - S.windPower(0.3)) < 1e-9);
});

test('a broadside fires out of the side that faces the enemy and hits', () => {
  const { s, p, q } = duel();
  assert.equal(S.fireSide(s, p), 1);
  p.fire = true; S.step(s); p.fire = false;
  assert.ok(p.load[1] > 0 && p.load[0] === 0, 'only that side reloads');
  run(s, 1);
  assert.ok(q.hp < S.hull(q).hp);
});

test('a side cannot fire again until it reloads', () => {
  const { s, p } = duel();
  p.fire = true; let shots = 0;
  for (let i = 0; i < 60; i++) { S.step(s); shots += s.ev.filter(e => e.k === 'shot' && e.by === 0).length; s.ev.length = 0; }
  assert.equal(shots, S.HULLS[0].guns);
});

test('sinking a ship pays, spills salvage and grows the winner', () => {
  const { s, p, q } = duel();
  q.gold = 200;
  S.damage(s, q, 999, p.id);
  assert.equal(q.alive, false);
  assert.equal(q.gold, 120);
  assert.equal(p.gold, 50);
  assert.equal(p.tier, 1);
  assert.ok(s.loot.length >= 4);
  S.launch(s, q);
  assert.equal(q.tier, 0); assert.ok(q.alive && q.safe > 0);
});

test('just-launched ships cannot be hurt', () => {
  const { s, q } = duel(); q.safe = 2;
  S.damage(s, q, 50, 0);
  assert.equal(q.hp, S.hull(q).hp);
});

test('wind shadow: only downwind, slows the victim and charges the thief', () => {
  const { s, p, q } = duel();
  q.x = 100; q.y = 0;
  assert.ok(S.inWindShadow(s, p, q)); assert.ok(!S.inWindShadow(s, q, p));
  S.step(s);
  assert.equal(q.inShadow, p.id); assert.ok(p.gust > 0); assert.equal(q.gust, 0);
  const slow = S.speedOf(s, q); q.inShadow = -1;
  assert.ok(slow < S.speedOf(s, q) * .6);
});

test('a gust needs a full meter', () => {
  const { s, p } = duel();
  p.gust = .9; p.useGust = true; S.step(s); assert.equal(p.gustT, 0);
  p.gust = 1; p.useGust = true; S.step(s); assert.ok(p.gustT > 0); assert.ok(p.gust < .1);
});

test('a runaway leader is hunted, and bullying small ships pays half', () => {
  const { s, p, q } = duel();
  assert.equal(S.leader(s), null);
  p.gold = 900; q.gold = 300; assert.equal(S.leader(s).ship, p); assert.equal(S.leader(s).gap, 1);
  q.gold = 900; assert.equal(S.leader(s).gap, 0);
  p.tier = 2; assert.equal(S.prizeFor(p, q), 25); p.tier = 1; assert.equal(S.prizeFor(p, q), 50);
});

test('in a first round nobody shoots at you for 30 seconds', () => {
  for (let seed = 1; seed < 5; seed++) {
    const s = S.firstRound(S.newRound('stormy', seed)), p = s.ships[0], q = s.ships[8];
    assert.ok(Math.hypot(q.x - p.x, q.y - p.y) < 300 && s.isles.every(o => Math.hypot(o.x - q.x, o.y - q.y) > o.r));
    for (let i = 0; i < 29 * 60; i++) { S.step(s); s.ev.length = 0; assert.ok(s.ships.every(b => !b.bot || b.mind.target !== 0)); }
  }
});

test('whole rounds stay sane at every level, and save/load carries on identically', () => {
  for (const level of Object.keys(S.LEVELS)) {
    const s = S.newRound(level, 11);
    run(s, 60);
    const copy = JSON.parse(JSON.stringify(s));
    run(s, 300); run(copy, 300);
    assert.ok(s.over);
    assert.deepEqual(copy.ships.map(p => p.gold), s.ships.map(p => p.gold));
    for (const p of s.ships) {
      assert.ok(Number.isFinite(p.x + p.y + p.a + p.v + p.hp), p.name);
      assert.ok(Math.hypot(p.x, p.y) <= S.R + 1);
      assert.ok(p.hp <= S.hull(p).hp + 1e-6);
    }
    assert.ok(s.ships.some(p => p.sunk > 0), 'bots sink each other');
    assert.ok(s.loot.length < 250);
  }
});
