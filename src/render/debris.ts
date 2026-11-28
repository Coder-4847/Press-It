import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config';
import { rng } from './materials';

const W = CONFIG.world;
const D = CONFIG.debris;

export type DebrisKind = 'shard' | 'plastic' | 'melon' | 'seed' | 'gear' | 'spring' | 'glass' | 'dome' | 'chunk' | 'ceramic' | 'coin' | 'bolt' | 'bill';

interface KindDef {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  /** extents of the geometry along local axes (unit scale) */
  ext: [number, number, number];
  /** light things (paper) fall slowly and flutter */
  float?: boolean;
}

function jitterIco(detail: number, amount: number, seed: number) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(0.5, detail);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  const r = rng(seed);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + (r() - 0.5) * amount;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

function shardGeo(seed: number) {
  const r = rng(seed);
  const sh = new THREE.Shape();
  const n = 5;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (r() - 0.5) * 0.5;
    const rad = 0.28 + r() * 0.24;
    const x = Math.cos(a) * rad;
    const y = Math.sin(a) * rad * (0.7 + r() * 0.3);
    if (i === 0) sh.moveTo(x, y);
    else sh.lineTo(x, y);
  }
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: false });
  g.translate(0, 0, -0.04);
  return g;
}

function melonGeo() {
  const g = jitterIco(1, 0.35, 5);
  g.scale(1, 0.62, 0.85);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  const col = new Float32Array(n.count * 3);
  const flesh = new THREE.Color(0.55, 0.012, 0.03);
  const rind = new THREE.Color(0.04, 0.17, 0.035);
  const pith = new THREE.Color(0.7, 0.72, 0.55);
  const c = new THREE.Color();
  for (let i = 0; i < n.count; i++) {
    const t = THREE.MathUtils.smoothstep(n.getY(i), 0.15, 0.6);
    c.copy(flesh).lerp(rind, t);
    const p = Math.exp(-(((t - 0.42) / 0.14) ** 2));
    c.lerp(pith, p * 0.8);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function gearGeo() {
  const teeth = 10;
  const sh = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const da = (Math.PI * 2) / teeth;
    const pts: [number, number][] = [
      [0.4, a0], [0.4, a0 + da * 0.2], [0.5, a0 + da * 0.3], [0.5, a0 + da * 0.55], [0.4, a0 + da * 0.65],
    ];
    for (const [rad, a] of pts) {
      const x = Math.cos(a) * rad;
      const y = Math.sin(a) * rad;
      if (i === 0 && rad === 0.4 && a === a0) sh.moveTo(x, y);
      else sh.lineTo(x, y);
    }
  }
  sh.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.12, 0, Math.PI * 2, true);
  sh.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: false, curveSegments: 8 });
  g.translate(0, 0, -0.05);
  return g;
}

function springGeo() {
  const pts: THREE.Vector3[] = [];
  const coils = 6;
  for (let i = 0; i <= coils * 12; i++) {
    const t = i / (coils * 12);
    const a = t * coils * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * 0.15, (t - 0.5) * 0.8, Math.sin(a) * 0.15));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), coils * 14, 0.028, 6);
}

function boltGeo() {
  const head = new THREE.CylinderGeometry(0.3, 0.3, 0.22, 6);
  head.translate(0, 0.39, 0);
  const shank = new THREE.CylinderGeometry(0.14, 0.14, 0.8, 8);
  return mergeGeometries([head, shank])!;
}

