import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ObjectDef } from '../config';
import { canvasTex, rng } from './materials';
import { Base, sstep } from './objectBase';
import { patchMaterial } from './procMat';

const ell = (self: Base, mat: THREE.Material, rx: number, ry: number, rz: number, x: number, y: number, z: number, tag = 'body', rot: [number, number, number] = [0, 0, 0], seg = 32) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)), mat);
  m.scale.set(rx, ry, rz);
  m.position.set(x, y, z);
  m.rotation.set(...rot);
  return self.add(m, tag);
};

// ---------------------------------------------------------------- bowling ball
export class BowlingBall extends Base {
  constructor(def: ObjectDef) {
    super(def);
    const U = { value: 0 };
    this.damageU.push(U);
    const mat = patchMaterial(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.06 }), {
      key: 'bowling',
      uniforms: { uDamage: U },
      afterColor: /* glsl */ `
        vec3 bn = normalize(vBase - vec3(0.0, 0.65, 0.0));
        float sw = vnoise(bn * 3.0) * 0.9 + vnoise(bn * 7.0) * 0.4;
        vec3 bcol = mix(vec3(0.004, 0.008, 0.05), vec3(0.04, 0.02, 0.16), smoothstep(0.3, 0.9, sw));
        bcol = mix(bcol, vec3(0.01, 0.1, 0.25), smoothstep(0.75, 1.0, vnoise(bn * 5.0 + 3.0)) * 0.5);
        vec3 h1 = normalize(vec3(-0.2, 0.5, 0.85));
        vec3 h2 = normalize(vec3(0.16, 0.52, 0.84));
        vec3 h3 = normalize(vec3(-0.02, 0.2, 0.98));
        float hole = max(max(1.0 - smoothstep(0.07, 0.085, distance(bn, h1)), 1.0 - smoothstep(0.07, 0.085, distance(bn, h2))), 1.0 - smoothstep(0.1, 0.115, distance(bn, h3)));
        bcol = mix(bcol, vec3(0.0), hole);
        float bcm = crackMask(vBase, uDamage, 2.4, 0.05);
        bcol = mix(bcol, vec3(0.7, 0.75, 0.9), bcm);
        diffuseColor.rgb = bcol;`,
      afterRoughness: 'roughnessFactor = mix(mix(roughnessFactor, 0.5, bcm), 0.65, hole);',
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 44), mat);
    m.scale.setScalar(0.65);
    m.position.y = 0.65;
    this.add(m, 'ball');
    this.tremble = 0.012;
    this.fn = (x, y, z, out, c) => {
      const b = 1 + (1 - c.s) * 0.3;
      const jolt = sstep(c.d, 0.85, 1) * Math.sin(c.t * 80) * 0.01 * c.strain;
      out.set(x * b + jolt, y * c.s, z * b);
    };
    this.update(0, 1, 0, 0);
  }
}

// ---------------------------------------------------------------- old TV
let woodTex: THREE.Texture | null = null;
function wood() {
  woodTex ??= canvasTex(256, 256, (g, w, h) => {
    const r = rng(31);
    g.fillStyle = '#4a3626';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = `rgba(${20 + r() * 40},${12 + r() * 25},${6 + r() * 12},${0.2 + r() * 0.35})`;
      g.lineWidth = 0.6 + r() * 2;
      g.beginPath();
      const y = r() * h;
      g.moveTo(0, y);
      g.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 8, w * 0.6, y + (r() - 0.5) * 8, w, y + (r() - 0.5) * 6);
      g.stroke();
    }
  }, { srgb: true });
  return woodTex;
}

