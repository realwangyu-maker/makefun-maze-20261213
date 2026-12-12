# The Lantern Vault 🏮
[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/realwangyu-maker/makefun-maze-20261213/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/realwangyu-maker/makefun-maze-20261213/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

A top-down maze crawler for the make.fun **"Make the best maze game"** bounty.
You are the lantern-bearer: three seeded depths of stone halls lie dark below,
and the only way out is a gate sealed by three sun shards on every depth.

![Cover](screenshots/1-start.jpg)

## How to play

```sh
node serve.ts          # then open http://localhost:8080
```

Or serve `game/` with any static file server — `game/index.html` plays
offline in desktop Chrome with no network requests, no build step, and no
libraries. Every image and sound is drawn/synthesised in code.

- **WASD / arrow keys** — walk (smooth movement, wall sliding)
- **Mouse click** — A* pathfind to that hall and auto-walk the dotted thread
- **P / Esc** pause · **R** restart · **N** new seed · **M** mute
- Add `?seed=7` to replay an exact vault; the seed is shown in the HUD

## The run

- **A maze you can see** — procedurally carved (recursive backtracker +
  braiding for escape loops), three depths: 15×11, 21×15, 27×19.
- **A way out worth finding** — the exit gate burns a beacon through the
  dark and is labelled with its shard count, but stays chained until you
  hold **3 sun shards**, placed far apart so you must truly explore.
- **A map that fills as you go** — lantern light travels along halls, not
  through stone; explored cells stay dimly lit and ink themselves onto the
  parchment map in the corner, with you, shards and gate marked.
- **Timed and counted** — a run clock, a step counter, hearts, score and an
  S/A/B/C rating on the victory screen.
- **Masked sentinels** patrol each depth and hunt when your lantern is near;
  a touch costs a heart and +10 seconds. **Torches** widen your light,
  **hourglasses** take 15 seconds off the clock. Synthesised WebAudio blips,
  particles, fog-of-war and a flickering lantern complete the mood.

## Layout

```
game/index.html        page shell (inline CSS, no external requests)
game/src/config.js     tuning: depths, speeds, scoring, rating ladder
game/src/random.js     seeded RNG (mulberry32) + stable tile hashing
game/src/maze.js       generation, BFS, A*, shard spreading, tile grid
game/src/world.js      rules & state — pure logic, no DOM
game/src/render.js     canvas renderer: stone, fog, map, HUD, overlays
game/src/input.js      keyboard + mouse
game/src/audio.js      WebAudio synth effects (no audio files)
game/src/shots.js      deterministic screenshot staging via real autopilot
game/src/main.js       browser shell and animation loop
main.ts                hand-in: copies game/ + screenshots/, writes dossier
serve.ts               zero-dependency static server for local play
shots.json             the four screenshot scenes (?shot=…&seed=1)
screenshots/           1-start · 2-play · 3-deep · 4-end (1280×720 renders)
vendor/makefun-game.ts kit dossier builder, unchanged
```

The pure modules (`maze.js`, `world.js`, `shots.js`) run headlessly in Node,
which is how the entry was tested: maze connectivity and wall symmetry over
several seeds and all depths, A* optimality against BFS, fog accumulation,
gate locking/unlocking, sentinel touch costs, timer/step counting, pickups,
and a full three-depth autopilot victory.

## Hand-in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Copies `game/` and `screenshots/` to the output directory and writes
`dossier.json` via the kit's `buildDossier`. Deterministic: two runs are
byte-identical.
