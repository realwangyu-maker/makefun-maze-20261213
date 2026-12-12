// Deterministic screenshot staging (?shot=start|play|deep|end&seed=N).
//
// Nothing here fakes a frame: an autopilot walks the real maze through the
// real rules — A* routes, the same update() step, the same pickups, fog,
// sentinels and clock a player gets — and stops at a photogenic moment.
// The bearer is shielded from sentinel touches while staging (invulnerable)
// so the scene is identical on every machine; hearts are then set to a
// plausible mid-run value for the frame.

import { startRun, update, setRoute, advanceLevel, shardsHeld, gateOpen } from './world.js';
import { bfsDistances, idx } from './maze.js';

const DT = 1 / 30;

function walkRoute(game, cellX, cellY, maxSeconds = 90) {
  if (!setRoute(game, cellX, cellY)) return false;
  let t = 0;
  while (game.level.route.length && game.mode === 'playing' && t < maxSeconds) {
    game.level.invulnerable = Math.max(game.level.invulnerable, 1);
    update(game, DT, { x: 0, y: 0 });
    t += DT;
  }
  return true;
}

function nearestShard(game) {
  const { level } = game;
  const dist = bfsDistances(level.maze, level.player.cellX, level.player.cellY);
  let best = null;
  let bestD = Infinity;
  for (const s of level.shards) {
    if (s.taken) continue;
    const d = dist[idx(level.maze, s.x, s.y)];
    if (d < bestD) { bestD = d; best = s; }
  }
  return best;
}

function collectShard(game) {
  const shard = nearestShard(game);
  if (shard) walkRoute(game, shard.x, shard.y);
}

function clearDepth(game) {
  let guard = 0;
  while (!gateOpen(game) && guard++ < 6) collectShard(game);
  walkRoute(game, game.level.exit.x, game.level.exit.y);
}

function settle(game, seconds = 0.6) {
  // Let particles bloom and sentinels drift into frame, clock still honest.
  for (let t = 0; t < seconds; t += DT) {
    game.level.invulnerable = Math.max(game.level.invulnerable, 1);
    update(game, DT, { x: 0, y: 0 });
  }
}

export function stageShot(game, shot) {
  if (shot === 'start') {
    // Title over the first depth after a short walk in, so the lantern has
    // charted a good patch of maze behind the lettering.
    startRun(game);
    const shard = nearestShard(game);
    if (shard) {
      setRoute(game, shard.x, shard.y);
      for (let t = 0; t < 5.2 && game.level.route.length > 3; t += DT) {
        game.level.invulnerable = Math.max(game.level.invulnerable, 1);
        update(game, DT, { x: 0, y: 0 });
      }
    }
    game.level.route = [];
    game.level.invulnerable = 0;
    game.mode = 'title';
    game.message = '';
    return game;
  }
  if (shot === 'play') {
    startRun(game);
    collectShard(game);
    // Head for the next shard and stop mid-route, thread still drawn.
    const next = nearestShard(game);
    if (next) {
      setRoute(game, next.x, next.y);
      let t = 0;
      while (game.level.route.length > 8 && t < 20) {
        game.level.invulnerable = Math.max(game.level.invulnerable, 1);
        update(game, DT, { x: 0, y: 0 });
        t += DT;
      }
    }
    game.hearts = 3;
    settle(game, 0.35);
    game.level.invulnerable = 0;
    game.message = 'One shard lit — follow the thread to the next.';
    game.messageUntil = game.clock + 30;
    return game;
  }
  if (shot === 'deep') {
    startRun(game);
    clearDepth(game);
    advanceLevel(game);
    clearDepth(game);
    advanceLevel(game);
    collectShard(game);
    // Home in on the nearest sentinel so the deep frame has teeth in it.
    // It patrols meanwhile — and hunts once the lantern is close — so
    // re-route every second and stop a few cells short: visible, hunting,
    // not touching.
    const nearestSentinel = () => Math.min(...game.level.sentinels.map((s) =>
      Math.hypot(s.x - game.level.player.x, s.y - game.level.player.y)));
    // Keep homing until a sentinel is close AND on charted ground, so the
    // frame plainly shows the hunt rather than a wall of dark.
    const sentinelInView = () => game.level.sentinels.some((s) =>
      Math.hypot(s.x - game.level.player.x, s.y - game.level.player.y) <= 4.4 &&
      game.level.explored[Math.floor(s.y) * game.level.spec.cols + Math.floor(s.x)]);
    for (let t = 0; t < 90 && !sentinelInView(); t += DT) {
      if (Math.round(t / DT) % 30 === 0) {
        const { level } = game;
        const dist = bfsDistances(level.maze, level.player.cellX, level.player.cellY);
        let target = null;
        let bestD = Infinity;
        for (const s of level.sentinels) {
          const d = dist[idx(level.maze, Math.floor(s.x), Math.floor(s.y))];
          if (d < bestD) { bestD = d; target = s; }
        }
        if (target) setRoute(game, Math.floor(target.x), Math.floor(target.y));
      }
      game.level.invulnerable = Math.max(game.level.invulnerable, 1);
      update(game, DT, { x: 0, y: 0 });
    }
    game.level.route = [];
    game.hearts = 2;
    settle(game, 0.5);
    game.level.invulnerable = 0;
    game.message = 'Depth 3 — the sentinels hunt by lantern-light.';
    game.messageUntil = game.clock + 30;
    return game;
  }
  if (shot === 'end') {
    startRun(game);
    clearDepth(game);
    advanceLevel(game);
    clearDepth(game);
    advanceLevel(game);
    clearDepth(game);
    game.hearts = Math.max(2, game.hearts);
    game.message = '';
    return game;
  }
  return game;
}

export const SHOT_NAMES = ['start', 'play', 'deep', 'end'];
export { shardsHeld };
