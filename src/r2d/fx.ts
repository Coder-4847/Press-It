// One-shot effects in design pixels: break bursts per object, dust, steam, the cash crate.
import type { ObjectKind } from '../config';
import type { Bits, Material } from './bits';
import { drawItem, type ItemDef, type Painter, type WarpState } from './items';
import { BED_Y, CX, VENTS } from './machine';
import { clamp, makeCanvas, panel, rr, text, vgrad, type Ctx } from './paint';

const R = Math.random;
const rnd = (a: number, b: number) => a + R() * (b - a);
const pick = <T>(a: T[]) => a[(R() * a.length) | 0];

type Pt = [number, number];

/** How each object's insides look and behave once it's open. */
interface Guts {
  mat: Material;
  /** colour of a freshly broken face */
  face: string;
  faceW: number;
  /** how hard it lets go, px/s sideways */
  energy: number;
  /** how much of that goes up instead of out */
  lift: number;
  juice?: string;
  hot?: number;
}

const GUTS: Record<ObjectKind, Guts> = {
  can: { mat: 'tin', face: '#cfd3d7', faceW: 3, energy: 200, lift: 0.3, juice: 'rgb(214,150,70)' },
  duck: { mat: 'rubber', face: '#e9a20a', faceW: 3, energy: 200, lift: 0.3 },
  melon: { mat: 'flesh', face: '#f6e3b8', faceW: 7, energy: 760, lift: 0.75, juice: 'rgb(240,86,92)' },
  clock: { mat: 'metal', face: '#9aa0a6', faceW: 3, energy: 380, lift: 0.8 },
  bowling: { mat: 'stone', face: '#5a60a8', faceW: 6, energy: 560, lift: 0.35 },
  tv: { mat: 'wood', face: '#94683e', faceW: 2.2, energy: 420, lift: 0.5 },
  piggy: { mat: 'ceramic', face: '#fff1ea', faceW: 6, energy: 400, lift: 0.35 },
  engine: { mat: 'metal', face: '#b9bfc5', faceW: 5, energy: 330, lift: 0.25, juice: 'rgb(28,22,18)' },
  safe: { mat: 'metal', face: '#9aa0a6', faceW: 3, energy: 260, lift: 0.3 },
  gold: { mat: 'gold', face: '#fff0b0', faceW: 5, energy: 170, lift: 0.1 },
  meteor: { mat: 'stone', face: '#ff8a2a', faceW: 5, energy: 620, lift: 0.5, hot: 1 },
  diamond: { mat: 'glass', face: '#ffffff', faceW: 2.5, energy: 900, lift: 0.8 },
};

const SPARKY: Partial<Record<ObjectKind, string>> = { clock: '#ffc46b', tv: '#9fd0ff', engine: '#ffb24a', meteor: '#ff7a2a', safe: '#ffd27a', diamond: '#dff4ff' };
export const juiceOf = (k: ObjectKind) => GUTS[k].juice;
export const materialOf = (k: ObjectKind) => GUTS[k].mat;

const RES = 1.5;

/** The object as it looks right now (squashed and bent), drawn once into its own canvas. */
function snapshot(item: ItemDef, st: WarpState, painter: Painter, golden: boolean, scale: number, cracks: boolean) {
  const ex = item.soft.extent();
  const w = 2 * Math.max(-ex.x0, ex.x1) * scale + 120;
  const h = ex.top * scale + 90;
  const c = makeCanvas(w * RES, h * RES);
  const g = c.getContext('2d')!;
  g.setTransform(RES, 0, 0, RES, (w / 2) * RES, (h - 20) * RES);
  drawItem(g, item, 0, 0, st, painter, golden, scale, cracks);
  return { c, w, h };
}

export interface BreakOpts {
  kind: ObjectKind;
  item: ItemDef;
  painter: Painter;
  /** height ratio at the moment it gave way */
  s: number;
  /** height it ends up at when flattened, local px (husks) */
  flat: number;
  scale: number;
  golden: boolean;
  time: number;
  /** crushes that stay in one piece */
  husk: boolean;
}

