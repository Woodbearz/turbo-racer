// ============================================================================
// main.js — App bootstrap. Wires canvas, audio, input, UI and the game loop
// together and manages top-level app state (menu / racing / paused).
// ============================================================================

import { Game } from './game.js';
import { AudioManager } from './audio.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { FIXED_DT, MAX_FRAME_DT } from './config.js';

const canvas = document.getElementById('game');
const audio = new AudioManager();
const input = new Input();
const game = new Game(canvas, audio, input);

let paused = false;
let lastCar = 'bolt';
let lastDiff = 'normal';
let lastTrack = 'bay';
let lastDriver = 'racer';
let audioStarted = false;

// ---- Resize handling --------------------------------------------------------
let lastW = 0;
let lastH = 0;
function resize() {
  const w = window.innerWidth || document.documentElement.clientWidth || 800;
  const h = window.innerHeight || document.documentElement.clientHeight || 600;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (w === lastW && h === lastH) return;
  lastW = w;
  lastH = h;
  game.resize(w, h, dpr);
}
window.addEventListener('resize', resize);
resize();

// ---- Audio bootstrap (after first user gesture) -----------------------------
async function startAudioOnce() {
  if (audioStarted) return;
  audioStarted = true;
  await audio.resume();
  await audio.loadAll();
  // play menu music if we're still in a menu-ish state
  if (game.mode === 'demo') audio.playMusic('menuMusic');
}

// ---- UI handlers ------------------------------------------------------------
const ui = new UI({
  bindTouch: (btns) => input.bindTouch(btns),
  onClickSound: () => {
    startAudioOnce();
    audio.play('click');
  },
  onStart: async (carId, diffId, trackId, driverId) => {
    lastCar = carId;
    lastDiff = diffId;
    lastTrack = trackId;
    lastDriver = driverId;
    await startAudioOnce();
    paused = false;
    game.startRace(carId, diffId, trackId, driverId);
    ui.showRacing();
  },
  onResume: () => {
    paused = false;
    ui.hidePause();
  },
  onRestart: () => {
    paused = false;
    game.startRace(lastCar, lastDiff, lastTrack, lastDriver);
    ui.showRacing();
  },
  onQuit: () => {
    paused = false;
    game.abortRace();
    audio.playMusic('menuMusic');
    ui.showMenu();
  },
  onMute: () => audio.toggleMute(),
});

// reflect initial mute state
ui.updateMute(audio.muted);

// ---- Input -> app wiring -----------------------------------------------------
input.onAnyKey = () => startAudioOnce();
input.onPause = () => {
  // Only meaningful during an active race (not finished, not in menus).
  if (game.mode !== 'race') return;
  if (game.phase === 'finished') return;
  if (ui.state === 'results' || ui.state === 'menu' || ui.state === 'setup') return;
  if (paused) {
    paused = false;
    ui.hidePause();
  } else {
    paused = true;
    ui.showPause();
  }
};
input.onMute = () => {
  const m = audio.toggleMute();
  ui.updateMute(m);
};

// ---- Game -> UI events -------------------------------------------------------
game.onFinish = (results) => {
  ui.showResults(results);
};

// ---- Main loop (fixed timestep) ---------------------------------------------
let last = performance.now();
let acc = 0;
function frame(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (dt > MAX_FRAME_DT) dt = MAX_FRAME_DT;

  resize(); // self-heal viewport size (cheap; only re-applies when changed)

  if (!paused) {
    acc += dt;
    let steps = 0;
    while (acc >= FIXED_DT && steps < 6) {
      game.update(FIXED_DT);
      acc -= FIXED_DT;
      steps++;
    }
    if (steps === 6) acc = 0; // avoid spiral of death
  }

  game.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Expose a tiny hook for debugging / preview verification.
window.__turbo = { game, audio };
