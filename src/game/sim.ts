// Pure game simulation: plate motion, contact, damage, heat, payout, object flow.
// No rendering or audio in here; the renderer reads state and reacts to events.
import { CONFIG, ECON, OBJECTS, POWERUPS, POWERUP_RULES, UPGRADES, type ObjectDef, type PowerupId, type UpgradeId } from '../config';
import { defaultStats, deriveStats, emptyLevels, unlockCost, upgradeCost, type Levels, type PressStats } from './upgrades';
import type { SaveData } from './save';
import { makeOrder, orderText, type Order, type OrderKind } from './orders';

export { defaultStats };
export type { PressStats };

export type Phase = 'away' | 'rollIn' | 'ready';

export type SimEvent =
  | { type: 'spawn'; objIndex: number; golden: boolean }
  | { type: 'discard'; objIndex: number; damage: number }
  | { type: 'impact'; speed: number; objIndex: number }
  | { type: 'stage'; stage: number; objIndex: number }
  | { type: 'break'; objIndex: number; payout: number; risk: boolean; heat: number; golden: boolean; goldRush: boolean; finale: boolean; heatBonus: number; streak: number }
  | { type: 'orderNew' }
  | { type: 'orderDone'; text: string; reward: number }
  | { type: 'yield'; k: number; objIndex: number }
  | { type: 'slam'; objIndex: number }
  | { type: 'reset'; objIndex: number }
  | { type: 'overheat' }
  | { type: 'cooled' }
  | { type: 'bottom'; speed: number }
  | { type: 'purchase'; id: UpgradeId; level: number }
  | { type: 'unlock'; objIndex: number }
  | { type: 'binEmptied'; bonus: number }
  | { type: 'powerupSpawn'; id: number; kind: PowerupId; ttl: number }
  | { type: 'powerupExpire'; id: number }
  | { type: 'powerupStart'; kind: PowerupId; duration: number }
  | { type: 'powerupEnd'; kind: PowerupId }
  | { type: 'cashCrate'; amount: number }
  | { type: 'prestige'; count: number };

export interface Pending {
  id: number;
  kind: PowerupId;
  ttl: number;
  ttl0: number;
}

export interface SimOpts {
  save?: SaveData;
  rng?: () => number;
  /** Set false to disable random powerup spawning (tests, balance bots). */
  powerups?: boolean;
}

/** Fraction of the original height remaining at damage fraction d (0..1). */
export function heightFraction(def: ObjectDef, d: number): number {
  const c = Math.pow(Math.min(1, Math.max(0, d)), 0.85);
  return 1 - (1 - def.minCrush) * c;
}

/** One sudden give in an object: at damage `at` it drops by `w` of its total compression. */
export interface Yield {
  at: number;
  w: number;
}

/** Random yield points, new for every object, so no two crushes play out the same. */
export function makeYields(def: ObjectDef, rng: () => number): Yield[] {
  const n = (def.mode === 'husk' ? 4 : 3) + Math.floor(rng() * 3);
  const ys = Array.from({ length: n }, (_, i) => ({ at: 0.05 + (0.88 * (i + 0.15 + rng() * 0.7)) / n, w: 0.4 + rng() }));
  const sum = ys.reduce((a, y) => a + y.w, 0);
  for (const y of ys) y.w /= sum;
  return ys;
}

const YIELD_RAMP = 0.035;
/** Height fraction with stick-slip: it holds, then gives all at once. */
export function yieldedHeight(def: ObjectDef, d: number, ys: Yield[]): number {
  if (d <= 0) return 1;
  let step = 0;
  for (const y of ys) step += y.w * Math.min(1, Math.max(0, (d - y.at) / YIELD_RAMP));
  const smooth = (1 - heightFraction(def, d)) / (1 - def.minCrush);
  return 1 - (1 - def.minCrush) * (0.4 * smooth + 0.6 * step);
}

