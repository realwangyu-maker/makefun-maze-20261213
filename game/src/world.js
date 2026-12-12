// The Lantern Vault — game state and rules. No DOM, no canvas: the browser
// shell feeds this module input and draws what it holds, and the Node tests
// drive exactly the same code the player does.
//
// Positions are in cell coordinates; cell (x, y) spans [x, x+1) x [y, y+1)
// and its centre is (x + 0.5, y + 0.5).

import {
  LEVELS, SHARDS_PER_LEVEL, START_HEARTS, PLAYER_SPEED, PLAYER_RADIUS,
  SENTINEL_SPEED, SENTINEL_CHASE_SPEED, SENTINEL_SENSE, TOUCH_RANGE,
  TOUCH_TIME_PENALTY, TOUCH_SCORE_PENALTY, INVULNERABLE_SECONDS,
  BASE_LIGHT, TORCH_LIGHT, TORCH_SECONDS, HOURGLASS_SECONDS,
  SHARD_SCORE, TORCH_SCORE, HOURGLASS_SCORE, LEVEL_CLEAR_SCORE,
  HEART_BONUS_SCORE, ratingFor,
} from './config.js';
import { makeRng } from './random.js';
import {
  generateMaze, bfsDistances, findPath, farthestCell, spreadCells,
  tileGrid, idx,
} from './maze.js';

export const MODES = ['title', 'playing', 'paused', 'levelComplete', 'victory', 'gameOver'];

export function createGame(seed = 1) {
  const game = {
    seed,
    mode: 'title',
    depth: 0,               // index into LEVELS
    hearts: START_HEARTS,
    score: 0,
    timer: 0,               // seconds, whole run
    steps: 0,               // cells entered, whole run
    distance: 0,            // cells travelled, whole run
    shardsTotal: 0,
    touches: 0,
    events: [],             // drained by the shell for sound / toasts
    message: '',
    messageUntil: 0,
    clock: 0,               // animation clock, advances in every mode
    level: null,
  };
  loadLevel(game, 0);
  return game;
}

export function startRun(game) {
  game.hearts = START_HEARTS;
  game.score = 0;
  game.timer = 0;
  game.steps = 0;
  game.distance = 0;
  game.shardsTotal = 0;
  game.touches = 0;
  loadLevel(game, 0);
  game.mode = 'playing';
  say(game, 'Find 3 sun shards, then reach the glowing gate.');
}

export function loadLevel(game, depth) {
  const spec = LEVELS[depth];
  const rng = makeRng(`${game.seed}:depth:${depth}`);
  const maze = generateMaze(spec.cols, spec.rows, rng, spec.braid);
  const start = { x: 0, y: spec.rows - 1 };
  const exit = farthestCell(maze, start.x, start.y);
  const shardCells = spreadCells(maze, start.x, start.y, SHARDS_PER_LEVEL, rng)
    .filter((c) => !(c.x === exit.x && c.y === exit.y));
  while (shardCells.length < SHARDS_PER_LEVEL) {
    shardCells.push(spreadCells(maze, exit.x, exit.y, 1, rng)[0]);
  }
  const taken = new Set([`${start.x},${start.y}`, `${exit.x},${exit.y}`,
    ...shardCells.map((c) => `${c.x},${c.y}`)]);
  const scatter = (count, minDist) => {
    const dist = bfsDistances(maze, start.x, start.y);
    const pool = [];
    for (let y = 0; y < spec.rows; y++) {
      for (let x = 0; x < spec.cols; x++) {
        if (dist[idx(maze, x, y)] >= minDist && !taken.has(`${x},${y}`)) pool.push({ x, y });
      }
    }
    rng.shuffle(pool);
    const picked = pool.slice(0, count);
    for (const p of picked) taken.add(`${p.x},${p.y}`);
    return picked;
  };
  const level = {
    spec,
    maze,
    tiles: tileGrid(maze),
    start,
    exit: { x: exit.x, y: exit.y },
    shards: shardCells.map((c) => ({ ...c, taken: false })),
    torches: scatter(spec.torches, 5).map((c) => ({ ...c, taken: false })),
    hourglasses: scatter(spec.hourglasses, 8).map((c) => ({ ...c, taken: false })),
    sentinels: [],
    explored: new Uint8Array(spec.cols * spec.rows),
    exploredCount: 0,
    player: {
      x: start.x + 0.5, y: start.y + 0.5,
      cellX: start.x, cellY: start.y,
      facing: 1, moving: false, walkPhase: 0,
    },
    route: [],              // click-to-walk waypoints (cell centres)
    invulnerable: 0,
    torchUntil: 0,
    gateWarnedAt: -9,
    particles: [],
    rng,
  };
  // Sentinels wake far from the entrance, spread across the depth.
  for (const cell of spreadCells(maze, start.x, start.y, spec.sentinels, rng, 9)) {
    level.sentinels.push({
      x: cell.x + 0.5, y: cell.y + 0.5,
      home: cell, path: [], waypoint: 0,
      state: 'patrol', repathIn: rng.range(0, 0.8), phase: rng.range(0, Math.PI * 2),
    });
  }
  game.depth = depth;
  game.level = level;
  reveal(game);
  return level;
}

