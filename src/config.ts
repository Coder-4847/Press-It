// All tuning numbers live here. Game logic reads from this file; rendering reads from it too.

export type ObjectKind = 'can' | 'duck' | 'melon' | 'clock';

export interface ObjectDef {
  id: number;
  kind: ObjectKind;
  name: string;
  toughness: number;
  payout: number;
  unlockCost: number;
  /** Height in world units when undamaged. */
  height: number;
  /** Fraction of height left when fully crushed (0..1). */
  minCrush: number;
  /** Camera shake on break (0..1) and on first contact. */
  shake: number;
  impactShake: number;
  /** Hit-stop on break, milliseconds. */
  hitStopMs: number;
}

export const OBJECTS: ObjectDef[] = [
  { id: 1, kind: 'can', name: 'Soda can', toughness: 10, payout: 5, unlockCost: 0, height: 1.25, minCrush: 0.16, shake: 0.28, impactShake: 0.08, hitStopMs: 45 },
  { id: 2, kind: 'duck', name: 'Rubber duck', toughness: 30, payout: 14, unlockCost: 60, height: 1.2, minCrush: 0.14, shake: 0.38, impactShake: 0.1, hitStopMs: 60 },
  { id: 3, kind: 'melon', name: 'Watermelon', toughness: 80, payout: 35, unlockCost: 250, height: 1.7, minCrush: 0.12, shake: 0.75, impactShake: 0.16, hitStopMs: 100 },
  { id: 4, kind: 'clock', name: 'Alarm clock', toughness: 200, payout: 85, unlockCost: 900, height: 1.7, minCrush: 0.2, shake: 0.62, impactShake: 0.14, hitStopMs: 85 },
];

export const CONFIG = {
  /** World-space scale applied to every crushable object (models are authored ~1.2 tall). */
  objectScale: 1.6,
  press: {
    /**
     * Toughness drained per second at full pressure. The master prompt's starting value
     * is 5/s; Phase 1 runs at 12/s so a watermelon (80) takes ~7 s of hold and lands in the
     * risk-bonus heat zone. Phase 2 re-tunes this alongside the upgrade curve.
     */
    baseForce: 12,
    lowerSpeed: 7.5, // plate units/s going down (before upgrades)
    raiseSpeed: 10, // plate units/s going up
    plateUpY: 4.25, // plate underside height when raised
    plateThickness: 0.6,
    velSmooth: 18, // exponential smoothing of plate velocity (higher = snappier)
    contactEps: 0.02,
    rampStart: 0.45, // pressure starts at this fraction and builds...
    rampTime: 0.35, // ...over this many seconds of contact
    retractTo: 3.5, // after a break / overheat the plate lifts at least this high
    impactMinSpeed: 0.8, // plate speed that counts as an "impact"
  },
  heat: {
    max: 100,
    perSec: 12, // while pressing under load
    coolPerSec: 8, // idle (or locked)
    unlockAt: 40,
    riskZone: 75,
    riskBonus: 1.25,
    warnAt: 55, // gauge colour / steam starts here
  },
  flow: {
    spawnDelay: 0.85, // seconds between break and the next object starting to roll in
    rollInTime: 2.0,
    rollInDist: 6,
    beltPeak: 6, // belt speed (u/s) at the moment an object starts rolling in
    discardDelay: 0.45,
    beltAccel: 0.3, // seconds for the belt to reach full speed after a break
  },
  world: {
    beltMinX: -10,
    beltEndX: 4.3,
    beltHalfWidth: 1.12,
    beltTopY: 0,
    floorY: -1.9,
    binX: 5.55,
    binHalfW: 1.55,
    binHalfD: 1.2,
    binFloorY: -1.75,
    binRimY: -0.25,
    binCapacity: 170, // debris landing in the bin before it auto-empties
    gravity: -24,
  },
  debris: {
    caps: { shard: 150, plastic: 70, melon: 80, seed: 90, gear: 20, spring: 14, glass: 70, dome: 10 },
    sleepSpeed: 0.35,
    restitution: 0.36,
    friction: 0.82,
  },
  fx: {
    shakeDecay: 2.6,
    shakeMaxAmp: 0.34, // world units at trauma 1
    maxSlowDt: 1 / 20, // clamp for real frame dt
  },
  audio: {
    masterVolume: 0.7,
  },
  camera: {
    fov: 30,
    pitchDeg: 14,
    centerX: 1.35,
    centerY: 2.85,
    fitWidth: 13.6,
    // portrait phones: frame just the press and the front of the bin
    portraitWidth: 9.8,
    portraitCenterX: 1.2,
    fitHeight: 9.3,
    // vertical bias so HUD (top bar / bottom strip) doesn't cover the press
    yShift: 0,
  },
};

export type Config = typeof CONFIG;
