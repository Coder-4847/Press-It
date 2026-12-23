// Work orders: a small job at a time, so there is always something to aim for.
import { OBJECTS } from '../config';

export type OrderKind = 'crush' | 'hot' | 'streak' | 'clean' | 'buy' | 'bin' | 'catch';
export const ORDER_KINDS: OrderKind[] = ['crush', 'hot', 'streak', 'clean', 'buy', 'bin', 'catch'];

export interface Order {
  kind: OrderKind;
  /** which object, for 'crush' */
  obj: number;
  need: number;
  got: number;
  reward: number;
}

export function orderText(o: Order): string {
  switch (o.kind) {
    case 'crush': return `Crush ${o.need} × ${OBJECTS[o.obj].name}`;
    case 'hot': return `Break ${o.need} with heat past 75`;
    case 'streak': return `Hot streak of ${o.need}`;
    case 'clean': return `Crush ${o.need}, no overheating`;
    case 'buy': return o.need === 1 ? 'Buy an upgrade' : `Buy ${o.need} upgrades`;
    case 'bin': return 'Fill the scrap bin';
    case 'catch': return o.need === 1 ? 'Catch a powerup' : `Catch ${o.need} powerups`;
  }
}

/** The first few teach the game; after that it's whatever comes across the desk. */
const OPENING: [OrderKind, number][] = [['crush', 4], ['hot', 1], ['buy', 2], ['bin', 1], ['streak', 2]];

export interface OrderContext { unlocked: boolean[]; payoutMult: number; canBuy: boolean }

export function makeOrder(done: number, c: OrderContext, rng: () => number, last?: OrderKind): Order {
  const top = OBJECTS.reduce((b, o, i) => (c.unlocked[i] && !o.finale ? i : b), 0);
  let kind: OrderKind, need: number;
  if (done < OPENING.length) [kind, need] = OPENING[done];
  else {
    const pool = ORDER_KINDS.filter((k) => k !== last && (k !== 'buy' || c.canBuy));
    kind = pool[Math.floor(rng() * pool.length)];
    const [a, b] = ({ crush: [4, 7], hot: [2, 5], streak: [3, 5], clean: [6, 10], buy: [1, 3], bin: [1, 1], catch: [1, 2] } as const)[kind];
    need = a + Math.floor(rng() * (b - a + 1));
  }
  const obj = kind === 'crush' ? Math.max(0, top - Math.floor(rng() * Math.min(3, top + 1))) : top;
  const effort = { crush: 0.4, hot: 0.6, streak: 0.8, clean: 0.3, buy: 0.6, bin: 2, catch: 1.2 }[kind] * need;
  return { kind, obj, need, got: 0, reward: Math.max(10, Math.round(OBJECTS[obj].payout * c.payoutMult * effort)) };
}
