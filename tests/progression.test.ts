import { describe, expect, it } from 'vitest';
import { CONFIG, ECON, OBJECTS, POWERUPS, POWERUP_RULES, UPGRADES } from '../src/config';
import { Sim, type SimEvent } from '../src/game/sim';
import { curve, deriveStats, describeUpgrade, emptyLevels, upgradeCost, unlockCost } from '../src/game/upgrades';
import { SAVE_KEY, defaultSave, parseSave, sanitize } from '../src/game/save';

const DT = 1 / 60;
function run(sim: Sim, seconds: number, pressing: boolean | ((t: number) => boolean) = false, events: SimEvent[] = []) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) events.push(...sim.update(DT, typeof pressing === 'function' ? pressing(i * DT) : pressing));
  return events;
}
function ready(index = 0, seed = 1) {
  let s = seed;
  const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const sim = new Sim(index, { powerups: false, rng });
  sim.unlocked.fill(true);
  run(sim, CONFIG.flow.rollInTime + 0.2);
  return sim;
}

describe('upgrade costs and effects', () => {
  it('cost follows base × growth^level and is null at max', () => {
    for (const u of UPGRADES) {
      expect(upgradeCost(u.id, 0)).toBe(curve(u.base * ECON.upgradeCostMult, ECON.upgradeExp));
      expect(upgradeCost(u.id, 3)).toBe(curve(u.base * Math.pow(u.growth, 3) * ECON.upgradeCostMult, ECON.upgradeExp));
      expect(upgradeCost(u.id, u.levels)).toBeNull();
    }
  });

  it('keeps cheap early prices exactly as in the table, and the Diamond at 3,000,000', () => {
    expect(upgradeCost('force', 0)).toBe(25);
    expect(upgradeCost('speed', 0)).toBe(40);
    expect(unlockCost(1)).toBe(60);
    expect(unlockCost(2)).toBe(250);
    expect(unlockCost(OBJECTS.length - 1)).toBe(3_000_000);
  });

  it('prices only ever go up with level and with object tier', () => {
    for (const u of UPGRADES) for (let l = 1; l < u.levels; l++) expect(upgradeCost(u.id, l)!).toBeGreaterThan(upgradeCost(u.id, l - 1)!);
    for (let i = 1; i < OBJECTS.length; i++) expect(unlockCost(i)).toBeGreaterThan(unlockCost(i - 1));
  });

  it('matches the table: force ×1.35/level, plate +8%, appraiser +12%, cooling −5% heat', () => {
    const l = emptyLevels();
    l.force = 2; l.plate = 3; l.appraiser = 5; l.cooling = 4;
    const s = deriveStats(l);
    expect(s.force).toBeCloseTo(1.35 ** 2, 6);
    expect(s.damageMult).toBeCloseTo(1.24, 6);
    expect(s.payoutMult / ECON.payoutMult).toBeCloseTo(1.6, 6);
    expect(s.heatMult).toBeCloseTo(0.8, 6);
    expect(s.coolMult).toBeGreaterThan(1);
  });

  it('auto press runs 20% to 60% of force across 5 levels', () => {
    const f = [1, 2, 3, 4, 5].map((n) => deriveStats({ ...emptyLevels(), auto: n }).autoForce);
    expect(f[0]).toBeCloseTo(0.2);
    expect(f[4]).toBeCloseTo(0.6);
    expect(deriveStats(emptyLevels()).autoForce).toBe(0);
  });

  it('describeUpgrade gives a current and next value, null next at max', () => {
    const d = describeUpgrade('force', 0);
    expect(d.current).toContain('/s');
    expect(d.next).toContain('/s');
    expect(d.next).not.toBe(d.current);
    expect(describeUpgrade('plate', 8).next).toBeNull();
  });
});

