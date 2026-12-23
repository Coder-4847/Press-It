// Debris and fluids for the 2D scene. Pieces are small rigid bodies: they collide with the bed,
// the plate, the belt, the floor and each other, settle flat, drop through the trapdoor into the
// bin window and are stamped into a scrap pile there. Liquids splash, stick to the wall and drip.
import { clamp, makeCanvas, type Ctx } from './paint';

/** Drawn-in-code small parts, or 'sprite' for a fragment cut from the object itself. */
export type BitKind = 'sprite' | 'shard' | 'chunk' | 'seed' | 'coin' | 'bill' | 'gear' | 'spring' | 'bolt' | 'glass';
/** What it's made of, for bounce and sound. */
export type Material = 'tin' | 'metal' | 'rubber' | 'flesh' | 'glass' | 'ceramic' | 'stone' | 'wood' | 'paper' | 'coin' | 'gold';

type Pt = [number, number];
const R = Math.random;

interface MatDef {
  /** bounce, friction (0 = ice), density for the pile */
  e: number;
  mu: number;
}
const MATS: Record<Material, MatDef> = {
  tin: { e: 0.34, mu: 0.35 },
  metal: { e: 0.2, mu: 0.45 },
  rubber: { e: 0.62, mu: 0.6 },
  flesh: { e: 0.06, mu: 0.75 },
  glass: { e: 0.28, mu: 0.25 },
  ceramic: { e: 0.24, mu: 0.4 },
  stone: { e: 0.16, mu: 0.55 },
  wood: { e: 0.26, mu: 0.5 },
  paper: { e: 0, mu: 0.8 },
  coin: { e: 0.42, mu: 0.3 },
  gold: { e: 0.1, mu: 0.6 },
};

export interface Piece {
  kind: BitKind;
  mat: Material;
  x: number; y: number; vx: number; vy: number;
  rot: number; w: number;
  /** half extents */
  hw: number; hh: number;
  color: string; color2: string;
  shape: Pt[];
  sprite?: HTMLCanvasElement;
  sscale: number;
  /** jelly: squash (1 = none) with its velocity, for things that spring back */
  sq: number; sqv: number; sq0: number;
  /** still being flattened by the plate: it doesn't spring back yet */
  held: boolean;
  soft: boolean;
  /** liquid it leaks, if any */
  juice?: string;
  /** hot edge glow left, 0..1 */
  hot: number;
  /** in front of the plate, so the plate can't touch it */
  front: boolean;
  still: number;
  floorT: number;
  age: number;
  /** seconds until the bed kicks it into the air (husks) */
  kick: number;
}

interface Particle {
  type: 'smoke' | 'spark' | 'drop' | 'shard' | 'bubble';
  x: number; y: number; vx: number; vy: number;
  life: number; max: number;
  size0: number; size1: number;
  color: string; alpha: number;
  grav: number; drag: number;
  /** drops: seconds until it hits the wall behind and sticks (0 = never) */
  stick: number;
}

export interface Geometry {
  bedX0: number; bedX1: number; bedY: number;
  trapX0: number; trapX1: number;
  binX0: number; binX1: number; binTop: number; binBottom: number;
  floorY: number;
}

export interface PlateBox { x0: number; x1: number; bottom: number; top: number; v: number }

interface Drip { x: number; y: number; left: number; v: number; r: number; color: string }
interface Stain { x: number; r: number; color: string; t: number; len: number }

const DEC = { x: 120, y: 60, w: 1160, h: 910, k: 0.75 };
const GRAV = 2700;

export class Bits {
  pieces: Piece[] = [];
  parts: Particle[] = [];
  trapOpen = false;
  plate: PlateBox = { x0: 452, x1: 948, bottom: 0, top: -60, v: 0 };
  /** belt surface speed, px/s */
  belt = 0;
  /** right edge of an object being fed in: it shoves scrap ahead of it */
  pusher: number | null = null;
  /** scrap pile inside the bin window */
  pile: HTMLCanvasElement;
  /** scale on particle counts (low quality) */
  density = 1;
  private pg!: Ctx;
  private heights: Float32Array;
  private col = 6;
  private emptying = 0;
  private decal!: HTMLCanvasElement;
  private dg!: Ctx;
  private decalT = 99;
  private fadeAcc = 0;
  private drips: Drip[] = [];
  private stains: Stain[] = [];
  private puffs = new Map<string, HTMLCanvasElement>();
  onHit: (mat: Material, speed: number, size: number) => void = () => {};
  onToss: () => void = () => {};

  constructor(public geo: Geometry) {
    const w = geo.binX1 - geo.binX0;
    const h = geo.binBottom - geo.binTop;
    this.heights = new Float32Array(Math.ceil(w / this.col) + 1);
    this.pile = makeCanvas(w * 2, h * 2);
    this.remake();
  }

