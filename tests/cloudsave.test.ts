import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSave, defaultSave, loadSave, SAVE_KEY, useStore, writeSave } from '../src/game/save';

const box = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const saved = (money: number, savedAt: number) => JSON.stringify({ ...defaultSave(), money, savedAt });

describe('Cloud save', () => {
  let local = box();
  beforeEach(() => {
    local = box();
    vi.stubGlobal('localStorage', local);
  });
  afterEach(() => {
    useStore(null);
    clearSave();
    vi.unstubAllGlobals();
  });
  it('reads and writes the cloud only', () => {
    const cloud = box();
    useStore(cloud);
    writeSave({ ...defaultSave(), money: 77 });
    expect(loadSave().money).toBe(77);
    expect(cloud.m.has(SAVE_KEY)).toBe(true);
    expect(local.m.size).toBe(0);
    clearSave();
    expect(loadSave().money).toBe(0);
  });
  it('picks up progress from a visit that could not reach the cloud, but never an older one', () => {
    local.setItem(SAVE_KEY, saved(500, 20));
    const cloud = box({ [SAVE_KEY]: saved(100, 10) });
    useStore(cloud);
    expect(loadSave().money).toBe(500);
    expect(local.m.size).toBe(0);
    expect(loadSave().money).toBe(500);
    local.setItem(SAVE_KEY, saved(1, 5));
    expect(loadSave().money).toBe(500);
  });
  it('falls back to this browser when the cloud refuses', () => {
    useStore({ getItem: () => { throw new Error('off'); }, setItem: () => { throw new Error('off'); }, removeItem: () => { throw new Error('off'); } });
    expect(writeSave({ ...defaultSave(), money: 9 })).toBe(true);
    expect(loadSave().money).toBe(9);
  });
});
