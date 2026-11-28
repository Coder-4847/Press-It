import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Collapse the static, opaque meshes directly under `parent` into one mesh per material (and
 * shadow setting). The procedural scene is built from hundreds of boxes and cylinders; drawing
 * them one by one costs far more than the triangles do. Anything in `keep`, any non-mesh child,
 * multi-material or transparent mesh, or instanced mesh is left alone.
 * Returns how many draw calls were saved.
 */
export function mergeStatic(parent: THREE.Object3D, keep: Iterable<THREE.Object3D> = []): number {
  const skip = new Set(keep);
  parent.updateMatrix();
  const buckets = new Map<string, { mat: THREE.Material; cast: boolean; recv: boolean; meshes: THREE.Mesh[] }>();
  for (const c of parent.children) {
    const m = c as THREE.Mesh;
    if (!m.isMesh || skip.has(m) || (m as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material)) continue;
    const mat = m.material as THREE.Material;
    if (mat.transparent || !m.visible || m.children.length) continue;
    const key = `${mat.uuid}|${m.castShadow}|${m.receiveShadow}`;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { mat, cast: m.castShadow, recv: m.receiveShadow, meshes: [] }));
    b.meshes.push(m);
  }
  let saved = 0;
  for (const b of buckets.values()) {
    if (b.meshes.length < 2) continue;
    const geos: THREE.BufferGeometry[] = [];
    for (const m of b.meshes) {
      m.updateMatrix();
      let g = m.geometry.clone();
      g.applyMatrix4(m.matrix);
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!g.index) indexed(g);
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.recv;
    mesh.name = 'merged';
    for (const m of b.meshes) {
      parent.remove(m);
      m.geometry.dispose();
    }
    parent.add(mesh);
    saved += b.meshes.length - 1;
  }
  return saved;
}

/** Give a non-indexed geometry a trivial index so it can be merged with indexed ones. */
function indexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.attributes.position.count;
  const idx = new Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  g.setIndex(idx);
  return g;
}
