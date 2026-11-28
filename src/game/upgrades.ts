// Pure upgrade math: costs, derived stats and the "current → next" text for the panel.
import { CONFIG, ECON, OBJECTS, UPGRADES, UPGRADE_FX as FX, type UpgradeDef, type UpgradeId } from '../config';

export type Levels = Record<UpgradeId, number>;

export const emptyLevels = (): Levels => ({ force: 0, speed: 0, cooling: 0, plate: 0, appraiser: 0, bin: 0, auto: 0, magnet: 0, workshop: 0 });

export function upgradeDef(id: UpgradeId): UpgradeDef {
  return UPGRADES.find((u) => u.id === id)!;
}

/** Stretch costs above the knee so the late game takes longer than the raw table suggests. */
export function curve(cost: number, exp: number): number {
  const c = cost <= ECON.costKnee ? cost : cost * Math.pow(cost / ECON.costKnee, exp);
  // keep prices readable: 3 significant figures above 1000
  if (c < 1000) return Math.round(c);
  const mag = Math.pow(10, Math.floor(Math.log10(c)) - 2);
  return Math.round(c / mag) * mag;
}

/** Cost of the next level, or null when maxed. */
export function upgradeCost(id: UpgradeId, level: number): number | null {
  const d = upgradeDef(id);
  if (level >= d.levels) return null;
  return curve(d.base * Math.pow(d.growth, level) * ECON.upgradeCostMult, ECON.upgradeExp);
}

export function unlockCost(objIndex: number): number {
  const o = OBJECTS[objIndex];
  // The Diamond keeps its table price: it is the goal, and it must stay affordable within a
  // few minutes of income once everything else is owned.
  return curve(o.unlockCost * ECON.unlockCostMult, o.finale ? 0 : ECON.unlockExp);
}

export interface PressStats {
  force: number; // multiplier on press.baseForce
  lowerSpeed: number;
  raiseSpeed: number;
  coolMult: number; // multiplier on cooling
  heatMult: number; // multiplier on heat gain
  damageMult: number; // press plate
  payoutMult: number;
  /** Auto press fraction of full force (0 = none). */
  autoForce: number;
  /** Fraction of the cycle's earnings paid when the bin empties. */
  binBonus: number;
  /** Multiplier on the powerup spawn interval (<1 = more often). */
  magnetInterval: number;
  /** Multiplier on powerup duration and click window. */
  magnetDuration: number;
}

export const defaultStats = (): PressStats => ({
  force: 1, lowerSpeed: 1, raiseSpeed: 1, coolMult: 1, heatMult: 1, damageMult: 1, payoutMult: 1,
  autoForce: 0, binBonus: 0, magnetInterval: 1, magnetDuration: 1,
});

export function deriveStats(l: Levels, prestige = 0): PressStats {
  return {
    force: Math.pow(FX.forcePerLevel, l.force),
    lowerSpeed: 1 + FX.speedPerLevel * l.speed,
    raiseSpeed: 1 + FX.speedPerLevel * l.speed,
    coolMult: 1 + FX.coolPerLevel * l.cooling,
    heatMult: 1 - FX.heatPerLevel * l.cooling,
    damageMult: 1 + FX.platePerLevel * l.plate,
    payoutMult: ECON.payoutMult * (1 + FX.appraiserPerLevel * l.appraiser) * (1 + FX.workshopPerLevel * l.workshop) * (1 + ECON.prestigeBonus * prestige),
    autoForce: l.auto > 0 ? FX.autoForce[Math.min(l.auto, FX.autoForce.length) - 1] : 0,
    binBonus: FX.binPerLevel * l.bin,
    magnetInterval: Math.max(0.35, 1 - FX.magnetFreqPerLevel * l.magnet),
    magnetDuration: 1 + FX.magnetDurPerLevel * l.magnet,
  };
}

const fmt1 = (n: number) => (n >= 100 ? Math.round(n).toLocaleString('en-US') : n >= 10 ? n.toFixed(1) : n.toFixed(2).replace(/0$/, ''));

/** Text for "current → next" on an upgrade card. `next` is null at max level. */
export function describeUpgrade(id: UpgradeId, level: number): { current: string; next: string | null } {
  const max = upgradeDef(id).levels;
  const at = (lv: number): string => {
    const s = deriveStats({ ...emptyLevels(), [id]: lv });
    switch (id) {
      case 'force': return `${fmt1(CONFIG.press.baseForce * s.force)}/s`;
      case 'speed': return `${s.lowerSpeed.toFixed(2)}×`;
      case 'cooling': return `${Math.round(s.coolMult * 100)}% cool · ${Math.round(s.heatMult * 100)}% heat`;
      case 'plate': return `+${Math.round((s.damageMult - 1) * 100)}% dmg`;
      case 'appraiser': return `+${Math.round((s.payoutMult / ECON.payoutMult - 1) * 100)}% pay`;
      case 'bin': return lv === 0 ? 'none' : `+${Math.round(s.binBonus * 100)}% bonus`;
      case 'auto': return lv === 0 ? 'off' : `${Math.round(s.autoForce * 100)}% force`;
      case 'magnet': return `${Math.round((1 / s.magnetInterval) * 100)}% rate · ${Math.round(s.magnetDuration * 100)}% time`;
      case 'workshop': return `+${Math.round(FX.workshopPerLevel * lv * 100)}% pay`;
    }
  };
  return { current: at(level), next: level >= max ? null : at(level + 1) };
}
