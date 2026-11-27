import type { ObjectKind } from '../config';
import type { DebrisField } from './debris';
import type { ParticleSystem } from './particles';

export interface FxCtx {
  debris: DebrisField;
  smoke: ParticleSystem;
  sparks: ParticleSystem;
  drops: ParticleSystem;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

/** Random outward velocity in the xz plane, with a bias toward the bin (+x). */
function outward(speed: number, up: number, bias = 1.4) {
  const a = Math.random() * Math.PI * 2;
  const s = speed * (0.55 + Math.random() * 0.6);
  return { vx: Math.cos(a) * s + bias, vy: up * (0.6 + Math.random() * 0.7), vz: Math.sin(a) * s * 0.55 };
}

function puff(fx: FxCtx, x: number, y: number, z: number, n: number, col: [number, number, number], a = 0.45, size = 0.9, spread = 2.2, rise = 0.8, life = 0.9) {
  for (let i = 0; i < n; i++) {
    fx.smoke.emit({
      x: x + rnd(-0.3, 0.3), y: y + rnd(-0.1, 0.3), z: z + rnd(-0.3, 0.3),
      vx: rnd(-spread, spread) + 0.6, vy: rnd(0, rise) + 0.3, vz: rnd(-spread, spread) * 0.6,
      life: rnd(life * 0.7, life * 1.2), size0: size * 0.35, size1: size * rnd(0.8, 1.3),
      c0: [col[0], col[1], col[2], a], c1: [col[0], col[1], col[2], 0], drag: 2.2,
    });
  }
}

/** Soft dust when the plate first touches the object. */
export function impactDust(fx: FxCtx, strength: number) {
  const n = Math.round(3 + 6 * strength);
  puff(fx, 0, 0.1, 0, n, [0.55, 0.52, 0.48], 0.28, 0.7, 2.6, 0.2, 0.7);
}

/** Steam jet from a vent. */
export function steam(fx: FxCtx, x: number, y: number, z: number, strength = 1) {
  for (let i = 0; i < Math.ceil(strength); i++) {
    fx.smoke.emit({
      x: x + rnd(-0.08, 0.08), y, z: z + rnd(-0.08, 0.08),
      vx: rnd(-0.5, 0.9), vy: rnd(1.6, 3.2), vz: rnd(-0.2, 0.8),
      life: rnd(0.7, 1.3), size0: 0.15, size1: rnd(0.7, 1.2),
      c0: [0.95, 0.96, 1, 0.38], c1: [0.9, 0.93, 1, 0], drag: 1.2,
    });
  }
}

export function steamBurst(fx: FxCtx, vents: { x: number; y: number; z: number }[]) {
  for (const v of vents) for (let i = 0; i < 16; i++) steam(fx, v.x, v.y, v.z, 1);
  for (const v of vents) {
    for (let i = 0; i < 8; i++) {
      fx.smoke.emit({
        x: v.x, y: v.y, z: v.z + 0.2,
        vx: rnd(-1.5, 3), vy: rnd(2, 5), vz: rnd(0.4, 2.5),
        life: rnd(0.9, 1.6), size0: 0.3, size1: rnd(1.2, 2),
        c0: [0.95, 0.96, 1, 0.45], c1: [0.9, 0.93, 1, 0], drag: 1.6,
      });
    }
  }
}

export function burst(kind: ObjectKind, fx: FxCtx, topY: number) {
  const cy = Math.max(0.25, topY * 0.6);
  const d = fx.debris;
  const K = 1.5;
  const sp = (kind: Parameters<typeof d.spawn>[0], x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, ...rest: [import('three').ColorRepresentation?, number?, number?, number?, number?]) =>
    d.spawn(kind, x * K, y, z * K, vx, vy, vz, size * K, ...rest);
  switch (kind) {
    case 'can': {
      const cols = [0xc4281c, 0xd9342a, 0xe1e4e7, 0xaab0b6, 0xf1eee6, 0x9aa0a6];
      for (let i = 0; i < 34; i++) {
        const v = outward(6, 6);
        sp('shard', rnd(-0.3, 0.3), cy + rnd(-0.1, 0.2), rnd(-0.3, 0.3), v.vx, v.vy, v.vz, rnd(0.24, 0.6), pick(cols), rnd(0.8, 1.3), rnd(0.6, 1), 1, 14);
      }
      for (let i = 0; i < 44; i++) {
        const v = outward(6.5, 6);
        fx.drops.emit({
          x: rnd(-0.3, 0.3), y: cy, z: rnd(-0.3, 0.3), vx: v.vx, vy: v.vy, vz: v.vz,
          life: 2, size0: rnd(0.06, 0.12), size1: rnd(0.06, 0.12),
          c0: [0.2, 0.085, 0.035, 1], c1: [0.2, 0.085, 0.035, 1], gravity: -24,
        });
      }
      puff(fx, 0, cy, 0, 9, [0.92, 0.92, 0.9], 0.38, 0.8, 2.4, 1.2, 0.8);
      break;
    }
    case 'duck': {
      const yellows = [0xffc61f, 0xffb300, 0xffd84a, 0xffcc33];
      for (let i = 0; i < 18; i++) {
        const v = outward(5, 6);
        sp('plastic', rnd(-0.4, 0.4), cy, rnd(-0.3, 0.3), v.vx, v.vy, v.vz, rnd(0.18, 0.36), pick(yellows), rnd(0.8, 1.3), rnd(0.6, 1), rnd(0.8, 1.1), 10);
      }
      for (let i = 0; i < 4; i++) {
        const v = outward(5, 6);
        sp('plastic', 0.5, cy + 0.2, 0, v.vx + 1, v.vy, v.vz, rnd(0.12, 0.2), 0xff7410, 1.2, 0.5, 0.9, 10);
      }
      for (let i = 0; i < 2; i++) {
        const v = outward(5, 6);
        sp('plastic', 0.4, cy + 0.3, rnd(-0.2, 0.2), v.vx, v.vy, v.vz, 0.08, 0x0b0b0c, 1, 1, 1, 10);
      }
      puff(fx, 0, cy, 0, 7, [1, 0.93, 0.6], 0.3, 0.8, 2.6, 0.8, 0.7);
      // pop shockwave
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        fx.sparks.emit({
          x: 0, y: cy, z: 0, vx: Math.cos(a) * 6, vy: 0.6, vz: Math.sin(a) * 3.4,
          life: 0.28, size0: 0.22, size1: 0.04, c0: [3, 2.4, 1.2, 0.9], c1: [2, 1.2, 0.4, 0], drag: 3,
        });
      }
      break;
    }
    case 'melon': {
      for (let i = 0; i < 24; i++) {
        const v = outward(6.5, 7.5);
        sp('melon', rnd(-0.8, 0.8), cy + rnd(-0.2, 0.3), rnd(-0.4, 0.4), v.vx, v.vy, v.vz, rnd(0.26, 0.55), 0xffffff, rnd(0.8, 1.3), rnd(0.7, 1.1), rnd(0.8, 1.2), 9);
      }
      for (let i = 0; i < 8; i++) {
        const v = outward(4.5, 5);
        sp('melon', rnd(-0.8, 0.8), cy, rnd(-0.4, 0.4), v.vx, v.vy, v.vz, rnd(0.5, 0.75), 0xffffff, 1.3, 0.9, 1, 6);
      }
      for (let i = 0; i < 52; i++) {
        const v = outward(8, 8.5);
        sp('seed', rnd(-0.6, 0.6), cy + rnd(-0.2, 0.3), rnd(-0.3, 0.3), v.vx, v.vy, v.vz, rnd(0.07, 0.1), 0xffffff, 0.6, 1.2, 0.6, 16);
      }
      for (let i = 0; i < 120; i++) {
        const v = outward(10, 9);
        const g = rnd(0.7, 1);
        fx.drops.emit({
          x: rnd(-0.8, 0.8), y: cy + rnd(-0.2, 0.4), z: rnd(-0.4, 0.4), vx: v.vx, vy: v.vy, vz: v.vz,
          life: 2, size0: rnd(0.07, 0.17), size1: rnd(0.07, 0.17),
          c0: [0.55 * g, 0.008, 0.02, 1], c1: [0.55 * g, 0.008, 0.02, 1], gravity: -24,
        });
      }
      puff(fx, 0, cy, 0, 16, [0.75, 0.1, 0.12], 0.42, 1.2, 3.2, 1.6, 0.8);
      puff(fx, 0, cy, 0, 5, [0.9, 0.85, 0.8], 0.2, 1.0, 2.4, 0.6, 0.8);
      break;
    }
    case 'clock': {
      const brass = [0xc8a24a, 0xaab0b6, 0xb08a3a, 0xd7dbe0];
      for (let i = 0; i < 5; i++) {
        const v = outward(5.5, 10);
        sp('gear', rnd(-0.3, 0.3), cy, rnd(-0.2, 0.2), v.vx, v.vy, v.vz, rnd(0.34, 0.6), pick(brass), 1, 1, 1, 14);
      }
      for (let i = 0; i < 3; i++) {
        const v = outward(4.5, 10);
        sp('spring', rnd(-0.3, 0.3), cy, 0, v.vx, v.vy, v.vz, rnd(0.8, 1.2), 0xffffff, 1, 1, 1, 18);
      }
      for (let i = 0; i < 2; i++) {
        const v = outward(5, 9);
        sp('dome', i ? 0.4 : -0.4, cy + 0.3, 0, v.vx, v.vy, v.vz, 0.5, 0xffffff, 1, 1, 1, 10);
      }
      for (let i = 0; i < 26; i++) {
        const v = outward(7, 7);
        sp('glass', rnd(-0.5, 0.5), cy, rnd(-0.1, 0.4), v.vx, v.vy, v.vz, rnd(0.14, 0.4), 0xdfeaf2, 1, rnd(0.6, 1), 1, 16);
      }
      for (let i = 0; i < 14; i++) {
        const v = outward(5.5, 7);
        sp('shard', rnd(-0.5, 0.5), cy, rnd(-0.2, 0.2), v.vx, v.vy, v.vz, rnd(0.26, 0.52), 0xb8231a, 1, rnd(0.6, 1), 1, 12);
      }
      for (let i = 0; i < 2; i++) {
        const v = outward(5, 8);
        sp('shard', 0, cy, 0.2, v.vx, v.vy, v.vz, 0.5, 0x151515, 0.1, 1, 1, 14);
      }
      for (let i = 0; i < 22; i++) {
        const v = outward(9, 8);
        fx.sparks.emit({
          x: rnd(-0.4, 0.4), y: cy, z: rnd(-0.2, 0.3), vx: v.vx, vy: v.vy, vz: v.vz,
          life: rnd(0.25, 0.55), size0: 0.12, size1: 0.02, c0: [4, 2.2, 0.6, 1], c1: [2, 0.4, 0.05, 0], gravity: -16, drag: 0.6,
        });
      }
      puff(fx, 0, cy, 0, 6, [0.4, 0.4, 0.42], 0.3, 0.8, 2.2, 1, 0.8);
      break;
    }
  }
  // dust skirt at belt level
  puff(fx, 0, 0.1, 0, 6, [0.5, 0.48, 0.45], 0.2, 0.9, 3, 0.2, 0.8);
}
