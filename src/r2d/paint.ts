// Shared 2D drawing helpers and the palette for the illustrated look.

export type Ctx = CanvasRenderingContext2D;

export const C = {
  wall: '#39403a',
  wallDark: '#2c322e',
  wainscot: '#2a2f2b',
  wainscotLine: '#232825',
  floor: '#1f2220',
  floorLine: '#181b19',
  cream: '#e6dcc3',
  creamHi: '#f3ecdb',
  creamLo: '#c9bc9c',
  creamEdge: '#a3967a',
  steel: '#9aa0a6',
  steelHi: '#d3d8dc',
  steelLo: '#5f666d',
  iron: '#3a3f44',
  ink: '#161616',
  tape: '#171717',
  paper: '#efe6cf',
  red: '#c8362b',
  redHi: '#e04a3c',
  orange: '#e0701f',
  amber: '#ffc46b',
  green: '#7ed06a',
  card: '#b38a52',
  cardLo: '#8e6a3a',
  cardHi: '#c9a067',
  glass: 'rgba(170, 205, 225, 0.12)',
  night: '#14203a',
  gold: '#f2c24b',
};

export const FONT = {
  label: '"Barlow Condensed", "Arial Narrow", sans-serif',
  body: '"Barlow", "Helvetica Neue", Arial, sans-serif',
  mono: '"IBM Plex Mono", ui-monospace, monospace',
  type: '"Courier Prime", "Courier New", monospace',
  hand: '"Caveat", "Comic Sans MS", cursive',
};

export function rr(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + k, y);
  g.arcTo(x + w, y, x + w, y + h, k);
  g.arcTo(x + w, y + h, x, y + h, k);
  g.arcTo(x, y + h, x, y, k);
  g.arcTo(x, y, x + w, y, k);
  g.closePath();
}

export function vgrad(g: Ctx, y0: number, y1: number, stops: [number, string][]) {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}
export function hgrad(g: Ctx, x0: number, x1: number, stops: [number, string][]) {
  const gr = g.createLinearGradient(x0, 0, x1, 0);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}

/** A painted sheet-metal box: soft drop shadow, top light, bottom shade, thin dark edge. */
export function panel(g: Ctx, x: number, y: number, w: number, h: number, o: { base?: string; hi?: string; lo?: string; edge?: string; r?: number; shadow?: number } = {}) {
  const base = o.base ?? C.cream;
  const r = o.r ?? 10;
  g.save();
  if (o.shadow !== 0) {
    g.shadowColor = 'rgba(0,0,0,0.45)';
    g.shadowBlur = o.shadow ?? 26;
    g.shadowOffsetY = (o.shadow ?? 26) * 0.35;
  }
  rr(g, x, y, w, h, r);
  g.fillStyle = vgrad(g, y, y + h, [[0, o.hi ?? C.creamHi], [0.12, base], [0.85, base], [1, o.lo ?? C.creamLo]]);
  g.fill();
  g.restore();
  g.save();
  rr(g, x + 0.5, y + 0.5, w - 1, h - 1, r);
  g.strokeStyle = o.edge ?? 'rgba(0,0,0,0.28)';
  g.lineWidth = 1.5;
  g.stroke();
  // top bevel highlight
  g.beginPath();
  g.moveTo(x + r, y + 2);
  g.lineTo(x + w - r, y + 2);
  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.lineWidth = 2;
  g.stroke();
  g.restore();
}

export function screw(g: Ctx, x: number, y: number, r = 5, rot = 0.6) {
  g.save();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = vgrad(g, y - r, y + r, [[0, '#d9dcdf'], [1, '#7c8288']]);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 1;
  g.stroke();
  g.translate(x, y);
  g.rotate(rot);
  g.beginPath();
  g.moveTo(-r * 0.65, 0);
  g.lineTo(r * 0.65, 0);
  g.strokeStyle = 'rgba(40,40,40,0.8)';
  g.lineWidth = 1.4;
  g.stroke();
  g.restore();
}

