// The body of a crushable object: a grid of springs squeezed between the plate and the bed.
// Drawings are mapped through it, so they flatten where they are touched, bulge where nothing
// holds them, and fold first wherever this particular one happens to be weakest.
import { rng } from './paint';

type Pt = [number, number];

export type Stuff = 'can' | 'rubber' | 'flesh' | 'sheet' | 'plate' | 'cast' | 'putty' | 'brittle';

interface StuffDef {
  /** spring stiffness: along, up, diagonal, and how hard it holds its volume (0..1 per pass) */
  kx: number; ky: number; kd: number; ka: number;
  /** strain it takes before it bends for good, and how short a bent part can get */
  yield: number; min: number;
  /** how uneven this kind of thing is */
  uneven: number;
  damp: number;
  /** thin walls fold like an accordion (depth) and show creases (strength) */
  fold: number; crease: number;
  /** drawn with corners at the folds rather than smooth curves */
  sharp: boolean;
}

const STUFF: Record<Stuff, StuffDef> = {
  can: { kx: 0.85, ky: 0.55, kd: 0.12, ka: 0, yield: 0.05, min: 0.1, uneven: 0.75, damp: 5, fold: 0.62, crease: 1, sharp: true },
  rubber: { kx: 0.2, ky: 0.2, kd: 0.12, ka: 0.35, yield: 9, min: 0.2, uneven: 0.2, damp: 2.2, fold: 0, crease: 0, sharp: false },
  flesh: { kx: 0.3, ky: 0.26, kd: 0.16, ka: 0.4, yield: 0.2, min: 0.4, uneven: 0.25, damp: 4, fold: 0, crease: 0, sharp: false },
  sheet: { kx: 0.8, ky: 0.55, kd: 0.2, ka: 0, yield: 0.05, min: 0.14, uneven: 0.65, damp: 7, fold: 0.4, crease: 0.8, sharp: true },
  plate: { kx: 0.8, ky: 0.7, kd: 0.3, ka: 0.04, yield: 0.04, min: 0.2, uneven: 0.6, damp: 9, fold: 0.34, crease: 0.75, sharp: true },
  cast: { kx: 0.85, ky: 0.75, kd: 0.4, ka: 0.06, yield: 0.04, min: 0.3, uneven: 0.6, damp: 9, fold: 0.18, crease: 0.45, sharp: true },
  putty: { kx: 0.3, ky: 0.35, kd: 0.16, ka: 0.45, yield: 0.02, min: 0.22, uneven: 0.45, damp: 12, fold: 0, crease: 0, sharp: false },
  brittle: { kx: 0.9, ky: 0.9, kd: 0.8, ka: 0.3, yield: 9, min: 0.8, uneven: 0.1, damp: 10, fold: 0, crease: 0, sharp: false },
};

const inside = (poly: Pt[], x: number, y: number) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

/** Points along a polygon, close enough together that nothing slips between them. */
function outlinePoints(poly: Pt[], gap: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / gap));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

const NX = 9, NY = 11;
const W = NX + 1;
const N = W * (NY + 1);
const GRAV = 900;

export class SoftBody {
  readonly m: StuffDef;
  /** cell size at rest */
  private cw: number;
  private ch: number;
  private x0: number;
  private px = new Float32Array(N);
  private py = new Float32Array(N);
  private vx = new Float32Array(N);
  private vy = new Float32Array(N);
  private qx = new Float32Array(N);
  private qy = new Float32Array(N);
  /** rest lengths of the horizontal and vertical springs, and where each one gives */
  private rx = new Float32Array(N);
  private ry = new Float32Array(N);
  private yx = new Float32Array(N);
  private yy = new Float32Array(N);
  /** 1 where the object is, near 0 in the empty corners of its box */
  private solid = new Float32Array(NX * NY);
  private skin: { n: number[]; w: number[]; s: number }[] = [];
  /** empty corners weigh nothing */
  private heavy = new Float32Array(N);
  private jitter = new Float32Array(NX * NY);
  /** how far the plate has come down on it, in local px */
  top: number;

