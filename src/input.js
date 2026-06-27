// ============================================================================
// input.js — Keyboard + on-screen touch controls, normalized into a single
// input object the game reads each frame.
// ============================================================================

export class Input {
  constructor() {
    this.keys = {};
    this.touch = { up: false, down: false, left: false, right: false, boost: false, hand: false };
    this.onPause = null;
    this.onMute = null;
    this.onAnyKey = null; // used to resume audio context on first interaction

    window.addEventListener('keydown', (e) => this.handleKey(e, true));
    window.addEventListener('keyup', (e) => this.handleKey(e, false));
    // lose focus -> release everything (prevents "stuck key" bugs)
    window.addEventListener('blur', () => (this.keys = {}));
  }

  handleKey(e, down) {
    const k = e.key.toLowerCase();
    // prevent page scroll on arrows / space
    if (
      ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'spacebar'].includes(k)
    ) {
      e.preventDefault();
    }
    if (down && this.onAnyKey) this.onAnyKey();

    if (down && !e.repeat) {
      if (k === 'p' || k === 'escape') this.onPause && this.onPause();
      if (k === 'm') this.onMute && this.onMute();
    }
    this.keys[k] = down;
  }

  bindTouch(buttons) {
    // buttons: { up, down, left, right, boost, hand } -> HTMLElements
    const map = [
      ['up', buttons.up],
      ['down', buttons.down],
      ['left', buttons.left],
      ['right', buttons.right],
      ['boost', buttons.boost],
      ['hand', buttons.hand],
    ];
    for (const [name, el] of map) {
      if (!el) continue;
      const set = (v) => (e) => {
        e.preventDefault();
        this.touch[name] = v;
        if (v && this.onAnyKey) this.onAnyKey();
      };
      el.addEventListener('pointerdown', set(true));
      el.addEventListener('pointerup', set(false));
      el.addEventListener('pointercancel', set(false));
      el.addEventListener('pointerleave', set(false));
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  // Combine keyboard + touch into the control object the car expects.
  getState() {
    const k = this.keys;
    const t = this.touch;
    const up = k['arrowup'] || k['w'] || t.up;
    const down = k['arrowdown'] || k['s'] || t.down;
    const left = k['arrowleft'] || k['a'] || t.left;
    const right = k['arrowright'] || k['d'] || t.right;
    const boost = k['shift'] || t.boost;
    const hand = k[' '] || k['spacebar'] || t.hand;

    let throttle = 0;
    if (up) throttle += 1;
    if (down) throttle -= 1;
    let steer = 0;
    if (left) steer -= 1;
    if (right) steer += 1;

    return { throttle, steer, handbrake: !!hand, boost: !!boost };
  }
}
