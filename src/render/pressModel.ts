import * as THREE from 'three';
import { CONFIG } from '../config';
import type { Mats } from './materials';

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

/** The hydraulic press. Phase 2 adds upgrade-driven visual variants on top of this base. */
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

  constructor(mats: Mats) {
    const g = this.group;
    const { darkSteel, steel, paintOrange, paintDark, hazard, chrome } = mats;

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
    for (const s of [-1, 1]) {
      const bx = s * 1.15;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(2.4 + s * 0.2, HEAD_BOTTOM + 1.55, -0.3),
        new THREE.Vector3(2.0 + s * 0.4, HEAD_BOTTOM + 1.1, 0.1),
        new THREE.Vector3(bx + 0.5, HEAD_BOTTOM + 0.85, 0.6),
        new THREE.Vector3(bx + 0.1, HEAD_BOTTOM - 0.25, 0.65),
        new THREE.Vector3(bx + 0.08, BARREL_BOTTOM + 0.35, 0.35),
      ]);
      const hose = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.07, 8), hoseMat);
      hose.castShadow = true;
      g.add(hose);
    }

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
      g.add(barrel);
      // barrel rings
      for (const ry of [BARREL_BOTTOM + 0.06, HEAD_BOTTOM - 0.1, (HEAD_BOTTOM + BARREL_BOTTOM) / 2]) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.455, 0.455, 0.09, 32), steel);
        ring.position.set(x, ry, 0);
        ring.castShadow = true;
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
    this.plateMat.emissive = new THREE.Color(0xff4a00);
    this.plateMat.emissiveIntensity = 0;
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
    g.add(this.plate);
    this.setPlateY(P.plateUpY);
  }

  setPlateY(y: number) {
    this.plateY = y;
    this.plate.position.y = y;
    const top = y + P.plateThickness + 0.12;
    const len = Math.max(0.05, BARREL_BOTTOM - top);
    for (let i = 0; i < this.rods.length; i++) {
      const s = i === 0 ? -1 : 1;
      this.rods[i].scale.set(1, len, 1);
      this.rods[i].position.set(s * 1.15, top + len / 2, 0);
    }
  }

  get plateWorldY() {
    return this.plateY;
  }

  /** heat01 in 0..1; locked flashes the lamp red. */
  setHeat(heat01: number, locked: boolean, time: number) {
    const glow = Math.pow(Math.max(0, (heat01 - 0.25) / 0.75), 1.5);
    this.rodMat.emissiveIntensity = glow * 1.1;
    this.barrelMat.emissiveIntensity = glow * 0.5;
    this.plateMat.emissiveIntensity = glow * 0.35;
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
