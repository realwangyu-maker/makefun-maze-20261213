// The Lantern Vault — shared tuning. All distances are in maze cells unless
// a name says otherwise; the renderer alone deals in pixels.

export const VIEW = { width: 1280, height: 720, mazeWidth: 896 };
export const PANEL_X = VIEW.mazeWidth;
export const PANEL_W = VIEW.width - VIEW.mazeWidth;

export const LEVELS = [
  { name: 'The Sunken Vestibule', cols: 15, rows: 11, sentinels: 2, braid: 0.16, torches: 2, hourglasses: 1 },
  { name: 'The Cistern Galleries', cols: 21, rows: 15, sentinels: 3, braid: 0.13, torches: 3, hourglasses: 2 },
  { name: 'The Vault of the Last Light', cols: 27, rows: 19, sentinels: 5, braid: 0.11, torches: 3, hourglasses: 2 },
];

export const SHARDS_PER_LEVEL = 3;
export const START_HEARTS = 3;
export const PLAYER_SPEED = 4.35;          // cells per second
export const PLAYER_RADIUS = 0.19;         // cells
export const SENTINEL_SPEED = 1.55;        // cells per second, patrolling
export const SENTINEL_CHASE_SPEED = 2.15;  // cells per second, hunting
export const SENTINEL_SENSE = 5;           // BFS cells at which it notices you
export const TOUCH_RANGE = 0.46;           // cells
export const TOUCH_TIME_PENALTY = 10;      // seconds added to the clock
export const TOUCH_SCORE_PENALTY = 150;
export const INVULNERABLE_SECONDS = 2.2;
export const BASE_LIGHT = 3.0;            // lantern radius, cells
export const TORCH_LIGHT = 4.8;
export const TORCH_SECONDS = 14;
export const HOURGLASS_SECONDS = 15;       // subtracted from the clock
export const SHARD_SCORE = 500;
export const TORCH_SCORE = 60;
export const HOURGLASS_SCORE = 120;
export const LEVEL_CLEAR_SCORE = 1000;
export const HEART_BONUS_SCORE = 400;     // per heart left at victory

export const CELL_PX = 46;                 // renderer: pixels per maze cell

// Clickable panel buttons, in logical view coordinates. The renderer draws
// exactly these rectangles and the input layer hit-tests them.
export const BUTTONS = [
  { id: 'pause', label: '❚❚ Pause', x: PANEL_X + 24, y: 640, w: 104, h: 40 },
  { id: 'restart', label: '↻ Restart', x: PANEL_X + 140, y: 640, w: 112, h: 40 },
  { id: 'sound', label: '♪ Sound', x: PANEL_X + 264, y: 640, w: 96, h: 40 },
];

export function ratingFor(seconds, steps, heartsLeft) {
  // A generous ladder: a careful first clear still earns a B.
  const par = 210;
  const score = seconds + Math.max(0, steps - 420) * 0.12 - heartsLeft * 12;
  if (score <= par * 0.72) return 'S';
  if (score <= par) return 'A';
  if (score <= par * 1.55) return 'B';
  return 'C';
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
