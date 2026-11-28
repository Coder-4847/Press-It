// One-shot effects in design pixels: break bursts per object, dust, steam, the cash crate.
import type { ObjectKind } from '../config';
import type { Bits, BitKind } from './bits';
import { BED_Y, CX, VENTS } from './machine';
import { panel, rr, text, vgrad, type Ctx } from './paint';

const R = Math.random;
const rnd = (a: number, b: number) => a + R() * (b - a);
const pick = <T>(a: T[]) => a[(R() * a.length) | 0];

interface Spec {
  kind: BitKind;
  n: number;
  size: [number, number];
  colors: string[];
  edge?: string;
  speed?: number;
}

const SPECS: Record<ObjectKind, Spec[]> = {
  can: [
    { kind: 'shard', n: 22, size: [10, 22], colors: ['#c4281c', '#d9342a', '#e1e4e7', '#aab0b6'], edge: '#5a1510' },
    { kind: 'chunk', n: 6, size: [8, 14], colors: ['#f1eee6', '#9aa0a6'], edge: '#555' },
  ],
  duck: [
    { kind: 'chunk', n: 26, size: [10, 22], colors: ['#ffc61f', '#ffb300', '#ffd84a'], edge: '#b07a00' },
    { kind: 'shard', n: 4, size: [10, 16], colors: ['#ff7410'], edge: '#8a3a00' },
  ],
  melon: [
    { kind: 'chunk', n: 26, size: [16, 34], colors: ['#e8343f', '#f04a52', '#d42a34'], edge: '#2f7a2f' },
    { kind: 'shard', n: 10, size: [14, 26], colors: ['#2f7a2f', '#3f9a3a', '#235f23'], edge: '#173f17' },
    { kind: 'seed', n: 30, size: [6, 9], colors: ['#1a1410', '#2a1d14'] },
  ],
  clock: [
    { kind: 'gear', n: 10, size: [14, 26], colors: ['#c8a24a', '#b08a3a', '#d7dbe0'] },
    { kind: 'spring', n: 4, size: [16, 26], colors: ['#d7dbe0'] },
    { kind: 'glass', n: 14, size: [8, 18], colors: ['#dfeaf2'], edge: '#ffffff' },
    { kind: 'shard', n: 12, size: [12, 24], colors: ['#b8231a', '#d63a2c'], edge: '#5a120c' },
  ],
  bowling: [{ kind: 'chunk', n: 30, size: [14, 32], colors: ['#14183a', '#1b1050', '#242a52', '#0a0f2a'], edge: '#3a4380' }],
  tv: [
    { kind: 'glass', n: 20, size: [10, 22], colors: ['#dfeaf2', '#9fb7c4'], edge: '#ffffff' },
    { kind: 'shard', n: 16, size: [14, 30], colors: ['#5a4330', '#4a3626', '#111214'], edge: '#2a1c12' },
    { kind: 'gear', n: 3, size: [10, 14], colors: ['#7d858c'] },
  ],
  piggy: [
    { kind: 'shard', n: 22, size: [12, 26], colors: ['#f2a3b6', '#ffd0dc', '#e58a9f'], edge: '#a6546a' },
    { kind: 'coin', n: 26, size: [12, 16], colors: ['#ffc233', '#e0a82a', '#ffd966'], edge: '#8a5d17' },
  ],
  engine: [
    { kind: 'chunk', n: 22, size: [14, 30], colors: ['#5b6067', '#3a3e43', '#70757c'], edge: '#1f2226' },
    { kind: 'bolt', n: 10, size: [16, 22], colors: ['#cfd3d8'] },
    { kind: 'gear', n: 5, size: [14, 22], colors: ['#9aa0a6'] },
    { kind: 'shard', n: 6, size: [16, 26], colors: ['#d9500e'], edge: '#7a2a05' },
  ],
  safe: [
    { kind: 'chunk', n: 18, size: [16, 30], colors: ['#4a5651', '#35403b', '#5a6762'], edge: '#1d2421' },
    { kind: 'bill', n: 26, size: [16, 22], colors: ['#6fa06a', '#86b27c', '#5c8f58', '#9cc08f'], edge: '#2f4f2c' },
    { kind: 'bolt', n: 4, size: [16, 20], colors: ['#d7dbe0'] },
  ],
  gold: [
    { kind: 'chunk', n: 18, size: [14, 26], colors: ['#ffc233', '#ffd966', '#e0a82a'], edge: '#8a5d17' },
    { kind: 'coin', n: 26, size: [12, 18], colors: ['#ffc233', '#fff0b0'], edge: '#8a5d17' },
  ],
  meteor: [
    { kind: 'chunk', n: 28, size: [16, 34], colors: ['#2a2622', '#3a342e', '#4a4239', '#1b1816'], edge: '#ff6a1a' },
    { kind: 'shard', n: 8, size: [10, 18], colors: ['#ff8a2a', '#ffb24a'], edge: '#ffdd88' },
  ],
  diamond: [{ kind: 'glass', n: 40, size: [8, 26], colors: ['#e8f6ff', '#bfe6ff', '#ffffff'], edge: '#ffffff', speed: 1.4 }],
};