export function shardsHeld(game) {
  return game.level.shards.filter((s) => s.taken).length;
}

export function gateOpen(game) {
  return shardsHeld(game) >= SHARDS_PER_LEVEL;
}

export function lightRadius(game) {
  return game.timer < game.level.torchUntil ? TORCH_LIGHT : BASE_LIGHT;
}

export function exploredFraction(game) {
  return game.level.exploredCount / (game.level.spec.cols * game.level.spec.rows);
}

function say(game, text, seconds = 3.4) {
  game.message = text;
  game.messageUntil = game.clock + seconds;
}

function emit(game, type, data = {}) {
  game.events.push({ type, ...data });
}

export function drainEvents(game) {
  const out = game.events;
  game.events = [];
  return out;
}

// Mark every cell the lantern light can reach as explored. Light travels
// along halls, not through stone: a cell counts when its corridor distance
// (BFS through open passages) is within the radius and it is not far away
// as the crow flies. Explored cells stay dimly visible forever and fill
// the map in the corner.
export function reveal(game) {
  const { level } = game;
  const r = lightRadius(game);
  const dist = bfsDistances(level.maze, level.player.cellX, level.player.cellY);
  let added = 0;
  for (let y = 0; y < level.spec.rows; y++) {
    for (let x = 0; x < level.spec.cols; x++) {
      const i = idx(level.maze, x, y);
      if (level.explored[i] || dist[i] < 0 || dist[i] > Math.ceil(r)) continue;
      if (Math.hypot(x - level.player.cellX, y - level.player.cellY) > r + 0.6) continue;
      level.explored[i] = 1;
      level.exploredCount++;
      added++;
    }
  }
  return added;
}

// Click-to-walk: route with A* through the real maze. Returns the path
// (also stored for the dotted line), or null when the target is unreachable.
export function setRoute(game, cellX, cellY) {
  const { level } = game;
  const path = findPath(level.maze, level.player.cellX, level.player.cellY, cellX, cellY);
  if (!path || path.length < 2) {
    level.route = [];
    return null;
  }
  level.route = path.slice(1).map((c) => ({ x: c.x + 0.5, y: c.y + 0.5, cellX: c.x, cellY: c.y }));
  return path;
}

export function clearRoute(game) {
  game.level.route = [];
}

// Circle-vs-stone collision on the expanded tile grid. Tiles are half a
// cell wide and cell (x, y)'s centre tile is (2x+1, 2y+1), so a position p
// maps to tile coordinate 2p + 0.5 — the +0.25 shift below, in cell units.
function collides(level, x0, y0) {
  const x = x0 + 0.25;
  const y = y0 + 0.25;
  const r = PLAYER_RADIUS;
  const tx0 = Math.floor((x - r) * 2);
  const tx1 = Math.floor((x + r) * 2);
  const ty0 = Math.floor((y - r) * 2);
  const ty1 = Math.floor((y + r) * 2);
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (tx < 0 || ty < 0 || tx >= level.tiles.w || ty >= level.tiles.h) return true;
      if (!level.tiles.tiles[ty * level.tiles.w + tx]) continue;
      // Closest point of the solid tile (in cell coordinates) to the centre.
      const nearX = Math.max(tx / 2, Math.min(x, (tx + 1) / 2));
      const nearY = Math.max(ty / 2, Math.min(y, (ty + 1) / 2));
      if (Math.hypot(x - nearX, y - nearY) < r) return true;
    }
  }
  return false;
}

