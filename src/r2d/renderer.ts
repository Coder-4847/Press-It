// 2D canvas renderer: frames the design space (1600×1000-ish) around the HUD, caches the static
// room and machine, then draws the moving parts, debris, particles and post effects each frame.
import { CONFIG, type ObjectDef } from '../config';
import type { Levels } from '../game/upgrades';
import { Bits } from './bits';
import { Crate } from './fx';
import { drawItem, Painter, type ItemDef } from './items';
import {
  BED_Y, CX, GEO, U, drawAppraiser, drawBed, drawBinFront, drawConveyor, drawCurtain, drawHatch, drawLever, drawMachineLive,
  drawMachineStatic, drawPlate, drawTag, drawFloorLever, floorGrip, wallGrip, type MachineState,
} from './machine';
import { canvasLoss, clamp, grainTile, lerp, makeCanvas, type Ctx } from './paint';
import { drawLampLight, drawRoomDynamic, drawRoomStatic, FLOOR_Y, type RoomState } from './room';

export interface ItemView {
  def: ObjectDef;
  /** this particular object, with its own cracks and dents */
  inst: ItemDef;
  x: number; // design px (centre)
  damage: number;
  s: number; // height ratio
  strain: number;
  golden: boolean;
  /** exiting items fall and spin */
  rot?: number;
  dy?: number;
  alpha?: number;
}

export interface FrameState {
  machine: MachineState;
  room: RoomState;
  item: ItemView | null;
  exiting: ItemView[];
  crates: Crate[];
  tag: { name: string; price: string; golden: boolean } | null;
  tension: number;
  landing: number;
  dim: number;
  flash: number;
  flashColor: [number, number, number];
  magnetPulse: number;
  time: number;
  heat01: number;
}

interface View {
  k: number;
  ox: number;
  oy: number;
}

const FOCUS = { x0: 150, x1: 1290, y0: 6, y1: 992 };
const FOCUS_PORTRAIT = { x0: 366, x1: 1100, y0: 14, y1: 1118 };

export class Renderer2D {
  g!: Ctx;
  /** what's drawn on: the page's own canvas, or a stand-in laid over it if that one died */
  private screen: HTMLCanvasElement;
  private wiped = false;
  private lostAt = 0;
  private swaps = 0;
  private probe: Ctx | null = null;
  private probeAt = 0;
  private black = 0;
  readonly bits = new Bits(GEO);
  dpr = 1;
  w = 1;
  h = 1;
  motion = 1;
  low = false;
  private insets = { right: 0, bottom: 0, top: 0 };
  private view: View = { k: 1, ox: 0, oy: 0 };
  private play: View = { k: 1, ox: 0, oy: 0 };
  private hero: View = { k: 1, ox: 0, oy: 0 };
  private cache: { c: HTMLCanvasElement; x0: number; y0: number; w: number; h: number; key: string } | null = null;
  private grain = grainTile(256);
  private grainPat: CanvasPattern | null = null;
  readonly painter = new Painter();
  /** phone layout: the floor lever is out */
  portrait = false;
  // camera: a springy bump and a quick punch-in when something heavy lands
  private bumpY = 0;
  private bumpV = 0;
  private punch = 0;
  private trauma = 0;
  private rumbleAmt = 0;
  private shakeT = 0;
  private shakeOff = { x: 0, y: 0 };

  constructor(readonly canvas: HTMLCanvasElement) {
    this.screen = canvas;
    canvasLoss.onRestored = () => (this.wiped = true);
    this.attach();
  }

  private attach() {
    this.g = this.screen.getContext('2d', { alpha: false, willReadFrequently: canvasLoss.software })!;
    this.screen.addEventListener('contextrestored', () => canvasLoss.onRestored());
    this.grainPat = this.g.createPattern(this.grain, 'repeat');
  }

  /** Swap in a brand new canvas over the old one. */
  freshScreen() {
    const c = document.createElement('canvas');
    c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    if (this.screen !== this.canvas) this.screen.remove();
    this.canvas.after(c);
    this.screen = c;
    this.attach();
    this.resize();
  }

  private startOver(software: boolean) {
    this.lostAt = 0;
    canvasLoss.software = software;
    this.freshScreen();
    this.bits.remake();
    this.wiped = true;
  }

  /** Look at what was really drawn: a canvas can go black without the browser saying so. */
  private checkPicture() {
    const now = performance.now();
    if (now < this.probeAt) return;
    this.probeAt = now + 1500;
    if (!this.probe) {
      const c = document.createElement('canvas');
      c.width = 16;
      c.height = 9;
      this.probe = c.getContext('2d', { willReadFrequently: true });
    }
    const p = this.probe;
    if (!p) return;
    p.clearRect(0, 0, 16, 9);
    p.drawImage(this.screen, 0, 0, 16, 9);
    const d = p.getImageData(0, 0, 16, 9).data;
    this.black = d.some((v, i) => i % 4 !== 3 && v > 3) ? 0 : this.black + 1;
    if (this.black < 2) return;
    this.black = 0;
    this.startOver(true);
  }

