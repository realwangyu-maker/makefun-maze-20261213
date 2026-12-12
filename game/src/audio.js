// Synthesised sound: every blip is a WebAudio oscillator, so the game
// ships no audio files and makes no requests. Created lazily on the first
// user gesture, as browsers require.

const TUNES = {
  shard: [880, 1318, 1760],
  torch: [523, 784],
  hourglass: [1175, 880, 1175],
  locked: [196, 147],
  touch: [220, 110],
  levelComplete: [659, 880, 1109, 1318],
  victory: [523, 659, 784, 1047, 1319, 1568],
  gameOver: [392, 330, 262, 196],
  click: [740],
  start: [440, 660, 880],
};

export class SoundBox {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx || typeof window === 'undefined') return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) this.ctx = new AC();
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  play(name) {
    if (this.muted) return;
    this.ensure();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const notes = TUNES[name];
    if (!notes) return;
    const t0 = this.ctx.currentTime;
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = name === 'touch' || name === 'locked' ? 'sawtooth' : 'sine';
      osc.frequency.value = freq;
      const start = t0 + i * 0.09;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }
}
