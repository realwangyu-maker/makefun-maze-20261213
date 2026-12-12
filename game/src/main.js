// Browser shell for The Lantern Vault: canvas sizing, the animation loop,
// and translating keys/clicks into world actions. All rules live in
// world.js; all drawing lives in render.js.

import { VIEW, PANEL_X, BUTTONS } from './config.js';
import {
  createGame, startRun, update, setRoute, advanceLevel, togglePause,
  drainEvents,
} from './world.js';
import { render, screenToCell } from './render.js';
import { Input } from './input.js';
import { SoundBox } from './audio.js';
import { stageShot, SHOT_NAMES } from './shots.js';

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const shot = params.get('shot');
let seed = seedParam !== null && seedParam !== '' ? seedParam : String(1 + Math.floor(Math.random() * 99999));

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const sound = new SoundBox();
let game = createGame(seed);

if (shot && SHOT_NAMES.includes(shot)) {
  stageShot(game, shot);
  // Screenshot frames are the game alone at exactly 1280x720.
  document.querySelector('p').style.display = 'none';
  canvas.style.borderRadius = '0';
  canvas.style.boxShadow = 'none';
}

function resize() {
  const scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
  const w = Math.max(320, Math.floor(VIEW.width * scale));
  const h = Math.max(180, Math.floor(VIEW.height * scale));
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
}
window.addEventListener('resize', resize);
resize();

function newSeed() {
  seed = String(1 + Math.floor(Math.random() * 99999));
  game = createGame(seed);
  startRun(game);
  sound.play('start');
}

function primaryAction() {
  sound.ensure();
  if (game.mode === 'title' || game.mode === 'victory' || game.mode === 'gameOver') {
    startRun(game);
    sound.play('start');
  } else if (game.mode === 'levelComplete') {
    advanceLevel(game);
    sound.play('start');
  } else if (game.mode === 'paused') {
    togglePause(game);
  }
}

const input = new Input(canvas, {
  onKey(code) {
    sound.ensure();
    if (code === 'Enter' || code === 'Space') primaryAction();
    else if (code === 'KeyP' || code === 'Escape') togglePause(game);
    else if (code === 'KeyR') { startRun(game); sound.play('start'); }
    else if (code === 'KeyN') newSeed();
    else if (code === 'KeyM') sound.toggleMute();
  },
  onClick(x, y) {
    sound.ensure();
    const button = BUTTONS.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (button) {
      if (button.id === 'pause') togglePause(game);
      else if (button.id === 'restart') { startRun(game); sound.play('start'); }
      else if (button.id === 'sound') sound.toggleMute();
      return;
    }
    if (game.mode !== 'playing') {
      primaryAction();
      return;
    }
    if (x < PANEL_X) {
      const cell = screenToCell(game, x, y);
      if (setRoute(game, cell.x, cell.y)) sound.play('click');
    }
  },
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shot) {
    update(game, dt, input.vector());
    for (const event of drainEvents(game)) sound.play(event.type);
  }
  render(ctx, game, { muted: sound.muted }, shot ? 12.5 : null);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A tiny handle for curious players in the console; not used by the game.
window.lanternVault = { get game() { return game; }, startRun, setRoute };
