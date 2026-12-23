// Sound modelling: every effect and instrument is computed into a buffer from a small physical
// model (struck modes, plucked strings, grains of breaking material, filtered air). No samples.
// Pure functions, no Web Audio, so they can be measured and tested outside a browser.

export const SR = 44100;
export type Rand = () => number;
export type Buf = Float32Array;

const TAU = Math.PI * 2;
const make = (sec: number): Buf => new Float32Array(Math.ceil(sec * SR));
const between = (r: Rand, a: number, b: number) => a + (b - a) * r();

/** Two-pole state-variable filter, one sample at a time. */
class Svf {
  private lo = 0;
  private ba = 0;
  hp = 0;
  step(x: number, freq: number, q: number) {
    const f = 2 * Math.sin(Math.PI * Math.min(0.16, freq / SR / 1));
    this.lo += f * this.ba;
    this.hp = x - this.lo - this.ba / q;
    this.ba += f * this.hp;
    return this;
  }
  get lp() {
    return this.lo;
  }
  get bp() {
    return this.ba;
  }
}

/** Struck resonant body: a bank of decaying partials. */
function modes(out: Buf, at: number, r: Rand, o: { f: number; ratios: number[]; decay: number; gain: number; tilt?: number; bend?: number }) {
  const start = Math.floor(at * SR);
  o.ratios.forEach((ratio, i) => {
    const f = o.f * ratio * (1 + (r() - 0.5) * 0.03);
    if (f > 15000) return;
    const d = o.decay / (1 + i * (o.tilt ?? 0.45));
    const a = (o.gain * (0.55 + r() * 0.6)) / (1 + i * 0.35);
    const n = Math.min(out.length - start, Math.floor(d * 6 * SR));
    let ph = r() * TAU * 0.1;
    for (let k = 0; k < n; k++) {
      const t = k / SR;
      const env = Math.exp(-t / d) * Math.min(1, k / 18);
      ph += (TAU * f * (1 + (o.bend ?? 0) * Math.exp(-t * 18))) / SR;
      out[start + k] += Math.sin(ph) * env * a;
    }
  });
}

/** A burst of filtered noise with a moving cutoff. */
function air(out: Buf, at: number, r: Rand, o: { dur: number; f0: number; f1: number; q?: number; gain: number; attack?: number; mode?: 'lp' | 'bp' | 'hp'; curve?: number }) {
  const start = Math.floor(at * SR);
  const n = Math.min(out.length - start, Math.floor(o.dur * SR));
  const flt = new Svf();
  const atk = Math.max(1, (o.attack ?? 0.002) * SR);
  const m = o.mode ?? 'lp';
  for (let k = 0; k < n; k++) {
    const t = k / n;
    const f = o.f0 * Math.pow(o.f1 / o.f0, t);
    flt.step(r() * 2 - 1, f, o.q ?? 0.8);
    const v = m === 'lp' ? flt.lp : m === 'bp' ? flt.bp : flt.hp;
    out[start + k] += v * o.gain * Math.min(1, k / atk) * Math.pow(1 - t, o.curve ?? 2.2);
  }
}

/** Body thump: a sine that drops in pitch. */
function thump(out: Buf, at: number, o: { f0: number; f1: number; dur: number; gain: number }) {
  const start = Math.floor(at * SR);
  const n = Math.min(out.length - start, Math.floor(o.dur * SR));
  let ph = 0;
  for (let k = 0; k < n; k++) {
    const t = k / n;
    ph += (TAU * (o.f1 + (o.f0 - o.f1) * Math.exp(-t * 7))) / SR;
    out[start + k] += Math.sin(ph) * o.gain * Math.min(1, k / 30) * Math.pow(1 - t, 1.8);
  }
}

/** Material breaking up: many tiny events, thick at first and thinning out. */
function grains(at: number, r: Rand, n: number, span: number, shape: number, f: (t: number, u: number) => void) {
  for (let i = 0; i < n; i++) {
    const u = Math.pow(r(), shape);
    f(at + u * span, u);
  }
}

