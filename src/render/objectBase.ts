import * as THREE from 'three';
import type { ObjectDef } from '../config';
import { Deformable, type DeformFn } from './deformable';

export const sstep = THREE.MathUtils.smoothstep;

export interface CrushObject {
  group: THREE.Group;
  def: ObjectDef;
  /** Apply damage (0..1), current height ratio, time and press strain. */
  update(d: number, s: number, t: number, strain: number): void;
  /** Swap every material for gold (Golden Object powerup). */
  makeGolden(): void;
  dispose(): void;
}

// ---------------------------------------------------------------- shared base
export class Base implements CrushObject {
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

  /** Replace all materials with polished gold; the original materials are disposed. */
  makeGolden() {
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc233, metalness: 1, roughness: 0.2, emissive: 0x6a3d00, emissiveIntensity: 0.35 });
    for (const p of this.def_.parts) {
      const m = p.mesh.material;
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else m.dispose();
      p.mesh.material = gold;
    }
  }

  dispose() {
    this.def_.dispose();
  }
}

