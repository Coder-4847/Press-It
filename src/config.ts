// All tuning numbers live here. Game logic reads from this file; rendering reads from it too.

export type ObjectKind = 'can' | 'duck' | 'melon' | 'clock' | 'bowling' | 'tv' | 'piggy' | 'engine' | 'safe' | 'gold' | 'meteor' | 'diamond';

export interface ObjectDef {
  id: number;
  kind: ObjectKind;
  name: string;
  toughness: number;
  payout: number;
  unlockCost: number;
  /** Height in world units when undamaged (before CONFIG.objectScale). */
  height: number;
  /** Fraction of height left when fully crushed (0..1). */
  minCrush: number;
  /** Camera shake on break (0..1) and on first contact. */
  shake: number;
  impactShake: number;
  /** Hit-stop on break, milliseconds. */
  hitStopMs: number;
  /**
   * How it gives way. 'husk': metal and rubber stay in one crumpled piece that gets tossed.
   * 'shatter': comes apart along the cracks, and the plate punches through to the bed.
   */
  mode: 'husk' | 'shatter';
  /** Finale object: damage resets if released or overheated. */
  finale?: boolean;
}

const o = (
  id: number, kind: ObjectKind, name: string, toughness: number, payout: number, unlockCost: number,
  height: number, minCrush: number, shake: number, impactShake: number, hitStopMs: number, mode: 'husk' | 'shatter', finale = false,
): ObjectDef => ({ id, kind, name, toughness, payout, unlockCost, height, minCrush, shake, impactShake, hitStopMs, mode, finale });

export const OBJECTS: ObjectDef[] = [
  o(1, 'can', 'Soda can', 10, 5, 0, 1.25, 0.14, 0.28, 0.08, 45, 'husk'),
  o(2, 'duck', 'Rubber duck', 30, 14, 60, 1.2, 0.26, 0.38, 0.1, 60, 'husk'),
  o(3, 'melon', 'Watermelon', 80, 35, 180, 1.7, 0.66, 0.75, 0.16, 100, 'shatter'),
  o(4, 'clock', 'Alarm clock', 200, 85, 900, 1.7, 0.27, 0.62, 0.14, 85, 'husk'),
  o(5, 'bowling', 'Bowling ball', 500, 210, 3000, 1.3, 0.93, 0.7, 0.2, 110, 'shatter'),
  o(6, 'tv', 'Old TV', 1200, 470, 16000, 1.45, 0.5, 0.8, 0.2, 110, 'shatter'),
  o(7, 'piggy', 'Piggy bank', 2800, 1100, 40000, 1.3, 0.9, 0.8, 0.2, 120, 'shatter'),
  o(8, 'engine', 'Engine block', 6500, 2600, 120000, 1.4, 0.64, 0.95, 0.28, 130, 'shatter'),
  o(9, 'safe', 'Safe', 15000, 5900, 180000, 1.5, 0.4, 1.0, 0.3, 140, 'husk'),
  o(10, 'gold', 'Gold bar', 34000, 13800, 450000, 0.9, 0.42, 0.9, 0.3, 120, 'husk'),
  o(11, 'meteor', 'Meteorite', 75000, 31500, 1000000, 1.4, 0.9, 1.1, 0.35, 150, 'shatter'),
  // The Diamond: payout is the finale (Phase 3), not money. Plain break burst until then.
  o(12, 'diamond', 'The Diamond', 105000, 0, 3000000, 1.2, 0.95, 1.2, 0.35, 450, 'shatter', true),
];

// ---------------------------------------------------------------- upgrades
export type UpgradeId = 'force' | 'speed' | 'cooling' | 'plate' | 'appraiser' | 'bin' | 'auto' | 'magnet' | 'workshop';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  blurb: string;
  levels: number;
  /** cost of the next level = base * growth^currentLevel */
  base: number;
  growth: number;
}

export const UPGRADES: UpgradeDef[] = [
  { id: 'force', name: 'Hydraulic Force', blurb: 'Crush harder', levels: 25, base: 25, growth: 1.45 },
  { id: 'speed', name: 'Piston Speed', blurb: 'Faster lower and raise', levels: 10, base: 40, growth: 1.7 },
  { id: 'cooling', name: 'Cooling Fan', blurb: 'Cools faster, runs cooler', levels: 10, base: 80, growth: 1.75 },
  { id: 'plate', name: 'Press Plate', blurb: 'More damage per squeeze', levels: 8, base: 150, growth: 2.0 },
  { id: 'appraiser', name: 'Value Appraiser', blurb: 'Higher payouts', levels: 15, base: 100, growth: 1.65 },
  { id: 'bin', name: 'Collection Bin', blurb: 'Bonus when the bin empties', levels: 8, base: 120, growth: 1.8 },
  { id: 'auto', name: 'Auto Press', blurb: 'Presses by itself', levels: 5, base: 2000, growth: 3.0 },
  { id: 'magnet', name: 'Lucky Magnet', blurb: 'More, longer powerups', levels: 6, base: 500, growth: 2.2 },
  { id: 'workshop', name: 'Workshop', blurb: 'Nicer shop, +5% payout', levels: 5, base: 1000, growth: 4.0 },
];

/** Per-level effect sizes. */
export const UPGRADE_FX = {
  forcePerLevel: 1.35, // multiplicative
  speedPerLevel: 0.18, // additive on 1
  coolPerLevel: 0.15, // additive on 1 (cool rate)
  heatPerLevel: 0.05, // heat gained reduced by this per level
  platePerLevel: 0.08,
  appraiserPerLevel: 0.12,
  binPerLevel: 0.1, // fraction of the cycle's earnings paid as bonus
  autoForce: [0.2, 0.3, 0.4, 0.5, 0.6], // fraction of full force by level 1..5
  magnetFreqPerLevel: 0.1, // spawn interval shrinks by this per level
  magnetDurPerLevel: 0.12, // powerup duration and click window grow by this per level
  workshopPerLevel: 0.05,
};

