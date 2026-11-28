import * as THREE from 'three';
import { canvasTex } from './materials';
import type { Mats } from './materials';

let label: THREE.Texture | null = null;

/** The Cash Crate powerup: drops onto the belt, pops its lid and showers bills. */
export class CashCrate {
  group = new THREE.Group();
  private lid: THREE.Mesh;
  private body: THREE.Mesh;
  private vy = 0;
  private t = 0;
  private state: 'fall' | 'rest' | 'open' | 'done' = 'fall';
  private lidV = new THREE.Vector3();
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];

  constructor(private shared: Mats, x: number) {
    label ??= canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#d9500e';
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,0.18)';
      for (let i = 0; i < 6; i++) g.fillRect(0, i * 44 + 8, w, 3);
      g.fillStyle = '#17120c';
      g.font = '800 92px "Barlow Condensed", Arial Narrow, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('CASH', w / 2, h / 2 + 4);
      g.strokeStyle = '#17120c';
      g.lineWidth = 8;
      g.strokeRect(10, 10, w - 20, h - 20);
    }, { srgb: true });
    const paint = new THREE.MeshStandardMaterial({ map: label, roughness: 0.5, metalness: 0.3 });
    this.mats.push(paint);
    const bg = new THREE.BoxGeometry(1.1, 0.8, 1.1);
    this.geos.push(bg);
    this.body = new THREE.Mesh(bg, paint);
    this.body.position.y = 0.4;
    this.body.castShadow = true;
    const lg = new THREE.BoxGeometry(1.16, 0.12, 1.16);
    this.geos.push(lg);
    this.lid = new THREE.Mesh(lg, shared.darkSteel);
    this.lid.position.y = 0.86;
    this.lid.castShadow = true;
    this.group.add(this.body, this.lid);
    // steel straps
    for (const s of [-0.34, 0.34]) {
      const sg = new THREE.BoxGeometry(0.1, 0.84, 1.14);
      this.geos.push(sg);
      const strap = new THREE.Mesh(sg, shared.darkSteel);
      strap.position.set(s, 0.4, 0);
      this.group.add(strap);
    }
    this.group.position.set(x, 6.5, 0);
    this.group.rotation.y = (Math.random() - 0.5) * 0.5;
  }

  /** Returns an event string when something happens this frame. */
  update(dt: number): 'landed' | 'opened' | 'done' | null {
    this.t += dt;
    if (this.state === 'fall') {
      this.vy -= 30 * dt;
      this.group.position.y += this.vy * dt;
      this.group.rotation.z = Math.sin(this.t * 6) * 0.05;
      if (this.group.position.y <= 0.004) {
        this.group.position.y = 0.004;
        this.group.rotation.z = 0;
        this.state = 'rest';
        this.t = 0;
        return 'landed';
      }
    } else if (this.state === 'rest') {
      const k = Math.sin(this.t * 60) * Math.max(0, 0.25 - this.t) * 0.08;
      this.group.position.x += k * dt * 20;
      if (this.t > 0.38) {
        this.state = 'open';
        this.t = 0;
        this.lidV.set(1.2, 7, -1.5);
        return 'opened';
      }
    } else if (this.state === 'open') {
      this.lid.position.addScaledVector(this.lidV, dt);
      this.lidV.y -= 26 * dt;
      this.lid.rotation.x += dt * 7;
      this.lid.rotation.z += dt * 3;
      const s = Math.max(0, 1 - Math.max(0, this.t - 0.6) / 0.45);
      this.body.scale.setScalar(s);
      this.group.children.forEach((c) => c !== this.lid && c !== this.body && c.scale.setScalar(s));
      if (this.t > 1.1) {
        this.state = 'done';
        return 'done';
      }
    }
    return null;
  }

  /** World position of the crate's middle, for screen projection. */
  get center(): THREE.Vector3 {
    return this.group.position.clone().add(new THREE.Vector3(0, 0.6, 0));
  }

  dispose() {
    this.geos.forEach((g) => g.dispose());
    this.mats.forEach((m) => m.dispose());
    void this.shared;
  }
}
