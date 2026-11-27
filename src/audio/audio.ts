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
    this.sfx.connect(comp);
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
    amb.gain.gain.value = 0.05;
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
    const g = locked ? 0 : 0.045 + 0.1 * moving + 0.09 * load;
    this.motorGain.gain.setTargetAtTime(g, t, 0.07);
    this.hissGain.gain.setTargetAtTime(0.06 * moving + 0.02 * load + (heat > 0.55 ? 0.04 * (heat - 0.55) : 0), t, 0.05);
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
    const I = Math.min(1, intensity);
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
    this.tone(f, 0.12, 'sine', 0.08);
    this.tone(f * 2.01, 0.1, 'sine', 0.03);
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
    const v = Math.min(1, speed / 12);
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
    this.tone(720, 0.05, 'triangle', 0.08);
    this.tone(1080, 0.05, 'sine', 0.04, { delay: 0.015 });
  }

  /** New object slides onto the belt. */
  rollIn() {
    this.noise(0.5, { type: 'lowpass', f0: 600, f1: 180, gain: 0.08 });
  }
}
