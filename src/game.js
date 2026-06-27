// ============================================================================
// game.js — Race simulation + canvas HUD. Owns the track, cars, camera,
// particles and skid layer. Runs an all-AI "demo" behind the menu and a real
// race when the player starts. Reports state changes back to main via events.
// ============================================================================

import { Track } from './track.js';
import { Car } from './car.js';
import { Particles, SkidLayer } from './particles.js';
import {
  CARS,
  DIFFICULTIES,
  getCar,
  getTrack,
  getDriver,
  RACE_LAPS,
  GRID_SIZE,
  PHYS,
} from './config.js';

const SPEED_TO_KMH = 0.34;
const AI_NAMES = ['Ace', 'Nova', 'Rico', 'Blaze', 'Kira', 'Dex'];

export class Game {
  constructor(canvas, audio, input) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.audio = audio;
    this.input = input;

    // logical viewport (CSS px); backing store may be larger for hi-dpi
    this.viewW = canvas.width;
    this.viewH = canvas.height;
    this.dpr = 1;

    this.track = new Track();
    this.particles = new Particles();
    this.skid = new SkidLayer(this.track.bounds);

    this.cars = [];
    this.player = null;
    this.playerDriver = getDriver(); // cosmetic character, default first

    this.mode = 'demo'; // 'demo' | 'race'
    this.phase = 'idle'; // 'idle' | 'countdown' | 'racing' | 'finished'
    this.countdown = 0;
    this.lastCountInt = 99;
    this.raceClock = 0;
    this.results = null;

    this.camX = this.track.samples[0].x;
    this.camY = this.track.samples[0].y;
    this.zoom = 1;
    this.shake = 0;
    this.demoTimer = 0;

    // event callbacks (wired by main)
    this.onFinish = null;
    this.onLap = null;

    this.lapFlash = 0;
    this.lapFlashText = '';