const SPARKY: Partial<Record<ObjectKind, string>> = { clock: '#ffc46b', tv: '#9fd0ff', engine: '#ffb24a', meteor: '#ff7a2a', safe: '#ffd27a', diamond: '#dff4ff' };
const JUICE: Partial<Record<ObjectKind, string>> = { melon: 'rgba(214,40,52,0.9)', duck: 'rgba(255,255,255,0.0)' };

/** The object gives way: pieces fly out from its crushed height `topY` (design px above the bed). */
export function burst(bits: Bits, kind: ObjectKind, topY: number, x = CX) {
  const cy = BED_Y - topY * 0.6;
  for (const sp of SPECS[kind]) {
    for (let i = 0; i < sp.n; i++) {
      const a = rnd(-Math.PI, 0);
      const v = rnd(250, 900) * (sp.speed ?? 1);
      bits.spawn(sp.kind, x + rnd(-120, 120), cy + rnd(-20, 20), Math.cos(a) * v * 1.2, Math.sin(a) * v * 0.9 - 200, rnd(sp.size[0], sp.size[1]), pick(sp.colors), sp.edge ?? 'rgba(0,0,0,0.35)');
    }
  }
  const juice = JUICE[kind];
  if (juice && kind === 'melon') for (let i = 0; i < 40; i++) bits.emit('drop', x + rnd(-100, 100), cy, rnd(-700, 700), rnd(-700, -100), rnd(0.6, 1.1), rnd(6, 12), 4, juice, 1, 2200, 0.5);
  const spark = SPARKY[kind];
  if (spark) for (let i = 0; i < 26; i++) bits.emit('spark', x + rnd(-60, 60), cy, rnd(-900, 900), rnd(-900, -100), rnd(0.25, 0.6), rnd(2, 4), 1, spark, 1, 1600, 1.5);
  dust(bits, 1);
}

export function goldenBurst(bits: Bits, topY: number) {
  const cy = BED_Y - topY * 0.6;
  for (let i = 0; i < 30; i++) bits.spawn('coin', CX + rnd(-100, 100), cy, rnd(-800, 800), rnd(-1100, -300), rnd(12, 18), pick(['#ffc233', '#fff0b0']), '#8a5d17');
  for (let i = 0; i < 40; i++) bits.emit('spark', CX + rnd(-80, 80), cy, rnd(-1000, 1000), rnd(-1100, 0), rnd(0.4, 0.9), rnd(2, 5), 1, '#ffd75a', 1, 900, 1);
}

/** Puff of dust along the bed when the plate lands or something breaks. */
export function dust(bits: Bits, k: number) {
  const n = Math.round(6 + 14 * k);
  for (let i = 0; i < n; i++) {
    const side = R() < 0.5 ? -1 : 1;
    bits.emit('smoke', CX + side * rnd(60, 260), BED_Y - rnd(0, 16), side * rnd(80, 320) * k, rnd(-80, -20), rnd(0.6, 1.2), rnd(14, 24), rnd(50, 90), 'rgba(200,190,170,0.5)', 0.55, -20, 2.2);
  }
}

