// The press itself, drawn flat and illustrated. Every upgrade shows up somewhere on it.
import { CONFIG, FINISHES } from '../config';
import type { Levels } from '../game/upgrades';
import { C, FONT, clamp, mix, panel, rr, screw, shade, tape, text, vgrad, hgrad, type Ctx } from './paint';
import type { Geometry } from './bits';

export const U = 100;
export const CX = 700;
export const BED_Y = 760;
const HOUSE = { x: 370, y: 30, w: 660, h: 176 };
const POST = { l: 404, r: 952, w: 44 };
const PLATE = { x0: 452, x1: 948 };
const BASE = { x: 396, y: 806, w: 608 };
export const GAUGE = { x: 942, y: 118, r: 62 };
/** Pivot of the pull lever mounted on the wall beside the press. */
export const LEVER = { x: 1046, y: 566, len: 124 };
/** Foot of the big floor lever phones get in the foreground, where a thumb can reach it. */
export const FLOOR_LEVER = { x: 1010, y: 1090, len: 300 };

export const GEO: Geometry = {
  bedX0: 380, bedX1: 1020, bedY: BED_Y,
  trapX0: 532, trapX1: 868,
  binX0: 470, binX1: 930, binTop: 838, binBottom: 946,
  floorY: 968,
};

/** Where steam comes out (vent slots on both sides of the housing). */
export const VENTS: [number, number][] = [[HOUSE.x + 6, 160], [HOUSE.x + HOUSE.w - 6, 160]];

export interface MachineState {
  plateY: number;
  plateVel: number;
  heat: number;
  locked: boolean;
  levels: Levels;
  prestige: number;
  time: number;
  pressAmount: number;
  /** lever travel 0..1 with a little spring in it */
  lever: number;
  /** 0..1: draws the eye to the lever (tutorial) */
  leverGlow: number;
  auto: boolean;
  binFill: number;
  trap: number;
  beltOffset: number;
  ready: boolean;
  stamp: number;
  binShake: number;
  dim: number;
  fx: { overdrive: boolean; coolant: boolean; nitro: boolean; goldrush: boolean };
}

export const plateBottom = (plateY: number) => BED_Y - plateY * U;

function housingColors(prestige: number) {
  if (prestige <= 0) return { base: C.cream, hi: C.creamHi, lo: C.creamLo, ink: '#2b2a26' };
  const f = FINISHES[prestige % FINISHES.length];
  const hex = '#' + f.color.toString(16).padStart(6, '0');
  const dark = parseInt(hex.slice(1, 3), 16) * 0.3 + parseInt(hex.slice(3, 5), 16) * 0.59 + parseInt(hex.slice(5, 7), 16) * 0.11 < 110;
  return { base: hex, hi: shade(hex, 0.25), lo: shade(hex, -0.25), ink: dark ? '#efe6cf' : '#2b2a26' };
}

// ---------------------------------------------------------------- static-ish pieces
export function drawConveyor(g: Ctx, offset: number, x0: number) {
  const y = BED_Y, x1 = BASE.x - 4;
  // legs + frame
  g.fillStyle = '#2b2f33';
  for (let x = x1 - 60; x > x0 - 80; x -= 230) {
    g.fillRect(x - 6, y + 30, 12, GEO.floorY - y - 30);
    g.fillRect(x - 22, GEO.floorY - 8, 44, 8);
  }
  g.fillStyle = vgrad(g, y + 22, y + 44, [[0, '#4a5056'], [1, '#2a2e32']]);
  g.fillRect(x0 - 100, y + 22, x1 - x0 + 100, 20);
  // belt
  g.fillStyle = vgrad(g, y, y + 24, [[0, '#2a2a2a'], [0.2, '#3a3a38'], [1, '#141414']]);
  g.fillRect(x0 - 100, y, x1 - x0 + 100, 24);
  g.save();
  g.beginPath();
  g.rect(x0 - 100, y, x1 - x0 + 100, 24);
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.07)';
  const step = 44;
  const o = ((offset % step) + step) % step;
  for (let x = x0 - 140 + o; x < x1; x += step) {
    g.beginPath();
    g.moveTo(x, y + 4);
    g.lineTo(x + 14, y + 12);
    g.lineTo(x, y + 20);
    g.lineTo(x + 8, y + 20);
    g.lineTo(x + 22, y + 12);
    g.lineTo(x + 8, y + 4);
    g.fill();
  }
  g.restore();
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.fillRect(x0 - 100, y, x1 - x0 + 100, 2);
  // end roller
  g.beginPath();
  g.arc(x1 - 2, y + 12, 13, 0, Math.PI * 2);
  g.fillStyle = vgrad(g, y, y + 24, [[0, '#cfd3d7'], [1, '#5b6167']]);
  g.fill();
  g.fillStyle = C.orange;
  for (let x = x1 - 260; x > x0 - 100; x -= 260) {
    g.fillRect(x, y + 26, 28, 12);
  }
}

/** The wall hatch the objects come through, behind the conveyor. */
export function drawHatch(g: Ctx) {
  const x = 6, y = 548, w = 170, h = BED_Y - 548;
  panel(g, x - 16, y - 18, w + 32, h + 18, { base: '#2a2f2c', hi: '#3a413d', lo: '#1e2321', r: 4, shadow: 14 });
  g.fillStyle = vgrad(g, y, y + h, [[0, '#050606'], [1, '#121413']]);
  g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(255,255,255,0.04)';
  g.fillRect(x + 24, y + 30, w - 48, h - 30);
  g.fillStyle = '#080909';
  g.fillRect(x + 40, y + 50, w - 80, h - 50);
  // hazard header
  g.save();
  g.beginPath();
  g.rect(x - 16, y - 18, w + 32, 16);
  g.clip();
  g.fillStyle = '#e3b22b';
  g.fillRect(x - 16, y - 18, w + 32, 16);
  g.fillStyle = '#1a1a1a';
  for (let k = x - 40; k < x + w + 40; k += 22) {
    g.beginPath();
    g.moveTo(k, y - 2);
    g.lineTo(k + 11, y - 18);
    g.lineTo(k + 22, y - 18);
    g.lineTo(k + 11, y - 2);
    g.fill();
  }
  g.restore();
  tape(g, 'INTAKE', x + w / 2, y - 10, { size: 16, anchor: 'center', rot: -0.02 });
}

