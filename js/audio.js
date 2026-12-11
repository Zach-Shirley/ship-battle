// All sound is synthesised here; there are no audio files.
let ctx, out, noise, muted = false;
export function setMuted(m) { muted = m; if (out) out.gain.setTargetAtTime(m ? 0 : .5, ctx.currentTime, .03); }
/** Browsers only allow sound after a tap or key press. */
export function wake() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC(); out = ctx.createGain(); out.gain.value = muted ? 0 : .5; out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const sea = ctx.createBufferSource(); sea.buffer = noise; sea.loop = true; // the sea, breathing
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    const g = ctx.createGain(); g.gain.value = .07;
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = .13; lg.gain.value = .035; lfo.connect(lg).connect(g.gain); lfo.start();
    sea.connect(f).connect(g).connect(out); sea.start();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
}
export function sleep() { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); }
function hiss(type, from, to, vol, len) {
  const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
  n.buffer = noise; f.type = type; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
  n.connect(f).connect(g).connect(out); n.start(t, Math.random()); n.stop(t + len);
}
function tone(type, from, to, vol, len, wait = 0) {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + wait;
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.001, t + len);
  o.connect(g).connect(out); o.start(t); o.stop(t + len);
}
const SOUNDS = {
  shot: v => { hiss('lowpass', 1400, 90, .5 * v, .35); tone('sine', 120, 38, .6 * v, .28); },
  hit: v => { hiss('bandpass', 1100, 300, .5 * v, .16); tone('triangle', 190, 70, .3 * v, .12); },
  splash: v => hiss('highpass', 900, 2600, .1 * v, .22),
  loot: () => { tone('sine', 740, 740, .13, .1); tone('sine', 1110, 1110, .13, .16, .06); },
  sink: v => { hiss('lowpass', 900, 60, .7 * v, 1.2); tone('sine', 90, 28, .6 * v, .9); },
  prize: () => [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, .16, .24, i * .075)),
  gust: () => hiss('bandpass', 300, 2600, .55, .8),
  ready: () => { tone('sine', 880, 1320, .14, .25); },
  wind: () => hiss('bandpass', 500, 900, .2, 1.4),
  lose: () => [392, 330, 262].forEach((f, i) => tone('triangle', f, f * .97, .18, .35, i * .15)),
  click: () => tone('sine', 520, 660, .1, .07),
};
let last = {};
export function play(name, v = 1) {
  if (muted || !ctx || ctx.state !== 'running' || v < .04) return;
  const now = ctx.currentTime; if (now - (last[name] ?? -1) < .035) return; last[name] = now;
  SOUNDS[name](Math.min(1, v));
}
