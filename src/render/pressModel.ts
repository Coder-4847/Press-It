import * as THREE from 'three';
import { CONFIG, FINISHES } from '../config';
import type { Mats } from './materials';
import { mergeStatic } from './merge';
import type { Levels } from '../game/upgrades';
import { CoolingFans, LeverArm, Scanner, frostTexture, trailTexture } from './pressExtras';

const P = CONFIG.press;
const HEAD_BOTTOM = 6.1;
const BARREL_BOTTOM = 5.15;
const POST_X = 3.1;
const POST_Z = -1.45;
const FLOOR = CONFIG.world.floorY;

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** The hydraulic press, with a visible variant for every upgrade. */
export class PressModel {
  group = new THREE.Group();
  plate = new THREE.Group();
  /** World positions where steam can vent from (barrel joints, head). */
  vents: THREE.Vector3[] = [];

  private rods: THREE.Mesh[] = [];
  private rodMat: THREE.MeshStandardMaterial;
  private barrelMat: THREE.MeshStandardMaterial;
  private plateMat: THREE.MeshStandardMaterial;
  private lamp: THREE.Mesh;
  private lampMat: THREE.MeshStandardMaterial;
  private plateMesh: THREE.Mesh;
  private plateY = P.plateUpY;
  private barrels: THREE.Mesh[] = [];
  private rings: THREE.Mesh[] = [];
  private hoses: THREE.Mesh[] = [];
  private rodThick = 1;
  private plateDecor = new THREE.Group();
  private frost: THREE.Mesh[] = [];
  private frostMat: THREE.MeshBasicMaterial;
  private trails: THREE.Mesh[] = [];
  private trailMat: THREE.MeshBasicMaterial;
  private fans: CoolingFans;
  private scanner: Scanner;
  private lever: LeverArm;
  private levels: Levels | null = null;
  private heatGlow = 0;
  private fxFlags = { overdrive: false, coolant: false, nitro: false, goldrush: false };
  private stampT = 0;
  private platePlain: THREE.Color;
  private m: Mats;
  paint: THREE.MeshStandardMaterial;