/** The object gives way. Pieces are cut from the object itself, along the cracks it already had. */
export function breakItem(bits: Bits, o: BreakOpts) {
  const st: WarpState = { d: 1, t: o.time, strain: 1 };
  const before = o.item.soft.extent().top;
  if (o.husk) o.item.soft.flatten(o.flat);
  if (o.husk) crumple(bits, o, st, before);
  else shatter(bits, o, st);
  loose(bits, o);
  const spark = SPARKY[o.kind];
  const topY = o.item.h * o.scale * o.s;
  if (spark) {
    const side = sideBias();
    for (let i = 0; i < 24; i++) bits.emit('spark', CX + rnd(-80, 80), BED_Y - topY * rnd(0.1, 0.9), side() * rnd(200, 1100), rnd(-520, 60), rnd(0.2, 0.6), rnd(2, 4), 1, spark, 1, 1500, 1.5);
  }
  dust(bits, o.husk ? 0.45 : 0.9);
}

/** Every break favours a random side, by a random amount. */
function sideBias() {
  const p = clamp(0.5 + (R() - 0.5) * 0.9, 0.12, 0.88);
  return () => (R() < p ? 1 : -1);
}

/** Metal and rubber: one flattened piece, lying there until the bed flips it into the hole. */
function crumple(bits: Bits, o: BreakOpts, st: WarpState, before: number) {
  const snap = snapshot(o.item, st, o.painter, o.golden, o.scale, true);
  const ex = o.item.soft.extent();
  const hh = (ex.top * o.scale) / 2;
  const hw = ((ex.x1 - ex.x0) * o.scale) / 2;
  // recentre the sprite on the husk
  const c = makeCanvas(snap.c.width, (hh * 2 + 40) * RES);
  c.getContext('2d')!.drawImage(snap.c, 0, c.height - snap.c.height);
  const rubber = o.kind === 'duck';
  bits.add({
    kind: 'sprite', mat: GUTS[o.kind].mat, x: CX, y: BED_Y - hh, hw, hh, rot: 0, w: 0, sprite: c, sscale: 1 / RES, front: false,
    soft: true, sq: Math.max(1, before / ex.top), held: true, sq0: rubber ? 1.9 : 1.08 + R() * 0.12, sqv: 0, kick: rubber ? 0.3 + R() * 0.08 : 0.28 + R() * 0.1,
  });
}

/** Brittle or juicy: comes apart into its own cells, squeezed out sideways from under the plate. */
function shatter(bits: Bits, o: BreakOpts, st: WarpState) {
  const G = GUTS[o.kind];
  const { item, painter, scale } = o;
  const snap = snapshot(item, st, painter, o.golden, scale, false);
  // painter still holds this object's state after the snapshot, so its warp maps cells to pixels
  const map = (p: Pt): Pt => {
    const [x, y] = painter.pt(p[0], p[1]);
    return [x * scale, y * scale];
  };
  const bias = sideBias();
  const halfW = (item.w * scale * 1.2) / 2;
  const energy = G.energy * rnd(0.75, 1.3);
  // one or two directions really blow out; the rest just slumps
  const hot1 = rnd(-1, 1), hot2 = rnd(-1, 1);
  for (const cell of item.cells) {
    const poly = cell.pts.map(map);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of poly) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const w = x1 - x0, h = y1 - y0;
    if (w < 3 || h < 3) continue;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const pad = 4;
    const c = makeCanvas((w + pad * 2) * RES, (h + pad * 2) * RES);
    const g = c.getContext('2d')!;
    g.setTransform(RES, 0, 0, RES, (pad - x0) * RES, (pad - y0) * RES);
    const path = () => {
      g.beginPath();
      poly.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
    };
    path();
    g.save();
    g.clip();
    const fleshy = o.kind === 'melon' && !o.golden && R() < 0.62;
    if (fleshy) fleshFace(g, x0, y0, w, h);
    else g.drawImage(snap.c, -snap.w / 2, -(snap.h - 20), snap.w, snap.h);
    // broken faces show the inside; original surface keeps its skin. Only where there is object.
    g.globalCompositeOperation = 'source-atop';
    g.lineJoin = 'round';
    g.lineCap = 'round';
    const edge = (rim: boolean, color: string, lw: number) => {
      g.strokeStyle = color;
      g.lineWidth = lw;
      g.beginPath();
      poly.forEach((p, i) => {
        if (cell.rim[i] !== rim) return;
        const q = poly[(i + 1) % poly.length];
        g.moveTo(p[0], p[1]);
        g.lineTo(q[0], q[1]);
      });
      g.stroke();
    };
    if (fleshy) {
      edge(true, '#f3efc9', 26);
      edge(true, '#3f7f2a', 15);
      edge(true, '#1f4a16', 5);
    } else {
      edge(false, o.golden ? '#fff0b0' : G.face, G.faceW * 2);
      edge(false, 'rgba(0,0,0,0.28)', 1.6);
    }
    // a little top light so slabs read as solid
    const lg = g.createLinearGradient(0, y0, 0, y1);
    lg.addColorStop(0, 'rgba(255,255,255,0.16)');
    lg.addColorStop(0.5, 'rgba(255,255,255,0)');
    lg.addColorStop(1, 'rgba(0,0,0,0.22)');
    g.fillStyle = lg;
    g.fillRect(x0, y0, w, h);
    g.restore();
    // some cells have nothing in them (gaps in the silhouette)
    const u = clamp(cx / halfW, -1, 1);
    const near = Math.max(Math.exp(-(((u - hot1) * 2.6) ** 2)), 0.7 * Math.exp(-(((u - hot2) * 2.6) ** 2)));
    const mass = clamp(Math.sqrt(w * h) / 60, 0.5, 1.8);
    const v = (energy * (0.25 + 1.05 * near + 0.35 * R())) / mass;
    const dir = Math.abs(u) > 0.18 ? Math.sign(u) : bias();
    const ang = R() * G.lift * (0.3 + near);
    bits.add({
      kind: 'sprite', mat: G.mat, x: CX + cx, y: BED_Y + cy, hw: w * 0.46, hh: h * 0.46, rot: 0, w: rnd(-5, 5) * near + dir * near * 5,
      vx: dir * Math.cos(ang) * v, vy: -Math.sin(ang) * v, sprite: c, sscale: 1 / RES, juice: G.juice, hot: G.hot ?? 0, color: item.tint,
    });
  }
  if (G.juice) gush(bits, G.juice, item, scale * o.s, energy, o.kind === 'melon' ? 1 : 0.35, hot1, hot2);
}

