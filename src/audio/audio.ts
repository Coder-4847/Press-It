import type { ObjectKind } from '../config';
import { CONFIG } from '../config';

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
  private nextBeat = 0;
  private beatIdx = 0;
  private noiseBuf!: AudioBuffer;
  private volume = CONFIG.audio.masterVolume;
  private muted = false;
  private voices = 0;

  // continuous voices
  private motorGain!: GainNode;
  private motorO1!: OscillatorNode;
  private motorO2!: OscillatorNode;
  private motorFilter!: BiquadFilterNode;
  private hissGain!: GainNode;
  private beltGain!: GainNode;
  private ringGain!: GainNode;
  private lastHit = 0;
  private lastStrain = 0;
  private lastCoin = 0;
  private coinChain = 0;

  /** Create / resume the context. Must be called from a user gesture. */
  unlock() {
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
    this.musicGain.connect(this.sfx);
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

    // alarm clock ringing bus
    this.ringGain = c.createGain();
    this.ringGain.gain.value = 1;
    this.ringGain.connect(this.sfx);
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
    this.tone(jit(150), 0.28, 'sine', 0.55 * i, { slide: 0.32 });
    this.noise(0.14, { type: 'lowpass', f0: 1100, f1: 160, gain: 0.5 * i, q: 0.7 });
    this.tone(jit(420), 0.22, 'triangle', 0.07 * i, { slide: 0.9 });
    this.tone(jit(1180), 0.12, 'sine', 0.04 * i);
  }

  /** Called repeatedly while crushing. `intensity` 0..1, `progress` damage 0..1. */
  strain(kind: ObjectKind, intensity: number, progress: number): number {
    const now = performance.now();
    const interval = kind === 'clock' ? 70 : 260 - 170 * intensity;
    if (now - this.lastStrain < interval) return interval;
    this.lastStrain = now;
    const I = Math.min(1, intensity) * 1.5;
    switch (kind) {
      case 'can':
        this.noise(rnd(0.03, 0.07), { f0: jit(3600, 0.3), q: 1.4, gain: 0.16 * I });
        this.tone(jit(900 + 700 * progress, 0.2), 0.06, 'triangle', 0.05 * I, { slide: 0.5 });
        this.noise(0.12, { type: 'lowpass', f0: 500, f1: 200, gain: 0.1 * I });
        break;
      case 'duck': {
        const f = 650 + 900 * progress;
        this.tone(jit(f), 0.16, 'sine', 0.12 * I, { slide: 1.35, vib: [26, 40] });
        this.tone(jit(f * 2.02), 0.14, 'sine', 0.04 * I, { slide: 1.3 });
        this.noise(0.1, { type: 'bandpass', f0: 1600, gain: 0.04 * I });
        break;
      }
      case 'melon':
        this.noise(rnd(0.12, 0.22), { type: 'lowpass', f0: jit(380, 0.3), f1: 140, gain: 0.2 * I, q: 1.4 });
        this.tone(jit(95 - 25 * progress), 0.2, 'sine', 0.12 * I, { slide: 0.7 });
        if (Math.random() < 0.25 + 0.5 * progress) this.noise(0.05, { f0: jit(2100, 0.3), q: 2.5, gain: 0.2 * I });
        break;
      case 'clock':
        this.bellRing(0.1 + 0.06 * I);
        if (Math.random() < 0.35) this.noise(0.05, { f0: jit(4200, 0.3), q: 2, gain: 0.08 * I });
        break;
      case 'bowling':
        this.noise(rnd(0.05, 0.12), { f0: jit(2200, 0.3), q: 2, gain: 0.14 * I });
        this.tone(jit(150 - 30 * progress), 0.2, 'sine', 0.14 * I, { slide: 0.8 });
        break;
      case 'tv':
        this.tone(jit(120 + 160 * progress), 0.12, 'sawtooth', 0.06 * I, { vib: [50, 20] });
        this.noise(0.08, { type: 'highpass', f0: 4200, gain: 0.07 * I });
        if (Math.random() < 0.4) this.noise(0.04, { f0: jit(3000, 0.3), q: 2, gain: 0.16 * I });
        break;
      case 'piggy':
        this.tone(jit(1800 + 900 * progress, 0.2), 0.07, 'triangle', 0.07 * I, { slide: 1.2 });
        this.noise(rnd(0.03, 0.07), { f0: jit(3200, 0.3), q: 1.8, gain: 0.13 * I });
        break;
      case 'engine':
        this.tone(jit(78 - 10 * progress), 0.28, 'sawtooth', 0.09 * I, { slide: 0.8 });
        this.noise(0.18, { type: 'lowpass', f0: 600, f1: 150, gain: 0.16 * I });
        if (Math.random() < 0.3) this.tone(jit(1400), 0.08, 'sine', 0.07 * I, { slide: 0.6 });
        break;
      case 'safe':
        this.tone(jit(62), 0.3, 'sine', 0.2 * I, { slide: 0.85 });
        this.noise(0.2, { type: 'lowpass', f0: 380, f1: 120, gain: 0.18 * I });
        if (Math.random() < 0.35) this.tone(jit(700), 0.12, 'triangle', 0.06 * I, { slide: 0.7 });
        break;
      case 'gold':
        this.tone(jit(900 + 500 * progress), 0.2, 'sine', 0.09 * I, { slide: 1.15, vib: [9, 25] });
        this.noise(0.08, { f0: jit(5200, 0.2), q: 1.2, gain: 0.05 * I });
        break;
      case 'meteor':
        this.noise(0.22, { type: 'lowpass', f0: 240, f1: 90, gain: 0.26 * I, q: 1.2 });
        if (Math.random() < 0.3 + 0.5 * progress) this.noise(0.04, { f0: jit(3400, 0.3), q: 2.5, gain: 0.18 * I });
        this.tone(jit(50 + 30 * progress), 0.25, 'sine', 0.14 * I);
        break;
      case 'diamond':
        this.tone(1700 + 2600 * progress, 0.26, 'sine', 0.1 * I, { vib: [7 + 12 * progress, 30] });
        this.tone((1700 + 2600 * progress) * 1.5, 0.2, 'sine', 0.04 * I);
        if (Math.random() < 0.4) this.noise(0.03, { f0: jit(7000, 0.2), q: 3, gain: 0.07 * I });
        break;
    }
    return interval;
  }

  private bellRing(gain: number) {
    const base = jit(1850, 0.03);
    this.tone(base, 0.28, 'sine', gain * 0.5, { dest: this.ringGain });
    this.tone(base * 1.504, 0.22, 'sine', gain * 0.35, { dest: this.ringGain });
    this.tone(base * 2.76, 0.14, 'sine', gain * 0.22, { dest: this.ringGain });
    this.tone(base * 0.5, 0.2, 'triangle', gain * 0.2, { dest: this.ringGain });
  }

  /** Damage stage crossed (1..3): a crack that gets louder. */
  stage(kind: ObjectKind, stage: number) {
    const k = 0.5 + stage * 0.2;
    this.noise(0.09, { f0: jit(1500 + 600 * stage, 0.2), q: 1.8, gain: 0.35 * k });
    this.tone(jit(300 - stage * 40), 0.16, 'sine', 0.2 * k, { slide: 0.5 });
    if (kind === 'melon') this.noise(0.18, { type: 'lowpass', f0: 900, f1: 200, gain: 0.25 * k });
    if (kind === 'clock') this.tone(jit(3200), 0.12, 'sine', 0.08 * k, { slide: 0.8 });
    if (kind === 'duck') this.tone(jit(1400), 0.12, 'sine', 0.1 * k, { slide: 1.5, vib: [30, 60] });
    if (kind === 'tv') this.tone(jit(2800), 0.18, 'sawtooth', 0.07 * k, { slide: 0.3 });
    if (kind === 'piggy') this.tone(jit(3600), 0.1, 'triangle', 0.09 * k, { slide: 0.7 });
    if (kind === 'engine') this.tone(jit(220), 0.25, 'triangle', 0.14 * k, { slide: 0.5 });
    if (kind === 'safe') this.noise(0.25, { type: 'lowpass', f0: 500, f1: 110, gain: 0.3 * k });
    if (kind === 'meteor') this.noise(0.3, { type: 'lowpass', f0: 1200, f1: 120, gain: 0.3 * k });
    if (kind === 'diamond') {
      this.tone(jit(2400 + stage * 500), 0.6, 'sine', 0.09 * k);
      this.tone(jit(3600 + stage * 700), 0.5, 'sine', 0.05 * k, { delay: 0.04 });
    }
    if (kind === 'bowling') this.noise(0.12, { f0: jit(2800, 0.2), q: 2.5, gain: 0.2 * k });
  }

  breakSound(kind: ObjectKind, risk: boolean) {
    switch (kind) {
      case 'can':
        for (let i = 0; i < 9; i++) this.noise(rnd(0.02, 0.06), { f0: rnd(2500, 6500), q: 1.5, gain: rnd(0.12, 0.26), delay: i * rnd(0.01, 0.035) });
        this.tone(jit(190), 0.2, 'sine', 0.4, { slide: 0.4 });
        this.noise(0.25, { type: 'lowpass', f0: 1400, f1: 300, gain: 0.3 });
        this.noise(0.35, { type: 'highpass', f0: 6000, gain: 0.08, delay: 0.04 }); // fizz
        break;
      case 'duck':
        this.tone(jit(560), 0.14, 'sine', 0.5, { slide: 0.22 });
        this.noise(0.12, { type: 'lowpass', f0: 2400, f1: 300, gain: 0.35 });
        this.tone(jit(1750), 0.34, 'sine', 0.2, { slide: 0.55, vib: [22, 80], delay: 0.03 });
        this.tone(jit(2400), 0.2, 'sine', 0.07, { slide: 0.6, delay: 0.05 });
        break;
      case 'melon':
        this.tone(jit(105), 0.45, 'sine', 0.75, { slide: 0.4 });
        this.noise(0.5, { type: 'lowpass', f0: 2200, f1: 180, gain: 0.55, q: 0.6 });
        this.noise(0.1, { f0: 2600, q: 1.2, gain: 0.35 });
        for (let i = 0; i < 7; i++) this.noise(rnd(0.05, 0.12), { type: 'bandpass', f0: rnd(450, 900), q: 1.8, gain: rnd(0.1, 0.22), delay: 0.08 + i * rnd(0.03, 0.07) });
        break;
      case 'clock':
        // glass
        for (let i = 0; i < 26; i++) this.tone(rnd(3200, 9500), rnd(0.05, 0.22), 'sine', rnd(0.03, 0.08), { delay: rnd(0, 0.4) });
        this.noise(0.35, { type: 'highpass', f0: 5200, gain: 0.3 });
        this.tone(jit(130), 0.35, 'sine', 0.55, { slide: 0.4 });
        this.noise(0.22, { type: 'lowpass', f0: 1800, f1: 250, gain: 0.45 });
        // spring boing
        this.tone(jit(180), 0.7, 'sine', 0.22, { slide: 1.0, vib: [11, 60], delay: 0.06 });
        this.tone(jit(360), 0.6, 'triangle', 0.08, { vib: [13, 70], delay: 0.08 });
        // gears clatter
        for (let i = 0; i < 7; i++) this.tone(rnd(900, 2100), 0.05, 'square', 0.04, { delay: 0.15 + i * rnd(0.04, 0.09) });
        // final bell
        this.bellRing(0.2);
        break;
    }
    this.breakExtra(kind);
    if (risk) {
      this.tone(880, 0.18, 'sine', 0.12, { delay: 0.12 });
      this.tone(1318, 0.3, 'sine', 0.12, { delay: 0.22 });
    }
  }

  /** Money chip lands on the counter. n counts up within one payout so pitch climbs. */
  coin(n: number) {
    const now = performance.now();
    if (now - this.lastCoin > 600) this.coinChain = 0;
    this.lastCoin = now;
    const f = 1040 * Math.pow(1.0595, Math.min(12, this.coinChain++) + n * 0.2);
    this.tone(f, 0.12, 'sine', 0.15);
    this.tone(f * 2.01, 0.1, 'sine', 0.06);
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

  /** Debris clatter. Throttled. */
  debrisHit(kind: string, speed: number) {
    const now = performance.now();
    if (now - this.lastHit < 22) return;
    if (Math.random() > 0.55) return;
    this.lastHit = now;
    const v = Math.min(1, speed / 12) * 1.4;
    switch (kind) {
      case 'shard':
      case 'dome':
        this.tone(rnd(2400, 4800), 0.07, 'triangle', 0.05 * v + 0.01);
        this.noise(0.03, { f0: 4500, q: 1.5, gain: 0.05 * v });
        break;
      case 'gear':
        this.tone(rnd(900, 1500), 0.11, 'square', 0.04 * v + 0.008, { slide: 0.8 });
        break;
      case 'glass':
        this.tone(rnd(4800, 8000), 0.1, 'sine', 0.05 * v + 0.008);
        break;
      case 'spring':
        this.tone(rnd(500, 700), 0.2, 'sine', 0.05 * v + 0.01, { vib: [14, 30] });
        break;
      case 'melon':
        this.noise(0.1, { type: 'lowpass', f0: 600, f1: 200, gain: 0.12 * v + 0.01 });
        break;
      default:
        this.noise(0.05, { type: 'lowpass', f0: 1500, f1: 300, gain: 0.07 * v + 0.01 });
    }
  }

  binEmpty() {
    this.noise(0.9, { type: 'lowpass', f0: 500, f1: 120, gain: 0.5, attack: 0.05 });
    this.tone(95, 0.5, 'sine', 0.4, { slide: 0.6 });
    for (let i = 0; i < 5; i++) this.tone(rnd(300, 800), 0.1, 'triangle', 0.05, { delay: i * 0.09 });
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

  private glassShatter(n: number, gain = 0.07) {
    for (let i = 0; i < n; i++) this.tone(rnd(3200, 9500), rnd(0.05, 0.22), 'sine', rnd(0.03, gain), { delay: rnd(0, 0.45) });
    this.noise(0.35, { type: 'highpass', f0: 5200, gain: 0.28 });
  }

  private coinShower(n: number, span: number) {
    for (let i = 0; i < n; i++) {
      const f = rnd(1900, 4400);
      this.tone(f, 0.11, 'sine', rnd(0.03, 0.07), { delay: rnd(0, span) });
      this.tone(f * 1.5, 0.08, 'sine', 0.02, { delay: rnd(0, span) });
    }
  }

  /** Break layers for the objects added in Phase 2. */
  private breakExtra(kind: ObjectKind) {
    switch (kind) {
      case 'bowling':
        this.tone(jit(88), 0.35, 'sine', 0.7, { slide: 0.4 });
        this.noise(0.3, { type: 'lowpass', f0: 2400, f1: 200, gain: 0.5 });
        this.noise(0.08, { f0: 3200, q: 1.5, gain: 0.4 });
        for (let i = 0; i < 12; i++) this.tone(rnd(1800, 5200), 0.08, 'triangle', rnd(0.03, 0.08), { delay: 0.05 + i * rnd(0.02, 0.05) });
        break;
      case 'tv':
        this.tone(jit(190), 0.28, 'sine', 0.55, { slide: 0.3 });
        this.noise(0.25, { type: 'lowpass', f0: 2000, f1: 240, gain: 0.45 });
        this.tone(3200, 0.28, 'sawtooth', 0.12, { slide: 0.06, delay: 0.02 });
        this.glassShatter(30);
        for (let i = 0; i < 9; i++) this.noise(0.04, { f0: rnd(2500, 6000), q: 2, gain: rnd(0.1, 0.22), delay: 0.1 + i * rnd(0.03, 0.08) });
        break;
      case 'piggy':
        this.tone(jit(300), 0.2, 'sine', 0.45, { slide: 0.4 });
        this.noise(0.3, { f0: 2400, f1: 6500, q: 0.9, gain: 0.38 });
        for (let i = 0; i < 10; i++) this.tone(rnd(1500, 3400), 0.1, 'triangle', rnd(0.04, 0.09), { delay: i * rnd(0.01, 0.04) });
        this.coinShower(26, 0.95);
        break;
      case 'engine':
        this.tone(jit(66), 0.5, 'sawtooth', 0.35, { slide: 0.5 });
        this.noise(0.45, { type: 'lowpass', f0: 1600, f1: 140, gain: 0.55 });
        for (let i = 0; i < 9; i++) this.tone(rnd(1100, 2300), 0.16, 'sine', rnd(0.06, 0.12), { slide: 0.85, delay: 0.03 + i * rnd(0.025, 0.06) });
        this.noise(0.6, { type: 'highpass', f0: 4400, f1: 2200, gain: 0.16, delay: 0.1 });
        break;
      case 'safe':
        this.tone(jit(58), 0.6, 'sine', 0.85, { slide: 0.45 });
        this.noise(0.5, { type: 'lowpass', f0: 1100, f1: 90, gain: 0.55 });
        this.tone(jit(410), 0.5, 'triangle', 0.16, { slide: 0.96, delay: 0.04 });
        this.tone(jit(615), 0.4, 'triangle', 0.1, { slide: 0.96, delay: 0.04 });
        this.noise(0.9, { type: 'highpass', f0: 5000, gain: 0.07, attack: 0.1, delay: 0.1 });
        break;
      case 'gold':
        this.tone(jit(95), 0.4, 'sine', 0.55, { slide: 0.5 });
        this.noise(0.25, { type: 'lowpass', f0: 1500, f1: 200, gain: 0.35 });
        this.noise(0.8, { type: 'highpass', f0: 7000, gain: 0.12, attack: 0.04 });
        [1568, 2093, 2637, 3136].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.07, { delay: 0.08 + i * 0.07 }));
        break;
      case 'meteor':
        this.tone(jit(52), 0.9, 'sine', 0.95, { slide: 0.4 });
        this.noise(0.9, { type: 'lowpass', f0: 3200, f1: 90, gain: 0.7, q: 0.5 });
        this.noise(0.15, { f0: 2800, q: 1.1, gain: 0.45 });
        for (let i = 0; i < 12; i++) this.noise(rnd(0.03, 0.08), { f0: rnd(2500, 6500), q: 2, gain: rnd(0.1, 0.25), delay: 0.1 + i * rnd(0.04, 0.09) });
        this.noise(1.1, { type: 'highpass', f0: 5000, f1: 9000, gain: 0.1, attack: 0.15, delay: 0.1 });
        break;
      case 'diamond':
        this.glassShatter(40, 0.1);
        this.tone(jit(48), 1.2, 'sine', 0.7, { slide: 0.5 });
        [2093, 2637, 3136, 4186].forEach((f, i) => this.tone(f, 1.4, 'sine', 0.1, { delay: i * 0.05 }));
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------- shop + powerups
  /** Upgrade bought: a ratchet clunk and a bright ting that climbs with the level. */
  purchase(level: number, max: number) {
    const k = level / max;
    this.tone(jit(180), 0.12, 'square', 0.1, { slide: 0.5 });
    this.noise(0.06, { f0: 2400, q: 1.6, gain: 0.2 });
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
    this.tone(jit(85), 0.35, 'sine', 0.6, { slide: 0.4 });
    this.noise(0.18, { type: 'lowpass', f0: 1100, f1: 150, gain: 0.45 });
    this.tone(jit(420), 0.18, 'triangle', 0.08, { slide: 0.8 });
  }
  crateOpen() {
    this.noise(0.12, { f0: 1600, q: 1.3, gain: 0.3 });
    this.tone(jit(300), 0.2, 'triangle', 0.14, { slide: 2.2 });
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
  /** A slow, procedural industrial score: a minor-key pad, a soft bass pulse and sparse plucks. */
  startMusic() {
    const c = this.ctx;
    if (!c || this.musicOn) return;
    this.musicOn = true;
    this.nextBeat = c.currentTime + 0.2;
    this.beatIdx = 0;
    this.applyMusic();
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 120);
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
    this.musicGain.gain.setTargetAtTime(this.musicLevel * 0.3 * (1 - this.musicDuck), this.ctx.currentTime, this.musicDuck > 0.5 ? 0.25 : 0.6);
  }
  /** 0..1: close the master low-pass for slow motion. */
  setMuffle(m: number) {
    if (!this.ctx) return;
    this.muffle.frequency.setTargetAtTime(20000 * Math.pow(0.03, m), this.ctx.currentTime, 0.08);
  }

  private scheduleMusic() {
    const c = this.ctx;
    if (!c || !this.musicOn) return;
    const BEAT = 60 / 84;
    const chords = [
      [110, 130.81, 164.81, 220], // Am
      [87.31, 110, 130.81, 164.81], // Fmaj7
      [130.81, 164.81, 196, 261.63], // C
      [98, 123.47, 146.83, 196], // G
    ];
    while (this.nextBeat < c.currentTime + 0.5) {
      const t = this.nextBeat;
      const beat = this.beatIdx;
      const bar = Math.floor(beat / 4);
      const chord = chords[Math.floor(bar / 2) % 4];
      // pad: re-struck every two bars with a long swell
      if (beat % 8 === 0) {
        for (const f of chord) {
          for (const det of [-7, 7]) {
            const o = c.createOscillator();
            o.type = 'sawtooth';
            o.frequency.value = f;
            o.detune.value = det;
            const lp = c.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.setValueAtTime(260, t);
            lp.frequency.linearRampToValueAtTime(720, t + BEAT * 4);
            lp.frequency.linearRampToValueAtTime(240, t + BEAT * 8);
            const g = c.createGain();
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(0.028, t + BEAT * 3);
            g.gain.linearRampToValueAtTime(0.0001, t + BEAT * 8.2);
            o.connect(lp).connect(g).connect(this.musicGain);
            o.start(t);
            o.stop(t + BEAT * 8.4);
          }
        }
      }
      // bass pulse on 1 and 3
      if (beat % 2 === 0) {
        const o = c.createOscillator();
        o.type = 'sine';
        o.frequency.value = chord[0] / 2;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + BEAT * 1.6);
        o.connect(g).connect(this.musicGain);
        o.start(t);
        o.stop(t + BEAT * 1.7);
      }
      // quiet ticks on the off-beats
      if (beat % 2 === 1) {
        const src = c.createBufferSource();
        src.buffer = this.noiseBuf;
        const hp = c.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 7000;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.03, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
        src.connect(hp).connect(g).connect(this.musicGain);
        src.start(t, Math.random());
        src.stop(t + 0.08);
      }
      // sparse plucks, an octave or two up
      if (Math.random() < 0.3) {
        const f = chord[Math.floor(Math.random() * chord.length)] * (Math.random() < 0.5 ? 2 : 4);
        const o = c.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.05, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
        o.connect(g).connect(this.musicGain);
        o.start(t);
        o.stop(t + 1);
      }
      this.beatIdx++;
      this.nextBeat += BEAT / 2; // eighth notes
    }
  }

  // ---------------------------------------------------------------- the finale + landing
  /** One heartbeat (lub-dub). intensity 0..1. */
  heartbeat(intensity: number) {
    const i = 0.25 + 0.75 * Math.min(1, intensity);
    this.tone(54, 0.2, 'sine', 0.7 * i, { slide: 0.55 });
    this.noise(0.09, { type: 'lowpass', f0: 240, f1: 80, gain: 0.3 * i });
    this.tone(48, 0.18, 'sine', 0.5 * i, { slide: 0.6, delay: 0.17 });
  }

  /** The instant the Diamond goes: a held breath, a crack, then everything at once. */
  finaleBreak() {
    this.tone(34, 2.4, 'sine', 0.9, { slide: 0.5 });
    this.noise(1.6, { type: 'lowpass', f0: 5200, f1: 80, gain: 0.7, q: 0.5 });
    [1568, 2093, 2637, 3136, 4186, 5274].forEach((f, i) => this.tone(f, 2.2, 'sine', 0.06, { delay: 0.1 + i * 0.09 }));
    this.noise(2.2, { type: 'highpass', f0: 6000, f1: 11000, gain: 0.12, attack: 0.3, delay: 0.2 });
    // a chord opens up under it as the music returns
    [220, 277, 330, 440].forEach((f) => this.tone(f, 4, 'triangle', 0.05, { attack: 0.8, delay: 0.4 }));
  }

  /** The wordmark slamming onto the landing page. */
  stamp() {
    this.tone(70, 0.4, 'sine', 0.8, { slide: 0.4 });
    this.noise(0.2, { type: 'lowpass', f0: 1800, f1: 120, gain: 0.55 });
    this.tone(420, 0.35, 'triangle', 0.12, { slide: 0.85 });
    this.tone(1250, 0.2, 'sine', 0.05);
  }

  /** Soft panel open/close tick. */
  tick() {
    this.tone(520, 0.05, 'triangle', 0.06);
  }
}
