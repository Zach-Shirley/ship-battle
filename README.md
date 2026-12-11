# Ship Battle

A top-down sailing-ship arena for the browser. You against 11 bots, four minutes, most gold wins.

**Play:** https://zach-shirley.github.io/ship-battle/

- **Steer, and mind the wind.** Sailing across the wind is fast; sailing into it is slow. The wind swings round during a round.
- **Cannons fire from your sides.** Get a ship beside you and hold fire. The sea beside you glows gold when a shot would land.
- **Steal the wind.** Your sails cast a shadow downwind. A ship caught in it slows down, and your gust fills up. A full gust is a burst of speed.
- **Sink ships to grow** from Skiff to Flagship. Crates give gold and repairs. If you are sunk you spill some gold and start again in a Skiff.

| | Desktop | Phone |
|---|---|---|
| Steer | Mouse, or A / D | Drag anywhere |
| Fire | Click or Space | FIRE |
| Gust | Shift, E or right click | GUST |
| Pause / mute | Esc / M | Pause button |

Three levels: Calm, Choppy and Stormy. Bots sail the same ships by the same rules at every level; only their aim, reactions and choices change.

## How it is made

Plain JavaScript modules and a 2D canvas. No build step, no server, no dependencies, no tracking. Everything is drawn and synthesised in code. `js/sim.js` holds the rules and bots, `js/render.js` the drawing, `js/audio.js` the sound, `js/main.js` the screens and controls. Saves stay in your browser under `ship-battle:` keys.

Run it with any static file server. Test the rules with `node --test tests/check.mjs`.

Font: Outfit, under the SIL Open Font License (`fonts/OFL.txt`).

All rights reserved; source is public to read.