function fleshFace(g: Ctx, x: number, y: number, w: number, h: number) {
  const lg = g.createLinearGradient(x, y, x + w * 0.4, y + h);
  lg.addColorStop(0, '#ff6a6a');
  lg.addColorStop(0.5, '#e8343f');
  lg.addColorStop(1, '#c4202c');
  g.fillStyle = lg;
  g.fillRect(x, y, w, h);
  g.fillStyle = '#21140f';
  const n = Math.round((w * h) / 620);
  for (let i = 0; i < n; i++) {
    g.beginPath();
    g.ellipse(x + R() * w, y + R() * h, 2, 3.6, R() * 3, 0, 6.28);
    g.fill();
  }
  g.fillStyle = 'rgba(255,190,190,0.35)';
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.ellipse(x + R() * w, y + R() * h, 5 + R() * 8, 2, R() * 3, 0, 6.28);
    g.fill();
  }
}

/** Liquid under pressure: jets out along the same weak directions, hits the wall and runs. */
function gush(bits: Bits, color: string, item: ItemDef, k: number, energy: number, amount: number, a: number, b: number) {
  const h = item.h * k;
  const hw = item.w * 0.55;
  const n = Math.round(95 * amount);
  for (let i = 0; i < n; i++) {
    const u = clamp((R() < 0.6 ? a : b) + rnd(-0.35, 0.35), -1, 1);
    const jet = R() < 0.55;
    const ang = jet ? u * 1.35 + rnd(-0.12, 0.12) : rnd(-1.5, 1.5);
    const v = energy * (jet ? rnd(0.9, 2.1) : rnd(0.2, 1));
    bits.emit('drop', CX + u * hw, BED_Y - h * rnd(0.2, 0.9), Math.sin(ang) * v, -Math.cos(ang) * v * 0.8, rnd(0.9, 1.6), rnd(3, jet ? 11 : 15), rnd(2, 5), color, 0.95, 2100, 0.5, R() < 0.5 ? rnd(0.06, 0.42) : 0);
  }
  for (let i = 0; i < 9 * amount; i++) bits.stainPlate(CX + rnd(-hw, hw), rnd(4, 10), color);
  // a wet mist hangs for a moment
  for (let i = 0; i < 8 * amount; i++) bits.emit('smoke', CX + rnd(-hw, hw), BED_Y - h * R(), rnd(-240, 240), rnd(-160, 0), rnd(0.35, 0.8), 20, 90, color, 0.22, 60, 2.5);
}