/** Position of the rolling-in object: eased from -dist to 0 with linearly decaying belt speed. */
export function rollX(p: number): number {
  const { rollInDist, rollInTime, beltPeak } = CONFIG.flow;
  const q = Math.min(1, Math.max(0, p));
  // belt speed v(p) = peak*(1-p); distance = peak*T*(p - p^2/2)
  const total = beltPeak * rollInTime * 0.5;
  const k = rollInDist / total;
  return -rollInDist + k * beltPeak * rollInTime * (q - (q * q) / 2);
}

export class Sim {
  money = 0;
  heat = 0;
  locked = false;
  plateY = CONFIG.press.plateUpY;
  plateVel = 0;
  phase: Phase = 'rollIn';
  objIndex = 0;
  selectedIndex = 0;
  toughnessLeft = 0;
  rollT = 0;
  awayT = 0;
  beltVel = 0;
  contact = false;
  contactTime = 0;
  private touching = false;
  retracting = false;
  /** How long the current 'away' phase lasts before the next object spawns. */
  awayLen: number = CONFIG.flow.spawnDelay;
  stage = 0;
  /** This object's own yield points (see makeYields). */
  yields: Yield[] = [];
  /** Height it actually has: it only gets shorter when the plate pushes it there. */
  shown = 1;
  private yielded = 0;
  /** The object just gave way and the plate is punching through to `slamFloor`. */
  slamming = false;
  private slamFloor = 0;
  levels: Levels = emptyLevels();
  /** Base stats derived from upgrade levels (powerups are layered on top at update time). */
  stats: PressStats = defaultStats();
  unlocked: boolean[] = OBJECTS.map((_, i) => i === 0);
  time = 0;
  /** Seconds of "no heat gain" left (Coolant powerup). */
  noHeatT = 0;

  // ---- powerups
  active: Record<PowerupId, number> = { overdrive: 0, coolant: 0, goldrush: 0, nitro: 0, crate: 0, golden: 0 };
  pending: Pending[] = [];
  goldenQueued = false;
  goldenActive = false;
  private spawnT = 0;
  private nextPowerupId = 1;
  powerupsOn: boolean;
  private rng: () => number;

  // ---- auto press + bin
  autoOn = true;
  /** 0..1: how hard the lever is being pulled (player or auto), for visuals. */
  pressAmount = 0;
  binCount = 0;
  private cycleEarned = 0;

  // ---- hot streak + work orders
  /** Objects broken in a row with the dial past 75. */
  streak = 0;
  order: Order | null = null;
  ordersDone = 0;
  /** The desk only hands out orders once the tutorial is over. */
  ordersOn = false;
  private orderWait = 1.2;
  private lastOrder?: OrderKind;

  // run stats (finale screen, Phase 3)
  crushed = 0;
  earned = 0;
  overheats = 0;
  playTime = 0;
  /** Times the Diamond has been broken and the run restarted. */
  prestige = 0;
  beaten = 0;

  private events: SimEvent[] = [];

  constructor(startIndex = 0, opts: SimOpts = {}) {
    this.rng = opts.rng ?? Math.random;
    this.powerupsOn = opts.powerups ?? true;
    if (opts.save) {
      const sv = opts.save;
      this.money = sv.money;
      this.levels = { ...sv.levels };
      this.unlocked = [...sv.unlocked];
      this.crushed = sv.crushed;
      this.earned = sv.earned;
      this.overheats = sv.overheats;
      this.playTime = sv.playTime;
      this.prestige = sv.prestige;
      for (const k of ['overdrive', 'coolant', 'goldrush', 'nitro'] as const) this.active[k] = sv.powerups[k];
      this.noHeatT = sv.powerups.coolant;
      this.goldenQueued = sv.goldenQueued;
      this.beaten = sv.beaten;
      this.order = sv.order ? { ...sv.order } : null;
      this.ordersDone = sv.ordersDone;
      this.stats = deriveStats(this.levels, this.prestige);
      startIndex = sv.selected;
    }
    this.selectedIndex = startIndex;
    this.spawnT = this.randRange(POWERUP_RULES.firstSpawnDelay[0], POWERUP_RULES.firstSpawnDelay[1]);
    this.spawn(startIndex);
  }

