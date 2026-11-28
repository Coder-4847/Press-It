import * as THREE from 'three';

/** Tiny seeded RNG so procedural textures are identical every load. */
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

export function canvasTex(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  opts: { srgb?: boolean; repeat?: [number, number]; aniso?: number } = {},
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
  t.anisotropy = opts.aniso ?? 8;
  return t;
}

/** Horizontal brushed-metal streaks (used as roughness + bump). */
function brushedTex(seed: number, base = 150, contrast = 60) {
  return canvasTex(512, 512, (g, w, h) => {
    const r = rng(seed);
    g.fillStyle = `rgb(${base},${base},${base})`;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      const y = r() * h;
      const x = r() * w;
      const len = 40 + r() * 260;
      const v = base + (r() - 0.5) * contrast * 2;
      g.strokeStyle = `rgba(${v},${v},${v},${0.12 + r() * 0.25})`;
      g.lineWidth = 0.5 + r() * 1.2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + len, y + (r() - 0.5) * 1.5);
      g.stroke();
    }
  });
}

function concreteTex(seed: number, srgb: boolean, tint: [number, number, number], repeat: [number, number]) {
  return canvasTex(
    512,
    512,
    (g, w, h) => {
      const r = rng(seed);
      g.fillStyle = `rgb(${tint[0]},${tint[1]},${tint[2]})`;
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 700; i++) {
        const x = r() * w;
        const y = r() * h;
        const rad = 6 + r() * 60;
        const v = Math.floor(r() * 255);
        const grd = g.createRadialGradient(x, y, 0, x, y, rad);
        grd.addColorStop(0, `rgba(${v},${v},${v},${0.05 + r() * 0.07})`);
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd;
        g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      const img = g.getImageData(0, 0, w, h);
      for (let i = 0; i < img.data.length; i += 4) {
        const n = (r() - 0.5) * 26;
        img.data[i] += n;
        img.data[i + 1] += n;
        img.data[i + 2] += n;
      }
      g.putImageData(img, 0, 0);
      // fine cracks
      g.strokeStyle = 'rgba(0,0,0,0.25)';
      g.lineWidth = 1;
      for (let i = 0; i < 7; i++) {
        let x = r() * w;
        let y = r() * h;
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 14; k++) {
          x += (r() - 0.5) * 50;
          y += (r() - 0.3) * 40;
          g.lineTo(x, y);
        }
        g.stroke();
      }
    },
    { srgb, repeat },
  );
}

/** Rubber conveyor belt with transverse ridges. One tile = 0.6 world units along x. */
function beltTex() {
  return canvasTex(
    256,
    256,
    (g, w, h) => {
      const r = rng(11);
      g.fillStyle = '#16181a';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 3000; i++) {
        const v = 20 + r() * 20;
        g.fillStyle = `rgba(${v},${v},${v + 2},0.5)`;
        g.fillRect(r() * w, r() * h, 2, 2);
      }
      // ridge: lighter leading edge, dark trailing groove
      const grd = g.createLinearGradient(0, 0, w, 0);
      grd.addColorStop(0, 'rgba(70,74,78,0.9)');
      grd.addColorStop(0.1, 'rgba(46,49,52,0.9)');
      grd.addColorStop(0.55, 'rgba(24,26,28,0.8)');
      grd.addColorStop(0.62, 'rgba(8,9,10,1)');
      grd.addColorStop(1, 'rgba(8,9,10,1)');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    },
    { srgb: true, repeat: [25, 1] },
  );
}

/** Orange / black hazard stripes. */
function hazardTex(repeat: [number, number]) {
  return canvasTex(
    128,
    128,
    (g, w, h) => {
      g.fillStyle = '#151515';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ff6a13';
      for (let i = -2; i < 6; i++) {
        g.beginPath();
        g.moveTo(i * 32, 0);
        g.lineTo(i * 32 + 16, 0);
        g.lineTo(i * 32 + 16 + h, h);
        g.lineTo(i * 32 + h, h);
        g.closePath();
        g.fill();
      }
    },
    { srgb: true, repeat },
  );
}

/** Press landing zone marker painted on the belt. */
export function zoneTex() {
  return canvasTex(
    512,
    256,
    (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,106,19,0.85)';
      g.lineWidth = 9;
      const m = 12;
      const L = 56;
      const c = (x: number, y: number, dx: number, dy: number) => {
        g.beginPath();
        g.moveTo(x + dx * L, y);
        g.lineTo(x, y);
        g.lineTo(x, y + dy * L);
        g.stroke();
      };
      c(m, m, 1, 1);
      c(w - m, m, -1, 1);
      c(m, h - m, 1, -1);
      c(w - m, h - m, -1, -1);
    },
    { srgb: true },
  );
}