// ---------------------------------------------------------------- powerups
export type PowerupId = 'overdrive' | 'coolant' | 'goldrush' | 'nitro' | 'crate' | 'golden';

export interface PowerupDef {
  id: PowerupId;
  name: string;
  blurb: string;
  /** seconds the effect lasts (0 = instant) */
  duration: number;
  weight: number;
}

export const POWERUPS: PowerupDef[] = [
  { id: 'overdrive', name: 'Overdrive', blurb: '3× force', duration: 10, weight: 1 },
  { id: 'coolant', name: 'Coolant', blurb: 'No heat', duration: 12, weight: 1 },
  { id: 'goldrush', name: 'Gold Rush', blurb: '2× payout', duration: 15, weight: 1 },
  { id: 'nitro', name: 'Nitro Pistons', blurb: '3× speed', duration: 10, weight: 1 },
  { id: 'crate', name: 'Cash Crate', blurb: 'Instant cash', duration: 0, weight: 1 },
  { id: 'golden', name: 'Golden Object', blurb: 'Next pays 10×', duration: 0, weight: 0.3 },
];

export const POWERUP_RULES = {
  minInterval: 25,
  maxInterval: 60,
  clickWindow: 6,
  maxPending: 2,
  overdriveForce: 3,
  nitroSpeed: 3,
  goldRush: 2,
  golden: 10,
  /** Cash Crate pays this many times the current object's payout. */
  crateMult: 8,
  firstSpawnDelay: [18, 30] as [number, number],
};

// ---------------------------------------------------------------- economy tuning knobs
export const ECON = {
  /** Global multipliers applied on top of the tables above, for balance tuning. */
  upgradeCostMult: 1,
  unlockCostMult: 1,
  payoutMult: 1,
  /**
   * Costs at or below `costKnee` are exactly the table values (so the first upgrade stays
   * cheap); above it they are stretched by (cost/knee)^costExp to lengthen the mid and late game.
   */
  costKnee: 300,
  /** Stretch exponents above the knee, per kind of purchase. */
  upgradeExp: 1.0,
  unlockExp: 0.1,
  /** The bin empties every N crushed objects. */
  binBreaks: 8,
  /** Each Prestige adds this much to the permanent payout multiplier (×(1 + bonus × prestige)). */
  prestigeBonus: 0.5,
};

/** Press paint jobs, unlocked one per Prestige (index = prestige count, wrapping). */
export const FINISHES = [
  { name: 'Safety Orange', color: 0xd9500e, metalness: 0.2, roughness: 0.45 },
  { name: 'Graphite', color: 0x2d3136, metalness: 0.75, roughness: 0.38 },
  { name: 'Chrome Plate', color: 0xcdd3d9, metalness: 1, roughness: 0.14 },
  { name: 'Deep Blue', color: 0x1c4a8c, metalness: 0.5, roughness: 0.32 },
  { name: 'Racing Green', color: 0x1d6a47, metalness: 0.5, roughness: 0.32 },
  { name: 'Pearl', color: 0xe8e4dc, metalness: 0.3, roughness: 0.3 },
];

/** The Diamond finale: how the tension builds and how the break plays out. */
export const FINALE = {
  /** how quickly the mood follows the Diamond's damage (per second, in and out) */
  tensionIn: 2.4,
  tensionOut: 1.3,
  /** how dark the room gets at full tension (0..1) */
  dim: 0.84,
  /** camera push-in at full tension (fraction of distance removed) */
  pushIn: 0.42,
  freezeMs: 500,
  slowScale: 0.16,
  slowSeconds: 2.6,
  /** seconds after the break before the stats screen appears */
  statsDelay: 3.6,
  heartbeatBpm: [58, 150] as [number, number],
};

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
    minCrushTime: 0.55, // however strong the press, an object takes this long to give way
    rampStart: 0.45, // pressure starts at this fraction and builds...
    rampTime: 0.35, // ...over this many seconds of contact
    retractTo: 3.5, // after a break / overheat the plate lifts at least this high
    slamSpeed: 17, // plate units/s when an object gives way and the plate punches through
    impactMinSpeed: 0.8, // plate speed that counts as an "impact"
  },
  heat: {
    max: 100,
    perSec: 15, // while pressing under load
    coolPerSec: 6, // idle (or locked)
    unlockAt: 40,
    riskZone: 75,
    riskBonus: 1.25,
    redZone: 90, // right on the edge
    redBonus: 1.5,
    streakStep: 0.1, // each hot break in a row adds this...
    streakMax: 5, // ...up to this many times
    warnAt: 55, // gauge colour / steam starts here
  },
  flow: {
    spawnDelay: 0.7, // seconds between break and the next object starting to roll in
    rollInTime: 1.15,
    rollInDist: 6,
    beltPeak: 10.4, // belt speed (u/s) at the moment an object starts rolling in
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
        gravity: -24,
  },
  debris: {
    caps: { shard: 160, plastic: 70, melon: 80, seed: 90, gear: 20, spring: 14, glass: 70, dome: 10, chunk: 90, ceramic: 80, coin: 80, bolt: 24, bill: 60 },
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
    portraitWidth: 10.8,
    portraitCenterX: 1.35,
    fitHeight: 9.3,
    // vertical bias so HUD (top bar / bottom strip) doesn't cover the press
    yShift: 0,
  },
};

export type Config = typeof CONFIG;
