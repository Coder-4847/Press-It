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
    case 'bowling': {
      const navy = [0x0a0f2a, 0x14183a, 0x1b1050, 0x05061a, 0x242a52];
      for (let i = 0; i < 20; i++) {
        const v = outward(7, 8);
        sp('ceramic', rnd(-0.4, 0.4), cy + rnd(-0.1, 0.5), rnd(-0.4, 0.4), v.vx, v.vy, v.vz, rnd(0.3, 0.65), pick(navy), rnd(0.8, 1.3), rnd(0.7, 1.1), 1.4, 12);
      }
      for (let i = 0; i < 10; i++) {
        const v = outward(7.5, 8);
        sp('chunk', rnd(-0.4, 0.4), cy + rnd(0, 0.5), rnd(-0.4, 0.4), v.vx, v.vy, v.vz, rnd(0.25, 0.5), pick(navy), 1, 0.9, 1, 10);
      }
      for (let i = 0; i < 18; i++) {
        const v = outward(10, 8);
        fx.sparks.emit({ x: rnd(-0.4, 0.4), y: cy, z: rnd(-0.3, 0.3), vx: v.vx, vy: v.vy, vz: v.vz, life: rnd(0.2, 0.4), size0: 0.12, size1: 0.02, c0: [2.4, 2.6, 3.4, 1], c1: [0.8, 0.9, 1.4, 0], gravity: -14, drag: 0.5 });
      }
      puff(fx, 0, cy, 0, 8, [0.55, 0.57, 0.65], 0.32, 1.0, 2.6, 0.8, 0.8);
      break;
    }
    case 'tv': {
      for (let i = 0; i < 28; i++) {
        const v = outward(8, 8);
        sp('glass', rnd(-0.6, 0.6), cy, rnd(0, 0.4), v.vx, v.vy, v.vz, rnd(0.15, 0.42), 0xdfeaf2, 1, rnd(0.6, 1), 1, 18);
      }
      const casing = [0x4a3626, 0x5a4330, 0x3a2a1d, 0x111214];
      for (let i = 0; i < 14; i++) {
        const v = outward(6.5, 7);
        sp('chunk', rnd(-0.6, 0.6), cy, rnd(-0.3, 0.3), v.vx, v.vy, v.vz, rnd(0.3, 0.55), pick(casing), 1.1, 0.9, 1, 10);
      }
      for (let i = 0; i < 3; i++) {
        const v = outward(7, 9);
        sp('shard', rnd(-0.3, 0.3), cy + 0.4, 0, v.vx, v.vy, v.vz, 0.6, 0xdfe3e6, 0.08, 1, 1, 14);
      }
      for (let i = 0; i < 55; i++) {
        const v = outward(11, 9);
        fx.sparks.emit({ x: rnd(-0.6, 0.6), y: cy + rnd(0, 0.4), z: rnd(0, 0.5), vx: v.vx, vy: v.vy, vz: v.vz, life: rnd(0.25, 0.7), size0: rnd(0.08, 0.18), size1: 0.02, c0: [1.8, 2.6, 4.2, 1], c1: [0.4, 0.8, 2, 0], gravity: -16, drag: 0.5 });
      }
      puff(fx, 0, cy, 0, 10, [0.18, 0.18, 0.2], 0.4, 1.2, 2.4, 1.6, 1.0);
      break;
    }
    case 'piggy': {
      const pinks = [0xf2a3b6, 0xffd0dc, 0xe58a9f, 0xfff0f2, 0xd9768d];
      for (let i = 0; i < 42; i++) {
        const v = outward(6.5, 8);
        sp('ceramic', rnd(-0.7, 0.7), cy + rnd(-0.1, 0.5), rnd(-0.4, 0.4), v.vx, v.vy, v.vz, rnd(0.2, 0.55), pick(pinks), rnd(0.8, 1.3), rnd(0.7, 1.1), 1.2, 14);
      }
      const golds = [0xffc233, 0xe0a82a, 0xffd966, 0xffc233, 0xcfd3d8];
      for (let i = 0; i < 64; i++) {
        const v = outward(5.5, 15);
        sp('coin', rnd(-0.5, 0.5), cy + 0.3, rnd(-0.3, 0.3), v.vx, v.vy, v.vz, rnd(0.2, 0.3), pick(golds), 1, 1, 1, 20);
      }
      for (let i = 0; i < 26; i++) {
        const v = outward(7, 12);
        fx.sparks.emit({ x: rnd(-0.5, 0.5), y: cy + 0.4, z: rnd(-0.3, 0.3), vx: v.vx, vy: v.vy, vz: v.vz, life: rnd(0.4, 0.9), size0: 0.1, size1: 0.02, c0: [3.5, 2.5, 0.8, 1], c1: [1.5, 0.8, 0.1, 0], gravity: -10, drag: 0.4 });
      }
      puff(fx, 0, cy, 0, 8, [0.95, 0.75, 0.8], 0.3, 1.0, 2.6, 1.0, 0.8);
      break;
    }
    case 'engine': {
      for (let i = 0; i < 12; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp0 = rnd(9, 15);
        sp('bolt', rnd(-0.6, 0.6), cy + 0.5, rnd(-0.3, 0.3), Math.cos(a) * sp0 + 2, rnd(7, 12), Math.sin(a) * sp0 * 0.4, rnd(0.22, 0.3), 0xcfd3d8, 1, 1, 1, 22);
      }
      const iron = [0x5b6067, 0x3a3e43, 0x70757c, 0x2a2d31];
      for (let i = 0; i < 20; i++) {
        const v = outward(7, 8);
        sp('chunk', rnd(-0.8, 0.8), cy, rnd(-0.4, 0.4), v.vx, v.vy, v.vz, rnd(0.3, 0.65), pick(iron), 1.1, 0.9, 1, 9);
      }
      for (let i = 0; i < 8; i++) {
        const v = outward(7, 8);
        sp('shard', rnd(-0.6, 0.6), cy + 0.4, rnd(-0.3, 0.3), v.vx, v.vy, v.vz, rnd(0.35, 0.6), 0xd9500e, 1.2, 0.8, 1, 12);
      }
      for (let i = 0; i < 34; i++) {
        const v = outward(8, 8);
        fx.drops.emit({ x: rnd(-0.6, 0.6), y: cy, z: rnd(-0.3, 0.3), vx: v.vx, vy: v.vy, vz: v.vz, life: 2, size0: rnd(0.07, 0.15), size1: rnd(0.07, 0.15), c0: [0.03, 0.022, 0.012, 1], c1: [0.03, 0.022, 0.012, 1], gravity: -24 });
      }
      for (let i = 0; i < 40; i++) {
        const v = outward(11, 9);
        fx.sparks.emit({ x: rnd(-0.6, 0.6), y: cy, z: rnd(-0.3, 0.3), vx: v.vx, vy: v.vy, vz: v.vz, life: rnd(0.3, 0.7), size0: 0.13, size1: 0.02, c0: [4, 2, 0.5, 1], c1: [2, 0.4, 0.05, 0], gravity: -16, drag: 0.5 });
      }
      puff(fx, 0, cy, 0, 10, [0.15, 0.15, 0.16], 0.4, 1.3, 2.4, 1.8, 1.0);
      break;
    }
    case 'safe': {
      const steel = [0x4a5651, 0x35403b, 0x5a6762, 0x2a332f];
      for (let i = 0; i < 14; i++) {
        const v = outward(6.5, 8);
        sp('shard', rnd(-0.6, 0.6), cy, rnd(-0.4, 0.4), v.vx, v.vy, v.vz, rnd(0.4, 0.75), pick(steel), 1.2, 0.9, 1, 10);
      }
      for (let i = 0; i < 6; i++) {
        const v = outward(6, 7);
        sp('chunk', rnd(-0.5, 0.5), cy, rnd(-0.3, 0.3), v.vx, v.vy, v.vz, rnd(0.3, 0.5), pick(steel), 1, 1, 1, 8);
      }
      const bills = [0x6fa06a, 0x86b27c, 0x5c8f58, 0x9cc08f];
      for (let i = 0; i < 56; i++) {
        const v = outward(4.5, 13);
        sp('bill', rnd(-0.6, 0.6), cy + rnd(0, 0.5), rnd(-0.4, 0.4), v.vx, v.vy, v.vz, rnd(0.34, 0.42), pick(bills), 1, 1, 1, 6);
      }
      for (let i = 0; i < 14; i++) {
        const v = outward(9, 7);
        fx.sparks.emit({ x: rnd(-0.5, 0.5), y: cy, z: rnd(0, 0.5), vx: v.vx, vy: v.vy, vz: v.vz, life: rnd(0.25, 0.5), size0: 0.1, size1: 0.02, c0: [3, 1.8, 0.5, 1], c1: [1.5, 0.4, 0.05, 0], gravity: -16, drag: 0.5 });
      }
      puff(fx, 0, cy, 0, 9, [0.5, 0.5, 0.48], 0.32, 1.1, 2.6, 0.9, 0.9);
      break;
    }
    case 'gold': {
      const golds = [0xffc233, 0xffd966, 0xe0a82a, 0xfff0b0];
      for (let i = 0; i < 34; i++) {
        const v = outward(7, 7);
        sp('shard', rnd(-1.2, 1.2), cy, rnd(-0.5, 0.5), v.vx, v.vy, v.vz, rnd(0.4, 0.95), pick(golds), rnd(1, 1.6), rnd(0.5, 0.9), 1, 16);
      }
      for (let i = 0; i < 18; i++) {
        const v = outward(6, 11);
        sp('coin', rnd(-0.8, 0.8), cy, rnd(-0.4, 0.4), v.vx, v.vy, v.vz, rnd(0.2, 0.28), 0xffc233, 1, 1, 1, 20);
      }
      for (let i = 0; i < 46; i++) {
        const v = outward(11, 9);
        fx.sparks.emit({ x: rnd(-1.2, 1.2), y: cy, z: rnd(-0.5, 0.5), vx: v.vx, vy: v.vy, vz: v.vz, life: rnd(0.5, 1.1), size0: rnd(0.08, 0.2), size1: 0.01, c0: [4, 3, 0.9, 1], c1: [2, 1, 0.2, 0], gravity: -8, drag: 0.7 });
      }
      break;
    }
    case 'meteor': {
      const rocks = [0x2a2622, 0x3a342e, 0x1b1816, 0x4a4239];
      for (let i = 0; i < 20; i++) {
        const v = outward(9, 11);
        sp('chunk', rnd(-0.5, 0.5), cy + rnd(0, 0.5), rnd(-0.4, 0.4), v.vx, v.vy, v.vz, rnd(0.35, 0.8), pick(rocks), 1.1, 0.9, 1, 10);
      }
      for (let i = 0; i < 90; i++) {
        const v = outward(13, 12);
        fx.sparks.emit({ x: rnd(-0.5, 0.5), y: cy + rnd(0, 0.5), z: rnd(-0.4, 0.4), vx: v.vx, vy: v.vy, vz: v.vz, life: rnd(0.5, 1.3), size0: rnd(0.12, 0.34), size1: 0.02, c0: [5, 1.8, 0.3, 1], c1: [2, 0.3, 0.02, 0], gravity: -14, drag: 0.5 });
      }
      for (let i = 0; i < 24; i++) {
        fx.sparks.emit({ x: rnd(-0.3, 0.3), y: cy, z: rnd(-0.3, 0.3), vx: rnd(-2, 3), vy: rnd(2, 6), vz: rnd(-1.5, 2), life: rnd(0.5, 0.9), size0: 0.9, size1: 1.7, c0: [4, 1.6, 0.3, 0.8], c1: [1.2, 0.2, 0.0, 0], gravity: 1, drag: 1.5 });
      }
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        fx.sparks.emit({ x: 0, y: 0.15, z: 0, vx: Math.cos(a) * 11, vy: 0.5, vz: Math.sin(a) * 6, life: 0.4, size0: 0.35, size1: 0.05, c0: [4, 2, 0.6, 0.9], c1: [1, 0.3, 0.05, 0], drag: 3 });
      }
      puff(fx, 0, cy, 0, 12, [0.2, 0.17, 0.15], 0.42, 1.4, 3, 1.8, 1.1);
      break;
    }
    case 'diamond': {
      for (let i = 0; i < 44; i++) {
        const v = outward(9, 9);
        sp('glass', rnd(-0.4, 0.4), cy, rnd(-0.3, 0.3), v.vx, v.vy, v.vz, rnd(0.15, 0.45), 0xe8f6ff, 1, rnd(0.6, 1), 1, 18);
      }
      for (let i = 0; i < 70; i++) {
        const v = outward(12, 10);
        fx.sparks.emit({ x: rnd(-0.4, 0.4), y: cy, z: rnd(-0.3, 0.3), vx: v.vx, vy: v.vy, vz: v.vz, life: rnd(0.5, 1.2), size0: rnd(0.08, 0.22), size1: 0.01, c0: [3, 4.4, 6, 1], c1: [1, 2, 3, 0], gravity: -6, drag: 0.6 });
      }
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * Math.PI * 2;
        fx.sparks.emit({ x: 0, y: cy, z: 0, vx: Math.cos(a) * 9, vy: 0.4, vz: Math.sin(a) * 5, life: 0.5, size0: 0.3, size1: 0.04, c0: [3, 4, 5, 0.9], c1: [1, 2, 3, 0], drag: 3 });
      }
      break;
    }
  }
  // dust skirt at belt level
  puff(fx, 0, 0.1, 0, 6, [0.5, 0.48, 0.45], 0.2, 0.9, 3, 0.2, 0.8);
}

