// The soundtrack: three tunes for a night shift in the workshop, written out as notes and played
// live on the modelled instruments. They rotate, with the machine shop keeping time.
import type { InstrumentName } from './synth';

export interface Note {
  /** position in the bar, in sixteenths */
  at: number;
  inst: InstrumentName;
  midi: number;
  /** length in sixteenths (0 = let it ring) */
  len: number;
  vel: number;
  /** -1..1 */
  pan?: number;
  /** only plays when the press is working hard */
  hot?: boolean;
}

type Mel = [at: number, midi: number, len: number][];
interface Chord {
  root: number;
  notes: number[];
}

export interface Tune {
  name: string;
  bpm: number;
  /** how late the off sixteenths fall, 0.5 = straight */
  swing: number;
  bars: number;
  bar: (n: number, rand: () => number) => Note[];
}

const chord = (root: number, ...notes: number[]): Chord => ({ root, notes });

function lead(out: Note[], inst: InstrumentName, m: Mel | undefined, vel: number, pan = 0.15) {
  for (const [at, midi, len] of m ?? []) out.push({ at, inst, midi, len, vel: vel * (at % 4 === 0 ? 1 : 0.86), pan });
}
function comp(out: Note[], c: Chord, hits: [number, number][], vel: number, inst: InstrumentName = 'keys') {
  for (const [at, len] of hits) c.notes.forEach((midi, i) => out.push({ at: at + i * 0.05, inst, midi, len, vel: vel * (len > 3 ? 1 : 0.8), pan: -0.3 + i * 0.05 }));
}
function line(out: Note[], root: number, pat: [number, number, number][], vel = 0.9) {
  for (const [at, off, len] of pat) out.push({ at, inst: 'bass', midi: root + off, len, vel: vel * (at === 0 ? 1 : 0.82) });
}
function hits(out: Note[], inst: InstrumentName, at: number[], vel: number, pan = 0, hot = false) {
  for (const a of at) out.push({ at: a, inst, midi: 0, len: 0, vel: vel * (a % 4 === 0 ? 1 : 0.72), pan, hot });
}

// ---------------------------------------------------------------- 1. Night Shift (D minor, swung)
const NS_A = [chord(38, 53, 57, 60, 62), chord(31, 53, 57, 59, 64), chord(34, 53, 57, 60, 62), chord(33, 55, 61, 64, 67)];
const NS_B = [
  chord(31, 53, 58, 62, 65), chord(36, 52, 57, 58, 62), chord(29, 52, 55, 57, 60), chord(34, 53, 57, 58, 62),
  chord(28, 55, 58, 62, 64), chord(33, 55, 58, 61, 64), chord(38, 53, 57, 60, 64), chord(33, 55, 58, 61, 65),
];
const NS_MEL_A: Mel[] = [
  [[2, 69, 2], [4, 72, 2], [6, 74, 4], [11, 77, 2], [13, 76, 3]],
  [[0, 74, 5], [6, 71, 2], [8, 69, 7]],
  [[2, 65, 2], [4, 69, 2], [6, 72, 4], [10, 74, 2], [12, 72, 4]],
  [[0, 73, 5], [6, 76, 2], [8, 79, 4], [12, 77, 2], [14, 76, 2]],
];
const NS_MEL_A2: Mel[] = [
  [[0, 74, 3], [3, 76, 1], [4, 77, 3], [8, 76, 2], [10, 74, 2], [12, 72, 3]],
  [[0, 71, 4], [4, 74, 2], [6, 76, 8]],
  [[2, 77, 2], [4, 76, 2], [6, 74, 3], [10, 72, 2], [12, 69, 4]],
  [[0, 73, 3], [4, 70, 2], [6, 69, 9]],
];
const NS_MEL_B: Mel[] = [
  [[0, 74, 7], [8, 70, 4], [12, 69, 4]], [[0, 67, 5], [6, 69, 2], [8, 76, 8]],
  [[0, 72, 7], [8, 69, 4], [12, 67, 4]], [[0, 65, 5], [6, 67, 2], [8, 74, 8]],
  [[0, 70, 4], [4, 74, 4], [8, 79, 7]], [[0, 77, 4], [4, 76, 4], [8, 73, 4], [12, 70, 4]],
  [[0, 69, 11], [12, 72, 2], [14, 74, 2]], [[0, 76, 12]],
];