  /** New canvases for the scrap pile and the wall stains. */
  remake() {
    this.pile = makeCanvas(this.pile.width, this.pile.height);
    this.pg = this.pile.getContext('2d')!;
    this.decal = makeCanvas(DEC.w * DEC.k, DEC.h * DEC.k);
    this.dg = this.decal.getContext('2d')!;
    this.wiped();
  }

  /** The canvases came back blank, with their scaling reset: start a fresh pile. */
  wiped() {
    this.pg.setTransform(2, 0, 0, 2, 0, 0);
    this.dg.setTransform(DEC.k, 0, 0, DEC.k, -DEC.x * DEC.k, -DEC.y * DEC.k);
    this.heights.fill(0);
    this.puffs.clear();
  }

  /** Add a piece. Anything not given gets a sensible default. */
  add(o: Partial<Piece> & { kind: BitKind; mat: Material; x: number; y: number; hw: number; hh: number }): Piece {
    if (this.pieces.length > 320) this.pieces.splice(this.pieces.findIndex((p) => p.kind !== 'sprite') + 0 || 0, 1);
    const p: Piece = {
      vx: 0, vy: 0, rot: R() * 6.28, w: (R() - 0.5) * 16, color: '#888', color2: 'rgba(0,0,0,0.35)', shape: [], sscale: 1,
      sq: 1, sqv: 0, sq0: 1, held: false, soft: false, hot: 0, front: R() < 0.3, still: 0, floorT: 0, age: 0, kick: 0, ...o,
    };
    this.pieces.push(p);
    return p;
  }

  /** A small part drawn in code. */
  spawn(kind: BitKind, mat: Material, x: number, y: number, vx: number, vy: number, size: number, color: string, color2 = 'rgba(0,0,0,0.35)', front?: boolean) {
    const n = kind === 'chunk' ? 8 : 3 + Math.floor(R() * 3);
    const shape: Pt[] = [];
    const flat = 0.45 + R() * 0.5;
    if (kind === 'shard' || kind === 'glass' || kind === 'chunk') {
      for (let i = 0; i < n; i++) {
        const a = ((i + (R() - 0.5) * 0.6) / n) * Math.PI * 2;
        const k = 0.6 + R() * 0.4;
        shape.push([Math.cos(a) * k * size * 0.6, Math.sin(a) * k * size * 0.6 * flat]);
      }
    }
    const thin = kind === 'coin' ? 0.22 : kind === 'bill' ? 0.3 : kind === 'seed' ? 0.3 : kind === 'bolt' ? 0.3 : flat;
    const p = this.add({ kind, mat, x, y, vx, vy, hw: size * 0.55, hh: size * 0.55 * thin, color, color2, shape });
    if (front !== undefined) p.front = front;
    return p;
  }

  emit(type: Particle['type'], x: number, y: number, vx: number, vy: number, life: number, size0: number, size1: number, color: string, alpha = 1, grav = 0, drag = 0, stick = 0) {
    if (this.density < 1 && R() > this.density) return;
    if (this.parts.length > 620) this.parts.shift();
    this.parts.push({ type, x, y, vx, vy, life, max: life, size0, size1, color, alpha, grav, drag, stick });
  }

  /** Bin emptied: the pile drops out of view. */
  empty() {
    this.emptying = 0.0001;
  }

