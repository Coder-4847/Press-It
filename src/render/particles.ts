import * as THREE from 'three';
import { CONFIG } from '../config';

export interface EmitOpts {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  life?: number;
  size0?: number; size1?: number;
  c0?: [number, number, number, number];
  c1?: [number, number, number, number];
  gravity?: number;
  drag?: number;
}

const VERT = /* glsl */ `
attribute float aSize;
attribute vec4 aColor;
varying vec4 vColor;
uniform float uScale;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(0.0, aSize * uScale / -mv.z);
  vColor = aColor;
}`;

const FRAG = /* glsl */ `
varying vec4 vColor;
uniform float uSoft;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float a = mix(1.0 - smoothstep(0.82, 1.0, d), pow(1.0 - d, 1.6), uSoft);
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
}`;

/** Pooled point-sprite particles: smoke/steam (soft), sparks (additive), droplets (hard). */
export class ParticleSystem {
  points: THREE.Points;
  private n: number;
  private pos: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private s0: Float32Array;
  private s1: Float32Array;
  private c0: Float32Array;
  private c1: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private head = 0;
  private mat: THREE.ShaderMaterial;
  alive = 0;

  constructor(cap: number, opts: { additive?: boolean; soft?: number } = {}) {
    this.n = cap;
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 4);
    this.size = new Float32Array(cap);
    this.vel = new Float32Array(cap * 3);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap).fill(1);
    this.s0 = new Float32Array(cap);
    this.s1 = new Float32Array(cap);
    this.c0 = new Float32Array(cap * 4);
    this.c1 = new Float32Array(cap * 4);
    this.grav = new Float32Array(cap);
    this.drag = new Float32Array(cap);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uScale: { value: 600 }, uSoft: { value: opts.soft ?? 1 } },
      transparent: true,
      depthWrite: false,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = opts.additive ? 4 : 3;
  }

  setScale(s: number) {
    this.mat.uniforms.uScale.value = s;
  }

  emit(o: EmitOpts) {
    const i = this.head;
    this.head = (this.head + 1) % this.n;
    if (this.life[i] <= 0) this.alive++;
    const i3 = i * 3;
    const i4 = i * 4;
    this.pos[i3] = o.x; this.pos[i3 + 1] = o.y; this.pos[i3 + 2] = o.z;
    this.vel[i3] = o.vx ?? 0; this.vel[i3 + 1] = o.vy ?? 0; this.vel[i3 + 2] = o.vz ?? 0;
    this.life[i] = this.maxLife[i] = o.life ?? 1;
    this.s0[i] = o.size0 ?? 0.2;
    this.s1[i] = o.size1 ?? o.size0 ?? 0.2;
    const a = o.c0 ?? [1, 1, 1, 1];
    const b = o.c1 ?? [a[0], a[1], a[2], 0];
    for (let k = 0; k < 4; k++) {
      this.c0[i4 + k] = a[k];
      this.c1[i4 + k] = b[k];
    }
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
  }

  /** `ground(x,y,z)` returns true to kill the particle (e.g. hit the belt); it may spawn stains. */
  update(dt: number, ground?: (x: number, y: number, z: number, i: number) => boolean) {
    let alive = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.size[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.size[i] = 0;
        this.col[i * 4 + 3] = 0;
        continue;
      }
      alive++;
      const i3 = i * 3;
      const i4 = i * 4;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= k;
      this.vel[i3 + 1] = this.vel[i3 + 1] * k + this.grav[i] * dt;
      this.vel[i3 + 2] *= k;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (ground && ground(this.pos[i3], this.pos[i3 + 1], this.pos[i3 + 2], i)) {
        this.life[i] = 0;
        this.size[i] = 0;
        continue;
      }
      const t = 1 - this.life[i] / this.maxLife[i];
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      for (let c = 0; c < 4; c++) this.col[i4 + c] = this.c0[i4 + c] + (this.c1[i4 + c] - this.c0[i4 + c]) * t;
    }
    this.alive = alive;
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
  }

  getColor(i: number): [number, number, number] {
    return [this.c0[i * 4], this.c0[i * 4 + 1], this.c0[i * 4 + 2]];
  }

  dispose() {
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}

/** Flat splats on the belt (juice, soda) that ride the conveyor and fade. */
export class Stains {
  mesh: THREE.InstancedMesh;
  private n: number;
  private x: Float32Array;
  private z: Float32Array;
  private age: Float32Array;
  private sz: Float32Array;
  private head = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private col = new THREE.Color();

  constructor(cap = 90) {
    this.n = cap;
    this.x = new Float32Array(cap);
    this.z = new Float32Array(cap);
    this.age = new Float32Array(cap).fill(-1);
    this.sz = new Float32Array(cap);
    const geo = new THREE.CircleGeometry(0.5, 14);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.18, metalness: 0, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < cap; i++) {
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, this.col.set(0));
    }
  }

  add(x: number, z: number, size: number, r: number, g: number, b: number) {
    const i = this.head;
    this.head = (this.head + 1) % this.n;
    this.x[i] = x;
    this.z[i] = z;
    this.age[i] = 0;
    this.sz[i] = size;
    this.mesh.setColorAt(i, this.col.setRGB(r, g, b));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number, beltVel: number) {
    const W = CONFIG.world;
    for (let i = 0; i < this.n; i++) {
      if (this.age[i] < 0) continue;
      this.age[i] += dt;
      this.x[i] += beltVel * dt;
      const a = this.age[i];
      const fadeIn = Math.min(1, a / 0.12);
      const fadeOut = 1 - Math.min(1, Math.max(0, (a - 7) / 3));
      const sc = this.sz[i] * (0.6 + 0.4 * fadeIn) * fadeOut;
      if (a > 10 || this.x[i] > W.beltEndX + 0.2 || sc <= 0.001) {
        this.age[i] = -1;
        this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
        continue;
      }
      this.p.set(this.x[i], 0.012 + i * 0.00005, this.z[i]);
      this.s.set(sc, sc * (0.8 + 0.3 * ((i * 7) % 5) / 5), 1);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