export class OldTV extends Base {
  private tU = { value: 0 };
  constructor(def: ObjectDef) {
    super(def);
    const H = def.height;
    const U = { value: 0 };
    this.damageU.push(U);
    const body = new THREE.MeshStandardMaterial({ map: wood(), roughness: 0.6, metalness: 0.05 });
    const black = new THREE.MeshStandardMaterial({ color: 0x0f1011, roughness: 0.45, metalness: 0.2 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe3e6, metalness: 1, roughness: 0.18 });
    const g1 = new RoundedBoxGeometry(1.5, 1.0, 1.05, 5, 0.09);
    g1.translate(0, 0.6, 0);
    this.add(new THREE.Mesh(g1, body), 'body');
    const g2 = new RoundedBoxGeometry(1.2, 0.84, 0.08, 3, 0.03);
    g2.translate(-0.08, 0.62, 0.52);
    this.add(new THREE.Mesh(g2, black), 'bezel');
    // glowing static screen with its own crack mask
    const screen = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18, metalness: 0 }), {
      key: 'tv-screen',
      uniforms: { uDamage: U, uTime: this.tU },
      afterColor: /* glsl */ `
        vec2 sp = floor(vBase.xy * vec2(120.0, 90.0));
        float tt = floor(uTime * 24.0);
        float nz = hash13(vec3(sp, tt));
        float scan = 0.72 + 0.28 * sin(vBase.y * 430.0);
        float live = 1.0 - smoothstep(0.5, 0.7, uDamage);
        float flick = mix(1.0, 0.45 + 0.55 * sin(uTime * 55.0), smoothstep(0.25, 0.5, uDamage) * live);
        vec3 stc = vec3(nz * 0.8 + 0.12) * scan * live * flick;
        float scm = crackMask(vBase * 1.1 + vec3(0.0, 0.0, 2.0), uDamage * 1.25, 4.0, 0.035);
        diffuseColor.rgb = mix(vec3(0.01, 0.02, 0.02), vec3(0.85), scm);`,
      afterEmissive: 'totalEmissiveRadiance = stc * 1.5 * (1.0 - scm) + vec3(0.7, 0.85, 1.0) * scm * 0.6;',
    });
    const sg = new THREE.PlaneGeometry(1.04, 0.74, 28, 20);
    const p = sg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / 0.52;
      const y = p.getY(i) / 0.37;
      p.setZ(i, 0.045 * (1 - 0.5 * (x * x + y * y)));
    }
    sg.translate(-0.08, 0.62, 0.55);
    this.add(new THREE.Mesh(sg, screen), 'screen');
    // control panel + knobs
    const g3 = new RoundedBoxGeometry(0.22, 0.84, 0.06, 2, 0.02);
    g3.translate(0.55, 0.62, 0.53);
    this.add(new THREE.Mesh(g3, new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.5, metalness: 0.4 })), 'bezel');
    for (const [ky, kr] of [[0.82, 0.075], [0.58, 0.065]] as [number, number][]) {
      const k = new THREE.CylinderGeometry(kr, kr, 0.07, 18);
      k.rotateX(Math.PI / 2);
      k.translate(0.55, ky, 0.59);
      this.add(new THREE.Mesh(k, chrome), 'knob');
    }
    // rabbit ears
    for (const s of [-1, 1]) {
      const a = new THREE.CylinderGeometry(0.012, 0.012, 0.4, 6, 6);
      a.translate(0, 0.2, 0);
      a.rotateZ(-s * 0.55);
      a.translate(-0.1 + s * 0.04, 1.1, 0);
      this.add(new THREE.Mesh(a, chrome), 'ant');
    }
    const base = new THREE.CylinderGeometry(0.1, 0.12, 0.05, 14);
    base.translate(-0.1, 1.12, 0);
    this.add(new THREE.Mesh(base, chrome), 'ant');
    for (const [fx, fz] of [[-0.6, -0.4], [0.6, -0.4], [-0.6, 0.4], [0.6, 0.4]]) {
      const f = new THREE.CylinderGeometry(0.06, 0.08, 0.1, 10);
      f.translate(fx, 0.05, fz);
      this.add(new THREE.Mesh(f, black), 'foot');
    }
    this.tremble = 0.012;
    this.animated = true;
    this.fn = (x, y, z, out, c, tag) => {
      const b = 1 + (1 - c.s) * 0.45;
      const bz = 1 + (1 - c.s) * 0.6;
      const dd = sstep(c.d, 0.3, 1);
      let ox = x * b + dd * 0.14 * (y / H);
      const oy = y * c.s;
      let oz = z * bz;
      if (tag === 'screen') oz += dd * 0.1 * (1 - Math.abs(x) * 0.8);
      if (tag === 'ant') ox += Math.sign(x + 0.1) * dd * 0.3 * (y / H);
      if (tag === 'bezel' || tag === 'knob') oz += dd * 0.04;
      out.set(ox, oy, oz);
    };
    this.update(0, 1, 0, 0);
  }
  protected afterUpdate(_d: number, _s: number, t: number) {
    this.tU.value = t;
  }
}

