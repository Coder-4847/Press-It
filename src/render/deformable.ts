import * as THREE from 'three';

export interface DeformCtx {
  /** damage fraction 0..1 */
  d: number;
  /** current height / original height */
  s: number;
  /** seconds */
  t: number;
  /** strain 0..1 (how hard the plate is pushing right now) */
  strain: number;
}

export type DeformFn = (x: number, y: number, z: number, out: THREE.Vector3, ctx: DeformCtx, tag: string) => void;

interface Part {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  base: Float32Array;
  canon: Uint32Array;
  tag: string;
  accum: Float32Array;
}

/**
 * Meshes whose vertices are re-written every time damage changes. Geometry must already be in
 * the object's local frame (identity mesh transform). Each part gets an `aBase` attribute with the
 * undeformed position so shaders can paint procedural patterns that stay glued to the surface.
 */
export class Deformable {
  parts: Part[] = [];
  private tmp = new THREE.Vector3();

  add(mesh: THREE.Mesh, tag = 'body'): THREE.Mesh {
    mesh.updateMatrix();
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrix);
    mesh.geometry = geo;
    mesh.position.set(0, 0, 0);
    mesh.rotation.set(0, 0, 0);
    mesh.scale.set(1, 1, 1);
    mesh.updateMatrix();
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const base = new Float32Array(pos.array as ArrayLike<number>);
    geo.setAttribute('aBase', new THREE.BufferAttribute(base.slice(), 3));

    // canonical vertex per spatial position, so duplicated seam vertices share normals
    const map = new Map<string, number>();
    const canon = new Uint32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const k = `${Math.round(base[i * 3] * 1000)},${Math.round(base[i * 3 + 1] * 1000)},${Math.round(base[i * 3 + 2] * 1000)}`;
      const c = map.get(k);
      if (c === undefined) {
        map.set(k, i);
        canon[i] = i;
      } else canon[i] = c;
    }
    this.parts.push({ mesh, geo, base, canon, tag, accum: new Float32Array(pos.count * 3) });
    return mesh;
  }

  apply(fn: DeformFn, ctx: DeformCtx) {
    const v = this.tmp;
    for (const p of this.parts) {
      const pos = p.geo.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const b = p.base;
      for (let i = 0; i < pos.count; i++) {
        const i3 = i * 3;
        fn(b[i3], b[i3 + 1], b[i3 + 2], v.set(0, 0, 0), ctx, p.tag);
        arr[i3] = v.x;
        arr[i3 + 1] = v.y;
        arr[i3 + 2] = v.z;
      }
      pos.needsUpdate = true;
      p.geo.computeVertexNormals();
      // average normals across duplicated seam vertices
      const n = (p.geo.attributes.normal as THREE.BufferAttribute).array as Float32Array;
      const acc = p.accum;
      acc.fill(0);
      for (let i = 0; i < pos.count; i++) {
        const c = p.canon[i] * 3;
        acc[c] += n[i * 3];
        acc[c + 1] += n[i * 3 + 1];
        acc[c + 2] += n[i * 3 + 2];
      }
      for (let i = 0; i < pos.count; i++) {
        const c = p.canon[i] * 3;
        const l = Math.hypot(acc[c], acc[c + 1], acc[c + 2]) || 1;
        n[i * 3] = acc[c] / l;
        n[i * 3 + 1] = acc[c + 1] / l;
        n[i * 3 + 2] = acc[c + 2] / l;
      }
      (p.geo.attributes.normal as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  dispose() {
    for (const p of this.parts) {
      p.geo.dispose();
      const m = p.mesh.material;
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else m.dispose();
    }
    this.parts.length = 0;
  }
}

/** Lathe around the Y axis with proper (u = angle, v = y/height) UVs. Seam sits at the back (-z). */
export function latheUV(profile: [number, number][], segs: number, height: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const n = profile.length;
  for (let i = 0; i <= segs; i++) {
    const th = -Math.PI + (2 * Math.PI * i) / segs;
    const s = Math.sin(th);
    const c = Math.cos(th);
    for (let j = 0; j < n; j++) {
      const [r, y] = profile[j];
      pos.push(r * s, y, r * c);
      uv.push(i / segs, y / height);
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j;
      const b = (i + 1) * n + j;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Resample a polyline profile so points are spaced at most `step` apart. */
export function densify(profile: [number, number][], step: number): [number, number][] {
  const out: [number, number][] = [profile[0]];
  for (let i = 1; i < profile.length; i++) {
    const [x0, y0] = profile[i - 1];
    const [x1, y1] = profile[i];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const k = Math.max(1, Math.ceil(len / step));
    for (let j = 1; j <= k; j++) out.push([x0 + ((x1 - x0) * j) / k, y0 + ((y1 - y0) * j) / k]);
  }
  return out;
}

/** Smooth a polyline with a few passes of Chaikin-like averaging (keeps endpoints). */
export function smoothProfile(p: [number, number][], passes = 2): [number, number][] {
  let cur = p;
  for (let k = 0; k < passes; k++) {
    const next: [number, number][] = [cur[0]];
    for (let i = 1; i < cur.length - 1; i++) {
      next.push([(cur[i - 1][0] + 2 * cur[i][0] + cur[i + 1][0]) / 4, (cur[i - 1][1] + 2 * cur[i][1] + cur[i + 1][1]) / 4]);
    }
    next.push(cur[cur.length - 1]);
    cur = next;
  }
  return cur;
}