export function steam(bits: Bits, n = 1, cold = false) {
  for (let i = 0; i < n; i++) {
    const [vx, vy] = VENTS[R() < 0.5 ? 0 : 1];
    const dir = vx < CX ? -1 : 1;
    bits.emit('smoke', vx, vy + rnd(-10, 10), dir * rnd(60, 220), rnd(-120, -40), rnd(0.9, 1.8), rnd(10, 18), rnd(60, 120), cold ? 'rgba(190,225,255,0.8)' : 'rgba(235,235,235,0.75)', cold ? 0.45 : 0.5, -60, 1.4);
  }
}

export function cashBurst(bits: Bits, x: number, y: number) {
  for (let i = 0; i < 24; i++) bits.spawn('bill', x + rnd(-30, 30), y, rnd(-500, 500), rnd(-900, -400), rnd(18, 24), pick(['#6fa06a', '#86b27c', '#5c8f58']), '#2f4f2c');
  for (let i = 0; i < 18; i++) bits.spawn('coin', x + rnd(-30, 30), y, rnd(-500, 500), rnd(-1000, -400), rnd(12, 16), '#ffc233', '#8a5d17');
}

/** A wooden crate that drops onto the conveyor, bursts open with cash, then fades. */
export class Crate {
  y = -200;
  vy = 0;
  t = 0;
  state: 'fall' | 'sit' | 'open' | 'gone' = 'fall';
  constructor(public x: number) {}

  update(dt: number): 'landed' | 'opened' | 'done' | null {
    this.t += dt;
    const floor = BED_Y;
    if (this.state === 'fall') {
      this.vy += 2600 * dt;
      this.y += this.vy * dt;
      if (this.y >= floor) {
        this.y = floor;
        this.vy = 0;
        this.state = 'sit';
        this.t = 0;
        return 'landed';
      }
    } else if (this.state === 'sit' && this.t > 0.55) {
      this.state = 'open';
      this.t = 0;
      return 'opened';
    } else if (this.state === 'open' && this.t > 1.4) {
      this.state = 'gone';
      return 'done';
    }
    return null;
  }

  get center() {
    return { x: this.x, y: this.y - 50 };
  }

  draw(g: Ctx) {
    const w = 120, h = 100;
    const x = this.x - w / 2, y = this.y - h;
    const squash = this.state === 'sit' && this.t < 0.15 ? 1 - Math.sin((this.t / 0.15) * Math.PI) * 0.12 : 1;
    const alpha = this.state === 'open' ? Math.max(0, 1 - Math.max(0, this.t - 0.8) / 0.6) : 1;
    g.save();
    g.globalAlpha = alpha;
    g.translate(this.x, this.y);
    g.scale(1 / squash, squash);
    g.translate(-this.x, -this.y);
    panel(g, x, y, w, h, { base: '#a8763f', hi: '#c99a5e', lo: '#6e4a22', r: 3, shadow: 14 });
    g.strokeStyle = 'rgba(60,35,12,0.6)';
    g.lineWidth = 2;
    for (let k = 1; k < 4; k++) {
      g.beginPath();
      g.moveTo(x, y + (h * k) / 4);
      g.lineTo(x + w, y + (h * k) / 4);
      g.stroke();
    }
    g.fillStyle = '#6e4a22';
    g.save();
    g.beginPath();
    rr(g, x, y, w, h, 3);
    g.clip();
    g.translate(x + w / 2, y + h / 2);
    g.rotate(0.7);
    g.fillRect(-w, -7, w * 2, 14);
    g.restore();
    text(g, '$$$', x + w / 2, y + h / 2 + 10, { size: 30, color: '#2f4f2c', weight: 800, align: 'center' });
    if (this.state === 'open') {
      // the lid flies off
      g.save();
      g.translate(x + w / 2 + this.t * 260, y - this.t * 500 + this.t * this.t * 1200);
      g.rotate(this.t * 5);
      g.fillStyle = vgrad(g, -8, 8, [[0, '#c99a5e'], [1, '#6e4a22']]);
      g.fillRect(-w / 2 - 6, -8, w + 12, 16);
      g.restore();
    }
    g.restore();
  }
}
