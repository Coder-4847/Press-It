import * as THREE from 'three';
import { OBJECTS, type ObjectDef, type ObjectKind } from '../config';
import { canvasTex, rng } from './materials';
import { Deformable, densify, latheUV, type DeformCtx, type DeformFn } from './deformable';
import { patchMaterial } from './procMat';

const sstep = THREE.MathUtils.smoothstep;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export interface CrushObject {
  group: THREE.Group;
  def: ObjectDef;
  /** Apply damage (0..1), current height ratio, time and press strain. */
  update(d: number, s: number, t: number, strain: number): void;
  /** Tint the whole object gold (Golden Object powerup, Phase 2). */
  dispose(): void;
}

const FONT = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';

// ---------------------------------------------------------------- shared base
class Base implements CrushObject {
  group = new THREE.Group();
  protected def_: Deformable = new Deformable();
  protected fn: DeformFn = () => {};
  protected last = -1;
  protected lastS = -1;
  protected animated = false;
  protected damageU: { value: number }[] = [];
  protected jitter: THREE.Object3D[] = [];
  protected tremble = 0.006;

  constructor(public def: ObjectDef) {}

  update(d: number, s: number, t: number, strain: number) {
    for (const u of this.damageU) u.value = d;
    if (this.animated || Math.abs(d - this.last) > 1e-4 || Math.abs(s - this.lastS) > 1e-4) {
      this.def_.apply(this.fn, { d, s, t, strain });
      this.last = d;
      this.lastS = s;
    }
    // strain tremble: grows as the object nears breaking
    const trem = strain * (0.15 + 0.85 * sstep(d, 0.2, 1)) * this.tremble;
    this.group.position.z = Math.sin(t * 91) * trem * 0.4;
    this.group.rotation.z = Math.sin(t * 77) * trem * 0.5;
    this.afterUpdate(d, s, t, strain);
  }

  protected afterUpdate(_d: number, _s: number, _t: number, _strain: number) {}

  add(mesh: THREE.Mesh, tag = 'body') {
    this.def_.add(mesh, tag);
    this.group.add(mesh);
    return mesh;
  }

  dispose() {
    this.def_.dispose();
  }
}

