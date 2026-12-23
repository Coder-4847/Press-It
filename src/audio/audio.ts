import type { ObjectKind } from '../config';
import { CONFIG } from '../config';
import type { Material } from '../r2d/bits';
import { barSeconds, stepTime, TUNES } from './music';
import { INSTRUMENTS, resample, roomImpulse, SFX, SR, type Buf, type InstrumentName, type SfxName } from './synth';

type Dest = AudioNode;

interface ToneOpts {
  slide?: number; // target frequency multiplier at the end
  attack?: number;
  delay?: number;
  vib?: [number, number]; // rate Hz, depth Hz
  dest?: Dest;
  detune?: number;
}
interface NoiseOpts {
  type?: BiquadFilterType;
  f0: number;
  f1?: number;
  q?: number;
  gain: number;
  attack?: number;
  delay?: number;
  dest?: Dest;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const jit = (v: number, amt = 0.05) => v * (1 + (Math.random() - 0.5) * 2 * amt);

interface PlayOpts {
  gain?: number;
  /** playback rate: lower = bigger */
  rate?: number;
  jitter?: number;
  delay?: number;
  pan?: number;
  /** reverb send */
  wet?: number;
}

/** What each object sounds like while it's squeezed, when it suddenly gives, and when it goes. */
interface Voice {
  strain: [SfxName, number][];
  every: number;
  give: [SfxName, number, number?][];
  go: [SfxName, number, number?, number?][];
}
const VOICES: Record<ObjectKind, Voice> = {
  can: { strain: [['tinTick', 0.3]], every: 150, give: [['tinCrunch', 0.75]], go: [['tinCrunch', 0.9, 0.8], ['tinClatter', 0.3, 0.8, 0.05]] },
  duck: { strain: [['squeak', 0.28]], every: 420, give: [['squeak', 0.5], ['boing', 0.3]], go: [['rubberPop', 0.9], ['squeak', 0.5, 1.35, 0.05]] },
  melon: { strain: [['squelch', 0.3, ]], every: 190, give: [['melonCrack', 0.85], ['squelch', 0.5]], go: [['melonBurst', 1], ['squelch', 0.6, 0.8, 0.08], ['melonCrack', 0.6, 0.85]] },
  clock: { strain: [['groan', 0.16], ['tinTick', 0.24]], every: 240, give: [['tinCrunch', 0.6, 0.85], ['bell', 0.4]], go: [['tinCrunch', 0.8, 0.75], ['glassBreak', 0.55], ['spring', 0.55, 1, 0.08], ['bell', 0.4, 0.9, 0.05]] },
  bowling: { strain: [['stoneKnock', 0.2], ['dryCrack', 0.16]], every: 270, give: [['dryCrack', 0.8, 0.8], ['stoneKnock', 0.6]], go: [['stoneBreak', 0.95], ['ceramicBreak', 0.5, 0.7], ['dryCrack', 0.7, 0.7]] },
  tv: { strain: [['woodCrack', 0.24], ['tinTick', 0.15]], every: 230, give: [['woodCrack', 0.75], ['glassBreak', 0.2]], go: [['woodCrack', 0.8, 0.8], ['glassBreak', 0.75], ['stoneBreak', 0.4, 1.3]] },
  piggy: { strain: [['clayTick', 0.3]], every: 210, give: [['dryCrack', 0.7, 1.15], ['coin', 0.25]], go: [['ceramicBreak', 1], ['dryCrack', 0.6]] },
  engine: { strain: [['groan', 0.36]], every: 420, give: [['metalCrunch', 0.8], ['groan', 0.4]], go: [['metalCrunch', 1, 0.8], ['clank', 0.7, 0.8, 0.09], ['clank', 0.5, 1.1, 0.2]] },
  safe: { strain: [['groan', 0.4]], every: 460, give: [['metalCrunch', 0.8, 0.72], ['groan', 0.5]], go: [['metalCrunch', 1, 0.62], ['clank', 0.7, 0.6, 0.05], ['flutter', 0.7, 1, 0.15]] },
  gold: { strain: [['groan', 0.24], ['coin', 0.1]], every: 400, give: [['clank', 0.65, 0.65], ['groan', 0.3]], go: [['clank', 0.9, 0.55], ['metalCrunch', 0.7, 0.7], ['coin', 0.5, 0.8, 0.07]] },
  meteor: { strain: [['stoneKnock', 0.32], ['dryCrack', 0.2]], every: 240, give: [['stoneBreak', 0.6, 1.1], ['dryCrack', 0.7, 0.75]], go: [['stoneBreak', 1, 0.72], ['stoneBreak', 0.6, 1.1, 0.12], ['dryCrack', 0.8, 0.6]] },
  diamond: { strain: [['tink', 0.24]], every: 240, give: [['dryCrack', 0.7, 1.4], ['tink', 0.5]], go: [['glassBreak', 1, 0.8], ['glassBreak', 0.7, 1.2, 0.1]] },
};
/** Landing sound and level for a scrap of each material. */
const LAND: Record<Material, [SfxName, number]> = {
  tin: ['tinClatter', 0.6], metal: ['clank', 0.4], rubber: ['boing', 0.6], flesh: ['splat', 0.6], glass: ['tink', 0.35], ceramic: ['clayTick', 0.5],
  stone: ['stoneKnock', 0.6], wood: ['woodCrack', 0.35], paper: ['flutter', 0.05], coin: ['coin', 0.35], gold: ['clank', 0.5],
};

/** Fully procedural Web Audio engine: layered per-material sounds, strained motor, alarms. */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private muffle!: BiquadFilterNode;
  private musicGain!: GainNode;
  private musicLevel = 0.55;
  private musicDuck = 0;
  private musicOn = false;
  private musicTimer: number | undefined;
  private noiseBuf!: AudioBuffer;
  private volume = CONFIG.audio.masterVolume;
  private muted = false;
  private voices = 0;
  // modelled sounds: computed in small slices from page load, so nothing stalls on the first press
  private takes = new Map<string, (Buf | AudioBuffer)[]>();
  private jobs: (() => void)[] = [];
  private musicReady = false;
  private lastTake = new Map<string, number>();
  private room!: GainNode;
  private musicRoom!: GainNode;
  private pump!: GainNode;
  private tune = 0;
  private bar = 0;
  private barAt = 0;
  private energy = 0;