// ---------------------------------------------------------------- piggy bank
export class PiggyBank extends Base {
  constructor(def: ObjectDef) {
    super(def);
    const U = { value: 0 };
    this.damageU.push(U);
    const pink = patchMaterial(new THREE.MeshPhysicalMaterial({ color: 0xf2a3b6, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.12 }), {
      key: 'piggy',
      uniforms: { uDamage: U },
      afterColor: /* glsl */ `
        float pcm = crackMask(vBase, uDamage * 1.3, 2.8, 0.075);
        float pcc = crackMask(vBase, uDamage * 1.3, 2.8, 0.03);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.05, 0.06), pcm);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.85, 0.7), pcc * 0.5);`,
      afterEmissive: 'totalEmissiveRadiance += vec3(1.0, 0.7, 0.2) * pcc * 0.5 * smoothstep(0.55, 1.0, uDamage);', // coins glint through
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a1217, roughness: 0.4 });
    const black = new THREE.MeshPhysicalMaterial({ color: 0x080808, roughness: 0.1, clearcoat: 1 });
    ell(this, pink, 0.8, 0.57, 0.6, 0, 0.67, 0, 'body', [0, 0, 0], 48);
    // legs
    for (const [lx, lz] of [[-0.45, -0.32], [0.45, -0.32], [-0.45, 0.32], [0.45, 0.32]]) {
      const l = new THREE.CylinderGeometry(0.15, 0.17, 0.32, 18);
      l.translate(lx, 0.16, lz);
      this.add(new THREE.Mesh(l, pink), 'leg');
    }
    // snout
    const sn = new THREE.CylinderGeometry(0.22, 0.25, 0.26, 24);
    sn.rotateZ(Math.PI / 2);
    sn.translate(0.82, 0.68, 0);
    this.add(new THREE.Mesh(sn, pink), 'snout');
    for (const s of [-1, 1]) ell(this, dark, 0.03, 0.06, 0.04, 0.96, 0.68, s * 0.08, 'snout', [0, 0, 0], 10);
    // ears
    for (const s of [-1, 1]) {
      const e = new THREE.ConeGeometry(0.17, 0.3, 4);
      e.rotateZ(-0.35);
      e.rotateX(s * 0.35);
      e.translate(0.45, 1.2, s * 0.3);
      this.add(new THREE.Mesh(e, pink), 'ear');
    }
    // eyes + coin slot + tail
    for (const s of [-1, 1]) ell(this, black, 0.05, 0.05, 0.05, 0.66, 0.92, s * 0.3, 'eye', [0, 0, 0], 12);
    ell(this, dark, 0.26, 0.03, 0.05, -0.05, 1.23, 0, 'slot', [0, 0, 0], 12);
    const tail = new THREE.TorusGeometry(0.13, 0.035, 8, 20, Math.PI * 1.5);
    tail.rotateY(Math.PI / 2);
    tail.translate(-0.84, 0.82, 0);
    this.add(new THREE.Mesh(tail, pink), 'tail');
    this.tremble = 0.012;
    this.fn = (x, y, z, out, c, tag) => {
      const b = 1 + (1 - c.s) * 0.4;
      const swell = sstep(c.d, 0.75, 1) * 0.04;
      const k = tag === 'slot' ? 1.4 : 1;
      out.set(x * (b + swell) * k, y * c.s + (tag === 'ear' ? c.d * 0.05 : 0), z * (b + swell));
    };
    this.update(0, 1, 0, 0);
  }
}

