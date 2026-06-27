// ============================================================================
// track.js — Builds the racing circuit from control points, provides
// nearest-point / progress queries for lap logic & AI, and renders the world.
// ============================================================================

import { TRACKS } from './config.js';

// Catmull-Rom interpolation between p1 and p2 (p0,p3 are neighbours).
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 *
      (2 * p1[0] +
        (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 *
      (2 * p1[1] +
        (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export class Track {
  constructor(def = TRACKS[0]) {
    this.def = def;
    this.width = def.width;
    this.halfWidth = def.width / 2;
    this.name = def.name;
    this.theme = def.theme;
    this.musicKey = def.musicKey;
    this.samples = []; // [{x,y}] smooth closed centerline
    this.cumLen = []; // cumulative arc length at each sample
    this.totalLen = 0;
    this.build();
    this.computeBounds();
    this.decor = this.buildDecor();
  }

  build() {
    const ctrl = this.def.control;
    const n = ctrl.length;
    const perSeg = 18;
    for (let i = 0; i < n; i++) {
      const p0 = ctrl[(i - 1 + n) % n];
      const p1 = ctrl[i];
      const p2 = ctrl[(i + 1) % n];
      const p3 = ctrl[(i + 2) % n];
      for (let s = 0; s < perSeg; s++) {
        const t = s / perSeg;
        const [x, y] = catmullRom(p0, p1, p2, p3, t);
        this.samples.push({ x, y });
      }
    }
    // cumulative arc length (closed loop)
    let len = 0;
    this.cumLen.push(0);
    for (let i = 1; i < this.samples.length; i++) {
      len += dist(this.samples[i - 1], this.samples[i]);
      this.cumLen.push(len);
    }
    // closing segment back to start
    len += dist(this.samples[this.samples.length - 1], this.samples[0]);
    this.totalLen = len;

    // tangents (direction of travel) at each sample
    this.tangents = this.samples.map((p, i) => {
      const a = this.samples[(i - 1 + this.samples.length) % this.samples.length];
      const b = this.samples[(i + 1) % this.samples.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const m = Math.hypot(dx, dy) || 1;
      return { x: dx / m, y: dy / m };
    });
  }

  computeBounds() {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const p of this.samples) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    const m = this.width + 200;
    this.bounds = { minX: minX - m, minY: minY - m, maxX: maxX + m, maxY: maxY + m };
  }

  // Nearest point on centerline to (x,y). Returns distance, progress [0,1),
  // and the local tangent. O(samples) but samples are few — cheap.
  nearest(x, y) {
    let best = Infinity;
    let bestIdx = 0;
    let bestT = 0;
    const S = this.samples;
    const N = S.length;
    for (let i = 0; i < N; i++) {
      const a = S[i];
      const b = S[(i + 1) % N];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const apx = x - a.x;
      const apy = y - a.y;
      const len2 = abx * abx + aby * aby || 1;
      let t = (apx * abx + apy * aby) / len2;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const px = a.x + abx * t;
      const py = a.y + aby * t;
      const d = (x - px) * (x - px) + (y - py) * (y - py);
      if (d < best) {
        best = d;
        bestIdx = i;
        bestT = t;
      }
    }
    const segStart = this.cumLen[bestIdx];
    const segEnd =
      bestIdx + 1 < N ? this.cumLen[bestIdx + 1] : this.totalLen;
    const arc = segStart + (segEnd - segStart) * bestT;
    return {
      dist: Math.sqrt(best),
      progress: arc / this.totalLen,
      index: bestIdx,
      tangent: this.tangents[bestIdx],
    };
  }

  // Point + tangent at a normalized progress p in [0,1).
  pointAt(p) {
    p = ((p % 1) + 1) % 1;
    const target = p * this.totalLen;
    const N = this.samples.length;
    // binary-ish linear search (samples small)
    let i = 0;
    while (i < N - 1 && this.cumLen[i + 1] < target) i++;
    const segStart = this.cumLen[i];
    const segEnd = i + 1 < N ? this.cumLen[i + 1] : this.totalLen;
    const t = (target - segStart) / (segEnd - segStart || 1);
    const a = this.samples[i];
    const b = this.samples[(i + 1) % N];
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      tangent: this.tangents[i],
    };
  }

  // Local curvature estimate around progress p (0 straight .. 1 sharp).
  curvatureAt(p, ahead = 0.04) {
    const t1 = this.pointAt(p).tangent;
    const t2 = this.pointAt(p + ahead).tangent;
    const dot = t1.x * t2.x + t1.y * t2.y;
    return 1 - Math.max(-1, Math.min(1, dot)); // 0..2
  }

  // Decorative props placed just outside the tarmac. The pair of prop types is
  // chosen by the theme (classic = tree/tyres, desert = cactus/rock,
  // pine = pine/rock); placement logic is identical across themes.
  buildDecor() {
    const decor = [];
    const N = this.samples.length;
    const kind = this.theme.decor || 'classic';
    const types =
      kind === 'desert'
        ? ['rock', 'cactus']
        : kind === 'pine'
        ? ['rock', 'pine']
        : ['tree', 'tyres'];
    for (let i = 0; i < N; i += 6) {
      const p = this.samples[i];
      const t = this.tangents[i];
      const nx = -t.y;
      const ny = t.x;
      const off = this.halfWidth + 46;
      // alternate sides, deterministic pseudo-random sizes
      const seed = (i * 9301 + 49297) % 233280;
      const r = seed / 233280;
      const side = i % 12 < 6 ? 1 : -1;
      if (r > 0.45) {
        decor.push({
          type: r > 0.78 ? types[0] : types[1],
          x: p.x + nx * off * side,
          y: p.y + ny * off * side,
          s: 0.7 + r * 0.7,
        });
      }
    }
    return decor;
  }

  // -------- Rendering --------------------------------------------------------
  drawWorld(ctx) {
    const th = this.theme;
    // grass background fill within bounds
    const b = this.bounds;
    ctx.fillStyle = th.grass;
    ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);

    // subtle ground stripes for motion reference
    ctx.fillStyle = th.grassDark;
    const stripe = 120;
    for (let gx = b.minX; gx < b.maxX; gx += stripe * 2) {
      ctx.fillRect(gx, b.minY, stripe, b.maxY - b.minY);
    }

    this.tracePath(ctx);
    // road edge (slightly wider, darker) then tarmac on top
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = th.roadEdge;
    ctx.lineWidth = this.width + 18;
    ctx.stroke();

    this.tracePath(ctx);
    ctx.strokeStyle = th.road;
    ctx.lineWidth = this.width;
    ctx.stroke();

    this.drawCurbs(ctx);
    this.drawCenterLine(ctx);
    this.drawStartLine(ctx);
  }

  tracePath(ctx) {
    const S = this.samples;
    ctx.beginPath();
    ctx.moveTo(S[0].x, S[0].y);
    for (let i = 1; i < S.length; i++) ctx.lineTo(S[i].x, S[i].y);
    ctx.closePath();
  }

  drawCenterLine(ctx) {
    const S = this.samples;
    ctx.save();
    ctx.setLineDash([26, 28]);
    ctx.lineDashOffset = 0;
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = this.theme.centerLine;
    ctx.lineWidth = 5;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(S[0].x, S[0].y);
    for (let i = 1; i < S.length; i++) ctx.lineTo(S[i].x, S[i].y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  // Red/white curb stripes along both tarmac edges.
  drawCurbs(ctx) {
    const S = this.samples;
    const N = S.length;
    const hw = this.halfWidth;
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < N; i++) {
        const p = S[i];
        const t = this.tangents[i];
        const nx = -t.y * side;
        const ny = t.x * side;
        const ex = p.x + nx * hw;
        const ey = p.y + ny * hw;
        const next = S[(i + 1) % N];
        const tn = this.tangents[(i + 1) % N];
        const ex2 = next.x + -tn.y * side * hw;
        const ey2 = next.y + tn.x * side * hw;
        ctx.strokeStyle = i % 2 === 0 ? this.theme.curbRed : this.theme.curbWhite;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex2, ey2);
        ctx.stroke();
      }
    }
  }

  drawStartLine(ctx) {
    // checkered line across the tarmac near startSegment.
    const idx = 4; // a few samples in, on the left straight
    const p = this.samples[idx];
    const t = this.tangents[idx];
    const nx = -t.y;
    const ny = t.x;
    const hw = this.halfWidth;
    const cols = 10;
    const cellW = (hw * 2) / cols;
    const depth = 30;
    ctx.save();
    for (let row = 0; row < 2; row++) {
      for (let c = 0; c < cols; c++) {
        const black = (c + row) % 2 === 0;
        ctx.fillStyle = black ? '#101010' : '#f5f5f5';
        const startOff = -hw + c * cellW;
        const ax = p.x + nx * startOff + t.x * (row * depth);
        const ay = p.y + ny * startOff + t.y * (row * depth);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(ax + nx * cellW, ay + ny * cellW);
        ctx.lineTo(ax + nx * cellW + t.x * depth, ay + ny * cellW + t.y * depth);
        ctx.lineTo(ax + t.x * depth, ay + t.y * depth);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
    this.startLine = { x: p.x, y: p.y, tx: t.x, ty: t.y, nx, ny, hw };
  }

  drawDecor(ctx) {
    for (const d of this.decor) {
      // soft ground shadow shared by most props
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(d.x + 4, d.y + 6, 18 * d.s, 12 * d.s, 0, 0, Math.PI * 2);
      ctx.fill();

      switch (d.type) {
        case 'tree': {
          ctx.fillStyle = '#14502a';
          ctx.beginPath();
          ctx.arc(d.x, d.y, 20 * d.s, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#1c6b39';
          ctx.beginPath();
          ctx.arc(d.x - 5 * d.s, d.y - 5 * d.s, 12 * d.s, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'pine': {
          // layered conifer triangles
          ctx.fillStyle = '#0f3d22';
          for (let layer = 0; layer < 3; layer++) {
            const w = (22 - layer * 4) * d.s;
            const yTop = d.y - (10 + layer * 9) * d.s;
            const yBot = d.y - (layer * 9 - 4) * d.s;
            ctx.beginPath();
            ctx.moveTo(d.x, yTop);
            ctx.lineTo(d.x - w, yBot);
            ctx.lineTo(d.x + w, yBot);
            ctx.closePath();
            ctx.fillStyle = layer === 1 ? '#175232' : '#0f3d22';
            ctx.fill();
          }
          break;
        }
        case 'cactus': {
          ctx.fillStyle = '#2f7d3f';
          // trunk
          roundRect(ctx, d.x - 4 * d.s, d.y - 22 * d.s, 8 * d.s, 30 * d.s, 4 * d.s);
          ctx.fill();
          // arms
          roundRect(ctx, d.x - 14 * d.s, d.y - 14 * d.s, 8 * d.s, 6 * d.s, 3 * d.s);
          ctx.fill();
          roundRect(ctx, d.x - 14 * d.s, d.y - 22 * d.s, 6 * d.s, 12 * d.s, 3 * d.s);
          ctx.fill();
          roundRect(ctx, d.x + 6 * d.s, d.y - 18 * d.s, 8 * d.s, 6 * d.s, 3 * d.s);
          ctx.fill();
          roundRect(ctx, d.x + 8 * d.s, d.y - 26 * d.s, 6 * d.s, 12 * d.s, 3 * d.s);
          ctx.fill();
          break;
        }
        case 'rock': {
          ctx.fillStyle = '#7a7066';
          ctx.beginPath();
          ctx.moveTo(d.x - 14 * d.s, d.y + 6 * d.s);
          ctx.lineTo(d.x - 8 * d.s, d.y - 10 * d.s);
          ctx.lineTo(d.x + 4 * d.s, d.y - 13 * d.s);
          ctx.lineTo(d.x + 14 * d.s, d.y - 2 * d.s);
          ctx.lineTo(d.x + 10 * d.s, d.y + 7 * d.s);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.beginPath();
          ctx.moveTo(d.x - 8 * d.s, d.y - 10 * d.s);
          ctx.lineTo(d.x + 4 * d.s, d.y - 13 * d.s);
          ctx.lineTo(d.x + 1 * d.s, d.y - 3 * d.s);
          ctx.closePath();
          ctx.fill();
          break;
        }
        default: {
          // tyre stack
          ctx.fillStyle = '#111';
          for (let k = 0; k < 3; k++) {
            ctx.beginPath();
            ctx.arc(d.x + (k - 1) * 12 * d.s, d.y, 8 * d.s, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#e23b3b';
          for (let k = 0; k < 3; k++) {
            ctx.beginPath();
            ctx.arc(d.x + (k - 1) * 12 * d.s, d.y, 3 * d.s, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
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

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