  private randRange(a: number, b: number) {
    return a + (b - a) * this.rng();
  }

  toSave(volume = 0.7, muted = false): SaveData {
    return {
      v: 1, money: Math.floor(this.money), levels: { ...this.levels }, unlocked: [...this.unlocked], selected: this.selectedIndex,
      crushed: this.crushed, earned: this.earned, overheats: this.overheats, playTime: this.playTime, volume, muted, savedAt: 0,
      prestige: this.prestige, beaten: this.beaten, order: this.order ? { ...this.order } : null, ordersDone: this.ordersDone, music: 0.55, reducedMotion: null, lowQuality: false, hints: 0,
      powerups: { overdrive: this.active.overdrive, coolant: this.active.coolant, goldrush: this.active.goldrush, nitro: this.active.nitro },
      goldenQueued: this.goldenQueued || this.goldenActive,
    };
  }

  get def(): ObjectDef {
    return OBJECTS[this.objIndex];
  }
  get damage(): number {
    return this.phase === 'away' ? 0 : 1 - Math.max(0, this.toughnessLeft) / this.def.toughness;
  }
  /** Height of the top of the object right now (contact height for the plate). */
  get objTop(): number {
    return this.def.height * CONFIG.objectScale * this.heightRatio;
  }
  /** Fraction of the original height left. */
  get heightRatio(): number {
    return yieldedHeight(this.def, this.damage, this.yields);
  }
  get rollProgress(): number {
    return Math.min(1, this.rollT / CONFIG.flow.rollInTime);
  }
  /** World x of the current object (0 when at the press). */
  get objX(): number {
    if (this.phase === 'rollIn') return rollX(this.rollProgress);
    return 0;
  }
  /** 0..1: how hard the press is straining right now (audio, shake). */
  get strain(): number {
    if (!this.contact) return 0;
    const P = CONFIG.press;
    return P.rampStart + (1 - P.rampStart) * Math.min(1, this.contactTime / P.rampTime);
  }
  get overheatLocked(): boolean {
    return this.locked;
  }
  /** 0..1 progress of the bin toward emptying. */
  get binFill(): number {
    return this.binCount / ECON.binBreaks;
  }
  /** Toughness drained per second at full pressure right now, powerups included. */
  get forceNow(): number {
    return CONFIG.press.baseForce * this.stats.force * this.stats.damageMult * (this.active.overdrive > 0 ? POWERUP_RULES.overdriveForce : 1);
  }

  private spawn(index: number) {
    this.objIndex = index;
    this.toughnessLeft = OBJECTS[index].toughness;
    this.phase = 'rollIn';
    this.rollT = 0;
    this.stage = 0;
    this.yields = makeYields(OBJECTS[index], this.rng);
    this.yielded = 0;
    this.shown = 1;
    this.contact = false;
    this.contactTime = 0;
    this.goldenActive = false;
    if (this.goldenQueued && !OBJECTS[index].finale) {
      this.goldenActive = true;
      this.goldenQueued = false;
    }
    this.events.push({ type: 'spawn', objIndex: index, golden: this.goldenActive });
  }

  /** Re-announce the current object so a renderer that just attached can build it. */
  resend(): SimEvent[] {
    return this.phase === 'away' ? [] : [{ type: 'spawn', objIndex: this.objIndex, golden: this.goldenActive }];
  }

