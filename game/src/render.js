// Canvas renderer for The Lantern Vault. Everything is drawn with paths and
// gradients — no images, no fonts to load — so the game plays offline from
// plain static files. Logical view is 1280x720: maze on the left 896px,
// the lantern-keeper's ledger (HUD + filling map) on the right.

import {
  VIEW, PANEL_X, PANEL_W, CELL_PX, BUTTONS, SHARDS_PER_LEVEL, formatTime,
} from './config.js';
import { tileHash } from './random.js';
import { idx, WALL } from './maze.js';
import { shardsHeld, gateOpen, lightRadius, exploredFraction } from './world.js';

const GOLD = '#ffd968';
const PARCHMENT = '#f3e5c3';
const INK = '#14101f';

export function cameraFor(game) {
  const { spec, player } = game.level;
  const mazeW = spec.cols * CELL_PX;
  const mazeH = spec.rows * CELL_PX;
  const clampCam = (focus, view, total) =>
    total <= view ? (view - total) / 2 : Math.min(0, Math.max(view - total, view / 2 - focus));
  return {
    ox: clampCam(player.x * CELL_PX, VIEW.mazeWidth, mazeW),
    oy: clampCam(player.y * CELL_PX, VIEW.height, mazeH),
  };
}

export function screenToCell(game, sx, sy) {
  const cam = cameraFor(game);
  return {
    x: Math.floor((sx - cam.ox) / CELL_PX),
    y: Math.floor((sy - cam.oy) / CELL_PX),
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, { size = 16, colour = PARCHMENT, align = 'left', weight = 600, font = 'system-ui, sans-serif' } = {}) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

// ------------------------------------------------------------------ stone
function drawTiles(ctx, game, cam) {
  const { tiles, spec } = game.level;
  const t = CELL_PX / 2;
  for (let ty = 0; ty < tiles.h; ty++) {
    for (let tx = 0; tx < tiles.w; tx++) {
      // Tiles are half a cell; cell (0,0)'s centre tile is (1,1), so the
      // tile grid sits a quarter-cell up-left of the cell grid.
      const x = cam.ox + tx * t - t / 2;
      const y = cam.oy + ty * t - t / 2;
      if (x + t < 0 || y + t < 0 || x > VIEW.mazeWidth || y > VIEW.height) continue;
      const h1 = tileHash(tx, ty, game.depth);
      const h2 = tileHash(ty, tx, game.depth + 7);
      if (tiles.tiles[ty * tiles.w + tx]) {
        // Dressed stone block: varied slate-blue, bevelled top, hair cracks.
        const light = 35 + h1 * 12;
        ctx.fillStyle = `hsl(${232 + h2 * 22}, ${26 + h1 * 14}%, ${light}%)`;
        ctx.fillRect(x, y, t + 1, t + 1);
        ctx.fillStyle = `hsla(220, 40%, ${light + 22}%, 0.55)`;
        ctx.fillRect(x, y, t + 1, 3);
        ctx.fillStyle = 'rgba(6,8,18,0.5)';
        ctx.fillRect(x, y + t - 3, t + 1, 3);
        ctx.strokeStyle = 'rgba(10,12,26,0.65)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, t - 1, t - 1);
        if (h2 > 0.88) { // crack
          ctx.strokeStyle = 'rgba(12,14,28,0.7)';
          ctx.beginPath();
          ctx.moveTo(x + t * h1, y + 3);
          ctx.lineTo(x + t * (0.3 + h2 * 0.4), y + t * 0.55);
          ctx.lineTo(x + t * (0.15 + h1 * 0.5), y + t - 3);
          ctx.stroke();
        }
        if (h1 > 0.92) { // moss in the joints
          ctx.fillStyle = 'rgba(96,168,110,0.5)';
          ctx.beginPath();
          ctx.arc(x + t * h2, y + t * (1 - h1), 3.4, 0, Math.PI * 2);
          ctx.arc(x + t * h2 + 5, y + t * (1 - h1) + 2, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Worn flagstone floor, warmer where the vault's old braziers stood.
        const warm = tileHash(Math.floor(tx / 2), Math.floor(ty / 2), 31) > 0.9;
        ctx.fillStyle = warm
          ? `hsl(36, 32%, ${24 + h1 * 6}%)`
          : `hsl(${238 + h2 * 16}, 26%, ${20 + h1 * 6}%)`;
        ctx.fillRect(x, y, t + 1, t + 1);
        ctx.strokeStyle = 'rgba(8,10,22,0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, t - 1, t - 1);
        if (h2 > 0.965) { // a faded ward-rune
          ctx.strokeStyle = 'rgba(255,217,104,0.28)';
          ctx.beginPath();
          ctx.arc(x + t / 2, y + t / 2, t * 0.3, 0, Math.PI * 2);
          ctx.moveTo(x + t / 2, y + t * 0.2);
          ctx.lineTo(x + t / 2, y + t * 0.8);
          ctx.stroke();
        }
      }
    }
  }
  void spec;
}

// ------------------------------------------------------------------ actors
function glow(ctx, x, y, r, colour, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, colour);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawShard(ctx, x, y, clock, taken) {
  if (taken) return;
  const bob = Math.sin(clock * 2.6 + x) * 3;
  glow(ctx, x, y + bob, 42, 'rgba(255,190,60,0.85)', 0.55);
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(Math.sin(clock * 1.8) * 0.22);
  const grad = ctx.createLinearGradient(0, -16, 0, 16);
  grad.addColorStop(0, '#fff3c4');
  grad.addColorStop(0.5, GOLD);
  grad.addColorStop(1, '#e08a1e');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(10, 0);
  ctx.lineTo(0, 17);
  ctx.lineTo(-10, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#fff8dd';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.lineTo(0, 17);
  ctx.moveTo(-10, 0);
  ctx.lineTo(10, 0);
  ctx.strokeStyle = 'rgba(146,84,10,0.65)';
  ctx.stroke();
  ctx.restore();
}

function drawTorch(ctx, x, y, clock) {
  glow(ctx, x, y - 8, 34, 'rgba(255,140,50,0.9)', 0.5);
  ctx.strokeStyle = '#7a4a22';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y + 14);
  ctx.lineTo(x, y - 2);
  ctx.stroke();
  const flick = Math.sin(clock * 11 + x * 0.1) * 2;
  const flame = ctx.createRadialGradient(x, y - 10, 1, x, y - 10, 13);
  flame.addColorStop(0, '#fff6cf');
  flame.addColorStop(0.55, '#ffb03c');
  flame.addColorStop(1, 'rgba(230,90,20,0)');
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.ellipse(x + flick * 0.4, y - 11, 7, 12 + flick, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawHourglass(ctx, x, y, clock) {
  glow(ctx, x, y, 32, 'rgba(90,230,205,0.8)', 0.45);
  ctx.save();
  ctx.translate(x, y + Math.sin(clock * 2.2 + y) * 2);
  ctx.fillStyle = '#173b3a';
  ctx.strokeStyle = '#7fe7d2';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-9, -14);
  ctx.lineTo(9, -14);
  ctx.lineTo(3, 0);
  ctx.lineTo(9, 14);
  ctx.lineTo(-9, 14);
  ctx.lineTo(-3, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#a9f5e4';
  ctx.beginPath();
  ctx.moveTo(-6, -11);
  ctx.lineTo(6, -11);
  ctx.lineTo(0, -2);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(-6, 10, 12, 3);
  ctx.restore();
}

function drawGate(ctx, game, x, y, clock) {
  const open = gateOpen(game);
  const pulse = 0.75 + Math.sin(clock * 3) * 0.25;
  glow(ctx, x, y, 74, open ? 'rgba(120,255,205,0.9)' : 'rgba(255,205,90,0.8)', 0.5 * pulse);
  // Portal
  const portal = ctx.createLinearGradient(x, y - 34, x, y + 34);
  if (open) {
    portal.addColorStop(0, '#d8fff0');
    portal.addColorStop(0.55, '#4fe0b0');
    portal.addColorStop(1, '#157a63');
  } else {
    portal.addColorStop(0, '#5b5470');
    portal.addColorStop(1, '#241f38');
  }
  ctx.fillStyle = portal;
  roundRect(ctx, x - 17, y - 32, 34, 64, 16);
  ctx.fill();
  if (open) {
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = '#eafff6';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const yy = y - 24 + ((clock * 26 + i * 20) % 52);
      ctx.beginPath();
      ctx.moveTo(x - 11, yy);
      ctx.quadraticCurveTo(x, yy - 7, x + 11, yy);
      ctx.stroke();
    }
    ctx.restore();
  }
  // Stone arch
  ctx.strokeStyle = '#8d86ad';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(x - 22, y + 34);
  ctx.lineTo(x - 22, y - 14);
  ctx.arc(x, y - 14, 22, Math.PI, 0);
  ctx.lineTo(x + 22, y + 34);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(20,16,40,0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x - 22, y + 34);
  ctx.lineTo(x - 22, y - 14);
  ctx.arc(x, y - 14, 22, Math.PI, 0);
  ctx.lineTo(x + 22, y + 34);
  ctx.stroke();
  // Keystone sun
  ctx.fillStyle = open ? '#a9f5d8' : GOLD;
  ctx.beginPath();
  ctx.arc(x, y - 38, 6, 0, Math.PI * 2);
  ctx.fill();
  if (!open) {
    // Chains across a sealed gate, one link per missing shard.
    ctx.strokeStyle = '#c9c2e0';
    ctx.lineWidth = 3;
    for (const dy of [-12, 8]) {
      ctx.beginPath();
      ctx.moveTo(x - 20, y + dy);
      ctx.quadraticCurveTo(x, y + dy + 9, x + 20, y + dy);
      ctx.stroke();
    }
    ctx.fillStyle = '#2c2647';
    roundRect(ctx, x - 9, y - 6, 18, 16, 3);
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(x, y + 1, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSentinel(ctx, s, x, y, clock) {
  const bob = Math.sin(s.phase) * 2.2;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(x, y + 17, 15, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  glow(ctx, x, y, 40, 'rgba(190,40,70,0.75)', s.state === 'chase' ? 0.5 : 0.28);
  // Tattered cloak
  const cloak = ctx.createLinearGradient(x, y - 20, x, y + 20);
  cloak.addColorStop(0, '#3a2340');
  cloak.addColorStop(1, '#120a1e');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(x, y - 21 + bob);
  ctx.quadraticCurveTo(x + 16, y - 12 + bob, x + 14, y + 16);
  ctx.lineTo(x + 8, y + 11);
  ctx.lineTo(x + 3, y + 18);
  ctx.lineTo(x - 3, y + 11);
  ctx.lineTo(x - 9, y + 18);
  ctx.lineTo(x - 14, y + 15);
  ctx.quadraticCurveTo(x - 16, y - 12 + bob, x, y - 21 + bob);
  ctx.fill();
  ctx.strokeStyle = 'rgba(220,120,160,0.4)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Pale mask, ember eyes
  ctx.fillStyle = '#e8ddcb';
  ctx.beginPath();
  ctx.ellipse(x, y - 11 + bob, 7.5, 9.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff3355';
  const eyeGlow = 0.7 + Math.sin(clock * 5 + s.phase) * 0.3;
  ctx.globalAlpha = eyeGlow;
  ctx.beginPath();
  ctx.arc(x - 3, y - 12 + bob, 1.9, 0, Math.PI * 2);
  ctx.arc(x + 3, y - 12 + bob, 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#4a3b33';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x - 2.5, y - 4 + bob);
  ctx.lineTo(x + 2.5, y - 4 + bob);
  ctx.stroke();
  if (s.state === 'chase') {
    text(ctx, '!', x, y - 34 + bob, { size: 22, colour: '#ff5a72', align: 'center', weight: 900 });
  }
}

function drawPlayer(ctx, game, x, y, clock) {
  const p = game.level.player;
  const invuln = game.level.invulnerable > 0;
  if (invuln && Math.floor(clock * 10) % 2 === 0) ctx.globalAlpha = 0.45;
  const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * 3 : Math.sin(clock * 2) * 1.2;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath();
  ctx.ellipse(x, y + 18, 15, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cloak
  const cloak = ctx.createLinearGradient(x, y - 20, x, y + 20);
  cloak.addColorStop(0, '#1f7a72');
  cloak.addColorStop(1, '#0c3a3e');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(x, y - 20 - bob);
  ctx.quadraticCurveTo(x + 15, y - 10 - bob, x + 13, y + 17);
  ctx.quadraticCurveTo(x, y + 21, x - 13, y + 17);
  ctx.quadraticCurveTo(x - 15, y - 10 - bob, x, y - 20 - bob);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 12, y + 15);
  ctx.quadraticCurveTo(x, y + 19, x + 12, y + 15);
  ctx.stroke();
  // Hood and face
  ctx.fillStyle = '#155e57';
  ctx.beginPath();
  ctx.arc(x, y - 13 - bob, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath();
  ctx.arc(x + p.facing * 1.5, y - 11 - bob, 6.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a1c14';
  ctx.beginPath();
  ctx.arc(x + p.facing * 4, y - 12 - bob, 1.4, 0, Math.PI * 2);
  ctx.fill();
  // Scarf
  ctx.fillStyle = '#e0574f';
  roundRect(ctx, x - 8, y - 5 - bob, 16, 5, 2.5);
  ctx.fill();
  // The lantern, held out toward the facing side
  const lx = x + p.facing * 17;
  const ly = y + 4 - bob + Math.sin(clock * 3.1) * 1.6;
  ctx.strokeStyle = '#f2c79b';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + p.facing * 8, y + 2 - bob);
  ctx.lineTo(lx, ly - 6);
  ctx.stroke();
  glow(ctx, lx, ly, 52, 'rgba(255,190,80,0.95)', 0.75);
  ctx.fillStyle = '#3a2c18';
  roundRect(ctx, lx - 6, ly - 8, 12, 16, 3);
  ctx.fill();
  const flame = ctx.createRadialGradient(lx, ly, 0.5, lx, ly, 8);
  flame.addColorStop(0, '#fff8d8');
  flame.addColorStop(0.6, '#ffc44d');
  flame.addColorStop(1, 'rgba(240,120,30,0.15)');
  ctx.fillStyle = flame;
  roundRect(ctx, lx - 4, ly - 6, 8, 12, 2);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.6;
  roundRect(ctx, lx - 6, ly - 8, 12, 16, 3);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------------ scene
function drawScene(ctx, game, clock) {
  const { level } = game;
  const cam = cameraFor(game);
  const px = cam.ox + level.player.x * CELL_PX;
  const py = cam.oy + level.player.y * CELL_PX;
  const toScreen = (cx, cy) => [cam.ox + (cx + 0.5) * CELL_PX, cam.oy + (cy + 0.5) * CELL_PX];

  const bg = ctx.createRadialGradient(VIEW.mazeWidth / 2, VIEW.height / 2, 80, VIEW.mazeWidth / 2, VIEW.height / 2, 720);
  bg.addColorStop(0, '#1b1830');
  bg.addColorStop(1, '#07060f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW.mazeWidth, VIEW.height);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, VIEW.mazeWidth, VIEW.height);
  ctx.clip();
  drawTiles(ctx, game, cam);

  // Click-route: a dotted golden thread through the maze.
  if (level.route.length) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,217,104,0.9)';
    ctx.lineWidth = 3.4;
    ctx.setLineDash([1, 11]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (const wp of level.route) ctx.lineTo(cam.ox + wp.x * CELL_PX, cam.oy + wp.y * CELL_PX);
    ctx.stroke();
    const end = level.route[level.route.length - 1];
    ctx.setLineDash([]);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cam.ox + end.x * CELL_PX, cam.oy + end.y * CELL_PX, 10 + Math.sin(clock * 4) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (const t of level.torches) if (!t.taken) drawTorch(ctx, ...toScreen(t.x, t.y), clock);
  for (const h of level.hourglasses) if (!h.taken) drawHourglass(ctx, ...toScreen(h.x, h.y), clock);
  for (const s of level.shards) drawShard(ctx, ...toScreen(s.x, s.y), clock, s.taken);
  drawGate(ctx, game, ...toScreen(level.exit.x, level.exit.y), clock);
  for (const s of level.sentinels) {
    drawSentinel(ctx, s, cam.ox + s.x * CELL_PX, cam.oy + s.y * CELL_PX, clock);
  }

  // Unexplored stone is swallowed by the dark; explored cells stay dim.
  for (let y = 0; y < level.spec.rows; y++) {
    for (let x = 0; x < level.spec.cols; x++) {
      if (level.explored[idx(level.maze, x, y)]) continue;
      // On the title screen the whole vault ghosts through as a backdrop.
      ctx.fillStyle = game.mode === 'title' ? 'rgba(5,5,14,0.42)' : 'rgba(5,5,14,0.84)';
      ctx.fillRect(cam.ox + x * CELL_PX - 1, cam.oy + y * CELL_PX - 1, CELL_PX + 2, CELL_PX + 2);
    }
  }

  // Lantern light: bright heart, long falloff into gloom.
  const lightPx = lightRadius(game) * CELL_PX;
  const flicker = 1 + Math.sin(clock * 7.3) * 0.016 + Math.sin(clock * 13.7) * 0.01;
  const dark = ctx.createRadialGradient(px, py, lightPx * 0.42 * flicker, px, py, lightPx * 1.28 * flicker);
  dark.addColorStop(0, 'rgba(4,5,14,0)');
  dark.addColorStop(0.62, 'rgba(4,5,14,0.16)');
  dark.addColorStop(1, 'rgba(3,3,10,0.66)');
  ctx.fillStyle = game.mode === 'title' ? 'rgba(4,5,14,0.16)' : dark;
  ctx.fillRect(0, 0, VIEW.mazeWidth, VIEW.height);
  glow(ctx, px, py, lightPx * 0.95, 'rgba(255,176,72,0.55)', 0.4);

  // Ember eyes in the gloom: sentinels near enough redraw over the fog, so
  // a hunter is a threat you can see coming. Shards glimmer likewise.
  for (const s of level.sentinels) {
    const d = Math.hypot(s.x - level.player.x, s.y - level.player.y);
    if (d > 6.5) continue;
    ctx.save();
    ctx.globalAlpha = d < 3.4 ? 1 : 0.72;
    drawSentinel(ctx, s, cam.ox + s.x * CELL_PX, cam.oy + s.y * CELL_PX, clock);
    ctx.restore();
  }
  for (const s of level.shards) {
    if (s.taken) continue;
    const d = Math.hypot(s.x + 0.5 - level.player.x, s.y + 0.5 - level.player.y);
    if (d > 8) continue;
    const [sx, sy] = toScreen(s.x, s.y);
    glow(ctx, sx, sy, 30, 'rgba(255,190,60,0.9)', 0.5);
    drawShard(ctx, sx, sy, clock, false);
  }

  // The gate itself, when near, stands out of the gloom too.
  if (Math.hypot(level.exit.x + 0.5 - level.player.x, level.exit.y + 0.5 - level.player.y) < 9) {
    const [ex, ey] = toScreen(level.exit.x, level.exit.y);
    drawGate(ctx, game, ex, ey, clock);
  }
  // The gate's beacon burns through the dark — the way out is always marked.
  const [gx, gy] = toScreen(level.exit.x, level.exit.y);
  const beam = ctx.createLinearGradient(gx, gy - 260, gx, gy);
  beam.addColorStop(0, 'rgba(255,220,130,0)');
  beam.addColorStop(1, gateOpen(game) ? 'rgba(140,255,210,0.4)' : 'rgba(255,210,110,0.34)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(gx - 5, gy);
  ctx.lineTo(gx - 20, gy - 260);
  ctx.lineTo(gx + 20, gy - 260);
  ctx.lineTo(gx + 5, gy);
  ctx.closePath();
  ctx.fill();
  drawGateLabel(ctx, game, gx, gy, clock);

  // Shard labels where the map has been earned.
  for (const s of level.shards) {
    if (s.taken || !level.explored[idx(level.maze, s.x, s.y)]) continue;
    const [sx, sy] = toScreen(s.x, s.y);
    text(ctx, 'SUN SHARD', sx, sy + 30, { size: 11, colour: GOLD, align: 'center', weight: 800 });
  }

  // Objective arrow at the lantern's edge.
  if (game.mode === 'playing') drawObjectiveArrow(ctx, game, px, py, clock);

  for (const pt of level.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.colour;
    ctx.beginPath();
    ctx.arc(cam.ox + pt.x * CELL_PX, cam.oy + pt.y * CELL_PX, pt.size * CELL_PX, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawPlayer(ctx, game, px, py, clock);

  // Vignette
  const vig = ctx.createRadialGradient(VIEW.mazeWidth / 2, VIEW.height / 2, 300, VIEW.mazeWidth / 2, VIEW.height / 2, 760);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW.mazeWidth, VIEW.height);
  ctx.restore();
}

function drawGateLabel(ctx, game, gx, gy, clock) {
  const open = gateOpen(game);
  const label = open ? '✦ EXIT GATE — OPEN ✦' : `EXIT GATE · ${shardsHeld(game)}/${SHARDS_PER_LEVEL} SHARDS`;
  ctx.font = '800 13px system-ui, sans-serif';
  const w = ctx.measureText(label).width + 22;
  const offscreen = gx < 0 || gx > VIEW.mazeWidth || gy < 0 || gy > VIEW.height;
  const shown = offscreen
    ? `${gx > VIEW.mazeWidth ? '▶ ' : gx < 0 ? '◀ ' : ''}${label}${gx > VIEW.mazeWidth ? '' : gx < 0 ? '' : gy < 0 ? ' ▲' : ' ▼'}`
    : label;
  const ww = offscreen ? ctx.measureText(shown).width + 22 : w;
  const lx = Math.max(8, Math.min(VIEW.mazeWidth - ww - 8, gx - ww / 2));
  const ly = Math.max(10, Math.min(VIEW.height - 40, gy - 62 + Math.sin(clock * 2.4) * 2));
  ctx.fillStyle = 'rgba(16,12,32,0.86)';
  roundRect(ctx, lx, ly, ww, 26, 13);
  ctx.fill();
  ctx.strokeStyle = open ? '#5fe8b8' : GOLD;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  text(ctx, shown, lx + ww / 2, ly + 13.5, { size: 13, colour: open ? '#a9f5d8' : GOLD, align: 'center', weight: 800 });
}

function drawObjectiveArrow(ctx, game, px, py, clock) {
  const { level } = game;
  const open = gateOpen(game);
  let target = level.exit;
  let label = 'GATE';
  if (!open) {
    let best = Infinity;
    for (const s of level.shards) {
      if (s.taken) continue;
      const d = Math.hypot(s.x + 0.5 - level.player.x, s.y + 0.5 - level.player.y);
      if (d < best) { best = d; target = s; }
    }
    label = 'SHARD';
  }
  const angle = Math.atan2(target.y + 0.5 - level.player.y, target.x + 0.5 - level.player.x);
  const r = lightRadius(game) * CELL_PX * 0.86 + Math.sin(clock * 3.4) * 4;
  const ax = px + Math.cos(angle) * r;
  const ay = py + Math.sin(angle) * r;
  if (ax < 26 || ax > VIEW.mazeWidth - 26 || ay < 26 || ay > VIEW.height - 26) return;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle);
  ctx.fillStyle = open ? '#5fe8b8' : GOLD;
  ctx.beginPath();
  ctx.moveTo(13, 0);
  ctx.lineTo(-8, -8);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-8, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(ctx, label, ax, ay + 22, { size: 11, colour: open ? '#a9f5d8' : GOLD, align: 'center', weight: 800 });
}

// ------------------------------------------------------------------ panel
function drawHeart(ctx, x, y, filled) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = filled ? '#ff5a72' : 'rgba(140,130,170,0.35)';
  ctx.beginPath();
  ctx.moveTo(0, 9);
  ctx.bezierCurveTo(-13, -2, -8, -13, 0, -6);
  ctx.bezierCurveTo(8, -13, 13, -2, 0, 9);
  ctx.fill();
  if (filled) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(-4, -5, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMinimap(ctx, game, x, y, w, clock) {
  const { level } = game;
  const cell = Math.min(w / level.spec.cols, 196 / level.spec.rows);
  const mapW = cell * level.spec.cols;
  const mapH = cell * level.spec.rows;
  const mx = x + (w - mapW) / 2;
  ctx.fillStyle = '#0d0b1c';
  roundRect(ctx, mx - 8, y - 8, mapW + 16, mapH + 16, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,104,0.45)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  for (let cy = 0; cy < level.spec.rows; cy++) {
    for (let cx = 0; cx < level.spec.cols; cx++) {
      const seen = level.explored[idx(level.maze, cx, cy)];
      ctx.fillStyle = seen ? '#cbb98a' : '#1d1930';
      ctx.fillRect(mx + cx * cell, y + cy * cell, cell - 0.6, cell - 0.6);
      if (!seen) continue;
      // Ink the walls the lantern has actually revealed.
      const walls = level.maze.cells[idx(level.maze, cx, cy)];
      ctx.strokeStyle = '#4a3d28';
      ctx.lineWidth = Math.max(1, cell * 0.16);
      ctx.beginPath();
      if (walls & WALL.N) { ctx.moveTo(mx + cx * cell, y + cy * cell); ctx.lineTo(mx + (cx + 1) * cell, y + cy * cell); }
      if (walls & WALL.W) { ctx.moveTo(mx + cx * cell, y + cy * cell); ctx.lineTo(mx + cx * cell, y + (cy + 1) * cell); }
      if (walls & WALL.E) { ctx.moveTo(mx + (cx + 1) * cell, y + cy * cell); ctx.lineTo(mx + (cx + 1) * cell, y + (cy + 1) * cell); }
      if (walls & WALL.S) { ctx.moveTo(mx + cx * cell, y + (cy + 1) * cell); ctx.lineTo(mx + (cx + 1) * cell, y + (cy + 1) * cell); }
      ctx.stroke();
    }
  }
  const dot = (cx, cy, colour, r) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(mx + (cx + 0.5) * cell, y + (cy + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const s of level.shards) {
    if (!s.taken && level.explored[idx(level.maze, s.x, s.y)]) dot(s.x, s.y, '#e08a1e', Math.max(2.6, cell * 0.3));
  }
  if (level.explored[idx(level.maze, level.exit.x, level.exit.y)]) {
    dot(level.exit.x, level.exit.y, gateOpen(game) ? '#2ee6a8' : '#ffcf4d', Math.max(3.2, cell * 0.38));
  }
  const pulse = 1 + Math.sin(clock * 4.4) * 0.25;
  dot(level.player.cellX, level.player.cellY, '#fff3c4', Math.max(3, cell * 0.34) * pulse);
  ctx.strokeStyle = '#e0574f';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(mx + (level.player.cellX + 0.5) * cell, y + (level.player.cellY + 0.5) * cell, Math.max(4.4, cell * 0.5) * pulse, 0, Math.PI * 2);
  ctx.stroke();
  return mapH + 16;
}

function drawPanel(ctx, game, clock, ui) {
  const x = PANEL_X;
  const grad = ctx.createLinearGradient(x, 0, VIEW.width, VIEW.height);
  grad.addColorStop(0, '#241d42');
  grad.addColorStop(0.55, '#191331');
  grad.addColorStop(1, '#100c24');
  ctx.fillStyle = grad;
  ctx.fillRect(x, 0, PANEL_W, VIEW.height);
  ctx.fillStyle = GOLD;
  ctx.fillRect(x, 0, 3, VIEW.height);

  const lx = x + 24;
  const innerW = PANEL_W - 48;
  text(ctx, 'THE LANTERN VAULT', lx, 34, { size: 21, colour: GOLD, weight: 900, font: 'Georgia, "Times New Roman", serif' });
  text(ctx, `Depth ${game.depth + 1} of 3 — ${game.level.spec.name}`, lx, 60, { size: 13.5, colour: '#cbbfe8' });

  // The run, timed and counted.
  const stats = [
    ['⏱ TIME', formatTime(game.timer)],
    ['👣 STEPS', String(game.steps)],
    ['★ SCORE', String(game.score)],
  ];
  stats.forEach(([label, value], i) => {
    const sx = lx + i * (innerW / 3);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    roundRect(ctx, sx, 78, innerW / 3 - 8, 58, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,104,0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();
    text(ctx, label, sx + 12, 96, { size: 11.5, colour: '#b7a9dd', weight: 800 });
    text(ctx, value, sx + 12, 119, { size: 24, colour: '#fff6dd', weight: 900 });
  });

  // Hearts and shards
  text(ctx, 'HEARTS', lx, 158, { size: 11.5, colour: '#b7a9dd', weight: 800 });
  for (let i = 0; i < 3; i++) drawHeart(ctx, lx + 78 + i * 30, 158, i < game.hearts);
  text(ctx, 'SUN SHARDS', lx + 182, 158, { size: 11.5, colour: '#b7a9dd', weight: 800 });
  for (let i = 0; i < SHARDS_PER_LEVEL; i++) {
    const held = i < shardsHeld(game);
    ctx.save();
    ctx.translate(lx + 268 + i * 26, 158);
    ctx.fillStyle = held ? GOLD : 'rgba(140,130,170,0.35)';
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(6, 0);
    ctx.lineTo(0, 10);
    ctx.lineTo(-6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  text(ctx, `${shardsHeld(game)}/${SHARDS_PER_LEVEL}`, lx + innerW, 158, { size: 15, colour: GOLD, align: 'right', weight: 900 });

  // Objective
  ctx.fillStyle = gateOpen(game) ? 'rgba(46,230,168,0.14)' : 'rgba(255,217,104,0.1)';
  roundRect(ctx, lx, 178, innerW, 44, 10);
  ctx.fill();
  ctx.strokeStyle = gateOpen(game) ? 'rgba(46,230,168,0.6)' : 'rgba(255,217,104,0.45)';
  ctx.stroke();
  text(ctx, gateOpen(game)
    ? '✦ Gate open — follow the beacon and escape!'
    : `Gather ${SHARDS_PER_LEVEL - shardsHeld(game)} more sun shard(s) to unseal the gate.`,
  lx + innerW / 2, 200, { size: 14.5, colour: gateOpen(game) ? '#a9f5d8' : '#ffe9a3', align: 'center', weight: 700 });

  // The map that fills as you go.
  const pct = Math.round(exploredFraction(game) * 100);
  text(ctx, '🗺 MAP — fills as you explore', lx, 246, { size: 14, colour: PARCHMENT, weight: 800 });
  text(ctx, `${pct}% charted`, lx + innerW, 246, { size: 13, colour: '#b7a9dd', align: 'right', weight: 700 });
  const mapH = drawMinimap(ctx, game, lx, 266, innerW, clock);
  const legendY = 266 + mapH + 16;
  text(ctx, '● you    ◆ sun shard    ● exit gate', lx + innerW / 2, legendY,
    { size: 12.5, colour: '#cbbfe8', align: 'center' });

  const helpY = Math.max(legendY + 26, 548);
  const lines = [
    'WASD / arrows — walk      Click — pathfind there',
    'P pause · R restart · N new seed · M mute',
    'Sentinels cost a heart and +10s. Torches widen',
    'your light; hourglasses take 15s off the clock.',
  ];
  lines.forEach((line, i) => {
    text(ctx, line, lx, helpY + i * 21, { size: 13, colour: i < 2 ? PARCHMENT : '#a99ad0' });
  });
  text(ctx, `seed ${game.seed}`, lx + innerW, helpY + 3 * 21, { size: 12, colour: '#7d6fa8', align: 'right' });

  for (const b of BUTTONS) {
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    roundRect(ctx, b.x, b.y, b.w, b.h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,104,0.5)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    const label = b.id === 'sound' && ui.muted ? '✕ Muted' : b.label;
    text(ctx, label, b.x + b.w / 2, b.y + b.h / 2 + 1, { size: 15, colour: PARCHMENT, align: 'center', weight: 700 });
  }
}

// ------------------------------------------------------------------ overlays
function overlayCard(ctx, w, h) {
  ctx.fillStyle = 'rgba(6,5,16,0.62)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const x = (VIEW.width - w) / 2;
  const y = (VIEW.height - h) / 2;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, 'rgba(42,33,78,0.96)');
  grad.addColorStop(1, 'rgba(20,15,44,0.96)');
  ctx.fillStyle = grad;
  roundRect(ctx, x, y, w, h, 22);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,217,104,0.35)';
  ctx.lineWidth = 1.2;
  roundRect(ctx, x + 8, y + 8, w - 16, h - 16, 16);
  ctx.stroke();
  return { x, y };
}

function drawTitle(ctx, game, clock) {
  ctx.fillStyle = 'rgba(6,5,16,0.45)';
  ctx.fillRect(0, 0, VIEW.mazeWidth, VIEW.height);
  const cx = VIEW.mazeWidth / 2;
  glow(ctx, cx, 168, 190, 'rgba(255,190,80,0.8)', 0.5);
  text(ctx, '🏮', cx, 118, { size: 54, align: 'center' });
  text(ctx, 'THE LANTERN VAULT', cx, 196, {
    size: 58, colour: '#ffe9a3', align: 'center', weight: 900,
    font: 'Georgia, "Times New Roman", serif',
  });
  text(ctx, 'Three depths. Three sun shards a depth. One way out.', cx, 240,
    { size: 19, colour: PARCHMENT, align: 'center' });

  const cardW = 620;
  const cardX = cx - cardW / 2;
  ctx.fillStyle = 'rgba(18,13,40,0.88)';
  roundRect(ctx, cardX, 272, cardW, 252, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,104,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  const rows = [
    ['◆', 'Gather 3 sun shards on each depth to unseal the exit gate.'],
    ['🗺', 'Your lantern charts the map as you walk — explored halls stay lit.'],
    ['👁', 'Masked sentinels patrol and hunt. A touch costs a heart and +10s.'],
    ['🔥', 'Torches widen your light; hourglasses take 15s off the clock.'],
    ['⏱', 'Every run is timed and step-counted. Earn an S rating.'],
  ];
  rows.forEach(([icon, line], i) => {
    text(ctx, icon, cardX + 40, 312 + i * 42, { size: 20, align: 'center', colour: GOLD });
    text(ctx, line, cardX + 68, 312 + i * 42, { size: 16.5, colour: PARCHMENT, weight: 500 });
  });
  text(ctx, 'WASD / arrow keys to walk · click a hall to pathfind there', cx, 556,
    { size: 16, colour: '#cbbfe8', align: 'center' });
  const pulse = 0.72 + Math.sin(clock * 3.2) * 0.28;
  ctx.globalAlpha = pulse;
  text(ctx, '▶  Press ENTER or click to descend  ◀', cx, 610,
    { size: 24, colour: GOLD, align: 'center', weight: 900 });
  ctx.globalAlpha = 1;
  void game;
}

function statRows(ctx, game, cx, y) {
  const rows = [
    ['Time', formatTime(game.timer)],
    ['Steps', String(game.steps)],
    ['Sun shards', `${game.shardsTotal} / ${SHARDS_PER_LEVEL * 3}`],
    ['Hearts left', '♥'.repeat(Math.max(0, game.hearts)) || '—'],
    ['Sentinel touches', String(game.touches)],
    ['Score', String(game.score)],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + i * 38;
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      roundRect(ctx, cx - 210, ry - 17, 420, 34, 8);
      ctx.fill();
    }
    text(ctx, label, cx - 188, ry, { size: 17, colour: '#cbbfe8' });
    text(ctx, value, cx + 188, ry, { size: 19, colour: '#fff6dd', align: 'right', weight: 800 });
  });
  return y + rows.length * 38;
}

function drawEndScreens(ctx, game, clock) {
  const cx = VIEW.width / 2;
  if (game.mode === 'paused') {
    const { y } = overlayCard(ctx, 520, 300);
    text(ctx, '❚❚ PAUSED', cx, y + 78, { size: 42, colour: '#ffe9a3', align: 'center', weight: 900, font: 'Georgia, serif' });
    text(ctx, `Depth ${game.depth + 1} · ${formatTime(game.timer)} · ${game.steps} steps`, cx, y + 136,
      { size: 18, colour: PARCHMENT, align: 'center' });
    text(ctx, 'Press P or click to keep walking', cx, y + 196, { size: 17, colour: '#cbbfe8', align: 'center' });
    text(ctx, 'R restarts the run · N deals a new seed', cx, y + 232, { size: 15, colour: '#a99ad0', align: 'center' });
  } else if (game.mode === 'levelComplete') {
    const { y } = overlayCard(ctx, 620, 470);
    text(ctx, '✦ DEPTH CLEARED ✦', cx, y + 62, { size: 40, colour: '#a9f5d8', align: 'center', weight: 900, font: 'Georgia, serif' });
    text(ctx, `${game.level.spec.name} gives up its light.`, cx, y + 106, { size: 18, colour: PARCHMENT, align: 'center' });
    const after = statRows(ctx, game, cx, y + 152);
    const pulse = 0.72 + Math.sin(clock * 3.2) * 0.28;
    ctx.globalAlpha = pulse;
    text(ctx, `▶ Press ENTER to descend to depth ${game.depth + 2} ◀`, cx, after + 34,
      { size: 21, colour: GOLD, align: 'center', weight: 900 });
    ctx.globalAlpha = 1;
  } else if (game.mode === 'victory') {
    const { y } = overlayCard(ctx, 680, 560);
    glow(ctx, cx, y + 92, 150, 'rgba(255,205,90,0.85)', 0.55);
    text(ctx, '☀ THE VAULT IS LIT ☀', cx, y + 66, { size: 42, colour: '#ffe9a3', align: 'center', weight: 900, font: 'Georgia, serif' });
    text(ctx, 'You carried the last light out of the deep.', cx, y + 108, { size: 18, colour: PARCHMENT, align: 'center' });
    // Rating medallion
    ctx.fillStyle = '#2c2154';
    ctx.beginPath();
    ctx.arc(cx, y + 172, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    ctx.stroke();
    text(ctx, game.rating ?? 'C', cx, y + 174, { size: 46, colour: GOLD, align: 'center', weight: 900, font: 'Georgia, serif' });
    text(ctx, 'RATING', cx, y + 230, { size: 12, colour: '#b7a9dd', align: 'center', weight: 800 });
    const after = statRows(ctx, game, cx, y + 266);
    const pulse = 0.72 + Math.sin(clock * 3.2) * 0.28;
    ctx.globalAlpha = pulse;
    text(ctx, '▶ Press ENTER to run it again · N for a new seed ◀', cx, after + 30,
      { size: 20, colour: GOLD, align: 'center', weight: 900 });
    ctx.globalAlpha = 1;
  } else if (game.mode === 'gameOver') {
    const { y } = overlayCard(ctx, 620, 500);
    text(ctx, '🕯 THE LANTERN DIES', cx, y + 66, { size: 40, colour: '#ff8fa3', align: 'center', weight: 900, font: 'Georgia, serif' });
    text(ctx, `The sentinels keep depth ${game.depth + 1}. This time.`, cx, y + 110, { size: 18, colour: PARCHMENT, align: 'center' });
    const after = statRows(ctx, game, cx, y + 156);
    const pulse = 0.72 + Math.sin(clock * 3.2) * 0.28;
    ctx.globalAlpha = pulse;
    text(ctx, '▶ Press ENTER to relight and retry ◀', cx, after + 34,
      { size: 21, colour: GOLD, align: 'center', weight: 900 });
    ctx.globalAlpha = 1;
  }
}

export function render(ctx, game, ui = { muted: false }, clockOverride = null) {
  const clock = clockOverride ?? game.clock;
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  drawScene(ctx, game, clock);
  drawPanel(ctx, game, clock, ui);
  if (game.mode === 'title') drawTitle(ctx, game, clock);
  else if (game.mode !== 'playing') drawEndScreens(ctx, game, clock);
  // Toast
  if (game.message && clock < game.messageUntil && game.mode === 'playing') {
    ctx.font = '700 16px system-ui, sans-serif';
    const w = ctx.measureText(game.message).width + 36;
    const x = (VIEW.mazeWidth - w) / 2;
    ctx.fillStyle = 'rgba(16,12,32,0.9)';
    roundRect(ctx, x, VIEW.height - 58, w, 40, 20);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,104,0.65)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    text(ctx, game.message, VIEW.mazeWidth / 2, VIEW.height - 37,
      { size: 16, colour: '#ffe9a3', align: 'center', weight: 700 });
  }
}