/** Clear PVC strip curtain over the hatch, pushed aside by whatever is coming through. */
export function drawCurtain(g: Ctx, objX: number, objW: number, objH: number, time: number) {
  const x = 6, y = 548, w = 170, h = BED_Y - 548;
  const n = 6;
  const sw = w / n;
  for (let i = 0; i < n; i++) {
    const sx = x + i * sw + sw / 2;
    const dx = sx - objX;
    const inside = Math.abs(dx) < objW / 2 + 10;
    const push = inside ? Math.sign(dx || 1) * (objW / 2 + 12 - Math.abs(dx)) : 0;
    const sway = Math.sin(time * 2 + i) * 1.2;
    const bendY = inside ? Math.max(y + 10, BED_Y - objH - 10) : y + h;
    g.beginPath();
    g.moveTo(sx - sw / 2 + 3, y);
    g.lineTo(sx + sw / 2 - 3, y);
    g.lineTo(sx + sw / 2 - 3 + push * 0.2, bendY);
    g.lineTo(sx + sw / 2 - 3 + push + sway, y + h);
    g.lineTo(sx - sw / 2 + 3 + push + sway, y + h);
    g.lineTo(sx - sw / 2 + 3 + push * 0.2, bendY);
    g.closePath();
    g.fillStyle = 'rgba(170,200,195,0.10)';
    g.fill();
    g.strokeStyle = 'rgba(225,245,240,0.22)';
    g.lineWidth = 1.2;
    g.stroke();
    // a soft highlight down each strip
    g.strokeStyle = 'rgba(255,255,255,0.10)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(sx - sw / 4, y + 8);
    g.lineTo(sx - sw / 4 + push * 0.6 + sway, y + h - 8);
    g.stroke();
  }
  g.fillStyle = '#3a3f44';
  g.fillRect(x - 4, y - 2, w + 8, 8);
}

// ---------------------------------------------------------------- the machine, back layer (behind the object)
const barrelW = (L: Levels) => 66 + Math.min(25, L.force) * 1.7;
const BARREL_BOT = HOUSE.y + HOUSE.h + 62;

