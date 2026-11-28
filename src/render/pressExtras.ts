import * as THREE from 'three';
import { CONFIG } from '../config';
import { canvasTex, rng, type Mats } from './materials';
import { mergeStatic } from './merge';

const FLOOR = CONFIG.world.floorY;

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}
const bx = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);

// ---------------------------------------------------------------- cooling fans
/** Cooling Fan upgrade: appears, grows, adds blades, goes twin, then frosts the cylinders. */
export class CoolingFans {
  group = new THREE.Group();
  private fans: { root: THREE.Group; spin: THREE.Group }[] = [];
  private bladeGeo = new THREE.BoxGeometry(0.17, 0.3, 0.012);
  private bladeMat: THREE.MeshStandardMaterial;
  private level = -1;
  private spinAngle = 0;

  constructor(mats: Mats, y: number) {
    this.bladeMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd1, metalness: 0.9, roughness: 0.3, side: THREE.DoubleSide });
    for (const x of [-3.3, 3.3]) {
      const root = new THREE.Group();
      root.position.set(x, y, 0.9);
      // housing
      const ring = mesh(new THREE.TorusGeometry(0.5, 0.05, 10, 36), mats.chrome, 0, 0, 0.03);
      const back = mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 32), mats.paintDark, 0, 0, 0);
      back.rotation.x = Math.PI / 2;
      const hub = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.1, 16), mats.chrome, 0, 0, 0.07);
      hub.rotation.x = Math.PI / 2;
      // guard bars
      const guard = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const bar = bx(1.0, 0.018, 0.018, mats.chrome, 0, 0, 0.1);
        bar.rotation.z = (i / 3) * Math.PI;
        guard.add(bar);
      }
      const spin = new THREE.Group();
      spin.position.z = 0.05;
      root.add(back, ring, hub, guard, spin);
      this.group.add(root);
      this.fans.push({ root, spin });
    }
    this.group.visible = false;
  }

  /** Housings never move (only the blade group spins): merge them. */
  mergeHousings() {
    for (const f of this.fans) mergeStatic(f.root);
  }

  setLevel(L: number) {
    if (L === this.level) return;
    this.level = L;
    this.group.visible = L > 0;
    const twin = L >= 6;
    const scale = 0.52 + 0.048 * Math.min(L, 10);
    const blades = 3 + Math.floor(L / 3); // 3..6
    this.fans.forEach((f, i) => {
      f.root.visible = i === 0 || twin;
      f.root.scale.setScalar(scale);
      while (f.spin.children.length) f.spin.remove(f.spin.children[0]);
      for (let b = 0; b < blades; b++) {
        const blade = new THREE.Mesh(this.bladeGeo, this.bladeMat);
        const a = (b / blades) * Math.PI * 2;
        blade.position.set(Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0);
        blade.rotation.z = a - Math.PI / 2;
        blade.rotation.y = 0.5;
        blade.castShadow = true;
        f.spin.add(blade);
      }
    });
  }

  update(dt: number, heat01: number, powered: boolean) {
    if (this.level <= 0) return;
    const w = (3 + 20 * heat01 + 2 * this.level) * (powered ? 1.6 : 1);
    this.spinAngle += w * dt;
    for (const f of this.fans) f.spin.rotation.z = -this.spinAngle;
  }
}

// ---------------------------------------------------------------- scanner arm + beam
/** Value Appraiser upgrade: a scanner arm over the belt that sweeps a light beam across the object. */
export class Scanner {
  group = new THREE.Group();
  private head = new THREE.Group();
  private beam: THREE.Mesh;
  private beamMat: THREE.MeshBasicMaterial;
  private bar: THREE.Mesh;
  private barMat: THREE.MeshBasicMaterial;
  private lensMat: THREE.MeshStandardMaterial;
  private level = -1;
  private lens = new THREE.Vector3(2.5, 3.0, 0.45);