  // continuous voices
  private motorGain!: GainNode;
  private motorO1!: OscillatorNode;
  private motorO2!: OscillatorNode;
  private motorFilter!: BiquadFilterNode;
  private hissGain!: GainNode;
  private beltGain!: GainNode;
  private lastHit = 0;
  private lastStrain = 0;
  private lastCoin = 0;
  private coinChain = 0;

  constructor() {
    if (typeof Worker === 'undefined') return;
    try {
      const w = new Worker(new URL('./synthWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<{ key: string; buf?: Buf }>) => {
        if (e.data.buf) this.store(e.data.key, e.data.buf);
        else this.musicReady = true;
      };
      w.onerror = () => this.synthHere();
    } catch {
      this.synthHere();
    }
  }
  /** No worker available: do it here in small slices. */
  private synthHere() {
    if (this.jobs.length || this.musicReady) return;
    const r = Math.random;
    for (const [name, snd] of Object.entries(SFX)) for (let i = 0; i < Math.min(2, snd.n); i++) this.jobs.push(() => this.store('s:' + name, snd.make(r)));
    for (const [name, ins] of Object.entries(INSTRUMENTS)) for (const n of ins.notes) this.jobs.push(() => this.store(`i:${name}:${n}`, ins.make(r, n)));
    const work = () => {
      const t0 = performance.now();
      while (this.jobs.length && performance.now() - t0 < 5) this.jobs.shift()!();
      if (this.jobs.length) setTimeout(work, 14);
      else this.musicReady = true;
    };
    work();
  }
  private store(key: string, b: Buf) {
    const list = this.takes.get(key);
    if (list) list.push(b);
    else this.takes.set(key, [b]);
  }
  /** One of the takes, never the same one twice running. */
  private take(key: string): AudioBuffer | null {
    const list = this.takes.get(key);
    const c = this.ctx;
    if (!list || !c) return null;
    let i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === this.lastTake.get(key)) i = (i + 1) % list.length;
    this.lastTake.set(key, i);
    const b = list[i];
    if (!(b instanceof Float32Array)) return b;
    const ab = c.createBuffer(1, b.length, SR);
    ab.getChannelData(0).set(b);
    list[i] = ab;
    return ab;
  }
  private play(name: SfxName, o: PlayOpts = {}) {
    const c = this.ctx;
    if (!c || this.voices > 48) return;
    const b = this.take('s:' + name);
    if (!b) return;
    const src = c.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = (o.rate ?? 1) * jit(1, o.jitter ?? 0.09);
    const g = c.createGain();
    g.gain.value = (o.gain ?? 1) * jit(1, 0.12);
    src.connect(g).connect(this.sfx);
    let send: GainNode | null = null;
    if (o.wet !== 0) {
      send = c.createGain();
      send.gain.value = o.wet ?? 0.22;
      g.connect(send).connect(this.room);
    }
    this.voices++;
    src.onended = () => {
      this.voices--;
      src.disconnect();
      g.disconnect();
      send?.disconnect();
    };
    src.start(c.currentTime + (o.delay ?? 0));
  }
  /** Dip the music for a moment so a hit lands. */
  private punch(depth: number, back = 0.5) {
    const c = this.ctx;
    if (!c) return;
    const g = this.pump.gain, t = c.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(1 - depth, t, 0.012);
    g.setTargetAtTime(1, t + 0.09, back / 3);
  }