const nightShift: Tune = {
  name: 'Night Shift', bpm: 88, swing: 0.59, bars: 44,
  bar(n, r) {
    const out: Note[] = [];
    // form: intro 4 · A 8 · B 8 · A 8 · break 4 · A 8 · tag 4
    const sec = n < 4 ? 'intro' : n < 12 ? 'A' : n < 20 ? 'B' : n < 28 ? 'A2' : n < 32 ? 'break' : n < 40 ? 'A3' : 'tag';
    const k = n < 4 ? n : n < 12 ? n - 4 : n < 20 ? n - 12 : n < 28 ? n - 20 : n < 32 ? n - 28 : n < 40 ? n - 32 : n - 40;
    const c = sec === 'B' ? NS_B[k % 8] : NS_A[k % 4];
    line(out, c.root, k % 2 ? [[0, 0, 5], [6, 7, 2], [8, 12, 3], [11, 10, 1], [12, 7, 2], [14, 5, 2]] : [[0, 0, 5], [6, 0, 1], [7, 12, 1], [10, 7, 3], [14, 10, 1], [15, 11, 1]]);
    if (sec !== 'break') {
      hits(out, 'kick', k % 2 ? [0, 7, 10] : [0, 10], 0.75);
      hits(out, 'snare', [4, 12], 0.5, 0.05);
      if (r() < 0.4) hits(out, 'snare', [15], 0.18, 0.05);
      hits(out, 'hat', [0, 2, 4, 6, 8, 10, 12, 14], 0.42, 0.25);
      hits(out, 'hat', [3, 7, 11, 15], 0.22, 0.25, true);
      if (k % 4 === 3) hits(out, 'openhat', [14], 0.4, 0.25);
    } else {
      hits(out, 'rim', [0, 3, 6, 10, 12], 0.4, -0.2);
      hits(out, 'kick', [0, 8], 0.6);
      hits(out, 'valve', [4, 12], 0.4, 0.4);
    }
    if (k % 2 === 1) hits(out, 'anvil', [6], 0.3, -0.45);
    if (k % 4 === 3) hits(out, 'valve', [12], 0.34, 0.45);
    if (n >= 2) comp(out, c, sec === 'B' ? [[0, 12]] : k % 2 ? [[2, 2], [7, 6]] : [[0, 5], [6, 2], [11, 4]], 0.3);
    if (sec === 'A' || sec === 'A3') lead(out, 'vibes', (k < 4 ? NS_MEL_A : NS_MEL_A2)[k % 4], 0.5);
    if (sec === 'A2') {
      lead(out, 'guitar', (k < 4 ? NS_MEL_A2 : NS_MEL_A)[k % 4].map(([a, m, l]) => [a, m - 12, l]), 0.55, -0.1);
      if (k >= 4) lead(out, 'vibes', NS_MEL_A[k % 4], 0.28, 0.3);
    }
    if (sec === 'B') lead(out, 'whistle', NS_MEL_B[k], 0.3);
    if (sec === 'tag') lead(out, 'vibes', k === 3 ? [[0, 73, 4], [4, 76, 4], [8, 81, 8]] : NS_MEL_A[k], 0.4);
    return out;
  },
};

// ---------------------------------------------------------------- 2. Overtime (E minor, driving)
const OT = [chord(28, 55, 59, 62, 66), chord(28, 55, 59, 62, 64), chord(33, 55, 59, 62, 66), chord(36, 52, 58, 62, 64)];
const OT_B = [chord(33, 55, 60, 64, 67), chord(38, 54, 60, 64, 66), chord(31, 54, 59, 62, 66), chord(36, 52, 59, 62, 67), chord(30, 52, 57, 60, 64), chord(35, 51, 57, 60, 66), chord(28, 55, 59, 62, 66), chord(35, 51, 57, 60, 63)];
const OT_RIFF: Mel[] = [
  [[0, 64, 2], [3, 67, 1], [4, 69, 2], [7, 71, 1], [8, 69, 2], [10, 67, 2], [14, 62, 2]],
  [[0, 64, 3], [6, 62, 2], [8, 64, 6]],
  [[0, 64, 2], [3, 67, 1], [4, 69, 2], [7, 73, 1], [8, 74, 3], [12, 73, 2], [14, 69, 2]],
  [[0, 70, 3], [4, 67, 2], [6, 64, 2], [8, 63, 2], [10, 66, 2], [12, 67, 4]],
];
const OT_MEL_B: Mel[] = [
  [[0, 76, 6], [6, 72, 2], [8, 71, 6]], [[0, 69, 4], [4, 72, 4], [8, 78, 7]],
  [[0, 74, 6], [6, 71, 2], [8, 69, 6]], [[0, 67, 4], [4, 71, 4], [8, 76, 7]],
  [[0, 72, 4], [4, 76, 4], [8, 81, 6]], [[0, 78, 4], [4, 75, 4], [8, 72, 4], [12, 69, 4]],
  [[0, 71, 12]], [[0, 75, 4], [4, 78, 4], [8, 81, 6]],
];
const overtime: Tune = {
  name: 'Overtime', bpm: 106, swing: 0.55, bars: 48,
  bar(n, r) {
    const out: Note[] = [];
    // riff 8 · A 8 · B 8 · A 8 · break 4 · B 8 · out 4
    const sec = n < 8 ? 'riff' : n < 16 ? 'A' : n < 24 ? 'B' : n < 32 ? 'A' : n < 36 ? 'break' : n < 44 ? 'B' : 'out';
    const k = n < 8 ? n : n < 16 ? n - 8 : n < 24 ? n - 16 : n < 32 ? n - 24 : n < 36 ? n - 32 : n < 44 ? n - 36 : n - 44;
    const c = sec === 'B' ? OT_B[k % 8] : OT[k % 4];
    line(out, c.root, sec === 'B' ? [[0, 0, 3], [4, 0, 2], [6, 7, 2], [8, 12, 3], [12, 7, 2], [14, 5, 2]] : [[0, 0, 2], [3, 0, 1], [6, 3, 2], [8, 5, 2], [11, 3, 1], [12, 0, 2], [14, 10, 2]], 0.95);
    hits(out, 'kick', sec === 'break' ? [0, 6] : [0, 4, 8, 12], 0.72);
    if (k % 2 && sec !== 'break') hits(out, 'kick', [11], 0.45);
    hits(out, 'snare', [4, 12], 0.55, 0.05);
    if (n >= 4) hits(out, 'hat', [2, 6, 10, 14], 0.5, 0.25);
    hits(out, 'hat', [0, 1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15], 0.2, 0.25, n < 8);
    // the shop floor joins in
    hits(out, 'anvil', k % 4 === 3 ? [2, 10, 13] : [10], 0.26, -0.45);
    if (k % 2) hits(out, 'valve', [6], 0.32, 0.45);
    if (sec !== 'riff' || n >= 4) comp(out, c, sec === 'B' ? [[0, 6], [10, 5]] : [[2, 1], [6, 1], [10, 1], [14, 1]], 0.26);
    if (sec !== 'B') lead(out, 'guitar', OT_RIFF[k % 4].map(([a, m, l]) => [a, m - 12, l]), 0.62, -0.2);
    if (sec === 'A') lead(out, 'vibes', OT_RIFF[k % 4], 0.34, 0.25);
    if (sec === 'B') lead(out, n < 24 ? 'whistle' : 'vibes', OT_MEL_B[k], n < 24 ? 0.3 : 0.48);
    if (r() < 0.25) hits(out, 'rim', [7, 15], 0.25, -0.3);
    return out;
  },
};