/** Loose parts that were inside: seeds, gears, coins, bills. Amounts differ every time. */
function loose(bits: Bits, o: BreakOpts) {
  const h = o.item.h * o.scale * o.s;
  const side = sideBias();
  const some = (lo: number, hi: number, f: () => void) => {
    const n = Math.round(rnd(lo, hi));
    for (let i = 0; i < n; i++) f();
  };
  const at = (w = 110): [number, number] => [CX + rnd(-w, w), BED_Y - h * rnd(0.15, 0.85)];
  const out = (v: number, lift: number): [number, number] => {
    const k = v * (0.2 + R() * R() * 1.3);
    return [side() * k, -k * lift * R()];
  };
  switch (o.kind) {
    case 'melon':
      some(18, 34, () => bits.spawn('seed', 'flesh', ...at(140), ...out(900, 0.9), rnd(7, 10), pick(['#1a1410', '#2a1d14'])));
      some(5, 12, () => bits.spawn('chunk', 'flesh', ...at(140), ...out(800, 0.9), rnd(12, 24), pick(['#e8343f', '#f04a52', '#d42a34']), 'rgba(120,10,20,0.4)'));
      break;
    case 'clock':
      some(5, 10, () => bits.spawn('gear', 'metal', ...at(90), ...out(620, 1), rnd(14, 26), pick(['#c8a24a', '#b08a3a', '#d7dbe0'])));
      some(1, 3, () => bits.spawn('spring', 'metal', ...at(60), ...out(700, 2), rnd(18, 28), '#d7dbe0'));
      some(12, 20, () => bits.spawn('glass', 'glass', ...at(90), ...out(700, 0.9), rnd(7, 17), '#dfeaf2', '#ffffff'));
      break;
    case 'tv':
      some(18, 30, () => bits.spawn('glass', 'glass', ...at(90), ...out(560, 0.7), rnd(7, 20), pick(['#dfeaf2', '#9fb7c4']), '#ffffff'));
      some(2, 5, () => bits.spawn('gear', 'metal', ...at(90), ...out(420, 0.7), rnd(10, 15), '#7d858c'));
      some(5, 10, () => bits.spawn('shard', 'wood', ...at(130), ...out(620, 0.7), rnd(12, 26), pick(['#8a6038', '#6e4a2a']), '#2a1c12'));
      break;
    case 'piggy':
      // the coins pour out rather than fly
      some(26, 44, () => bits.spawn('coin', 'coin', ...at(80), ...out(330, 0.9), rnd(13, 18), pick(['#ffc233', '#e0a82a', '#ffd966']), '#8a5d17'));
      some(8, 14, () => bits.spawn('shard', 'ceramic', ...at(120), ...out(520, 0.6), rnd(7, 15), pick(['#f2a3b6', '#ffd0dc']), '#a6546a'));
      break;
    case 'engine':
      some(6, 12, () => bits.spawn('bolt', 'metal', ...at(120), ...out(620, 0.9), rnd(16, 24), '#cfd3d8'));
      some(2, 5, () => bits.spawn('gear', 'metal', ...at(90), ...out(420, 0.7), rnd(16, 26), '#9aa0a6'));
      break;
    case 'safe':
      some(20, 34, () => bits.spawn('bill', 'paper', ...at(120), ...out(1300, 1.6), rnd(24, 32), pick(['#6fa06a', '#86b27c', '#5c8f58', '#9cc08f']), '#2f4f2c', true));
      some(2, 5, () => bits.spawn('bolt', 'metal', ...at(100), ...out(620, 0.8), rnd(16, 22), '#d7dbe0'));
      break;
    case 'bowling':
    case 'meteor':
      some(10, 20, () => bits.spawn('chunk', 'stone', ...at(100), ...out(760, 0.8), rnd(6, 16), o.item.tint, 'rgba(0,0,0,0.4)'));
      break;
    case 'diamond':
      some(18, 26, () => bits.spawn('glass', 'glass', ...at(100), ...out(1200, 1.2), rnd(6, 18), pick(['#e8f6ff', '#bfe6ff', '#ffffff']), '#ffffff'));
      break;
    case 'gold':
      some(14, 26, () => bits.spawn('shard', 'coin', ...at(130), ...out(620, 0.8), rnd(5, 13), pick(['#ffd75a', '#fff0b0', '#e0a82a']), '#8a5d17'));
      break;
    default:
      break;
  }
}

/**
 * Called every step while something is being squeezed. What leaks, and from where, comes from the
 * object's own seed, so each one fails in its own way.
 */