function movePlayer(game, dx, dy, dt) {
  const { level } = game;
  const p = level.player;
  const len = Math.hypot(dx, dy);
  p.moving = len > 0.01;
  if (!p.moving) return;
  const step = PLAYER_SPEED * dt;
  const vx = (dx / len) * step;
  const vy = (dy / len) * step;
  // Axis-separated so the bearer slides along stone instead of sticking.
  if (!collides(level, p.x + vx, p.y)) p.x += vx;
  if (!collides(level, p.x, p.y + vy)) p.y += vy;
  if (Math.abs(dx) > 0.01) p.facing = dx > 0 ? 1 : -1;
  p.walkPhase += dt * 11;
  game.distance += step;
  const cellX = Math.floor(p.x);
  const cellY = Math.floor(p.y);
  if (cellX !== p.cellX || cellY !== p.cellY) {
    p.cellX = cellX;
    p.cellY = cellY;
    game.steps++;
    reveal(game);
  }
}

function burst(game, x, y, colour, count = 16) {
  const rng = game.level.rng;
  for (let i = 0; i < count; i++) {
    const a = rng.range(0, Math.PI * 2);
    const v = rng.range(0.7, 2.4);
    game.level.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: rng.range(0.35, 0.85), maxLife: 0.85, colour,
      size: rng.range(0.03, 0.075),
    });
  }
}

function collectAt(game, list, kind) {
  const { level } = game;
  const p = level.player;
  for (const item of list) {
    if (item.taken) continue;
    if (Math.hypot(p.x - (item.x + 0.5), p.y - (item.y + 0.5)) > 0.42) continue;
    item.taken = true;
    if (kind === 'shard') {
      game.score += SHARD_SCORE;
      game.shardsTotal++;
      burst(game, item.x + 0.5, item.y + 0.5, '#ffd968', 26);
      const held = shardsHeld(game);
      emit(game, 'shard', { held });
      say(game, gateOpen(game)
        ? 'The gate is open — follow the beacon out!'
        : `Sun shard ${held} of ${SHARDS_PER_LEVEL}. The gate still sleeps.`);
    } else if (kind === 'torch') {
      game.score += TORCH_SCORE;
      level.torchUntil = game.timer + TORCH_SECONDS;
      burst(game, item.x + 0.5, item.y + 0.5, '#ff9a3c', 20);
      reveal(game);
      emit(game, 'torch');
      say(game, `Torch lit — your lantern blazes for ${TORCH_SECONDS} seconds.`);
    } else if (kind === 'hourglass') {
      game.score += HOURGLASS_SCORE;
      game.timer = Math.max(0, game.timer - HOURGLASS_SECONDS);
      burst(game, item.x + 0.5, item.y + 0.5, '#7fe7d2', 20);
      emit(game, 'hourglass');
      say(game, `Hourglass — ${HOURGLASS_SECONDS} seconds fall off the clock.`);
    }
  }
}

function finishLevel(game) {
  game.score += LEVEL_CLEAR_SCORE;
  burst(game, game.level.exit.x + 0.5, game.level.exit.y + 0.5, '#ffe9a3', 60);
  if (game.depth >= LEVELS.length - 1) {
    game.score += game.hearts * HEART_BONUS_SCORE;
    game.mode = 'victory';
    game.rating = ratingFor(game.timer, game.steps, game.hearts);
    emit(game, 'victory');
  } else {
    game.mode = 'levelComplete';
    emit(game, 'levelComplete', { depth: game.depth });
  }
}

export function advanceLevel(game) {
  if (game.mode !== 'levelComplete') return false;
  loadLevel(game, game.depth + 1);
  game.mode = 'playing';
  say(game, `Depth ${game.depth + 1}: ${game.level.spec.name}. Three more shards.`);
  return true;
}

function checkGate(game) {
  const { level } = game;
  const p = level.player;
  const near = Math.hypot(p.x - (level.exit.x + 0.5), p.y - (level.exit.y + 0.5)) < 0.44;
  if (!near) return;
  if (gateOpen(game)) {
    finishLevel(game);
  } else if (game.clock - level.gateWarnedAt > 2.5) {
    level.gateWarnedAt = game.clock;
    emit(game, 'locked');
    say(game, `The gate is sealed. It wants ${SHARDS_PER_LEVEL - shardsHeld(game)} more sun shard(s).`);
  }
}