/** Soft clip and set the peak. */
function finish(b: Buf, peak: number, drive = 1.6): Buf {
  let dc = 0;
  for (let i = 0; i < b.length; i++) dc += b[i];
  dc /= b.length;
  let m = 0;
  for (let i = 0; i < b.length; i++) m = Math.max(m, Math.abs(b[i] - dc));
  if (m === 0) return b;
  const k = drive / m;
  const norm = peak / Math.tanh(drive);
  const fade = Math.min(b.length, 400);
  for (let i = 0; i < b.length; i++) {
    b[i] = Math.tanh((b[i] - dc) * k) * norm;
    if (i > b.length - fade) b[i] *= (b.length - i) / fade;
  }
  return b;
}

// Mode ratios for different bodies
const SHEET = [1, 1.59, 2.14, 2.83, 3.51, 4.46, 5.33, 6.7, 8.2];
const BAR = [1, 2.756, 5.404, 8.933];
const PLATE = [1, 1.41, 2.09, 2.56, 3.02, 3.9, 4.75];
const BELL = [0.5, 1, 1.2, 1.5, 2, 2.74, 3.76, 5.1];
const CLAY = [1, 1.83, 2.61, 3.4, 4.9];

export interface Sound {
  /** how many different takes to make */
  n: number;
  make: (r: Rand) => Buf;
}