export function leak(bits: Bits, kind: ObjectKind, item: ItemDef, top: number, damage: number, strain: number, dt: number) {
  const a = ((item.seed * 0.618034) % 1 + 1) % 1, b = ((item.seed * 0.414214) % 1 + 1) % 1;
  const on = (perSec: number) => R() < perSec * dt;
  const side = a < 0.5 ? -1 : 1;
  const w = item.w * 0.5;
  switch (kind) {
    case 'can': {
      // a seam lets go at some point and the fizz jets out of it until it's empty
      const from = 0.12 + b * 0.35;
      const p = damage < from ? 0 : Math.max(0, 1 - (damage - from) / 0.5);
      if (p <= 0) break;
      const n = 260 * p * dt;
      for (let i = 0; i < n || (i < 1 && R() < n); i++) {
        const an = side * (1.15 + (b - 0.5) * 0.9) + rnd(-0.13, 0.13);
        const v = rnd(500, 1050) * (0.45 + 0.55 * p);
        const foam = R() < 0.45;
        bits.emit(foam ? 'bubble' : 'drop', CX + side * w * 0.9, BED_Y - top * (0.35 + 0.5 * a), Math.sin(an) * v, -Math.cos(an) * v, rnd(0.5, 1), foam ? rnd(4, 9) : rnd(3, 7), foam ? 2 : 3, foam ? 'rgb(255,240,214)' : GUTS.can.juice!, 0.9, 1900, 0.8, !foam && R() < 0.07 ? rnd(0.1, 0.4) : 0);
      }
      break;
    }
    case 'duck':
      if (on(14 * strain)) bits.emit('smoke', CX + side * w, BED_Y - 12, side * rnd(160, 380), rnd(-30, 10), 0.4, 8, 34, 'rgb(240,240,235)', 0.35, 0, 3);
      break;
    case 'melon': {
      const wet = clamp((damage - 0.12) / 0.6, 0, 1);
      if (on(70 * wet)) {
        const x = (R() < 0.6 ? side * (0.3 + b * 0.6) : rnd(-0.9, 0.9)) * w;
        const spurt = R() < 0.35 * wet;
        bits.emit('drop', CX + x, BED_Y - top * rnd(0.25, 0.85), Math.sign(x) * (spurt ? rnd(260, 760) : rnd(10, 90)), spurt ? rnd(-420, -60) : rnd(-30, 30), 1.1, rnd(3, spurt ? 9 : 6), 3, GUTS.melon.juice!, 0.95, 2100, 0.3, spurt && R() < 0.5 ? rnd(0.1, 0.35) : 0);
      }
      break;
    }
    case 'engine':
      if (on(46 * damage)) bits.emit('drop', CX + (b * 2 - 1) * w * 0.7 + rnd(-8, 8), BED_Y - top * 0.3, rnd(-120, 120), rnd(-120, 20), 1, rnd(4, 9), 3, GUTS.engine.juice!, 0.95, 2100, 0.2, R() < 0.12 ? 0.2 : 0);
      if (on(2.2 * damage * strain)) bits.spawn('bolt', 'metal', CX + rnd(-w, w), BED_Y - top, rnd(-420, 420), rnd(-900, -400), rnd(15, 20), '#cfd3d8', 'rgba(0,0,0,0.35)', true);
      break;
    case 'tv':
      if (on(26 * damage * strain)) bits.emit('spark', CX - 14 + rnd(-70, 70), BED_Y - top * rnd(0.3, 0.8), rnd(-420, 420), rnd(-420, 60), rnd(0.15, 0.4), 2.5, 1, '#9fd0ff', 1, 1500, 1);
      break;
    case 'clock':
      if (on(1.6 * damage * strain)) bits.spawn(R() < 0.4 ? 'spring' : 'gear', 'metal', CX + rnd(-60, 60), BED_Y - top * 0.7, rnd(-520, 520), rnd(-760, -300), rnd(13, 20), pick(['#c8a24a', '#d7dbe0']), 'rgba(0,0,0,0.35)', true);
      break;
    case 'meteor':
      if (on(40 * damage)) bits.emit('spark', CX + rnd(-w, w) * 0.8, BED_Y - top * rnd(0.1, 0.95), rnd(-160, 160), rnd(-240, -20), rnd(0.4, 1), rnd(2, 4), 1, '#ff8a2a', 0.9, -60, 0.6);
      break;
    case 'bowling':
    case 'piggy':
    case 'safe':
      if (on(16 * damage * strain)) bits.emit('smoke', CX + rnd(-w, w), BED_Y - top * rnd(0.4, 1), rnd(-70, 70), rnd(-20, 40), 0.7, 5, 22, 'rgb(215,208,196)', 0.4, 60, 1.5);
      break;
    default:
      break;
  }
}