describe('shop', () => {
  it('buying spends money, raises level and recomputes stats', () => {
    const sim = ready(0);
    sim.money = 1000;
    const before = sim.stats.force;
    const cost = sim.upgradeCostNow('force')!;
    expect(sim.buyUpgrade('force')).toBe(true);
    expect(sim.money).toBe(1000 - cost);
    expect(sim.levels.force).toBe(1);
    expect(sim.stats.force).toBeGreaterThan(before);
  });

  it('refuses when poor or maxed', () => {
    const sim = ready(0);
    sim.money = 1;
    expect(sim.buyUpgrade('force')).toBe(false);
    sim.money = 1e12;
    for (let i = 0; i < 40; i++) sim.buyUpgrade('plate');
    expect(sim.levels.plate).toBe(8);
    expect(sim.buyUpgrade('plate')).toBe(false);
  });

  it('unlocking an object costs its price and enables selection', () => {
    const sim = new Sim(0, { powerups: false });
    expect(sim.select(1)).toBe(false);
    sim.money = OBJECTS[1].unlockCost;
    expect(sim.unlockObject(1)).toBe(true);
    expect(sim.money).toBe(0);
    expect(sim.select(1)).toBe(true);
    expect(sim.unlockObject(1)).toBe(false); // already owned
  });

  it('more force breaks things faster', () => {
    const a = ready(2);
    const b = ready(2);
    b.money = 1e6;
    for (let i = 0; i < 4; i++) b.buyUpgrade('force');
    run(a, 2, true);
    run(b, 2, true);
    expect(b.toughnessLeft).toBeLessThan(a.toughnessLeft);
  });

  it('appraiser and workshop raise payouts', () => {
    const sim = ready(0);
    sim.money = 1e6;
    sim.buyUpgrade('appraiser');
    sim.buyUpgrade('workshop');
    const before = sim.money;
    const ev = run(sim, 4, true);
    const brk = ev.find((e) => e.type === 'break') as Extract<SimEvent, { type: 'break' }>;
    expect(brk.payout).toBeGreaterThan(OBJECTS[0].payout);
    expect(sim.money).toBe(before - 0 + brk.payout);
  });
});

describe('collection bin', () => {
  it('empties every N breaks and pays a bonus proportional to the cycle earnings', () => {
    const sim = ready(0);
    sim.money = 1e9;
    sim.levels.bin = 2;
    sim.stats = deriveStats(sim.levels);
    sim.stats.force = 40;
    const events: SimEvent[] = [];
    let guard = 0;
    while (!events.some((e) => e.type === 'binEmptied') && guard++ < 400) run(sim, 0.5, true, events);
    const emptied = events.find((e) => e.type === 'binEmptied') as Extract<SimEvent, { type: 'binEmptied' }>;
    expect(emptied).toBeTruthy();
    const breaks = events.filter((e) => e.type === 'break').length;
    expect(breaks).toBe(ECON.binBreaks);
    expect(emptied.bonus).toBe(Math.round(ECON.binBreaks * OBJECTS[0].payout * 0.2));
    expect(sim.binFill).toBe(0);
  });
});

describe('auto press', () => {
  it('crushes with no input and builds heat, then pauses before overheating', () => {
    const sim = ready(2);
    sim.levels.auto = 3;
    sim.stats = deriveStats(sim.levels);
    run(sim, 6, false);
    expect(sim.toughnessLeft).toBeLessThan(OBJECTS[2].toughness);
    expect(sim.heat).toBeGreaterThan(5);
    // long run on a tough object never overheats by itself
    const hard = ready(3);
    hard.levels.auto = 5;
    hard.stats = deriveStats(hard.levels);
    run(hard, 60, false);
    expect(hard.overheats).toBe(0);
    expect(hard.heat).toBeLessThan(80);
  });

  it('is slower than a held press', () => {
    const a = ready(3);
    const b = ready(3);
    a.levels.auto = 1; a.stats = deriveStats(a.levels);
    b.levels.auto = 1; b.stats = deriveStats(b.levels);
    run(a, 3, false);
    run(b, 3, true);
    expect(b.toughnessLeft).toBeLessThan(a.toughnessLeft);
  });
});

