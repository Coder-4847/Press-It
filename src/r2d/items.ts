// The 12 crushable objects, drawn as flat illustrations through a deforming "warp".
import type { ObjectKind } from '../config';
import { C, FONT, rng, smooth, clamp, type Ctx } from './paint';

type Pt = [number, number];
type Fill = string | { v: [number, string][] } | { h: [number, string][] } | { r: [number, string][] };

export interface WarpState {
  /** damage 0..1 */
  d: number;
  /** height ratio (1 = untouched) */
  s: number;
  t: number;
  strain: number;
}

export interface Crack {
  pts: Pt[];
  th: number;
}

/** Draws in an object's local space (x right from centre, y up from the base) through the warp. */
export class Painter {
  g!: Ctx;
  ox = 0;
  oy = 0;
  H = 100;
  st: WarpState = { d: 0, s: 1, t: 0, strain: 0 };
  bulge = 0.5;
  lean = 0;
  golden = false;
  wobble: (x: number, y: number, st: WarpState) => Pt = () => [0, 0];

  pt(x: number, y: number): Pt {
    const { s, d } = this.st;
    const yn = clamp(y / this.H, 0, 1.2);
    const b = 1 + this.bulge * (1 - s) * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, yn)));
    const [wx, wy] = this.wobble(x, y, this.st);
    return [this.ox + x * b + this.lean * smooth(d, 0.25, 1) * yn * this.H * 0.18 + wx, this.oy - y * s - wy];
  }

  private path(pts: Pt[], close = true) {
    const g = this.g;
    g.beginPath();
    pts.forEach(([x, y], i) => {
      const [X, Y] = this.pt(x, y);
      if (i === 0) g.moveTo(X, Y);
      else g.lineTo(X, Y);
    });
    if (close) g.closePath();
  }

  private bbox(pts: Pt[]) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) {
      const [X, Y] = this.pt(x, y);
      x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
    }
    return { x0, y0, x1, y1 };
  }

  private paint(f: Fill, pts: Pt[]): string | CanvasGradient {
    const g = this.g;
    if (this.golden) f = { v: [[0, '#fff0b0'], [0.35, '#f2c24b'], [0.7, '#c9902a'], [1, '#8a5d17']] };
    if (typeof f === 'string') return f;
    const b = this.bbox(pts);
    let gr: CanvasGradient;
    let stops: [number, string][];
    if ('v' in f) { gr = g.createLinearGradient(0, b.y0, 0, b.y1); stops = f.v; }
    else if ('h' in f) { gr = g.createLinearGradient(b.x0, 0, b.x1, 0); stops = f.h; }
    else {
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      gr = g.createRadialGradient(cx - (b.x1 - b.x0) * 0.2, cy - (b.y1 - b.y0) * 0.25, 1, cx, cy, Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.7);
      stops = f.r;
    }
    for (const [o, c] of stops) gr.addColorStop(o, c);
    return gr;
  }

  poly(pts: Pt[], fill: Fill, stroke?: string, lw = 2) {
    this.path(pts);
    this.g.fillStyle = this.paint(fill, pts);
    this.g.fill();
    if (stroke) {
      this.g.strokeStyle = this.golden ? '#7a5112' : stroke;
      this.g.lineWidth = lw;
      this.g.stroke();
    }
  }

  line(pts: Pt[], color: string, lw = 2, cap: CanvasLineCap = 'round') {
    this.path(pts, false);
    const g = this.g;
    g.strokeStyle = this.golden ? '#7a5112' : color;
    g.lineWidth = lw;
    g.lineCap = cap;
    g.lineJoin = 'round';
    g.stroke();
  }

  /** Clip subsequent drawing to a shape (restore with g.restore()). */
  clip(pts: Pt[]) {
    this.g.save();
    this.path(pts);
    this.g.clip();
  }

  label(s: string, x: number, y: number, size: number, color: string, font = FONT.label, weight = 800) {
    const [X, Y] = this.pt(x, y);
    const g = this.g;
    g.save();
    g.translate(X, Y);
    g.scale(1 + this.bulge * (1 - this.st.s) * 0.6, this.st.s);
    g.font = `${weight} ${size}px ${font}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = this.golden ? '#8a5d17' : color;
    g.fillText(s, 0, 0);
    g.restore();
  }
}

export function ellipse(cx: number, cy: number, rx: number, ry: number, n = 44, a0 = 0, a1 = Math.PI * 2): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
}

export function rrect(x: number, y: number, w: number, h: number, r: number, seg = 5): Pt[] {
  const out: Pt[] = [];
  const corner = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (Math.PI / 2) * (i / seg);
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  // local y is up: start bottom-left, go counter-clockwise
  corner(x + w - r, y + r, -Math.PI / 2);
  corner(x + w - r, y + h - r, 0);
  corner(x + r, y + h - r, Math.PI / 2);
  corner(x + r, y + r, Math.PI);
  // densify the long edges so the warp bends them
  const dense: Pt[] = [];
  for (let i = 0; i < out.length; i++) {
    const a = out[i];
    const b = out[(i + 1) % out.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = Math.max(1, Math.ceil(len / 14));
    for (let j = 0; j < k; j++) dense.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  }
  return dense;
}

/** Branching crack polylines inside a box, each appearing at its own damage threshold. */
export function makeCracks(seed: number, cx: number, cy: number, rx: number, ry: number, n: number): Crack[] {
  const r = rng(seed);
  const out: Crack[] = [];
  for (let i = 0; i < n; i++) {
    let x = cx + (r() - 0.5) * rx * 1.4;
    let y = cy + (r() - 0.5) * ry * 1.4;
    let a = r() * Math.PI * 2;
    const pts: Pt[] = [[x, y]];
    const steps = 6 + Math.floor(r() * 7);
    for (let k = 0; k < steps; k++) {
      a += (r() - 0.5) * 1.1;
      const len = 8 + r() * 16;
      x += Math.cos(a) * len;
      y += Math.sin(a) * len;
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 0.92) break;
      pts.push([x, y]);
    }
    if (pts.length > 1) out.push({ pts, th: (i / n) * 0.75 + r() * 0.08 });
  }
  return out;
}

export interface ItemDef {
  /** full width/height at 100 px per world unit × object scale */
  w: number;
  h: number;
  bulge: number;
  lean: number;
  crackColor: string;
  crackGlow?: string;
  crackWidth: number;
  cracks: Crack[];
  wobble?: (x: number, y: number, st: WarpState) => Pt;
  draw: (p: Painter, st: WarpState) => void;
}

// ------------------------------------------------------------------ the objects
const silver: Fill = { h: [[0, '#8b9198'], [0.3, '#e4e8ec'], [0.55, '#b7bdc3'], [1, '#6d737a']] };

function can(): ItemDef {
  const H = 200;
  return {
    w: 134, h: H, bulge: 0.75, lean: 1, crackColor: 'rgba(60,10,10,0.6)', crackWidth: 1.5, cracks: [],
    wobble: (x, y, st) => {
      const f = smooth(st.d, 0.04, 0.85);
      const yn = y / H;
      return [Math.sign(x) * f * 12 * Math.sin(yn * Math.PI * 5.2 + 0.6) + f * 5 * Math.sin(x * 0.2 + yn * 9), f * 3 * Math.sin(x * 0.15)];
    },
    draw: (p) => {
      const body = rrect(-67, 6, 134, 188, 18);
      p.poly(body, { h: [[0, '#7a1912'], [0.25, '#d9342a'], [0.45, '#f0584a'], [0.7, '#b8261c'], [1, '#6c140e']] });
      p.clip(body);
      p.poly(rrect(-80, 0, 160, 26, 4), silver);
      p.poly(rrect(-80, 168, 160, 32, 4), silver);
      // cream swoosh
      const sw: Pt[] = [];
      for (let i = 0; i <= 16; i++) sw.push([-80 + i * 10, 80 + Math.sin(i * 0.45) * 16]);
      for (let i = 16; i >= 0; i--) sw.push([-80 + i * 10, 96 + Math.sin(i * 0.45 + 0.4) * 16]);
      p.poly(sw, '#f4efe2');
      p.g.restore();
      p.label('FIZZ', 0, 132, 38, '#fbf6ea');
      p.poly(ellipse(0, 196, 58, 7), { h: [[0, '#7d838a'], [0.5, '#e9edf0'], [1, '#7d838a']] });
      p.line([[-4, 197], [14, 197]], '#5c6268', 4);
    },
  };
}

function duck(): ItemDef {
  return {
    w: 220, h: 192, bulge: 0.9, lean: 0.6, crackColor: 'rgba(0,0,0,0)', crackWidth: 0, cracks: [],
    draw: (p, st) => {
      const y1: Fill = { v: [[0, '#ffe066'], [0.6, '#ffc61f'], [1, '#e9a20a']] };
      p.poly(ellipse(-100, 98, 28, 20, 20), '#f0b30d'); // tail
      p.poly(ellipse(-4, 72, 108, 70), y1);
      p.poly(ellipse(-20, 80, 52, 32, 24, 0.2, Math.PI + 0.2), '#f3b512');
      p.poly(ellipse(52, 142, 50, 48), y1);
      p.poly(ellipse(104, 134, 32, 12, 24), { v: [[0, '#ffa040'], [1, '#e86a0c']] });
      p.line([[78, 134], [130, 134]], 'rgba(150,60,0,0.6)', 2);
      const pop = 1 + smooth(st.d, 0.45, 1) * 1.4;
      p.poly(ellipse(68, 158, 7 * pop, 7 * pop, 16), '#151515');
      p.poly(ellipse(70.5, 160.5, 2.2 * pop, 2.2 * pop, 8), '#ffffff');
    },
  };
}

function melon(): ItemDef {
  const cr = makeCracks(31, 0, 136, 170, 120, 16);
  return {
    w: 368, h: 272, bulge: 0.38, lean: 0, crackColor: '#7a0d14', crackGlow: undefined, crackWidth: 3.5, cracks: cr,
    wobble: (_x, y, st) => [Math.sin(st.t * 70 + y * 0.09) * 2.5 * smooth(st.d, 0.82, 1) * st.strain, 0],
    draw: (p) => {
      const shell = ellipse(0, 136, 184, 136, 60);
      p.poly(shell, { r: [[0, '#7fbf4c'], [0.6, '#4d8f2a'], [1, '#26561a']] });
      p.clip(shell);
      for (let i = -5; i <= 5; i++) {
        const band: Pt[] = [];
        const x0 = i * 36;
        for (let k = 0; k <= 12; k++) band.push([x0 + Math.sin(k * 0.9 + i) * 7 + (k - 6) * i * 1.6, k * 23]);
        for (let k = 12; k >= 0; k--) band.push([x0 + 15 + Math.sin(k * 0.9 + i + 1) * 7 + (k - 6) * i * 1.6, k * 23]);
        p.poly(band, 'rgba(22,62,18,0.85)');
      }
      p.poly(ellipse(-70, 200, 60, 26, 24), 'rgba(255,255,255,0.13)');
      p.g.restore();
    },
  };
}

function clock(): ItemDef {
  const cr = makeCracks(44, 0, 136, 80, 80, 14);
  return {
    w: 224, h: 272, bulge: 0.55, lean: 0.8, crackColor: 'rgba(255,255,255,0.95)', crackWidth: 1.8, cracks: cr,
    draw: (p, st) => {
      const jit = (st.strain * 2.5 + 0.6) * Math.sin(st.t * 90);
      for (const s of [-1, 1]) {
        p.poly(ellipse(s * 62 + jit * s, 232, 44, 36, 24, Math.PI, Math.PI * 2).map(([x, y]) => [x, 2 * 232 - y] as Pt), silver, 'rgba(0,0,0,0.3)', 1.5);
        p.line([[s * 40, 222], [s * 52, 198]], '#888', 5);
      }
      p.line([[-34, 262], [34, 262]], '#333', 5);
      p.line([[-60, 20], [-78, 2]], '#9aa', 9);
      p.line([[60, 20], [78, 2]], '#9aa', 9);
      p.poly(ellipse(0, 132, 112, 112), { r: [[0, '#e14a3c'], [0.7, '#b8231a'], [1, '#6e130d']] });
      p.poly(ellipse(0, 132, 96, 96), silver);
      p.poly(ellipse(0, 132, 86, 86), '#f2ecdc');
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        p.line([[Math.sin(a) * 70, 132 + Math.cos(a) * 70], [Math.sin(a) * 80, 132 + Math.cos(a) * 80]], '#222', i % 3 ? 2 : 4);
      }
      p.line([[0, 132], [-34, 150]], '#111', 6);
      p.line([[0, 132], [10, 196]], '#111', 4);
      p.line([[0, 132], [44, 118]], C.red, 2);
      p.label('ALARM', 0, 104, 13, C.red);
      p.poly(ellipse(-30, 172, 44, 18, 20), 'rgba(255,255,255,0.35)');
    },
  };
}

function bowling(): ItemDef {
  return {
    w: 208, h: 208, bulge: 0.32, lean: 0, crackColor: 'rgba(225,232,255,0.95)', crackWidth: 2, cracks: makeCracks(55, 0, 104, 90, 90, 14),
    draw: (p) => {
      p.poly(ellipse(0, 104, 104, 104, 60), { r: [[0, '#3a3f9a'], [0.5, '#1c1f5c'], [1, '#08091f']] });
      p.clip(ellipse(0, 104, 104, 104, 60));
      for (let i = 0; i < 5; i++) p.poly(ellipse(-60 + i * 30, 60 + (i % 2) * 70, 50, 14, 20, 0, Math.PI * 2), 'rgba(140,90,220,0.18)');
      p.g.restore();
      for (const [x, y, r] of [[-22, 150, 12], [14, 154, 12], [-4, 120, 15]] as [number, number, number][]) p.poly(ellipse(x, y, r, r, 16), '#05050a');
      p.poly(ellipse(-38, 160, 30, 16, 20), 'rgba(255,255,255,0.22)');
    },
  };
}

function tv(): ItemDef {
  return {
    w: 240, h: 232, bulge: 0.5, lean: 0.9, crackColor: 'rgba(230,240,255,0.95)', crackGlow: 'rgba(120,190,255,0.6)', crackWidth: 1.6, cracks: makeCracks(66, -14, 100, 70, 52, 14),
    draw: (p, st) => {
      for (const s of [-1, 1]) p.line([[-10, 168], [-10 + s * (40 + smooth(st.d, 0.3, 1) * 30), 232]], '#c9ced3', 3);
      p.poly(ellipse(-10, 168, 18, 8, 16), '#2a2a2a');
      p.poly(rrect(-120, 10, 240, 158, 18), { v: [[0, '#7a5638'], [1, '#4a3122']] }, 'rgba(0,0,0,0.4)');
      p.poly(rrect(-108, 22, 172, 134, 16), '#151617');
      // live static that dies with damage
      const live = 1 - smooth(st.d, 0.5, 0.75);
      const scr = rrect(-100, 30, 156, 118, 14);
      p.poly(scr, live > 0 ? `rgba(${120 + 60 * live},${130 + 60 * live},${130 + 60 * live},1)` : '#0b0d0d');
      if (live > 0) {
        p.clip(scr);
        const r = rng(Math.floor(st.t * 20));
        for (let i = 0; i < 90; i++) {
          const x = -100 + r() * 156, y = 30 + r() * 118;
          const v = Math.floor(r() * 255);
          p.poly([[x, y], [x + 7, y], [x + 7, y + 3], [x, y + 3]], `rgba(${v},${v},${v},${0.65 * live})`);
        }
        p.g.restore();
      }
      p.poly(rrect(72, 22, 40, 134, 8), '#2b2b2b');
      for (const y of [124, 88]) p.poly(ellipse(92, y, 10, 10, 14), silver);
      for (const x of [-90, 90]) p.poly(rrect(x - 8, 0, 16, 12, 3), '#222');
    },
  };
}

function piggy(): ItemDef {
  return {
    w: 268, h: 208, bulge: 0.42, lean: 0, crackColor: 'rgba(70,25,35,0.9)', crackGlow: 'rgba(255,200,90,0.5)', crackWidth: 2.4, cracks: makeCracks(77, 0, 110, 115, 80, 16),
    draw: (p) => {
      const pink: Fill = { r: [[0, '#ffd3dd'], [0.6, '#f2a3b6'], [1, '#cc7088']] };
      for (const x of [-70, -30, 40, 80]) p.poly(rrect(x - 14, 0, 28, 46, 7), '#e48ea3');
      p.poly(ellipse(0, 108, 126, 86), pink);
      p.poly(ellipse(-38, 206, 26, 26, 10, 0, Math.PI), 'rgba(0,0,0,0)');
      p.poly([[52, 168], [78, 206], [86, 160]], '#e48ea3');
      p.poly(ellipse(118, 104, 26, 22, 20), '#f7b3c3', 'rgba(150,60,80,0.5)', 2);
      p.poly(ellipse(112, 104, 4, 6, 8), '#6b2333');
      p.poly(ellipse(124, 104, 4, 6, 8), '#6b2333');
      p.poly(ellipse(80, 136, 6, 6, 10), '#151515');
      p.poly(rrect(-34, 186, 50, 8, 3), '#5b1f2c');
      p.line([[-126, 116], [-144, 128], [-136, 140], [-146, 148]], '#e48ea3', 5);
      p.poly(ellipse(-40, 150, 50, 20, 20), 'rgba(255,255,255,0.28)');
    },
  };
}

function engine(): ItemDef {
  return {
    w: 272, h: 224, bulge: 0.38, lean: 0.7, crackColor: 'rgba(30,18,10,0.95)', crackGlow: 'rgba(255,110,20,0.8)', crackWidth: 2.4, cracks: makeCracks(88, 0, 80, 120, 50, 14),
    wobble: (x, _y, st) => [0, -smooth(st.d, 0.25, 1) * 22 * Math.cos((x / 272) * Math.PI)],
    draw: (p, st) => {
      p.poly(rrect(-112, 0, 224, 32, 6), { v: [[0, '#5a6066'], [1, '#33373b']] }, 'rgba(0,0,0,0.4)');
      p.poly(rrect(-136, 26, 272, 122, 8), { v: [[0, '#7b828a'], [1, '#3f4449']] }, 'rgba(0,0,0,0.4)');
      p.line([[-136, 118], [136, 118]], 'rgba(0,0,0,0.25)', 3);
      p.poly(rrect(-122, 146, 244, 28, 6), { v: [[0, '#f0782b'], [1, '#b8480d']] });
      for (let i = 0; i < 4; i++) {
        const x = -84 + i * 56;
        p.poly(rrect(x - 12, 174, 24, 32, 4), '#1d1f21');
        p.poly(rrect(x - 6, 204, 12, 14, 3), silver);
      }
      p.poly(rrect(-120, 70, 240, 16, 8), silver);
      for (let i = 0; i < 6; i++) {
        const x = -100 + i * 40;
        const pop = smooth(st.d, 0.55 + i * 0.04, 0.92) * (30 + i * 6);
        p.poly(ellipse(x, 160 + pop, 7, 7, 6), '#cfd3d8', 'rgba(0,0,0,0.4)', 1);
      }
    },
  };
}

function safe(): ItemDef {
  return {
    w: 216, h: 240, bulge: 0.5, lean: 0, crackColor: 'rgba(10,10,10,0.9)', crackWidth: 1.8, cracks: makeCracks(99, 0, 120, 95, 100, 10),
    wobble: (x, y, st) => {
      const dd = smooth(st.d, 0.2, 1);
      return [Math.sign(x) * dd * 10 * Math.sin((y / 240) * Math.PI), 0];
    },
    draw: (p, st) => {
      p.poly(rrect(-108, 6, 216, 228, 12), { v: [[0, '#4a5751'], [1, '#2a332f']] }, 'rgba(0,0,0,0.5)');
      const buckle = smooth(st.d, 0.2, 1);
      p.poly(rrect(-88, 24, 176 + buckle * 8, 190, 8), { v: [[0, '#5d6b65'], [1, '#3a4540']] }, 'rgba(0,0,0,0.35)');
      p.poly(ellipse(-10, 140, 30, 30, 30), silver, 'rgba(0,0,0,0.4)');
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        p.line([[-10 + Math.sin(a) * 22, 140 + Math.cos(a) * 22], [-10 + Math.sin(a) * 27, 140 + Math.cos(a) * 27]], '#333', 1.5);
      }
      p.poly(ellipse(46, 92, 12, 12, 14), silver);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        p.line([[46, 92], [46 + Math.cos(a) * 34, 92 + Math.sin(a) * 34]], '#d9dde0', 6);
      }
      for (const y of [50, 120, 190]) p.poly(rrect(-100, y - 14, 10, 28, 4), silver);
      p.poly(rrect(12, 186, 62, 16, 3), { v: [[0, '#e6c36a'], [1, '#a87f2e']] });
      for (const x of [-86, 86]) p.poly(rrect(x - 12, 0, 24, 8, 2), '#151515');
    },
  };
}

function gold(): ItemDef {
  return {
    w: 288, h: 144, bulge: 1.5, lean: 0, crackColor: 'rgba(0,0,0,0)', crackWidth: 0, cracks: [],
    wobble: (x, y, st) => [0, smooth(st.d, 0.4, 1) * (Math.sin(x * 0.12) * 4 + Math.sin(x * 0.05 + 1) * 3) * (y > 40 ? 1 : 0.3)],
    draw: (p) => {
      const bar: Pt[] = [[-144, 0], [144, 0], [116, 144], [-116, 144]];
      const dense: Pt[] = [];
      for (let i = 0; i < 4; i++) {
        const a = bar[i], b = bar[(i + 1) % 4];
        for (let k = 0; k < 12; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / 12, a[1] + ((b[1] - a[1]) * k) / 12]);
      }
      p.poly(dense, { v: [[0, '#fff3b8'], [0.3, '#f6cd52'], [0.75, '#c9902a'], [1, '#8a5d17']] }, '#7a5112', 2);
      p.poly([[-116, 144], [116, 144], [104, 132], [-104, 132]], 'rgba(255,255,230,0.5)');
      p.poly(rrect(-64, 54, 128, 46, 6), 'rgba(140,95,20,0.35)');
      p.label('999.9', 0, 86, 22, '#7a5112', FONT.mono, 600);
      p.label('FINE GOLD', 0, 66, 12, '#7a5112', FONT.label, 700);
    },
  };
}

function meteor(): ItemDef {
  const r = rng(12);
  const outline: Pt[] = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const k = 1 + (r() - 0.5) * 0.22 + Math.sin(a * 3 + 1) * 0.06;
    outline.push([Math.cos(a) * 116 * k, 110 + Math.sin(a) * 106 * k]);
  }
  const specks: Pt[] = Array.from({ length: 26 }, () => [(r() - 0.5) * 170, 40 + r() * 150]);
  return {
    w: 236, h: 224, bulge: 0.3, lean: 0, crackColor: 'rgba(255,170,60,1)', crackGlow: 'rgba(255,90,10,0.9)', crackWidth: 3.2, cracks: makeCracks(13, 0, 110, 100, 92, 20),
    wobble: (_x, y, st) => [Math.sin(st.t * 90 + y * 0.1) * 3 * smooth(st.d, 0.8, 1) * st.strain, 0],
    draw: (p, st) => {
      p.poly(outline, { r: [[0, '#5a5048'], [0.55, '#2d2824'], [1, '#121010']] });
      for (const [x, y] of specks) p.poly(ellipse(x, y, 3 + (x % 3), 2.5, 8), 'rgba(190,170,140,0.5)');
      if (st.d > 0.05) p.poly(outline, `rgba(255,80,10,${0.18 * st.d})`);
    },
  };
}

function diamond(): ItemDef {
  const gem: Pt[] = [[0, 0], [108, 118], [80, 160], [-80, 160], [-108, 118]];
  return {
    w: 216, h: 192, bulge: 0.18, lean: 0, crackColor: 'rgba(240,252,255,0.95)', crackGlow: 'rgba(120,200,255,0.4)', crackWidth: 1.5, cracks: makeCracks(21, 0, 110, 80, 55, 13),
    draw: (p) => {
      const dense: Pt[] = [];
      for (let i = 0; i < gem.length; i++) {
        const a = gem[i], b = gem[(i + 1) % gem.length];
        for (let k = 0; k < 8; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / 8, a[1] + ((b[1] - a[1]) * k) / 8]);
      }
      p.poly(dense, { v: [[0, '#e8f7ff'], [0.4, '#9fd2f5'], [1, '#4f8fcf']] }, 'rgba(255,255,255,0.8)', 2);
      p.poly([[-80, 160], [80, 160], [108, 118], [-108, 118]], { h: [[0, '#d7efff'], [0.5, '#ffffff'], [1, '#a9d6f5']] }, 'rgba(255,255,255,0.7)', 1.5);
      for (const x of [-54, 0, 54]) p.line([[x * 0.9, 118], [0, 0]], 'rgba(255,255,255,0.55)', 1.5);
      p.line([[-40, 160], [-54, 118], [-27, 160], [0, 118], [27, 160], [54, 118], [40, 160]], 'rgba(255,255,255,0.6)', 1.5);
      p.poly(ellipse(-30, 140, 18, 6, 10), 'rgba(255,255,255,0.75)');
    },
  };
}

const FACTORY: Record<ObjectKind, () => ItemDef> = { can, duck, melon, clock, bowling, tv, piggy, engine, safe, gold, meteor, diamond };

export function makeItem(kind: ObjectKind): ItemDef {
  return FACTORY[kind]();
}

/** Draw an item standing on (x, baseY) at `scale`, deformed by state. */
export function drawItem(g: Ctx, item: ItemDef, x: number, baseY: number, st: WarpState, painter: Painter, golden = false, scale = 1) {
  g.save();
  g.translate(x, baseY);
  g.scale(scale, scale);
  painter.g = g;
  painter.ox = 0;
  painter.oy = 0;
  painter.H = item.h;
  painter.st = st;
  painter.bulge = item.bulge;
  painter.lean = item.lean;
  painter.golden = golden;
  painter.wobble = item.wobble ?? (() => [0, 0]);
  item.draw(painter, st);
  // cracks spread as damage grows
  if (item.cracks.length && st.d > 0) {
    for (const c of item.cracks) {
      const f = clamp((st.d - c.th) * 3, 0, 1);
      if (f <= 0) continue;
      const n = Math.max(2, Math.ceil(c.pts.length * f));
      const pts = c.pts.slice(0, n);
      if (item.crackGlow) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        painter.line(pts, item.crackGlow, item.crackWidth * 3.2);
        g.restore();
      }
      painter.line(pts, item.crackColor, item.crackWidth);
    }
  }
  g.restore();
}
