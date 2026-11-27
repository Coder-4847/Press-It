// Pure game simulation: plate motion, contact, damage, heat, payout, object flow.
// No rendering or audio in here; the renderer reads state and reacts to events.
import { CONFIG, OBJECTS, type ObjectDef } from '../config';

export interface PressStats {
  force: number; // multiplier on baseForce
  lowerSpeed: number;
  raiseSpeed: number;
  coolMult: number; // multiplier on cooling
  heatMult: number; // multiplier on heat gain
  damageMult: number; // press plate
  payoutMult: number;
}

export const defaultStats = (): PressStats => ({
  force: 1,
  lowerSpeed: 1,
  raiseSpeed: 1,
  coolMult: 1,
  heatMult: 1,
  damageMult: 1,
  payoutMult: 1,
});

export type Phase = 'away' | 'rollIn' | 'ready';

export type SimEvent =
  | { type: 'spawn'; objIndex: number }
  | { type: 'discard'; objIndex: number; damage: number }
  | { type: 'impact'; speed: number; objIndex: number }
  | { type: 'stage'; stage: number; objIndex: number }
  | { type: 'break'; objIndex: number; payout: number; risk: boolean; heat: number }
  | { type: 'overheat' }
  | { type: 'cooled' }
  | { type: 'bottom'; speed: number };

/** Fraction of the original height remaining at damage fraction d (0..1). */
export function heightFraction(def: ObjectDef, d: number): number {
  const c = Math.pow(Math.min(1, Math.max(0, d)), 0.85);
  return 1 - (1 - def.minCrush) * c;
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
  stats: PressStats = defaultStats();
  unlocked: boolean[] = OBJECTS.map(() => true); // Phase 2 adds real unlocking
  time = 0;
  /** Seconds of "no heat gain" left (Coolant powerup, Phase 2). */
  noHeatT = 0;

  // run stats (finale screen, Phase 3)
  crushed = 0;
  earned = 0;
  overheats = 0;

  private events: SimEvent[] = [];

  constructor(startIndex = 0) {
    this.selectedIndex = startIndex;
    this.spawn(startIndex);
  }

  get def(): ObjectDef {
    return OBJECTS[this.objIndex];
  }
  get damage(): number {
    return this.phase === 'away' ? 0 : 1 - Math.max(0, this.toughnessLeft) / this.def.toughness;
  }
  /** Height of the top of the object right now (contact height for the plate). */
  get objTop(): number {
    return this.def.height * CONFIG.objectScale * heightFraction(this.def, this.damage);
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

  private spawn(index: number) {
    this.objIndex = index;
    this.toughnessLeft = OBJECTS[index].toughness;
    this.phase = 'rollIn';
    this.rollT = 0;
    this.stage = 0;
    this.contact = false;
    this.contactTime = 0;
    this.events.push({ type: 'spawn', objIndex: index });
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
    }
    return true;
  }

  /** Advance by dt seconds. `pressing` is the player's (or auto-press) input. */
  update(dt: number, pressing: boolean): SimEvent[] {
    const P = CONFIG.press;
    const H = CONFIG.heat;
    const F = CONFIG.flow;
    this.time += dt;
    if (this.noHeatT > 0) this.noHeatT = Math.max(0, this.noHeatT - dt);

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

    // ---- plate
    const canPress = pressing && !this.locked && !this.retracting && this.phase === 'ready';
    const target = canPress ? -P.lowerSpeed * this.stats.lowerSpeed : P.raiseSpeed * this.stats.raiseSpeed;
    this.plateVel += (target - this.plateVel) * (1 - Math.exp(-P.velSmooth * dt));
    const prevY = this.plateY;
    this.plateY += this.plateVel * dt;
    if (this.plateY > P.plateUpY) {
      this.plateY = P.plateUpY;
      if (this.plateVel > 0) this.plateVel = 0;
    }
    const hasObj = this.phase === 'ready';
    const floor = hasObj ? this.objTop : 0;
    // Arrival: emit one impact per landing, however the step happened to fall relative to the
    // contact tolerance window.
    if (hasObj && this.plateY <= floor + P.contactEps) {
      const speed = -this.plateVel;
      if (!this.touching && speed > P.impactMinSpeed && prevY > floor) {
        this.events.push({ type: 'impact', speed, objIndex: this.objIndex });
      }
      this.touching = true;
    } else if (!hasObj || this.plateY > floor + 0.1) {
      this.touching = false;
    }
    if (this.plateY <= floor) {
      const speed = -this.plateVel;
      this.plateY = floor;
      if (this.plateVel < 0) this.plateVel = 0;
      if (!hasObj && speed > P.impactMinSpeed) this.events.push({ type: 'bottom', speed });
    }
    if (this.retracting && this.plateY >= P.retractTo) this.retracting = false;

    // ---- contact, damage, heat
    this.contact = canPress && hasObj && this.plateY <= this.objTop + P.contactEps;
    if (this.contact) {
      this.contactTime += dt;
      const force = P.baseForce * this.stats.force * this.stats.damageMult * this.strain;
      this.toughnessLeft -= force * dt;
      if (this.noHeatT <= 0) this.heat += H.perSec * this.stats.heatMult * dt;
    } else {
      this.contactTime = 0;
      this.heat -= H.coolPerSec * this.stats.coolMult * dt;
    }
    this.heat = Math.min(H.max, Math.max(0, this.heat));

    // ---- stages & break
    if (hasObj && this.toughnessLeft > 0) {
      const stage = Math.min(3, Math.floor(this.damage * 4));
      if (stage > this.stage) {
        this.stage = stage;
        this.events.push({ type: 'stage', stage, objIndex: this.objIndex });
      }
    }
    if (hasObj && this.toughnessLeft <= 0) {
      const risk = this.heat >= H.riskZone;
      const payout = Math.round(this.def.payout * this.stats.payoutMult * (risk ? H.riskBonus : 1));
      this.money += payout;
      this.earned += payout;
      this.crushed++;
      this.events.push({ type: 'break', objIndex: this.objIndex, payout, risk, heat: this.heat });
      this.phase = 'away';
      this.awayT = 0;
      this.awayLen = F.spawnDelay;
      this.retracting = true;
      this.contact = false;
      this.contactTime = 0;
      this.stage = 0;
    }

    // ---- overheat
    if (!this.locked && this.heat >= H.max) {
      this.locked = true;
      this.retracting = true;
      this.overheats++;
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
}