    this.initDemo();
  }

  // ----- Setup ---------------------------------------------------------------
  gridPose(slot) {
    const start = this.track.pointAt(0.0);
    const t = start.tangent;
    const nx = -t.y;
    const ny = t.x;
    const row = Math.floor(slot / 2);
    const col = slot % 2;
    const back = 36 + row * 54;
    const side = (col === 0 ? -1 : 1) * 42;
    return {
      x: start.x - t.x * back + nx * side,
      y: start.y - t.y * back + ny * side,
      angle: Math.atan2(t.y, t.x),
    };
  }

  initDemo() {
    this.mode = 'demo';
    this.phase = 'racing';
    this.cars = [];
    const diff = DIFFICULTIES.normal;
    for (let i = 0; i < GRID_SIZE; i++) {
      const spec = CARS[i % CARS.length];
      const pose = this.gridPose(i);
      const car = new Car(spec, {
        ...pose,
        isPlayer: false,
        name: AI_NAMES[i],
        ai: { difficulty: diff },
      });
      this.cars.push(car);
    }
    this.demoTimer = 0;
  }

  startRace(carId, difficultyId, trackId, driverId) {
    this.mode = 'race';
    this.phase = 'countdown';
    this.countdown = 3.999;
    this.lastCountInt = 99;
    this.raceClock = 0;
    this.results = null;
    this.cars = [];
    this.particles.list.length = 0;

    // Build the selected track and a matching skid layer (bounds differ per
    // track, so the skid canvas MUST be rebuilt or marks would be misaligned).
    this.track = new Track(getTrack(trackId));
    this.skid = new SkidLayer(this.track.bounds);
    this.playerDriver = getDriver(driverId);

    const diff = DIFFICULTIES[difficultyId] || DIFFICULTIES.normal;
    this.difficulty = diff;

    // AI use cars different from the player's pick where possible.
    const aiSpecs = CARS.filter((c) => c.id !== carId);
    // Player starts at the back slot for a comeback feel; AI fill the front.
    const playerSlot = GRID_SIZE - 1;
    let aiIdx = 0;

    // Build grid: AI in front slots, player in back slot.
    for (let slot = 0; slot < GRID_SIZE; slot++) {
      const pose = this.gridPose(slot);
      if (slot === playerSlot) {
        const spec = getCar(carId);
        this.player = new Car(spec, { ...pose, isPlayer: true, name: 'You' });
        this.cars.push(this.player);
      } else {
        const spec = aiSpecs[aiIdx % aiSpecs.length];
        aiIdx++;
        const car = new Car(spec, {
          ...pose,
          isPlayer: false,
          name: AI_NAMES[slot],
          ai: { difficulty: diff },
        });
        this.cars.push(car);
      }
    }

    // snap camera to player
    this.camX = this.player.x;
    this.camY = this.player.y;

    this.audio.stopMusic();
    this.audio.startLoop('engine');
    this.audio.startLoop('screech');
  }

  abortRace() {
    this.audio.stopAllLoops();
    this.audio.stopMusic();
    this.initDemo();
  }

  // ----- Update --------------------------------------------------------------
  update(dt) {
    if (this.mode === 'demo') {
      this.updateDemo(dt);
      return;
    }

    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const ci = Math.ceil(this.countdown - 1); // 3,2,1 then 0
      if (ci !== this.lastCountInt && ci >= 1 && ci <= 3) {
        this.lastCountInt = ci;
        this.audio.play('countdown', { rate: 1 + (3 - ci) * 0.05 });
      }
      if (this.countdown <= 1 && this.lastCountInt !== 0) {
        this.lastCountInt = 0;
        this.audio.play('go');
        this.lapFlash = 1.2;
        this.lapFlashText = 'GO!';
      }
      if (this.countdown <= 0) {
        this.phase = 'racing';
        this.audio.playMusic(this.track.musicKey);
      }
      // engine idles during countdown; cars stay put
      this.stepCars(dt, true);
      this.updateCamera(dt);
      this.updateFeedback(dt);
      return;
    }

    if (this.phase === 'racing' || this.phase === 'finished') {
      if (this.phase === 'racing') this.raceClock += dt;
      this.stepCars(dt, false);
      this.resolveCollisions();
      this.updatePlaces();
      this.checkFinish();
      this.updateCamera(dt);
      this.updateFeedback(dt);
    }
  }

  updateDemo(dt) {
    this.demoTimer += dt;
    for (const car of this.cars) {
      const input = car.computeAIInput(this.track, this.cars, this.demoTimer);
      car.step(dt, input, this.track);
    }
    this.resolveCollisions();
    this.updatePlaces();
    // follow current leader
    const leader = this.cars.reduce((a, b) =>
      b.totalProgress > a.totalProgress ? b : a
    );
    this.demoFocus = leader;
    this.updateCamera(dt, leader);
    this.updateFeedback(dt);
  }

  stepCars(dt, locked) {
    for (const car of this.cars) {
      if (car.finished) {
        // coast to stop after finishing
        car.step(dt, { throttle: -0.4, steer: 0, handbrake: false, boost: false }, this.track);
        continue;
      }
      let input;
      if (car.isPlayer) {
        input = locked
          ? { throttle: 0, steer: 0, handbrake: false, boost: false }
          : this.input.getState();
      } else {
        input = car.computeAIInput(this.track, this.cars, this.raceClock);
        if (locked) input = { throttle: 0, steer: 0, handbrake: false, boost: false };
      }
      car.step(dt, input, this.track);

      // lap crossing -> record time
      if (car.justCrossedLap && car.isPlayer) {
        const lapTime = this.raceClock - car.curLapStart;
        if (car.lap > 1) {
          car.lapTimes.push(lapTime);
          if (car.bestLap == null || lapTime < car.bestLap) car.bestLap = lapTime;
        }
        car.curLapStart = this.raceClock;
        this.audio.play('lap');
        this.lapFlash = 1.2;
        this.lapFlashText = car.lap === RACE_LAPS ? 'FINAL LAP!' : 'LAP ' + car.lap;
        if (this.onLap) this.onLap(car.lap);
      } else if (car.justCrossedLap) {
        car.curLapStart = this.raceClock;
      }
    }
  }

  checkFinish() {
    for (const car of this.cars) {
      if (!car.finished && car.totalProgress >= RACE_LAPS) {
        car.finished = true;
        car.finishTime = this.raceClock;
        if (car.isPlayer) {
          // record final lap
          const lapTime = this.raceClock - car.curLapStart;
          car.lapTimes.push(lapTime);
          if (car.bestLap == null || lapTime < car.bestLap) car.bestLap = lapTime;
        }
      }
    }
    if (this.player && this.player.finished && this.phase !== 'finished') {
      this.phase = 'finished';
      this.finalizeResults();
    }
  }

  finalizeResults() {
    this.updatePlaces();
    const standings = [...this.cars].sort(this.placeCmp).map((c, i) => ({
      place: i + 1,
      name: c.name,
      car: c.spec.name,
      color: c.color,
      isPlayer: c.isPlayer,
      finished: c.finished,
      time: c.finished ? c.finishTime : null,
    }));
    const won = standings[0] && standings[0].isPlayer;
    this.results = {
      standings,
      playerPlace: standings.find((s) => s.isPlayer).place,
      totalTime: this.player.finishTime,
      bestLap: this.player.bestLap,
      lapTimes: this.player.lapTimes.slice(),
      driver: this.playerDriver,
      trackName: this.track.name,
      won,
    };
    this.audio.stopAllLoops();
    this.audio.stopMusic();
    this.audio.playMusic(won ? 'victory' : 'defeat');
    this.shake = Math.min(this.shake + 6, 12);
    if (this.onFinish) this.onFinish(this.results);
  }

  placeCmp(a, b) {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  }

  updatePlaces() {
    const sorted = [...this.cars].sort(this.placeCmp);
    sorted.forEach((c, i) => (c.place = i + 1));
  }

  resolveCollisions() {
    const R = PHYS.collisionRadius;
    const minD = R * 2;
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        const a = this.cars[i];
        const b = this.cars[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d === 0) {
          dx = 0.5;
          dy = 0.5;
          d = 0.7;
        }
        if (d < minD) {
          const overlap = (minD - d) / 2;
          const ux = dx / d;
          const uy = dy / d;
          // separate
          a.x -= ux * overlap;
          a.y -= uy * overlap;
          b.x += ux * overlap;
          b.y += uy * overlap;
          // exchange a little velocity along normal
          const avn = a.vx * ux + a.vy * uy;
          const bvn = b.vx * ux + b.vy * uy;
          const ma = a.spec.mass;
          const mb = b.spec.mass;
          const p = (2 * (avn - bvn)) / (ma + mb);
          a.vx -= p * mb * ux * 0.7;
          a.vy -= p * mb * uy * 0.7;
          b.vx += p * ma * ux * 0.7;
          b.vy += p * ma * uy * 0.7;
          const impact = Math.abs(avn - bvn);
          if (impact > 90) {
            a.justBumped = b.justBumped = true;
            if (a.isPlayer || b.isPlayer) {
              this.audio.play('crash', { volume: Math.min(0.6, impact / 600) });
              this.shake = Math.min(this.shake + impact / 120, 9);
              this.particles.spark((a.x + b.x) / 2, (a.y + b.y) / 2);
            }
          }
        }
      }
    }
  }

  updateCamera(dt, focusOverride) {
    const focus = focusOverride || (this.mode === 'race' ? this.player : this.cars[0]);
    if (!focus) return;
    // look slightly ahead in travel direction
    const lead = Math.min(focus.speed * 0.18, 120);
    const tx = focus.x + Math.cos(focus.angle) * lead;
    const ty = focus.y + Math.sin(focus.angle) * lead;
    const k = 1 - Math.pow(0.001, dt); // smooth follow
    this.camX += (tx - this.camX) * k;
    this.camY += (ty - this.camY) * k;

    // subtle speed zoom-out
    const targetZoom = 1.06 - Math.min(focus.speed / 4200, 0.16);
    this.zoom += (targetZoom - this.zoom) * (1 - Math.pow(0.01, dt));

    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 18);
  }

  updateFeedback(dt) {
    // particles for every car; audio only for player
    for (const car of this.cars) {
      const sp = car.speed;
      const rear = {
        x: car.x - Math.cos(car.angle) * 20,
        y: car.y - Math.sin(car.angle) * 20,
      };
      if (car.skidding && sp > 80) {
        // skid marks at rear wheels
        const wx = -Math.sin(car.angle);
        const wy = Math.cos(car.angle);
        this.skid.addMark(rear.x + wx * 7, rear.y + wy * 7, 3.4, 0.5);
        this.skid.addMark(rear.x - wx * 7, rear.y - wy * 7, 3.4, 0.5);
        if (Math.random() < 0.6) this.particles.smoke(rear.x, rear.y, car.vx, car.vy);
      }
      if (car.onGrass && sp > 120 && Math.random() < 0.5) {
        this.particles.dust(rear.x, rear.y, car.vx, car.vy);
      }
      if (car.boosting && Math.random() < 0.9) {
        this.particles.flame(rear.x, rear.y, car.vx, car.vy);
      }
    }
    this.particles.update(dt);
    this.skid.update(dt);
    if (this.lapFlash > 0) this.lapFlash -= dt;

    // ----- player audio: engine + screech -----
    if (this.mode === 'race' && this.player) {
      const p = this.player;
      const sp = p.speed;
      const norm = Math.min(1, sp / (p.spec.maxSpeed * 1.2));
      const rate = 0.7 + norm * 1.7 + (p.boosting ? 0.2 : 0);
      const vol = 0.12 + norm * 0.4;
      this.audio.setLoop('engine', { rate, volume: this.phase === 'idle' ? 0 : vol });
      const screechVol = p.skidding && sp > 90 ? Math.min(0.5, p.slipAmount * 0.6) : 0;
      this.audio.setLoop('screech', { volume: screechVol, rate: 0.9 + p.slipAmount * 0.3 });
      if (p.boosting && Math.random() < 0.04) this.audio.play('boost', { volume: 0.25 });
    }
  }

  resize(cssW, cssH, dpr) {
    this.viewW = cssW;
    this.viewH = cssH;
    this.dpr = dpr;
    this.canvas.width = Math.floor(cssW * dpr);
    this.canvas.height = Math.floor(cssH * dpr);
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
  }

  // ----- Rendering -----------------------------------------------------------
  render() {
    const ctx = this.ctx;
    const W = this.viewW;
    const H = this.viewH;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // full-viewport ground backdrop so camera edges are never empty
    ctx.fillStyle = this.track.theme.grassDark;
    ctx.fillRect(0, 0, W, H);

    const shx = this.shake ? (Math.random() - 0.5) * this.shake : 0;
    const shy = this.shake ? (Math.random() - 0.5) * this.shake : 0;

    ctx.save();
    ctx.translate(W / 2 + shx, H / 2 + shy);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    this.track.drawWorld(ctx);
    this.skid.draw(ctx);
    this.track.drawDecor(ctx);
    this.particles.draw(ctx);

    const leader = this.cars.reduce((a, b) => (b.place < a.place ? b : a), this.cars[0]);
    // draw non-leaders first, leader/player on top
    for (const car of this.cars) {
      if (car === this.player || car === leader) continue;
      car.draw(ctx, false);
    }
    for (const car of this.cars) {
      if (car === this.player || car === leader) car.draw(ctx, car === leader);
    }

    ctx.restore();

    if (this.mode === 'race') {
      this.drawHUD(ctx, W, H);
      if (this.player && this.player.boosting) this.drawSpeedLines(ctx, W, H);
    }
  }

  drawSpeedLines(ctx, W, H) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const edge = Math.random() > 0.5 ? 0 : W;
      const y = Math.random() * H;
      const len = 30 + Math.random() * 60;
      ctx.beginPath();
      ctx.moveTo(edge, y);
      ctx.lineTo(edge === 0 ? len : W - len, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ----- HUD -----------------------------------------------------------------
  drawHUD(ctx, W, H) {
    const p = this.player;
    if (!p) return;
    ctx.save();
    ctx.textBaseline = 'top';

    // Top-left: lap + position panel
    panel(ctx, 16, 16, 168, 86);
    ctx.fillStyle = '#9fb0c8';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText('LAP', 30, 28);
    ctx.fillText('POSITION', 96, 28);
    ctx.fillStyle = '#fff';
    ctx.font = '700 30px system-ui, sans-serif';
    ctx.fillText(`${Math.min(p.lap, RACE_LAPS)}/${RACE_LAPS}`, 28, 46);
    ctx.fillStyle = this.placeColor(p.place);
    ctx.fillText(`${p.place}/${this.cars.length}`, 96, 46);

    // Driver badge (below the lap panel)
    const drv = this.playerDriver;
    if (drv) {
      panel(ctx, 16, 110, 168, 40);
      ctx.font = '22px system-ui, sans-serif';
      ctx.fillText(drv.emoji, 28, 118);
      ctx.fillStyle = drv.color;
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.fillText(drv.name, 62, 121);
    }

    // Top-right: timer + best lap
    panel(ctx, W - 200, 16, 184, 86);
    ctx.fillStyle = '#9fb0c8';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText('TIME', W - 186, 28);
    ctx.fillText('BEST LAP', W - 100, 28);
    ctx.fillStyle = '#fff';
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText(fmtTime(this.raceClock), W - 186, 48);
    ctx.fillStyle = '#ffd54a';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillText(p.bestLap != null ? fmtTime(p.bestLap) : '--:--', W - 100, 50);

    // Bottom-center: speedometer
    this.drawSpeedo(ctx, W / 2, H - 18, p);

    // Boost gauge (bottom-center-left)
    this.drawBoostGauge(ctx, W / 2 - 150, H - 40, p);

    // Minimap (bottom-left)
    this.drawMinimap(ctx, 16, H - 166, 150);

    // Countdown
    if (this.phase === 'countdown' && this.countdown > 1) {
      const n = Math.ceil(this.countdown - 1);
      if (n >= 1 && n <= 3) {
        ctx.fillStyle = 'rgba(0,0,0,0.0)';
        ctx.textAlign = 'center';
        ctx.fillStyle = ['#ff3b3b', '#ffb020', '#27c66b'][n - 1];
        const scale = 1 + (1 - (this.countdown - 1 - (n - 1))) * 0.4;
        ctx.font = `800 ${Math.floor(110 * scale)}px system-ui, sans-serif`;
        ctx.fillText(String(n), W / 2, H / 2 - 70);
        ctx.textAlign = 'left';
      }
    }

    // Lap flash / GO message
    if (this.lapFlash > 0) {
      const a = Math.min(1, this.lapFlash);
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.fillStyle = this.lapFlashText === 'GO!' ? '#27c66b' : '#ffd54a';
      ctx.font = '800 64px system-ui, sans-serif';
      ctx.fillText(this.lapFlashText, W / 2, H / 2 - 40);
      ctx.textAlign = 'left';
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  drawSpeedo(ctx, cx, baseY, p) {
    const r = 64;
    const cy = baseY - r * 0.2;
    ctx.save();
    ctx.translate(cx, cy);
    // backdrop arc
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(10,14,22,0.7)';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI * 0.8, Math.PI * 2.2);
    ctx.stroke();
    // value arc
    const maxKmh = 320;
    const kmh = Math.max(0, p.speed * SPEED_TO_KMH);
    const frac = Math.min(1, kmh / maxKmh);
    const a0 = Math.PI * 0.8;
    const a1 = a0 + (Math.PI * 1.4) * frac;
    const grad = ctx.createLinearGradient(-r, 0, r, 0);
    grad.addColorStop(0, '#27c66b');
    grad.addColorStop(0.6, '#ffd54a');
    grad.addColorStop(1, '#ff3b3b');
    ctx.strokeStyle = p.boosting ? '#7fd1ff' : grad;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a1);
    ctx.stroke();
    // number
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.font = '800 34px system-ui, sans-serif';
    ctx.fillText(String(Math.round(kmh)), 0, -2);
    ctx.fillStyle = '#9fb0c8';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText('km/h', 0, 26);
    ctx.fillText('GEAR ' + p.gear, 0, 42);
    ctx.textAlign = 'left';
    ctx.restore();
  }

  drawBoostGauge(ctx, x, y, p) {
    const w = 120;
    const h = 14;
    ctx.save();
    ctx.fillStyle = 'rgba(10,14,22,0.7)';
    roundRectPath(ctx, x, y, w, h, 7);
    ctx.fill();
    const frac = p.boost / 100;
    const grad = ctx.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, '#2f7bff');
    grad.addColorStop(1, '#7fd1ff');
    ctx.fillStyle = p.boosting ? '#7fd1ff' : grad;
    roundRectPath(ctx, x + 2, y + 2, (w - 4) * frac, h - 4, 5);
    ctx.fill();
    ctx.fillStyle = '#9fb0c8';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText('NITRO (SHIFT)', x, y - 14);
    ctx.restore();
  }

  drawMinimap(ctx, x, y, size) {
    const b = this.track.bounds;
    const bw = b.maxX - b.minX;
    const bh = b.maxY - b.minY;
    const scale = size / Math.max(bw, bh);
    const ox = x + (size - bw * scale) / 2;
    const oy = y + (size - bh * scale) / 2;
    ctx.save();
    panel(ctx, x - 6, y - 6, size + 12, size + 12);
    const toX = (wx) => ox + (wx - b.minX) * scale;
    const toY = (wy) => oy + (wy - b.minY) * scale;
    // track ribbon
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = Math.max(3, this.track.width * scale);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    const S = this.track.samples;
    ctx.moveTo(toX(S[0].x), toY(S[0].y));
    for (let i = 1; i < S.length; i++) ctx.lineTo(toX(S[i].x), toY(S[i].y));
    ctx.closePath();
    ctx.stroke();
    // cars
    for (const car of this.cars) {
      ctx.fillStyle = car.isPlayer ? '#ffffff' : car.color;
      ctx.beginPath();
      ctx.arc(toX(car.x), toY(car.y), car.isPlayer ? 4 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  placeColor(place) {
    if (place === 1) return '#ffd54a';
    if (place === 2) return '#cfd6e2';
    if (place === 3) return '#e09a5a';
    return '#fff';
  }
}

// ----- small canvas helpers ---------------------------------------------------
function panel(ctx, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(12,17,28,0.62)';
  roundRectPath(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function fmtTime(s) {
  if (s == null || !isFinite(s)) return '--:--';
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  const ms = Math.floor((s * 1000) % 1000);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}