/** One sudden give: a crunch of dust, chips and whatever is inside, stronger for bigger drops. */
export function crunch(bits: Bits, kind: ObjectKind, item: ItemDef, top: number, k: number) {
  const g = GUTS[kind];
  const side = sideBias();
  const w = item.w * 0.5;
  const n = Math.round((3 + 5 * k) * rnd(0.6, 1.4));
  for (let i = 0; i < n; i++) {
    const s = side();
    const x = CX + s * w * rnd(0.6, 1), y = BED_Y - top * rnd(0.15, 0.95);
    if (g.juice && kind !== 'can') bits.emit('drop', x, y, s * rnd(120, 720), rnd(-420, 40), rnd(0.6, 1.1), rnd(3, 10), 3, g.juice, 0.95, 2100, 0.4, R() < 0.35 ? rnd(0.08, 0.3) : 0);
    else if (g.mat === 'glass' || kind === 'tv') bits.emit('shard', x, y, s * rnd(100, 600), rnd(-380, 60), 0.35, 2.4, 1, '#eaf6ff', 0.8, 1500, 0.4);
    else if (kind !== 'can' && kind !== 'duck' && R() < 0.55) bits.spawn('shard', g.mat, x, y, s * rnd(80, 480), rnd(-320, 40), rnd(5, 12), item.tint, 'rgba(0,0,0,0.35)');
    bits.emit('smoke', x, BED_Y - rnd(2, 14), s * rnd(60, 260), rnd(-40, 0), rnd(0.35, 0.7), 8, 34, 'rgb(205,198,182)', 0.3, -10, 3);
  }
}

/** Golden objects throw coins on top of whatever else happens. */
export function goldenBurst(bits: Bits, topY: number) {
  const cy = BED_Y - topY * 0.6;
  for (let i = 0; i < 30; i++) bits.spawn('coin', 'coin', CX + rnd(-160, 160), cy, rnd(-800, 800), rnd(-1000, -200), rnd(13, 19), pick(['#ffc233', '#fff0b0']), '#8a5d17', true);
  for (let i = 0; i < 40; i++) bits.emit('spark', CX + rnd(-80, 80), cy, rnd(-1000, 1000), rnd(-1100, 0), rnd(0.4, 0.9), rnd(2, 5), 1, '#ffd75a', 1, 900, 1);
}

/** Puff of dust along the bed when the plate lands or something breaks. */
export function dust(bits: Bits, k: number) {
  const n = Math.round(6 + 14 * k);
  for (let i = 0; i < n; i++) {
    const side = R() < 0.5 ? -1 : 1;
    bits.emit('smoke', CX + side * rnd(60, 260), BED_Y - rnd(0, 16), side * rnd(80, 320) * k, rnd(-80, -20), rnd(0.6, 1.2), rnd(14, 24), rnd(50, 90), 'rgb(200,190,170)', 0.3, -20, 2.2);
  }
}

export function steam(bits: Bits, n = 1, cold = false) {
  for (let i = 0; i < n; i++) {
    const [vx, vy] = VENTS[R() < 0.5 ? 0 : 1];
    const dir = vx < CX ? -1 : 1;
    bits.emit('smoke', vx, vy + rnd(-10, 10), dir * rnd(60, 220), rnd(-120, -40), rnd(0.9, 1.8), rnd(10, 18), rnd(60, 120), cold ? 'rgb(190,225,255)' : 'rgb(235,235,235)', cold ? 0.32 : 0.34, -60, 1.4);
  }
}

export function cashBurst(bits: Bits, x: number, y: number) {
  for (let i = 0; i < 24; i++) bits.spawn('bill', 'paper', x + rnd(-30, 30), y, rnd(-700, 700), rnd(-1500, -600), rnd(24, 32), pick(['#6fa06a', '#86b27c', '#5c8f58']), '#2f4f2c', true);
  for (let i = 0; i < 18; i++) bits.spawn('coin', 'coin', x + rnd(-30, 30), y, rnd(-500, 500), rnd(-1000, -400), rnd(13, 17), '#ffc233', '#8a5d17', true);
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