  constructor(readonly w: number, readonly h: number, stuff: Stuff, hull: Pt[][], seed: number, touch: Pt[] = []) {
    const m = (this.m = STUFF[stuff]);
    const r = rng(seed ^ 0x5bd1e995);
    for (let i = 0; i < 4; i++) r();
    this.top = h;
    this.x0 = -w / 2;
    this.cw = w / NX;
    this.ch = h / NY;
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++) {
        let hit = 0;
        for (const [a, b] of [[0.5, 0.5], [0.15, 0.15], [0.85, 0.15], [0.15, 0.85], [0.85, 0.85]]) {
          if (hull.some((p) => inside(p, this.x0 + (i + a) * this.cw, (j + b) * this.ch))) hit++;
        }
        this.solid[j * NX + i] = Math.max(0.16, hit / 5);
        this.jitter[j * NX + i] = r() * 2 - 1;
      }
    }
    for (let j = 0; j <= NY; j++) {
      for (let i = 0; i <= NX; i++) {
        let a = 0;
        for (const [p, q] of [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]]) if (p >= 0 && p < NX && q >= 0 && q < NY) a = Math.max(a, this.solid[q * NX + p]);
        this.heavy[j * W + i] = a > 0.18 ? 1 : 0;
      }
    }
    // weak rows and weak spots
    // thin walls fail around one or two weak bands, and the damage spreads out from there
    const c1 = NY * (0.22 + r() * 0.56), c2 = r() < 0.45 ? NY * (0.12 + r() * 0.76) : c1;
    const row = Array.from({ length: NY }, (_, j) => {
      const off = Math.min(Math.abs(j + 0.5 - c1), Math.abs(j + 0.5 - c2) + 0.8) / NY;
      return m.fold ? 0.5 + off * 9 * m.uneven + r() * 0.5 : 1 + (r() * 2 - 1) * m.uneven;
    });
    const slant = (r() * 2 - 1) * m.uneven * 1.1;
    for (let j = 0; j <= NY; j++) {
      for (let i = 0; i <= NX; i++) {
        const k = j * W + i;
        this.px[k] = this.x0 + i * this.cw;
        this.py[k] = j * this.ch;
        this.rx[k] = this.cw;
        this.ry[k] = this.ch;
        const spot = 1 + (r() * 2 - 1) * m.uneven * 0.35 + slant * (i / NX - 0.5);
        this.yx[k] = m.yield * 2.2 * spot;
        this.yy[k] = m.yield * Math.max(0.2, row[Math.min(j, NY - 1)] * Math.max(0.35, spot));
      }
    }
    for (const p of [...hull.flatMap((q) => outlinePoints(q, 13)), ...touch]) this.skin.push(this.weights(p[0], p[1]));
  }

  /** Which nodes carry a point, and how much each. */
  private weights(x: number, y: number) {
    const n: number[] = [], w: number[] = [];
    const u = Math.min(NX, Math.max(0, (x - this.x0) / this.cw)), v = Math.min(NY, Math.max(0, y / this.ch));
    const i = Math.min(NX - 1, Math.floor(u)), j = Math.min(NY - 1, Math.floor(v));
    const fu = u - i, fv = v - j;
    const add = (k: number, a: number) => { if (a > 1e-4) { n.push(k); w.push(a); } };
    add(j * W + i, (1 - fu) * (1 - fv));
    add(j * W + i + 1, fu * (1 - fv));
    add((j + 1) * W + i, (1 - fu) * fv);
    add((j + 1) * W + i + 1, fu * fv);
    let s = 0;
    for (const a of w) s += a * a;
    return { n, w, s };
  }

  private spring(a: number, b: number, rest: number, k: number) {
    const dx = this.px[b] - this.px[a], dy = this.py[b] - this.py[a];
    const d = Math.sqrt(dx * dx + dy * dy) + 1e-6;
    const c = ((d - rest) / d) * 0.5 * k;
    this.px[a] += dx * c; this.py[a] += dy * c;
    this.px[b] -= dx * c; this.py[b] -= dy * c;
  }

  /** Advance. `top` is the underside of the plate above the bed (local px); `ax` sideways push. */
  step(dt: number, top: number, ax = 0) {
    this.top = Math.min(this.h * 1.6, top);
    const { m, px, py, vx, vy, qx, qy } = this;
    const sub = 3, h = dt / sub;
    const damp = Math.exp(-m.damp * h);
    for (let s = 0; s < sub; s++) {
      for (let k = 0; k < N; k++) {
        vx[k] = (vx[k] + ax * h) * damp;
        vy[k] = (vy[k] - GRAV * this.heavy[k] * h) * damp;
        qx[k] = px[k]; qy[k] = py[k];
        px[k] += vx[k] * h; py[k] += vy[k] * h;
      }
      for (let it = 0; it < 3; it++) this.solve();
      for (let k = 0; k < N; k++) {
        vx[k] = (px[k] - qx[k]) / h;
        vy[k] = (py[k] - qy[k]) / h;
      }
    }
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i <= NX; i++) {
        const k = j * W + i;
        if (py[k + W] < py[k] + this.ch * 0.03) py[k + W] = py[k] + this.ch * 0.03;
      }
    }
    this.bend(dt);
  }

  private solve() {
    const { m, px, py, solid } = this;
    for (let j = 0; j <= NY; j++) {
      for (let i = 0; i <= NX; i++) {
        const k = j * W + i;
        const below = j > 0 ? j - 1 : 0, at = j < NY ? j : NY - 1;
        if (i < NX) {
          const s = Math.max(solid[at * NX + i], solid[below * NX + i]);
          this.spring(k, k + 1, this.rx[k], m.kx * s);
        }
        if (j < NY) {
          const l = i > 0 ? i - 1 : 0, r = i < NX ? i : NX - 1;
          const s = Math.max(solid[j * NX + l], solid[j * NX + r]);
          this.spring(k, k + W, this.ry[k], m.ky * s);
        }
        if (i < NX && j < NY) {
          const s = solid[j * NX + i];
          const wr = (this.rx[k] + this.rx[k + W]) / 2, hr = (this.ry[k] + this.ry[k + 1]) / 2;
          const d = Math.sqrt(wr * wr + hr * hr);
          this.spring(k, k + W + 1, d, m.kd * s);
          this.spring(k + 1, k + W, d, m.kd * s);
          if (m.ka > 0) this.hold(k, k + 1, k + W + 1, k + W, m.ka * s);
        }
      }
    }
    // nothing turns inside out
    const gy = this.ch * 0.07, gx = this.cw * 0.35;
    for (let j = 0; j <= NY; j++) {
      for (let i = 0; i <= NX; i++) {
        const k = j * W + i;
        if (j < NY && py[k + W] - py[k] < gy) {
          const c = (gy - (py[k + W] - py[k])) / 2;
          py[k] -= c; py[k + W] += c;
        }
        if (i < NX && px[k + 1] - px[k] < gx) {
          const c = (gx - (px[k + 1] - px[k])) / 2;
          px[k] -= c; px[k + 1] += c;
        }
      }
    }
    // the plate and the bed: hard, and they grip
    for (const c of this.skin) {
      let y = 0, dx = 0;
      for (let q = 0; q < c.n.length; q++) { y += c.w[q] * py[c.n[q]]; dx += c.w[q] * (px[c.n[q]] - this.qx[c.n[q]]); }
      const over = y > this.top ? this.top - y : y < 0 ? -y : 0;
      if (!over) continue;
      for (let q = 0; q < c.n.length; q++) {
        py[c.n[q]] += (over * c.w[q]) / c.s;
        px[c.n[q]] -= (dx * 0.55 * c.w[q]) / c.s;
      }
    }
  }

  /** Keep a cell's area (squeezed flesh has to go somewhere). */
  private hold(a: number, b: number, c: number, d: number, k: number) {
    const { px, py } = this;
    const area = 0.5 * ((px[c] - px[a]) * (py[d] - py[b]) - (px[d] - px[b]) * (py[c] - py[a]));
    const e = area - this.cw * this.ch;
    const gax = 0.5 * (py[b] - py[d]), gay = 0.5 * (px[d] - px[b]);
    const gbx = 0.5 * (py[c] - py[a]), gby = 0.5 * (px[a] - px[c]);
    const sum = 2 * (gax * gax + gay * gay + gbx * gbx + gby * gby) + 1e-6;
    const l = (-e / sum) * k;
    px[a] += l * gax; py[a] += l * gay;
    px[b] += l * gbx; py[b] += l * gby;
    px[c] -= l * gax; py[c] -= l * gay;
    px[d] -= l * gbx; py[d] -= l * gby;
  }

  /** Whatever is strained past its limit stays bent. */
  private bend(dt: number) {
    const { px, py, rx, ry, cw, ch, m } = this;
    const f = 1 - Math.exp(-60 * dt);
    for (let j = 0; j <= NY; j++) {
      for (let i = 0; i <= NX; i++) {
        const k = j * W + i;
        if (j < NY) {
          const l = Math.hypot(px[k + W] - px[k], py[k + W] - py[k]);
          // a wall that has started to fold keeps folding there until it is packed tight
          const y = this.yy[k] * ch * (m.fold && ry[k] < ch * 0.96 && ry[k] > ch * (m.min + 0.06) ? 0.18 : 1);
          if (l < ry[k] - y) ry[k] = Math.max(ch * m.min, ry[k] + (l + y - ry[k]) * f);
        }
        if (i < NX) {
          const l = Math.hypot(px[k + 1] - px[k], py[k + 1] - py[k]);
          const y = this.yx[k] * cw;
          if (l > rx[k] + y) rx[k] += (l - y - rx[k]) * f;
          else if (l < rx[k] - y) rx[k] = Math.max(cw * 0.5, rx[k] + (l + y - rx[k]) * f);
        }
      }
    }
  }

  /** Squeeze it down to `top` right now (the last of a crush, for the flattened piece). */
  flatten(top: number) {
    const from = Math.min(this.top, this.h);
    for (let i = 1; i <= 36; i++) this.step(1 / 120, from + (top - from) * Math.min(1, i / 28));
  }

  /** 0 = untouched, 1 = folded flat, for the wall at (cell i, row j). */
  private fold(i: number, fu: number, j: number) {
    const k = j * W + i;
    const l = this.py[k + W] - this.py[k], r = this.py[k + W + 1] - this.py[k + 1];
    return Math.min(1, Math.max(0, 1 - (l + (r - l) * fu) / this.ch));
  }

  /** Where a point of the drawing is now. */
  map(x: number, y: number): Pt {
    const { px, py, m, cw, ch } = this;
    const gu = (x - this.x0) / cw, gv = y / ch;
    const u = gu < 0 ? 0 : gu > NX ? NX : gu, v = gv < 0 ? 0 : gv > NY ? NY : gv;
    // outside the grid: carry on in the same direction
    const ex = (gu - u) * cw, ey = (gv - v) * ch;
    if (m.sharp) {
      const i = Math.min(NX - 1, Math.floor(u)), j = Math.min(NY - 1, Math.floor(v));
      const fu = u - i, fv = v - j;
      const k = j * W + i;
      const a = (1 - fu) * (1 - fv), b = fu * (1 - fv), c = (1 - fu) * fv, d = fu * fv;
      let X = a * px[k] + b * px[k + 1] + c * px[k + W] + d * px[k + W + 1];
      const Y = a * py[k] + b * py[k + 1] + c * py[k + W] + d * py[k + W + 1];
      const f = this.fold(i, fu, j);
      if (f > 0.05) X += (x / (this.w / 2)) * f * ch * m.fold * Math.sin(Math.PI * fv) * (j % 2 ? 1 : -0.75);
      return [X + ex, Y + ey];
    }
    // smooth: quadratic blend of the 3×3 nodes around it
    const i = Math.round(u), j = Math.round(v);
    const du = u - i, dv = v - j;
    const wu = [0.5 * (0.5 - du) ** 2, 0.75 - du * du, 0.5 * (0.5 + du) ** 2];
    const wv = [0.5 * (0.5 - dv) ** 2, 0.75 - dv * dv, 0.5 * (0.5 + dv) ** 2];
    let X = 0, Y = 0;
    for (let b = -1; b <= 1; b++) {
      const jj = j + b < 0 ? 0 : j + b > NY ? NY : j + b;
      for (let a = -1; a <= 1; a++) {
        const ii = i + a < 0 ? 0 : i + a > NX ? NX : i + a;
        const k = jj * W + ii, w = wu[a + 1] * wv[b + 1];
        X += w * (px[k] - (this.x0 + ii * cw));
        Y += w * (py[k] - jj * ch);
      }
    }
    return [x + X, y + Y];
  }

  /** Creases worth drawing: a row of points across the object, and how deep the fold is. */
  creases(): { pts: Pt[]; a: number }[] {
    const out: { pts: Pt[]; a: number }[] = [];
    if (!this.m.crease) return out;
    for (let j = 0; j < NY; j++) {
      let a = 0;
      const pts: Pt[] = [];
      for (let i = 0; i < NX; i++) {
        a += this.fold(i, 0.5, j) / NX;
        pts.push([this.x0 + (i + 0.5 + this.jitter[((j + 3) % NY) * NX + i] * 0.3) * this.cw, (j + 0.5 + this.jitter[j * NX + i] * 0.75) * this.ch]);
      }
      if (a > 0.2 && (j % 2 || a > 0.7)) out.push({ pts, a: Math.min(1, a * 1.25) * this.m.crease * (1 - 0.55 * Math.max(0, a - 0.55) / 0.45) });
    }
    return out;
  }

  get rowHeight() {
    return this.ch;
  }

  /** Current outline extent in x, for shadows and the flattened piece. */
  extent(): { x0: number; x1: number; top: number } {
    let x0 = Infinity, x1 = -Infinity, top = 0;
    for (const c of this.skin) {
      let x = 0, y = 0;
      for (let q = 0; q < c.n.length; q++) { x += c.w[q] * this.px[c.n[q]]; y += c.w[q] * this.py[c.n[q]]; }
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); top = Math.max(top, y);
    }
    return { x0, x1, top };
  }
}