/** Everything on the machine that only changes when an upgrade or the finish changes (cached). */
export function drawMachineStatic(g: Ctx, L: Levels, prestige: number) {
  const col = housingColors(prestige);
  // uprights
  for (const x of [POST.l, POST.r]) {
    panel(g, x, HOUSE.y + HOUSE.h - 10, POST.w, BED_Y - HOUSE.y - HOUSE.h + 10, { base: col.base, hi: col.hi, lo: col.lo, r: 4, shadow: 18 });
    g.fillStyle = 'rgba(0,0,0,0.14)';
    g.fillRect(x + POST.w - 10, HOUSE.y + HOUSE.h, 8, BED_Y - HOUSE.y - HOUSE.h);
    g.fillStyle = hgrad(g, x + 14, x + 30, [[0, '#6c7278'], [0.5, '#d4d9dd'], [1, '#6c7278']]);
    g.fillRect(x + 15, HOUSE.y + HOUSE.h + 8, 14, BED_Y - HOUSE.y - HOUSE.h - 20);
    for (let y = HOUSE.y + HOUSE.h + 30; y < BED_Y - 20; y += 130) screw(g, x + 22, y, 4.5);
  }
  // hydraulic cylinders: bigger with force
  const bw = barrelW(L);
  for (const cx of [CX - 150, CX + 150]) {
    const bx = cx - bw / 2;
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.4)';
    g.shadowBlur = 14;
    g.shadowOffsetY = 5;
    g.fillStyle = hgrad(g, bx, bx + bw, [[0, '#3c4247'], [0.3, '#8d959c'], [0.5, '#6b7279'], [1, '#2c3135']]);
    rr(g, bx, HOUSE.y + HOUSE.h - 6, bw, BARREL_BOT - HOUSE.y - HOUSE.h + 6, 6);
    g.fill();
    g.restore();
    g.fillStyle = hgrad(g, bx - 6, bx + bw + 6, [[0, '#2a2e32'], [0.35, '#a5acb2'], [1, '#2a2e32']]);
    rr(g, bx - 6, BARREL_BOT - 14, bw + 12, 14, 4);
    g.fill();
    rr(g, bx - 4, HOUSE.y + HOUSE.h + 8, bw + 8, 10, 3);
    g.fill();
    if (L.cooling >= 7) frost(g, bx, bw);
  }
  // hoses, one more every few force levels
  const hoses = 1 + Math.floor(Math.min(25, L.force) / 6);
  g.lineCap = 'round';
  for (let i = 0; i < hoses; i++) {
    for (const side of [-1, 1]) {
      const cx = CX + side * 150;
      const sx = CX + side * (40 + i * 18);
      const ex = cx - side * (bw / 2 - 6 - i * 6);
      g.strokeStyle = '#151618';
      g.lineWidth = 9;
      g.beginPath();
      g.moveTo(sx, HOUSE.y + HOUSE.h - 2);
      g.bezierCurveTo(sx, HOUSE.y + HOUSE.h + 50 + i * 8, ex, HOUSE.y + HOUSE.h + 40, ex, BARREL_BOT - 24 - i * 4);
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.12)';
      g.lineWidth = 2;
      g.stroke();
    }
  }
  // housing (the crown)
  panel(g, HOUSE.x, HOUSE.y, HOUSE.w, HOUSE.h, { base: col.base, hi: col.hi, lo: col.lo, r: 14, shadow: 30 });
  for (const vx of [HOUSE.x + 22, HOUSE.x + HOUSE.w - 60]) {
    for (let i = 0; i < 6; i++) {
      g.fillStyle = 'rgba(0,0,0,0.45)';
      rr(g, vx, HOUSE.y + 112 + i * 9, 38, 5, 2.5);
      g.fill();
    }
  }
  for (const [sx, sy] of [[HOUSE.x + 16, HOUSE.y + 16], [HOUSE.x + HOUSE.w - 16, HOUSE.y + 16], [HOUSE.x + 16, HOUSE.y + HOUSE.h - 16], [HOUSE.x + HOUSE.w - 16, HOUSE.y + HOUSE.h - 16]]) screw(g, sx, sy, 5.5, sx * 0.1);
  // nameplate
  const nx = CX - 196, ny = HOUSE.y + 26;
  panel(g, nx - 6, ny - 6, 332, 70, { base: '#c7ccd1', hi: '#eef1f3', lo: '#8d949a', r: 6, shadow: 6 });
  g.fillStyle = vgrad(g, ny, ny + 58, [[0, '#2b2d2f'], [1, '#151617']]);
  rr(g, nx, ny, 320, 58, 4);
  g.fill();
  text(g, 'PRESSMASTER', nx + 16, ny + 42, { size: 40, color: C.paper, weight: 700, spacing: 2 });
  g.beginPath();
  g.arc(nx + 286, ny + 29, 24, 0, Math.PI * 2);
  g.fillStyle = vgrad(g, ny + 5, ny + 53, [[0, C.redHi], [1, '#8f2219']]);
  g.fill();
  g.strokeStyle = '#e9d9a6';
  g.lineWidth = 2;
  g.stroke();
  text(g, prestige > 0 ? `P${prestige}` : '400', nx + 286, ny + 36, { size: 19, color: '#fff6ea', weight: 800, align: 'center' });
  // light sockets + labels
  LIGHTS.forEach((name, i) => {
    const [lx, ly] = lightPos(i);
    g.beginPath();
    g.arc(lx, ly, 11, 0, Math.PI * 2);
    g.fillStyle = '#2a2b2c';
    g.fill();
    text(g, name, lx, ly + 28, { size: 13, color: col.ink, weight: 700, align: 'center', spacing: 1 });
  });
  // gauge bezel
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 10;
  g.shadowOffsetY = 3;
  g.beginPath();
  g.arc(GAUGE.x, GAUGE.y, GAUGE.r + 8, 0, Math.PI * 2);
  g.fillStyle = vgrad(g, GAUGE.y - GAUGE.r, GAUGE.y + GAUGE.r, [[0, '#e8ebee'], [1, '#7b8288']]);
  g.fill();
  g.restore();
  // fan housings
  if (L.cooling > 0) {
    for (const f of fanLayout(L.cooling)) {
      panel(g, f.cx - f.size - 8, f.cy - f.size - 8, f.size * 2 + 16, f.size * 2 + 16, { base: '#3a4045', hi: '#545b61', lo: '#25292c', r: 10, shadow: 14 });
      g.fillStyle = '#2a2f33';
      g.fillRect(f.cx + f.size + 8, f.cy - 12, HOUSE.x - (f.cx + f.size + 8) + 4, 24);
    }
  }
  drawBase(g, L, col);
  // lever: a cast plate bolted to the wall, with a conduit running back to the machine
  g.strokeStyle = '#23272a';
  g.lineWidth = 11;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(POST.r + POST.w - 4, LEVER.y + 58);
  g.lineTo(LEVER.x, LEVER.y + 58);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.14)';
  g.lineWidth = 2;
  g.stroke();
  panel(g, LEVER.x - 30, LEVER.y - 78, 60, 160, { base: '#3f464b', hi: '#666e75', lo: '#25292c', r: 7, shadow: 14 });
  for (const [sx, sy] of [[-20, -68], [20, -68], [-20, 72], [20, 72]]) screw(g, LEVER.x + sx, LEVER.y + sy, 4, sx + sy);
  // travel scale: up is open, down is crush
  g.strokeStyle = 'rgba(255,255,255,0.22)';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(LEVER.x, LEVER.y, 44, LEVER_UP, LEVER_DOWN);
  g.stroke();
  g.strokeStyle = C.red;
  g.beginPath();
  g.arc(LEVER.x, LEVER.y, 44, LEVER_DOWN - 0.35, LEVER_DOWN);
  g.stroke();
  tape(g, 'PRESS', LEVER.x, LEVER.y + 54, { size: 15, anchor: 'center', rot: -0.03 });
  if (L.auto > 0) panel(g, 1070, GEO.floorY - 34, 80, 34, { base: '#3a4045', hi: '#5a6167', lo: '#25292c', r: 6, shadow: 14 });
  if (L.appraiser > 0) panel(g, POST.r + POST.w - 6, 452, 30, 36, { base: '#3a4045', hi: '#545b61', lo: '#25292c', r: 4, shadow: 8 });
}

const LEVER_UP = -1.02;
const LEVER_DOWN = 0.42;
const LIGHTS = ['POWER', 'HOT', 'LOCK', 'AUTO'];
const lightPos = (i: number): [number, number] => [CX - 236 + i * 92, HOUSE.y + 126];

function fanLayout(L: number) {
  const fans = L >= 4 ? 2 : 1;
  const size = 40 + Math.min(3, L) * 5 + (L >= 4 ? 2 : 0);
  return Array.from({ length: fans }, (_, i) => ({ cx: HOUSE.x - size - 12, cy: HOUSE.y + 64 + i * (size * 2 + 18), size }));
}

function frost(g: Ctx, bx: number, bw: number) {
  g.fillStyle = 'rgba(220,240,255,0.55)';
  for (let i = 0; i < 9; i++) {
    const fx = bx + 4 + ((i * 37) % (bw - 8));
    g.beginPath();
    g.moveTo(fx, BARREL_BOT - 14);
    g.lineTo(fx + 4, BARREL_BOT - 2 + (i % 3) * 4);
    g.lineTo(fx + 8, BARREL_BOT - 14);
    g.fill();
  }
  g.fillStyle = 'rgba(230,245,255,0.35)';
  g.fillRect(bx, HOUSE.y + HOUSE.h + 18, bw, 6);
}