function domeGeo() {
  const g = new THREE.SphereGeometry(0.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  return g;
}

interface Pool {
  kind: DebrisKind;
  def: KindDef;
  mesh: THREE.InstancedMesh;
  cap: number;
  head: number;
  state: Uint8Array; // 0 free, 1 active, 2 resting
  loc: Uint8Array; // 0 air, 1 belt, 2 bin, 3 floor
  p: Float32Array;
  v: Float32Array;
  q: Float32Array;
  w: Float32Array;
  s: Float32Array;
  rad: Float32Array;
  rest: Float32Array;
  die: Float32Array; // >0 while shrinking away
  restT: Float32Array;
  thin: Int8Array; // local axis index to align with the ground, or -1
  dirty: boolean;
}

export interface DebrisHooks {
  /** called when a piece hits something hard: kind, speed, world x */
  onHit?: (kind: DebrisKind, speed: number, x: number) => void;
}

export class DebrisField {
  group = new THREE.Group();
  hooks: DebrisHooks = {};
  binCount = 0;
  private pools = new Map<DebrisKind, Pool>();
  private m = new THREE.Matrix4();
  private qa = new THREE.Quaternion();
  private qb = new THREE.Quaternion();
  private v3 = new THREE.Vector3();
  private v3b = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private col = new THREE.Color();
  private binEmptying = false;

  constructor() {
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.9, roughness: 0.34, side: THREE.DoubleSide });
    const defs: Record<DebrisKind, KindDef> = {
      shard: { geo: shardGeo(3), mat: metalMat, ext: [0.8, 0.7, 0.08] },
      plastic: { geo: jitterIco(1, 0.3, 9), mat: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.38, clearcoat: 0.5 }), ext: [1, 1, 1] },
      melon: { geo: melonGeo(), mat: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.28 }), ext: [1, 0.62, 0.85] },
      seed: { geo: new THREE.SphereGeometry(0.5, 8, 6), mat: new THREE.MeshStandardMaterial({ color: 0x0c0a08, roughness: 0.3 }), ext: [1, 1, 1] },
      gear: { geo: gearGeo(), mat: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.46 }), ext: [1, 1, 0.1] },
      spring: { geo: springGeo(), mat: new THREE.MeshStandardMaterial({ color: 0xb9bdc3, metalness: 1, roughness: 0.38 }), ext: [0.36, 0.8, 0.36] },
      glass: {
        geo: shardGeo(17),
        mat: new THREE.MeshPhysicalMaterial({ color: 0xdfeaf2, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.55, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }),
        ext: [0.8, 0.7, 0.08],
      },
      chunk: { geo: jitterIco(1, 0.75, 13), mat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.35 }), ext: [1, 1, 1] },
      ceramic: { geo: shardGeo(23), mat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.22, metalness: 0, side: THREE.DoubleSide }), ext: [0.8, 0.7, 0.08] },
      coin: { geo: new THREE.CylinderGeometry(0.5, 0.5, 0.1, 22), mat: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.28 }), ext: [1, 0.2, 1] },
      bolt: { geo: boltGeo(), mat: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.3 }), ext: [0.6, 1, 0.6] },
      bill: { geo: new THREE.BoxGeometry(1, 0.46, 0.012), mat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide }), ext: [1, 0.46, 0.012], float: true },
      dome: { geo: domeGeo(), mat: new THREE.MeshStandardMaterial({ color: 0xcfd3d8, metalness: 1, roughness: 0.3, side: THREE.DoubleSide }), ext: [1, 0.5, 1] },
    };
    for (const kind of Object.keys(defs) as DebrisKind[]) {
      const cap = D.caps[kind];
      const def = defs[kind];
      const mesh = new THREE.InstancedMesh(def.geo, def.mat, cap);
      mesh.castShadow = kind !== 'glass';
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < cap; i++) {
        mesh.setMatrixAt(i, zero);
        mesh.setColorAt(i, this.col.set(0xffffff));
      }
      this.pools.set(kind, {
        kind, def, mesh, cap, head: 0, dirty: true,
        state: new Uint8Array(cap), loc: new Uint8Array(cap),
        p: new Float32Array(cap * 3), v: new Float32Array(cap * 3), q: new Float32Array(cap * 4), w: new Float32Array(cap * 3),
        s: new Float32Array(cap * 3), rad: new Float32Array(cap), rest: new Float32Array(cap),
        die: new Float32Array(cap), restT: new Float32Array(cap), thin: new Int8Array(cap).fill(-1),
      });
      this.group.add(mesh);
    }
  }

  private fillValue = 0;
  /** The sim owns bin progress; the debris field only needs it to know how high the pile is. */
  setFill(f: number) {
    this.fillValue = Math.min(1, Math.max(0, f));
  }
  get fill() {
    return this.fillValue;
  }

  spawn(
    kind: DebrisKind,
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    size: number,
    color: THREE.ColorRepresentation = 0xffffff,
    ax = 1, ay = 1, az = 1,
    spin = 9,
  ) {
    const P = this.pools.get(kind)!;
    const i = P.head;
    P.head = (P.head + 1) % P.cap;
    if (P.state[i] === 2 && P.loc[i] === 2) this.binCount = Math.max(0, this.binCount - 1);
    P.state[i] = 1;
    P.loc[i] = 0;
    P.die[i] = 0;
    P.restT[i] = 0;
    const i3 = i * 3;
    P.p[i3] = x; P.p[i3 + 1] = y; P.p[i3 + 2] = z;
    P.v[i3] = vx; P.v[i3 + 1] = vy; P.v[i3 + 2] = vz;
    this.qa.setFromEuler(new THREE.Euler(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28));
    P.q[i * 4] = this.qa.x; P.q[i * 4 + 1] = this.qa.y; P.q[i * 4 + 2] = this.qa.z; P.q[i * 4 + 3] = this.qa.w;
    P.w[i3] = (Math.random() - 0.5) * spin; P.w[i3 + 1] = (Math.random() - 0.5) * spin; P.w[i3 + 2] = (Math.random() - 0.5) * spin;
    const sx = size * ax, sy = size * ay, sz = size * az;
    P.s[i3] = sx; P.s[i3 + 1] = sy; P.s[i3 + 2] = sz;
    const e = P.def.ext;
    const ex = e[0] * sx, ey = e[1] * sy, ez = e[2] * sz;
    const mn = Math.min(ex, ey, ez);
    const mx = Math.max(ex, ey, ez);
    P.rad[i] = Math.max(0.012, 0.5 * mn);
    P.thin[i] = mn < mx * 0.6 ? (mn === ex ? 0 : mn === ey ? 1 : 2) : -1;
    P.rest[i] = Math.random();
    P.mesh.setColorAt(i, this.col.set(color));
    if (P.mesh.instanceColor) P.mesh.instanceColor.needsUpdate = true;
    P.dirty = true;
  }

  /** Bin emptied: shrink everything that sits in it. */
  emptyBin() {
    this.binEmptying = true;
    for (const P of this.pools.values()) {
      for (let i = 0; i < P.cap; i++) if (P.state[i] === 2 && P.loc[i] === 2) P.die[i] = 0.9 + Math.random() * 0.3;
    }
    this.binCount = 0;
  }

  private moundHeight(x: number, z: number, i: number, P: Pool) {
    const fill = this.fill;
    const nx = (x - W.binX) / (W.binHalfW * 0.9);
    const nz = z / (W.binHalfD * 0.88);
    const r2 = nx * nx + nz * nz;
    if (r2 >= 1) return W.binFloorY;
    return W.binFloorY + fill * 1.0 * Math.sqrt(1 - r2) * 0.92 + P.rest[i] * 0.05;
  }

  update(dt: number, beltVel: number) {
    const g = W.gravity;
    const binMin = W.binX - W.binHalfW + 0.12;
    const binMax = W.binX + W.binHalfW - 0.12;
    const zLim = W.beltHalfWidth - 0.06;
    for (const P of this.pools.values()) {
      let dirty = P.dirty;
      let alive = 0;
      for (let i = 0; i < P.cap; i++) {
        const st = P.state[i];
        if (st === 0) continue;
        alive++;
        const i3 = i * 3;
        const i4 = i * 4;

        // shrink-away
        if (P.die[i] > 0) {
          P.die[i] -= dt;
          if (P.die[i] <= 0) {
            P.state[i] = 0;
            P.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
            dirty = true;
            continue;
          }
          this.writeMatrix(P, i, Math.min(1, P.die[i] / 0.5));
          dirty = true;
          if (st === 2) continue;
        }

        if (st === 2) {
          // resting: belt-riders get carried along
          if (P.loc[i] === 1 && beltVel > 0.05) {
            P.p[i3] += beltVel * dt;
            if (P.p[i3] > W.beltEndX + 0.05) {
              P.state[i] = 1;
              P.loc[i] = 0;
              P.v[i3] = beltVel;
            }
            this.writeMatrix(P, i);
            dirty = true;
          } else if (P.loc[i] === 3) {
            P.restT[i] += dt;
            if (P.restT[i] > 4 && P.die[i] <= 0) P.die[i] = 0.8;
          }
          continue;
        }

        // ---- active
        if (P.def.float) {
          P.v[i3 + 1] += g * 0.28 * dt;
          const k = Math.exp(-2.4 * dt);
          P.v[i3] *= k; P.v[i3 + 1] *= k; P.v[i3 + 2] *= k;
          P.w[i3] += (Math.random() - 0.5) * 18 * dt;
        } else P.v[i3 + 1] += g * dt;
        P.p[i3] += P.v[i3] * dt;
        P.p[i3 + 1] += P.v[i3 + 1] * dt;
        P.p[i3 + 2] += P.v[i3 + 2] * dt;
        // spin
        const wx = P.w[i3], wy = P.w[i3 + 1], wz = P.w[i3 + 2];
        this.qa.set(P.q[i4], P.q[i4 + 1], P.q[i4 + 2], P.q[i4 + 3]);
        this.qb.set(wx * dt * 0.5, wy * dt * 0.5, wz * dt * 0.5, 0).multiply(this.qa);
        this.qa.set(this.qa.x + this.qb.x, this.qa.y + this.qb.y, this.qa.z + this.qb.z, this.qa.w + this.qb.w).normalize();

        let x = P.p[i3];
        let y = P.p[i3 + 1];
        let z = P.p[i3 + 2];
        const r = P.rad[i];
        // lateral limits (belt guards)
        if (z > zLim) { z = zLim; P.v[i3 + 2] = -Math.abs(P.v[i3 + 2]) * 0.4; }
        if (z < -zLim) { z = -zLim; P.v[i3 + 2] = Math.abs(P.v[i3 + 2]) * 0.4; }
        if (x < W.beltMinX + 0.3) { x = W.beltMinX + 0.3; P.v[i3] = Math.abs(P.v[i3]) * 0.4; }

        // ground selection
        let gy: number;
        let loc: number;
        const overBelt = x < W.beltEndX && y > -0.25;
        const inBin = x > W.binX - W.binHalfW && x < W.binX + W.binHalfW;
        if (overBelt) {
          gy = W.beltTopY;
          loc = 1;
        } else if (inBin) {
          // inside the bin walls
          if (y < W.binRimY + 0.1) {
            if (x < binMin) { x = binMin; P.v[i3] = Math.abs(P.v[i3]) * 0.35; }
            if (x > binMax) { x = binMax; P.v[i3] = -Math.abs(P.v[i3]) * 0.35; }
            if (z > W.binHalfD - 0.15) { z = W.binHalfD - 0.15; P.v[i3 + 2] = -Math.abs(P.v[i3 + 2]) * 0.35; }
            if (z < -W.binHalfD + 0.15) { z = -W.binHalfD + 0.15; P.v[i3 + 2] = Math.abs(P.v[i3 + 2]) * 0.35; }
          }
          gy = this.moundHeight(x, z, i, P);
          loc = 2;
        } else {
          gy = W.floorY;
          loc = 3;
        }

        let grounded = false;
        if (y - r < gy && P.v[i3 + 1] <= 0) {
          y = gy + r;
          const impact = -P.v[i3 + 1];
          if (impact > 2.2) {
            P.v[i3 + 1] = impact * D.restitution;
            P.v[i3] *= D.friction;
            P.v[i3 + 2] *= D.friction;
            P.w[i3] *= 0.7; P.w[i3 + 1] *= 0.7; P.w[i3 + 2] *= 0.7;
            this.hooks.onHit?.(P.kind, impact, x);
          } else {
            P.v[i3 + 1] = 0;
            P.v[i3] *= 1 - Math.min(1, 7 * dt);
            P.v[i3 + 2] *= 1 - Math.min(1, 7 * dt);
            P.w[i3] *= 1 - Math.min(1, 9 * dt);
            P.w[i3 + 1] *= 1 - Math.min(1, 9 * dt);
            P.w[i3 + 2] *= 1 - Math.min(1, 9 * dt);
            grounded = true;
          }
        }
        P.p[i3] = x; P.p[i3 + 1] = y; P.p[i3 + 2] = z;
        P.q[i4] = this.qa.x; P.q[i4 + 1] = this.qa.y; P.q[i4 + 2] = this.qa.z; P.q[i4 + 3] = this.qa.w;

        if (grounded) {
          if (loc === 1 && beltVel > 0.05) P.v[i3] += (beltVel - P.v[i3]) * Math.min(1, 9 * dt);
          // lay flat
          if (P.thin[i] >= 0) this.alignFlat(P, i, Math.min(1, 14 * dt));
          const sp = Math.hypot(P.v[i3], P.v[i3 + 2]);
          const spin = Math.hypot(P.w[i3], P.w[i3 + 1], P.w[i3 + 2]);
          const carried = loc === 1 && beltVel > 0.05;
          if (!carried && sp < D.sleepSpeed && spin < 1.2) {
            P.state[i] = 2;
            P.loc[i] = loc;
            P.v[i3] = P.v[i3 + 1] = P.v[i3 + 2] = 0;
            if (loc === 2) {
              this.binCount++;

            }
          }
        }
        // fell far below: recycle
        if (y < W.floorY - 3) {
          P.state[i] = 0;
          P.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
        } else this.writeMatrix(P, i);
        dirty = true;
      }
      if (dirty) {
        P.mesh.instanceMatrix.needsUpdate = true;
        P.dirty = false;
      }
      // empty pools cost a draw call (and a shadow pass) for nothing
      P.mesh.visible = alive > 0;
    }
    if (this.binEmptying) {
      let any = false;
      for (const P of this.pools.values()) for (let i = 0; i < P.cap; i++) if (P.die[i] > 0 && P.state[i] === 2) any = true;
      if (!any) this.binEmptying = false;
    }
  }

  private alignFlat(P: Pool, i: number, t: number) {
    const axis = P.thin[i];
    this.qa.set(P.q[i * 4], P.q[i * 4 + 1], P.q[i * 4 + 2], P.q[i * 4 + 3]);
    this.v3.set(axis === 0 ? 1 : 0, axis === 1 ? 1 : 0, axis === 2 ? 1 : 0).applyQuaternion(this.qa);
    const up = this.v3.y >= 0 ? 1 : -1;
    this.v3b.set(0, up, 0);
    this.qb.setFromUnitVectors(this.v3.normalize(), this.v3b);
    // slerp from identity to the correction
    this.qb.slerp(new THREE.Quaternion(), 1 - t);
    this.qa.premultiply(this.qb).normalize();
    P.q[i * 4] = this.qa.x; P.q[i * 4 + 1] = this.qa.y; P.q[i * 4 + 2] = this.qa.z; P.q[i * 4 + 3] = this.qa.w;
  }

  private writeMatrix(P: Pool, i: number, shrink = 1) {
    const i3 = i * 3;
    this.v3.set(P.p[i3], P.p[i3 + 1], P.p[i3 + 2]);
    this.qa.set(P.q[i * 4], P.q[i * 4 + 1], P.q[i * 4 + 2], P.q[i * 4 + 3]);
    this.sc.set(P.s[i3] * shrink, P.s[i3 + 1] * shrink, P.s[i3 + 2] * shrink);
    this.m.compose(this.v3, this.qa, this.sc);
    P.mesh.setMatrixAt(i, this.m);
  }

  get activeCount() {
    let n = 0;
    for (const P of this.pools.values()) for (let i = 0; i < P.cap; i++) if (P.state[i] === 1) n++;
    return n;
  }

  dispose() {
    for (const P of this.pools.values()) {
      P.mesh.geometry.dispose();
      (P.mesh.material as THREE.Material).dispose();
      P.mesh.dispose();
    }
  }
}
