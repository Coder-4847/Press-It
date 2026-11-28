// Debris and particles for the 2D scene. Pieces bounce on the press bed, drop through the
// trapdoor into the bin window, and are stamped permanently into a scrap pile there.
import { makeCanvas, rng, type Ctx } from './paint';

export type BitKind = 'shard' | 'chunk' | 'seed' | 'coin' | 'bill' | 'gear' | 'spring' | 'bolt' | 'glass';

type Pt = [number, number];

interface Piece {
  kind: BitKind;
  x: number; y: number; vx: number; vy: number;
  rot: number; w: number; size: number;
  color: string; color2: string;
  shape: Pt[];
  rest: 0 | 1 | 2; // 0 flying, 1 resting on bed, 2 resting on floor
  age: number;
  restT: number;
}

interface Particle {
  type: 'smoke' | 'spark' | 'drop' | 'shard';
  x: number; y: number; vx: number; vy: number;
  life: number; max: number;
  size0: number; size1: number;
  color: string; alpha: number;
  grav: number; drag: number;
}

export interface Geometry {
  bedX0: number; bedX1: number; bedY: number;
  trapX0: number; trapX1: number;
  binX0: number; binX1: number; binTop: number; binBottom: number;
  floorY: number;
}

const r = rng(5);
function shardShape(): Pt[] {
  const n = 3 + Math.floor(r() * 3);
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (r() - 0.5) * 0.6;
    const k = 0.55 + r() * 0.5;
    out.push([Math.cos(a) * k, Math.sin(a) * k * (0.5 + r() * 0.5)]);
  }
  return out;
}
function chunkShape(): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const k = 0.7 + r() * 0.35;
    out.push([Math.cos(a) * k, Math.sin(a) * k * 0.85]);
  }
  return out;
}

export class Bits {
  pieces: Piece[] = [];
  parts: Particle[] = [];
  trapOpen = false;
  /** scrap pile inside the bin window */
  pile: HTMLCanvasElement;
  private pg: Ctx;
  private heights: Float32Array;
  private col = 6;
  private emptying = 0;
  onHit: (kind: BitKind, speed: number) => void = () => {};

  constructor(public geo: Geometry) {
    const w = geo.binX1 - geo.binX0;
    const h = geo.binBottom - geo.binTop;
    this.pile = makeCanvas(w * 2, h * 2);
    this.pg = this.pile.getContext('2d')!;
    this.pg.scale(2, 2);
    this.heights = new Float32Array(Math.ceil(w / this.col) + 1);
  }

  get pileFill() {
    let m = 0;
    for (const h of this.heights) m += h;
    return m / this.heights.length / (this.geo.binBottom - this.geo.binTop);
  }

  spawn(kind: BitKind, x: number, y: number, vx: number, vy: number, size: number, color: string, color2 = color) {
    if (this.pieces.length > 420) this.pieces.shift();
    const shape = kind === 'chunk' ? chunkShape() : kind === 'shard' || kind === 'glass' ? shardShape() : [];
    this.pieces.push({ kind, x, y, vx, vy, rot: r() * 6.28, w: (r() - 0.5) * 22, size, color, color2, shape, rest: 0, age: 0, restT: 0 });
  }

  emit(type: Particle['type'], x: number, y: number, vx: number, vy: number, life: number, size0: number, size1: number, color: string, alpha = 1, grav = 0, drag = 0) {
    if (this.parts.length > 700) this.parts.shift();
    this.parts.push({ type, x, y, vx, vy, life, max: life, size0, size1, color, alpha, grav, drag });
  }

  /** Bin emptied: the pile drops out of view. */
  empty() {
    this.emptying = 0.0001;
  }

  private surface(x: number) {
    const i = Math.max(0, Math.min(this.heights.length - 1, Math.floor((x - this.geo.binX0) / this.col)));
    return this.geo.binBottom - this.heights[i];
  }

  private stamp(p: Piece) {
    const G = this.geo;
    const lx = p.x - G.binX0;
    const ly = p.y - G.binTop;
    this.pg.save();
    this.drawPiece(this.pg, p, lx, ly);
    this.pg.restore();
    // raise the pile under the piece (spread over neighbours)
    const i = Math.floor(lx / this.col);
    const add = (p.size * p.size) / 260;
    const maxH = G.binBottom - G.binTop - 6;
    for (let k = -3; k <= 3; k++) {
      const j = i + k;
      if (j < 0 || j >= this.heights.length) continue;
      this.heights[j] = Math.min(maxH, this.heights[j] + add * (1 - Math.abs(k) / 4));
    }
  }