export const SFX = {
  // ---- thin metal
  tinTick: { n: 6, make: (r) => {
    const b = make(0.16);
    air(b, 0, r, { dur: 0.03, f0: 5200, f1: 2600, gain: 0.9, mode: 'bp', q: 1.6 });
    modes(b, 0, r, { f: between(r, 900, 1900), ratios: SHEET, decay: 0.018, gain: 0.35 });
    return finish(b, 0.5);
  } },
  tinCrunch: { n: 5, make: (r) => {
    const b = make(0.42);
    const body = between(r, 380, 620);
    grains(0, r, 26, 0.24, 1.7, (t, u) => {
      air(b, t, r, { dur: between(r, 0.008, 0.03), f0: between(r, 2500, 7000), f1: 1800, gain: (1 - u * 0.6) * between(r, 0.4, 1), mode: 'bp', q: 1.3 });
      if (r() < 0.6) modes(b, t, r, { f: body * between(r, 0.8, 2.4), ratios: SHEET, decay: between(r, 0.012, 0.035), gain: 0.3 });
    });
    air(b, 0, r, { dur: 0.16, f0: 1600, f1: 300, gain: 0.7 });
    thump(b, 0, { f0: 210, f1: 90, dur: 0.16, gain: 0.5 });
    return finish(b, 0.8, 2.2);
  } },
  tinClatter: { n: 5, make: (r) => {
    const b = make(0.55);
    modes(b, 0, r, { f: between(r, 520, 820), ratios: SHEET, decay: 0.07, gain: 0.6, bend: 0.04 });
    air(b, 0, r, { dur: 0.05, f0: 4200, f1: 1500, gain: 0.5, mode: 'bp' });
    let t = between(r, 0.05, 0.09), g = 0.4;
    while (t < 0.4) {
      modes(b, t, r, { f: between(r, 600, 1100), ratios: SHEET, decay: 0.03, gain: g });
      g *= 0.62;
      t += between(r, 0.035, 0.08);
    }
    return finish(b, 0.6);
  } },
  spray: { n: 2, make: (r) => {
    const b = make(1.1);
    const f = new Svf(), g = new Svf();
    let s = 0;
    for (let i = 0; i < b.length; i++) {
      const t = i / b.length;
      if (i % 220 === 0) s += (r() - s) * 0.5;
      const x = r() * 2 - 1;
      b[i] = (f.step(x, 5200 - 2200 * t, 0.8).hp * 0.35 + g.step(x, 2600 - 1200 * t, 1.6).bp * 0.6) * (0.6 + 0.5 * s) * Math.min(1, i / 300) * Math.pow(1 - t, 1.5);
    }
    return finish(b, 0.45, 1);
  } },
  // ---- heavy metal
  groan: { n: 4, make: (r) => {
    // stick-slip: a slow buzzing pitch through a metal body
    const b = make(0.75);
    const f0 = between(r, 60, 105), up = between(r, 0.75, 1.5);
    const m = [1, 2, 3, 4].map(() => new Svf());
    const fr = m.map((_, i) => between(r, 220, 420) * (i * 0.95 + 1));
    let ph = 0, w = 0;
    for (let i = 0; i < b.length; i++) {
      const t = i / b.length;
      if (i % 300 === 0) w += (r() - 0.5 - w) * 0.4;
      ph += (f0 * (1 + (up - 1) * t) * (1 + w * 0.35)) / SR;
      const saw = 1 - 2 * (ph % 1);
      const x = saw * saw * saw + (r() - 0.5) * 0.3;
      let y = 0;
      m.forEach((flt, k) => (y += flt.step(x, fr[k], 9).bp / (k + 1)));
      b[i] = y * Math.sin(Math.PI * Math.pow(t, 0.7));
    }
    return finish(b, 0.55, 1.4);
  } },
  clank: { n: 5, make: (r) => {
    const b = make(0.7);
    modes(b, 0, r, { f: between(r, 260, 480), ratios: PLATE, decay: 0.12, gain: 0.7, bend: 0.03 });
    modes(b, 0, r, { f: between(r, 1300, 2100), ratios: BAR, decay: 0.05, gain: 0.25 });
    air(b, 0, r, { dur: 0.03, f0: 3800, f1: 1200, gain: 0.8, mode: 'bp' });
    thump(b, 0, { f0: 170, f1: 70, dur: 0.14, gain: 0.6 });
    return finish(b, 0.75);
  } },
  metalCrunch: { n: 4, make: (r) => {
    const b = make(0.7);
    thump(b, 0, { f0: 130, f1: 48, dur: 0.3, gain: 1.1 });
    grains(0, r, 18, 0.3, 1.8, (t, u) => {
      modes(b, t, r, { f: between(r, 180, 900), ratios: PLATE, decay: between(r, 0.02, 0.09), gain: 0.4 * (1 - u * 0.5) });
      air(b, t, r, { dur: 0.03, f0: between(r, 1500, 4200), f1: 900, gain: 0.5, mode: 'bp' });
    });
    air(b, 0, r, { dur: 0.35, f0: 900, f1: 140, gain: 0.9 });
    return finish(b, 0.85, 2.4);
  } },
  // ---- flesh and liquid
  squelch: { n: 6, make: (r) => {
    const b = make(0.38);
    const f = new Svf(), g = new Svf();
    const base = between(r, 320, 620), sweep = between(r, 0.5, 2.2), wob = between(r, 14, 34);
    for (let i = 0; i < b.length; i++) {
      const t = i / b.length;
      const w = 0.5 + 0.5 * Math.sin(TAU * wob * (i / SR) + 3 * t);
      const x = (r() * 2 - 1) * (0.25 + w * w);
      const c = base * Math.pow(sweep, t) * (0.7 + 0.7 * w);
      b[i] = (f.step(x, c, 4.5).bp + g.step(x, c * 2.3, 5).bp * 0.4) * Math.min(1, i / 200) * Math.pow(1 - t, 1.3);
    }
    grains(0.02, r, 5, 0.25, 1, (t) => bubble(b, t, r, 0.22));
    return finish(b, 0.6, 1.8);
  } },
  melonCrack: { n: 4, make: (r) => {
    // rind splitting: woody snap with a hollow body, then wet
    const b = make(0.4);
    modes(b, 0, r, { f: between(r, 170, 250), ratios: [1, 1.7, 2.5, 3.3], decay: 0.035, gain: 0.9, bend: 0.25 });
    grains(0, r, 9, 0.09, 1.4, (t) => air(b, t, r, { dur: 0.014, f0: between(r, 1400, 3600), f1: 900, gain: 0.9, mode: 'bp', q: 1.2 }));
    air(b, 0.03, r, { dur: 0.3, f0: 900, f1: 240, gain: 0.5, q: 2 });
    return finish(b, 0.75, 2);
  } },
  melonBurst: { n: 4, make: (r) => {
    const b = make(1.25);
    thump(b, 0, { f0: 150, f1: 42, dur: 0.38, gain: 1.3 });
    air(b, 0, r, { dur: 0.42, f0: 3200, f1: 220, gain: 1.4, curve: 1.8 });
    grains(0, r, 14, 0.12, 1.5, (t) => air(b, t, r, { dur: 0.02, f0: between(r, 1200, 3800), f1: 700, gain: 1, mode: 'bp' }));
    // slop raining down afterwards
    grains(0.12, r, 26, 0.95, 1.5, (t, u) => {
      air(b, t, r, { dur: between(r, 0.03, 0.09), f0: between(r, 500, 1500), f1: 260, gain: 0.5 * (1 - u * 0.75), q: 2.2, attack: 0.004 });
      if (r() < 0.5) bubble(b, t, r, 0.18 * (1 - u * 0.6));
    });
    return finish(b, 0.95, 2.2);
  } },
  splat: { n: 6, make: (r) => {
    const b = make(0.24);
    air(b, 0, r, { dur: 0.12, f0: between(r, 1000, 2100), f1: 260, gain: 1, q: 1.6, attack: 0.003 });
    thump(b, 0, { f0: 170, f1: 80, dur: 0.08, gain: 0.4 });
    bubble(b, 0.03, r, 0.2);
    return finish(b, 0.5);
  } },
  // ---- rubber
  squeak: { n: 5, make: (r) => {
    const b = make(0.42);
    const f0 = between(r, 620, 900), rise = between(r, 1.25, 1.9), rate = between(r, 24, 42);
    let ph = 0;
    const f = new Svf();
    for (let i = 0; i < b.length; i++) {
      const t = i / b.length;
      const bend = f0 * (1 + (rise - 1) * Math.sin(Math.PI * Math.pow(t, 0.8)));
      ph += (TAU * bend * (1 + 0.05 * Math.sin((TAU * rate * i) / SR))) / SR;
      const reed = Math.tanh(3 * Math.sin(ph) + 1.2 * Math.sin(2 * ph));
      b[i] = (f.step(reed, 2100, 2.2).bp + reed * 0.12 + (r() - 0.5) * 0.12) * Math.sin(Math.PI * Math.pow(t, 0.55));
    }
    return finish(b, 0.5, 1.2);
  } },
  rubberPop: { n: 3, make: (r) => {
    const b = make(0.6);
    thump(b, 0, { f0: 340, f1: 75, dur: 0.17, gain: 1.2 });
    air(b, 0, r, { dur: 0.09, f0: 3800, f1: 500, gain: 1.1 });
    // the last of the air wheezing out
    air(b, 0.06, r, { dur: 0.5, f0: 2600, f1: 1100, gain: 0.45, mode: 'bp', q: 3, attack: 0.03 });
    return finish(b, 0.8, 1.9);
  } },
  boing: { n: 4, make: (r) => {
    const b = make(0.28);
    let ph = 0;
    const f0 = between(r, 120, 175);
    for (let i = 0; i < b.length; i++) {
      const t = i / b.length;
      ph += (TAU * f0 * (1 + 0.5 * t + 0.12 * Math.sin(i * 0.004))) / SR;
      b[i] = Math.sin(ph + 0.6 * Math.sin(2 * ph)) * Math.min(1, i / 120) * Math.pow(1 - t, 2);
    }
    air(b, 0, r, { dur: 0.04, f0: 1400, f1: 400, gain: 0.5 });
    return finish(b, 0.55);
  } },
  // ---- brittle things
  dryCrack: { n: 6, make: (r) => {
    const b = make(0.3);
    grains(0, r, 7, 0.05, 1.6, (t, u) => {
      air(b, t, r, { dur: 0.01, f0: between(r, 2600, 7500), f1: 1900, gain: 1 - u * 0.5, mode: 'bp', q: 1.1 });
      modes(b, t, r, { f: between(r, 700, 1700), ratios: CLAY, decay: 0.012, gain: 0.4 });
    });
    thump(b, 0, { f0: 260, f1: 110, dur: 0.07, gain: 0.6 });
    return finish(b, 0.75, 2);
  } },
  ceramicBreak: { n: 4, make: (r) => {
    const b = make(0.95);
    thump(b, 0, { f0: 230, f1: 85, dur: 0.16, gain: 0.8 });
    air(b, 0, r, { dur: 0.09, f0: 6500, f1: 1500, gain: 1 });
    grains(0, r, 40, 0.7, 2.2, (t, u) => modes(b, t, r, { f: between(r, 900, 3600), ratios: CLAY, decay: between(r, 0.008, 0.03), gain: 0.5 * (1 - u * 0.75) }));
    return finish(b, 0.85, 2);
  } },
  glassBreak: { n: 4, make: (r) => {
    const b = make(1.3);
    air(b, 0, r, { dur: 0.07, f0: 6800, f1: 3000, gain: 1, mode: 'bp' });
    grains(0, r, 64, 1.05, 2.3, (t, u) => modes(b, t, r, { f: between(r, 2200, 7200), ratios: BAR, decay: between(r, 0.015, 0.09), gain: 0.35 * (1 - u * 0.7) }));
    thump(b, 0, { f0: 240, f1: 120, dur: 0.08, gain: 0.4 });
    return finish(b, 0.7, 1.7);
  } },
  tink: { n: 6, make: (r) => {
    const b = make(0.25);
    modes(b, 0, r, { f: between(r, 2600, 5600), ratios: BAR, decay: 0.04, gain: 0.7 });
    return finish(b, 0.4, 1);
  } },
  clayTick: { n: 5, make: (r) => {
    const b = make(0.14);
    modes(b, 0, r, { f: between(r, 1100, 2500), ratios: CLAY, decay: 0.014, gain: 0.8 });
    air(b, 0, r, { dur: 0.012, f0: 4200, f1: 2000, gain: 0.5, mode: 'bp' });
    return finish(b, 0.5);
  } },
  woodCrack: { n: 5, make: (r) => {
    const b = make(0.45);
    grains(0, r, 12, 0.2, 1.8, (t, u) => {
      modes(b, t, r, { f: between(r, 260, 760), ratios: [1, 2.3, 3.9, 5.2], decay: 0.018, gain: 0.7 * (1 - u * 0.5) });
      air(b, t, r, { dur: 0.012, f0: between(r, 1600, 4600), f1: 1200, gain: 0.7, mode: 'bp' });
    });
    return finish(b, 0.7, 2);
  } },
  stoneBreak: { n: 4, make: (r) => {
    const b = make(1);
    thump(b, 0, { f0: 120, f1: 38, dur: 0.42, gain: 1.4 });
    air(b, 0, r, { dur: 0.5, f0: 2600, f1: 120, gain: 1.1 });
    grains(0, r, 34, 0.75, 1.9, (t, u) => air(b, t, r, { dur: between(r, 0.012, 0.05), f0: between(r, 500, 2800), f1: 300, gain: 0.9 * (1 - u * 0.7), mode: 'bp', q: 1.2 }));
    return finish(b, 0.95, 2.4);
  } },
  stoneKnock: { n: 5, make: (r) => {
    const b = make(0.2);
    thump(b, 0, { f0: between(r, 190, 300), f1: 90, dur: 0.09, gain: 0.9 });
    air(b, 0, r, { dur: 0.04, f0: between(r, 1200, 2600), f1: 500, gain: 0.8, mode: 'bp' });
    return finish(b, 0.6);
  } },
  // ---- money and bits
  coin: { n: 6, make: (r) => {
    const b = make(0.4);
    modes(b, 0, r, { f: between(r, 2300, 3300), ratios: [1, 1.52, 2.44, 2.9], decay: 0.085, gain: 0.6, tilt: 0.3 });
    if (r() < 0.5) modes(b, between(r, 0.04, 0.09), r, { f: between(r, 2300, 3300), ratios: [1, 1.52, 2.44], decay: 0.04, gain: 0.3 });
    return finish(b, 0.42, 1);
  } },
  spring: { n: 3, make: (r) => {
    const b = make(0.8);
    let ph = 0;
    const f0 = between(r, 240, 400);
    for (let i = 0; i < b.length; i++) {
      const t = i / SR;
      ph += (TAU * f0 * (1 + 0.35 * Math.sin(TAU * 13 * t) * Math.exp(-t * 4))) / SR;
      b[i] = (Math.sin(ph) + 0.5 * Math.sin(ph * 2.76) + 0.25 * Math.sin(ph * 5.4)) * Math.exp(-t * 6) * Math.min(1, i / 40);
    }
    return finish(b, 0.45, 1);
  } },
  bell: { n: 2, make: (r) => {
    const b = make(0.5);
    for (let k = 0; k < 7; k++) modes(b, k * 0.055, r, { f: 1720, ratios: BELL, decay: 0.09, gain: 0.35 });
    return finish(b, 0.4, 1);
  } },
  // ---- the machine
  slam: { n: 4, make: (r) => {
    // half a ton of steel meeting the bed
    const b = make(1.1);
    thump(b, 0, { f0: 105, f1: 34, dur: 0.6, gain: 1.6 });
    modes(b, 0, r, { f: between(r, 128, 165), ratios: PLATE, decay: 0.22, gain: 0.5 });
    modes(b, 0, r, { f: between(r, 900, 1300), ratios: BAR, decay: 0.05, gain: 0.16 });
    air(b, 0, r, { dur: 0.22, f0: 2400, f1: 150, gain: 1 });
    return finish(b, 0.95, 2.6);
  } },
  contact: { n: 4, make: (r) => {
    const b = make(0.35);
    thump(b, 0, { f0: 150, f1: 55, dur: 0.2, gain: 1 });
    air(b, 0, r, { dur: 0.07, f0: 1300, f1: 250, gain: 0.7 });
    modes(b, 0, r, { f: between(r, 240, 340), ratios: PLATE, decay: 0.045, gain: 0.25 });
    return finish(b, 0.7, 1.8);
  } },
  lever: { n: 3, make: (r) => {
    const b = make(0.26);
    for (let k = 0; k < 3; k++) modes(b, k * between(r, 0.03, 0.045), r, { f: between(r, 900, 1500), ratios: PLATE, decay: 0.014, gain: 0.4 + k * 0.2 });
    thump(b, 0.08, { f0: 220, f1: 100, dur: 0.09, gain: 0.7 });
    return finish(b, 0.5);
  } },
  trapdoor: { n: 3, make: (r) => {
    const b = make(0.5);
    modes(b, 0, r, { f: between(r, 330, 430), ratios: SHEET, decay: 0.07, gain: 0.5 });
    modes(b, between(r, 0.05, 0.09), r, { f: between(r, 250, 330), ratios: SHEET, decay: 0.09, gain: 0.5 });
    thump(b, 0.06, { f0: 160, f1: 70, dur: 0.15, gain: 0.6 });
    return finish(b, 0.55);
  } },
  tossAir: { n: 3, make: (r) => {
    const b = make(0.35);
    air(b, 0, r, { dur: 0.32, f0: 700, f1: 3400, gain: 1, mode: 'bp', q: 1, attack: 0.02 });
    thump(b, 0, { f0: 190, f1: 95, dur: 0.1, gain: 0.9 });
    return finish(b, 0.5);
  } },
  flutter: { n: 2, make: (r) => {
    const b = make(1.1);
    grains(0, r, 38, 1, 1.3, (t, u) => air(b, t, r, { dur: 0.045, f0: between(r, 2400, 5200), f1: 1800, gain: 0.5 * (1 - u * 0.6), mode: 'bp', attack: 0.012 }));
    return finish(b, 0.32, 1);
  } },
} satisfies Record<string, Sound>;