describe('powerups', () => {
  function withPending(kind: (typeof POWERUPS)[number]['id'], sim = ready(2)) {
    sim.pending.push({ id: 99, kind, ttl: 999, ttl0: 999 });
    return sim;
  }

  it('spawns on a timer, expires if ignored, never more than maxPending', () => {
    let s = 7;
    const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const sim = new Sim(0, { rng });
    const ev = run(sim, 200);
    const spawns = ev.filter((e) => e.type === 'powerupSpawn').length;
    const expires = ev.filter((e) => e.type === 'powerupExpire').length;
    expect(spawns).toBeGreaterThanOrEqual(3);
    expect(spawns).toBeLessThanOrEqual(10);
    expect(expires).toBeGreaterThanOrEqual(spawns - POWERUP_RULES.maxPending);
    expect(sim.pending.length).toBeLessThanOrEqual(POWERUP_RULES.maxPending);
  });

  it('magnet makes powerups more frequent', () => {
    const count = (level: number) => {
      let s = 3;
      const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      const sim = new Sim(0, { rng });
      sim.levels.magnet = level;
      sim.stats = deriveStats(sim.levels);
      let n = 0;
      for (let i = 0; i < 60 * 600; i++) for (const e of sim.update(DT, false)) if (e.type === 'powerupSpawn') { n++; sim.collect(e.id); }
      return n;
    };
    expect(count(6)).toBeGreaterThan(count(0) * 1.4);
  });

  it('overdrive triples force for its duration, then ends', () => {
    const sim = withPending('overdrive');
    const base = sim.forceNow;
    expect(sim.collect(99)).toBe(true);
    expect(sim.forceNow).toBeCloseTo(base * 3);
    const ev = run(sim, 11);
    expect(ev.some((e) => e.type === 'powerupEnd')).toBe(true);
    expect(sim.forceNow).toBeCloseTo(base);
  });

  it('coolant zeroes heat and blocks heat gain; also unlocks an overheated press', () => {
    const sim = withPending('coolant', ready(3));
    run(sim, 10, true);
    expect(sim.heat).toBeGreaterThan(30);
    sim.collect(99);
    expect(sim.heat).toBe(0);
    run(sim, 5, true);
    expect(sim.heat).toBe(0);
    const lockedSim = withPending('coolant', ready(3));
    lockedSim.heat = 100;
    lockedSim.locked = true;
    lockedSim.collect(99);
    expect(lockedSim.locked).toBe(false);
  });

  it('gold rush doubles the payout', () => {
    const sim = withPending('goldrush', ready(0));
    sim.collect(99);
    const ev = run(sim, 4, true);
    const brk = ev.find((e) => e.type === 'break') as Extract<SimEvent, { type: 'break' }>;
    expect(brk.payout).toBe(OBJECTS[0].payout * 2);
    expect(brk.goldRush).toBe(true);
  });

  it('nitro triples plate speed', () => {
    const a = ready(3);
    const b = withPending('nitro', ready(3));
    b.collect(99);
    a.update(DT, true); b.update(DT, true);
    run(a, 0.15, true); run(b, 0.15, true);
    expect(b.plateY).toBeLessThan(a.plateY);
  });

  it('cash crate pays a multiple of the current object payout', () => {
    const sim = withPending('crate', ready(3));
    const before = sim.money;
    sim.collect(99);
    expect(sim.money - before).toBe(Math.round(OBJECTS[3].payout * POWERUP_RULES.crateMult * sim.stats.payoutMult));
  });

  it('golden object makes the NEXT object gold and pays 10×', () => {
    const sim = withPending('golden', ready(0));
    sim.collect(99);
    expect(sim.goldenActive).toBe(false); // current one is untouched
    const ev = run(sim, 4, true);
    const first = ev.find((e) => e.type === 'break') as Extract<SimEvent, { type: 'break' }>;
    expect(first.golden).toBe(false);
    const ev2 = run(sim, CONFIG.flow.spawnDelay + CONFIG.flow.rollInTime + 0.5, false);
    expect([...ev, ...ev2].some((e) => e.type === 'spawn' && e.golden)).toBe(true);
    const ev3 = run(sim, 4, true);
    const gold = ev3.find((e) => e.type === 'break') as Extract<SimEvent, { type: 'break' }>;
    expect(gold.golden).toBe(true);
    expect(gold.payout).toBe(OBJECTS[0].payout * 10);
    // and only once
    run(sim, CONFIG.flow.spawnDelay + CONFIG.flow.rollInTime + 0.5, false);
    const ev4 = run(sim, 4, true);
    expect((ev4.find((e) => e.type === 'break') as Extract<SimEvent, { type: 'break' }>).payout).toBe(OBJECTS[0].payout);
  });

  it('collecting an expired powerup fails', () => {
    const sim = ready(0);
    expect(sim.collect(12345)).toBe(false);
  });
});