// ---------------------------------------------------------------- engine block
export class EngineBlock extends Base {
  private boltBase: THREE.Vector3[] = [];
  constructor(def: ObjectDef) {
    super(def);
    const U = { value: 0 };
    this.damageU.push(U);
    const iron = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x5b6067, metalness: 0.85, roughness: 0.52 }), {
      key: 'engine',
      uniforms: { uDamage: U },
      afterColor: /* glsl */ `
        float ecm = crackMask(vBase, uDamage, 2.6, 0.045);
        diffuseColor.rgb *= 0.8 + 0.3 * vnoise(vBase * 25.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.02, 0.02), ecm);`,
      afterEmissive: 'totalEmissiveRadiance += vec3(1.0, 0.3, 0.05) * ecm * 1.4 * smoothstep(0.35, 0.9, uDamage);',
    });
    const orange = new THREE.MeshStandardMaterial({ color: 0xd9500e, roughness: 0.4, metalness: 0.3 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.5, metalness: 0.6 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xcfd3d8, metalness: 1, roughness: 0.25 });
    const block = new THREE.BoxGeometry(1.7, 0.78, 1.0, 20, 8, 10);
    block.translate(0, 0.56, 0);
    this.add(new THREE.Mesh(block, iron), 'body');
    const pan = new THREE.BoxGeometry(1.35, 0.2, 0.84, 8, 2, 4);
    pan.translate(0, 0.1, 0);
    this.add(new THREE.Mesh(pan, dark), 'body');
    const cover = new THREE.BoxGeometry(1.5, 0.16, 0.82, 16, 2, 8);
    cover.translate(0, 1.03, 0);
    this.add(new THREE.Mesh(cover, orange), 'body');
    for (let i = 0; i < 4; i++) {
      const c = new THREE.CylinderGeometry(0.1, 0.12, 0.24, 14, 3);
      c.translate(-0.54 + i * 0.36, 1.23, 0);
      this.add(new THREE.Mesh(c, dark), 'plug');
      const cap = new THREE.CylinderGeometry(0.05, 0.05, 0.1, 10);
      cap.translate(-0.54 + i * 0.36, 1.4, 0);
      this.add(new THREE.Mesh(cap, chrome), 'plug');
    }
    const pipe = new THREE.CylinderGeometry(0.09, 0.09, 1.5, 14, 16);
    pipe.rotateZ(Math.PI / 2);
    pipe.translate(0, 0.78, 0.58);
    this.add(new THREE.Mesh(pipe, chrome), 'body');
    // eight head bolts that pop out as the block gives
    const pts: [number, number][] = [[-0.66, -0.3], [-0.22, -0.3], [0.22, -0.3], [0.66, -0.3], [-0.66, 0.3], [-0.22, 0.3], [0.22, 0.3], [0.66, 0.3]];
    pts.forEach(([bx, bz], i) => {
      const b = new THREE.CylinderGeometry(0.06, 0.06, 0.07, 6);
      b.translate(bx, 1.13, bz);
      this.boltBase.push(new THREE.Vector3(bx, 1.13, bz));
      this.add(new THREE.Mesh(b, chrome), 'bolt' + i);
    });
    this.tremble = 0.014;
    this.fn = (x, y, z, out, c, tag) => {
      const b = 1 + (1 - c.s) * 0.35;
      const dd = sstep(c.d, 0.25, 1);
      // the block bows and shears as it gives
      const bend = dd * 0.2 * Math.cos((x / 1.7) * Math.PI);
      let ox = x * b;
      let oy = y * c.s - bend * 0.5;
      let oz = z * b + dd * 0.1 * (x / 0.85);
      if (tag.startsWith('bolt')) {
        const i = parseInt(tag.slice(4), 10);
        const pop = sstep(c.d, 0.55 + i * 0.035, 0.9) * (0.15 + 0.07 * i);
        oy += pop;
        ox += Math.sin(i * 2.3) * pop * 0.6;
        oz += Math.cos(i * 1.7) * pop * 0.6;
      }
      out.set(ox, oy, oz);
    };
    this.update(0, 1, 0, 0);
  }
}

