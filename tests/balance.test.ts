import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

// Runs the headless bot (scripts/balance.ts) against the real sim and config.
// If you retune src/config.ts and this fails, the pacing targets in the master prompt broke.
describe('balance bot', () => {
  it('first upgrade < 30 s, something new every < 3 min, Diamond in 60-90 min', () => {
    let out = '';
    try {
      out = execFileSync('npx', ['tsx', 'scripts/balance.ts'], { encoding: 'utf8', timeout: 120_000 });
    } catch (e) {
      out = (e as { stdout?: string }).stdout ?? String(e);
      throw new Error('Balance targets not met:\n' + out);
    }
    expect(out).toContain('PASS  First upgrade within 30 s');
    expect(out).toContain('PASS  Something new at least every 3 min');
    expect(out).toContain('PASS  Diamond broken in 60-90 min');
    expect(out).not.toContain('FAIL');
  }, 130_000);
});