  /** Recover from lost graphics memory. False while there's nothing to draw on. */
  private heal(): boolean {
    const gone = (g: Ctx | null | undefined) => !!g?.isContextLost?.();
    if (gone(this.g) || gone(this.cache?.c.getContext('2d'))) {
      const now = performance.now();
      this.lostAt ||= now;
      if (now - this.lostAt < 1200) return false;
      // the browser isn't giving it back: start again, the second time without the GPU
      this.startOver(++this.swaps > 1);
    }
    this.lostAt = 0;
    if (this.wiped) {
      this.wiped = false;
      this.grain = grainTile(256);
      this.grainPat = this.g.createPattern(this.grain, 'repeat');
      this.cache = null;
      this.bits.wiped();
    }
    return true;
  }

  /** Design px per local unit for an object. */
  itemScale(def: ObjectDef, item: ItemDef) {
    return (def.height * CONFIG.objectScale * U) / item.h;
  }

  /** CSS px per design px. */
  get scale() {
    return this.view.k;
  }

  /** The lever grip the player is meant to use, in CSS px. */
  leverPoint(lever: number) {
    const p = this.portrait ? floorGrip(lever) : wallGrip(lever);
    const q = this.project(p.x, p.y);
    return { ...q, r: (this.portrait ? 74 : 44) * this.view.k };
  }

  setInsets(right: number, bottom: number, top: number) {
    this.insets = { right, bottom, top };
    this.computeViews();
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    this.w = Math.max(1, r.width || window.innerWidth);
    this.h = Math.max(1, r.height || window.innerHeight);
    // cap the backing store (~4 MP, ~2 MP on low) so big high-density screens stay smooth
    const budget = this.low ? 2.2e6 : 4.2e6;
    this.dpr = Math.max(0.75, Math.min(window.devicePixelRatio || 1, this.low ? 1.25 : 2, Math.sqrt(budget / (this.w * this.h))));
    this.screen.width = Math.round(this.w * this.dpr);
    this.screen.height = Math.round(this.h * this.dpr);
    this.computeViews();
  }

  setLowQuality(low: boolean) {
    this.low = low;
    this.resize();
  }

  private computeViews() {
    const { right, bottom, top } = this.insets;
    const aw = Math.max(200, this.w - right);
    const ah = Math.max(200, this.h - top - bottom);
    const portrait = aw / ah < 0.95;
    this.portrait = portrait;
    const f = portrait ? FOCUS_PORTRAIT : FOCUS;
    const fw = f.x1 - f.x0, fh = f.y1 - f.y0;
    const k = Math.min(aw / fw, ah / fh);
    const cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2;
    this.play = { k, ox: aw / 2 - cx * k, oy: top + ah / 2 - cy * k };
    // title screen: press to the right of the wordmark (landscape) or below it (portrait)
    const fullPortrait = this.w / this.h < 0.95;
    if (fullPortrait) {
      const hk = Math.min(this.w / (FOCUS_PORTRAIT.x1 - FOCUS_PORTRAIT.x0), (this.h * 0.62) / 1000) * 1.02;
      this.hero = { k: hk, ox: this.w / 2 - CX * hk, oy: this.h - 1000 * hk + 10 };
    } else {
      const hk = Math.min((this.w * 0.62) / 1100, this.h / 1010);
      this.hero = { k: hk, ox: this.w * 0.64 - CX * hk, oy: this.h / 2 - 500 * hk };
    }
    this.cache = null;
  }

  /** Design px → CSS px (for HUD popups). */
  project(x: number, y: number) {
    const v = this.view;
    return { x: v.ox + x * v.k + this.shakeOff.x, y: v.oy + y * v.k + this.shakeOff.y };
  }
  /** World units (sim space: x right of the press centre, y up from the bed) → CSS px. */
  projectWorld(x: number, y: number) {
    return this.project(CX + x * U, BED_Y - y * U);
  }

  shake(amount: number) {
    this.trauma = Math.min(1, this.trauma + amount * this.motion);
  }
  /** Something heavy landed: the whole view drops and springs back. */
  thump(k: number) {
    this.bumpV += 240 * k * this.motion;
    this.punch = Math.min(1, this.punch + k * 0.7 * this.motion);
  }
  rumble(a: number) {
    this.rumbleAmt = Math.max(this.rumbleAmt, a * this.motion);
  }