/** Extra sparkle when a Golden Object breaks. */
export function goldenBurst(fx: FxCtx, topY: number) {
  const cy = Math.max(0.3, topY * 0.6);
  for (let i = 0; i < 60; i++) {
    const v = outward(12, 11);
    fx.sparks.emit({ x: rnd(-0.6, 0.6), y: cy, z: rnd(-0.4, 0.4), vx: v.vx, vy: v.vy, vz: v.vz, life: rnd(0.6, 1.4), size0: rnd(0.1, 0.24), size1: 0.01, c0: [4, 3, 0.9, 1], c1: [2, 1, 0.2, 0], gravity: -8, drag: 0.6 });
  }
  for (let i = 0; i < 22; i++) {
    const v = outward(7, 13);
    fx.debris.spawn('coin', rnd(-0.5, 0.5), cy, rnd(-0.3, 0.3), v.vx, v.vy, v.vz, rnd(0.28, 0.4), 0xffc233, 1, 1, 1, 20);
  }
}

/** Bills falling out of a cash crate. */
export function cashBurst(fx: FxCtx, x: number, y: number) {
  const bills = [0x6fa06a, 0x86b27c, 0x5c8f58, 0x9cc08f];
  for (let i = 0; i < 40; i++) {
    const v = outward(4, 9);
    fx.debris.spawn('bill', x + rnd(-0.4, 0.4), y, rnd(-0.4, 0.4), v.vx, v.vy, v.vz, rnd(0.5, 0.62), pick(bills), 1, 1, 1, 6);
  }
}