// ---------------------------------------------------------------- safe
export class Safe extends Base {
  constructor(def: ObjectDef) {
    super(def);
    const U = { value: 0 };
    this.damageU.push(U);
    const shell = patchMaterial(new THREE.MeshStandardMaterial({ color: 0x35403b, metalness: 0.7, roughness: 0.42 }), {
      key: 'safe',
      uniforms: { uDamage: U },
      afterColor: 'float zcm = crackMask(vBase, uDamage, 2.2, 0.03); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), zcm);',
    });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x4a5651, metalness: 0.75, roughness: 0.34 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe6e9ec, metalness: 1, roughness: 0.14 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x111314, roughness: 0.5, metalness: 0.5 });
    const body = new RoundedBoxGeometry(1.4, 1.46, 1.15, 8, 0.05);
    body.translate(0, 0.78, 0);
    this.add(new THREE.Mesh(body, shell), 'body');
    const door = new RoundedBoxGeometry(1.1, 1.22, 0.1, 12, 0.025);
    door.translate(-0.02, 0.78, 0.6);
    this.add(new THREE.Mesh(door, doorMat), 'door');
    // dial + handle + hinges
    const dial = new THREE.CylinderGeometry(0.17, 0.17, 0.06, 28);
    dial.rotateX(Math.PI / 2);
    dial.translate(-0.12, 0.98, 0.7);
    this.add(new THREE.Mesh(dial, chrome), 'door');
    const tick = new THREE.BoxGeometry(0.014, 0.1, 0.02);
    tick.translate(-0.12, 1.08, 0.74);
    this.add(new THREE.Mesh(tick, dark), 'door');
    const hub = new THREE.CylinderGeometry(0.08, 0.08, 0.08, 16);
    hub.rotateX(Math.PI / 2);
    hub.translate(0.3, 0.58, 0.7);
    this.add(new THREE.Mesh(hub, chrome), 'door');
    for (let i = 0; i < 3; i++) {
      const bar = new THREE.BoxGeometry(0.34, 0.04, 0.04);
      bar.translate(0.17, 0, 0);
      bar.rotateZ((i / 3) * Math.PI * 2 + 0.5);
      bar.translate(0.3, 0.58, 0.73);
      this.add(new THREE.Mesh(bar, chrome), 'door');
    }
    for (const hy of [0.3, 0.78, 1.26]) {
      const h = new THREE.CylinderGeometry(0.045, 0.045, 0.2, 10);
      h.translate(-0.58, hy, 0.62);
      this.add(new THREE.Mesh(h, chrome), 'door');
    }
    const plate = new THREE.BoxGeometry(0.4, 0.1, 0.02);
    plate.translate(0.2, 1.25, 0.66);
    this.add(new THREE.Mesh(plate, new THREE.MeshStandardMaterial({ color: 0xc9a04a, metalness: 1, roughness: 0.3 })), 'door');
    for (const fx of [-0.55, 0.55]) for (const fz of [-0.4, 0.4]) {
      const f = new THREE.BoxGeometry(0.2, 0.06, 0.2);
      f.translate(fx, 0.03, fz);
      this.add(new THREE.Mesh(f, dark), 'foot');
    }
    this.tremble = 0.012;
    this.fn = (x, y, z, out, c, tag) => {
      const b = 1 + (1 - c.s) * 0.5;
      const dd = sstep(c.d, 0.2, 1);
      let oz = z * b;
      if (tag === 'door') oz += dd * 0.28 * (1 - Math.min(1, (x * x) / 0.35)) * (0.5 + 0.5 * Math.sin((y / 1.5) * Math.PI));
      out.set(x * b, y * c.s, oz);
    };
    this.update(0, 1, 0, 0);
  }
}