export type SfxName = keyof typeof SFX;

/** One bubble closing: a chirp upward. */
function bubble(out: Buf, at: number, r: Rand, gain: number) {
  const start = Math.floor(at * SR);
  const f0 = between(r, 260, 620), n = Math.min(out.length - start, Math.floor(between(r, 0.02, 0.05) * SR));
  let ph = 0;
  for (let k = 0; k < n; k++) {
    const t = k / n;
    ph += (TAU * f0 * (1 + 1.6 * t * t)) / SR;
    out[start + k] += Math.sin(ph) * gain * Math.sin(Math.PI * t);
  }
}

// ---------------------------------------------------------------- instruments
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** Plucked string (Karplus-Strong) with a chosen brightness and a little body. */
function pluck(r: Rand, midi: number, sec: number, bright: number, decay: number, body = 0): Buf {
  const b = make(sec);
  const f = hz(midi);
  const len = SR / f;
  const n = Math.floor(len);
  const frac = len - n;
  const line = new Float32Array(n + 2);
  let lp = 0;
  for (let i = 0; i < n + 1; i++) {
    lp += (r() * 2 - 1 - lp) * bright;
    line[i] = lp;
  }
  let p = 0, last = 0;
  const damp = Math.pow(0.001, 1 / (f * decay));
  for (let i = 0; i < b.length; i++) {
    const a = line[p], c = line[(p + 1) % (n + 1)];
    const v = a + (c - a) * (1 - frac);
    const y = damp * (0.5 * v + 0.5 * last);
    last = v;
    line[p] = y;
    p = (p + 1) % (n + 1);
    b[i] = v + body * Math.sin((TAU * f * i) / SR) * Math.exp((-i / SR) * 3) * 0.4;
  }
  return b;
}