// ---------------------------------------------------------------- soda can
let canLabel: THREE.Texture | null = null;
function canLabelTex() {
  if (canLabel) return canLabel;
  canLabel = canvasTex(
    512,
    512,
    (g, w, h) => {
      const r = rng(4);
      // bare aluminium
      const sil = g.createLinearGradient(0, 0, w, 0);
      sil.addColorStop(0, '#9aa0a6');
      sil.addColorStop(0.5, '#d4d8dc');
      sil.addColorStop(1, '#9aa0a6');
      g.fillStyle = sil;
      g.fillRect(0, 0, w, h);
      // printed band: y 0.16..0.78 of v (canvas y is flipped)
      const y0 = h * (1 - 0.8);
      const y1 = h * (1 - 0.15);
      const red = g.createLinearGradient(0, y0, 0, y1);
      red.addColorStop(0, '#d9342a');
      red.addColorStop(1, '#a81d14');
      g.fillStyle = red;
      g.fillRect(0, y0, w, y1 - y0);
      // swoosh
      g.fillStyle = '#f4f1ea';
      g.beginPath();
      g.moveTo(0, y0 + 150);
      g.bezierCurveTo(w * 0.25, y0 + 60, w * 0.55, y0 + 250, w, y0 + 120);
      g.lineTo(w, y0 + 170);
      g.bezierCurveTo(w * 0.55, y0 + 300, w * 0.25, y0 + 110, 0, y0 + 200);
      g.closePath();
      g.fill();
      g.fillStyle = '#ff6a13';
      g.fillRect(0, y0 + 14, w, 8);
      g.fillRect(0, y1 - 22, w, 8);
      // wordmark
      g.save();
      g.translate(w / 2, y0 + (y1 - y0) * 0.38);
      g.fillStyle = '#fffaf0';
      g.font = `800 150px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('FIZZ', 0, 0);
      g.font = `600 30px ${FONT}`;
      g.fillStyle = '#ffd9c2';
      g.fillText('CLASSIC  COLA', 0, 78);
      g.restore();
      // speckle
      for (let i = 0; i < 1500; i++) {
        g.fillStyle = `rgba(255,255,255,${r() * 0.06})`;
        g.fillRect(r() * w, r() * h, 2, 2);
      }
    },
    { srgb: true },
  );
  canLabel.wrapS = THREE.RepeatWrapping;
  return canLabel;
}

class SodaCan extends Base {
  constructor(def: ObjectDef) {
    super(def);
    const H = def.height;
    const prof: [number, number][] = [
      [0, 0], [0.28, 0], [0.34, 0.025], [0.385, 0.07], [0.41, 0.13], [0.415, 0.2],
      [0.415, 0.95], [0.405, 1.02], [0.375, 1.09], [0.34, 1.14], [0.325, 1.17],
      [0.335, 1.2], [0.34, 1.23], [0.325, 1.25], [0.30, 1.235], [0.29, 1.2], [0.28, 1.175], [0, 1.175],
    ];
    const geo = latheUV(densify(prof, 0.03), 72, H);
    const mat = new THREE.MeshStandardMaterial({ map: canLabelTex(), metalness: 0.9, roughness: 0.3 });
    this.add(new THREE.Mesh(geo, mat), 'can');

    // pull tab
    const sh = new THREE.Shape();
    sh.moveTo(-0.1, -0.045);
    sh.lineTo(0.08, -0.045);
    sh.absarc(0.08, 0, 0.045, -Math.PI / 2, Math.PI / 2, false);
    sh.lineTo(-0.1, 0.045);
    sh.closePath();
    const hole = new THREE.Path();
    hole.absarc(0.03, 0, 0.022, 0, Math.PI * 2, true);
    sh.holes.push(hole);
    const tg = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: false, curveSegments: 10 });
    tg.rotateX(-Math.PI / 2);
    tg.translate(-0.02, 1.185, 0.06);
    // extrude tab is thin: subdivide not needed, it just follows the vertex function
    this.add(new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ color: 0xc9ced3, metalness: 1, roughness: 0.25 })), 'tab');
    this.group.rotation.y = 0;

    this.fn = (x, y, z, out, c) => {
      const yn = y / H;
      const r = Math.hypot(x, z);
      const th = Math.atan2(x, z);
      const fold = sstep(c.d, 0.04, 0.8);
      const ring = fold * 0.17 * Math.sin(yn * Math.PI * 5.2 + 0.8);
      const facet = fold * 0.13 * Math.cos(5 * th + yn * 3.2) * Math.sin(Math.min(1, yn) * Math.PI);
      const dent = sstep(c.d, 0.12, 0.55) * 0.22 * Math.exp(-(((yn - 0.5) / 0.16) ** 2)) * (0.5 + 0.5 * Math.cos(th - 1.1));
      const b = 1 + (1 - c.s) * 0.62;
      const rr = r * Math.max(0.2, b + ring + facet - dent);
      const lean = sstep(c.d, 0.25, 1) * 0.24 * yn * yn;
      const wob = fold * 0.035 * Math.sin(th * 3 + yn * 9) * yn;
      out.set(rr * Math.sin(th) + lean, y * c.s + wob, rr * Math.cos(th) + lean * 0.35);
    };
    this.update(0, 1, 0, 0);
  }
}

// ---------------------------------------------------------------- rubber duck
class RubberDuck extends Base {
  constructor(def: ObjectDef) {
    super(def);
    const H = def.height;
    const yellow = new THREE.MeshPhysicalMaterial({ color: 0xffc61f, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.18, metalness: 0 });
    const orange = new THREE.MeshPhysicalMaterial({ color: 0xff7410, roughness: 0.4, clearcoat: 0.4 });
    const black = new THREE.MeshPhysicalMaterial({ color: 0x0b0b0c, roughness: 0.12, clearcoat: 1 });
    const ell = (mat: THREE.Material, rx: number, ry: number, rz: number, x: number, y: number, z: number, rotZ = 0, tag = 'body') => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), mat);
      m.scale.set(rx, ry, rz);
      m.position.set(x, y, z);
      m.rotation.z = rotZ;
      this.add(m, tag);
    };
    ell(yellow, 0.68, 0.46, 0.5, -0.02, 0.46, 0);
    ell(yellow, 0.32, 0.31, 0.3, 0.36, 0.89, 0);
    ell(yellow, 0.27, 0.17, 0.17, -0.64, 0.64, 0, 0.55);
    ell(yellow, 0.36, 0.2, 0.09, -0.06, 0.5, 0.43, 0.15);
    ell(yellow, 0.36, 0.2, 0.09, -0.06, 0.5, -0.43, 0.15);
    ell(orange, 0.24, 0.075, 0.16, 0.66, 0.82, 0, -0.05, 'beak');
    ell(black, 0.05, 0.05, 0.05, 0.54, 0.97, 0.2, 0, 'eye+');
    ell(black, 0.05, 0.05, 0.05, 0.54, 0.97, -0.2, 0, 'eye-');
    this.tremble = 0.01;

    const T = (x: number, y: number, z: number, c: DeformCtx) => {
      const yn = y / H;
      const b = 1 + (1 - c.s) * (0.55 + 0.35 * (1 - yn));
      const droop = sstep(c.d, 0.3, 1) * 0.3 * yn;
      return [x * b + droop, y * c.s, z * b] as const;
    };
    this.fn = (x, y, z, out, c, tag) => {
      if (tag === 'eye+' || tag === 'eye-') {
        const cz = tag === 'eye+' ? 0.2 : -0.2;
        const [tx, ty, tz] = T(0.54, 0.97, cz, c);
        const pop = 1 + sstep(c.d, 0.45, 1) * 1.5;
        const out_z = (tag === 'eye+' ? 1 : -1) * sstep(c.d, 0.45, 1) * 0.1;
        out.set(tx + (x - 0.54) * pop, ty + (y - 0.97) * pop, tz + (z - cz) * pop + out_z);
        return;
      }
      const [tx, ty, tz] = T(x, y, z, c);
      if (tag === 'beak') {
        out.set(tx + c.d * 0.1, ty, tz);
        return;
      }
      out.set(tx, ty, tz);
    };
    this.update(0, 1, 0, 0);
  }
}

// ---------------------------------------------------------------- watermelon
class Watermelon extends Base {
  constructor(def: ObjectDef) {
    super(def);
    const H = def.height;
    const U = { value: 0 };
    this.damageU.push(U);
    const mat = patchMaterial(
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.28 }),
      {
        key: 'melon',
        uniforms: { uDamage: U },
        afterColor: /* glsl */ `
          vec3 mp = vBase - vec3(0.0, 0.85, 0.0);
          float mang = atan(mp.z, mp.y);
          float mw = vnoise(vec3(mp.x*2.2, mang*1.5, 0.0))*1.3 + vnoise(mp*6.0)*0.4;
          float mst = 0.5 + 0.5*sin(mang*8.0 + mw*3.0 + sin(mp.x*3.0)*0.7);
          mst = smoothstep(0.35, 0.65, mst);
          vec3 mcol = mix(vec3(0.075,0.24,0.045), vec3(0.008,0.07,0.02), mst);
          mcol *= 0.8 + 0.4*vnoise(mp*14.0);
          float cm = crackMask(vBase, uDamage, 2.2, 0.11);
          float cmCore = crackMask(vBase, uDamage, 2.2, 0.05);
          mcol = mix(mcol, vec3(0.3,0.008,0.016), cm);
          mcol = mix(mcol, vec3(0.55,0.2,0.17), cmCore*0.3);
          diffuseColor.rgb = mcol;
        `,
        afterRoughness: `roughnessFactor = mix(roughnessFactor, 0.12, cm);`,
      },
    );
    const geo = new THREE.SphereGeometry(1, 64, 44);
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(1.15, 0.85, 0.85);
    m.position.y = 0.85;
    this.add(m, 'melon');
    this.animated = true;
    this.tremble = 0.014;

    this.fn = (x, y, z, out, c) => {
      const yn = y / H;
      const bulgeMid = Math.exp(-(((yn - 0.45) / 0.35) ** 2));
      const b = 1 + (1 - c.s) * (0.08 + 0.22 * bulgeMid);
      const burst = sstep(c.d, 0.82, 1);
      const sh = Math.sin(c.t * 70 + y * 9 + x * 5) * 0.014 * burst * c.strain;
      out.set(x * b + sh, y * c.s, z * b + sh * 0.6);
    };
    this.update(0, 1, 0, 0);
  }
}

// ---------------------------------------------------------------- alarm clock
let clockFace: THREE.Texture | null = null;
function clockFaceTex() {
  if (clockFace) return clockFace;
  clockFace = canvasTex(
    512,
    512,
    (g, w, h) => {
      const cx = w / 2;
      const cy = h / 2;
      const grd = g.createRadialGradient(cx, cy, 20, cx, cy, 256);
      grd.addColorStop(0, '#f4efe2');
      grd.addColorStop(1, '#d9d2bf');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#2a2a2a';
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2;
        const big = i % 5 === 0;
        g.lineWidth = big ? 6 : 2;
        g.beginPath();
        g.moveTo(cx + Math.sin(a) * (big ? 190 : 205), cy - Math.cos(a) * (big ? 190 : 205));
        g.lineTo(cx + Math.sin(a) * 222, cy - Math.cos(a) * 222);
        g.stroke();
      }
      g.fillStyle = '#1d1d1d';
      g.font = `700 64px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (let n = 1; n <= 12; n++) {
        const a = (n / 12) * Math.PI * 2;
        g.fillText(String(n), cx + Math.sin(a) * 150, cy - Math.cos(a) * 150 + 3);
      }
      g.fillStyle = '#c4281c';
      g.font = `600 26px ${FONT}`;
      g.fillText('ALARM', cx, cy + 78);
    },
    { srgb: true },
  );
  return clockFace;
}