// ---------------------------------------------------------------- gold bar
export class GoldBar extends Base {
  constructor(def: ObjectDef) {
    super(def);
    const gold = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffc233, metalness: 0.88, roughness: 0.3, emissive: 0x5a3400, emissiveIntensity: 0.7, envMapIntensity: 2.6 }), {
      key: 'gold',
      uniforms: {},
      afterColor: /* glsl */ `
        float gtop = step(0.8, vBase.y);
        vec2 gq = vBase.xz;
        float gin = gtop * smoothstep(0.0, 0.015, 0.55 - abs(gq.x)) * smoothstep(0.0, 0.015, 0.2 - abs(gq.y));
        float gbar = gtop * step(0.5, fract(gq.y * 26.0)) * smoothstep(0.0, 0.01, 0.45 - abs(gq.x)) * smoothstep(0.0, 0.01, 0.18 - abs(gq.y));
        diffuseColor.rgb *= 1.0 - gin * 0.28 - gbar * 0.15;
        diffuseColor.rgb *= 0.92 + 0.12 * vnoise(vBase * 40.0);`,
    });
    const g = new RoundedBoxGeometry(1.8, 0.9, 1.0, 12, 0.07);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const yn = p.getY(i) / 0.9 + 0.5; // 0 bottom .. 1 top
      p.setX(i, p.getX(i) * (1 - 0.18 * yn));
      p.setZ(i, p.getZ(i) * (1 - 0.14 * yn));
      p.setY(i, p.getY(i) + 0.45);
    }
    g.computeVertexNormals();
    this.add(new THREE.Mesh(g, gold), 'bar');
    this.tremble = 0.006;
    this.fn = (x, y, z, out, c) => {
      const f = 1 - c.s;
      const bx = 1 + f * 1.25;
      const bz = 1 + f * 0.85;
      // as it flattens it turns to rippled foil
      const rip = sstep(c.d, 0.4, 1) * (Math.sin(x * 14 + z * 9) * 0.012 + Math.sin(x * 6 - z * 13) * 0.01);
      out.set(x * bx, y * c.s + rip * (y > 0.3 ? 1 : 0.3), z * bz);
    };
    this.update(0, 1, 0, 0);
  }
}

// ---------------------------------------------------------------- meteorite
function rockGeo(radius: number, seed: number, rough: number) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 12);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  const r = rng(seed);
  const off: [number, number, number][] = Array.from({ length: 6 }, () => [r() * 40, r() * 40, r() * 40]);
  const hash = (x: number, y: number, z: number) => {
    const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
    return s - Math.floor(s);
  };
  const vn = (x: number, y: number, z: number) => {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = x - ix, fy = y - iy, fz = z - iz;
    const u = (t: number) => t * t * (3 - 2 * t);
    const l = (a: number, b: number, t: number) => a + (b - a) * t;
    const h = (a: number, b: number, c: number) => hash(ix + a, iy + b, iz + c);
    return l(l(l(h(0, 0, 0), h(1, 0, 0), u(fx)), l(h(0, 1, 0), h(1, 1, 0), u(fx)), u(fy)), l(l(h(0, 0, 1), h(1, 0, 1), u(fx)), l(h(0, 1, 1), h(1, 1, 1), u(fx)), u(fy)), u(fz));
  };
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = vn(x * 1.6 + off[0][0], y * 1.6 + off[0][1], z * 1.6 + off[0][2]) * 0.6 + vn(x * 4 + off[1][0], y * 4 + off[1][1], z * 4 + off[1][2]) * 0.3 + vn(x * 9 + off[2][0], y * 9 + off[2][1], z * 9 + off[2][2]) * 0.1;
    const k = radius * (1 + (n - 0.5) * rough);
    p.setXYZ(i, x * k, y * k * 0.92, z * k);
  }
  g.computeVertexNormals();
  return g;
}

