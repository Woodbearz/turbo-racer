// ============================================================================
// config.js — Game constants, car roster, difficulty tiers, track definition.
// Pure data + a couple of small helpers. No side effects.
// ============================================================================

export const FIXED_DT = 1 / 60; // seconds per physics step (fixed timestep)
export const MAX_FRAME_DT = 0.1; // clamp huge frame gaps (tab switch) to avoid spiral

export const RACE_LAPS = 3;
export const GRID_SIZE = 4; // total cars on track (1 player + 3 AI)

// --- Cars -------------------------------------------------------------------
// maxSpeed  : px/s top speed on tarmac
// accel     : px/s^2 forward acceleration
// brake     : px/s^2 braking deceleration
// handling  : turn rate (rad/s) reference
// grip      : lateral velocity decay per second (higher = sticks, less drift)
// mass      : affects car-to-car collision response
export const CARS = [
  {
    id: 'bolt',
    name: 'Bolt',
    tagline: 'Top speed monster, twitchy in corners',
    color: '#ff3b3b',
    accentColor: '#ffd5d5',
    maxSpeed: 660,
    accel: 480,
    brake: 720,
    handling: 2.7,
    grip: 5.6,
    mass: 1.0,
    stats: { speed: 5, accel: 3, handling: 2 },
  },
  {
    id: 'vortex',
    name: 'Vortex',
    tagline: 'Balanced all-rounder, easy to drive',
    color: '#2f7bff',
    accentColor: '#cfe0ff',
    maxSpeed: 585,
    accel: 560,
    brake: 760,
    handling: 3.0,
    grip: 7.0,
    mass: 1.05,
    stats: { speed: 4, accel: 4, handling: 4 },
  },
  {
    id: 'tank',
    name: 'Tank',
    tagline: 'Grippy and punchy, lower top end',
    color: '#27c66b',
    accentColor: '#c9ffe2',
    maxSpeed: 540,
    accel: 640,
    brake: 820,
    handling: 3.35,
    grip: 9.0,
    mass: 1.2,
    stats: { speed: 3, accel: 5, handling: 5 },
  },
  {
    id: 'phantom',
    name: 'Phantom',
    tagline: 'Fast and slippery, for experts',
    color: '#a855f7',
    accentColor: '#ecd6ff',
    maxSpeed: 625,
    accel: 600,
    brake: 740,
    handling: 2.9,
    grip: 6.4,
    mass: 1.0,
    stats: { speed: 5, accel: 4, handling: 3 },
  },
];

export function getCar(id) {
  return CARS.find((c) => c.id === id) || CARS[0];
}

// --- Difficulty -------------------------------------------------------------
// aiSpeed   : multiplier on AI car max speed
// aiSkill   : 0..1, corner reading / lookahead quality
// rubber    : rubber-band strength (AI behind player speeds up, ahead slows)
export const DIFFICULTIES = {
  easy: {
    id: 'easy',
    name: 'Easy',
    blurb: 'Relaxed rivals. Great for learning the track.',
    aiSpeed: 0.8,
    aiSkill: 0.68,
    rubber: 0.0,
    color: '#27c66b',
  },
  normal: {
    id: 'normal',
    name: 'Normal',
    blurb: 'Competitive field. A fair fight to the line.',
    aiSpeed: 0.9,
    aiSkill: 0.85,
    rubber: 0.035,
    color: '#ffb020',
  },
  hard: {
    id: 'hard',
    name: 'Hard',
    blurb: 'Ruthless aces that punish every mistake.',
    aiSpeed: 0.995,
    aiSkill: 1.0,
    rubber: 0.06,
    color: '#ff3b3b',
  },
};

// --- Boost / nitro ----------------------------------------------------------
export const BOOST = {
  max: 100,
  drainPerSec: 45, // while boosting
  refillPerSec: 11, // passive refill
  speedMult: 1.35, // top speed multiplier while boosting
  accelMult: 1.9, // acceleration multiplier while boosting
};

// --- Physics tuning ---------------------------------------------------------
export const PHYS = {
  drag: 0.9, // linear drag coefficient (per second, applied to forward speed)
  rollResist: 14, // constant slow-down (px/s^2) toward 0
  reverseMax: 180, // max reverse speed px/s
  handbrakeGrip: 1.6, // lateral grip while handbraking (low = big slide)
  grassFriction: 3.6, // extra deceleration on grass (px/s^2 multiplier feel)
  grassMaxSpeed: 250, // capped speed off-track
  steerSpeedRef: 240, // speed at which steering reaches full authority
  collisionRadius: 22, // car collision circle radius
};

// --- Track geometry ---------------------------------------------------------
// Closed-loop centerline control points (Catmull-Rom). Cars travel in order.
// Designed with a long left straight (start/finish), sweeping right section,
// a chicane-ish kink and a hairpin.
// Per-track theme palettes. `decor` selects which roadside props are drawn.
export const THEMES = {
  bay: {
    grass: '#1f6e3a',
    grassDark: '#1a5e32',
    road: '#3a3f47',
    roadEdge: '#2c3036',
    curbRed: '#e23b3b',
    curbWhite: '#f3f3f3',
    centerLine: '#f5d020',
    sky: '#0e1320',
    decor: 'classic',
  },
  desert: {
    grass: '#d9b46a',
    grassDark: '#c8a157',
    road: '#4a4239',
    roadEdge: '#372f28',
    curbRed: '#d94f2a',
    curbWhite: '#f3ead5',
    centerLine: '#ffe08a',
    sky: '#1a1410',
    decor: 'desert',
  },
  forest: {
    grass: '#1c5e2c',
    grassDark: '#164d24',
    road: '#363f48',
    roadEdge: '#272f38',
    curbRed: '#e23b3b',
    curbWhite: '#f3f3f3',
    centerLine: '#dfeaa8',
    sky: '#0c1410',
    decor: 'pine',
  },
};