class AlarmClock extends Base {
  bells: THREE.Mesh[] = [];
  private glassU = { value: 0 };
  constructor(def: ObjectDef) {
    super(def);
    const H = def.height;
    const CY = 0.84;
    this.damageU.push(this.glassU);

    const paint = new THREE.MeshStandardMaterial({ color: 0xb8231a, metalness: 0.55, roughness: 0.34 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe6e9ec, metalness: 1, roughness: 0.14 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5, metalness: 0.4 });

    // body: lathe around Z (profile "y" is depth)
    const prof: [number, number][] = [
      [0, -0.25], [0.58, -0.25], [0.67, -0.22], [0.7, -0.15], [0.7, 0.15], [0.68, 0.2], [0.63, 0.23],
      [0.6, 0.235], [0.58, 0.2], [0.0, 0.19],
    ];
    const bodyGeo = latheUV(densify(prof, 0.045), 80, 1);
    bodyGeo.rotateX(Math.PI / 2);
    bodyGeo.translate(0, CY, 0);
    this.add(new THREE.Mesh(bodyGeo, paint), 'body');

    // face
    const face = new THREE.CircleGeometry(0.585, 64, 0, Math.PI * 2);
    face.translate(0, CY, 0.195);
    this.add(new THREE.Mesh(face, new THREE.MeshStandardMaterial({ map: clockFaceTex(), roughness: 0.6 })), 'face');

    // bezel ring
    const bez = new THREE.TorusGeometry(0.615, 0.04, 14, 72);
    bez.translate(0, CY, 0.22);
    this.add(new THREE.Mesh(bez, chrome), 'bezel');

    // hands
    const hand = (len: number, w: number, ang: number, mat: THREE.Material, z: number) => {
      const g = new THREE.BoxGeometry(w, len, 0.012, 1, 6, 1);
      g.translate(0, len / 2 - 0.04, 0);
      g.rotateZ(-ang);
      g.translate(0, CY, z);
      this.add(new THREE.Mesh(g, mat), 'hand');
    };
    hand(0.32, 0.045, (10 / 12) * Math.PI * 2, dark, 0.205);
    hand(0.46, 0.03, (2 / 12) * Math.PI * 2, dark, 0.212);
    hand(0.36, 0.018, (8.6 / 12) * Math.PI * 2, new THREE.MeshStandardMaterial({ color: 0xc4281c, roughness: 0.5 }), 0.22);
    const pin = new THREE.SphereGeometry(0.04, 12, 8);
    pin.translate(0, CY, 0.225);
    this.add(new THREE.Mesh(pin, chrome), 'hand');

    // glass dome with crack shader
    const glass = patchMaterial(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.22, metalness: 0, transparent: true, opacity: 1, depthWrite: false }),
      {
        key: 'glass',
        uniforms: { uDamage: this.glassU },
        afterColor: /* glsl */ `
          float gm = crackMask(vBase*1.3, uDamage*1.1, 3.6, 0.038);
          diffuseColor.a = mix(0.05, 0.75, gm);
          diffuseColor.rgb = vec3(0.95,0.97,1.0);
        `,
        afterRoughness: `roughnessFactor = mix(0.22, 0.6, gm);`,
      },
    );
    const gg = new THREE.SphereGeometry(1.2, 48, 14, 0, Math.PI * 2, 0, 0.5236);
    gg.rotateX(Math.PI / 2);
    gg.translate(0, CY, 0.25 - 1.039 + 0.0);
    const gm = this.add(new THREE.Mesh(gg, glass), 'glass');
    gm.castShadow = false;
    gm.renderOrder = 2;

    // bells + hammer
    for (const s of [-1, 1]) {
      const bg = new THREE.SphereGeometry(0.26, 36, 16, 0, Math.PI * 2, 0, Math.PI / 2);
      bg.rotateZ(-s * 0.5);
      bg.translate(s * 0.4, 1.46, 0);
      const bell = this.add(new THREE.Mesh(bg, chrome), 'bell');
      this.bells.push(bell);
      this.jitter.push(bell);
      const knob = new THREE.SphereGeometry(0.05, 10, 8);
      knob.translate(s * 0.4 + s * 0.02, 1.7, 0);
      this.add(new THREE.Mesh(knob, chrome), 'bell');
      // feet
      const foot = new THREE.CylinderGeometry(0.03, 0.09, 0.18, 14);
      foot.translate(s * 0.42, 0.09, 0);
      foot.rotateZ(0);
      this.add(new THREE.Mesh(foot, chrome), 'foot');
    }
    const hammer = new THREE.CylinderGeometry(0.018, 0.018, 0.4, 8);
    hammer.rotateZ(Math.PI / 2);
    hammer.translate(0, 1.68, 0);
    this.add(new THREE.Mesh(hammer, dark), 'bell');

    this.tremble = 0.012;
    this.fn = (x, y, z, out, c, tag) => {
      const b = 1 + (1 - c.s) * 0.5;
      const bz = 1 + (1 - c.s) * 0.7;
      let ox = x * b;
      const oy = y * c.s;
      let oz = z * bz;
      const dd = sstep(c.d, 0.35, 1);
      // body shears and the face bows under load
      ox += dd * 0.16 * (y / H);
      if (tag === 'face' || tag === 'glass' || tag === 'hand' || tag === 'bezel') oz += dd * 0.05;
      out.set(ox, oy, oz);
    };
    this.update(0, 1, 0, 0);
  }

  protected afterUpdate(d: number, _s: number, t: number, strain: number) {
    // bells shudder while the press strains; violent once the glass starts to go
    const amp = (0.004 + 0.02 * strain) * (0.4 + d);
    this.bells.forEach((b, i) => {
      b.position.x = Math.sin(t * 95 + i * 2) * amp;
      b.position.y = Math.abs(Math.sin(t * 63 + i)) * amp * 0.5;
    });
  }
}

// ---------------------------------------------------------------- factory
export function createCrushObject(kind: ObjectKind, def?: ObjectDef): CrushObject {
  const d = def ?? OBJECTS.find((o) => o.kind === kind)!;
  switch (kind) {
    case 'can':
      return new SodaCan(d);
    case 'duck':
      return new RubberDuck(d);
    case 'melon':
      return new Watermelon(d);
    case 'clock':
      return new AlarmClock(d);
  }
}

// keep helper reachable for tests / tools
export { clamp01 };
