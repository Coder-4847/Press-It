import { describe, expect, it } from 'vitest';
import { INSTRUMENTS, SFX } from '../src/audio/synth';
import { stepTime, TUNES } from '../src/audio/music';
import { OBJECTS } from '../src/config';
import { makeYields, Sim, yieldedHeight } from '../src/game/sim';
import { makeItem } from '../src/r2d/items';

const area = (p: [number, number][]) => Math.abs(p.reduce((a, [x, y], i) => a + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0) / 2);

describe('Breaking', () => {
  it('never cuts two of the same object the same way', () => {
    for (const o of OBJECTS.filter((d) => d.mode === 'shatter')) {
      const a = makeItem(o.kind, 1), b = makeItem(o.kind, 2);
      expect(a.cells.length).toBeGreaterThan(3);
      expect(JSON.stringify(a.cells)).not.toBe(JSON.stringify(b.cells));
      // same seed, same object
      expect(JSON.stringify(makeItem(o.kind, 1).cells)).toBe(JSON.stringify(a.cells));
    }
  });
  it('pieces add up to the whole', () => {
    for (let seed = 1; seed < 30; seed++) {
      const whole = area(makeItem('bowling', seed).skin!);
      const sum = makeItem('bowling', seed).cells.reduce((a, c) => a + area(c.pts), 0);
      expect(sum / whole).toBeGreaterThan(0.93);
      expect(sum / whole).toBeLessThan(1.07);
    }
  });
  it('crumpling things stay in one piece', () => {
    for (const o of OBJECTS.filter((d) => d.mode === 'husk')) expect(makeItem(o.kind, 5).cells).toHaveLength(0);
  });
  it('height only ever goes down as damage goes up, and ends at the minimum', () => {
    for (const o of OBJECTS) {
      const ys = makeYields(o, Math.random);
      let last = 1;
      for (let d = 0; d <= 1.0001; d += 0.01) {
        const h = yieldedHeight(o, Math.min(1, d), ys);
        expect(h).toBeLessThanOrEqual(last + 1e-9);
        last = h;
      }
      expect(last).toBeCloseTo(o.minCrush, 5);
    }
  });
  it('an object is never shorter than where the plate has pushed it', () => {
    const sim = new Sim(0, { powerups: false });
    sim.stats.force = 5000;
    for (let i = 0; i < 600; i++) {
      sim.update(1 / 120, true);
      if (sim.phase === 'ready' && sim.shown > sim.heightRatio + 1e-6 && sim.shown < 1) expect(sim.plateY).toBeCloseTo((sim.objTop * sim.shown) / sim.heightRatio, 3);
    }
    expect(sim.crushed).toBeGreaterThan(0);
  });
});

describe('Sound', () => {
  it('every effect and note is finite, audible and not clipping', () => {
    const check = (b: Float32Array) => {
      let peak = 0;
      for (const v of b) peak = Math.max(peak, Number.isFinite(v) ? Math.abs(v) : Infinity);
      expect(peak).toBeGreaterThan(0.1);
      expect(peak).toBeLessThanOrEqual(1);
    };
    for (const s of Object.values(SFX)) check(s.make(Math.random));
    for (const i of Object.values(INSTRUMENTS)) for (const n of i.notes) check(i.make(Math.random, n));
  });
  it('the score stays inside its bars and the instruments’ ranges', () => {
    for (const t of TUNES) {
      for (let b = 0; b < t.bars; b++) {
        for (const n of t.bar(b, () => 0.5)) {
          expect(n.at).toBeGreaterThanOrEqual(0);
          expect(n.at).toBeLessThan(16.5);
          if (!n.midi) continue;
          const near = Math.min(...INSTRUMENTS[n.inst].notes.map((m) => Math.abs(m - n.midi)));
          expect(near, `${t.name} bar ${b} ${n.inst} ${n.midi}`).toBeLessThanOrEqual(7);
        }
      }
      for (let i = 0; i < 16; i++) expect(stepTime(t, i + 1)).toBeGreaterThan(stepTime(t, i));
    }
  });
});