/** Per-frame parts behind the object: rods, lights, the heat dial, fans. */
export function drawMachineLive(g: Ctx, s: MachineState) {
  const L = s.levels;
  const heat01 = s.heat / 100;
  const pb = plateBottom(s.plateY);
  const bw = barrelW(L);
  const rodW = bw * 0.42;
  const chrome = L.speed >= 1;
  for (const cx of [CX - 150, CX + 150]) {
    const rodTop = BARREL_BOT, rodBot = pb - CONFIG.press.plateThickness * U + 4;
    if (rodBot > rodTop) {
      g.fillStyle = chrome
        ? hgrad(g, cx - rodW / 2, cx + rodW / 2, [[0, '#7d848b'], [0.3, '#ffffff'], [0.45, '#d9dee2'], [1, '#6a7178']])
        : hgrad(g, cx - rodW / 2, cx + rodW / 2, [[0, '#6c7177'], [0.35, '#c2c6ca'], [1, '#5c6167']]);
      g.fillRect(cx - rodW / 2, rodTop, rodW, rodBot - rodTop);
      if (heat01 > 0.5) {
        g.fillStyle = `rgba(255,130,50,${(heat01 - 0.5) * 0.3})`;
        g.fillRect(cx - rodW / 2, rodTop, rodW, rodBot - rodTop);
      }
    }
    const bx = cx - bw / 2;
    if (s.fx.coolant && L.cooling < 7) frost(g, bx, bw);
    if (heat01 > 0.45) {
      g.fillStyle = `rgba(255,120,50,${(heat01 - 0.45) * 0.3})`;
      rr(g, bx, HOUSE.y + HOUSE.h, bw, BARREL_BOT - HOUSE.y - HOUSE.h - 14, 6);
      g.fill();
    }
  }
  const lit = [true, s.heat >= CONFIG.heat.warnAt, s.locked && Math.sin(s.time * 10) > -0.2, s.auto];
  const cols = [C.green, C.amber, '#ff4a36', '#6cc6ff'];
  lit.forEach((on, i) => {
    const [lx, ly] = lightPos(i);
    const colr = cols[i];
    g.beginPath();
    g.arc(lx, ly, 8, 0, Math.PI * 2);
    g.fillStyle = on ? colr : mix(colr, '#202020', 0.75);
    g.fill();
    if (on) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const gr = g.createRadialGradient(lx, ly, 1, lx, ly, 26);
      gr.addColorStop(0, colr + '99');
      gr.addColorStop(1, colr + '00');
      g.fillStyle = gr;
      g.fillRect(lx - 26, ly - 26, 52, 52);
      g.restore();
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.beginPath();
      g.arc(lx - 2.5, ly - 3, 2.5, 0, Math.PI * 2);
      g.fill();
    }
  });
  drawGauge(g, s);
  if (L.cooling > 0) drawFans(g, s);
}

function drawGauge(g: Ctx, s: MachineState) {
  const { x, y, r } = GAUGE;
  const a = (v: number) => Math.PI * 0.75 + Math.PI * 1.5 * (v / 100);
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = '#f4efe2';
  g.fill();
  // coloured bands
  const band = (v0: number, v1: number, c: string) => {
    g.beginPath();
    g.arc(x, y, r - 10, a(v0), a(v1));
    g.strokeStyle = c;
    g.lineWidth = 9;
    g.stroke();
  };
  band(0, CONFIG.heat.warnAt, '#5aa04a');
  band(CONFIG.heat.warnAt, CONFIG.heat.riskZone, '#e2b33a');
  band(CONFIG.heat.riskZone, 100, '#c8362b');
  for (let v = 0; v <= 100; v += 5) {
    const an = a(v);
    const long = v % 25 === 0;
    g.strokeStyle = '#222';
    g.lineWidth = long ? 2.2 : 1;
    g.beginPath();
    g.moveTo(x + Math.cos(an) * (r - (long ? 26 : 20)), y + Math.sin(an) * (r - (long ? 26 : 20)));
    g.lineTo(x + Math.cos(an) * (r - 15), y + Math.sin(an) * (r - 15));
    g.stroke();
  }
  text(g, 'MOTOR HEAT', x, y + 22, { size: 11, color: '#333', weight: 700, align: 'center', spacing: 1 });
  text(g, '+25%', x + r * 0.5, y - r * 0.5 + 18, { size: 10, color: C.red, weight: 800, align: 'center' });
  const jitter = s.heat > 70 ? Math.sin(s.time * 47) * 0.8 * ((s.heat - 70) / 30) : 0;
  const an = a(clamp(s.heat + jitter, 0, 101));
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.35)';
  g.shadowBlur = 3;
  g.shadowOffsetY = 2;
  g.strokeStyle = C.red;
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - Math.cos(an) * 10, y - Math.sin(an) * 10);
  g.lineTo(x + Math.cos(an) * (r - 14), y + Math.sin(an) * (r - 14));
  g.stroke();
  g.restore();
  g.beginPath();
  g.arc(x, y, 6, 0, Math.PI * 2);
  g.fillStyle = '#222';
  g.fill();
  // digital readout
  g.fillStyle = '#1c1d1e';
  rr(g, x - 22, y + 30, 44, 18, 3);
  g.fill();
  text(g, String(Math.round(s.heat)).padStart(3, '0'), x, y + 44, { size: 14, color: s.locked ? '#ff5a43' : s.heat >= CONFIG.heat.riskZone ? '#ffb070' : '#ffc46b', font: FONT.mono, weight: 500, align: 'center' });
  // glass glare
  g.save();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.beginPath();
  g.ellipse(x - r * 0.3, y - r * 0.45, r * 0.7, r * 0.35, -0.5, 0, Math.PI * 2);
  g.fill();
  if (s.locked) {
    g.fillStyle = `rgba(255,40,20,${0.12 + 0.1 * Math.sin(s.time * 10)})`;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.restore();
}