  constructor(mats: Mats) {
    const g = this.group;
    // mount on the right post, arm out over the belt
    g.add(bx(0.5, 0.5, 0.5, mats.paintDark, 3.1, 3.4, -0.85));
    const a1 = bx(0.2, 0.2, 1.3, mats.darkSteel, 3.0, 3.4, -0.2);
    const a2 = bx(0.9, 0.16, 0.16, mats.darkSteel, 2.6, 3.28, 0.45);
    g.add(a1, a2);
    this.lensMat = new THREE.MeshStandardMaterial({ color: 0x220a00, emissive: 0xff6a13, emissiveIntensity: 2, roughness: 0.2 });
    const body = bx(0.46, 0.32, 0.42, mats.paintOrange, 0, 0, 0);
    const lens = mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.12, 20), this.lensMat, 0, -0.2, 0);
    this.head.add(body, lens);
    this.head.position.set(this.lens.x, this.lens.y + 0.2, this.lens.z);
    g.add(this.head);

    // light curtain from the lens to the belt
    const geo = new THREE.BufferGeometry();
    const target = { l: new THREE.Vector3(-1.3, 0.03, 0.3), r: new THREE.Vector3(1.3, 0.03, 0.3) };
    const pos = [this.lens.x, this.lens.y, this.lens.z, target.l.x, target.l.y, target.l.z, target.r.x, target.r.y, target.r.z];
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute([1, 0.8, 0.5, 0.55, 1, 0.5, 0.2, 0.0, 1, 0.5, 0.2, 0.0], 4));
    this.beamMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, opacity: 0.4 });
    this.beam = new THREE.Mesh(geo, this.beamMat);
    this.beam.frustumCulled = false;
    this.beam.renderOrder = 2;
    g.add(this.beam);
    // bright scan line on the belt
    const tex = canvasTex(64, 8, (c, w, h) => {
      const gr = c.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, 'rgba(255,170,90,0)');
      gr.addColorStop(0.5, 'rgba(255,230,190,1)');
      gr.addColorStop(1, 'rgba(255,170,90,0)');
      c.fillStyle = gr;
      c.fillRect(0, 0, w, h);
    }, { srgb: true });
    this.barMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 });
    this.bar = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.1), this.barMat);
    this.bar.rotation.x = -Math.PI / 2;
    this.bar.position.set(0, 0.02, 0.1);
    g.add(this.bar);
    g.visible = false;
  }

  setLevel(L: number) {
    if (L === this.level) return;
    this.level = L;
    this.group.visible = L > 0;
    this.head.scale.setScalar(0.85 + 0.035 * L);
    this.lensMat.emissiveIntensity = 1.4 + 0.35 * L;
  }

  update(t: number, ready: boolean, objTop: number) {
    if (this.level <= 0) return;
    const sweep = Math.sin(t * 2.4);
    const on = ready ? 1 : 0.0;
    this.beam.visible = on > 0;
    this.bar.visible = on > 0;
    this.beamMat.opacity = (0.16 + 0.05 * this.level) * (0.8 + 0.2 * Math.sin(t * 9));
    this.bar.position.z = 0.1 + sweep * 0.55;
    this.barMat.opacity = 0.35 + 0.09 * this.level;
    // the curtain breathes sideways with the sweep
    const p = (this.beam.geometry.attributes.position as THREE.BufferAttribute);
    p.setZ(1, 0.3 + sweep * 0.5);
    p.setZ(2, 0.3 + sweep * 0.5);
    p.setY(1, Math.min(objTop, 2.4) * 0.5);
    p.setY(2, Math.min(objTop, 2.4) * 0.5);
    p.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- lever + robot arm
/** A manual lever that follows the player's press, and the Auto Press robot arm that works it. */
export class LeverArm {
  group = new THREE.Group();
  private lever = new THREE.Group();
  private arm = new THREE.Group();
  private seg1: THREE.Group;
  private seg2: THREE.Group;
  private claw: THREE.Mesh;
  private jointMat: THREE.MeshStandardMaterial;
  private armMat: THREE.MeshStandardMaterial;
  private led: THREE.MeshStandardMaterial;
  private level = -1;
  private angle = 0.7;
  private base = new THREE.Vector3(6.3, 0.55, -2.35);
  private pivot = new THREE.Vector3(4.35, 0.8, -2.35);
  private L1 = 1.55;
  private L2 = 1.45;

  constructor(mats: Mats) {
    const g = this.group;
    // control console behind the belt
    const ch = this.pivot.y - FLOOR;
    g.add(bx(1.2, ch, 0.8, mats.paintDark, this.pivot.x, FLOOR + ch / 2, this.pivot.z));
    g.add(bx(1.24, 0.12, 0.84, mats.paintOrange, this.pivot.x, this.pivot.y, this.pivot.z));
    g.add(bx(0.7, 0.4, 0.04, mats.darkSteel, this.pivot.x, this.pivot.y - 0.5, this.pivot.z + 0.42));
    this.led = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x33ff88, emissiveIntensity: 1.4 });
    for (let i = 0; i < 3; i++) g.add(mesh(new THREE.SphereGeometry(0.05, 10, 8), this.led, this.pivot.x - 0.2 + i * 0.2, this.pivot.y - 0.5, this.pivot.z + 0.46, false));
    // lever
    this.lever.position.set(this.pivot.x, this.pivot.y + 0.06, this.pivot.z + 0.1);
    const rod = mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.0, 12), mats.chrome, 0, 0.5, 0);
    const knob = mesh(new THREE.SphereGeometry(0.13, 16, 12), new THREE.MeshStandardMaterial({ color: 0xd9500e, roughness: 0.35, metalness: 0.2 }), 0, 1.04, 0);
    const hub = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.2, 16), mats.darkSteel, 0, 0, 0);
    hub.rotation.x = Math.PI / 2;
    this.lever.add(rod, knob, hub);
    g.add(this.lever);

    // robot arm (hidden until Auto Press is bought)
    this.armMat = new THREE.MeshStandardMaterial({ color: 0x8a9096, metalness: 0.9, roughness: 0.4 });
    this.jointMat = new THREE.MeshStandardMaterial({ color: 0x2a2d31, metalness: 0.8, roughness: 0.4, emissive: 0xff5a00, emissiveIntensity: 0 });
    this.arm.position.copy(this.base);
    const col = this.base.y - FLOOR;
    this.arm.add(bx(0.8, col, 0.8, mats.paintDark, 0, -col / 2, 0));
    const pedestal = mesh(new THREE.CylinderGeometry(0.36, 0.45, 0.25, 20), this.jointMat, 0, 0.02, 0);
    this.arm.add(pedestal);
    const mkSeg = (len: number) => {
      const s = new THREE.Group();
      s.add(mesh(new THREE.BoxGeometry(len, 0.26, 0.3), this.armMat, len / 2, 0, 0));
      s.add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.36, 18), this.jointMat, 0, 0, 0)).rotation.x = Math.PI / 2;
      return s;
    };
    this.seg1 = mkSeg(this.L1);
    this.seg2 = mkSeg(this.L2);
    this.arm.add(this.seg1);
    this.claw = mesh(new THREE.TorusGeometry(0.16, 0.05, 8, 16, Math.PI * 1.5), mats.chrome, this.L2, 0, 0);
    this.seg2.add(this.claw);
    this.arm.add(this.seg2);
    this.arm.visible = false;
    g.add(this.arm);
  }

  setLevel(L: number) {
    if (L === this.level) return;
    this.level = L;
    this.arm.visible = L > 0;
    this.armMat.color.set(L >= 5 ? 0xd9500e : L >= 3 ? 0x6b7178 : 0x8a9096);
    this.jointMat.emissiveIntensity = L >= 3 ? 0.2 * (L - 2) : 0;
    this.arm.scale.setScalar(0.9 + 0.04 * L);
  }

  update(dt: number, t: number, pressAmount: number, locked: boolean, auto: boolean) {
    // lever: leaning back at rest, pulled forward when pressing
    const target = 0.75 - 1.5 * pressAmount;
    this.angle += (target - this.angle) * (1 - Math.exp(-16 * dt));
    this.lever.rotation.z = this.angle;
    const ledOn = locked ? 0xff2a14 : auto ? 0xffb22a : 0x33ff88;
    this.led.emissive.setHex(ledOn);
    this.led.emissiveIntensity = locked ? 0.6 + Math.abs(Math.sin(t * 12)) * 2 : 1.4;

    if (!this.arm.visible) return;
    // two-link IK so the claw rides the lever knob
    const s = this.arm.scale.x;
    const knob = new THREE.Vector3(0, 1.04, 0).applyEuler(this.lever.rotation).add(this.lever.position);
    const tx = (knob.x - this.arm.position.x) / s;
    const ty = (knob.y - this.arm.position.y) / s + Math.sin(t * 1.6) * 0.02;
    const l1 = this.L1;
    const l2 = this.L2;
    const d = Math.min(l1 + l2 - 0.02, Math.max(0.6, Math.hypot(tx, ty)));
    const base = Math.atan2(ty, tx);
    const a1 = base + Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
    const ex = Math.cos(a1) * l1;
    const ey = Math.sin(a1) * l1;
    const a2 = Math.atan2(ty - ey, tx - ex);
    this.seg1.rotation.z = a1;
    this.seg2.position.set(ex, ey, 0);
    this.seg2.rotation.z = a2;
  }
}

// ---------------------------------------------------------------- textures for frost / trail
export function frostTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    const r = rng(77);
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const x = r() * w;
      const y = r() * h;
      const rad = 1 + r() * 9;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(235,245,255,${0.35 + r() * 0.5})`);
      gr.addColorStop(1, 'rgba(235,245,255,0)');
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  }, { srgb: true, repeat: [3, 2] });
}

export function trailTexture() {
  return canvasTex(8, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,255,255,0.0)');
    gr.addColorStop(1, 'rgba(255,255,255,0.9)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }, { srgb: true });
}