/** Black label-maker tape with cream text. Returns its width. */
export function tape(g: Ctx, text: string, x: number, y: number, o: { size?: number; bg?: string; fg?: string; rot?: number; anchor?: 'left' | 'center'; pad?: number; font?: string; spacing?: number } = {}): number {
  const size = o.size ?? 22;
  g.save();
  g.font = `700 ${size}px ${o.font ?? FONT.label}`;
  const spacing = o.spacing ?? 0.08;
  const chars = [...text];
  const widths = chars.map((c) => g.measureText(c).width + size * spacing);
  const tw = widths.reduce((a, b) => a + b, 0) - size * spacing;
  const pad = o.pad ?? size * 0.45;
  const w = tw + pad * 2;
  const h = size * 1.32;
  g.translate(x, y);
  g.rotate(o.rot ?? 0);
  const x0 = o.anchor === 'center' ? -w / 2 : 0;
  g.shadowColor = 'rgba(0,0,0,0.4)';
  g.shadowBlur = 6;
  g.shadowOffsetY = 2;
  g.fillStyle = o.bg ?? C.tape;
  // slightly torn ends
  g.beginPath();
  g.moveTo(x0, -h / 2);
  g.lineTo(x0 + w, -h / 2 + 1);
  g.lineTo(x0 + w - 2, -h / 6);
  g.lineTo(x0 + w + 1, h / 6);
  g.lineTo(x0 + w, h / 2);
  g.lineTo(x0, h / 2 - 1);
  g.lineTo(x0 + 2, h / 6);
  g.lineTo(x0 - 1, -h / 6);
  g.closePath();
  g.fill();
  g.shadowColor = 'transparent';
  g.fillStyle = o.fg ?? C.paper;
  g.textBaseline = 'middle';
  let cx = x0 + pad;
  chars.forEach((c, i) => {
    g.fillText(c, cx, size * 0.04);
    cx += widths[i];
  });
  g.restore();
  return w;
}

/** Plain text with the house fonts. */
export function text(g: Ctx, s: string, x: number, y: number, o: { size?: number; font?: string; weight?: number; color?: string; align?: CanvasTextAlign; base?: CanvasTextBaseline; spacing?: number; alpha?: number } = {}) {
  g.save();
  g.font = `${o.weight ?? 600} ${o.size ?? 16}px ${o.font ?? FONT.label}`;
  g.fillStyle = o.color ?? C.ink;
  g.textAlign = o.align ?? 'left';
  g.textBaseline = o.base ?? 'alphabetic';
  if (o.alpha !== undefined) g.globalAlpha = o.alpha;
  if (o.spacing) {
    try {
      (g as unknown as { letterSpacing: string }).letterSpacing = o.spacing + 'px';
    } catch {
      /* older browsers */
    }
  }
  g.fillText(s, x, y);
  g.restore();
}

/** Seeded RNG so everything procedural looks the same every load. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Browsers can throw away a canvas's graphics memory (driver reset, a long spell in a background tab).
 * It comes back blank, so whoever draws has to know. `software` keeps canvases off the GPU for good.
 */
export const canvasLoss = { software: false, onRestored: () => {} };

export function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  if (canvasLoss.software) c.getContext('2d', { willReadFrequently: true });
  c.addEventListener('contextrestored', () => canvasLoss.onRestored());
  return c;
}

/** Monochrome film grain tile (drawn with 'overlay' each frame at a random offset). */
export function grainTile(size = 256): HTMLCanvasElement {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d')!;
  const img = g.createImageData(size, size);
  const r = rng(99);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (r() - 0.5) * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Speckle/blotch texture for painted walls and paper. */
export function speckle(g: Ctx, x: number, y: number, w: number, h: number, seed: number, n: number, alpha = 0.05) {
  const r = rng(seed);
  g.save();
  for (let i = 0; i < n; i++) {
    const px = x + r() * w;
    const py = y + r() * h;
    const rad = 2 + r() * 26;
    g.fillStyle = r() < 0.5 ? `rgba(255,255,255,${alpha * r()})` : `rgba(0,0,0,${alpha * 1.5 * r()})`;
    g.beginPath();
    g.arc(px, py, rad, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (x: number, a: number, b: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Mix two #rrggbb colours. */
export function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => [(pa >> s) & 255, (pb >> s) & 255];
  const out = [16, 8, 0].map((s) => {
    const [x, y] = ch(s);
    return Math.round(x + (y - x) * t);
  });
  return '#' + out.map((v) => v.toString(16).padStart(2, '0')).join('');
}

export function shade(c: string, k: number) {
  return k >= 0 ? mix(c, '#ffffff', k) : mix(c, '#000000', -k);
}