  update(dt: number) {
    this.trauma = Math.max(0, this.trauma - CONFIG.fx.shakeDecay * dt * 0.5);
    this.shakeT += dt;
    const h = Math.min(dt, 1 / 30);
    this.bumpV += (-this.bumpY * 620 - this.bumpV * 17) * h;
    this.bumpY += this.bumpV * h;
    this.punch *= Math.exp(-7 * dt);
    const t2 = this.trauma * this.trauma + this.rumbleAmt * 0.4;
    this.rumbleAmt = 0;
    const amp = CONFIG.fx.shakeMaxAmp * U * 0.55 * this.view.k * t2;
    const n = (f: number, o: number) => Math.sin(this.shakeT * f + o) * 0.6 + Math.sin(this.shakeT * f * 2.3 + o * 3) * 0.4;
    this.shakeOff = { x: amp * n(37, 1), y: amp * n(43, 7) * 0.8 + this.bumpY * this.view.k };
  }

  // ---------------------------------------------------------------- background cache
  private buildCache(levels: Levels, prestige: number, room: RoomState) {
    const v = this.play;
    const margin = 260;
    const x0 = Math.floor(Math.min(-v.ox / v.k, -this.hero.ox / this.hero.k) - margin);
    const x1 = Math.ceil(Math.max((this.w - v.ox) / v.k, (this.w - this.hero.ox) / this.hero.k) + margin);
    const y0 = Math.floor(Math.min(-v.oy / v.k, -this.hero.oy / this.hero.k) - 120);
    const y1 = Math.ceil(Math.max((this.h - v.oy) / v.k, (this.h - this.hero.oy) / this.hero.k) + 120);
    let res = Math.max(v.k, this.hero.k) * this.dpr;
    const maxPx = this.low ? 3000 : 6000;
    res = Math.min(res, maxPx / (x1 - x0), maxPx / (y1 - y0));
    const c = makeCanvas((x1 - x0) * res, (y1 - y0) * res);
    const g = c.getContext('2d')!;
    g.setTransform(res, 0, 0, res, -x0 * res, -y0 * res);
    drawRoomStatic(g, room, x0, x1, y0, y1);
    drawHatch(g);
    drawMachineStatic(g, levels, prestige);
    // things that used to be full-screen passes every frame, baked in once
    drawLampLight(g, 0);
    const vcx = (this.w / 2 - v.ox) / v.k, vcy = (this.h * 0.47 - v.oy) / v.k;
    const vr = Math.hypot(this.w, this.h) / v.k;
    const vg = g.createRadialGradient(vcx, vcy, Math.min(this.w, this.h) * 0.35 / v.k, vcx, vcy, vr * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.5)');
    g.fillStyle = vg;
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
    if (!this.low && this.grainPat) {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'overlay';
      g.globalAlpha = 0.06;
      g.fillStyle = this.grainPat;
      g.fillRect(0, 0, c.width, c.height);
      g.restore();
    }
    this.cache = { c, x0, y0, w: x1 - x0, h: y1 - y0, key: '' };
  }

  invalidate() {
    this.cache = null;
  }

