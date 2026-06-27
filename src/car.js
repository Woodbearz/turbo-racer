// ============================================================================
// car.js — Car entity: arcade drift physics, lap/progress tracking, AI driver,
// and sprite rendering. One class drives both player and AI (isPlayer flag).
// ============================================================================

import { PHYS, BOOST, RACE_LAPS } from './config.js';

export class Car {
  constructor(spec, opts) {
    this.spec = spec;
    this.isPlayer = !!opts.isPlayer;
    this.name = opts.name || spec.name;
    this.color = spec.color;
    this.accent = spec.accentColor;

    // pose
    this.x = opts.x;
    this.y = opts.y;
    this.angle = opts.angle; // radians, 0 = +x
    this.vx = 0;
    this.vy = 0;

    // race state
    this.totalProgress = 0; // continuous laps completed (fractional)
    this.prevProgress = null; // last normalized progress [0,1)
    this.lap = 1;
    this.place = 1;
    this.finished = false;
    this.finishTime = 0;
    this.lapTimes = [];
    this.bestLap = null;
    this.curLapStart = 0;
    this.onGrass = false;

    // boost
    this.boost = BOOST.max;
    this.boosting = false;

    // feedback flags (read by game for audio/particles)
    this.skidding = false;
    this.slipAmount = 0;
    this.justBumped = false;
    this.justCrossedLap = 0; // lap number if crossed this frame, else 0

    // AI
    this.ai = opts.ai || null; // {difficulty, ...}
    this.aiTargetSpeed = 0;
    this.aiWander = Math.random() * 1000;

    // gear (cosmetic, for HUD)
    this.gear = 1;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  // forward signed speed (negative when reversing)
  get forwardSpeed() {
    return this.vx * Math.cos(this.angle) + this.vy * Math.sin(this.angle);
  }

  // ---- Physics step (fixed dt) ---------------------------------------------
  // input: {throttle:-1..1, steer:-1..1, handbrake:bool, boost:bool}
  step(dt, input, track) {
    const spec = this.spec;
    this.justBumped = false;
    this.justCrossedLap = 0;

    // --- Boost handling
    let wantBoost = input.boost && this.boost > 0 && input.throttle > 0;
    this.boosting = wantBoost;
    if (wantBoost) {
      this.boost = Math.max(0, this.boost - BOOST.drainPerSec * dt);
    } else {
      this.boost = Math.min(BOOST.max, this.boost + BOOST.refillPerSec * dt);
    }
    const speedMult = wantBoost ? BOOST.speedMult : 1;
    const accelMult = wantBoost ? BOOST.accelMult : 1;

    // --- Off-track check
    const near = track.nearest(this.x, this.y);
    this.onGrass = near.dist > track.halfWidth;
    this.trackProgressRaw = near.progress;

    // --- Decompose velocity into forward / lateral
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    let fwd = this.vx * cos + this.vy * sin;
    let lat = -this.vx * sin + this.vy * cos;

    // --- Steering: authority scales with speed; reverse flips it
    const absFwd = Math.abs(fwd);
    const authority = Math.min(1, absFwd / PHYS.steerSpeedRef);
    const dir = fwd >= 0 ? 1 : -1;
    this.angle += input.steer * spec.handling * authority * dir * dt;

    // --- Throttle / brake
    let maxSpeed = spec.maxSpeed * speedMult;
    if (this.onGrass) maxSpeed = Math.min(maxSpeed, PHYS.grassMaxSpeed);

    if (input.throttle > 0) {
      fwd += spec.accel * accelMult * input.throttle * dt;
    } else if (input.throttle < 0) {
      if (fwd > 1) {
        fwd -= spec.brake * dt; // braking
      } else {
        fwd -= spec.accel * 0.6 * dt; // reverse
        if (fwd < -PHYS.reverseMax) fwd = -PHYS.reverseMax;
      }
    }

    // rolling resistance toward 0
    if (fwd > 0) fwd = Math.max(0, fwd - PHYS.rollResist * dt);
    else if (fwd < 0) fwd = Math.min(0, fwd + PHYS.rollResist * dt);

    // linear drag + speed clamp
    fwd *= Math.pow(1 - 0.0006, 1); // tiny inherent loss
    if (fwd > maxSpeed) fwd = Math.max(maxSpeed, fwd - 600 * dt); // ease down
    if (fwd > maxSpeed) fwd = maxSpeed;

    // extra grass slow-down
    if (this.onGrass && fwd > PHYS.grassMaxSpeed) {
      fwd -= PHYS.grassFriction * 40 * dt;
    }

    // --- Lateral grip (drift). Lower grip -> more slide.
    let grip = spec.grip;
    if (input.handbrake) grip = PHYS.handbrakeGrip;
    if (this.onGrass) grip *= 0.5;
    const latDecay = Math.min(1, grip * dt);
    const latBefore = lat;
    lat -= lat * latDecay;

    // slip metric for skid/screech feedback
    this.slipAmount = Math.min(1, Math.abs(latBefore) / 220);
    this.skidding =
      (input.handbrake && absFwd > 60) || (this.slipAmount > 0.35 && absFwd > 120);

    // --- Recompose velocity
    this.vx = cos * fwd - sin * lat;
    this.vy = sin * fwd + cos * lat;

    // --- Integrate position
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // cosmetic gear
    this.gear = Math.max(1, Math.min(6, Math.floor(absFwd / 110) + 1));

    // --- Lap / progress tracking
    this.updateProgress(near.progress);
  }

  updateProgress(p) {
    if (this.prevProgress === null) {
      this.prevProgress = p;
      return;
    }
    let delta = p - this.prevProgress;
    if (delta > 0.5) delta -= 1; // wrapped backward
    else if (delta < -0.5) delta += 1; // wrapped forward across start
    this.totalProgress += delta;
    this.prevProgress = p;

    if (this.totalProgress < 0) this.totalProgress = 0;

    const newLap = Math.min(RACE_LAPS, Math.floor(this.totalProgress) + 1);
    if (newLap > this.lap && this.totalProgress > 0.05) {
      this.lap = newLap;
      this.justCrossedLap = newLap;
    }
  }

  // ---- AI driver: produce an input object ----------------------------------
  computeAIInput(track, cars, raceTime) {
    const ai = this.ai;
    const p = this.totalProgress;
    const frac = ((p % 1) + 1) % 1;

    // lookahead distance grows with skill and speed
    const skill = ai.difficulty.aiSkill;
    const look = 0.012 + 0.03 * skill + (this.speed / track.totalLen) * 0.9;
    const target = track.pointAt(frac + look);

    // steer toward target
    const dx = target.x - this.x;
    const dy = target.y - this.y;
    let desired = Math.atan2(dy, dx);
    let diff = normalizeAngle(desired - this.angle);

    // gentle wander so AI feels organic (more on easy)
    this.aiWander += 0.016;
    const wobble = (1 - skill) * 0.12 * Math.sin(this.aiWander * 1.7);
    diff += wobble;

    const steer = clamp(diff * 2.2, -1, 1);

    // throttle: ease off for sharp upcoming corners
    const curve = track.curvatureAt(frac, 0.05);
    const cornerFactor = clamp(1 - curve * (1.4 - skill * 0.5), 0.35, 1);
    // also slow if heading error large
    const errFactor = clamp(1 - Math.abs(diff) * 0.7, 0.45, 1);

    let throttle = cornerFactor * errFactor;

    // rubber-band: nudge AI speed relative to player progress
    const player = cars.find((c) => c.isPlayer);
    let speedCap = this.spec.maxSpeed * ai.difficulty.aiSpeed;
    if (player && ai.difficulty.rubber > 0) {
      const gap = player.totalProgress - this.totalProgress;
      speedCap *= 1 + clamp(gap, -0.5, 0.6) * ai.difficulty.rubber * 4;
    }
    // throttle down if already at AI target speed
    if (this.forwardSpeed > speedCap) throttle *= 0.3;

    // avoid the car directly ahead a touch (simple side-step)
    let avoidSteer = 0;
    for (const o of cars) {
      if (o === this) continue;
      const ox = o.x - this.x;
      const oy = o.y - this.y;
      const d = Math.hypot(ox, oy);
      if (d < 70) {
        const rel = normalizeAngle(Math.atan2(oy, ox) - this.angle);
        if (Math.abs(rel) < 1.0) avoidSteer += -Math.sign(rel) * 0.5;
      }
    }

    // boost on straights when skilled and has charge
    const boost =
      skill > 0.8 && curve < 0.15 && this.boost > 40 && Math.abs(diff) < 0.3;

    return {
      throttle: clamp(throttle, 0, 1),
      steer: clamp(steer + avoidSteer, -1, 1),
      handbrake: false,
      boost,
    };
  }

  // ---- Rendering ------------------------------------------------------------
  draw(ctx, isLeader) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);