export interface Instrument {
  /** recorded pitches; others are repitched from the nearest one */
  notes: number[];
  make: (r: Rand, midi: number) => Buf;
}

export const INSTRUMENTS = {
  /** upright bass: dark pluck, a little finger noise */
  bass: { notes: [28, 33, 38, 43], make: (r, m) => {
    const b = pluck(r, m, 1.5, 0.16, 1.6, 0.9);
    air(b, 0, r, { dur: 0.02, f0: 1800, f1: 600, gain: 0.05 });
    return finish(b, 0.8, 1.5);
  } },
  /** tine electric piano */
  keys: { notes: [48, 53, 58, 63, 68, 73], make: (r, m) => {
    const b = make(2.6);
    const f = hz(m);
    for (let i = 0; i < b.length; i++) {
      const t = i / SR;
      const mod = Math.sin(TAU * f * t) * (0.9 * Math.exp(-t * 2.4) + 0.12);
      const tine = Math.sin(TAU * f * 14 * t) * 0.07 * Math.exp(-t * 16);
      const trem = 1 - 0.14 * (0.5 + 0.5 * Math.sin(TAU * 4.6 * t));
      b[i] = (Math.sin(TAU * f * t + mod) + 0.2 * Math.sin(TAU * f * 2.003 * t) * Math.exp(-t * 3) + tine) * Math.exp(-t * 1.5) * Math.min(1, i / 90) * trem;
    }
    void r;
    return finish(b, 0.6, 0.9);
  } },
  /** vibraphone lead */
  vibes: { notes: [62, 67, 72, 77, 82], make: (r, m) => {
    const b = make(2.2);
    const f = hz(m);
    for (let i = 0; i < b.length; i++) {
      const t = i / SR;
      const trem = 1 - 0.22 * (0.5 + 0.5 * Math.sin(TAU * 5.4 * t));
      b[i] = (Math.sin(TAU * f * t) * Math.exp(-t * 2) + 0.3 * Math.sin(TAU * f * 3.98 * t) * Math.exp(-t * 7) + 0.1 * Math.sin(TAU * f * 9.7 * t) * Math.exp(-t * 26)) * trem * Math.min(1, i / 50);
    }
    void r;
    return finish(b, 0.6, 0.8);
  } },
  /** palm-muted guitar */
  guitar: { notes: [45, 50, 55, 60, 65], make: (r, m) => finish(pluck(r, m, 0.7, 0.5, 0.32, 0.3), 0.6, 1.4) },
  /** soft whistled lead, breath and all */
  whistle: { notes: [65, 70, 75, 80], make: (r, m) => {
    const b = make(2);
    const f = hz(m);
    let ph = 0;
    const flt = new Svf();
    for (let i = 0; i < b.length; i++) {
      const t = i / SR;
      const vib = 1 + 0.006 * Math.sin(TAU * 5.2 * t) * Math.min(1, t * 3);
      ph += (TAU * f * vib * (1 - 0.03 * Math.exp(-t * 30))) / SR;
      b[i] = (Math.sin(ph) + 0.08 * Math.sin(2 * ph) + flt.step(r() * 2 - 1, f, 14).bp * 0.12) * Math.min(1, t * 22);
    }
    return finish(b, 0.5, 0.7);
  } },
  kick: { notes: [36], make: (r) => {
    const b = make(0.42);
    thump(b, 0, { f0: 145, f1: 46, dur: 0.36, gain: 1 });
    air(b, 0, r, { dur: 0.012, f0: 2200, f1: 600, gain: 0.3 });
    return finish(b, 0.9, 1.4);
  } },
  snare: { notes: [38], make: (r) => {
    // brushes
    const b = make(0.3);
    air(b, 0, r, { dur: 0.24, f0: 5200, f1: 2200, gain: 0.8, mode: 'bp', q: 0.6, attack: 0.004 });
    modes(b, 0, r, { f: 188, ratios: [1, 1.6, 2.3], decay: 0.05, gain: 0.5 });
    return finish(b, 0.6, 1.2);
  } },
  rim: { notes: [37], make: (r) => {
    const b = make(0.1);
    modes(b, 0, r, { f: 1150, ratios: [1, 1.7, 2.9], decay: 0.014, gain: 0.8 });
    return finish(b, 0.5);
  } },
  hat: { notes: [42], make: (r) => {
    const b = make(0.09);
    air(b, 0, r, { dur: 0.06, f0: 7000, f1: 7000, gain: 1, mode: 'hp', q: 1, curve: 3 });
    return finish(b, 0.35, 0.9);
  } },
  openhat: { notes: [46], make: (r) => {
    const b = make(0.36);
    air(b, 0, r, { dur: 0.34, f0: 6500, f1: 6500, gain: 1, mode: 'hp', q: 1, curve: 2 });
    return finish(b, 0.3, 0.9);
  } },
  /** hammer on an anvil, somewhere in the building */
  anvil: { notes: [72], make: (r) => {
    const b = make(1);
    modes(b, 0, r, { f: 1046, ratios: BAR, decay: 0.2, gain: 0.6 });
    modes(b, 0, r, { f: 1568, ratios: [1, 1.5], decay: 0.1, gain: 0.25 });
    return finish(b, 0.4, 0.9);
  } },
  /** a valve letting go in time */
  valve: { notes: [60], make: (r) => {
    const b = make(0.34);
    air(b, 0, r, { dur: 0.32, f0: 5600, f1: 2800, gain: 1, mode: 'bp', q: 0.8, attack: 0.012 });
    return finish(b, 0.3, 0.9);
  } },
} satisfies Record<string, Instrument>;