  /**
   * Break the Diamond, then start over: everything resets except a permanent payout bonus
   * (and the fact you've done it). Returns the events the renderer needs.
   */
  prestigeReset(): SimEvent[] {
    this.prestige++;
    this.money = 0;
    this.levels = emptyLevels();
    this.stats = deriveStats(this.levels, this.prestige);
    this.unlocked = OBJECTS.map((_, i) => i === 0);
    this.crushed = 0;
    this.earned = 0;
    this.overheats = 0;
    this.playTime = 0;
    this.heat = 0;
    this.locked = false;
    this.binCount = 0;
    this.cycleEarned = 0;
    this.goldenQueued = false;
    this.goldenActive = false;
    this.streak = 0;
    this.order = null;
    this.orderWait = 3;
    this.noHeatT = 0;
    for (const k of Object.keys(this.active) as PowerupId[]) this.active[k] = 0;
    this.pending = [];
    this.selectedIndex = 0;
    this.slamming = false;
    this.retracting = true;
    this.phase = 'away';
    this.awayT = 0;
    this.awayLen = CONFIG.flow.spawnDelay;
    this.contact = false;
    this.events.push({ type: 'prestige', count: this.prestige });
    const out = this.events;
    this.events = [];
    return out;
  }

  /** Pick which object to crush next. An untouched current object is swapped out at once. */
  select(index: number): boolean {
    if (index < 0 || index >= OBJECTS.length || !this.unlocked[index]) return false;
    this.selectedIndex = index;
    if (index === this.objIndex) return true;
    if (this.phase !== 'away' && this.toughnessLeft >= this.def.toughness) {
      this.events.push({ type: 'discard', objIndex: this.objIndex, damage: 0 });
      this.phase = 'away';
      this.awayT = 0;
      this.awayLen = CONFIG.flow.discardDelay + CONFIG.flow.beltAccel;
      this.retracting = true;
      this.contact = false;
      // a golden object is not lost by swapping: it waits for the next spawn
      if (this.goldenActive) {
        this.goldenActive = false;
        this.goldenQueued = true;
      }
    }
    return true;
  }

  // ---------------------------------------------------------------- work orders
  private updateOrders(dt: number) {
    if (!this.ordersOn || this.order) return;
    this.orderWait -= dt;
    if (this.orderWait > 0) return;
    this.order = makeOrder(this.ordersDone, { unlocked: this.unlocked, payoutMult: this.stats.payoutMult, canBuy: UPGRADES.some((u) => this.levels[u.id] < u.levels) }, this.rng, this.lastOrder);
    this.events.push({ type: 'orderNew' });
  }

  /** Something happened that may count toward the current order (`to` sets the count outright). */
  private workOn(kind: OrderKind, to?: number, obj?: number) {
    const o = this.order;
    if (!o || o.kind !== kind || (kind === 'crush' && obj !== o.obj)) return;
    o.got = to ?? o.got + 1;
    if (o.got < o.need) return;
    this.money += o.reward;
    this.earned += o.reward;
    this.ordersDone++;
    this.lastOrder = o.kind;
    this.order = null;
    this.orderWait = 2.6;
    this.events.push({ type: 'orderDone', text: orderText(o), reward: o.reward });
  }

  // ---------------------------------------------------------------- shop
  upgradeCostNow(id: UpgradeId): number | null {
    return upgradeCost(id, this.levels[id]);
  }
  canBuyUpgrade(id: UpgradeId): boolean {
    const c = this.upgradeCostNow(id);
    return c !== null && this.money >= c;
  }
  buyUpgrade(id: UpgradeId): boolean {
    const c = this.upgradeCostNow(id);
    if (c === null || this.money < c) return false;
    this.money -= c;
    this.levels[id]++;
    this.stats = deriveStats(this.levels, this.prestige);
    this.events.push({ type: 'purchase', id, level: this.levels[id] });
    this.workOn('buy');
    return true;
  }
  objectCost(i: number): number {
    return unlockCost(i);
  }
  canUnlock(i: number): boolean {
    return i >= 0 && i < OBJECTS.length && !this.unlocked[i] && this.money >= unlockCost(i);
  }
  unlockObject(i: number): boolean {
    if (!this.canUnlock(i)) return false;
    this.money -= unlockCost(i);
    this.unlocked[i] = true;
    this.events.push({ type: 'unlock', objIndex: i });
    return true;
  }

