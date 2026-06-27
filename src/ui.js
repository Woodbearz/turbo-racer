// ============================================================================
// ui.js — DOM overlay screens (menu, car/difficulty setup, pause, results)
// and the on-screen touch controls. Pure presentation + event wiring; it calls
// back into main for actual game actions.
// ============================================================================

import { CARS, DIFFICULTIES, TRACKS, DRIVERS } from './config.js';
import { fmtTime } from './game.js';

export class UI {
  constructor(handlers) {
    this.h = handlers;
    this.selectedCar = CARS[0].id;
    this.selectedDiff = 'normal';
    this.selectedTrack = TRACKS[0].id;
    this.selectedDriver = DRIVERS[0].id;

    this.screens = {
      menu: byId('screen-menu'),
      setup: byId('screen-setup'),
      pause: byId('screen-pause'),
      results: byId('screen-results'),
    };

    this.buildSetup();
    this.wireButtons();
    this.wireTouch();
    this.showMenu();
  }

  wireButtons() {
    byId('btn-play').addEventListener('click', () => {
      this.click();
      this.showSetup();
    });
    byId('btn-howto').addEventListener('click', () => {
      this.click();
      const box = byId('howto-box');
      box.classList.toggle('hidden');
    });
    byId('btn-start').addEventListener('click', () => {
      this.click();
      this.h.onStart(
        this.selectedCar,
        this.selectedDiff,
        this.selectedTrack,
        this.selectedDriver
      );
    });
    byId('btn-setup-back').addEventListener('click', () => {
      this.click();
      this.showMenu();
    });
    byId('btn-resume').addEventListener('click', () => {
      this.click();
      this.h.onResume();
    });
    byId('btn-restart').addEventListener('click', () => {
      this.click();
      this.h.onRestart();
    });
    byId('btn-quit').addEventListener('click', () => {
      this.click();
      this.h.onQuit();
    });
    byId('btn-again').addEventListener('click', () => {
      this.click();
      this.h.onRestart();
    });
    byId('btn-menu').addEventListener('click', () => {
      this.click();
      this.h.onQuit();
    });
    byId('btn-mute').addEventListener('click', () => {
      const muted = this.h.onMute();
      this.updateMute(muted);
    });
  }

  click() {
    if (this.h.onClickSound) this.h.onClickSound();
  }

  buildSetup() {
    this.buildTrackCards();
    this.buildCarCards();
    this.buildDriverCards();
    this.buildDiffButtons();
  }

  buildTrackCards() {
    const wrap = byId('track-grid');
    if (!wrap) return;
    wrap.innerHTML = '';
    for (const tr of TRACKS) {
      const card = document.createElement('button');
      card.className = 'track-card';
      card.dataset.id = tr.id;
      card.innerHTML = `
        <div class="track-mini">${trackSvg(tr)}</div>
        <div class="track-name">${tr.name}</div>
        <div class="track-tag">${tr.blurb}</div>
      `;
      card.addEventListener('click', () => {
        this.click();
        this.selectedTrack = tr.id;
        this.refreshTrackSelection();
      });
      wrap.appendChild(card);
    }
    this.refreshTrackSelection();
  }

  buildCarCards() {
    const wrap = byId('car-grid');
    wrap.innerHTML = '';
    for (const car of CARS) {
      const card = document.createElement('button');
      card.className = 'car-card';
      card.dataset.id = car.id;
      card.innerHTML = `
        <div class="car-swatch" style="--c:${car.color}">
          ${carSvg(car.color, car.accentColor)}
        </div>
        <div class="car-name">${car.name}</div>
        <div class="car-tag">${car.tagline}</div>
        <div class="stat-row">${statBar('SPD', car.stats.speed)}</div>
        <div class="stat-row">${statBar('ACC', car.stats.accel)}</div>
        <div class="stat-row">${statBar('HND', car.stats.handling)}</div>
      `;
      card.addEventListener('click', () => {
        this.click();
        this.selectedCar = car.id;
        this.refreshCarSelection();
      });
      wrap.appendChild(card);
    }
    this.refreshCarSelection();
  }

  buildDriverCards() {
    const wrap = byId('driver-grid');
    if (!wrap) return;
    wrap.innerHTML = '';
    for (const d of DRIVERS) {
      const card = document.createElement('button');
      card.className = 'driver-card';
      card.dataset.id = d.id;
      card.style.setProperty('--c', d.color);
      card.innerHTML = `
        <div class="driver-emoji">${d.emoji}</div>
        <div class="driver-name">${d.name}</div>
        <div class="driver-tag">${d.blurb}</div>
      `;
      card.addEventListener('click', () => {
        this.click();
        this.selectedDriver = d.id;
        this.refreshDriverSelection();
      });
      wrap.appendChild(card);
    }
    this.refreshDriverSelection();
  }

