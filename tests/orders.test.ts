import { describe, expect, it } from 'vitest';
import { CONFIG, OBJECTS } from '../src/config';
import { makeOrder, ORDER_KINDS } from '../src/game/orders';
import { parseSave } from '../src/game/save';
import { Sim } from '../src/game/sim';
import { makeItem } from '../src/r2d/items';

const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

/** Hold the press until the object breaks, with the dial pinned at `heat`. */
function breakAt(sim: Sim, heat: number) {
  const n = sim.crushed;
  for (let i = 0; i < 20000 && sim.crushed === n; i++) {
    sim.heat = heat;
    const e = sim.update(1 / 120, true).find((x) => x.type === 'break');
    if (e && e.type === 'break') return e;
  }
  throw new Error('never broke');
}

describe('Work orders', () => {
  it('only ever asks for things that can be done', () => {
    const rng = seeded(7);
    for (let i = 0; i < 400; i++) {
      const unlocked = OBJECTS.map((_, k) => k <= i % OBJECTS.length);
      const o = makeOrder(i, { unlocked, payoutMult: 1, canBuy: false }, rng);
      expect(ORDER_KINDS).toContain(o.kind);
      expect(unlocked[o.obj]).toBe(true);
      expect(OBJECTS[o.obj].finale ?? false).toBe(false);
      if (i > 5) expect(o.kind).not.toBe('buy');
      expect(o.need).toBeGreaterThan(0);
      expect(o.reward).toBeGreaterThan(0);
    }
  });
  it('waits for the tutorial, counts, pays once, then hands out another', () => {
    const sim = new Sim(0, { powerups: false, rng: seeded(3) });
    for (let i = 0; i < 600; i++) sim.update(1 / 120, false);
    expect(sim.order).toBeNull();
    sim.ordersOn = true;
    for (let i = 0; i < 300; i++) sim.update(1 / 120, false);
    const { need, reward } = sim.order!;
    let paid = 0;
    for (let i = 0; i < need; i++) paid += breakAt(sim, 10).payout;
    expect(sim.ordersDone).toBe(1);
    expect(sim.money).toBe(paid + reward);
    for (let i = 0; i < 600; i++) sim.update(1 / 120, false);
    expect(sim.order!.kind).toBe('hot');
  });
  it('survives a reload, and junk in the save is ignored', () => {
    const sim = new Sim(0, { powerups: false });
    sim.ordersOn = true;
    for (let i = 0; i < 300; i++) sim.update(1 / 120, false);
    breakAt(sim, 10);
    const back = new Sim(0, { save: parseSave(JSON.stringify(sim.toSave())) });
    expect(back.order).toEqual(sim.order);
    expect(parseSave('{"order":{"kind":"nope","need":1e99},"ordersDone":"x"}').order).toBeNull();
    expect(parseSave('{"order":{"kind":"crush","obj":5,"need":3}}').order).toBeNull();
  });
});

describe('Hot streak', () => {
  it('grows while you break things hot, caps, and ends on a cold break or an overheat', () => {
    const H = CONFIG.heat;
    const sim = new Sim(0, { powerups: false });
    expect(breakAt(sim, 80).heatBonus).toBeCloseTo(H.riskBonus);
    expect(breakAt(sim, 80).heatBonus).toBeCloseTo(H.riskBonus * 1.1);
    expect(breakAt(sim, 93).heatBonus).toBeCloseTo(H.redBonus * 1.2);
    for (let i = 0; i < 8; i++) breakAt(sim, 80);
    expect(breakAt(sim, 80).heatBonus).toBeCloseTo(H.riskBonus * (1 + H.streakStep * H.streakMax));
    expect(breakAt(sim, 20).heatBonus).toBe(1);
    expect(sim.streak).toBe(0);
  });
});

describe('Soft bodies', () => {
  it('fit between the plate and the bed, stay finite, and never turn inside out', () => {
    for (const d of OBJECTS) {
      for (const seed of [1, 22, 333]) {
        const it = makeItem(d.kind, seed);
        const s = it.soft;
        const end = d.minCrush * it.h;
        for (let i = 0; i < 150; i++) s.step(1 / 120, it.h + (end - it.h) * Math.min(1, i / 120));
        const e = s.extent();
        expect(Number.isFinite(e.x0 + e.x1 + e.top)).toBe(true);
        expect(e.top, `${d.name} top`).toBeLessThan(end + 6);
        expect(e.x1 - e.x0, `${d.name} width`).toBeLessThan(it.w * 2.2);
        expect(e.x1 - e.x0).toBeGreaterThan(it.w * 0.6);
        // higher points stay higher
        for (let x = -0.3; x <= 0.3; x += 0.15) {
          let last = -Infinity;
          for (let y = 0; y <= 1; y += 0.1) {
            const Y = s.map(x * it.w, y * it.h)[1];
            expect(Y).toBeGreaterThanOrEqual(last - 0.5);
            last = Y;
          }
        }
      }
    }
  });
  it('a melon bulges, a bowling ball barely moves, a duck springs back', () => {
    const squash = (k: 'melon' | 'bowling' | 'duck', to: number) => {
      const it = makeItem(k, 5);
      const w0 = it.soft.extent();
      for (let i = 0; i < 150; i++) it.soft.step(1 / 120, it.h * (1 + (to - 1) * Math.min(1, i / 100)));
      return { it, w0: w0.x1 - w0.x0, e: it.soft.extent() };
    };
    const m = squash('melon', 0.66);
    expect(m.e.x1 - m.e.x0).toBeGreaterThan(m.w0 * 1.03);
    const b = squash('bowling', 0.93);
    expect(Math.abs(b.e.x1 - b.e.x0 - b.w0)).toBeLessThan(b.w0 * 0.08);
    const d = squash('duck', 0.3);
    for (let i = 0; i < 240; i++) d.it.soft.step(1 / 120, 1e6);
    expect(d.it.soft.extent().top).toBeGreaterThan(d.it.h * 0.75);
  });
});