  // ---------------------------------------------------------------- powerups
  /** Collect a pending powerup by id. Returns false if it already expired. */
  collect(id: number): boolean {
    const k = this.pending.findIndex((p) => p.id === id);
    if (k < 0) return false;
    const { kind } = this.pending[k];
    this.pending.splice(k, 1);
    const def = POWERUPS.find((p) => p.id === kind)!;
    const dur = def.duration * this.stats.magnetDuration;
    switch (kind) {
      case 'overdrive':
      case 'goldrush':
      case 'nitro':
        this.active[kind] = dur;
        break;
      case 'coolant':
        this.active.coolant = dur;
        this.noHeatT = dur;
        this.heat = 0;
        if (this.locked) {
          this.locked = false;
          this.events.push({ type: 'cooled' });
        }
        break;
      case 'crate': {
        const amount = Math.round(this.crateBase() * POWERUP_RULES.crateMult * this.stats.payoutMult);
        this.money += amount;
        this.earned += amount;
        this.events.push({ type: 'cashCrate', amount });
        break;
      }
      case 'golden':
        this.goldenQueued = true;
        break;
    }
    this.events.push({ type: 'powerupStart', kind, duration: dur });
    this.workOn('catch');
    return true;
  }

  /** Payout the Cash Crate scales from: the current object, or the best paying unlocked one for the Diamond. */
  private crateBase(): number {
    if (!this.def.finale) return this.def.payout;
    let best = 0;
    OBJECTS.forEach((o, i) => {
      if (this.unlocked[i] && !o.finale) best = Math.max(best, o.payout);
    });
    return best;
  }

  private pickPowerup(): PowerupId {
    const total = POWERUPS.reduce((a, p) => a + p.weight, 0);
    let r = this.rng() * total;
    for (const p of POWERUPS) {
      r -= p.weight;
      if (r <= 0) return p.id;
    }
    return POWERUPS[0].id;
  }

