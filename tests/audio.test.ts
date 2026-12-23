import { describe, expect, it, vi } from 'vitest';
import { neverThrows, type AudioEngine } from '../src/audio/audio';
import { resample, roomImpulse, SR } from '../src/audio/synth';

describe('Sound on any device', () => {
  it('fits the echo to the device sample rate without changing its length in seconds', () => {
    const [l] = roomImpulse(() => 0.5);
    for (const rate of [8000, 44100, 48000, 96000, 192000]) {
      const b = resample(l, SR, rate);
      expect(b.length / rate).toBeCloseTo(l.length / SR, 3);
      expect(b.every(Number.isFinite)).toBe(true);
    }
    const sine = Float32Array.from({ length: 4410 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 44100));
    const up = resample(sine, 44100, 48000);
    for (let i = 0; i < 4700; i += 97) expect(up[i]).toBeCloseTo(Math.sin((2 * Math.PI * 440 * i) / 48000), 2);
  });
  it('a failure in the sound never reaches the game', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a = neverThrows({ click() { throw new Error('broken'); }, isMuted: true } as unknown as AudioEngine);
    expect(() => a.click()).not.toThrow();
    expect(a.isMuted).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
