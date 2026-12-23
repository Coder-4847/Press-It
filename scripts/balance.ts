// Headless balance check. A bot "actively plays" the real Sim at 60 Hz: it holds the press,
// releases before overheating, picks the best object, and buys the best upgrade per dollar.
//
//   npm run balance                 # report + pass/fail against the targets in the master prompt
//   npm run balance -- --powerups   # bot also grabs every powerup (optimistic)
//   npm run balance -- --timeline   # print every purchase
//
// Targets: first upgrade within 30 s; a new object or upgrade at least every 3 min;
// The Diamond broken within 60-90 minutes of active play.
import { CONFIG, ECON, OBJECTS, UPGRADES, type UpgradeId } from '../src/config';
import { Sim } from '../src/game/sim';
import { deriveStats, upgradeCost, unlockCost, type Levels } from '../src/game/upgrades';

const args = new Set(process.argv.slice(2));
// quick tuning sweeps: --upgradeExp=0.4 --unlockExp=0.05 --payoutMult=0.8 --force=10
for (const a of args) {
  const m = /^--(\w+)=([\d.]+)$/.exec(a);
  if (!m) continue;
  if (m[1] === 'force') CONFIG.press.baseForce = parseFloat(m[2]);
  else (ECON as Record<string, number>)[m[1]] = parseFloat(m[2]);
}
const SHOW_TIMELINE = args.has('--timeline');
const DT = 1 / 60;
const MAX_TIME = 3 * 3600;

