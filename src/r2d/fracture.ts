// Real fracture: an outline is split into random Voronoi cells when the object spawns. The cell
// edges are the cracks you see spreading while it's squeezed, and the cells are the pieces it
// comes apart into, so the break always follows the cracks and is never the same twice.
import type { Crack } from './items';

type Pt = [number, number];
export type Rand = () => number;

/** Edge tag: RIM is the object's own surface, anything else is the neighbouring cell's index. */
const RIM = -1;

export interface Cell {
  pts: Pt[];
  /** per point: true when the edge leaving it is original surface rather than a fresh break */
  rim: boolean[];
  c: Pt;
}

export interface Fracture {
  cells: Cell[];
  cracks: Crack[];
  /** where the break starts, in local units */
  origin: Pt;
}

/** Keep the part of a tagged polygon nearer to `a` than to `b`. */
function clipHalf(pts: Pt[], tags: number[], a: Pt, b: Pt, tag: number): [Pt[], number[]] {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const nx = b[0] - a[0], ny = b[1] - a[1];
  const side = (p: Pt) => (p[0] - mx) * nx + (p[1] - my) * ny;
  const op: Pt[] = [], ot: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const sp = side(p), sq = side(q);
    const cut = (): Pt => {
      const t = sp / (sp - sq);
      return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    };
    if (sp <= 0) {
      op.push(p);
      ot.push(tags[i]);
      if (sq > 0) {
        op.push(cut());
        ot.push(tag);
      }
    } else if (sq <= 0) {
      op.push(cut());
      ot.push(tags[i]);
    }
  }
  return [op, ot];
}

function inside(poly: Pt[], x: number, y: number) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

export function fracture(rand: Rand, outline: Pt[], n: number, rough = 5): Fracture {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of outline) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const w = x1 - x0, h = y1 - y0;
  // it starts somewhere near the top, where the plate bears on it
  const origin: Pt = [x0 + w * (0.25 + 0.5 * rand()), y0 + h * (0.55 + 0.4 * rand())];
  // seeds crowd around the origin: small bits there, big slabs far away
  const seeds: Pt[] = [];
  for (let guard = 0; seeds.length < n && guard < 900; guard++) {
    let x = x0 + w * rand(), y = y0 + h * rand();
    if (rand() < 0.4) {
      const k = 0.35 + rand() * 0.4;
      x = origin[0] + (x - origin[0]) * k;
      y = origin[1] + (y - origin[1]) * k;
    }
    if (!inside(outline, x, y)) continue;
    const min = (Math.sqrt((w * h) / n) * 0.42) / (1 + guard / 200);
    if (seeds.some((s) => Math.hypot(s[0] - x, s[1] - y) < min)) continue;
    seeds.push([x, y]);
  }
  // break edges aren't straight: displace by a smooth field so neighbours still fit together
  const ph = [rand() * 7, rand() * 7, rand() * 7, rand() * 7];
  const wob = ([x, y]: Pt): Pt => [
    x + rough * (Math.sin(y * 0.09 + ph[0]) + 0.6 * Math.sin(x * 0.17 + y * 0.21 + ph[1])),
    y + rough * (Math.sin(x * 0.085 + ph[2]) + 0.6 * Math.sin(y * 0.19 - x * 0.16 + ph[3])),
  ];
  const cells: Cell[] = [];
  const cracks: Crack[] = [];
  const far = Math.hypot(w, h) * 0.75;
  seeds.forEach((s, i) => {
    let pts = outline;
    let tags = outline.map(() => RIM);
    seeds.forEach((o, j) => {
      if (j !== i && pts.length) [pts, tags] = clipHalf(pts, tags, s, o, j);
    });
    if (pts.length < 3) return;
    const cp: Pt[] = [], rim: boolean[] = [];
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k], b = pts[(k + 1) % pts.length];
      const isRim = tags[k] === RIM;
      const steps = isRim ? 1 : Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 13));
      const line: Pt[] = [];
      for (let q = 0; q <= steps; q++) line.push(wob([a[0] + ((b[0] - a[0]) * q) / steps, a[1] + ((b[1] - a[1]) * q) / steps]));
      for (let q = 0; q < steps; q++) {
        cp.push(isRim ? a : line[q]);
        rim.push(isRim);
      }
      if (!isRim && tags[k] > i) {
        // cracks run outward from the origin, near ones first
        const da = Math.hypot(a[0] - origin[0], a[1] - origin[1]);
        const db = Math.hypot(b[0] - origin[0], b[1] - origin[1]);
        if (db < da) line.reverse();
        cracks.push({ pts: line, th: Math.min(0.88, Math.max(0.04, (Math.min(da, db) / far) * 0.75 + rand() * 0.16)) });
      }
    }
    let cx = 0, cy = 0;
    for (const p of cp) {
      cx += p[0];
      cy += p[1];
    }
    cells.push({ pts: cp, rim, c: [cx / cp.length, cy / cp.length] });
  });
  return { cells, cracks, origin };
}