export class Meteorite extends Base {
  constructor(def: ObjectDef) {
    super(def);
    const U = { value: 0 };
    this.damageU.push(U);
    const rock = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.35, flatShading: false }), {
      key: 'meteor',
      uniforms: { uDamage: U },
      afterColor: /* glsl */ `
        float mn = vnoise(vBase * 5.0) * 0.6 + vnoise(vBase * 18.0) * 0.4;
        vec3 mcol = mix(vec3(0.012, 0.011, 0.011), vec3(0.05, 0.045, 0.042), mn);
        mcol = mix(mcol, vec3(0.2, 0.17, 0.13), smoothstep(0.78, 0.95, vnoise(vBase * 9.0)) * 0.7); // metal flecks
        float mcm = crackMask(vBase, uDamage * 1.5, 2.4, 0.1);
        float mcc = crackMask(vBase, uDamage * 1.5, 2.4, 0.045);
        diffuseColor.rgb = mix(mcol, vec3(0.02, 0.008, 0.0), mcm);`,
      afterEmissive: /* glsl */ `
        vec3 lava = mix(vec3(1.0, 0.18, 0.02), vec3(1.0, 0.75, 0.25), mcc);
        totalEmissiveRadiance += lava * (mcm * 1.6 + mcc * 3.0) * (0.8 + 3.0 * uDamage);
        totalEmissiveRadiance += vec3(1.0, 0.22, 0.03) * 0.1 * uDamage * mn;`,
    });
    const m = new THREE.Mesh(rockGeo(0.72, 5, 0.55), rock);
    m.position.y = 0.66;
    this.add(m, 'rock');
    this.tremble = 0.02;
    this.animated = true;
    this.fn = (x, y, z, out, c) => {
      const b = 1 + (1 - c.s) * 0.3;
      const k = sstep(c.d, 0.8, 1) * Math.sin(c.t * 90 + y * 11 + x * 7) * 0.02 * c.strain;
      out.set(x * b + k, y * c.s, z * b + k * 0.7);
    };
    this.update(0, 1, 0, 0);
  }
}

// ---------------------------------------------------------------- the diamond (placeholder model; Phase 3 builds the case + finale)
export class Diamond extends Base {
  constructor(def: ObjectDef) {
    super(def);
    const U = { value: 0 };
    this.damageU.push(U);
    const mat = patchMaterial(
      new THREE.MeshPhysicalMaterial({ color: 0x6fb2f0, metalness: 0.15, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, flatShading: true, emissive: 0x0b2038, emissiveIntensity: 0.5, envMapIntensity: 2.4 }),
      {
        key: 'diamond',
        uniforms: { uDamage: U },
        afterColor: 'float dcm = crackMask(vBase, uDamage, 3.2, 0.05); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.95, 1.0), dcm);',
        afterEmissive: 'totalEmissiveRadiance += vec3(0.5, 0.8, 1.0) * dcm * (0.5 + 3.5 * uDamage);',
      },
    );
    const prof: [number, number][] = [[0, 0.0], [0.34, 0.34], [0.78, 0.66], [0.7, 0.78], [0.42, 1.12], [0, 1.12]];
    const pts = prof.map(([r, y]) => new THREE.Vector2(r, y));
    const g = new THREE.LatheGeometry(pts, 8);
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    const gm = mergeVertices(g, 1e-4);
    // subdivide a little so cracks and the squash have vertices to work with
    gm.computeVertexNormals();
    this.add(new THREE.Mesh(gm, mat), 'gem');
    this.tremble = 0.006;
    this.fn = (x, y, z, out, c) => {
      const b = 1 + (1 - c.s) * 0.2;
      out.set(x * b, y * c.s, z * b);
    };
    this.update(0, 1, 0, 0);
  }
}
