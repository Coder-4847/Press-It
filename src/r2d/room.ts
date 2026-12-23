// The workshop around the press: static parts are drawn into a cache, a few things animate.
import type { Levels } from '../game/upgrades';
import { C, FONT, panel, rng, rr, screw, speckle, tape, text, vgrad, hgrad, type Ctx } from './paint';
import { drawItem, makeItem, Painter } from './items';

export const FLOOR_Y = 968;
export const WAIN_Y = 700;
const CASE = { x: 1300, w: 150, top: 560, plinth: 712 };

const pr = new Painter();
const gem = makeItem('diamond');

export interface RoomState {
  levels: Levels;
  diamondOwned: boolean;
}

/** Everything that never moves. Drawn in design units into the background cache. */
export function drawRoomStatic(g: Ctx, s: RoomState, x0: number, x1: number, y0: number, y1: number) {
  const L = s.levels;
  // wall
  g.fillStyle = vgrad(g, y0, WAIN_Y, [[0, '#2d332f'], [0.6, C.wall], [1, '#343a35']]);
  g.fillRect(x0, y0, x1 - x0, WAIN_Y - y0);
  speckle(g, x0, y0, x1 - x0, WAIN_Y - y0, 3, 900, 0.035);
  // faint vertical wallpaper stripes
  g.fillStyle = 'rgba(255,255,255,0.018)';
  for (let x = Math.floor(x0 / 46) * 46; x < x1; x += 46) g.fillRect(x, y0, 20, WAIN_Y - y0);
  // wainscot panels
  g.fillStyle = vgrad(g, WAIN_Y, FLOOR_Y, [[0, '#2f3531'], [1, C.wainscot]]);
  g.fillRect(x0, WAIN_Y, x1 - x0, FLOOR_Y - WAIN_Y);
  g.fillStyle = '#3c433e';
  g.fillRect(x0, WAIN_Y - 8, x1 - x0, 12);
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(x0, WAIN_Y + 4, x1 - x0, 4);
  for (let x = Math.floor(x0 / 220) * 220 + 20; x < x1; x += 220) {
    g.strokeStyle = 'rgba(0,0,0,0.28)';
    g.lineWidth = 3;
    rr(g, x, WAIN_Y + 30, 180, FLOOR_Y - WAIN_Y - 70, 4);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.04)';
    g.lineWidth = 2;
    rr(g, x + 3, WAIN_Y + 33, 180, FLOOR_Y - WAIN_Y - 70, 4);
    g.stroke();
  }
  // floor (checker linoleum from Workshop L4)
  g.fillStyle = vgrad(g, FLOOR_Y, y1, [[0, '#262a27'], [1, '#141614']]);
  g.fillRect(x0, FLOOR_Y, x1 - x0, y1 - FLOOR_Y);
  if (L.workshop >= 4) {
    for (let x = Math.floor(x0 / 60) * 60; x < x1; x += 60)
      for (let y = FLOOR_Y; y < y1; y += 30)
        if ((x / 60 + (y - FLOOR_Y) / 30) % 2 === 0) {
          g.fillStyle = 'rgba(220,210,190,0.06)';
          g.fillRect(x, y, 60, 30);
        }
  }
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(x0, FLOOR_Y, x1 - x0, 6);

  drawWindow(g);
  drawCalendar(g);
  drawCabinet(g);
  drawBoxes(g);
  drawPedestal(g, s.diamondOwned);
  drawWorkshop(g, L);
}

function drawWindow(g: Ctx) {
  const x = 1230, y = 70, w = 250, h = 330;
  panel(g, x - 14, y - 14, w + 28, h + 28, { base: '#2c3330', hi: '#3a423e', lo: '#1f2523', r: 4, shadow: 20 });
  g.fillStyle = vgrad(g, y, y + h, [[0, '#0d1528'], [1, '#1b2c4a']]);
  g.fillRect(x, y, w, h);
  const r = rng(8);
  for (let i = 0; i < 70; i++) {
    const sx = x + r() * w, sy = y + 70 + r() * (h - 80);
    g.fillStyle = `rgba(255,255,240,${0.3 + r() * 0.6})`;
    g.fillRect(sx, sy, r() < 0.15 ? 2.5 : 1.5, r() < 0.15 ? 2.5 : 1.5);
  }
  // blinds pulled half way
  for (let i = 0; i < 9; i++) {
    g.fillStyle = vgrad(g, y + i * 10, y + i * 10 + 9, [[0, '#55605a'], [1, '#2f3733']]);
    g.fillRect(x - 6, y + i * 10, w + 12, 8);
  }
  g.fillStyle = '#20262a';
  g.fillRect(x - 10, y + 92, w + 20, 6);
  g.fillStyle = '#2a3230';
  g.fillRect(x + w / 2 - 4, y, 8, h);
  g.fillRect(x, y + h / 2 + 40, w, 6);
  g.fillStyle = '#353d39';
  g.fillRect(x - 24, y + h + 8, w + 48, 12);
}

