import { describe, expect, it } from 'vitest';
import { CONFIG, OBJECTS } from '../src/config';
import { Sim, heightFraction, rollX, type SimEvent } from '../src/game/sim';

const DT = 1 / 120;

function run(sim: Sim, seconds: number, pressing: boolean | ((t: number) => boolean), events: SimEvent[] = []) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    const p = typeof pressing === 'function' ? pressing(i * DT) : pressing;
    events.push(...sim.update(DT, p));
  }
  return events;
}

/** Roll in and settle with no input. */
function ready(index = 0) {
  const sim = new Sim(index, { powerups: false });
  sim.unlocked.fill(true);
  run(sim, CONFIG.flow.rollInTime + 0.2, false);
  expect(sim.phase).toBe('ready');
  return sim;
}

describe('object flow', () => {
  it('rolls the first object in and stops at the press', () => {
    const sim = new Sim(0, { powerups: false });
    expect(sim.phase).toBe('rollIn');
    run(sim, CONFIG.flow.rollInTime + 0.05, false);
    expect(sim.phase).toBe('ready');
    expect(sim.objX).toBe(0);
    expect(sim.beltVel).toBe(0);
  });

  it('rollX goes from -dist to 0 monotonically', () => {
    expect(rollX(0)).toBeCloseTo(-CONFIG.flow.rollInDist, 5);
    expect(rollX(1)).toBeCloseTo(0, 5);
    let prev = -Infinity;
    for (let p = 0; p <= 1; p += 0.05) {
      const x = rollX(p);
      expect(x).toBeGreaterThanOrEqual(prev);
      prev = x;
    }
  });

  it('cannot press while the object is still rolling in', () => {
    const sim = new Sim(0, { powerups: false });
    run(sim, 1, true);
    expect(sim.plateY).toBeCloseTo(CONFIG.press.plateUpY, 3);
    expect(sim.toughnessLeft).toBe(OBJECTS[0].toughness);
  });
});

describe('crushing', () => {
  it('lowers the plate to the object and drains toughness only while in contact', () => {
    const sim = ready(0);
    const ev = run(sim, 0.6, true);
    expect(ev.some((e) => e.type === 'impact')).toBe(true);
    expect(sim.contact).toBe(true);
    expect(sim.toughnessLeft).toBeLessThan(OBJECTS[0].toughness);
    // the plate rests on the object as it stands, even while it's still following a buckle down
    for (let seed = 1; seed <= 200; seed++) {
      let n = seed;
      const s = new Sim(0, { powerups: false, rng: () => (n = (n * 16807) % 2147483647) / 2147483647 });
      while (s.phase !== 'ready') s.update(1 / 120, false);
      run(s, 0.6, true);
      expect(s.contact).toBe(true);
      expect(s.plateY, `seed ${seed}`).toBeCloseTo(s.shown * OBJECTS[0].height * CONFIG.objectScale, 1);
      expect(s.plateY).toBeGreaterThanOrEqual(s.objTop - 0.05);
    }
  });

  it('keeps damage when released and the plate rises', () => {
    const sim = ready(2); // watermelon
    run(sim, 1.5, true);
    const left = sim.toughnessLeft;
    expect(left).toBeLessThan(OBJECTS[2].toughness);
    run(sim, 1, false);
    expect(sim.toughnessLeft).toBe(left);
    expect(sim.plateY).toBeGreaterThan(sim.objTop + 1);
    expect(sim.damage).toBeGreaterThan(0);
  });

  it('object height shrinks with damage', () => {
    const def = OBJECTS[2];
    expect(heightFraction(def, 0)).toBe(1);
    expect(heightFraction(def, 1)).toBeCloseTo(def.minCrush, 5);
    expect(heightFraction(def, 0.5)).toBeLessThan(heightFraction(def, 0.25));
  });

  it('breaks the can, pays out and moves to the next object', () => {
    const sim = ready(0);
    const ev = run(sim, 2, true);
    const brk = ev.find((e) => e.type === 'break');
    expect(brk).toBeTruthy();
    expect(sim.money).toBe(OBJECTS[0].payout);
    expect(sim.crushed).toBe(1);
    // plate auto-retracts even though the player keeps holding
    run(sim, 0.5, true);
    expect(sim.plateY).toBeGreaterThan(CONFIG.press.retractTo - 0.2);
    // next object rolls in
    run(sim, CONFIG.flow.spawnDelay + CONFIG.flow.rollInTime + 0.3, false);
    expect(sim.phase).toBe('ready');
    expect(sim.toughnessLeft).toBe(OBJECTS[0].toughness);
  });

  it('emits stage events in order', () => {
    const sim = ready(1);
    const ev = run(sim, 4, true).filter((e) => e.type === 'stage') as Extract<SimEvent, { type: 'stage' }>[];
    expect(ev.map((e) => e.stage)).toEqual([1, 2, 3]);
  });
});

