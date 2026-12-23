// Versioned, corruption-proof persistence. Falls back to memory when storage is unavailable.
import { OBJECTS, UPGRADES } from '../config';
import { ORDER_KINDS, type Order } from './orders';
import { emptyLevels, type Levels } from './upgrades';

export const SAVE_KEY = 'pressit.save';
export const SAVE_VERSION = 1;

export interface SaveData {
  v: number;
  money: number;
  levels: Levels;
  unlocked: boolean[];
  selected: number;
  crushed: number;
  earned: number;
  overheats: number;
  playTime: number;
  volume: number;
  muted: boolean;
  savedAt: number;
  /** Times the Diamond has been broken and the run restarted. */
  prestige: number;
  /** Diamonds broken in total. */
  beaten: number;
  music: number;
  /** null = follow the OS setting */
  reducedMotion: boolean | null;
  lowQuality: boolean;
  /** bitmask of onboarding hints already shown */
  hints: number;
  /** seconds left on timed powerups, so a reload mid-powerup keeps it */
  powerups: { overdrive: number; coolant: number; goldrush: number; nitro: number };
  goldenQueued: boolean;
  order: Order | null;
  ordersDone: number;
}

export function defaultSave(): SaveData {
  return {
    v: SAVE_VERSION, money: 0, levels: emptyLevels(), unlocked: OBJECTS.map((_, i) => i === 0), selected: 0,
    crushed: 0, earned: 0, overheats: 0, playTime: 0, volume: 0.7, muted: false, savedAt: 0,
    prestige: 0, beaten: 0, music: 0.55, reducedMotion: null, lowQuality: false, hints: 0,
    powerups: { overdrive: 0, coolant: 0, goldrush: 0, nitro: 0 }, goldenQueued: false, order: null, ordersDone: 0,
  };
}

const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);

function cleanOrder(raw: unknown, unlocked: boolean[]): Order | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const kind = ORDER_KINDS.find((k) => k === o.kind);
  const obj = Math.floor(num(o.obj, 0, OBJECTS.length - 1, 0));
  if (!kind || !unlocked[obj]) return null;
  const need = Math.floor(num(o.need, 1, 50, 1));
  return { kind, obj, need, got: Math.floor(num(o.got, 0, need - 1, 0)), reward: Math.floor(num(o.reward, 0, 1e12, 0)) };
}

/** Validate anything that came out of storage. Never throws; bad fields fall back to defaults. */
export function sanitize(raw: unknown): SaveData {
  const d = defaultSave();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  const lv = (r.levels && typeof r.levels === 'object' ? r.levels : {}) as Record<string, unknown>;
  const levels = emptyLevels();
  for (const u of UPGRADES) levels[u.id] = Math.floor(num(lv[u.id], 0, u.levels, 0));
  const un = Array.isArray(r.unlocked) ? r.unlocked : [];
  const unlocked = OBJECTS.map((_, i) => i === 0 || un[i] === true);
  let selected = Math.floor(num(r.selected, 0, OBJECTS.length - 1, 0));
  if (!unlocked[selected]) selected = 0;
  return {
    v: SAVE_VERSION,
    money: Math.floor(num(r.money, 0, 1e15, 0)),
    levels,
    unlocked,
    selected,
    crushed: Math.floor(num(r.crushed, 0, 1e9, 0)),
    earned: Math.floor(num(r.earned, 0, 1e15, 0)),
    overheats: Math.floor(num(r.overheats, 0, 1e9, 0)),
    playTime: num(r.playTime, 0, 1e9, 0),
    volume: num(r.volume, 0, 1, d.volume),
    muted: r.muted === true,
    savedAt: num(r.savedAt, 0, 1e15, 0),
    prestige: Math.floor(num(r.prestige, 0, 999, 0)),
    beaten: Math.floor(num(r.beaten, 0, 9999, 0)),
    music: num(r.music, 0, 1, d.music),
    reducedMotion: typeof r.reducedMotion === 'boolean' ? r.reducedMotion : null,
    lowQuality: r.lowQuality === true,
    hints: Math.floor(num(r.hints, 0, 255, 0)),
    powerups: (() => {
      const pu = (r.powerups && typeof r.powerups === 'object' ? r.powerups : {}) as Record<string, unknown>;
      return { overdrive: num(pu.overdrive, 0, 60, 0), coolant: num(pu.coolant, 0, 60, 0), goldrush: num(pu.goldrush, 0, 60, 0), nitro: num(pu.nitro, 0, 60, 0) };
    })(),
    goldenQueued: r.goldenQueued === true,
    order: cleanOrder(r.order, unlocked),
    ordersDone: Math.floor(num(r.ordersDone, 0, 1e9, 0)),
  };
}

/** Parse a stored string; migrate old versions here when they exist. */
export function parseSave(text: string | null): SaveData {
  if (!text) return defaultSave();
  try {
    const raw = JSON.parse(text) as { v?: number };
    // v1 is the first version; future versions migrate `raw` forward before sanitising.
    return sanitize(raw);
  } catch {
    return defaultSave();
  }
}

let memory: string | null = null;

/** Anything with the localStorage calls we need. */
export interface SaveStore {
  getItem(key: string): string | null | undefined;
  setItem(key: string, value: string): unknown;
  removeItem(key: string): unknown;
}
/** The site's cloud save, when there is one. */
let cloud: SaveStore | null = null;

/** Keep the save in the site's own storage from now on. Call before the first loadSave(). */
export function useStore(s: SaveStore | null) {
  cloud = s;
}

const read = (s: () => SaveStore): string | null => {
  try {
    return s().getItem(SAVE_KEY) ?? null;
  } catch {
    return null;
  }
};
const local = () => localStorage as SaveStore;

export function loadSave(): SaveData {
  const kept = parseSave(read(local) ?? memory);
  const c = cloud;
  if (!c) return kept;
  // with a cloud save, a local one only exists if an earlier visit couldn't reach the cloud
  const far = parseSave(read(() => c));
  if (kept.savedAt <= far.savedAt) return far;
  if (put(() => c, JSON.stringify(kept))) drop(local);
  return kept;
}

function put(s: () => SaveStore, text: string): boolean {
  try {
    const p = s().setItem(SAVE_KEY, text);
    if (p instanceof Promise) p.catch(() => {});
    return true;
  } catch {
    return false;
  }
}

function drop(s: () => SaveStore) {
  try {
    const p = s().removeItem(SAVE_KEY);
    if (p instanceof Promise) p.catch(() => {});
  } catch {
    /* storage unavailable */
  }
}

export function writeSave(data: SaveData): boolean {
  const text = JSON.stringify({ ...data, savedAt: Date.now() });
  memory = text;
  const c = cloud;
  return (c !== null && put(() => c, text)) || put(local, text);
}

export function clearSave() {
  memory = null;
  const c = cloud;
  if (c) drop(() => c);
  drop(local);
}