function drawCalendar(g: Ctx) {
  const now = new Date();
  const x = 1046, y = 232, w = 150, h = 170;
  g.save();
  g.translate(x + w / 2, y);
  g.rotate(0.025);
  g.shadowColor = 'rgba(0,0,0,0.4)';
  g.shadowBlur = 10;
  g.shadowOffsetY = 4;
  g.fillStyle = C.paper;
  g.fillRect(-w / 2, 0, w, h);
  g.shadowColor = 'transparent';
  g.fillStyle = C.red;
  g.fillRect(-w / 2, 0, w, 34);
  const month = now.toLocaleString('en-US', { month: 'long' }).toUpperCase();
  text(g, `${month} ${now.getFullYear()}`, 0, 24, { size: 19, color: '#fff6ea', align: 'center', weight: 700 });
  const first = new Date(now.getFullYear(), now.getMonth(), 1).getDay();
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach((d, i) => text(g, d, -w / 2 + 14 + i * 20, 50, { size: 10, color: '#333', align: 'center', font: FONT.mono, weight: 500 }));
  for (let d = 1; d <= days; d++) {
    const c = (first + d - 1) % 7;
    const rw = Math.floor((first + d - 1) / 7);
    const cx = -w / 2 + 14 + c * 20, cy = 68 + rw * 19;
    text(g, String(d), cx, cy, { size: 10, color: '#222', align: 'center', font: FONT.mono, weight: 500 });
    if (d < now.getDate()) {
      g.strokeStyle = 'rgba(200,54,43,0.85)';
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(cx - 6, cy - 9);
      g.lineTo(cx + 6, cy + 1);
      g.moveTo(cx + 6, cy - 9);
      g.lineTo(cx - 6, cy + 1);
      g.stroke();
    } else if (d === now.getDate()) {
      g.strokeStyle = C.red;
      g.lineWidth = 1.8;
      g.beginPath();
      g.arc(cx, cy - 4, 9, 0, Math.PI * 2);
      g.stroke();
    }
  }
  g.restore();
  // pin
  g.fillStyle = C.red;
  g.beginPath();
  g.arc(x + w / 2, y + 4, 4, 0, Math.PI * 2);
  g.fill();
}

function drawCabinet(g: Ctx) {
  g.save();
  const x = 1040, y = 660, w = 210, h = FLOOR_Y - 660;
  panel(g, x, y, w, h, { base: '#59625c', hi: '#6b746e', lo: '#3f4641', r: 4 });
  for (let i = 0; i < 3; i++) {
    const dy = y + 12 + i * ((h - 24) / 3);
    panel(g, x + 12, dy, w - 24, (h - 24) / 3 - 10, { base: '#4f5752', hi: '#5f6862', lo: '#3c433e', r: 3, shadow: 6 });
    g.fillStyle = C.paper;
    g.fillRect(x + w / 2 - 26, dy + 16, 52, 20);
    text(g, ['A – F', 'G – O', 'P – Z'][i], x + w / 2, dy + 31, { size: 14, font: FONT.hand, color: '#333', align: 'center', weight: 600 });
    g.fillStyle = vgrad(g, dy + 44, dy + 54, [[0, '#c9ced3'], [1, '#7b8187']]);
    rr(g, x + w / 2 - 34, dy + 44, 68, 9, 4);
    g.fill();
  }
  // mug + papers on top, clear of the lever
  g.translate(92, 0);
  g.fillStyle = '#e8e2d2';
  g.fillRect(x + 20, y - 10, 90, 10);
  g.fillStyle = '#d8d0bc';
  g.fillRect(x + 24, y - 16, 84, 7);
  panel(g, x + 24, y - 58, 36, 42, { base: '#f0ebe0', hi: '#ffffff', lo: '#cfc8b6', r: 4, shadow: 8 });
  g.strokeStyle = '#f0ebe0';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(x + 62, y - 38, 9, -1.2, 1.2);
  g.stroke();
  text(g, '#1', x + 42, y - 33, { size: 11, color: C.red, align: 'center', weight: 800 });
  text(g, 'BOSS', x + 42, y - 22, { size: 9, color: C.red, align: 'center', weight: 800 });
  g.restore();
}