  // ---------------------------------------------------------------- stains
  /** Something wet hits the wall: a blob, a few satellites, and maybe a run. */
  splat(x: number, y: number, r: number, color: string, ang = 0, stretch = 1) {
    const g = this.dg;
    this.decalT = 0;
    g.save();
    g.fillStyle = color;
    g.globalAlpha = 0.3 + R() * 0.26;
    g.translate(x, y);
    g.rotate(ang);
    g.beginPath();
    const n = 11;
    const pts: Pt[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const k = r * (0.65 + R() * 0.55);
      pts.push([Math.cos(a) * k * stretch, Math.sin(a) * k]);
    }
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % n];
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      if (i) g.quadraticCurveTo(p[0], p[1], mx, my);
      else g.moveTo(mx, my);
    });
    g.quadraticCurveTo(pts[0][0], pts[0][1], (pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2);
    g.fill();
    for (let i = 0; i < 5; i++) {
      const a = R() * 6.28, d = r * (1.2 + R() * 1.4);
      g.beginPath();
      g.arc(Math.cos(a) * d * stretch, Math.sin(a) * d, r * (0.08 + R() * 0.2), 0, 6.28);
      g.fill();
    }
    g.restore();
    if (r > 11 && R() < 0.3 && this.drips.length < 40) this.drips.push({ x: x + (R() - 0.5) * r * 0.6, y: y + r * 0.4, left: 12 + R() * 48, v: 12 + R() * 30, r: 0.9 + r * 0.06, color });
  }

  /** Wet on the underside of the plate; it hangs, stretches and drips. */
  stainPlate(x: number, r: number, color: string) {
    if (this.stains.length > 26) this.stains.shift();
    this.stains.push({ x: clamp(x, this.plate.x0 + 14, this.plate.x1 - 14), r, color, t: 7 + R() * 5, len: 0 });
  }

  private updateStains(dt: number) {
    this.decalT += dt;
    this.fadeAcc += dt;
    if (this.fadeAcc > 0.8) {
      this.fadeAcc = 0;
      const g = this.dg;
      if (this.decalT < 26) {
        g.save();
        g.globalCompositeOperation = 'destination-out';
        g.fillStyle = `rgba(0,0,0,${this.decalT > 5 ? 0.2 : 0.13})`;
        g.fillRect(DEC.x, DEC.y, DEC.w, DEC.h);
        g.restore();
      } else if (this.decalT < 27) g.clearRect(DEC.x, DEC.y, DEC.w, DEC.h);
    }
    for (let i = this.drips.length - 1; i >= 0; i--) {
      const d = this.drips[i];
      const s = d.v * dt;
      this.dg.save();
      this.dg.globalAlpha = 0.14;
      this.dg.strokeStyle = d.color;
      this.dg.lineWidth = d.r * (0.8 + Math.min(1.2, d.left / 25)); // runs thin as it dries up
      this.dg.lineCap = 'round';
      this.dg.beginPath();
      this.dg.moveTo(d.x, d.y);
      d.y += s;
      this.dg.lineTo(d.x, d.y);
      this.dg.stroke();
      this.dg.restore();
      d.left -= s;
      d.v *= Math.exp(-0.5 * dt);
      if (d.left <= 0) this.drips.splice(i, 1);
    }
    for (let i = this.stains.length - 1; i >= 0; i--) {
      const s = this.stains[i];
      s.t -= dt;
      s.len = Math.min(s.r * 1.7, s.len + dt * s.r * 0.7);
      if (s.len > s.r * 1.2 && R() < dt * 0.7) {
        s.len *= 0.3;
        this.emit('drop', s.x, this.plate.bottom + s.r, 0, 30, 1.4, s.r * 0.7, s.r * 0.5, s.color, 0.95, GRAV, 0);
      }
      if (s.t <= 0) this.stains.splice(i, 1);
    }
  }

  // ---------------------------------------------------------------- pile
  private surface(x: number) {
    const i = clamp(Math.floor((x - this.geo.binX0) / this.col), 0, this.heights.length - 1);
    return this.geo.binBottom - this.heights[i];
  }

  private stamp(p: Piece) {
    const G = this.geo;
    const lx = p.x - G.binX0;
    // big slabs come to rest lying down
    if (p.hw > 26) p.rot = Math.round(p.rot / Math.PI) * Math.PI + (R() - 0.5) * 0.35;
    p.y = this.surface(p.x) - this.ext(p) * 0.62;
    this.drawPiece(this.pg, p, lx, p.y - G.binTop);
    const i = Math.floor(lx / this.col);
    const half = Math.max(2, Math.ceil(p.hw / this.col));
    const add = Math.min(9, p.hh * (p.hw > 26 ? 0.22 : 0.3));
    const maxH = G.binBottom - G.binTop - 10;
    for (let k = -half; k <= half; k++) {
      const j = i + k;
      if (j < 0 || j >= this.heights.length) continue;
      this.heights[j] = Math.min(maxH, this.heights[j] + add * (1 - (0.6 * Math.abs(k)) / half));
    }
  }

  // ---------------------------------------------------------------- physics
  update(dt: number) {
    const G = this.geo;
    if (this.emptying > 0) {
      this.emptying += dt;
      if (this.emptying > 1.15) {
        this.emptying = 0;
        this.pg.clearRect(0, 0, this.pile.width, this.pile.height);
        this.heights.fill(0);
      }
    }
    for (let k = this.pieces.length - 1; k >= 0; k--) if (!this.step(this.pieces[k], dt)) this.pieces.splice(k, 1);
    this.separate();
    this.updateParticles(dt, G);
    this.updateStains(dt);
  }

  /** Vertical half-size at the current rotation (treats it as an ellipse, so it can lie flat). */
  private ext(p: Piece) {
    const s = Math.sin(p.rot) * p.hw, c = Math.cos(p.rot) * p.hh * p.sq;
    return Math.sqrt(s * s + c * c);
  }

  private step(p: Piece, dt: number): boolean {
    const G = this.geo;
    const m = MATS[p.mat];
    p.age += dt;
    if (p.hot > 0) p.hot = Math.max(0, p.hot - dt * 0.45);
    if (p.soft) {
      // spring back to shape, overshooting
      if (p.held) {
        if (this.plate.v < -20 || p.age > 0.3) p.held = false;
      } else {
        p.sqv += ((p.sq0 - p.sq) * 420 - p.sqv * 9) * dt;
        p.sq = clamp(p.sq + p.sqv * dt, 0.35, 8);
      }
      const room = (G.bedY - this.plate.bottom) / (2 * p.hh);
      if (p.kick > 0 && p.sq > room) {
        p.sq = Math.max(0.5, room);
        p.sqv = Math.min(0, p.sqv);
      }
    }
    if (p.kick > 0) {
      p.kick -= dt;
      if (p.kick <= 0) {
        // a can flies, a safe barely hops
        const light = p.mat === 'gold' ? 0.5 : p.mat === 'metal' ? 0.62 : 1;
        p.vy = -(620 + R() * 260) * light;
        p.vx = (R() - 0.5) * 190 * light;
        p.w = (R() < 0.5 ? -1 : 1) * (4 + R() * 9) * light * light;
        p.still = 0;
        p.front = true;
        this.onToss();
        for (let i = 0; i < 6; i++) this.emit('smoke', p.x + (R() - 0.5) * p.hw * 1.6, G.bedY, (R() - 0.5) * 260, -30 - R() * 60, 0.5 + R() * 0.4, 12, 46, 'rgb(205,198,182)', 0.35, -20, 2.5);
      } else {
        p.y = G.bedY - this.ext(p);
        return true;
      }
    }
    const prevY = p.y;
    if (p.kind === 'bill') {
      const f = Math.exp(-2.4 * dt);
      p.vx = p.vx * f + Math.sin(p.age * 6 + p.hw * 9) * 420 * dt;
      p.vy = p.vy * f + GRAV * 0.2 * dt;
      p.rot += Math.sin(p.age * 6 + p.hw * 9) * 3 * dt;
    } else p.vy += GRAV * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.w * dt;
    const e = this.ext(p);

    // inside the bin window
    if (p.y > G.bedY + 10 && p.x > G.binX0 - 10 && p.x < G.binX1 + 10 && prevY > G.bedY - 4) {
      const lim = Math.min(p.hw * 0.8, 180);
      p.x = clamp(p.x, G.binX0 + lim, G.binX1 - lim);
      if (p.y + e * 0.6 >= this.surface(p.x)) {
        p.y = this.surface(p.x) - e * 0.5;
        if (p.vy > 200) this.onHit(p.mat, p.vy * 0.6, p.hw);
        this.stamp(p);
        return false;
      }
      return true;
    }

    // under the plate: carried down, squashed, and squeezed out sideways
    const P = this.plate;
    if (!p.front && p.x > P.x0 && p.x < P.x1 && p.y > P.top && p.y - e < P.bottom) {
      const room = G.bedY - P.bottom;
      p.y = P.bottom + e;
      if (p.vy < P.v) p.vy = P.v;
      if (P.v > 60 && room < e * 2.2) {
        const side = Math.sign(p.x - (P.x0 + P.x1) / 2 + (R() - 0.5) * 60) || 1;
        p.vx += side * (120 + R() * 320) * (p.mat === 'flesh' ? 1.3 : 1);
        p.rot += (Math.round(p.rot / Math.PI) * Math.PI - p.rot) * 0.5;
        if (p.juice && R() < 0.5) this.emit('drop', p.x, G.bedY - 6, side * (300 + R() * 700), -40 - R() * 260, 0.8, 5 + R() * 7, 4, p.juice, 0.95, 2200, 0.6, R() < 0.4 ? 0.1 + R() * 0.3 : 0);
        p.y = Math.min(p.y, G.bedY - Math.min(e, room / 2));
        if (p.kind === 'sprite' && !p.soft) {
          // flesh mashes; anything hard is ground into smaller bits
          if (p.mat === 'flesh') {
            p.sq = clamp(room / (2 * p.hh), Math.min(p.sq, 0.45), p.sq);
            p.rot = Math.round(p.rot / Math.PI) * Math.PI;
          }
          else if (room < e * 1.25 && p.hw > 11) {
            this.crumble(p, room);
            return false;
          }
        }
      }
    }

    if (this.pusher !== null && !p.front && p.y > G.bedY - 60 && p.y <= G.bedY && p.x < this.pusher + p.hw && p.x > G.bedX0 - 260) {
      p.x += (this.pusher + p.hw - p.x) * 0.5;
      p.vx = Math.max(p.vx, this.belt * 0.9 + 60);
    }

    // surfaces: bed (minus the open trapdoor), belt, then floor
    const overTrap = this.trapOpen && p.x > G.trapX0 && p.x < G.trapX1;
    const onBed = p.x > G.bedX0 && p.x < G.bedX1 && !overTrap;
    const onBelt = p.x <= G.bedX0;
    let ground = Infinity;
    let drive = 0;
    if ((onBed || onBelt) && prevY <= G.bedY + 2) {
      ground = G.bedY;
      if (onBelt) drive = this.belt;
    } else if (p.y > G.bedY - 20 || p.x > G.bedX1) ground = G.floorY + (p.front ? 14 : 2);
    if (p.y + e >= ground) {
      p.y = ground - e;
      const vn = p.vy;
      const flat = Math.round(p.rot / Math.PI) * Math.PI;
      if (vn > 150) {
        this.onHit(p.mat, vn, p.hw);
        p.vy = -vn * m.e * (0.75 + R() * 0.5);
        p.vx *= 1 - m.mu * 0.5;
        // an off-centre landing turns speed into spin
        p.w = p.w * 0.45 + Math.sin((p.rot - flat) * 2) * vn * 0.012 + (p.vx / Math.max(8, p.hw)) * 0.4 + (R() - 0.5) * vn * 0.006;
        if (p.soft) p.sqv -= vn * 0.02;
        if (p.juice && vn > 260) {
          for (let i = 0; i < 3; i++) this.emit('drop', p.x, ground - 3, (R() - 0.5) * 420, -60 - R() * 240, 0.5, 3 + R() * 4, 2, p.juice, 0.9, 2200, 0.5);
        }
        p.still = 0;
      } else {
        p.vy = 0;
        p.vx += (drive - p.vx) * Math.min(1, m.mu * 14 * dt);
        // tip over until it lies flat
        p.w = p.w * Math.exp(-9 * dt) + (flat - p.rot) * 60 * dt * (p.hw > p.hh * 1.25 ? 1 : 0.15);
        p.still += dt;
      }
      if (ground !== G.bedY) {
        p.floorT += dt;
        if (p.floorT > 6) return false;
      } else if (this.trapOpen && onBed) {
        // air jets along the bed sweep leftovers into the hole
        p.vx += Math.sign((G.trapX0 + G.trapX1) / 2 - p.x) * 3600 * dt;
      }
    }
    return p.y < G.floorY + 260 && p.x > -500 && p.x < 2300;
  }

  /** A hard piece caught under the plate breaks again, into slices of itself. */
  private crumble(p: Piece, room: number) {
    const src = p.sprite!;
    const n = p.hw > 34 ? 5 : p.hw > 20 ? 4 : 3;
    const cx = src.width * (0.38 + R() * 0.24), cy = src.height * (0.38 + R() * 0.24);
    const far = src.width + src.height;
    let a = R() * 6.28;
    this.onHit(p.mat, 700, p.hw * 0.6);
    for (let i = 0; i < n; i++) {
      const b = a + (6.283 / n) * (0.7 + R() * 0.6);
      const mid = (a + b) / 2;
      const edge = (t: number): Pt => {
        const c = Math.cos(t), s = Math.sin(t);
        const k = Math.min(c > 0 ? (src.width - cx) / c : c < 0 ? -cx / c : far, s > 0 ? (src.height - cy) / s : s < 0 ? -cy / s : far);
        return [cx + c * k, cy + s * k];
      };
      const pts: Pt[] = [[cx, cy], edge(a), edge(a + (b - a) * 0.33), edge(a + (b - a) * 0.66), edge(b)];
      a = b;
      const x0 = Math.min(...pts.map((q) => q[0])), x1 = Math.max(...pts.map((q) => q[0]));
      const y0 = Math.min(...pts.map((q) => q[1])), y1 = Math.max(...pts.map((q) => q[1]));
      if (x1 - x0 < 6 || y1 - y0 < 6) continue;
      const c = makeCanvas(x1 - x0, y1 - y0);
      const g = c.getContext('2d')!;
      g.translate(-x0, -y0);
      g.beginPath();
      for (const q of pts) g.lineTo(q[0], q[1]);
      g.clip();
      g.drawImage(src, 0, 0);
      const side = Math.sign(p.x - (this.plate.x0 + this.plate.x1) / 2 + (R() - 0.5) * 160) || 1;
      this.add({
        kind: 'sprite', mat: p.mat, sprite: c, sscale: p.sscale, color: p.color, hot: p.hot,
        hw: (x1 - x0) * 0.4 * p.sscale, hh: (y1 - y0) * 0.4 * p.sscale, rot: p.rot + (R() - 0.5) * 0.6, w: (R() - 0.5) * 14,
        x: p.x + Math.cos(mid) * p.hw * 0.5, y: this.geo.bedY - Math.min(room * 0.5, 14),
        vx: p.vx * 0.4 + side * (60 + R() * R() * 900), vy: -R() * 220,
      });
    }
    for (let i = 0; i < 3; i++) this.emit('smoke', p.x + (R() - 0.5) * p.hw, this.geo.bedY - 8, (R() - 0.5) * 420, -20 - R() * 70, 0.4 + R() * 0.4, 8, 34, 'rgb(200,194,182)', 0.3, -10, 3);
  }

  /** Push overlapping pieces apart so they heap up instead of sinking into each other. */
  private separate() {
    const big = this.pieces.filter((p) => p.hw > 7 && p.kick <= 0 && p.kind !== 'bill');
    const n = Math.min(big.length, 90);
    for (let i = 0; i < n; i++) {
      const a = big[i];
      for (let j = i + 1; j < n; j++) {
        const b = big[j];
        if (a.still > 1.2 && b.still > 1.2) continue;
        if (a.front !== b.front) continue;
        const rx = (a.hw + b.hw) * 0.72;
        const dx = b.x - a.x;
        if (dx > rx || dx < -rx) continue;
        const ry = (this.ext(a) + this.ext(b)) * 0.8 + 0.01;
        const dy = b.y - a.y;
        if (dy > ry || dy < -ry) continue;
        const q = (dx / rx) ** 2 + (dy / ry) ** 2;
        if (q >= 1) continue;
        const push = (1 - Math.sqrt(q)) * 0.3;
        const ma = a.hw * a.hh, mb = b.hw * b.hh;
        const wa = mb / (ma + mb), wb = 1 - wa;
        const ux = (dx / rx || (R() - 0.5) * 0.2) * rx * push, uy = (dy / ry) * ry * push;
        a.x -= ux * wa; a.y -= uy * wa;
        b.x += ux * wb; b.y += uy * wb;
        const [up, vyBelow] = dy < 0 ? [b, a.vy] : [a, b.vy];
        if (up.vy > vyBelow) up.vy += (vyBelow - up.vy) * 0.5;
        const rel = (b.vx - a.vx) * 0.08;
        a.vx += rel * wa; b.vx -= rel * wb;
      }
    }
  }

  private updateParticles(dt: number, G: Geometry) {
    for (let k = this.parts.length - 1; k >= 0; k--) {
      const q = this.parts[k];
      q.life -= dt;
      if (q.life <= 0) {
        this.parts.splice(k, 1);
        continue;
      }
      const f = Math.exp(-q.drag * dt);
      q.vx *= f;
      q.vy = q.vy * f + q.grav * dt;
      const py = q.y;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      if (q.type === 'drop') {
        if (q.stick > 0) {
          q.stick -= dt;
          if (q.stick <= 0 && q.y < G.floorY - 10) {
            this.splat(q.x, q.y, q.size0 * (0.9 + R() * 1.1), q.color, Math.atan2(q.vy, q.vx), 1 + Math.min(1.2, Math.hypot(q.vx, q.vy) / 900));
            q.life = 0;
            continue;
          }
        }
        const overTrap = this.trapOpen && q.x > G.trapX0 && q.x < G.trapX1;
        const y = q.x < G.bedX1 && !overTrap && py <= G.bedY ? G.bedY : G.floorY + 6;
        if (q.y > y && q.vy > 0) {
          if (q.size0 > 5 && q.vy > 300 && y === G.bedY) {
            for (let i = 0; i < 2; i++) this.emit('drop', q.x, y - 2, q.vx * 0.3 + (R() - 0.5) * 260, -q.vy * (0.12 + R() * 0.2), 0.35, q.size0 * 0.4, 1, q.color, 0.9, 2200, 0);
          }
          q.life = 0;
        }
      } else if (q.type === 'spark' && q.y > G.bedY && py <= G.bedY && q.x < G.bedX1 && q.vy > 0) {
        q.y = G.bedY;
        q.vy *= -0.45;
      }
    }
  }

  // ---------------------------------------------------------------- drawing
  private drawPiece(g: Ctx, p: Piece, x: number, y: number) {
    g.save();
    g.translate(x, y);
    g.rotate(p.rot);
    if (p.soft) g.scale(1 / Math.sqrt(p.sq), p.sq);
    else if (p.sq !== 1) g.scale(1.12, p.sq);
    switch (p.kind) {
      case 'sprite': {
        const c = p.sprite!;
        g.drawImage(c, (-c.width * p.sscale) / 2, (-c.height * p.sscale) / 2, c.width * p.sscale, c.height * p.sscale);
        if (p.hot > 0.02) {
          g.globalCompositeOperation = 'lighter';
          g.globalAlpha = p.hot * 0.7;
          g.drawImage(this.puff('rgb(255,110,30)'), -p.hw * 1.2, -p.hh * 1.6, p.hw * 2.4, p.hh * 3.2);
        }
        break;
      }
      case 'shard':
      case 'chunk':
      case 'glass':
        g.beginPath();
        p.shape.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
        g.closePath();
        g.fillStyle = p.color;
        g.globalAlpha = p.kind === 'glass' ? 0.72 : 1;
        g.fill();
        g.strokeStyle = p.color2;
        g.lineWidth = 1.2;
        g.stroke();
        break;
      case 'seed':
        g.beginPath();
        g.ellipse(0, 0, p.hw, p.hh * 1.7, 0, 0, Math.PI * 2);
        g.fillStyle = p.color;
        g.fill();
        break;
      case 'coin': {
        const face = Math.abs(Math.sin(p.age * 9 + p.hw)) * (p.still > 0 ? 0.35 : 1);
        g.beginPath();
        g.ellipse(0, 0, p.hw, Math.max(p.hh, p.hw * face), 0, 0, Math.PI * 2);
        g.fillStyle = p.color;
        g.fill();
        g.strokeStyle = p.color2;
        g.lineWidth = 1.5;
        g.stroke();
        break;
      }
      case 'bill': {
        const f = 0.35 + 0.65 * Math.abs(Math.cos(p.age * 5 + p.hw));
        g.fillStyle = p.color;
        g.fillRect(-p.hw, -p.hw * 0.48 * f, p.hw * 2, p.hw * 0.96 * f);
        g.strokeStyle = p.color2;
        g.lineWidth = 1.2;
        g.strokeRect(-p.hw * 0.78, -p.hw * 0.3 * f, p.hw * 1.56, p.hw * 0.6 * f);
        break;
      }
      case 'gear': {
        const s = p.hw * 1.7;
        g.beginPath();
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * Math.PI * 2;
          const rr = i % 2 ? s * 0.5 : s * 0.62;
          g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        g.closePath();
        g.fillStyle = p.color;
        g.fill();
        g.strokeStyle = 'rgba(0,0,0,0.3)';
        g.stroke();
        g.beginPath();
        g.arc(0, 0, s * 0.16, 0, Math.PI * 2);
        g.fillStyle = 'rgba(0,0,0,0.6)';
        g.fill();
        break;
      }
      case 'spring': {
        // keeps bouncing along its length for a while
        const s = p.hw * 1.8;
        const len = s * (1 + 0.45 * Math.sin(p.age * 38) * Math.exp(-p.age * 2.2));
        g.beginPath();
        for (let i = 0; i <= 12; i++) g.lineTo(-len * 0.6 + (i / 12) * len * 1.2, (i % 2 ? 1 : -1) * s * 0.28);
        g.strokeStyle = p.color;
        g.lineWidth = 2.6;
        g.lineJoin = 'round';
        g.stroke();
        break;
      }
      case 'bolt': {
        const s = p.hw * 1.8;
        g.fillStyle = p.color;
        g.fillRect(-s * 0.15, -s * 0.12, s * 0.75, s * 0.24);
        g.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          g.lineTo(-s * 0.25 + Math.cos(a) * s * 0.3, Math.sin(a) * s * 0.3);
        }
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(0,0,0,0.35)';
        g.lineWidth = 1;
        g.stroke();
        break;
      }
    }
    g.restore();
  }

  /** Stains on the wall and machine, behind everything that moves. */
  drawStains(g: Ctx) {
    if (this.decalT < 27) g.drawImage(this.decal, DEC.x, DEC.y, DEC.w, DEC.h);
  }

  /** Wet hanging off the plate (drawn over it). */
  drawPlateStains(g: Ctx) {
    const y = this.plate.bottom;
    for (const s of this.stains) {
      g.globalAlpha = Math.min(1, s.t) * 0.9;
      g.fillStyle = s.color;
      g.beginPath();
      g.ellipse(s.x, y - 7, s.r * 1.5, s.r * 0.75, 0, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(s.x - s.r * 0.6, y - 5);
      g.quadraticCurveTo(s.x - s.r * 0.35, y + s.len * 0.4, s.x, y + s.len);
      g.quadraticCurveTo(s.x + s.r * 0.35, y + s.len * 0.4, s.x + s.r * 0.6, y - 5);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  /** Pile inside the bin window (call with a clip to the window). */
  drawPile(g: Ctx) {
    const G = this.geo;
    const w = G.binX1 - G.binX0, h = G.binBottom - G.binTop, t = this.emptying;
    g.save();
    if (t > 0) {
      // the compactor: rams it into a bale from both sides and above, then shoves the bale out
      const p = Math.min(1, t / 0.32), sq = p * p;
      const out = Math.max(0, t - 0.62) / 0.5;
      const bw = w * (1 - 0.62 * sq), bh = h * (1 - 0.34 * sq);
      const x = G.binX0 + (w - bw) / 2 + out * out * w * 1.1;
      g.drawImage(this.pile, x, G.binBottom - bh, bw, bh);
      if (p === 1) {
        g.strokeStyle = 'rgba(210,214,218,0.75)';
        g.lineWidth = 3;
        for (const k of [0.27, 0.73]) {
          g.beginPath();
          g.moveTo(x + bw * k, G.binBottom - bh);
          g.lineTo(x + bw * k, G.binBottom);
          g.stroke();
        }
      }
      g.fillStyle = '#4b5258';
      g.fillRect(G.binX0, G.binTop, (w - bw) / 2 + out * out * w * 1.1, h);
      if (!out) g.fillRect(x + bw, G.binTop, (w - bw) / 2, h);
      g.fillStyle = '#6b737a';
      g.fillRect(x - 7, G.binTop, 7, h);
      if (!out) g.fillRect(x + bw, G.binTop, 7, h);
    } else g.drawImage(this.pile, G.binX0, G.binTop, w, h);
    g.restore();
  }

  /** 'bin': behind the bin glass. 'back': on the bed, behind the plate. 'front': over everything. */
  drawPieces(g: Ctx, layer: 'bin' | 'back' | 'front') {
    const G = this.geo;
    for (const p of this.pieces) {
      const at = p.y > G.bedY + 6 && p.x > G.binX0 - 10 && p.x < G.binX1 + 10 && p.floorT === 0 ? 'bin' : p.front ? 'front' : 'back';
      if (at !== layer) continue;
      if (p.floorT > 0) {
        g.globalAlpha = clamp(6 - p.floorT, 0, 1);
      } else if (at !== 'bin' && p.y > G.bedY - 140) {
        // contact shadow
        const h = (G.bedY - p.y) / 140;
        if (h >= 0) {
          g.fillStyle = `rgba(0,0,0,${0.26 * (1 - h)})`;
          g.beginPath();
          g.ellipse(p.x, G.bedY + 2, p.hw * (1 - h * 0.4), 3.5, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
      this.drawPiece(g, p, p.x, p.y);
      g.globalAlpha = 1;
    }
  }

  /** Soft round sprite in a colour (one gradient per colour, not one per particle per frame). */
  private puff(color: string): HTMLCanvasElement {
    let c = this.puffs.get(color);
    if (!c) {
      c = makeCanvas(64, 64);
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      const base = color.replace(/^rgba?\(([^)]*)\)$/, (_m, v: string) => v.split(',').slice(0, 3).join(','));
      gr.addColorStop(0, `rgba(${base},1)`);
      gr.addColorStop(0.5, `rgba(${base},0.45)`);
      gr.addColorStop(1, `rgba(${base},0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      this.puffs.set(color, c);
    }
    return c;
  }

  drawParticles(g: Ctx) {
    g.save();
    g.lineCap = 'round';
    for (const q of this.parts) {
      const t = 1 - q.life / q.max;
      const size = q.size0 + (q.size1 - q.size0) * t;
      const a = q.alpha * (q.type === 'smoke' ? Math.sin(Math.PI * Math.min(1, t * 1.4 + 0.05)) : q.type === 'drop' ? Math.min(1, q.life * 8) : 1 - t * t);
      if (a <= 0.003 || size <= 0) continue;
      g.globalAlpha = a;
      if (q.type === 'spark' || q.type === 'shard') {
        g.globalCompositeOperation = 'lighter';
        g.strokeStyle = q.color;
        g.lineWidth = size;
        g.beginPath();
        g.moveTo(q.x, q.y);
        g.lineTo(q.x - q.vx * 0.022, q.y - q.vy * 0.022);
        g.stroke();
        g.globalCompositeOperation = 'source-over';
      } else if (q.type === 'drop') {
        // stretched along its path
        const v = Math.hypot(q.vx, q.vy);
        const st = 1 + Math.min(2.4, v / 520);
        g.fillStyle = q.color;
        g.beginPath();
        g.ellipse(q.x, q.y, size * 0.5 * st, (size * 0.5) / Math.sqrt(st), Math.atan2(q.vy, q.vx), 0, Math.PI * 2);
        g.fill();
      } else if (q.type === 'bubble') {
        g.fillStyle = q.color;
        g.beginPath();
        g.arc(q.x, q.y, size * 0.5, 0, Math.PI * 2);
        g.fill();
      } else {
        g.drawImage(this.puff(q.color), q.x - size, q.y - size, size * 2, size * 2);
      }
    }
    g.restore();
  }

  get active() {
    return this.pieces.filter((p) => p.still < 0.3).length;
  }

  /** Spotless workshop: no scrap, no stains, empty bin. */
  reset() {
    this.pieces.length = 0;
    this.parts.length = 0;
    this.stains.length = 0;
    this.drips.length = 0;
    this.heights.fill(0);
    this.emptying = 0;
    this.pg.clearRect(0, 0, this.pile.width, this.pile.height);
    this.dg.clearRect(DEC.x, DEC.y, DEC.w, DEC.h);
  }
}