  buildDiffButtons() {
    const dwrap = byId('diff-row');
    dwrap.innerHTML = '';
    for (const key of ['easy', 'normal', 'hard']) {
      const d = DIFFICULTIES[key];
      const b = document.createElement('button');
      b.className = 'diff-btn';
      b.dataset.id = key;
      b.style.setProperty('--c', d.color);
      b.innerHTML = `<span class="diff-name">${d.name}</span><span class="diff-blurb">${d.blurb}</span>`;
      b.addEventListener('click', () => {
        this.click();
        this.selectedDiff = key;
        this.refreshDiffSelection();
      });
      dwrap.appendChild(b);
    }
    this.refreshDiffSelection();
  }

  refreshCarSelection() {
    document.querySelectorAll('.car-card').forEach((el) => {
      el.classList.toggle('selected', el.dataset.id === this.selectedCar);
    });
  }

  refreshTrackSelection() {
    document.querySelectorAll('.track-card').forEach((el) => {
      el.classList.toggle('selected', el.dataset.id === this.selectedTrack);
    });
  }

  refreshDriverSelection() {
    document.querySelectorAll('.driver-card').forEach((el) => {
      el.classList.toggle('selected', el.dataset.id === this.selectedDriver);
    });
  }

  refreshDiffSelection() {
    document.querySelectorAll('.diff-btn').forEach((el) => {
      el.classList.toggle('selected', el.dataset.id === this.selectedDiff);
    });
  }

  wireTouch() {
    // Show touch controls only on touch-capable devices.
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const pad = byId('touch-controls');
    if (!isTouch) {
      pad.classList.add('hidden');
      return;
    }
    pad.classList.remove('hidden');
    this.h.bindTouch({
      up: byId('t-up'),
      down: byId('t-down'),
      left: byId('t-left'),
      right: byId('t-right'),
      boost: byId('t-boost'),
      hand: byId('t-hand'),
    });
  }

  hideAll() {
    Object.values(this.screens).forEach((s) => s.classList.add('hidden'));
  }

  showMenu() {
    this.hideAll();
    this.screens.menu.classList.remove('hidden');
    this.state = 'menu';
  }

  showSetup() {
    this.hideAll();
    this.screens.setup.classList.remove('hidden');
    this.state = 'setup';
  }

  showRacing() {
    this.hideAll();
    this.state = 'racing';
    byId('touch-controls') &&
      this.toggleTouchVisible(true);
  }

  showPause() {
    this.screens.pause.classList.remove('hidden');
    this.state = 'paused';
  }

  hidePause() {
    this.screens.pause.classList.add('hidden');
    this.state = 'racing';
  }

  toggleTouchVisible(on) {
    const pad = byId('touch-controls');
    if (!pad) return;
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    if (!isTouch) return;
    pad.style.display = on ? '' : 'none';
  }

  showResults(data) {
    this.hideAll();
    const box = byId('results-body');
    const title = byId('results-title');
    title.textContent = data.won ? 'VICTORY!' : `You finished ${ordinal(data.playerPlace)}`;
    title.style.color = data.won ? '#ffd54a' : '#fff';

    const sub = byId('results-sub');
    if (sub && data.driver) {
      sub.textContent = `${data.driver.emoji} ${data.driver.name} · ${data.trackName || ''}`;
    }

    let rows = '';
    for (const s of data.standings) {
      const label =
        s.isPlayer && data.driver ? `${data.driver.emoji} ${s.name}` : s.name;
      rows += `<div class="result-row ${s.isPlayer ? 'me' : ''}">
        <span class="rp">${s.place}</span>
        <span class="rdot" style="background:${s.color}"></span>
        <span class="rn">${label}<small>${s.car}</small></span>
        <span class="rt">${s.finished ? fmtTime(s.time) : 'DNF'}</span>
      </div>`;
    }
    let laps = '';
    data.lapTimes.forEach((t, i) => {
      laps += `<div class="lap-line"><span>Lap ${i + 1}</span><span>${fmtTime(t)}</span></div>`;
    });

    box.innerHTML = `
      <div class="standings">${rows}</div>
      <div class="result-stats">
        <div><label>Total time</label><b>${fmtTime(data.totalTime)}</b></div>
        <div><label>Best lap</label><b>${data.bestLap != null ? fmtTime(data.bestLap) : '--'}</b></div>
      </div>
      <div class="lap-list">${laps}</div>
    `;
    this.screens.results.classList.remove('hidden');
    this.state = 'results';
    this.toggleTouchVisible(false);
  }