  constructor(mats: Mats) {
    this.m = mats;
    const g = this.group;
    const { darkSteel, steel, paintDark, hazard, chrome } = mats;
    // the press gets its own paint so a Prestige finish doesn't recolour the rest of the shop
    this.paint = mats.paintOrange.clone();
    const paintOrange = this.paint;

    // ---- posts + base plates
    for (const s of [-1, 1]) {
      const h = HEAD_BOTTOM + 1.0 - FLOOR;
      g.add(box(0.7, h, 0.7, darkSteel, s * POST_X, FLOOR + h / 2, POST_Z));
      g.add(box(1.3, 0.18, 1.3, paintDark, s * POST_X, FLOOR + 0.09, POST_Z));
      g.add(box(0.9, 0.5, 0.9, paintOrange, s * POST_X, FLOOR + 0.43, POST_Z));
      // bolts
      for (const bx of [-0.5, 0.5]) for (const bz of [-0.5, 0.5]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 6), chrome);
        b.position.set(s * POST_X + bx, FLOOR + 0.24, POST_Z + bz);
        g.add(b);
      }
    }

    // ---- head
    g.add(box(7.7, 1.0, 2.8, paintOrange, 0, HEAD_BOTTOM + 0.5, -0.6));
    g.add(box(7.0, 0.12, 2.4, darkSteel, 0, HEAD_BOTTOM + 1.06, -0.6));
    // dark panel on the front of the head with a hazard strip
    g.add(box(6.2, 0.55, 0.06, paintDark, 0, HEAD_BOTTOM + 0.5, 0.82));
    const strip = box(6.2, 0.1, 0.07, hazard, 0, HEAD_BOTTOM + 0.12, 0.83);
    g.add(strip);
    // status lamp
    this.lampMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x33ff88, emissiveIntensity: 1.2, roughness: 0.3 });
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), this.lampMat);
    this.lamp.position.set(-2.6, HEAD_BOTTOM + 0.5, 0.88);
    g.add(this.lamp);
    // brand plate
    g.add(box(1.5, 0.28, 0.04, steel, 2.0, HEAD_BOTTOM + 0.5, 0.86));

    // ---- pump unit on top of the head + hoses
    g.add(box(1.5, 0.55, 1.0, paintDark, 2.4, HEAD_BOTTOM + 1.42, -0.8));
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.9, 20), darkSteel);
    motor.rotation.z = Math.PI / 2;
    motor.position.set(1.2, HEAD_BOTTOM + 1.5, -0.8);
    motor.castShadow = true;
    g.add(motor);
    const hoseMat = new THREE.MeshStandardMaterial({ color: 0x0f1011, roughness: 0.55, metalness: 0.1 });
    // eight hoses are built; Hydraulic Force reveals more of them
    const hoseDefs: [number, number, number][] = [[-1, 0, 0], [1, 0, 0], [-1, 0.32, 0.12], [1, -0.32, 0.12], [-1, -0.3, -0.1], [1, 0.34, -0.1], [-1, 0.55, 0.2], [1, -0.55, 0.2]];
    hoseDefs.forEach(([sd, dx, dz], i) => {
      const bxp = sd * 1.15 + dx;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(2.4 + sd * 0.2 + dx * 0.4, HEAD_BOTTOM + 1.55, -0.3),
        new THREE.Vector3(2.0 + sd * 0.4 + dx * 0.5, HEAD_BOTTOM + 1.1 + dz, 0.1),
        new THREE.Vector3(bxp + 0.5 * (i % 2 ? -1 : 1) * 0.0 + sd * 0.5, HEAD_BOTTOM + 0.85, 0.6 + dz),
        new THREE.Vector3(bxp + sd * 0.1, HEAD_BOTTOM - 0.25, 0.65 + dz * 1.5),
        new THREE.Vector3(bxp + sd * 0.08, BARREL_BOTTOM + 0.35, 0.35 + dz),
      ]);
      const hose = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, i < 2 ? 0.07 : 0.055, 8), hoseMat);
      hose.castShadow = true;
      hose.visible = i < 2;
      this.hoses.push(hose);
      g.add(hose);
    });

    // ---- barrels (fixed) and rods (extend)
    this.barrelMat = new THREE.MeshStandardMaterial({
      color: 0x5b6168,
      metalness: 1,
      roughness: 0.38,
      emissive: 0xff4a00,
      emissiveIntensity: 0,
      roughnessMap: darkSteel.roughnessMap,
    });
    this.rodMat = mats.rodGlow.clone();
    for (const s of [-1, 1]) {
      const x = s * 1.15;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, HEAD_BOTTOM - BARREL_BOTTOM, 32), this.barrelMat);
      barrel.position.set(x, (HEAD_BOTTOM + BARREL_BOTTOM) / 2, 0);
      barrel.castShadow = true;
      this.barrels.push(barrel);
      g.add(barrel);
      // barrel rings
      for (const ry of [BARREL_BOTTOM + 0.06, HEAD_BOTTOM - 0.1, (HEAD_BOTTOM + BARREL_BOTTOM) / 2]) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.455, 0.455, 0.09, 32), steel);
        ring.position.set(x, ry, 0);
        ring.castShadow = true;
        this.rings.push(ring);
        g.add(ring);
      }
      // gland (rod exit)
      const gland = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.38, 0.14, 24), steel);
      gland.position.set(x, BARREL_BOTTOM - 0.06, 0);
      g.add(gland);
      // rod: unit cylinder, scaled in update()
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 1, 28), this.rodMat);
      rod.castShadow = true;
      rod.receiveShadow = true;
      this.rods.push(rod);
      g.add(rod);
      this.vents.push(new THREE.Vector3(x + 0.35, BARREL_BOTTOM + 0.25, 0.3));
    }

    // ---- moving plate assembly
    this.plateMat = steel.clone();
    // a touch darker than the frame steel, so the plate reads as metal under the key light, not a white plank
    this.plateMat.color.setHex(0x80868d);
    this.plateMat.envMapIntensity = 0.7;
    this.plateMat.emissive = new THREE.Color(0xff4a00);
    this.plateMat.emissiveIntensity = 0;
    this.platePlain = this.plateMat.color.clone();
    const t = P.plateThickness;
    this.plateMesh = box(3.6, t, 1.7, this.plateMat, 0, t / 2, 0);
    this.plate.add(this.plateMesh);
    // chamfer-ish dark underside + top cap
    this.plate.add(box(3.3, 0.06, 1.45, paintDark, 0, 0.0, 0));
    this.plate.add(box(3.0, 0.14, 1.3, darkSteel, 0, t + 0.07, 0));
    // hazard strip on the front face
    this.plate.add(box(3.6, 0.13, 0.03, hazard, 0, t * 0.5, 0.865));
    // rod clevises
    for (const s of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.16, 24), darkSteel);
      c.position.set(s * 1.15, t + 0.2, 0);
      c.castShadow = true;
      this.plate.add(c);
    }
    // guide wings + sleeves on the posts
    for (const s of [-1, 1]) {
      this.plate.add(box(1.2, 0.34, 0.7, darkSteel, s * 2.3, t * 0.55 + 0.08, -1.1));
      this.plate.add(box(1.0, 1.15, 1.0, paintOrange, s * POST_X, t * 0.55 + 0.1, POST_Z));
      this.plate.add(box(1.04, 0.1, 1.04, steel, s * POST_X, t * 0.55 + 0.7, POST_Z));
      this.plate.add(box(1.04, 0.1, 1.04, steel, s * POST_X, t * 0.55 - 0.5, POST_Z));
    }
    this.plate.add(this.plateDecor);
    g.add(this.plate);

    // frost over the cylinders (Cooling Fan, late levels)
    this.frostMat = new THREE.MeshBasicMaterial({ map: frostTexture(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.NormalBlending });
    for (const s of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, HEAD_BOTTOM - BARREL_BOTTOM + 0.1, 28, 1, true), this.frostMat);
      f.position.set(s * 1.15, (HEAD_BOTTOM + BARREL_BOTTOM) / 2, 0);
      f.renderOrder = 2;
      this.frost.push(f);
      g.add(f);
    }
    // motion trails behind the plate (Piston Speed)
    this.trailMat = new THREE.MeshBasicMaterial({ map: trailTexture(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xdfe8ff });
    for (const s of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1), this.trailMat);
      t.position.set(s * 1.15, 3, 0.1);
      t.visible = false;
      t.renderOrder = 3;
      this.trails.push(t);
      g.add(t);
    }

    this.fans = new CoolingFans(mats, HEAD_BOTTOM + 0.5);
    this.scanner = new Scanner(mats);
    this.lever = new LeverArm(mats);
    g.add(this.fans.group, this.scanner.group, this.lever.group);
    // the frame and the plate never change shape: draw each as a handful of merged meshes
    mergeStatic(g, [...this.hoses, ...this.barrels, ...this.rings, ...this.rods, ...this.frost, ...this.trails]);
    mergeStatic(this.plate);
    mergeStatic(this.lever.group);
    mergeStatic(this.scanner.group);
    this.fans.mergeHousings();
    this.setPlateY(P.plateUpY);
  }

  // ---------------------------------------------------------------- upgrade visuals
  /** Rebuild whatever each upgrade changes on the press. Cheap; called on load and on purchase. */
  setUpgrades(l: Levels) {
    const prev = this.levels;
    this.levels = { ...l };
    // Hydraulic Force: thicker pistons, more hoses
    this.rodThick = 1 + 0.026 * l.force;
    const bt = 1 + 0.018 * l.force;
    this.barrels.forEach((b) => b.scale.set(bt, 1, bt));
    this.rings.forEach((r) => r.scale.set(bt, 1, bt));
    const hoseN = Math.min(8, 2 + Math.floor(l.force / 3.5));
    this.hoses.forEach((h, i) => (h.visible = i < hoseN));
    // Piston Speed: dull steel rods become chrome
    const c = l.speed / 10;
    this.rodMat.color.setRGB(0.54 + 0.4 * c, 0.56 + 0.4 * c, 0.6 + 0.38 * c);
    this.rodMat.roughness = 0.5 - 0.44 * c;
    this.rodMat.envMapIntensity = 1 + 1.2 * c;
    // Cooling Fan
    this.fans.setLevel(l.cooling);
    const frost = Math.max(0, l.cooling - 8) / 2;
    this.frostMat.opacity = frost * 0.55;
    this.frost.forEach((f) => (f.visible = frost > 0));
    this.barrelMat.color.setRGB(0.36 + 0.3 * frost, 0.38 + 0.34 * frost, 0.41 + 0.4 * frost);
    // Press Plate
    if (!prev || prev.plate !== l.plate) this.buildPlateDecor(Math.floor(l.plate / 2));
    // Value Appraiser + Auto Press
    this.scanner.setLevel(l.appraiser);
    this.lever.setLevel(l.auto);
    this.setPlateY(this.plateY);
  }

  private buildPlateDecor(tier: number) {
    const d = this.plateDecor;
    for (const c of [...d.children]) {
      d.remove(c);
      if ((c as THREE.Mesh).geometry) (c as THREE.Mesh).geometry.dispose();
    }
    const t = P.plateThickness;
    const tungsten = tier >= 3;
    this.plateMat.color.copy(tungsten ? new THREE.Color(0x5a626d) : this.platePlain);
    this.plateMat.metalness = 1;
    this.plateMat.roughness = tungsten ? 0.9 : 1; // multiplies the roughness map
    const ribMat = this.m.paintDark;
    if (tier >= 1) {
      // ridged: ribs on the front face and grooves along the top
      for (let i = 0; i < 13; i++) d.add(box(0.07, t * 0.72, 0.05, ribMat, -1.62 + i * 0.27, t * 0.5, 0.87));
      for (let i = 0; i < 6; i++) d.add(box(3.0, 0.03, 0.05, ribMat, 0, t + 0.15, -0.55 + i * 0.22));
    }
    if (tier >= 2) {
      // spikes under the plate
      const cone = new THREE.ConeGeometry(0.075, 0.26, 8);
      const spikeMat = tungsten ? this.m.darkSteel : this.m.steel;
      const spikes = new THREE.InstancedMesh(cone, spikeMat, 24);
      const mtx = new THREE.Matrix4();
      let n = 0;
      for (let ix = 0; ix < 8; ix++) for (let iz = 0; iz < 3; iz++) {
        mtx.makeRotationX(Math.PI).setPosition(-1.45 + ix * 0.415, -0.12, -0.5 + iz * 0.5);
        spikes.setMatrixAt(n++, mtx);
      }
      spikes.castShadow = true;
      d.add(spikes);
      if (tier >= 4) {
        const gem = new THREE.OctahedronGeometry(0.075, 0);
        gem.scale(1, 1.3, 1);
        const gm = new THREE.MeshStandardMaterial({ color: 0xe6f6ff, emissive: 0x5fb4ff, emissiveIntensity: 1.1, metalness: 0.2, roughness: 0.04 });
        const tips = new THREE.InstancedMesh(gem, gm, 24);
        n = 0;
        for (let ix = 0; ix < 8; ix++) for (let iz = 0; iz < 3; iz++) {
          mtx.makeTranslation(-1.45 + ix * 0.415, -0.27, -0.5 + iz * 0.5);
          tips.setMatrixAt(n++, mtx);
        }
        d.add(tips);
      }
    }
    mergeStatic(d);
  }

  /** Prestige paint job (index into FINISHES). */
  setFinish(i: number) {
    const f = FINISHES[i % FINISHES.length];
    this.paint.color.setHex(f.color);
    this.paint.metalness = f.metalness;
    this.paint.roughness = f.roughness;
  }

  setFx(f: { overdrive: boolean; coolant: boolean; nitro: boolean; goldrush: boolean }) {
    this.fxFlags = f;
  }

  /** Purchase feedback: a quick orange flash over the whole machine. */
  stamp() {
    this.stampT = 1;
  }

  /** Per-frame animation: fans, lever + arm, scanner, trails, and the final glow mix. */
  animate(dt: number, t: number, s: { pressAmount: number; plateVel: number; heat01: number; locked: boolean; auto: boolean; objTop: number; ready: boolean }) {
    const fx = this.fxFlags;
    this.fans.update(dt, s.heat01, fx.coolant);
    this.scanner.update(t, s.ready, s.objTop);
    this.lever.update(dt, t, s.pressAmount, s.locked, s.auto);
    this.stampT = Math.max(0, this.stampT - dt * 2.6);

    // glow: heat is orange, overdrive gold-white, coolant ice
    const pulse = 0.5 + 0.5 * Math.sin(t * 16);
    let fxGlow = 0;
    const col = new THREE.Color(0xff4a00);
    if (fx.overdrive) {
      fxGlow = 0.9 + 0.5 * pulse;
      col.setRGB(1, 0.78, 0.25);
    } else if (fx.coolant) {
      fxGlow = 0.55;
      col.setRGB(0.45, 0.78, 1);
    }
    const stamp = this.stampT;
    if (stamp > 0 && fxGlow === 0) col.setRGB(1, 0.45, 0.1);
    const heatCol = fxGlow > 0 || stamp > 0;
    for (const m of [this.rodMat, this.barrelMat, this.plateMat]) {
      if (heatCol) m.emissive.copy(col);
      else m.emissive.setRGB(1, 0.29, 0);
    }
    this.rodMat.emissiveIntensity = Math.max(this.heatGlow * 1.1, fxGlow, stamp * 0.9);
    this.barrelMat.emissiveIntensity = Math.max(this.heatGlow * 0.5, fxGlow * 0.5, stamp * 0.4);
    this.plateMat.emissiveIntensity = Math.max(this.heatGlow * 0.35, fxGlow * 0.4, stamp * 0.35);

    // trails (Piston Speed levels, or Nitro)
    const lvl = (this.levels?.speed ?? 0) / 10;
    const k = Math.min(1, Math.max(lvl, fx.nitro ? 1 : 0));
    const v = s.plateVel;
    const show = k > 0 && Math.abs(v) > 3.2;
    const len = Math.min(2.6, Math.abs(v) * 0.11 * (0.35 + k));
    this.trailMat.opacity = show ? Math.min(0.55, (Math.abs(v) - 3) * 0.08) * (0.4 + 0.6 * k) : 0;
    this.trails.forEach((tr, i) => {
      tr.visible = show;
      if (!show) return;
      tr.scale.set(1 + (this.rodThick - 1) * 0.5, len, 1);
      const top = this.plateY + P.plateThickness + 0.12;
      tr.position.set(i === 0 ? -1.15 : 1.15, v < 0 ? top + len / 2 : this.plateY - len / 2, 0.12);
      tr.rotation.z = v < 0 ? 0 : Math.PI;
    });
  }


  setPlateY(y: number) {
    this.plateY = y;
    this.plate.position.y = y;
    const top = y + P.plateThickness + 0.12;
    const len = Math.max(0.05, BARREL_BOTTOM - top);
    for (let i = 0; i < this.rods.length; i++) {
      const s = i === 0 ? -1 : 1;
      this.rods[i].scale.set(this.rodThick, len, this.rodThick);
      this.rods[i].position.set(s * 1.15, top + len / 2, 0);
    }
  }

  get plateWorldY() {
    return this.plateY;
  }

  /** heat01 in 0..1; locked flashes the lamp red. */
  setHeat(heat01: number, locked: boolean, time: number) {
    const glow = Math.pow(Math.max(0, (heat01 - 0.25) / 0.75), 1.5);
    this.heatGlow = glow;
    if (locked) {
      const f = 0.5 + 0.5 * Math.sin(time * 14);
      this.lampMat.emissive.setRGB(1, 0.08, 0.04);
      this.lampMat.emissiveIntensity = 0.4 + 2.4 * f;
    } else if (heat01 > 0.55) {
      this.lampMat.emissive.setRGB(1, 0.5, 0.05);
      this.lampMat.emissiveIntensity = 1.6;
    } else {
      this.lampMat.emissive.setRGB(0.15, 1, 0.5);
      this.lampMat.emissiveIntensity = 1.1;
    }
  }
}