  private updatePowerups(dt: number) {
    // expire pending
    for (let i = this.pending.length - 1; i >= 0; i--) {
      this.pending[i].ttl -= dt;
      if (this.pending[i].ttl <= 0) {
        this.events.push({ type: 'powerupExpire', id: this.pending[i].id });
        this.pending.splice(i, 1);
      }
    }
    // tick effects
    for (const k of ['overdrive', 'coolant', 'goldrush', 'nitro'] as const) {
      if (this.active[k] > 0) {
        this.active[k] -= dt;
        if (this.active[k] <= 0) {
          this.active[k] = 0;
          this.events.push({ type: 'powerupEnd', kind: k });
        }
      }
    }
    if (this.noHeatT > 0) this.noHeatT = Math.max(0, this.noHeatT - dt);
    // spawn
    if (!this.powerupsOn) return;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      if (this.pending.length >= POWERUP_RULES.maxPending) {
        this.spawnT = 3;
      } else {
        const ttl = POWERUP_RULES.clickWindow * this.stats.magnetDuration;
        const p: Pending = { id: this.nextPowerupId++, kind: this.pickPowerup(), ttl, ttl0: ttl };
        this.pending.push(p);
        this.events.push({ type: 'powerupSpawn', id: p.id, kind: p.kind, ttl });
        this.spawnT = this.randRange(POWERUP_RULES.minInterval, POWERUP_RULES.maxInterval) * this.stats.magnetInterval;
      }
    }
  }

  // ---------------------------------------------------------------- tick
  /** Advance by dt seconds. `pressing` is the player's input; auto press layers on top. */
  update(dt: number, pressing: boolean): SimEvent[] {
    const P = CONFIG.press;
    const H = CONFIG.heat;
    const F = CONFIG.flow;
    this.time += dt;
    this.playTime += dt;
    this.updatePowerups(dt);
    this.updateOrders(dt);

    // ---- object flow
    if (this.phase === 'away') {
      this.awayT += dt;
      const p = Math.min(1, this.awayT / F.beltAccel);
      this.beltVel = F.beltPeak * (p * p * (3 - 2 * p));
      if (this.awayT >= this.awayLen) this.spawn(this.selectedIndex);
    } else if (this.phase === 'rollIn') {
      this.rollT += dt;
      const p = this.rollProgress;
      this.beltVel = F.beltPeak * (1 - p);
      if (p >= 1) {
        this.phase = 'ready';
        this.beltVel = 0;
      }
    } else {
      this.beltVel = 0;
    }

    // ---- auto press (hysteresis on heat so it cycles instead of cooking the press)
    const autoF = this.stats.autoForce;
    if (autoF > 0) {
      if (this.heat >= 72) this.autoOn = false;
      else if (this.heat <= 45) this.autoOn = true;
    }
    // (hands off the Diamond: a half-hearted auto press would only burn the heat you need for it)
    const auto = autoF > 0 && !pressing && this.autoOn && !this.def.finale;
    const frac = pressing ? 1 : auto ? autoF : 0;
    this.pressAmount += ((frac > 0 && !this.locked && this.phase === 'ready' ? 1 : 0) - this.pressAmount) * (1 - Math.exp(-14 * dt));

    // ---- plate
    const canPress = frac > 0 && !this.locked && !this.retracting && this.phase === 'ready';
    const speedMult = this.active.nitro > 0 ? POWERUP_RULES.nitroSpeed : 1;
    // the object just dropped out from under a loaded plate: it lurches after it
    const lurch = this.contact && canPress && this.plateY > this.objTop + P.contactEps;
    const target = this.slamming || lurch ? -Math.max(P.slamSpeed, P.lowerSpeed * this.stats.lowerSpeed) : canPress ? -P.lowerSpeed * this.stats.lowerSpeed * speedMult : P.raiseSpeed * this.stats.raiseSpeed * speedMult;
    this.plateVel += (target - this.plateVel) * (1 - Math.exp(-P.velSmooth * (this.slamming || lurch ? 3 : 1) * dt));
    const prevY = this.plateY;
    this.plateY += this.plateVel * dt;
    if (this.plateY > P.plateUpY) {
      this.plateY = P.plateUpY;
      if (this.plateVel > 0) this.plateVel = 0;
    }
    const hasObj = this.phase === 'ready';
    const floor = hasObj ? this.objTop : this.slamming ? this.slamFloor : 0;
    // Arrival: emit one impact per landing, however the step happened to fall relative to the
    // contact tolerance window.
    if (hasObj && this.plateY <= floor + P.contactEps) {
      const speed = -this.plateVel;
      if (!this.touching && speed > P.impactMinSpeed && prevY > floor) {
        this.events.push({ type: 'impact', speed, objIndex: this.objIndex });
      }
      this.touching = true;
    } else if (!hasObj || (this.plateVel > 0 && this.plateY > floor + 0.1)) {
      // (only a plate on its way up has let go; one chasing a sudden give hasn't)
      this.touching = false;
    }
    if (this.plateY <= floor) {
      const speed = -this.plateVel;
      this.plateY = floor;
      if (this.plateVel < 0) this.plateVel = 0;
      if (this.slamming) {
        this.slamming = false;
        this.retracting = true;
        this.events.push({ type: 'slam', objIndex: this.objIndex });
      } else if (!hasObj && speed > P.impactMinSpeed) this.events.push({ type: 'bottom', speed });
    }
    if (this.retracting && this.plateY >= P.retractTo) this.retracting = false;
    if (hasObj) this.shown = Math.min(this.shown, Math.max(this.heightRatio, this.plateY / (this.def.height * CONFIG.objectScale)));

    // ---- contact, damage, heat
    // a loaded plate stays on the object through a sudden give
    const hold = this.contact ? 0.3 : P.contactEps;
    this.contact = canPress && hasObj && this.plateY <= this.objTop + hold;
    if (this.contact) {
      this.contactTime += dt;
      this.toughnessLeft -= Math.min(this.forceNow * this.strain * frac, this.def.toughness / P.minCrushTime) * dt;
      if (this.noHeatT <= 0) this.heat += H.perSec * this.stats.heatMult * frac * dt;
    } else {
      this.contactTime = 0;
      this.heat -= H.coolPerSec * this.stats.coolMult * dt;
    }
    this.heat = Math.min(H.max, Math.max(0, this.heat));

    // ---- the Diamond forgets everything the moment you let go
    if (hasObj && this.def.finale && !this.contact && this.toughnessLeft < this.def.toughness) {
      this.toughnessLeft = this.def.toughness;
      this.stage = 0;
      this.yielded = 0;
      this.shown = 1;
      this.events.push({ type: 'reset', objIndex: this.objIndex });
    }

    // ---- yields, stages & break
    if (hasObj) {
      while (this.yielded < this.yields.length && this.damage >= this.yields[this.yielded].at) {
        this.events.push({ type: 'yield', k: this.yields[this.yielded].w * this.yields.length, objIndex: this.objIndex });
        this.yielded++;
      }
    }
    if (hasObj && this.toughnessLeft > 0) {
      const stage = Math.min(3, Math.floor(this.damage * 4));
      if (stage > this.stage) {
        this.stage = stage;
        this.events.push({ type: 'stage', stage, objIndex: this.objIndex });
      }
    }
    if (hasObj && this.toughnessLeft <= 0) this.breakObject();

    // ---- overheat
    if (!this.locked && this.heat >= H.max) {
      this.locked = true;
      this.retracting = true;
      this.overheats++;
      this.streak = 0;
      if (this.order?.kind === 'clean' || this.order?.kind === 'streak') this.order.got = 0;
      this.contact = false;
      this.events.push({ type: 'overheat' });
    } else if (this.locked && this.heat <= H.unlockAt) {
      this.locked = false;
      this.events.push({ type: 'cooled' });
    }

    const out = this.events;
    this.events = [];
    return out;
  }

  private breakObject() {
    const H = CONFIG.heat;
    const def = this.def;
    const risk = this.heat >= H.riskZone;
    const goldRush = this.active.goldrush > 0;
    const golden = this.goldenActive;
    // running hot pays; doing it again and again without tripping the cutout pays more
    this.streak = risk ? this.streak + 1 : 0;
    const heatBonus = risk ? (this.heat >= H.redZone ? H.redBonus : H.riskBonus) * (1 + H.streakStep * Math.min(H.streakMax, this.streak - 1)) : 1;
    let payout = 0;
    if (!def.finale) {
      payout = Math.round(def.payout * this.stats.payoutMult * heatBonus * (goldRush ? POWERUP_RULES.goldRush : 1) * (golden ? POWERUP_RULES.golden : 1));
      this.money += payout;
      this.earned += payout;
      this.cycleEarned += payout;
      this.binCount++;
    }
    this.crushed++;
    if (def.finale) this.beaten++;
    this.events.push({ type: 'break', objIndex: this.objIndex, payout, risk, heat: this.heat, golden, goldRush, finale: !!def.finale, heatBonus, streak: this.streak });
    this.workOn('crush', undefined, this.objIndex);
    this.workOn('clean');
    this.workOn('streak', this.streak);
    if (risk) this.workOn('hot');
    if (this.binCount >= ECON.binBreaks) {
      const bonus = Math.round(this.cycleEarned * this.stats.binBonus);
      this.money += bonus;
      this.earned += bonus;
      this.binCount = 0;
      this.cycleEarned = 0;
      this.events.push({ type: 'binEmptied', bonus });
      this.workOn('bin');
    }
    this.phase = 'away';
    this.awayT = 0;
    this.awayLen = CONFIG.flow.spawnDelay;
    // a crumpled husk holds the plate up where it is; anything that shatters lets it through
    this.slamFloor = def.mode === 'husk' ? def.height * CONFIG.objectScale * def.minCrush : 0.05;
    this.slamming = true;
    this.retracting = false;
    this.contact = false;
    this.contactTime = 0;
    this.stage = 0;
    this.goldenActive = false;
  }
}