// ---------------------------------------------------------------- 3. Tea Break (F major, slow)
const TB = [chord(29, 52, 57, 60, 67), chord(38, 53, 57, 60, 62), chord(31, 53, 58, 62, 65), chord(36, 52, 58, 62, 64), chord(33, 52, 55, 60, 64), chord(38, 54, 57, 60, 64), chord(31, 53, 58, 62, 65), chord(36, 52, 58, 62, 67)];
const TB_MEL: Mel[] = [
  [[0, 72, 6], [8, 76, 3], [12, 79, 4]], [[0, 77, 3], [4, 76, 3], [8, 72, 8]],
  [[0, 70, 6], [8, 74, 3], [12, 77, 4]], [[0, 76, 3], [4, 74, 3], [8, 69, 8]],
  [[2, 67, 2], [4, 72, 4], [8, 76, 7]], [[0, 78, 5], [6, 76, 2], [8, 74, 7]],
  [[0, 77, 3], [4, 74, 3], [8, 70, 4], [12, 69, 4]], [[0, 67, 6], [8, 69, 7]],
];
const teaBreak: Tune = {
  name: 'Tea Break', bpm: 74, swing: 0.6, bars: 32,
  bar(n) {
    const out: Note[] = [];
    const k = n % 8, pass = Math.floor(n / 8);
    const c = TB[k];
    line(out, c.root, k % 2 ? [[0, 0, 7], [8, 7, 4], [12, 5, 2], [14, 2, 2]] : [[0, 0, 7], [8, 12, 4], [14, 7, 2]], 0.8);
    comp(out, c, [[0, 14]], 0.3);
    if (pass > 0) {
      hits(out, 'kick', [0, 9], 0.55);
      hits(out, 'rim', [4, 12], 0.34, -0.15);
      hits(out, 'hat', [0, 4, 6, 8, 12, 14], 0.3, 0.25);
    }
    if (pass === 0) {
      // solo keys arpeggio
      c.notes.forEach((m, i) => out.push({ at: 4 + i * 2, inst: 'vibes', midi: m + 12, len: 4, vel: 0.22, pan: 0.3 }));
    } else lead(out, pass === 2 ? 'whistle' : 'vibes', TB_MEL[k], pass === 2 ? 0.28 : 0.42);
    if (k === 7) hits(out, 'valve', [12], 0.26, 0.45);
    if (k === 3) hits(out, 'anvil', [10], 0.16, -0.5);
    return out;
  },
};

export const TUNES: Tune[] = [nightShift, overtime, teaBreak];

/** Seconds from the start of a bar to a (possibly fractional) sixteenth, with swing. */
export function stepTime(t: Tune, at: number) {
  const s16 = 60 / t.bpm / 4;
  const pair = Math.floor(at / 2);
  const inPair = at - pair * 2;
  return (pair * 2 + (inPair < 1 ? inPair * t.swing * 2 : t.swing * 2 + (inPair - 1) * (2 - t.swing * 2))) * s16;
}
export const barSeconds = (t: Tune) => (60 / t.bpm) * 4;