// Back-compat alias for the original single-theme export.
export const THEME = THEMES.bay;

// Build a wavy closed loop on a perturbed ellipse. Because the radius stays
// strictly positive the loop is star-shaped — guaranteed not to self-intersect,
// which keeps lap/progress tracking unambiguous. Used for the generated maps.
function ovalTrack(cx, cy, rx, ry, bumps, points, phase = 0) {
  const pts = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2 + phase;
    const wobble = 1 + 0.17 * Math.sin(a * bumps) + 0.07 * Math.cos(a * (bumps + 1));
    pts.push([
      Math.round(cx + Math.cos(a) * rx * wobble),
      Math.round(cy + Math.sin(a) * ry * wobble),
    ]);
  }
  return pts;
}

// --- Track roster -----------------------------------------------------------
// The original hand-authored circuit plus two longer generated maps. Each map
// carries its own theme and race-music key. Cars travel in control-point order.
export const TRACKS = [
  {
    id: 'bay',
    name: 'Sunset Bay Circuit',
    blurb: 'Flowing seaside curves — a balanced all-rounder.',
    width: 250,
    musicKey: 'raceMusic',
    theme: THEMES.bay,
    control: [
      [620, 1560],
      [620, 720],
      [820, 430],
      [1280, 360],
      [1620, 560],
      [1900, 470],
      [2280, 560],
      [2560, 880],
      [2520, 1280],
      [2120, 1500],
      [1640, 1380],
      [1280, 1620],
      [880, 1640],
    ],
  },
  {
    id: 'desert',
    name: 'Dust Canyon Raceway',
    blurb: 'A long, sun-baked blast through the canyons.',
    width: 244,
    musicKey: 'desertMusic',
    theme: THEMES.desert,
    control: ovalTrack(1980, 1240, 1280, 900, 3, 16, -0.5),
  },
  {
    id: 'forest',
    name: 'Evergreen Loop',
    blurb: 'A long, twisting run through dense pines.',
    width: 236,
    musicKey: 'forestMusic',
    theme: THEMES.forest,
    control: ovalTrack(1760, 1240, 1120, 1020, 5, 18, -0.5),
  },
];

export function getTrack(id) {
  return TRACKS.find((t) => t.id === id) || TRACKS[0];
}

// Back-compat alias for the original single-track export.
export const TRACK = TRACKS[0];

// --- Drivers ----------------------------------------------------------------
// Cosmetic only (no effect on physics) — pick a character to race as. Shown in
// the setup screen, the in-race HUD and the results standings.
export const DRIVERS = [
  { id: 'racer', name: 'Ace', emoji: '🏎️', color: '#ff3b3b', blurb: 'Born on the track. All business.' },
  { id: 'pirate', name: 'Captain', emoji: '🏴‍☠️', color: '#caa24a', blurb: 'Plunders podiums, fears no corner.' },
  { id: 'astronaut', name: 'Major Nova', emoji: '👨‍🚀', color: '#7fd1ff', blurb: 'No stranger to high speed.' },
  { id: 'boy', name: 'Kit', emoji: '👦', color: '#2f7bff', blurb: 'Fearless rookie with plenty to prove.' },
  { id: 'girl', name: 'Luna', emoji: '👧', color: '#ff7bd1', blurb: 'Quick reflexes, quicker wit.' },
];

export function getDriver(id) {
  return DRIVERS.find((d) => d.id === id) || DRIVERS[0];
}

// Stable list of audio assets. Files live in /audio. Missing files degrade
// gracefully (the audio manager just skips them) so the game always runs.
export const AUDIO_MANIFEST = {
  menuMusic: { src: 'audio/menu_music.mp3', loop: true, volume: 0.55, music: true },
  raceMusic: { src: 'audio/race_music.mp3', loop: true, volume: 0.5, music: true },
  desertMusic: { src: 'audio/desert_music.mp3', loop: true, volume: 0.5, music: true },
  forestMusic: { src: 'audio/forest_music.mp3', loop: true, volume: 0.5, music: true },
  victory: { src: 'audio/victory.mp3', loop: false, volume: 0.7, music: true },
  defeat: { src: 'audio/defeat.mp3', loop: false, volume: 0.7, music: true },
  engine: { src: 'audio/engine.mp3', loop: true, volume: 0.0 },
  countdown: { src: 'audio/countdown.mp3', loop: false, volume: 0.7 },
  go: { src: 'audio/go.mp3', loop: false, volume: 0.8 },
  screech: { src: 'audio/screech.mp3', loop: true, volume: 0.0 },
  crash: { src: 'audio/crash.mp3', loop: false, volume: 0.6 },
  lap: { src: 'audio/lap.mp3', loop: false, volume: 0.6 },
  click: { src: 'audio/click.mp3', loop: false, volume: 0.5 },
  boost: { src: 'audio/boost.mp3', loop: false, volume: 0.5 },
};