describe('the Diamond', () => {
  const D = OBJECTS.length - 1;
  it('resets all damage when released', () => {
    const sim = ready(D);
    sim.stats.force = 1000;
    run(sim, 1.0, true);
    expect(sim.toughnessLeft).toBeLessThan(OBJECTS[D].toughness);
    const ev = run(sim, 0.3, false);
    expect(ev.some((e) => e.type === 'reset')).toBe(true);
    expect(sim.toughnessLeft).toBe(OBJECTS[D].toughness);
  });

  it('resets on overheat', () => {
    const sim = ready(D);
    sim.stats.force = 1;
    const ev: SimEvent[] = [];
    while (!ev.some((e) => e.type === 'overheat') && sim.time < 60) run(sim, 0.1, true, ev);
    expect(sim.overheats).toBe(1);
    run(sim, 0.1, true, ev);
    expect(sim.toughnessLeft).toBe(OBJECTS[D].toughness);
    expect(ev.some((e) => e.type === 'reset')).toBe(true);
  });

  it('breaks with enough force in one hold, without paying money', () => {
    const sim = ready(D);
    sim.stats.force = 12000;
    const ev = run(sim, 4, true);
    const brk = ev.find((e) => e.type === 'break') as Extract<SimEvent, { type: 'break' }>;
    expect(brk).toBeTruthy();
    expect(brk.finale).toBe(true);
    expect(sim.money).toBe(0);
  });
});

describe('save system', () => {
  it('round-trips through sim.toSave and the constructor', () => {
    const sim = ready(0);
    sim.money = 4321;
    sim.levels.force = 7; sim.levels.bin = 2;
    sim.unlocked[1] = true; sim.unlocked[3] = true;
    sim.select(3);
    const sv = parseSave(JSON.stringify(sim.toSave(0.4, true)));
    const sim2 = new Sim(0, { save: sv, powerups: false });
    expect(sim2.money).toBe(4321);
    expect(sim2.levels.force).toBe(7);
    expect(sim2.unlocked[3]).toBe(true);
    expect(sim2.objIndex).toBe(3);
    expect(sim2.stats.force).toBeCloseTo(1.35 ** 7);
    expect(sv.volume).toBe(0.4);
    expect(sv.muted).toBe(true);
  });

  it('survives garbage: bad JSON, wrong types, out-of-range numbers, negative money', () => {
    expect(parseSave(null)).toEqual(defaultSave());
    expect(parseSave('{not json')).toEqual(defaultSave());
    expect(parseSave('42')).toEqual(defaultSave());
    expect(parseSave('[]').money).toBe(0);
    const bad = sanitize({ money: -50, levels: { force: 999, speed: 'x', plate: -3, nope: 1 }, unlocked: 'yes', selected: 99, volume: 7, muted: 'true', crushed: NaN });
    expect(bad.money).toBe(0);
    expect(bad.levels.force).toBe(25);
    expect(bad.levels.speed).toBe(0);
    expect(bad.levels.plate).toBe(0);
    expect(bad.unlocked[0]).toBe(true);
    expect(bad.unlocked.slice(1).every((x) => !x)).toBe(true);
    expect(bad.selected).toBe(0);
    expect(bad.volume).toBe(1);
    expect(bad.muted).toBe(false);
    expect(bad.crushed).toBe(0);
  });

  it('never selects a locked object from a tampered save', () => {
    const s = sanitize({ selected: 5, unlocked: [true, true] });
    expect(s.selected).toBe(0);
  });

  it('loadSave falls back when localStorage throws', async () => {
    const orig = (globalThis as { localStorage?: unknown }).localStorage;
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('denied'); },
      removeItem() { throw new Error('denied'); },
    };
    const m = await import('../src/game/save');
    expect(m.loadSave().money).toBe(0);
    expect(m.writeSave({ ...defaultSave(), money: 9 })).toBe(false);
    expect(m.loadSave().money).toBe(9); // memory fallback
    (globalThis as { localStorage?: unknown }).localStorage = orig;
    expect(SAVE_KEY).toBe('pressit.save');
  });
});