describe('heat', () => {
  it('rises while pressing under load and falls when idle', () => {
    const sim = ready(2);
    run(sim, 2, true);
    const hot = sim.heat;
    expect(hot).toBeGreaterThan(15);
    run(sim, 1, false);
    expect(sim.heat).toBeLessThan(hot - 6);
  });

  it('does not heat while the plate is just moving', () => {
    const sim = new Sim(0, { powerups: false });
    run(sim, 1, true);
    expect(sim.heat).toBe(0);
  });

  it('overheats at 100, locks and lifts the press, then unlocks at 40', () => {
    const sim = ready(3); // clock: 200 toughness, needs sustained pressing
    const ev = run(sim, 12, true);
    expect(ev.some((e) => e.type === 'overheat')).toBe(true);
    expect(sim.locked).toBe(true);
    expect(sim.overheats).toBe(1);
    // locked: holding does nothing
    const left = sim.toughnessLeft;
    run(sim, 1, true);
    expect(sim.toughnessLeft).toBe(left);
    expect(sim.plateY).toBeGreaterThan(CONFIG.press.retractTo - 0.2);
    // cools to 40 then unlocks
    const ev2 = run(sim, 10, false);
    expect(ev2.some((e) => e.type === 'cooled')).toBe(true);
    expect(sim.locked).toBe(false);
    expect(sim.heat).toBeLessThanOrEqual(CONFIG.heat.unlockAt + 0.5);
  });

  it('pays +25% when the object breaks in the risk zone', () => {
    const def = OBJECTS[2];
    const sim = ready(2);
    sim.heat = CONFIG.heat.riskZone + 5;
    sim.toughnessLeft = 0.5;
    const ev = run(sim, 1.5, true);
    const brk = ev.find((e) => e.type === 'break') as Extract<SimEvent, { type: 'break' }>;
    expect(brk.risk).toBe(true);
    expect(brk.payout).toBe(Math.round(def.payout * CONFIG.heat.riskBonus));
  });

  it('pays the base amount below the risk zone', () => {
    const sim = ready(0);
    const ev = run(sim, 3, true);
    const brk = ev.find((e) => e.type === 'break') as Extract<SimEvent, { type: 'break' }>;
    expect(brk.risk).toBe(false);
    expect(brk.payout).toBe(OBJECTS[0].payout);
  });
});

describe('selection', () => {
  it('swaps an untouched object immediately', () => {
    const sim = ready(0);
    sim.select(2);
    const ev = run(sim, CONFIG.flow.spawnDelay + 0.1, false);
    expect(ev.some((e) => e.type === 'discard')).toBe(true);
    expect(sim.objIndex).toBe(2);
    expect(sim.phase).toBe('rollIn');
  });

  it('queues the selection when the current object is damaged', () => {
    const sim = ready(1);
    run(sim, 0.5, true);
    expect(sim.damage).toBeGreaterThan(0);
    sim.select(0);
    expect(sim.objIndex).toBe(1);
    run(sim, 8, true);
    run(sim, CONFIG.flow.spawnDelay + 0.2, false);
    expect(sim.objIndex).toBe(0);
  });

  it('ignores invalid indices', () => {
    const sim = ready(0);
    expect(sim.select(99)).toBe(false);
    expect(sim.select(-1)).toBe(false);
  });
});

describe('stats multipliers', () => {
  it('force multiplier speeds up crushing', () => {
    const a = ready(2);
    const b = ready(2);
    b.stats.force = 2;
    run(a, 1.5, true);
    run(b, 1.5, true);
    expect(b.toughnessLeft).toBeLessThan(a.toughnessLeft);
  });
});

describe('impact detection', () => {
  it('emits exactly one impact per landing regardless of frame rate', () => {
    for (const hz of [30, 45, 60, 75, 90, 120, 144, 240]) {
      const sim = new Sim(0, { powerups: false });
      const dt = 1 / hz;
      for (let i = 0; i < hz * 2.5; i++) sim.update(dt, false);
      let impacts = 0;
      for (let i = 0; i < hz * 1.2; i++) impacts += sim.update(dt, true).filter((e) => e.type === 'impact').length;
      expect(impacts, `${hz} Hz`).toBe(1);
    }
  });
});