function moveSentinel(game, s, dt) {
  const { level } = game;
  s.repathIn -= dt;
  const cellX = Math.floor(s.x);
  const cellY = Math.floor(s.y);
  if (s.repathIn <= 0) {
    s.repathIn = 0.75;
    const dist = bfsDistances(level.maze, cellX, cellY);
    const toPlayer = dist[idx(level.maze, level.player.cellX, level.player.cellY)];
    if (toPlayer >= 0 && toPlayer <= SENTINEL_SENSE && game.mode === 'playing') {
      s.state = 'chase';
      const path = findPath(level.maze, cellX, cellY, level.player.cellX, level.player.cellY);
      if (path) { s.path = path.slice(1); s.waypoint = 0; }
    } else {
      if (s.state === 'chase') s.path = [];
      s.state = 'patrol';
      if (!s.path.length || s.waypoint >= s.path.length) {
        // Patrol to a random cell a fair walk away.
        for (let tries = 0; tries < 12; tries++) {
          const tx = level.rng.int(level.spec.cols);
          const ty = level.rng.int(level.spec.rows);
          if (dist[idx(level.maze, tx, ty)] >= 6) {
            const path = findPath(level.maze, cellX, cellY, tx, ty);
            if (path) { s.path = path.slice(1); s.waypoint = 0; }
            break;
          }
        }
      }
    }
  }
  const target = s.path[s.waypoint];
  if (!target) return;
  const tx = target.x + 0.5;
  const ty = target.y + 0.5;
  const dx = tx - s.x;
  const dy = ty - s.y;
  const d = Math.hypot(dx, dy);
  const speed = s.state === 'chase' ? SENTINEL_CHASE_SPEED : SENTINEL_SPEED;
  if (d < 0.06) {
    s.waypoint++;
    return;
  }
  const step = Math.min(d, speed * dt);
  s.x += (dx / d) * step;
  s.y += (dy / d) * step;
  s.phase += dt * 6;
}

function checkSentinelTouch(game) {
  const { level } = game;
  if (level.invulnerable > 0) return;
  const p = level.player;
  for (const s of level.sentinels) {
    if (Math.hypot(p.x - s.x, p.y - s.y) > TOUCH_RANGE) continue;
    game.hearts--;
    game.touches++;
    game.timer += TOUCH_TIME_PENALTY;
    game.score = Math.max(0, game.score - TOUCH_SCORE_PENALTY);
    level.invulnerable = INVULNERABLE_SECONDS;
    clearRoute(game);
    burst(game, p.x, p.y, '#ff5a5a', 24);
    emit(game, 'touch', { hearts: game.hearts });
    if (game.hearts <= 0) {
      game.mode = 'gameOver';
      emit(game, 'gameOver');
    } else {
      say(game, `A sentinel brushes your lantern! −1 heart, +${TOUCH_TIME_PENALTY}s on the clock.`);
    }
    return;
  }
}

// One fixed step of the simulation. `input` is {x, y} in [-1, 1]; keyboard
// input cancels any click-route, otherwise the route is followed.
export function update(game, dt, input = { x: 0, y: 0 }) {
  game.clock += dt;
  const { level } = game;
  // Particles live in every mode so bursts finish behind overlay screens.
  for (const pt of level.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= 0.92;
    pt.vy *= 0.92;
    pt.life -= dt;
  }
  level.particles = level.particles.filter((pt) => pt.life > 0);
  if (game.mode !== 'playing') return;

  game.timer += dt;
  if (level.invulnerable > 0) level.invulnerable -= dt;

  let dx = input.x || 0;
  let dy = input.y || 0;
  if (dx || dy) {
    clearRoute(game);
  } else if (level.route.length) {
    const wp = level.route[0];
    const rx = wp.x - level.player.x;
    const ry = wp.y - level.player.y;
    if (Math.hypot(rx, ry) < 0.09) {
      level.route.shift();
    } else {
      dx = rx;
      dy = ry;
    }
  }
  movePlayer(game, dx, dy, dt);
  reveal(game);
  collectAt(game, level.shards, 'shard');
  collectAt(game, level.torches, 'torch');
  collectAt(game, level.hourglasses, 'hourglass');
  for (const s of level.sentinels) moveSentinel(game, s, dt);
  checkSentinelTouch(game);
  if (game.mode === 'playing') checkGate(game);
}

export function togglePause(game) {
  if (game.mode === 'playing') game.mode = 'paused';
  else if (game.mode === 'paused') game.mode = 'playing';
  return game.mode;
}

export function runSummary(game) {
  return {
    seed: game.seed,
    depth: game.depth + 1,
    hearts: game.hearts,
    score: game.score,
    seconds: Math.floor(game.timer),
    steps: game.steps,
    distance: Math.round(game.distance),
    shards: game.shardsTotal,
    touches: game.touches,
    rating: game.rating ?? ratingFor(game.timer, game.steps, game.hearts),
  };
}