  update(dt: number) {
    const G = this.geo;
    const g = 2500;
    if (this.emptying > 0) {
      this.emptying += dt;
      if (this.emptying > 0.9) {
        this.emptying = 0;
        this.pg.clearRect(0, 0, this.pile.width, this.pile.height);
        this.heights.fill(0);
      }
    }
    for (let k = this.pieces.length - 1; k >= 0; k--) {
      const p = this.pieces[k];
      p.age += dt;
      if (p.rest === 1) {
        // on the bed: when the trapdoor opens everything slides in
        if (this.trapOpen) {
          const cx = (G.trapX0 + G.trapX1) / 2;
          p.vx += (cx - p.x) * 6 * dt;
          p.x += p.vx * dt;
          if (p.x > G.trapX0 && p.x < G.trapX1) {
            p.rest = 0;
            p.vy = 60;
          }
        }
        continue;
      }
      if (p.rest === 2) {
        p.restT += dt;
        if (p.restT > 3) this.pieces.splice(k, 1);
        continue;
      }
      const prevY = p.y;
      const flutter = p.kind === 'bill';
      p.vy += g * (flutter ? 0.25 : 1) * dt;
      if (flutter) {
        p.vx *= Math.exp(-2 * dt);
        p.vy *= Math.exp(-2.2 * dt);
        p.vx += Math.sin(p.age * 7 + p.size) * 60 * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.w * dt;
      const inBinCol = p.x > G.binX0 && p.x < G.binX1;
      // falling inside the bin window
      if (p.y > G.bedY + 6 && inBinCol && prevY > G.bedY - 2) {
        p.x = Math.min(G.binX1 - 6, Math.max(G.binX0 + 6, p.x));
        if (p.y >= this.surface(p.x) - p.size * 0.3) {
          this.stamp(p);
          this.pieces.splice(k, 1);
          continue;
        }
        continue;
      }
      // the bed (unless over the open trapdoor)
      const onBed = p.x > G.bedX0 && p.x < G.bedX1 && !(this.trapOpen && p.x > G.trapX0 && p.x < G.trapX1);
      if (onBed && p.y >= G.bedY - p.size * 0.3 && prevY <= G.bedY) {
        p.y = G.bedY - p.size * 0.3;
        if (p.vy > 260) {
          this.onHit(p.kind, p.vy);
          p.vy = -p.vy * 0.32;
          p.vx *= 0.65;
          p.w *= 0.6;
        } else {
          p.vy = 0;
          p.vx = 0;
          p.w = 0;
          p.rest = 1;
        }
        continue;
      }
      if (p.y >= G.floorY - p.size * 0.3) {
        p.y = G.floorY - p.size * 0.3;
        if (p.vy > 260) {
          p.vy = -p.vy * 0.3;
          p.vx *= 0.6;
        } else {
          p.rest = 2;
        }
      }
      if (p.y > G.floorY + 200 || p.x < -600 || p.x > 2400) this.pieces.splice(k, 1);
    }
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
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      if (q.type === 'drop' && q.y > G.bedY && q.x > G.bedX0 && q.x < G.bedX1 && q.vy > 0) q.life = 0;
    }
  }