function drawFans(g: Ctx, s: MachineState) {
  const L = s.levels.cooling;
  const spin = s.time * (8 + L * 2) * (s.fx.coolant ? 2.2 : 1) * (0.4 + s.heat / 120);
  fanLayout(L).forEach(({ cx, cy, size }, i) => {
    g.save();
    g.beginPath();
    g.arc(cx, cy, size, 0, Math.PI * 2);
    g.fillStyle = '#16191b';
    g.fill();
    g.clip();
    const blades = L >= 6 ? 7 : 5;
    g.translate(cx, cy);
    g.rotate(spin + i);
    for (let b = 0; b < blades; b++) {
      g.rotate((Math.PI * 2) / blades);
      g.fillStyle = L >= 7 ? '#b9d6e8' : '#8c949b';
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(size * 0.5, -size * 0.35, size * 0.95, -size * 0.1);
      g.quadraticCurveTo(size * 0.6, size * 0.15, 0, 0);
      g.fill();
    }
    g.restore();
    // cage
    g.strokeStyle = 'rgba(200,205,210,0.55)';
    g.lineWidth = 1.5;
    for (let k = 1; k <= 3; k++) {
      g.beginPath();
      g.arc(cx, cy, (size * k) / 3, 0, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(cx - size, cy);
    g.lineTo(cx + size, cy);
    g.moveTo(cx, cy - size);
    g.lineTo(cx, cy + size);
    g.stroke();
    g.beginPath();
    g.arc(cx, cy, 7, 0, Math.PI * 2);
    g.fillStyle = C.red;
    g.fill();
    if (L >= 7) {
      g.fillStyle = 'rgba(225,242,255,0.5)';
      g.fillRect(cx - size - 8, cy - size - 8, size * 2 + 16, 6);
    }
  });
}

function drawBase(g: Ctx, L: Levels, col: { base: string; hi: string; lo: string; ink: string }) {
  g.save();
  panel(g, BASE.x, BASE.y - 10, BASE.w, GEO.floorY - BASE.y + 10, { base: col.base, hi: col.hi, lo: col.lo, r: 8, shadow: 24 });
  // feet
  g.fillStyle = '#25282b';
  g.fillRect(BASE.x + 14, GEO.floorY - 4, 70, 8);
  g.fillRect(BASE.x + BASE.w - 84, GEO.floorY - 4, 70, 8);
  // bin window frame by Collection Bin level
  const { binX0: x0, binX1: x1, binTop: y0, binBottom: y1 } = GEO;
  const fw = L.bin >= 6 ? 14 : L.bin >= 3 ? 11 : 8;
  if (L.bin >= 6) panel(g, x0 - fw, y0 - fw, x1 - x0 + fw * 2, y1 - y0 + fw * 2, { base: '#b48a2c', hi: '#f2d27a', lo: '#7a5a17', r: 6, shadow: 8 });
  else if (L.bin >= 3) panel(g, x0 - fw, y0 - fw, x1 - x0 + fw * 2, y1 - y0 + fw * 2, { base: '#7d858c', hi: '#c5cbd0', lo: '#4b5157', r: 4, shadow: 8 });
  else if (L.bin >= 1) panel(g, x0 - fw, y0 - fw, x1 - x0 + fw * 2, y1 - y0 + fw * 2, { base: '#8a6034', hi: '#b5864f', lo: '#5d3e1e', r: 2, shadow: 8 });
  else panel(g, x0 - fw, y0 - fw, x1 - x0 + fw * 2, y1 - y0 + fw * 2, { base: '#3a3f44', hi: '#5a6167', lo: '#25292c', r: 6, shadow: 6 });
  g.fillStyle = vgrad(g, y0, y1, [[0, '#0f1112'], [1, '#1d2022']]);
  g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.restore();
}

/** Glass, fill marks and labels drawn over the bin contents. */
export function drawBinFront(g: Ctx, s: MachineState) {
  const L = s.levels;
  const shakeX = s.binShake > 0 ? Math.sin(s.binShake * 60) * 4 * s.binShake : 0;
  const { binX0: x0, binX1: x1, binTop: y0, binBottom: y1 } = GEO;
  g.save();
  g.translate(shakeX, 0);
  g.fillStyle = 'rgba(170,205,225,0.07)';
  g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.fillStyle = 'rgba(255,255,255,0.10)';
  g.beginPath();
  g.moveTo(x0 + 30, y0);
  g.lineTo(x0 + 80, y0);
  g.lineTo(x0 + 40, y1);
  g.lineTo(x0 - 10 + 10, y1);
  g.fill();
  // fill ladder on the right: one tick per break until it empties
  const n = 8;
  for (let i = 0; i < n; i++) {
    const ty = y1 - 8 - (i * (y1 - y0 - 16)) / (n - 1);
    const lit = s.binFill * n > i + 0.01;
    g.fillStyle = lit ? (i >= n - 2 ? C.red : C.amber) : 'rgba(255,255,255,0.22)';
    g.fillRect(x1 - 26, ty - 2, i % 2 ? 12 : 18, 3);
  }
  text(g, 'FULL', x1 - 44, y0 + 16, { size: 11, color: 'rgba(255,255,255,0.5)', weight: 700, align: 'right' });
  // vault wheel
  if (L.bin >= 6) {
    const wx = x1 + 4, wy = (y0 + y1) / 2;
    g.strokeStyle = '#e6c56c';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(wx, wy, 16, 0, Math.PI * 2);
    g.stroke();
    for (let k = 0; k < 3; k++) {
      const a = k * (Math.PI / 3) + s.binShake * 6;
      g.beginPath();
      g.moveTo(wx + Math.cos(a) * 22, wy + Math.sin(a) * 22);
      g.lineTo(wx - Math.cos(a) * 22, wy - Math.sin(a) * 22);
      g.stroke();
    }
  }
  if (L.bin >= 1 && L.bin < 3) {
    // crate slats across the top
    g.fillStyle = '#8a6034';
    g.fillRect(x0, y0, x1 - x0, 6);
  }
  if (L.bin >= 3) for (let x = x0 + 20; x < x1; x += 60) screw(g, x, y0 - 6, 3, x);
  g.restore();
  // hazard label + caption on the cabinet
  const lx = BASE.x + 18, ly = GEO.floorY - 44;
  g.fillStyle = '#e3b22b';
  g.fillRect(lx, ly - 20, 50, 34);
  g.fillStyle = '#151515';
  g.beginPath();
  g.moveTo(lx + 25, ly - 16);
  g.lineTo(lx + 42, ly + 10);
  g.lineTo(lx + 8, ly + 10);
  g.closePath();
  g.fill();
  text(g, '!', lx + 25, ly + 8, { size: 18, color: '#e3b22b', weight: 800, align: 'center' });
}

// ---------------------------------------------------------------- bed + trapdoor (in front of the bin, behind the object)
export function drawBed(g: Ctx, s: MachineState, col = housingColors(s.prestige)) {
  const y = BED_Y;
  panel(g, GEO.bedX0, y, GEO.bedX1 - GEO.bedX0, 46, { base: '#8b9298', hi: '#d1d6da', lo: '#5d646a', r: 3, shadow: 16 });
  // trapdoor
  const t = s.trap;
  const { trapX0: a, trapX1: b } = GEO;
  const mid = (a + b) / 2;
  if (t > 0.01) {
    g.fillStyle = '#0c0d0e';
    g.fillRect(a, y, b - a, 46);
    // the two flaps swing down
    const ang = t * 1.35;
    for (const [hx, dir] of [[a, 1], [b, -1]] as const) {
      g.save();
      g.translate(hx, y + 2);
      g.rotate(dir * ang);
      g.fillStyle = vgrad(g, -4, 8, [[0, '#c2c8cd'], [1, '#6a7177']]);
      g.fillRect(dir > 0 ? 0 : -(mid - a), -2, mid - a, 10);
      g.restore();
    }
  } else {
    g.strokeStyle = 'rgba(0,0,0,0.45)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(a, y + 2); g.lineTo(a, y + 44);
    g.moveTo(b, y + 2); g.lineTo(b, y + 44);
    g.moveTo(mid, y + 2); g.lineTo(mid, y + 44);
    g.stroke();
  }
  // hazard stripes on the front lip
  g.save();
  g.beginPath();
  g.rect(GEO.bedX0, y + 30, GEO.bedX1 - GEO.bedX0, 14);
  g.clip();
  g.fillStyle = '#e3b22b';
  g.fillRect(GEO.bedX0, y + 30, GEO.bedX1 - GEO.bedX0, 14);
  g.fillStyle = '#1a1a1a';
  for (let k = GEO.bedX0 - 20; k < GEO.bedX1 + 20; k += 26) {
    g.beginPath();
    g.moveTo(k, y + 44);
    g.lineTo(k + 13, y + 30);
    g.lineTo(k + 26, y + 30);
    g.lineTo(k + 13, y + 44);
    g.fill();
  }
  g.restore();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fillRect(GEO.bedX0 + 4, y + 1, GEO.bedX1 - GEO.bedX0 - 8, 2);
  void col;
}

// ---------------------------------------------------------------- front layer (over the object)
export function drawPlate(g: Ctx, s: MachineState) {
  const L = s.levels;
  const col = housingColors(s.prestige);
  const pb = plateBottom(s.plateY);
  const th = CONFIG.press.plateThickness * U;
  const top = pb - th;
  const heat01 = s.heat / 100;
  // motion streaks for speed/nitro
  const v = Math.abs(s.plateVel);
  if ((L.speed >= 3 || s.fx.nitro) && v > 2.5) {
    const k = clamp((v - 2.5) / 8, 0, 1) * (s.fx.nitro ? 1 : 0.6);
    const dir = Math.sign(s.plateVel);
    g.save();
    g.strokeStyle = s.fx.nitro ? `rgba(160,210,255,${0.5 * k})` : `rgba(255,255,255,${0.3 * k})`;
    g.lineWidth = 3;
    for (let i = 0; i < 9; i++) {
      const x = PLATE.x0 + 30 + i * 55;
      g.beginPath();
      g.moveTo(x, dir > 0 ? top - 10 : pb + 10);
      g.lineTo(x, dir > 0 ? top - 40 - k * 70 : pb + 30 + k * 60);
      g.stroke();
    }
    g.restore();
  }
  // guide collars around the uprights
  for (const x of [POST.l, POST.r]) {
    panel(g, x - 8, top + 4, POST.w + 16, th - 8, { base: '#585f65', hi: '#9aa1a7', lo: '#33383c', r: 4, shadow: 8 });
  }
  // top slab (painted), bottom face (steel / tungsten / diamond)
  panel(g, PLATE.x0, top, PLATE.x1 - PLATE.x0, th * 0.58, { base: col.base, hi: col.hi, lo: col.lo, r: 6, shadow: 18 });
  const faceY = top + th * 0.55;
  const faceH = pb - faceY;
  const tungsten = L.plate >= 5;
  g.fillStyle = tungsten
    ? vgrad(g, faceY, pb, [[0, '#55595e'], [0.5, '#3a3d41'], [1, '#202224']])
    : vgrad(g, faceY, pb, [[0, '#d2d7db'], [0.5, '#9aa1a7'], [1, '#61686e']]);
  rr(g, PLATE.x0 + 6, faceY, PLATE.x1 - PLATE.x0 - 12, faceH, 3);
  g.fill();
  if (L.plate >= 1) {
    // ribs
    g.strokeStyle = tungsten ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.25)';
    g.lineWidth = 2;
    for (let x = PLATE.x0 + 24; x < PLATE.x1 - 16; x += 22) {
      g.beginPath();
      g.moveTo(x, faceY + 3);
      g.lineTo(x, pb - 3);
      g.stroke();
    }
  }
  if (L.plate >= 3) {
    // studs along the face; diamond-tipped at 7+
    const diamond = L.plate >= 7;
    for (let x = PLATE.x0 + 30; x < PLATE.x1 - 20; x += 44) {
      g.beginPath();
      g.moveTo(x - 7, pb - 1);
      g.lineTo(x, pb + 7);
      g.lineTo(x + 7, pb - 1);
      g.closePath();
      g.fillStyle = diamond ? '#d8f3ff' : tungsten ? '#2c2f32' : '#7d858c';
      g.fill();
      if (diamond) {
        g.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * Math.sin(s.time * 3 + x)})`;
        g.fillRect(x - 1, pb + 1, 2, 2);
      }
    }
  }
  // heat tint
  if (heat01 > 0.4) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = `rgba(255,115,25,${(heat01 - 0.4) * 0.42})`;
    rr(g, PLATE.x0 + 6, faceY, PLATE.x1 - PLATE.x0 - 12, faceH + 2, 3);
    g.fill();
    g.restore();
  }
  // overdrive: hot edge on the plate
  if (s.fx.overdrive) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = `rgba(255,190,60,${0.25 + 0.15 * Math.sin(s.time * 20)})`;
    g.fillRect(PLATE.x0 + 6, pb - 4, PLATE.x1 - PLATE.x0 - 12, 5);
    g.restore();
  }
  // label tape on the plate
  tape(g, L.plate >= 7 ? 'DIAMOND TIP' : L.plate >= 5 ? 'TUNGSTEN' : L.plate >= 3 ? 'STUDDED' : L.plate >= 1 ? 'RIBBED' : 'PLATE', CX, top + th * 0.3, { size: 16, anchor: 'center' });
}

/** Value Appraiser: a scanner arm on the right upright that reads the object. */
export function drawAppraiser(g: Ctx, s: MachineState, objTop: number) {
  const L = s.levels.appraiser;
  if (L <= 0) return;
  const ax = POST.r + POST.w, ay = 470;
  const reach = 70 + Math.min(15, L) * 3;
  g.strokeStyle = '#2c3135';
  g.lineWidth = 10;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(ax + 10, ay);
  g.lineTo(ax + 10 + 26, ay - 40);
  g.lineTo(ax + 10 + 26 + reach * 0.4, ay - 40);
  g.stroke();
  // scanner head angled at the object
  const hx = ax + 36 + reach * 0.4, hy = ay - 40;
  g.save();
  g.translate(hx, hy);
  g.rotate(0.5);
  panel(g, -22, -12, 44, 24, { base: '#e6dcc3', hi: '#f3ecdb', lo: '#b9ac8c', r: 4, shadow: 6 });
  g.beginPath();
  g.arc(-18, 0, 9 + Math.min(15, L) * 0.4, 0, Math.PI * 2);
  g.fillStyle = '#1b2a33';
  g.fill();
  g.fillStyle = s.ready ? '#7dffb0' : '#335a44';
  g.beginPath();
  g.arc(-18, 0, 4, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < Math.min(5, 1 + Math.floor(L / 3)); i++) {
    g.fillStyle = i <= ((s.time * 4) | 0) % 5 ? '#ffc46b' : '#5b4a2a';
    g.fillRect(2 + i * 4, -6, 3, 3);
  }
  g.restore();
  if (s.ready) {
    // sweeping scan line over the object
    const span = Math.max(30, objTop * U);
    const sy = BED_Y - ((Math.sin(s.time * 2.2) + 1) / 2) * span;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const gr = g.createLinearGradient(hx, hy, CX, sy);
    gr.addColorStop(0, 'rgba(110,255,170,0.35)');
    gr.addColorStop(1, 'rgba(110,255,170,0.03)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(hx - 14, hy + 8);
    g.lineTo(CX - 150, sy);
    g.lineTo(CX + 150, sy + 2);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(140,255,190,0.7)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(CX - 150, sy);
    g.lineTo(CX + 150, sy + 2);
    g.stroke();
    g.restore();
  }
}

/** Rubber grip along +x from `x0` to `x1`, ribbed, with a rounded end. */
function grip(g: Ctx, x0: number, x1: number, r: number, dead: boolean) {
  g.fillStyle = dead ? vgrad(g, -r, r, [[0, '#8d8580'], [0.5, '#5f5955'], [1, '#393532']]) : vgrad(g, -r, r, [[0, '#ee6a58'], [0.4, C.red], [1, '#6e150e']]);
  rr(g, x0, -r, x1 - x0, r * 2, r);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.4)';
  g.lineWidth = 1.5;
  g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.28)';
  g.lineWidth = 2.5;
  for (let x = x0 + 12; x < x1 - 12; x += 9) {
    g.beginPath();
    g.moveTo(x, -r + 3);
    g.lineTo(x, r - 3);
    g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.28)';
  rr(g, x0 + 7, -r + 3, x1 - x0 - 16, r * 0.4, 3);
  g.fill();
}

function leverHalo(g: Ctx, x: number, y: number, r: number, k: number, time: number) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  const p = 0.5 + 0.5 * Math.sin(time * 4.2);
  const gr = g.createRadialGradient(x, y, 8, x, y, r * (1.05 + 0.25 * p));
  gr.addColorStop(0, `rgba(255,196,107,${0.55 * k})`);
  gr.addColorStop(1, 'rgba(255,196,107,0)');
  g.fillStyle = gr;
  g.fillRect(x - r * 1.4, y - r * 1.4, r * 2.8, r * 2.8);
  g.restore();
}

/** Where the grip of the floor lever is: pulling it brings it toward you, so it drops and grows. */
export function floorGrip(lever: number) {
  const k = Math.min(1.08, Math.max(-0.06, lever));
  return { x: FLOOR_LEVER.x + 14 + 10 * k, y: FLOOR_LEVER.y - FLOOR_LEVER.len * (1 - 0.36 * k), scale: 1 + 0.28 * k };
}

/** Signal-box style floor lever in the foreground: the phone's way to work the press. */
export function drawFloorLever(g: Ctx, s: MachineState) {
  const { x, y } = FLOOR_LEVER;
  const h = floorGrip(s.lever);
  g.save();
  g.fillStyle = 'rgba(0,0,0,0.4)';
  g.beginPath();
  g.ellipse(x, y + 24, 92, 14, 0, 0, Math.PI * 2);
  g.fill();
  // cast foot with a slot
  panel(g, x - 72, y - 20, 144, 42, { base: '#3f464b', hi: '#6a7279', lo: '#1f2325', r: 8, shadow: 16 });
  g.fillStyle = '#0c0d0e';
  rr(g, x - 20, y - 14, 40, 22, 6);
  g.fill();
  for (const sx of [-58, 58]) screw(g, x + sx, y + 1, 5.5, sx);
  if (s.leverGlow > 0.01) leverHalo(g, h.x, h.y, 120, s.leverGlow, s.time);
  // tapered shaft: nearer end is thicker
  const w0 = 11, w1 = 9 * h.scale;
  g.fillStyle = hgrad(g, x - 14, x + 22, [[0, '#4b5258'], [0.4, '#c6cbd0'], [1, '#4b5258']]);
  g.beginPath();
  g.moveTo(x - w0, y);
  g.lineTo(h.x - w1, h.y);
  g.lineTo(h.x + w1, h.y);
  g.lineTo(x + w0, y);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 1.5;
  g.stroke();
  // T-grip
  g.translate(h.x, h.y);
  g.scale(h.scale, h.scale);
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 14;
  g.shadowOffsetY = 8;
  grip(g, -58, 58, 21, s.locked);
  g.restore();
}

/** Centre of the wall lever's grip, for hints. */
export function wallGrip(lever: number) {
  const ang = LEVER_UP + lever * (LEVER_DOWN - LEVER_UP);
  return { x: LEVER.x + Math.cos(ang) * LEVER.len, y: LEVER.y + Math.sin(ang) * LEVER.len };
}

/** The press lever on the right, worked by a robot arm once Auto Press is bought. */
export function drawLever(g: Ctx, s: MachineState) {
  const L = s.levels.auto;
  const { x, y, len } = LEVER;
  const ang = LEVER_UP + s.lever * (LEVER_DOWN - LEVER_UP);
  const tx = x + Math.cos(ang) * len, ty = y + Math.sin(ang) * len;
  if (s.leverGlow > 0.01) leverHalo(g, tx, ty, 74, s.leverGlow, s.time);
  // shaft
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 8;
  g.shadowOffsetY = 6;
  g.strokeStyle = '#5f666d';
  g.lineWidth = 13;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(tx, ty);
  g.stroke();
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x, y - 3);
  g.lineTo(tx, ty - 3);
  g.stroke();
  // moulded red grip
  g.save();
  g.translate(tx, ty);
  g.rotate(ang);
  grip(g, -40, 34, 13, s.locked);
  g.restore();
  g.beginPath();
  g.arc(x, y, 17, 0, Math.PI * 2);
  g.fillStyle = vgrad(g, y - 17, y + 17, [[0, '#c9ced3'], [1, '#5b6268']]);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.4)';
  g.lineWidth = 1.5;
  g.stroke();
  screw(g, x, y, 7, ang);
  if (L <= 0) return;
  // robot arm: base on the floor in front of the cabinet
  const bx = 1110, by = GEO.floorY;
  const armCol = L >= 4 ? '#e0701f' : L >= 2 ? '#e3b22b' : '#c9ced3';
  const sx = bx, sy = by - 40;
  // two-bone IK toward the lever knob
  const l1 = 232, l2 = 214;
  const dx = tx - sx, dy = ty - sy;
  const d = Math.min(l1 + l2 - 2, Math.hypot(dx, dy));
  const a0 = Math.atan2(dy, dx);
  const a1 = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  const ex = sx + Math.cos(a0 + a1) * l1, ey = sy + Math.sin(a0 + a1) * l1;
  const seg = (x0: number, y0: number, x1: number, y1: number, w: number) => {
    g.strokeStyle = '#1e2124';
    g.lineWidth = w + 6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.strokeStyle = armCol;
    g.lineWidth = w;
    g.stroke();
  };
  seg(sx, sy, ex, ey, 22);
  const gx = tx + Math.cos(Math.atan2(ty - ey, tx - ex)) * -8, gy = ty + Math.sin(Math.atan2(ty - ey, tx - ex)) * -8;
  seg(ex, ey, gx, gy, 17);
  for (const [jx, jy] of [[sx, sy], [ex, ey]]) {
    g.beginPath();
    g.arc(jx, jy, 13, 0, Math.PI * 2);
    g.fillStyle = '#2a2e31';
    g.fill();
    g.beginPath();
    g.arc(jx, jy, 5, 0, Math.PI * 2);
    g.fillStyle = s.auto ? '#6cc6ff' : '#5a6167';
    g.fill();
  }
  // gripper
  g.strokeStyle = '#1e2124';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(tx, ty, 18, 0, Math.PI * 2);
  g.stroke();
  tape(g, `AUTO-${L}`, bx, by - 14, { size: 13, anchor: 'center' });
}

/** Paper price tag for the current object, hanging beside the press. */
export function drawTag(g: Ctx, name: string, price: string, golden: boolean, time: number) {
  const x = 318, y = 432;
  const sway = Math.sin(time * 1.4) * 0.04;
  g.save();
  g.translate(x, y);
  g.fillStyle = '#9aa0a6';
  g.beginPath();
  g.arc(0, 0, 4, 0, Math.PI * 2);
  g.fill();
  g.rotate(sway - 0.06);
  g.strokeStyle = '#d9d2bd';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(-20, 26);
  g.moveTo(0, 0);
  g.lineTo(20, 26);
  g.stroke();
  g.shadowColor = 'rgba(0,0,0,0.4)';
  g.shadowBlur = 10;
  g.shadowOffsetY = 4;
  g.fillStyle = golden ? '#f6dd8a' : C.paper;
  g.beginPath();
  g.moveTo(-58, 30);
  g.lineTo(58, 30);
  g.lineTo(58, 96);
  g.lineTo(-58, 96);
  g.closePath();
  g.fill();
  g.shadowColor = 'transparent';
  g.strokeStyle = 'rgba(0,0,0,0.15)';
  g.strokeRect(-52, 36, 104, 54);
  text(g, name.toUpperCase(), 0, 58, { size: name.length > 11 ? 15 : 18, color: '#2a2a2a', weight: 700, align: 'center' });
  text(g, price, 0, 84, { size: 22, color: C.red, font: FONT.hand, weight: 700, align: 'center' });
  g.restore();
}