  updateMute(muted) {
    const b = byId('btn-mute');
    b.textContent = muted ? '🔇' : '🔊';
    b.classList.toggle('muted', muted);
  }
}

// ---- helpers ----------------------------------------------------------------
function byId(id) {
  return document.getElementById(id);
}

function statBar(label, val) {
  let pips = '';
  for (let i = 0; i < 5; i++) {
    pips += `<span class="pip ${i < val ? 'on' : ''}"></span>`;
  }
  return `<span class="stat-label">${label}</span><span class="pips">${pips}</span>`;
}

// Detailed top-down car preview (front pointing up) used on the car cards.
function carSvg(color, accent) {
  return `<svg viewBox="0 0 80 120" width="72" height="108" aria-hidden="true">
    <defs>
      <linearGradient id="cg-${color.replace('#', '')}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="rgba(255,255,255,0.38)"/>
        <stop offset="0.5" stop-color="rgba(255,255,255,0)"/>
        <stop offset="1" stop-color="rgba(0,0,0,0.32)"/>
      </linearGradient>
    </defs>
    <rect x="17" y="15" width="50" height="98" rx="20" fill="rgba(0,0,0,0.25)"/>
    <rect x="7" y="26" width="12" height="22" rx="4" fill="#0c0c0e"/>
    <rect x="61" y="26" width="12" height="22" rx="4" fill="#0c0c0e"/>
    <rect x="7" y="74" width="12" height="22" rx="4" fill="#0c0c0e"/>
    <rect x="61" y="74" width="12" height="22" rx="4" fill="#0c0c0e"/>
    <rect x="14" y="10" width="52" height="100" rx="22" fill="${color}"/>
    <rect x="14" y="10" width="52" height="100" rx="22" fill="url(#cg-${color.replace('#', '')})"/>
    <rect x="33" y="12" width="4" height="96" fill="${accent}" opacity="0.9"/>
    <rect x="43" y="12" width="4" height="96" fill="${accent}" opacity="0.9"/>
    <rect x="20" y="8" width="40" height="8" rx="4" fill="#15151a"/>
    <path d="M24 40 H56 L52 58 H28 Z" fill="#16202e"/>
    <rect x="28" y="58" width="24" height="20" rx="5" fill="#0f1722"/>
    <rect x="18" y="99" width="44" height="9" rx="3" fill="#15151a"/>
    <rect x="18" y="103" width="44" height="4" fill="${accent}" opacity="0.8"/>
    <rect x="22" y="14" width="8" height="5" rx="2" fill="#fff8d0"/>
    <rect x="50" y="14" width="8" height="5" rx="2" fill="#fff8d0"/>
    <rect x="10" y="52" width="6" height="5" rx="2" fill="${color}"/>
    <rect x="64" y="52" width="6" height="5" rx="2" fill="${color}"/>
  </svg>`;
}

// Mini map preview drawn from a track's control points (angular polyline — a
// schematic of the circuit shape, tinted with the track's theme).
function trackSvg(tr) {
  const pts = tr.control;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const w = maxX - minX || 1;
  const h = maxY - minY || 1;
  const VW = 150;
  const VH = 96;
  const pad = 16;
  const s = Math.min((VW - pad * 2) / w, (VH - pad * 2) / h);
  const ox = (VW - w * s) / 2 - minX * s;
  const oy = (VH - h * s) / 2 - minY * s;
  let d = '';
  pts.forEach(([x, y], i) => {
    d += (i === 0 ? 'M' : 'L') + (x * s + ox).toFixed(1) + ' ' + (y * s + oy).toFixed(1) + ' ';
  });
  d += 'Z';
  const th = tr.theme;
  return `<svg viewBox="0 0 ${VW} ${VH}" width="100%" height="80" aria-hidden="true">
    <rect x="0" y="0" width="${VW}" height="${VH}" rx="10" fill="${th.grass}"/>
    <path d="${d}" fill="none" stroke="${th.roadEdge}" stroke-width="14" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="${d}" fill="none" stroke="${th.road}" stroke-width="10" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="${d}" fill="none" stroke="${th.centerLine}" stroke-width="1.3" stroke-dasharray="3 3" opacity="0.7"/>
  </svg>`;
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