describe('Prestige', () => {
  it('resets the run but keeps (and counts) the prestige', () => {
    const sim = ready(0);
    sim.money = 5e6;
    sim.levels.force = 9;
    sim.unlocked.fill(true);
    sim.crushed = 40; sim.earned = 99999; sim.overheats = 3;
    const ev = sim.prestigeReset();
    expect(ev.some((e) => e.type === 'prestige')).toBe(true);
    expect(sim.prestige).toBe(1);
    expect(sim.money).toBe(0);
    expect(sim.levels.force).toBe(0);
    expect(sim.unlocked.filter(Boolean).length).toBe(1);
    expect([sim.crushed, sim.earned, sim.overheats, sim.playTime]).toEqual([0, 0, 0, 0]);
    expect(sim.heat).toBe(0);
    expect(sim.locked).toBe(false);
    // and the next object rolls in
    run(sim, CONFIG.flow.spawnDelay + CONFIG.flow.rollInTime + 0.3);
    expect(sim.phase).toBe('ready');
    expect(sim.objIndex).toBe(0);
  });

  it('adds a permanent payout multiplier per prestige', () => {
    expect(deriveStats(emptyLevels(), 0).payoutMult).toBeCloseTo(ECON.payoutMult);
    expect(deriveStats(emptyLevels(), 2).payoutMult).toBeCloseTo(ECON.payoutMult * (1 + 2 * ECON.prestigeBonus));
    const sim = ready(0);
    sim.prestigeReset();
    run(sim, CONFIG.flow.spawnDelay + CONFIG.flow.rollInTime + 0.3);
    const ev = run(sim, 4, true);
    const brk = ev.find((e) => e.type === 'break') as Extract<SimEvent, { type: 'break' }>;
    expect(brk.payout).toBe(Math.round(OBJECTS[0].payout * (1 + ECON.prestigeBonus)));
  });

  it('stacks with upgrades and survives buying', () => {
    const sim = ready(0);
    sim.prestigeReset();
    sim.money = 1e6;
    sim.buyUpgrade('appraiser');
    expect(sim.stats.payoutMult).toBeCloseTo(1.12 * (1 + ECON.prestigeBonus));
  });

  it('persists through the save', () => {
    const sim = ready(0);
    sim.prestige = 3;
    sim.beaten = 4;
    const sv = parseSave(JSON.stringify(sim.toSave()));
    expect(sv.prestige).toBe(3);
    const sim2 = new Sim(0, { save: sv, powerups: false });
    expect(sim2.prestige).toBe(3);
    expect(sim2.stats.payoutMult).toBeCloseTo(1 + 3 * ECON.prestigeBonus);
  });

  it('breaking the Diamond counts it', () => {
    const sim = ready(OBJECTS.length - 1);
    sim.stats.force = 12000;
    run(sim, 4, true);
    expect(sim.beaten).toBe(1);
  });

  it('resend re-announces the current object only when one is on the belt', () => {
    const sim = ready(2);
    expect(sim.resend()).toEqual([{ type: 'spawn', objIndex: 2, golden: false }]);
    sim.toughnessLeft = 0.01;
    run(sim, 1, true);
    expect(sim.phase).toBe('away');
    expect(sim.resend()).toEqual([]);
  });
});

describe('settings in the save', () => {
  it('defaults and clamps the new fields', () => {
    const d = defaultSave();
    expect(d.reducedMotion).toBeNull();
    expect(d.lowQuality).toBe(false);
    expect(d.hints).toBe(0);
    const s = sanitize({ music: 5, reducedMotion: 'yes', lowQuality: true, hints: 9999, prestige: -2, beaten: 1.7 });
    expect(s.music).toBe(1);
    expect(s.reducedMotion).toBeNull();
    expect(s.lowQuality).toBe(true);
    expect(s.hints).toBe(255);
    expect(s.prestige).toBe(0);
    expect(s.beaten).toBe(1);
    expect(sanitize({ reducedMotion: false }).reducedMotion).toBe(false);
  });
});

describe('reload mid-powerup', () => {
  it('keeps running powerups and a queued golden object across a save', () => {
    const sim = ready(2);
    sim.pending.push({ id: 5, kind: 'overdrive', ttl: 99, ttl0: 99 });
    sim.collect(5);
    sim.pending.push({ id: 6, kind: 'golden', ttl: 99, ttl0: 99 });
    sim.collect(6);
    run(sim, 3);
    const left = sim.active.overdrive;
    expect(left).toBeGreaterThan(5);
    const sv = parseSave(JSON.stringify(sim.toSave()));
    const sim2 = new Sim(2, { save: sv, powerups: false });
    expect(sim2.active.overdrive).toBeCloseTo(left, 5);
    expect(sim2.goldenActive).toBe(true); // the restored golden object is the one that rolls in
  });

  it('clamps tampered powerup timers', () => {
    expect(sanitize({ powerups: { overdrive: 1e9, nitro: -4, coolant: 'x' } }).powerups).toEqual({ overdrive: 60, coolant: 0, goldrush: 0, nitro: 0 });
  });
});