const fmt = (t: number) => `${String(Math.floor(t / 60)).padStart(3, ' ')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

// ---------------------------------------------------------------- analytic income model (the bot's "judgement")
const OVERHEAD = CONFIG.flow.spawnDelay + CONFIG.flow.rollInTime + 0.5;

function objRate(levels: Levels, i: number): number {
  const S = deriveStats(levels);
  const o = OBJECTS[i];
  if (o.finale) return 0;
  const F = CONFIG.press.baseForce * S.force * S.damageMult;
  const Tk = o.toughness / F + 0.25; // kill time (+ ramp)
  const Hk = (o.toughness / F) * CONFIG.heat.perSec * S.heatMult;
  const coolRate = CONFIG.heat.coolPerSec * S.coolMult;
  const Tnp = Math.max(OVERHEAD, Hk / coolRate);
  const pay = o.payout * S.payoutMult * (1 + S.binBonus);
  return pay / (Tk + Tnp);
}

function bestObject(levels: Levels, unlocked: boolean[]): { i: number; rate: number } {
  let best = { i: 0, rate: 0 };
  OBJECTS.forEach((_, i) => {
    if (!unlocked[i]) return;
    const r = objRate(levels, i);
    if (r > best.rate) best = { i, rate: r };
  });
  return best;
}

/** Margin by which one continuous hold can finish the Diamond (>= 1 means feasible). */
function diamondMargin(levels: Levels): number {
  const S = deriveStats(levels);
  const D = OBJECTS[OBJECTS.length - 1];
  const F = CONFIG.press.baseForce * S.force * S.damageMult;
  const Hk = (D.toughness / F) * CONFIG.heat.perSec * S.heatMult;
  return 95 / Hk;
}

// ---------------------------------------------------------------- bot
interface Purchase { t: number; label: string; cost: number; kind: 'upgrade' | 'object'; money: number; rate: number }

function run(WITH_POWERUPS: boolean) {
  let seed = 12345;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const sim = new Sim(0, { powerups: WITH_POWERUPS, rng });
  sim.ordersOn = true;
  const purchases: Purchase[] = [];
  let hot = false;
  let diamondBroken = 0;
  let diamondUnlockedAt = 0;
  let nextDecision = 0;
  const reactAt = new Map<number, number>();

  const candidates = () => {
    const out: { label: string; cost: number; kind: 'upgrade' | 'object'; gain: number; apply: () => boolean }[] = [];
    const base = bestObject(sim.levels, sim.unlocked);
    const endgame = sim.unlocked[OBJECTS.length - 2];
    for (const u of UPGRADES) {
      const lv = sim.levels[u.id];
      const cost = upgradeCost(u.id, lv);
      if (cost === null) continue;
      const after = { ...sim.levels, [u.id]: lv + 1 } as Levels;
      let gain = bestObject(after, sim.unlocked).rate - base.rate;
      // upgrades whose value the analytic model can't see
      if (u.id === 'auto') gain += base.rate * 0.03;
      if (u.id === 'magnet') gain += base.rate * 0.04;
      if (u.id === 'speed') gain += base.rate * 0.02; // quicker plate travel
      if (endgame && ['force', 'cooling', 'plate'].includes(u.id)) {
        // working toward a Diamond that one hold can break
        gain += (Math.log(diamondMargin(after)) - Math.log(diamondMargin(sim.levels))) * base.rate * 0.6;
      }
      out.push({ label: `${u.name} → L${lv + 1}`, cost, kind: 'upgrade', gain, apply: () => sim.buyUpgrade(u.id as UpgradeId) });
    }
    OBJECTS.forEach((o, i) => {
      if (sim.unlocked[i]) return;
      const cost = unlockCost(i);
      const un = sim.unlocked.map((x, k) => x || k === i);
      let gain = bestObject(sim.levels, un).rate - base.rate;
      if (o.finale) {
        // The goal: only once everything else is owned and one hold can break it.
        if (!sim.unlocked[OBJECTS.length - 2] || diamondMargin(sim.levels) < 1) return;
        gain = base.rate * 5;
      }
      out.push({ label: `Unlock ${o.name}`, cost, kind: 'object', gain, apply: () => sim.unlockObject(i) });
    });
    return out;
  };

  const decide = () => {
    // buy loop: best gain-per-dollar; if it isn't affordable yet, take a clearly good cheaper one.
    for (let guard = 0; guard < 8; guard++) {
      const c = candidates().filter((x) => x.gain > 0 || x.kind === 'object' || sim.time - (purchases.at(-1)?.t ?? 0) > 100);
      if (!c.length) return;
      c.sort((a, b) => b.gain / b.cost - a.gain / a.cost);
      // A real player spends their very first dollars on the first thing they can afford.
      if (!purchases.length) {
        const cheap = c.filter((x) => x.kind === 'upgrade').sort((a, b) => a.cost - b.cost)[0];
        if (cheap && sim.money >= cheap.cost) c.unshift(cheap);
      }
      const best = c[0];
      let pick = sim.money >= best.cost ? best : undefined;
      if (!pick) {
        // Don't stall: a cheap purchase is fine if it's not much worse per dollar and
        // doesn't delay the target purchase by more than ~20%.
        const wait = (best.cost - sim.money) / Math.max(1, bestObject(sim.levels, sim.unlocked).rate);
        pick = c.find((x) => sim.money >= x.cost && x.gain / x.cost >= (best.gain / best.cost) * 0.35 && x.cost <= (best.cost - sim.money) * 0.35 + 1 && wait > 0);
      }
      if (!pick && sim.time - (purchases.at(-1)?.t ?? 0) > 100) {
        // Waiting a long time for a big purchase? A real player buys whatever cheap upgrade is affordable.
        pick = c.filter((x) => sim.money >= x.cost && x.kind === 'upgrade').sort((a, b) => a.cost - b.cost)[0];
      }
      if (!pick) return;
      const before = bestObject(sim.levels, sim.unlocked).rate;
      if (!pick.apply()) return;
      const after = bestObject(sim.levels, sim.unlocked);
      purchases.push({ t: sim.time, label: pick.label, cost: pick.cost, kind: pick.kind, money: sim.money, rate: after.rate });
      if (pick.label.includes('Diamond')) diamondUnlockedAt = sim.time;
      void before;
    }
  };

  while (sim.time < MAX_TIME && !diamondBroken) {
    // ---- decisions twice a second
    if (sim.time >= nextDecision) {
      nextDecision = sim.time + 0.5;
      decide();
      // choose what to crush next
      if (sim.unlocked[OBJECTS.length - 1] && diamondMargin(sim.levels) >= 1) sim.select(OBJECTS.length - 1);
      else {
        const b = bestObject(sim.levels, sim.unlocked);
        if (b.i !== sim.selectedIndex) sim.select(b.i);
      }
    }
    // ---- press policy
    if (sim.heat >= 97) hot = true;
    else if (hot && sim.heat <= 50) hot = false;
    const diamond = sim.def.finale;
    // The Diamond needs one uninterrupted hold: wait until cool enough to finish it.
    let press = !sim.locked && !hot && sim.phase === 'ready';
    if (diamond && sim.phase === 'ready' && sim.toughnessLeft >= sim.def.toughness - 1) {
      const F = sim.forceNow;
      const Hk = (sim.def.toughness / F) * CONFIG.heat.perSec * sim.stats.heatMult;
      press = !sim.locked && sim.heat + Hk <= 98;
    }
    if (WITH_POWERUPS) {
      for (const p of sim.pending) {
        // a human notices ~3 in 4 of them, about 2.5 s after they appear
        if (!reactAt.has(p.id)) reactAt.set(p.id, rng() < 0.75 ? sim.time + 2.5 : Infinity);
        if (sim.time >= reactAt.get(p.id)!) sim.collect(p.id);
      }
    }
    const ev = sim.update(DT, press || sim.phase !== 'ready');
    for (const e of ev) if (e.type === 'break' && e.finale) diamondBroken = sim.time;
  }

  return { sim, purchases, diamondBroken, diamondUnlockedAt };
}

// ---------------------------------------------------------------- report
function report(label: string, withPowerups: boolean, headline: boolean) {
  const { sim, purchases, diamondBroken, diamondUnlockedAt } = run(withPowerups);
  const first = purchases[0];
  const gaps: { from: number; to: number; gap: number; label: string }[] = [];
  let prev = 0;
  for (const p of purchases) {
    gaps.push({ from: prev, to: p.t, gap: p.t - prev, label: p.label });
    prev = p.t;
  }
  const maxGap = gaps.reduce((a, g) => (g.gap > a.gap ? g : a), { gap: 0, from: 0, to: 0, label: '' });
  const objTimes = purchases.filter((p) => p.kind === 'object');

  console.log(`\nPRESS IT balance bot: ${label}`);
  console.log('='.repeat(78));
  if (SHOW_TIMELINE) {
    for (const p of purchases) console.log(`${fmt(p.t)}  ${p.label.padEnd(30)} ${money(p.cost).padStart(11)}   income ≈ ${money(p.rate)}/s`);
    console.log('-'.repeat(78));
  }
  console.log('Object unlock times: ' + objTimes.map((p) => `${p.label.replace('Unlock ', '')} ${fmt(p.t).trim()}`).join(' · '));
  console.log(`Upgrade levels at end: ${UPGRADES.map((u) => `${u.id} ${sim.levels[u.id]}/${u.levels}`).join('  ')}`);
  console.log(`Crushed ${sim.crushed} objects · overheats ${sim.overheats} · earned ${money(sim.earned)}\n`);

  const checks: [string, boolean, string][] = [
    ['First upgrade within 30 s', !!first && first.t <= 30, first ? `${first.t.toFixed(1)} s (${first.label})` : 'none'],
    ['Something new at least every 3 min', maxGap.gap <= 180, `longest gap ${(maxGap.gap / 60).toFixed(1)} min (${fmt(maxGap.from).trim()} → ${fmt(maxGap.to).trim()}, bought ${maxGap.label})`],
    ['Diamond broken in 60-90 min', diamondBroken >= 3600 && diamondBroken <= 5400, diamondBroken ? `${(diamondBroken / 60).toFixed(1)} min (unlocked at ${(diamondUnlockedAt / 60).toFixed(1)} min)` : 'never'],
  ];
  let ok = true;
  for (const [name, pass, info] of checks) {
    console.log(`${headline ? (pass ? 'PASS' : 'FAIL') : pass ? 'ok  ' : 'info'}  ${name.padEnd(36)} ${info}`);
    if (headline) ok = ok && pass;
  }
  return ok;
}

const ok = report('active player, collects ~75% of powerups (the target)', true, true);
report('active player, ignores powerups (slower bound, informational)', false, false);
console.log();
process.exit(ok ? 0 : 1);