function drawBoxes(g: Ctx) {
  const box = (x: number, y: number, w: number, h: number, label: string, sub: string) => {
    panel(g, x, y, w, h, { base: C.card, hi: C.cardHi, lo: C.cardLo, r: 3, shadow: 14 });
    g.fillStyle = 'rgba(0,0,0,0.12)';
    g.fillRect(x, y + 24, w, 4);
    g.fillStyle = '#5b4426';
    rr(g, x + w / 2 - 20, y + 8, 40, 9, 4);
    g.fill();
    text(g, label, x + w / 2, y + h / 2 + 14, { size: 34, color: '#4a3618', align: 'center', weight: 700, alpha: 0.85 });
    text(g, sub, x + w / 2, y + h / 2 + 34, { size: 12, color: '#4a3618', align: 'center', font: FONT.type, weight: 400, alpha: 0.8 });
  };
  box(120, 836, 210, FLOOR_Y - 836, 'SCRAP', 'LOT 0117');
}

function drawPedestal(g: Ctx, owned: boolean) {
  const { x, w, top, plinth } = CASE;
  panel(g, x, plinth, w, FLOOR_Y - plinth, { base: '#2b2f33', hi: '#3c4146', lo: '#1c1f22', r: 3 });
  g.fillStyle = C.red;
  g.fillRect(x - 4, plinth - 6, w + 8, 8);
  g.fillStyle = C.paper;
  g.fillRect(x + 22, plinth + 40, w - 44, 40);
  text(g, 'THE DIAMOND', x + w / 2, plinth + 58, { size: 15, color: '#222', align: 'center', weight: 800 });
  text(g, owned ? 'ON THE PRESS' : '$3,000,000', x + w / 2, plinth + 74, { size: 11, color: C.red, align: 'center', font: FONT.mono, weight: 500 });
  // glass case
  g.save();
  g.fillStyle = 'rgba(170,210,235,0.10)';
  g.fillRect(x + 6, top, w - 12, plinth - top - 4);
  g.strokeStyle = 'rgba(220,240,255,0.55)';
  g.lineWidth = 2;
  g.strokeRect(x + 6, top, w - 12, plinth - top - 4);
  g.restore();
  if (owned) {
    // empty case, lid propped open
    g.save();
    g.translate(x + 6, top);
    g.rotate(-0.35);
    g.fillStyle = 'rgba(200,225,245,0.3)';
    g.fillRect(0, -8, w - 12, 8);
    g.restore();
  }
}