export type InstrumentName = keyof typeof INSTRUMENTS;

/** Impulse response of a mid-size workshop: early slaps off hard walls, short dark tail. */
export function roomImpulse(r: Rand, sec = 1.1): [Buf, Buf] {
  const ch = (): Buf => {
    const b = make(sec);
    for (let k = 0; k < 9; k++) b[Math.floor(between(r, 0.006, 0.07) * SR)] += (r() < 0.5 ? -1 : 1) * between(r, 0.2, 0.6);
    let lp = 0;
    for (let i = 0; i < b.length; i++) {
      const t = i / SR;
      lp += (r() * 2 - 1 - lp) * (0.5 * Math.exp(-t * 3) + 0.1);
      b[i] += lp * Math.exp(-t * 5.5) * 0.5 * Math.min(1, t * 60);
    }
    return b;
  };
  return [ch(), ch()];
}

/** Convert to another sample rate. Echoes must match the device's own rate exactly, and that varies. */
export function resample(b: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return b;
  const out = new Float32Array(Math.max(1, Math.round((b.length * to) / from)));
  for (let i = 0; i < out.length; i++) {
    const x = (i * from) / to, k = Math.floor(x), f = x - k;
    out[i] = (b[k] ?? 0) * (1 - f) + (b[k + 1] ?? 0) * f;
  }
  return out;
}