  private drawPiece(g: Ctx, p: Piece, x: number, y: number) {
    const s = p.size;
    g.save();
    g.translate(x, y);
    g.rotate(p.rot);
    switch (p.kind) {
      case 'shard':
      case 'chunk':
      case 'glass': {
        g.beginPath();
        p.shape.forEach(([a, b], i) => (i ? g.lineTo(a * s, b * s) : g.moveTo(a * s, b * s)));
        g.closePath();
        g.fillStyle = p.color;
        g.globalAlpha = p.kind === 'glass' ? 0.7 : 1;
        g.fill();
        g.strokeStyle = p.color2;
        g.lineWidth = 1.5;
        g.stroke();
        break;
      }
      case 'seed':
        g.beginPath();
        g.ellipse(0, 0, s * 0.35, s * 0.6, 0, 0, Math.PI * 2);
        g.fillStyle = p.color;
        g.fill();
        break;
      case 'coin':
        g.beginPath();
        g.ellipse(0, 0, s * 0.6, s * 0.6 * Math.abs(Math.cos(p.rot * 2)) + 1.5, 0, 0, Math.PI * 2);
        g.fillStyle = p.color;
        g.fill();
        g.strokeStyle = p.color2;
        g.lineWidth = 1.5;
        g.stroke();
        break;
      case 'bill':
        g.fillStyle = p.color;
        g.fillRect(-s * 0.7, -s * 0.33, s * 1.4, s * 0.66);
        g.strokeStyle = p.color2;
        g.lineWidth = 1.2;
        g.strokeRect(-s * 0.55, -s * 0.2, s * 1.1, s * 0.4);
        break;
      case 'gear': {
        g.beginPath();
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * Math.PI * 2;
          const rr = i % 2 ? s * 0.5 : s * 0.62;
          g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        g.closePath();
        g.fillStyle = p.color;
        g.fill();
        g.beginPath();
        g.arc(0, 0, s * 0.16, 0, Math.PI * 2);
        g.fillStyle = 'rgba(0,0,0,0.6)';
        g.fill();
        break;
      }
      case 'spring':
        g.beginPath();
        for (let i = 0; i <= 10; i++) g.lineTo((i % 2 ? 1 : -1) * s * 0.3, -s * 0.6 + (i / 10) * s * 1.2);
        g.strokeStyle = p.color;
        g.lineWidth = 2.5;
        g.stroke();
        break;
      case 'bolt':
        g.fillStyle = p.color;
        g.fillRect(-s * 0.12, -s * 0.15, s * 0.24, s * 0.75);
        g.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          g.lineTo(Math.cos(a) * s * 0.3, -s * 0.25 + Math.sin(a) * s * 0.3);
        }
        g.closePath();
        g.fill();
        break;
    }
    g.restore();
  }

  /** Pile inside the bin window (call with a clip to the window). */
  drawPile(g: Ctx) {
    const G = this.geo;
    const drop = this.emptying > 0 ? Math.pow(this.emptying / 0.9, 2) * (G.binBottom - G.binTop + 40) : 0;
    g.save();
    g.globalAlpha = 1 - Math.min(1, this.emptying / 0.9);
    g.drawImage(this.pile, G.binX0, G.binTop + drop, G.binX1 - G.binX0, G.binBottom - G.binTop);
    g.restore();
  }

  /** Pieces that are inside the bin (call with the bin clip) or outside it. */
  drawPieces(g: Ctx, insideBin: boolean) {
    const G = this.geo;
    for (const p of this.pieces) {
      const inside = p.y > G.bedY + 4 && p.x > G.binX0 && p.x < G.binX1;
      if (inside !== insideBin) continue;
      if (p.rest === 2) g.globalAlpha = Math.max(0, 1 - Math.max(0, p.restT - 2));
      this.drawPiece(g, p, p.x, p.y);
      g.globalAlpha = 1;
    }
  }

  drawParticles(g: Ctx) {
    for (const q of this.parts) {
      const t = 1 - q.life / q.max;
      const size = q.size0 + (q.size1 - q.size0) * t;
      const a = q.alpha * (q.type === 'smoke' ? Math.sin(Math.PI * Math.min(1, t * 1.4 + 0.05)) : 1 - t * t);
      if (a <= 0.003) continue;
      g.save();
      if (q.type === 'spark' || q.type === 'shard') {
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = a;
        g.strokeStyle = q.color;
        g.lineWidth = size;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(q.x, q.y);
        g.lineTo(q.x - q.vx * 0.03, q.y - q.vy * 0.03);
        g.stroke();
      } else if (q.type === 'drop') {
        g.globalAlpha = a;
        g.fillStyle = q.color;
        g.beginPath();
        g.ellipse(q.x, q.y, size * 0.5, size * 0.65, 0, 0, Math.PI * 2);
        g.fill();
      } else {
        g.globalAlpha = a;
        const gr = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, size);
        gr.addColorStop(0, q.color);
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(q.x, q.y, size, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }
  }

  get active() {
    return this.pieces.filter((p) => p.rest === 0).length;
  }

  clearAll() {
    this.pieces.length = 0;
    this.parts.length = 0;
  }
}
