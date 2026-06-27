// ============================================================================
// particles.js — Lightweight particle system (drift smoke, boost flames,
// grass dust, sparks) plus a persistent skid-mark layer.
// ============================================================================

export class Particles {
  constructor() {
    this.list = [];
  }

  spawn(x, y, opts = {}) {
    this.list.push({
      x,
      y,
      vx: opts.vx || 0,
      vy: opts.vy || 0,
      life: opts.life || 0.5,
      maxLife: opts.life || 0.5,
      size: opts.size || 6,
      growth: opts.growth || 0,
      color: opts.color || '200,200,200',
      alpha: opts.alpha != null ? opts.alpha : 0.6,
      drag: opts.drag != null ? opts.drag : 0.9,
    });
  }

  smoke(x, y, vx, vy) {
    this.spawn(x, y, {
      vx: vx * 0.1 + rand(-12, 12),
      vy: vy * 0.1 + rand(-12, 12),
      life: rand(0.4, 0.7),
      size: rand(7, 12),
      growth: 26,
      color: '230,230,230',
      alpha: 0.5,
      drag: 0.92,
    });
  }

  dust(x, y, vx, vy) {
    this.spawn(x, y, {
      vx: vx * 0.15 + rand(-20, 20),
      vy: vy * 0.15 + rand(-20, 20),
      life: rand(0.3, 0.6),
      size: rand(5, 9),
      growth: 18,
      color: '120,90,50',
      alpha: 0.55,
      drag: 0.9,
    });
  }

  flame(x, y, vx, vy) {
    this.spawn(x, y, {
      vx: -vx * 0.2 + rand(-10, 10),
      vy: -vy * 0.2 + rand(-10, 10),
      life: rand(0.18, 0.33),
      size: rand(5, 9),
      growth: -10,
      color: Math.random() > 0.5 ? '255,170,40' : '255,90,30',
      alpha: 0.85,
      drag: 0.88,
    });
  }

  spark(x, y) {
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(60, 220);
      this.spawn(x, y, {
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: rand(0.2, 0.45),
        size: rand(2, 4),
        growth: -4,
        color: '255,220,120',
        alpha: 0.95,
        drag: 0.86,
      });
    }
  }

  update(dt) {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i];
      p.life -= dt;
      if (p.life <= 0) {
        l[i] = l[l.length - 1];
        l.pop();
        continue;
      }
      const d = Math.pow(p.drag, dt * 60);
      p.vx *= d;
      p.vy *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += p.growth * dt;
      if (p.size < 0.5) p.size = 0.5;
    }
  }

  draw(ctx) {
    for (const p of this.list) {
      const k = p.life / p.maxLife;
      ctx.globalAlpha = p.alpha * k;
      ctx.fillStyle = `rgb(${p.color})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

// Persistent skid marks rendered to an offscreen canvas matching world size.
export class SkidLayer {
  constructor(bounds) {
    this.ox = bounds.minX;
    this.oy = bounds.minY;
    const w = Math.ceil(bounds.maxX - bounds.minX);
    const h = Math.ceil(bounds.maxY - bounds.minY);
    this.canvas = document.createElement('canvas');
    // cap memory: scale down large worlds
    this.scale = Math.min(1, 2200 / Math.max(w, h));
    this.canvas.width = Math.ceil(w * this.scale);
    this.canvas.height = Math.ceil(h * this.scale);
    this.ctx = this.canvas.getContext('2d');
    this.fadeTimer = 0;
  }

  addMark(x, y, r, alpha) {
    const c = this.ctx;
    const sx = (x - this.ox) * this.scale;
    const sy = (y - this.oy) * this.scale;
    c.fillStyle = `rgba(20,20,22,${alpha})`;
    c.beginPath();
    c.arc(sx, sy, r * this.scale, 0, Math.PI * 2);
    c.fill();
  }

  // Occasionally fade marks so the track doesn't fully saturate over a race.
  update(dt) {
    this.fadeTimer += dt;
    if (this.fadeTimer >= 2.5) {
      this.fadeTimer = 0;
      this.ctx.save();
      this.ctx.globalCompositeOperation = 'destination-out';
      this.ctx.fillStyle = 'rgba(0,0,0,0.06)';
      this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      this.ctx.restore();
    }
  }

  draw(ctx) {
    ctx.drawImage(
      this.canvas,
      this.ox,
      this.oy,
      this.canvas.width / this.scale,
      this.canvas.height / this.scale
    );
  }
}

function rand(a, b) {
  return a + Math.random() * (b - a);
}
