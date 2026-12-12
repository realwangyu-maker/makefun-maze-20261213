// Keyboard and mouse. Held keys become a movement vector each frame;
// discrete keys and clicks are reported through callbacks so the shell can
// own mode changes (start, pause, restart, mute).

const KEY_DIRS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

export class Input {
  constructor(canvas, { onKey, onClick }) {
    this.held = new Set();
    this.canvas = canvas;
    window.addEventListener('keydown', (e) => {
      if (KEY_DIRS[e.code] || e.code === 'Space') e.preventDefault();
      if (!e.repeat) {
        this.held.add(e.code);
        onKey(e.code);
      }
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => this.held.clear());
    canvas.addEventListener('pointerdown', (e) => {
      const rect = canvas.getBoundingClientRect();
      // Report in the game's logical 1280x720 coordinates, whatever size
      // the canvas happens to be displayed at.
      const x = ((e.clientX - rect.left) / rect.width) * 1280;
      const y = ((e.clientY - rect.top) / rect.height) * 720;
      onClick(x, y);
    });
  }

  vector() {
    let x = 0;
    let y = 0;
    for (const code of this.held) {
      const d = KEY_DIRS[code];
      if (d) { x += d[0]; y += d[1]; }
    }
    return { x, y };
  }
}