    const w = 38; // length
    const h = 20; // width

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    roundRect(ctx, -w / 2 + 3, -h / 2 + 4, w, h, 5);
    ctx.fill();

    // body
    ctx.fillStyle = this.color;
    roundRect(ctx, -w / 2, -h / 2, w, h, 5);
    ctx.fill();

    // body shading
    const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    grad.addColorStop(0, 'rgba(255,255,255,0.25)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.25)');
    ctx.fillStyle = grad;
    roundRect(ctx, -w / 2, -h / 2, w, h, 5);
    ctx.fill();

    // cockpit / windshield
    ctx.fillStyle = 'rgba(20,28,40,0.85)';
    roundRect(ctx, 0, -h / 2 + 4, 11, h - 8, 3);
    ctx.fill();

    // accent stripe down the nose
    ctx.fillStyle = this.accent;
    ctx.fillRect(-w / 2 + 4, -2, w - 18, 4);

    // wheels
    ctx.fillStyle = '#101012';
    ctx.fillRect(-w / 2 + 4, -h / 2 - 3, 9, 4);
    ctx.fillRect(-w / 2 + 4, h / 2 - 1, 9, 4);
    ctx.fillRect(w / 2 - 13, -h / 2 - 3, 9, 4);
    ctx.fillRect(w / 2 - 13, h / 2 - 1, 9, 4);

    // boost flare at the rear
    if (this.boosting) {
      ctx.fillStyle = 'rgba(255,160,40,0.9)';
      ctx.beginPath();
      ctx.moveTo(-w / 2, -4);
      ctx.lineTo(-w / 2 - 12 - Math.random() * 6, 0);
      ctx.lineTo(-w / 2, 4);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();

    // leader crown / player marker (screen-aligned, drawn unrotated)
    if (this.isPlayer || isLeader) {
      ctx.save();
      ctx.translate(this.x, this.y - 30);
      ctx.fillStyle = this.isPlayer ? '#ffffff' : '#ffd700';
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.lineTo(-6, -2);
      ctx.lineTo(6, -2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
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

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}