export interface Mats {
  steel: THREE.MeshStandardMaterial;
  darkSteel: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  paintOrange: THREE.MeshStandardMaterial;
  paintDark: THREE.MeshStandardMaterial;
  hazard: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  concreteFloor: THREE.MeshStandardMaterial;
  concreteWall: THREE.MeshStandardMaterial;
  belt: THREE.MeshStandardMaterial;
  beltTex: THREE.Texture;
  binSteel: THREE.MeshStandardMaterial;
  rodGlow: THREE.MeshStandardMaterial;
  lamp: THREE.MeshBasicMaterial;
  zone: THREE.MeshBasicMaterial;
}

export function makeMaterials(): Mats {
  const brushA = brushedTex(3);
  brushA.repeat.set(2, 2);
  const brushB = brushedTex(9, 140, 70);
  brushB.repeat.set(1, 3);
  const belt = beltTex();
  return {
    steel: new THREE.MeshStandardMaterial({ color: 0xb4b9bf, metalness: 1, roughness: 0.52, roughnessMap: brushA, bumpMap: brushA, bumpScale: 0.35 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: 0x6a7179, metalness: 0.95, roughness: 0.55, roughnessMap: brushB, bumpMap: brushB, bumpScale: 0.3 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe8ecf0, metalness: 1, roughness: 0.12 }),
    paintOrange: new THREE.MeshStandardMaterial({ color: 0xd9500e, metalness: 0.2, roughness: 0.45 }),
    paintDark: new THREE.MeshStandardMaterial({ color: 0x23272b, metalness: 0.5, roughness: 0.6 }),
    hazard: new THREE.MeshStandardMaterial({ map: hazardTex([6, 1]), metalness: 0.2, roughness: 0.5 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x151617, roughness: 0.9, metalness: 0 }),
    concreteFloor: new THREE.MeshStandardMaterial({
      map: concreteTex(5, true, [96, 96, 98], [6, 4]),
      bumpMap: concreteTex(5, false, [128, 128, 128], [6, 4]),
      bumpScale: 0.6,
      roughness: 0.78,
      metalness: 0,
    }),
    concreteWall: new THREE.MeshStandardMaterial({
      map: concreteTex(8, true, [58, 58, 62], [5, 2]),
      bumpMap: concreteTex(8, false, [128, 128, 128], [5, 2]),
      bumpScale: 0.8,
      roughness: 0.92,
      metalness: 0,
    }),
    belt: new THREE.MeshStandardMaterial({ map: belt, roughness: 0.82, metalness: 0.05 }),
    beltTex: belt,
    binSteel: new THREE.MeshStandardMaterial({ color: 0x6a7077, metalness: 0.9, roughness: 0.5, roughnessMap: brushB, bumpMap: brushB, bumpScale: 0.4 }),
    rodGlow: new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 1, roughness: 0.2, emissive: 0xff5a00, emissiveIntensity: 0 }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.78, 0.5).multiplyScalar(5) }),
    zone: new THREE.MeshBasicMaterial({ map: zoneTex(), transparent: true, depthWrite: false, opacity: 0.8 }),
  };
}

/** Procedural studio environment: dark room with a big warm softbox and thin cool strips. */
export function makeEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(40, 24, 40), new THREE.MeshBasicMaterial({ color: 0x0b0c0f, side: THREE.BackSide }));
  scene.add(room);
  const panel = (w: number, h: number, color: THREE.Color, pos: [number, number, number], look: [number, number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(...look);
    scene.add(m);
  };
  panel(14, 6, new THREE.Color(1, 0.72, 0.42).multiplyScalar(5), [-6, 14, 6], [0, 0, 0]); // warm key softbox
  panel(18, 0.8, new THREE.Color(0.55, 0.7, 1).multiplyScalar(2.2), [10, 6, -10], [0, 0, 0]); // cool rim strip
  panel(0.8, 12, new THREE.Color(0.7, 0.8, 1).multiplyScalar(2.5), [-16, 3, -2], [0, 0, 0]); // vertical strip left
  panel(6, 3, new THREE.Color(1, 0.35, 0.05).multiplyScalar(2), [8, -4, 12], [0, 0, 0]); // faint orange bounce low-right
  panel(30, 30, new THREE.Color(0.22, 0.23, 0.25), [0, -11.5, 0], [0, 0, 0]); // floor bounce
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.035);
  pm.dispose();
  room.geometry.dispose();
  return rt.texture;
}