  // ---------------------------------------------------------------- frame
  render(f: FrameState) {
    if (!this.heal()) return;
    const g = this.g;
    const L = f.machine.levels;
    const key = JSON.stringify(L) + '|' + f.machine.prestige + '|' + f.room.diamondOwned;
    if (!this.cache || this.cache.key !== key) {
      this.buildCache(L, f.machine.prestige, f.room);
      this.cache!.key = key;
    }
    // camera: blend play ↔ title, push in with finale tension
    const b = f.landing;
    const ease = b * b * (3 - 2 * b);
    let k = lerp(this.play.k, this.hero.k, ease);
    let ox = lerp(this.play.ox, this.hero.ox, ease);
    let oy = lerp(this.play.oy, this.hero.oy, ease);
    if (f.tension > 0) {
      const z = 1 + 0.3 * f.tension * (this.motion < 1 ? 0.35 : 1);
      const ax = CX, ay = BED_Y - 140;
      const sx = ox + ax * k, sy = oy + ay * k;
      // keep the anchor near where it was, drifting toward the middle of the free area
      const tx = lerp(sx, (this.w - this.insets.right) / 2, 0.4 * f.tension);
      const ty = lerp(sy, this.insets.top + (this.h - this.insets.top - this.insets.bottom) * 0.58, 0.4 * f.tension);
      k *= z;
      ox = tx - ax * k;
      oy = ty - ay * k;
    }
    if (this.punch > 0.002) {
      const z = 1 + 0.035 * this.punch;
      ox -= CX * k * (z - 1);
      oy -= (BED_Y - 60) * k * (z - 1);
      k *= z;
    }
    this.view = { k, ox, oy };
    const sx = ox + this.shakeOff.x, sy = oy + this.shakeOff.y;
    const D = this.dpr;
    g.setTransform(D * k, 0, 0, D * k, D * sx, D * sy);
    g.imageSmoothingEnabled = true;

    const cache = this.cache!;
    g.drawImage(cache.c, cache.x0, cache.y0, cache.w, cache.h);
    this.bits.drawStains(g);
    const viewX0 = -sx / k - 40;
    drawRoomDynamic(g, f.room, f.time, f.magnetPulse, f.dim);
    drawConveyor(g, f.machine.beltOffset, Math.min(viewX0, -200));
    drawMachineLive(g, f.machine);

    // bin contents
    g.save();
    g.beginPath();
    g.rect(GEO.binX0, GEO.binTop, GEO.binX1 - GEO.binX0, GEO.binBottom - GEO.binTop);
    g.clip();
    const shake = f.machine.binShake > 0 ? Math.sin(f.machine.binShake * 60) * 4 * f.machine.binShake : 0;
    g.translate(shake, 0);
    this.bits.drawPile(g);
    this.bits.drawPieces(g, 'bin');
    g.restore();
    drawBinFront(g, f.machine);
    drawBed(g, f.machine);
    if (f.tag) drawTag(g, f.tag.name, f.tag.price, f.tag.golden, f.time);

    // objects
    for (const e of f.exiting) this.drawView(g, e, f.time);
    if (f.item) this.drawView(g, f.item, f.time);
    for (const c of f.crates) c.draw(g);
    this.bits.drawPieces(g, 'back');
    drawPlate(g, f.machine);
    this.bits.drawPlateStains(g);
    drawAppraiser(g, f.machine, f.item ? (f.item.def.height * CONFIG.objectScale * f.item.s) : 0);
    drawLever(g, f.machine);
    this.bits.drawPieces(g, 'front');
    this.bits.drawParticles(g);
    const it = f.item ?? f.exiting[0] ?? null;
    if (it) {
      const def = it.inst;
      drawCurtain(g, it.x, def.w, def.h * it.s, f.time);
    } else drawCurtain(g, -9999, 0, 0, f.time);

    // heat haze around the plate
    if (f.heat01 > 0.55) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const a = (f.heat01 - 0.55) * 0.5;
      const y = BED_Y - f.machine.plateY * U;
      const gr = g.createRadialGradient(CX, y, 20, CX, y, 420);
      gr.addColorStop(0, `rgba(255,90,30,${a})`);
      gr.addColorStop(1, 'rgba(255,90,30,0)');
      g.fillStyle = gr;
      g.fillRect(CX - 440, y - 440, 880, 880);
      g.restore();
    }

    if (this.portrait) drawFloorLever(g, f.machine);

    // finale darkness with a spotlight on the press
    if (f.dim > 0.005) {
      const cx = CX, cy = BED_Y - 120;
      const gr = g.createRadialGradient(cx, cy, 140, cx, cy, 760);
      gr.addColorStop(0, `rgba(4,5,8,${f.dim * 0.15})`);
      gr.addColorStop(0.45, `rgba(4,5,8,${f.dim * 0.75})`);
      gr.addColorStop(1, `rgba(4,5,8,${Math.min(0.97, f.dim * 1.1)})`);
      g.fillStyle = gr;
      g.fillRect(-sx / k - 10, -sy / k - 10, this.w / k + 20, this.h / k + 20);
    }

    // screen-space post
    g.setTransform(D, 0, 0, D, 0, 0);
    if (f.flash > 0.003) {
      const [r, gg, bb] = f.flashColor;
      g.fillStyle = `rgba(${(r * 255) | 0},${(gg * 255) | 0},${(bb * 255) | 0},${Math.min(0.85, f.flash) * 0.55})`;
      g.globalCompositeOperation = 'screen';
      g.fillRect(0, 0, this.w, this.h);
      g.globalCompositeOperation = 'source-over';
    }
    this.checkPicture();
  }

  private drawView(g: Ctx, v: ItemView, time: number) {
    const def = v.inst;
    const scale = this.itemScale(v.def, def);
    g.save();
    if (v.alpha !== undefined) g.globalAlpha = clamp(v.alpha, 0, 1);
    const y = BED_Y + (v.dy ?? 0);
    if (v.rot) {
      g.translate(v.x, y - (def.h * scale) / 2);
      g.rotate(v.rot);
      g.translate(-v.x, -(y - (def.h * scale) / 2));
    }
    // contact shadow
    const ex = def.soft.extent();
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath();
    g.ellipse(v.x + ((ex.x0 + ex.x1) / 2) * scale, y + 2, ((ex.x1 - ex.x0) * scale) / 2 + 4, 7, 0, 0, Math.PI * 2);
    g.fill();
    drawItem(g, def, v.x, y, { d: v.damage, t: time, strain: v.strain }, this.painter, v.golden, scale);
    g.restore();
  }
}

export { FLOOR_Y };