  /** Create / resume the context. Must be called from a user gesture. */
  /** safe mode: stay silent */
  off = false;
  unlock() {
    if (this.off) return;
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC({ latencyHint: 'interactive' });
      } catch {
        return;
      }
      this.build();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  setVolume(v: number) {
    this.volume = v;
    this.applyVolume();
  }
  setMuted(m: boolean) {
    this.muted = m;
    this.applyVolume();
  }
  get isMuted() {
    return this.muted;
  }
  private applyVolume() {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
  }

  /** Silence continuous voices (tab hidden / pause). */
  suspend() {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }
  resume() {
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private build() {
    const c = this.ctx!;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 6;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    this.sfx = c.createGain();
    this.sfx.gain.value = 1;
    // master low-pass: opens fully normally, closes during slow motion
    this.muffle = c.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 20000;
    this.muffle.Q.value = 0.5;
    this.sfx.connect(this.muffle);
    this.muffle.connect(comp);
    this.musicGain = c.createGain();
    this.musicGain.gain.value = 0;
    this.pump = c.createGain();
    this.musicGain.connect(this.pump).connect(this.sfx);
    // the workshop's own echo
    this.room = c.createGain();
    this.musicRoom = c.createGain();
    const conv = c.createConvolver();
    const [l, r] = roomImpulse(Math.random).map((b) => resample(b, SR, c.sampleRate));
    const ir = c.createBuffer(2, l.length, c.sampleRate);
    ir.getChannelData(0).set(l);
    ir.getChannelData(1).set(r);
    conv.buffer = ir;
    const wet = c.createGain();
    wet.gain.value = 0.9;
    this.room.connect(conv).connect(wet).connect(this.muffle);
    // music has its own quieter send, after its volume and dips
    const mc = c.createConvolver();
    mc.buffer = ir;
    const mw = c.createGain();
    mw.gain.value = 0.28;
    this.musicRoom.connect(mc).connect(mw).connect(this.musicGain);
    comp.connect(this.master);
    this.master.connect(c.destination);

    // 2 s of white noise, reused everywhere
    const len = c.sampleRate * 2;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // ---- hydraulic motor
    this.motorGain = c.createGain();
    this.motorGain.gain.value = 0;
    this.motorFilter = c.createBiquadFilter();
    this.motorFilter.type = 'lowpass';
    this.motorFilter.frequency.value = 420;
    this.motorFilter.Q.value = 1.4;
    this.motorO1 = c.createOscillator();
    this.motorO1.type = 'sawtooth';
    this.motorO1.frequency.value = 48;
    this.motorO2 = c.createOscillator();
    this.motorO2.type = 'square';
    this.motorO2.frequency.value = 96;
    const g2 = c.createGain();
    g2.gain.value = 0.35;
    this.motorO1.connect(this.motorFilter);
    this.motorO2.connect(g2).connect(this.motorFilter);
    this.motorFilter.connect(this.motorGain).connect(this.sfx);
    this.motorO1.start();
    this.motorO2.start();

    // ---- hiss (hydraulic fluid) and belt rumble and ambient
    const hiss = this.loopNoise(2600, 0.9, 'bandpass');
    this.hissGain = hiss.gain;
    hiss.gain.gain.value = 0;
    const belt = this.loopNoise(140, 0.7, 'lowpass');
    this.beltGain = belt.gain;
    belt.gain.gain.value = 0;
    const amb = this.loopNoise(90, 0.5, 'lowpass');
    amb.gain.gain.value = 0.035;
    const hum = c.createOscillator();
    hum.frequency.value = 50;
    const hg = c.createGain();
    hg.gain.value = 0.012;
    hum.connect(hg).connect(this.sfx);
    hum.start();

  }

  private loopNoise(freq: number, q: number, type: BiquadFilterType) {
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const gain = c.createGain();
    src.connect(f).connect(gain).connect(this.sfx);
    src.start(0, Math.random() * 1.5);
    return { gain, filter: f };
  }

  // ---------------------------------------------------------------- primitives
  private tone(freq: number, dur: number, type: OscillatorType, gain: number, o: ToneOpts = {}) {
    const c = this.ctx;
    if (!c || this.voices > 56) return;
    const t0 = c.currentTime + (o.delay ?? 0);
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * o.slide), t0 + dur);
    if (o.detune) osc.detune.value = o.detune;
    const g = c.createGain();
    const a = o.attack ?? 0.004;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(o.dest ?? this.sfx);
    let lfo: OscillatorNode | null = null;
    if (o.vib) {
      lfo = c.createOscillator();
      lfo.frequency.value = o.vib[0];
      const lg = c.createGain();
      lg.gain.value = o.vib[1];
      lfo.connect(lg).connect(osc.frequency);
      lfo.start(t0);
      lfo.stop(t0 + dur + 0.02);
    }
    this.voices++;
    osc.onended = () => {
      this.voices--;
      osc.disconnect();
      g.disconnect();
    };
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, o: NoiseOpts) {
    const c = this.ctx;
    if (!c || this.voices > 56) return;
    const t0 = c.currentTime + (o.delay ?? 0);
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = o.type ?? 'bandpass';
    f.frequency.setValueAtTime(o.f0, t0);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t0 + dur);
    f.Q.value = o.q ?? 0.9;
    const g = c.createGain();
    const a = o.attack ?? 0.003;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(o.dest ?? this.sfx);
    this.voices++;
    src.onended = () => {
      this.voices--;
      src.disconnect();
      g.disconnect();
    };
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + dur + 0.02);
  }

  // ---------------------------------------------------------------- continuous
  /**
   * moving: plate speed 0..1, load: pressure on object 0..1, heat 0..1, belt: belt speed 0..1.
   */
  update(moving: number, load: number, heat: number, belt: number, locked: boolean) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime;
    // the band digs in while the press is working
    this.energy += (Math.max(load, heat) - this.energy) * 0.01;
    const strain = Math.pow(heat, 1.5);
    const f = 44 + 18 * moving + 26 * load + 52 * strain;
    this.motorO1.frequency.setTargetAtTime(f, t, 0.06);
    this.motorO2.frequency.setTargetAtTime(f * 2.01 + (heat > 0.75 ? Math.sin(t * 25) * 6 : 0), t, 0.06);
    this.motorFilter.frequency.setTargetAtTime(300 + 500 * load + 700 * strain + 200 * moving, t, 0.08);
    // kept well under the crush sounds: it's a bed, not the main event (measured: was louder than most breaks)
    const g = locked ? 0 : 0.006 + 0.016 * moving + 0.014 * load;
    this.motorGain.gain.setTargetAtTime(g, t, 0.07);
    this.hissGain.gain.setTargetAtTime(0.03 * moving + 0.012 * load + (heat > 0.55 ? 0.03 * (heat - 0.55) : 0), t, 0.05);
    this.beltGain.gain.setTargetAtTime(0.16 * belt, t, 0.08);
  }

  // ---------------------------------------------------------------- one-shots
  /** First contact of the plate with an object. intensity 0..1 */
  impact(intensity: number) {
    const i = Math.min(1, Math.max(0.15, intensity));
    this.play('contact', { gain: 0.35 + 0.55 * i, rate: 1.15 - 0.3 * i });
  }

  /** Called repeatedly while crushing. `intensity` 0..1, `progress` damage 0..1. */
  strain(kind: ObjectKind, intensity: number, progress: number) {
    const v = VOICES[kind];
    const now = performance.now();
    if (now < this.lastStrain) return;
    this.lastStrain = now + v.every * rnd(0.45, 1.7) * (1.25 - 0.55 * intensity);
    const [name, gain] = v.strain[Math.floor(Math.random() * v.strain.length)];
    const up = kind === 'diamond' || kind === 'duck' ? 1 + 0.5 * progress : 1 - 0.15 * progress;
    this.play(name, { gain: gain * (0.45 + 0.75 * intensity), rate: up, jitter: 0.16, wet: 0.14 });
    if (kind === 'clock' && Math.random() < 0.3) this.play('bell', { gain: 0.14, rate: 1 - 0.2 * progress });
  }

  /** It suddenly gives way a bit. k ~0.4..1.6 = size of the drop. */
  crunch(kind: ObjectKind, k: number, progress: number) {
    const g = Math.min(1.15, 0.45 + 0.45 * k);
    for (const [name, gain, rate] of VOICES[kind].give) this.play(name, { gain: gain * g, rate: (rate ?? 1) * (1.08 - 0.16 * k), jitter: 0.14 });
    if (kind === 'can' && progress < 0.4 && Math.random() < 0.6) this.play('spray', { gain: 0.4 });
    this.punch(0.15 * g, 0.25);
  }

  /** The plate meets the bed (hard) or bottoms out on a flattened husk. */
  slam(_kind: ObjectKind, hard: boolean) {
    this.play('slam', { gain: hard ? 0.95 : 0.4, rate: hard ? 1 : 1.25, wet: 0.35 });
    this.punch(hard ? 0.55 : 0.25);
  }
  lever(down: boolean) {
    this.play('lever', { gain: down ? 0.34 : 0.2, rate: down ? 1 : 1.2, wet: 0.1 });
  }
  trapdoor() {
    this.play('trapdoor', { gain: 0.42 });
  }
  /** The bed flips a husk into the air. */
  toss() {
    this.play('tossAir', { gain: 0.5 });
  }

  breakSound(kind: ObjectKind, risk: boolean) {
    for (const [name, gain, rate, delay] of VOICES[kind].go) this.play(name, { gain, rate, delay, wet: 0.32 });
    this.punch(0.4);
    if (risk) {
      this.tone(880, 0.18, 'sine', 0.08, { delay: 0.12 });
      this.tone(1318, 0.3, 'sine', 0.08, { delay: 0.22 });
    }
  }

  /** Money chip lands on the counter. n counts up within one payout so pitch climbs. */
  coin(n: number) {
    const now = performance.now();
    if (now - this.lastCoin > 600) this.coinChain = 0;
    this.lastCoin = now;
    const f = 1040 * Math.pow(1.0595, Math.min(12, this.coinChain++) + n * 0.2);
    this.tone(f, 0.12, 'sine', 0.07);
    this.play('coin', { gain: 0.26, rate: 0.8 + 0.035 * Math.min(12, this.coinChain), jitter: 0.02, wet: 0.08 });
  }

  overheat() {
    for (let i = 0; i < 4; i++) {
      this.tone(i % 2 ? 660 : 880, 0.13, 'square', 0.09, { delay: i * 0.17 });
    }
    this.steamBurst();
  }

  steamBurst() {
    this.noise(0.9, { type: 'highpass', f0: 3400, f1: 1800, gain: 0.32, attack: 0.02 });
    this.noise(0.6, { type: 'bandpass', f0: 1400, f1: 600, gain: 0.18, q: 0.6 });
  }

  cooled() {
    this.tone(660, 0.18, 'sine', 0.12);
    this.tone(990, 0.3, 'sine', 0.12, { delay: 0.12 });
  }

  /** A scrap lands. Bigger and faster is louder and lower. */
  debrisHit(mat: Material, speed: number, size: number) {
    const now = performance.now();
    const big = size > 30;
    if (now - this.lastHit < (big ? 14 : 34)) return;
    this.lastHit = now;
    const [name, gain] = LAND[mat];
    const v = Math.min(1, speed / 900);
    const m = Math.min(1, size / 70);
    if (v < 0.12) return;
    this.play(name, { gain: gain * v * (0.25 + 0.95 * m), rate: 1.45 - 0.75 * m, jitter: 0.16, wet: 0.16 });
  }

  binEmpty() {
    this.noise(0.9, { type: 'lowpass', f0: 500, f1: 120, gain: 0.5, attack: 0.05 });
    this.tone(95, 0.5, 'sine', 0.4, { slide: 0.6 });
    for (let i = 0; i < 6; i++) this.play(i % 2 ? 'clank' : 'tinClatter', { gain: rnd(0.2, 0.45), rate: rnd(0.6, 1.1), delay: i * rnd(0.05, 0.12), wet: 0.4 });
  }

  /** Soft UI click for selecting objects. */
  click() {
    this.tone(720, 0.05, 'triangle', 0.13);
    this.tone(1080, 0.05, 'sine', 0.07, { delay: 0.015 });
  }

  /** New object slides onto the belt. */
  rollIn() {
    this.noise(0.5, { type: 'lowpass', f0: 600, f1: 180, gain: 0.08 });
  }

  private coinShower(n: number, span: number) {
    for (let i = 0; i < n; i++) this.play('coin', { gain: rnd(0.12, 0.3), rate: rnd(0.85, 1.3), delay: rnd(0, span) });
  }

  // ---------------------------------------------------------------- shop + powerups
  /** Upgrade bought: a ratchet clunk and a bright ting that climbs with the level. */
  purchase(level: number, max: number) {
    const k = level / max;
    this.play('lever', { gain: 0.5, rate: 0.85 });
    this.play('clank', { gain: 0.3, rate: 1.4, delay: 0.04 });
    const f = 620 * Math.pow(2, k * 1.4);
    this.tone(f, 0.28, 'sine', 0.13, { delay: 0.06 });
    this.tone(f * 1.5, 0.22, 'sine', 0.07, { delay: 0.09 });
    if (level === max) [1046, 1318, 1568, 2093].forEach((g, i) => this.tone(g, 0.5, 'sine', 0.09, { delay: 0.12 + i * 0.07 }));
  }

  unlockObject() {
    this.tone(jit(150), 0.2, 'square', 0.14, { slide: 0.4 });
    this.noise(0.1, { f0: 1800, q: 1.4, gain: 0.3 });
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.1, { delay: 0.1 + i * 0.07 }));
  }

  powerupAppear() {
    this.tone(1175, 0.2, 'sine', 0.06);
    this.tone(1568, 0.3, 'sine', 0.06, { delay: 0.09 });
  }

  powerupStart(kind: string) {
    switch (kind) {
      case 'overdrive':
        this.tone(90, 0.55, 'sawtooth', 0.16, { slide: 9 });
        this.noise(0.3, { type: 'highpass', f0: 2000, f1: 7000, gain: 0.2 });
        this.tone(2400, 0.2, 'square', 0.05, { delay: 0.35 });
        break;
      case 'coolant':
        [2093, 3136, 4186].forEach((f, i) => this.tone(f, 0.7, 'sine', 0.08, { delay: i * 0.06 }));
        this.noise(0.9, { type: 'highpass', f0: 5200, gain: 0.2, attack: 0.05 });
        break;
      case 'goldrush':
        this.coinShower(14, 0.55);
        this.tone(988, 0.3, 'triangle', 0.09);
        this.tone(1318, 0.4, 'triangle', 0.09, { delay: 0.1 });
        break;
      case 'nitro':
        this.noise(0.5, { f0: 300, f1: 3600, q: 0.8, gain: 0.35, attack: 0.1 });
        this.tone(160, 0.6, 'sawtooth', 0.1, { slide: 5 });
        break;
      case 'crate':
        this.tone(jit(880), 0.2, 'triangle', 0.12);
        this.tone(jit(1318), 0.3, 'triangle', 0.12, { delay: 0.08 });
        break;
      case 'golden':
        this.goldenAppear();
        break;
    }
  }

  powerupEnd(_kind: string) {
    this.tone(660, 0.25, 'sine', 0.07, { slide: 0.6 });
    this.tone(440, 0.3, 'sine', 0.06, { slide: 0.6, delay: 0.1 });
  }

  goldenAppear() {
    [1319, 1760, 2349, 3136, 3951].forEach((f, i) => this.tone(f, 0.55, 'sine', 0.07, { delay: i * 0.07 }));
    this.noise(0.6, { type: 'highpass', f0: 7000, gain: 0.08, attack: 0.05 });
  }
  goldenBreak() {
    this.coinShower(22, 0.9);
    [1046, 1568, 2093].forEach((f, i) => this.tone(f, 0.6, 'sine', 0.1, { delay: 0.05 + i * 0.08 }));
  }

  crateLand() {
    this.play('contact', { gain: 0.9, rate: 0.8 });
    this.play('woodCrack', { gain: 0.5, rate: 0.8 });
  }
  crateOpen() {
    this.play('woodCrack', { gain: 0.6 });
    this.play('flutter', { gain: 0.6, delay: 0.05 });
    this.noise(0.6, { type: 'highpass', f0: 4800, gain: 0.1, attack: 0.04, delay: 0.05 });
  }

  diamondReset() {
    this.tone(440, 0.4, 'sine', 0.12, { slide: 0.5 });
    this.tone(466, 0.4, 'sine', 0.08, { slide: 0.5 });
    this.noise(0.4, { type: 'lowpass', f0: 1200, f1: 200, gain: 0.15 });
  }

  // ---------------------------------------------------------------- sustained powerup hums
  private hum: { over: GainNode; nitro: GainNode; cool: GainNode } | null = null;
  setPowerHums(over: boolean, nitro: boolean, cool: boolean) {
    const c = this.ctx;
    if (!c) return;
    if (!this.hum) {
      const mk = (build: (out: GainNode) => void) => {
        const g = c.createGain();
        g.gain.value = 0;
        g.connect(this.sfx);
        build(g);
        return g;
      };
      const over0 = mk((g) => {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = 110;
        const o2 = c.createOscillator();
        o2.type = 'square';
        o2.frequency.value = 223;
        const f = c.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 900;
        const lfo = c.createOscillator();
        lfo.frequency.value = 7;
        const lg = c.createGain();
        lg.gain.value = 18;
        lfo.connect(lg).connect(o.frequency);
        o.connect(f);
        o2.connect(f);
        f.connect(g);
        o.start();
        o2.start();
        lfo.start();
      });
      const nitro0 = mk((g) => {
        const src = c.createBufferSource();
        src.buffer = this.noiseBuf;
        src.loop = true;
        const f = c.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 1800;
        f.Q.value = 0.7;
        const o = c.createOscillator();
        o.type = 'sine';
        o.frequency.value = 330;
        const og = c.createGain();
        og.gain.value = 0.35;
        src.connect(f).connect(g);
        o.connect(og).connect(g);
        src.start();
        o.start();
      });
      const cool0 = mk((g) => {
        const src = c.createBufferSource();
        src.buffer = this.noiseBuf;
        src.loop = true;
        const f = c.createBiquadFilter();
        f.type = 'highpass';
        f.frequency.value = 6200;
        src.connect(f).connect(g);
        src.start();
      });
      this.hum = { over: over0, nitro: nitro0, cool: cool0 };
    }
    const t = c.currentTime;
    this.hum.over.gain.setTargetAtTime(over ? 0.05 : 0, t, 0.15);
    this.hum.nitro.gain.setTargetAtTime(nitro ? 0.06 : 0, t, 0.15);
    this.hum.cool.gain.setTargetAtTime(cool ? 0.035 : 0, t, 0.25);
  }

  // ---------------------------------------------------------------- music
  /** The soundtrack (see music.ts): three tunes in rotation, scheduled a little ahead. */
  startMusic() {
    const c = this.ctx;
    if (!c || this.musicOn) return;
    this.musicOn = true;
    this.barAt = c.currentTime + 0.5;
    this.applyMusic();
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 150);
  }
  stopMusic() {
    this.musicOn = false;
    window.clearInterval(this.musicTimer);
  }
  setMusicLevel(v: number) {
    this.musicLevel = v;
    this.applyMusic();
  }
  /** 0..1: how much the music is pulled down (1 = silent). Used by the finale. */
  setMusicDuck(d: number) {
    this.musicDuck = d;
    this.applyMusic();
  }
  private applyMusic() {
    if (!this.ctx || !this.musicGain) return;
    this.musicGain.gain.setTargetAtTime(this.musicLevel * 1.1 * (1 - this.musicDuck), this.ctx.currentTime, this.musicDuck > 0.5 ? 0.25 : 0.6);
  }
  /** 0..1: close the master low-pass for slow motion. */
  setMuffle(m: number) {
    if (!this.ctx) return;
    this.muffle.frequency.setTargetAtTime(20000 * Math.pow(0.03, m), this.ctx.currentTime, 0.08);
  }

  private scheduleMusic() {
    const c = this.ctx;
    if (!c || !this.musicOn || !this.musicReady) return;
    // after a pause or a hidden tab, pick up from now rather than rushing to catch up
    if (this.barAt < c.currentTime - 0.1) this.barAt = c.currentTime + 0.1;
    while (this.barAt < c.currentTime + 0.6) {
      const t = TUNES[this.tune];
      for (const n of t.bar(this.bar, Math.random)) {
        if (n.hot && this.energy < 0.35) continue;
        const at = this.barAt + stepTime(t, n.at) + rnd(0, 0.007);
        this.note(n.inst, n.midi, Math.max(c.currentTime, at), n.len ? (n.len * 60) / t.bpm / 4 : 0, n.vel * rnd(0.88, 1.06), n.pan ?? 0);
      }
      this.barAt += barSeconds(t);
      if (++this.bar >= t.bars) {
        this.bar = 0;
        this.tune = (this.tune + 1) % TUNES.length;
        this.barAt += 2.5;
      }
    }
  }

  private note(inst: InstrumentName, midi: number, at: number, dur: number, vel: number, pan: number) {
    const c = this.ctx!;
    const notes = INSTRUMENTS[inst].notes;
    let near = notes[0];
    for (const n of notes) if (Math.abs(n - midi) < Math.abs(near - midi)) near = n;
    const b = this.take(`i:${inst}:${near}`);
    if (!b) return;
    const src = c.createBufferSource();
    src.buffer = b;
    if (midi) src.playbackRate.value = Math.pow(2, (midi - near) / 12);
    const g = c.createGain();
    g.gain.setValueAtTime(vel * 0.5, at);
    if (dur) g.gain.setTargetAtTime(0, at + dur * 0.95, inst === 'keys' || inst === 'vibes' ? 0.12 : 0.045);
    const p = c.createStereoPanner?.();
    if (p) {
      p.pan.value = pan;
      src.connect(g).connect(p).connect(this.musicGain);
    } else src.connect(g).connect(this.musicGain);
    if (inst !== 'bass' && inst !== 'kick') g.connect(this.musicRoom);
    src.onended = () => {
      src.disconnect();
      g.disconnect();
      p?.disconnect();
    };
    src.start(at);
    if (dur) src.stop(at + dur + 0.7);
  }

  // ---------------------------------------------------------------- the finale
  /** One heartbeat (lub-dub). intensity 0..1. */
  heartbeat(intensity: number) {
    const i = 0.25 + 0.75 * Math.min(1, intensity);
    this.tone(54, 0.2, 'sine', 0.7 * i, { slide: 0.55 });
    this.noise(0.09, { type: 'lowpass', f0: 240, f1: 80, gain: 0.3 * i });
    this.tone(48, 0.18, 'sine', 0.5 * i, { slide: 0.6, delay: 0.17 });
  }

  /** The instant the Diamond goes: a held breath, a crack, then everything at once. */
  finaleBreak() {
    this.play('glassBreak', { rate: 0.7, wet: 0.7 });
    this.play('glassBreak', { rate: 1, delay: 0.12, wet: 0.6 });
    this.play('slam', { rate: 0.75, wet: 0.6 });
    this.tone(34, 2.4, 'sine', 0.9, { slide: 0.5 });
    this.noise(1.6, { type: 'lowpass', f0: 5200, f1: 80, gain: 0.7, q: 0.5 });
    [1568, 2093, 2637, 3136, 4186, 5274].forEach((f, i) => this.tone(f, 2.2, 'sine', 0.06, { delay: 0.1 + i * 0.09 }));
    this.noise(2.2, { type: 'highpass', f0: 6000, f1: 11000, gain: 0.12, attack: 0.3, delay: 0.2 });
    // a chord opens up under it as the music returns
    [220, 277, 330, 440].forEach((f) => this.tone(f, 4, 'triangle', 0.05, { attack: 0.8, delay: 0.4 }));
  }

  /** A stamp coming down: a finished work order. */
  stamp() {
    this.play('slam', { wet: 0.5 });
  }

  /** Soft panel open/close tick. */
  tick() {
    this.tone(520, 0.05, 'triangle', 0.06);
  }
}

/** Sound is a bonus: if any of it fails on some machine, the game carries on without it. */
export function neverThrows(a: AudioEngine): AudioEngine {
  let told = false;
  return new Proxy(a, {
    get(t, k) {
      const v = Reflect.get(t, k, t) as unknown;
      if (typeof v !== 'function') return v;
      return (...args: unknown[]) => {
        try {
          return (v as (...x: unknown[]) => unknown).apply(t, args);
        } catch (e) {
          if (!told) console.warn('Sound problem, carrying on without it:', e);
          told = true;
          return undefined;
        }
      };
    },
    set: (t, k, v) => Reflect.set(t, k, v, t),
  });
}