function drawWorkshop(g: Ctx, L: Levels) {
  if (L.workshop >= 2) {
    // pegboard of tools on the left wall
    const px = 24, py = 150, pw = 196, ph = 190;
    panel(g, px, py, pw, ph, { base: '#6d5233', hi: '#80623f', lo: '#523c24', r: 4, shadow: 14 });
    g.fillStyle = 'rgba(0,0,0,0.3)';
    for (let x = px + 12; x < px + pw - 8; x += 16) for (let y = py + 12; y < py + ph - 8; y += 16) g.fillRect(x, y, 3, 3);
    g.strokeStyle = '#d0d5da';
    g.lineWidth = 6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(px + 36, py + 30); g.lineTo(px + 36, py + 130); g.moveTo(px + 20, py + 30); g.lineTo(px + 54, py + 30); // hammer
    g.moveTo(px + 86, py + 130); g.lineTo(px + 112, py + 42); // wrench
    g.stroke();
    g.beginPath();
    g.arc(px + 116, py + 34, 12, 2.6, 0.9);
    g.stroke();
    g.fillStyle = C.red;
    rr(g, px + 136, py + 30, 46, 20, 4); g.fill(); // saw handle
    g.fillStyle = '#c3c8cd';
    g.fillRect(px + 142, py + 50, 36, 70);
    g.fillStyle = '#e0701f';
    rr(g, px + 22, py + 148, 48, 28, 4); g.fill(); // tape measure
  }
  if (L.workshop >= 3) {
    // safety poster
    g.save();
    g.translate(1500, 450);
    g.rotate(-0.03);
    g.shadowColor = 'rgba(0,0,0,0.4)';
    g.shadowBlur = 10;
    g.fillStyle = '#c45a1e';
    g.fillRect(0, 0, 70, 96);
    g.shadowColor = 'transparent';
    text(g, 'SAFETY', 35, 30, { size: 16, color: '#1b1209', align: 'center', weight: 800 });
    text(g, 'FIRST', 35, 48, { size: 16, color: '#1b1209', align: 'center', weight: 800 });
    g.fillStyle = '#1b1209';
    g.fillRect(8, 60, 54, 4);
    g.fillRect(8, 70, 54, 4);
    g.restore();
  }
  if (L.workshop >= 5) {
    // plant
    g.fillStyle = '#8a4b2a';
    g.beginPath();
    g.moveTo(1500, FLOOR_Y); g.lineTo(1490, FLOOR_Y - 60); g.lineTo(1550, FLOOR_Y - 60); g.lineTo(1540, FLOOR_Y);
    g.fill();
    g.fillStyle = '#3f7a3a';
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      g.ellipse(1520 + Math.sin(i * 1.7) * 26, FLOOR_Y - 80 - i * 14, 26, 9, Math.sin(i) * 0.8, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/** Animated room details drawn every frame. */
export function drawRoomDynamic(g: Ctx, s: RoomState, time: number, magnetPulse: number, dim: number) {
  const L = s.levels;
  // wall clock with the real time
  const cx = 1085, cy = 132, R = 50;
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.5)';
  g.shadowBlur = 14;
  g.shadowOffsetY = 5;
  g.beginPath();
  g.arc(cx, cy, R + 6, 0, Math.PI * 2);
  g.fillStyle = '#1f2326';
  g.fill();
  g.restore();
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  g.fillStyle = '#f2ede0';
  g.fill();
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const r0 = i % 5 ? R - 5 : R - 10;
    g.strokeStyle = i % 5 ? '#888' : '#222';
    g.lineWidth = i % 5 ? 1 : 2.5;
    g.beginPath();
    g.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
    g.lineTo(cx + Math.sin(a) * (R - 2), cy - Math.cos(a) * (R - 2));
    g.stroke();
  }
  const now = new Date();
  const hand = (a: number, len: number, w: number, col: string) => {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.sin(a) * len, cy - Math.cos(a) * len);
    g.stroke();
  };
  const sec = now.getSeconds() + now.getMilliseconds() / 1000;
  hand(((now.getHours() % 12) + now.getMinutes() / 60) * (Math.PI / 6), 26, 4, '#1a1a1a');
  hand((now.getMinutes() + sec / 60) * (Math.PI / 30), 38, 3, '#1a1a1a');
  hand(Math.floor(sec) * (Math.PI / 30), 42, 1.5, C.red);
  g.fillStyle = C.red;
  g.beginPath();
  g.arc(cx, cy, 3.5, 0, Math.PI * 2);
  g.fill();

  // pendant shop lamp over the feed conveyor
  {
    const lx = 236, ly = 372 + Math.sin(time * 0.6) * 1.5;
    g.strokeStyle = '#151719';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(lx, -100);
    g.lineTo(lx, ly - 40);
    g.stroke();
    g.fillStyle = '#26292c';
    g.fillRect(lx - 8, ly - 44, 16, 14);
    g.fillStyle = vgrad(g, ly - 32, ly + 10, [[0, '#4c6152'], [1, '#2c3a30']]);
    g.beginPath();
    g.moveTo(lx - 12, ly - 32);
    g.lineTo(lx + 12, ly - 32);
    g.lineTo(lx + 62, ly + 8);
    g.lineTo(lx - 62, ly + 8);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(lx - 40, ly - 6, 30, 3);
    g.fillStyle = `rgba(255,236,190,${0.95 - dim * 0.6})`;
    g.beginPath();
    g.ellipse(lx, ly + 9, 56, 7, 0, 0, Math.PI * 2);
    g.fill();
  }

  // the Diamond turning slowly in its case (gone once you own it)
  if (!s.diamondOwned) {
    const glow = g.createRadialGradient(CASE.x + CASE.w / 2, 630, 4, CASE.x + CASE.w / 2, 630, 110);
    glow.addColorStop(0, 'rgba(160,210,255,0.35)');
    glow.addColorStop(1, 'rgba(160,210,255,0)');
    g.fillStyle = glow;
    g.fillRect(CASE.x - 60, 520, CASE.w + 120, 220);
    const bob = Math.sin(time * 1.3) * 3;
    drawItem(g, gem, CASE.x + CASE.w / 2, 690 + bob, { d: 0, s: 1, t: time, strain: 0 }, pr, false, 0.48);
    // glint
    const gl = (Math.sin(time * 1.7) + 1) / 2;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = `rgba(255,255,255,${0.6 * gl})`;
    g.lineWidth = 2;
    const gx = CASE.x + 56, gy = 628;
    g.beginPath();
    g.moveTo(gx - 9, gy); g.lineTo(gx + 9, gy); g.moveTo(gx, gy - 9); g.lineTo(gx, gy + 9);
    g.stroke();
    g.restore();
  }
  // glass glare on the case
  g.fillStyle = 'rgba(255,255,255,0.08)';
  g.beginPath();
  g.moveTo(CASE.x + 20, CASE.top + 4);
  g.lineTo(CASE.x + 46, CASE.top + 4);
  g.lineTo(CASE.x + 26, CASE.plinth - 8);
  g.lineTo(CASE.x + 10, CASE.plinth - 8);
  g.fill();

  // Lucky Magnet: an electromagnet on a chain over the left of the shop
  if (L.magnet > 0) {
    const mx = 96, my = 430 + Math.sin(time * 0.8) * 2;
    const k = 0.85 + 0.06 * L.magnet;
    g.strokeStyle = '#3a3f44';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(mx, -200);
    g.lineTo(mx, my - 30 * k);
    g.stroke();
    panel(g, mx - 46 * k, my - 30 * k, 92 * k, 34 * k, { base: '#3a4045', hi: '#545b61', lo: '#25292c', r: 6, shadow: 14 });
    for (let i = 0; i < 2 + L.magnet; i++) {
      g.fillStyle = vgrad(g, 0, 1, [[0, '#d08a4a'], [1, '#8a5022']]);
      g.fillStyle = i % 2 ? '#b8743c' : '#d08a4a';
      g.fillRect(mx - 50 * k, my + 4 * k + i * 6 * k, 100 * k, 5 * k);
    }
    const face = my + 8 * k + (2 + L.magnet) * 6 * k;
    g.fillStyle = `rgba(255,150,60,${0.35 + magnetPulse * 0.6})`;
    g.fillRect(mx - 44 * k, face, 88 * k, 6 * k);
    if (magnetPulse > 0.05) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const gr = g.createRadialGradient(mx, face + 20, 2, mx, face + 20, 120);
      gr.addColorStop(0, `rgba(255,170,70,${0.4 * magnetPulse})`);
      gr.addColorStop(1, 'rgba(255,170,70,0)');
      g.fillStyle = gr;
      g.fillRect(mx - 130, face - 100, 260, 240);
      g.restore();
    }
  }
  // Workshop L1: a string of warm bulbs; L5: neon sign
  if (L.workshop >= 1) {
    g.strokeStyle = '#1a1c1e';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-40, 24);
    for (let x = -40; x <= 1640; x += 20) g.lineTo(x, 24 + Math.sin(((x + 40) / 1680) * Math.PI * 5) * 14);
    g.stroke();
    for (let x = 40; x < 1600; x += 112) {
      const y = 30 + Math.sin(((x + 40) / 1680) * Math.PI * 5) * 14;
      const fl = 0.85 + 0.15 * Math.sin(time * 3 + x);
      g.save();
      g.globalCompositeOperation = 'lighter';
      const gr = g.createRadialGradient(x, y + 8, 1, x, y + 8, 36);
      gr.addColorStop(0, `rgba(255,200,120,${0.45 * fl * (1 - dim * 0.8)})`);
      gr.addColorStop(1, 'rgba(255,200,120,0)');
      g.fillStyle = gr;
      g.fillRect(x - 40, y - 30, 80, 80);
      g.restore();
      g.fillStyle = `rgba(255,${220 - dim * 80},150,${1 - dim * 0.5})`;
      g.beginPath();
      g.ellipse(x, y + 8, 5, 7, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  if (L.workshop >= 5) {
    const fl = Math.sin(time * 1.3) > 0.97 ? 0.4 : 1;
    g.save();
    g.font = `700 54px ${FONT.label}`;
    g.textAlign = 'center';
    g.shadowColor = '#ff6a13';
    g.shadowBlur = 26 * fl;
    g.fillStyle = `rgba(255,${190 + 30 * fl},${150 + 40 * fl},${0.95 * fl})`;
    g.fillText('PRESS IT', 1355, 500);
    g.restore();
  }
}

/** Warm cone of light from the desk lamp (screen blend over everything behind the press). */
export function drawLampLight(g: Ctx, dim: number) {
  g.save();
  g.globalCompositeOperation = 'screen';
  const gr = g.createRadialGradient(236, 390, 10, 236, 680, 480);
  gr.addColorStop(0, `rgba(255,214,150,${0.26 * (1 - dim)})`);
  gr.addColorStop(1, 'rgba(255,214,150,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(182, 382);
  g.lineTo(290, 382);
  g.lineTo(520, 968);
  g.lineTo(-60, 968);
  g.closePath();
  g.fill();
  g.restore();
}

export { CASE, screw, tape, hgrad };
