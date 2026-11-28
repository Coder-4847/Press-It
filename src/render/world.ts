import * as THREE from 'three';
import { CONFIG } from '../config';
import { canvasTex, rng, type Mats } from './materials';
import type { Levels } from '../game/upgrades';
import { mergeStatic } from './merge';

const W = CONFIG.world;

function box(w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

function cyl(rt: number, rb: number, h: number, mat: THREE.Material, seg = 24) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

let shaftMat: THREE.ShaderMaterial | null = null;
function shaftMaterial() {
  shaftMat ??= new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(1, 0.78, 0.55) }, uOpacity: { value: 0.2 } },
    vertexShader: `varying float vH; varying float vFacing;
      void main(){
        vH = uv.y;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vFacing = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying float vH; varying float vFacing;
      void main(){
        float a = smoothstep(0.0, 0.85, vH) * smoothstep(1.0, 0.9, vH) * pow(vFacing, 2.2) * uOpacity;
        gl_FragColor = vec4(uColor * a, a);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return shaftMat;
}

export class World {
  group = new THREE.Group();
  keyLight: THREE.SpotLight;
  heatLight: THREE.PointLight;
  private beltTex: THREE.Texture;
  private pile: THREE.Mesh;
  private pileFill = 0;
  private bin = new THREE.Group();
  private binShake = 0;
  private lampCones: THREE.Mesh[] = [];
  private binTiers = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
  private workshop: THREE.Group[] = [];
  private magnet = new THREE.Group();
  private magnetCoils = new THREE.Group();
  private magnetGlow: THREE.MeshStandardMaterial;
  private magnetPulse = 0;
  private neon: THREE.MeshBasicMaterial | null = null;
  private levels: Levels | null = null;
  private hemi!: THREE.HemisphereLight;
  private rim!: THREE.DirectionalLight;
  private fillLight!: THREE.DirectionalLight;
  private keyBase = 900;
  private dim = 0;
  // the Diamond's glass case
  private caseGroup = new THREE.Group();
  private caseGem: THREE.Object3D | null = null;
  private caseLid = new THREE.Group();
  private caseSpot!: THREE.SpotLight;
  private caseGlow!: THREE.Mesh;
  private caseOpen = 0;
  caseOwned = false;
  /** Spotlight on the real Diamond while the finale builds. */
  finaleSpot!: THREE.SpotLight;

  constructor(private mats: Mats) {
    this.beltTex = mats.beltTex;
    this.magnetGlow = new THREE.MeshStandardMaterial({ color: 0x1a0c04, emissive: 0xff7a1a, emissiveIntensity: 0.4, roughness: 0.4, metalness: 0.6 });
    this.buildRoom();
    this.buildBelt();
    this.pile = this.buildBin();
    this.keyLight = this.buildLights();
    this.buildWorkshop();
    this.buildMagnet();
    this.buildDiamondCase();
    // hundreds of static boxes and cylinders -> a few dozen draw calls
    mergeStatic(this.group, [this.pile]);
    for (const t of this.binTiers) mergeStatic(t);
    for (const w of this.workshop) mergeStatic(w);
    mergeStatic(this.caseGroup);
    this.heatLight = new THREE.PointLight(0xff5a14, 0, 7, 2);
    this.heatLight.position.set(0, 1.6, 1.4);
    this.group.add(this.heatLight);
  }

  // ---------------------------------------------------------------- room
  private buildRoom() {
    const { concreteFloor, concreteWall, darkSteel, paintOrange, paintDark } = this.mats;
    const g = this.group;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 36), concreteFloor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, W.floorY, 2);
    floor.receiveShadow = true;
    g.add(floor);

    const wall = new THREE.Mesh(new THREE.PlaneGeometry(60, 22), concreteWall);
    wall.position.set(0, W.floorY + 11, -5.2);
    wall.receiveShadow = true;
    g.add(wall);

    // wall base stripe + painted lower band
    g.add(box(60, 0.9, 0.12, paintDark, 0, W.floorY + 0.45, -5.12, false));
    g.add(box(60, 0.08, 0.14, paintOrange, 0, W.floorY + 0.94, -5.11, false));

    // columns / I-beams on the wall
    for (const x of [-8.5, -1.2, 9.2]) {
      g.add(box(0.7, 22, 0.5, darkSteel, x, W.floorY + 11, -4.85));
      g.add(box(1.2, 22, 0.14, darkSteel, x, W.floorY + 11, -4.6));
    }
    // pipes
    for (const [y, r, m] of [
      [5.8, 0.22, darkSteel],
      [6.5, 0.14, paintOrange],
      [4.9, 0.12, darkSteel],
    ] as [number, number, THREE.Material][]) {
      const p = cyl(r, r, 60, m, 16);
      p.rotation.z = Math.PI / 2;
      p.position.set(0, y, -4.75);
      g.add(p);
    }
    // pipe brackets
    for (let x = -12; x <= 12; x += 3) g.add(box(0.14, 2.0, 0.2, darkSteel, x, 5.8, -4.95, false));

    // hanging lamps (visual only; the real key light is a spot below)
    for (const x of [-5.2, 8.6]) this.addLamp(x, 6.5, -3.2);

    // props: barrels, crates, shelf
    const r = rng(21);
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x2c3a48, metalness: 0.6, roughness: 0.55 });
    for (const [x, z] of [[-7.1, -3.4], [-6.3, -3.9], [8.3, -3.6]] as [number, number][]) {
      const b = cyl(0.5, 0.5, 1.5, barrelMat);
      b.position.set(x, W.floorY + 0.75, z);
      g.add(b);
      const band = cyl(0.515, 0.515, 0.12, paintOrange);
      band.position.set(x, W.floorY + 0.95, z);
      g.add(band);
    }
    const crateMat = new THREE.MeshStandardMaterial({
      map: canvasTex(128, 128, (c, w, h) => {
        c.fillStyle = '#3a342c';
        c.fillRect(0, 0, w, h);
        for (let i = 0; i < 400; i++) {
          c.fillStyle = `rgba(${r() * 60},${r() * 50},${r() * 40},0.25)`;
          c.fillRect(r() * w, r() * h, 20 + r() * 40, 1);
        }
        c.strokeStyle = '#1d1a16';
        c.lineWidth = 6;
        c.strokeRect(3, 3, w - 6, h - 6);
      }, { srgb: true }),
      roughness: 0.9,
    });
    g.add(box(1.5, 1.2, 1.4, crateMat, -6.4, W.floorY + 0.6, -3.3));
    g.add(box(1.2, 1.0, 1.2, crateMat, -6.2, W.floorY + 1.7, -3.3));
    g.add(box(1.4, 1.1, 1.3, crateMat, 7.5, W.floorY + 0.55, -3.9));
  }

  private addLamp(x: number, y: number, z: number) {
    const g = this.group;
    const cable = cyl(0.025, 0.025, 6, this.mats.darkSteel, 6);
    cable.position.set(x, y + 3, z);
    g.add(cable);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.55, 28, 1, true), this.mats.paintDark);
    shade.material = this.mats.paintDark.clone();
    (shade.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    shade.position.set(x, y, z);
    shade.castShadow = false;
    g.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), this.mats.lamp);
    bulb.position.set(x, y - 0.28, z);
    g.add(bulb);
    // faint light cone
    // a soft light shaft: fades with height and toward its silhouette, so it has no hard edges
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.2, 6.5, 40, 1, true), shaftMaterial());
    cone.position.set(x, y - 3.5, z);
    g.add(cone);
    this.lampCones.push(cone);
  }

  // ---------------------------------------------------------------- belt
  private buildBelt() {
    const { belt, darkSteel, steel, paintOrange, zone } = this.mats;
    const g = this.group;
    const minX = W.beltMinX;
    const maxX = W.beltEndX;
    const len = maxX - minX;
    const cx = (minX + maxX) / 2;
    const hw = W.beltHalfWidth;
    belt.map!.repeat.set(len / 0.6, 1);
    // belt top surface (scrolling texture)
    const top = new THREE.Mesh(new THREE.BoxGeometry(len, 0.3, hw * 2), [darkSteel, darkSteel, belt, darkSteel, darkSteel, darkSteel]);
    top.position.set(cx, -0.15, 0);
    top.receiveShadow = true;
    top.castShadow = false;
    g.add(top);
    // side rails
    for (const s of [-1, 1]) {
      g.add(box(len, 0.34, 0.16, steel, cx, -0.12, s * (hw + 0.08)));
      g.add(box(len, 0.1, 0.2, steel, cx, 0.1, s * (hw + 0.1)));
    }
    // end roller
    const roller = cyl(0.2, 0.2, hw * 2 + 0.3, darkSteel, 20);
    roller.rotation.x = Math.PI / 2;
    roller.position.set(maxX + 0.02, -0.16, 0);
    g.add(roller);
    const roller2 = roller.clone();
    roller2.position.x = minX;
    g.add(roller2);
    // frame under belt + legs
    g.add(box(len, 0.22, 0.2, darkSteel, cx, -0.55, -hw + 0.05));
    g.add(box(len, 0.22, 0.2, darkSteel, cx, -0.55, hw - 0.05));
    for (const x of [-9.4, -6.2, -3.0, 0.0, 2.4]) {
      for (const s of [-1, 1]) g.add(box(0.2, W.floorY * -1 - 0.4, 0.2, darkSteel, x, (-0.55 + W.floorY) / 2 - 0.05, s * (hw - 0.05)));
      g.add(box(0.14, 0.14, hw * 2, darkSteel, x, -1.2, 0));
    }
    // motor box at the far left end (visual)
    g.add(box(1.2, 0.9, 1.5, this.mats.paintDark, minX - 0.6, -0.9, 0));
    g.add(box(0.5, 0.2, 1.52, paintOrange, minX - 0.6, -0.35, 0));
    // landing zone marker
    const z = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 2.1), zone);
    z.rotation.x = -Math.PI / 2;
    z.position.set(0, 0.004, 0);
    g.add(z);
  }

  // ---------------------------------------------------------------- bin
  private buildBin(): THREE.Mesh {
    const { binSteel, paintOrange, darkSteel } = this.mats;
    const b = this.bin;
    const steel = this.binTiers[1];
    b.add(this.binTiers[0], steel, this.binTiers[2]);
    const hw = W.binHalfW;
    const hd = W.binHalfD;
    const fy = W.binFloorY;
    const hgt = W.binRimY - fy;
    const t = 0.12;
    b.position.set(W.binX, 0, 0);
    steel.add(box(hw * 2, t, hd * 2, binSteel, 0, fy - t / 2, 0));
    steel.add(box(hw * 2, hgt, t, binSteel, 0, fy + hgt / 2, -hd)); // back
    steel.add(box(t, hgt, hd * 2, binSteel, -hw, fy + hgt / 2, 0)); // left
    steel.add(box(t, hgt, hd * 2, binSteel, hw, fy + hgt / 2, 0)); // right
    steel.add(box(hw * 2, hgt * 0.62, t, binSteel, 0, fy + hgt * 0.31, hd)); // low front so we can see in
    // orange trim along the rim
    steel.add(box(hw * 2 + 0.1, 0.08, 0.2, paintOrange, 0, fy + hgt * 0.62 + 0.02, hd));
    steel.add(box(hw * 2 + 0.1, 0.08, 0.2, paintOrange, 0, W.binRimY, -hd));
    for (const s of [-1, 1]) steel.add(box(0.2, 0.08, hd * 2 + 0.1, paintOrange, s * hw, W.binRimY, 0));
    // feet
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) steel.add(box(0.22, 0.16, 0.22, darkSteel, sx * (hw - 0.2), fy - t - 0.08, sz * (hd - 0.2)));
    // corner ribs
    for (const sx of [-1, 1]) steel.add(box(0.1, hgt, 0.1, darkSteel, sx * hw, fy + hgt / 2, hd));

    this.buildCrateAndVault();
    // debris pile (cosmetic fill)
    const geo = new THREE.IcosahedronGeometry(1, 3);
    const p = geo.attributes.position;
    const r = rng(77);
    for (let i = 0; i < p.count; i++) {
      const k = 1 + (r() - 0.5) * 0.35;
      p.setXYZ(i, p.getX(i) * k, Math.max(0, p.getY(i)) * (0.8 + r() * 0.35), p.getZ(i) * k);
    }
    geo.computeVertexNormals();
    const pile = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: 0x4a4b4e, metalness: 0.55, roughness: 0.62, flatShading: true }),
    );
    pile.position.set(0, fy, 0);
    pile.scale.set(hw * 0.92, 0.001, hd * 0.9);
    pile.castShadow = true;
    pile.receiveShadow = true;
    b.add(pile);
    this.group.add(b);
    return pile;
  }

  /** 0..1 fill of the bin, drives the cosmetic pile. */
  setFill(f: number) {
    this.pileFill = f;
  }

  shakeBin(a = 1) {
    this.binShake = Math.max(this.binShake, a);
  }

  /** Wooden crate (level 0) and vault drawer (level 5+) variants of the collection bin. */
  private buildCrateAndVault() {
    const hw = W.binHalfW, hd = W.binHalfD, fy = W.binFloorY;
    const hgt = W.binRimY - fy;
    const t = 0.14;
    const wood = new THREE.MeshStandardMaterial({
      map: canvasTex(256, 256, (g, w, h) => {
        const r = rng(91);
        g.fillStyle = '#5a4630';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 6; i++) {
          g.fillStyle = `rgb(${72 + r() * 22},${54 + r() * 16},${36 + r() * 10})`;
          g.fillRect(0, i * 43 + 2, w, 40);
          for (let k = 0; k < 40; k++) {
            g.fillStyle = `rgba(30,20,10,${0.1 + r() * 0.2})`;
            g.fillRect(r() * w, i * 43 + 2 + r() * 40, 20 + r() * 60, 1);
          }
        }
        g.fillStyle = 'rgba(0,0,0,0.5)';
        for (let i = 0; i < 7; i++) g.fillRect(0, i * 43, w, 3);
      }, { srgb: true }),
      roughness: 0.85,
    });
    const c = this.binTiers[0];
    c.add(box(hw * 2, t, hd * 2, wood, 0, fy - t / 2, 0));
    c.add(box(hw * 2, hgt, t, wood, 0, fy + hgt / 2, -hd));
    c.add(box(t, hgt, hd * 2, wood, -hw, fy + hgt / 2, 0));
    c.add(box(t, hgt, hd * 2, wood, hw, fy + hgt / 2, 0));
    c.add(box(hw * 2, hgt * 0.62, t, wood, 0, fy + hgt * 0.31, hd));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) c.add(box(0.2, hgt + 0.02, 0.2, this.mats.darkSteel, sx * hw, fy + hgt / 2, sz * hd));
    c.add(box(hw * 2 + 0.1, 0.08, 0.2, this.mats.darkSteel, 0, fy + hgt * 0.62 + 0.02, hd));
    const v = this.binTiers[2];
    const { binSteel, paintOrange, darkSteel, chrome } = this.mats;
    // vault: heavy layered plating with a drawer face, handle and keypad
    v.add(box(hw * 2 + 0.2, 0.2, hd * 2 + 0.2, darkSteel, 0, fy - 0.1, 0));
    v.add(box(hw * 2 + 0.12, hgt, 0.26, binSteel, 0, fy + hgt / 2, -hd));
    v.add(box(0.26, hgt, hd * 2 + 0.12, binSteel, -hw, fy + hgt / 2, 0));
    v.add(box(0.26, hgt, hd * 2 + 0.12, binSteel, hw, fy + hgt / 2, 0));
    v.add(box(hw * 2 + 0.12, hgt * 0.66, 0.26, binSteel, 0, fy + hgt * 0.33, hd));
    v.add(box(hw * 2 + 0.3, 0.12, 0.34, chrome, 0, fy + hgt * 0.66 + 0.04, hd));
    for (const sx of [-1, 1]) v.add(box(0.34, 0.12, hd * 2 + 0.3, chrome, sx * hw, W.binRimY, 0));
    v.add(box(hw * 2 + 0.3, 0.12, 0.34, chrome, 0, W.binRimY, -hd));
    v.add(box(1.5, 0.14, 0.08, chrome, 0, fy + hgt * 0.36, hd + 0.18));
    v.add(box(hw * 2 - 0.4, 0.07, 0.06, paintOrange, 0, fy + hgt * 0.17, hd + 0.16));
    const pad = new THREE.MeshStandardMaterial({ color: 0x041208, emissive: 0x33ff88, emissiveIntensity: 1.4 });
    v.add(box(0.5, 0.24, 0.05, pad, hw - 0.6, fy + hgt * 0.46, hd + 0.17, false));
    for (let i = 0; i < 6; i++) for (const sx of [-1, 1]) {
      const rv = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), chrome);
      rv.position.set(sx * (hw - 0.15), fy + 0.18 + i * 0.2, hd + 0.15);
      v.add(rv);
    }
    for (const t of this.binTiers) t.visible = false;
    this.binTiers[1].visible = true;
  }

  /** Workshop upgrade: five tiers that make the shop look lived-in and a little richer each time. */
  private buildWorkshop() {
    const { darkSteel, paintOrange, paintDark } = this.mats;
    const mk = () => {
      const g = new THREE.Group();
      g.visible = false;
      this.group.add(g);
      this.workshop.push(g);
      return g;
    };
    // L1: work lights over the belt
    const l1 = mk();
    for (const x of [-4.6, 6.3]) {
      const housing = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 0.2), darkSteel);
      housing.position.set(x, 4.35, -4.85);
      const tube = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.035, 0.06), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.86, 0.68).multiplyScalar(1.15) }));
      tube.position.set(x, 4.25, -4.76);
      l1.add(housing, tube);
    }
    // L2: pegboard with tool outlines on the back wall
    const l2 = mk();
    const peg = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 2.0),
      new THREE.MeshStandardMaterial({
        map: canvasTex(512, 400, (g, w, h) => {
          g.fillStyle = '#262a2e';
          g.fillRect(0, 0, w, h);
          g.fillStyle = '#14171a';
          for (let x = 12; x < w; x += 24) for (let y = 12; y < h; y += 24) {
            g.beginPath();
            g.arc(x, y, 3, 0, Math.PI * 2);
            g.fill();
          }
          g.strokeStyle = '#ff6a13';
          g.lineWidth = 3;
          g.lineCap = 'round';
          g.beginPath(); // hammer
          g.moveTo(60, 70); g.lineTo(60, 170); g.moveTo(35, 70); g.lineTo(90, 70); g.stroke();
          g.beginPath(); // wrench
          g.moveTo(170, 170); g.lineTo(215, 70); g.arc(222, 56, 18, 2.6, 0.6, false); g.stroke();
          g.beginPath(); // saw
          g.moveTo(290, 80); g.lineTo(420, 80); g.lineTo(420, 120); g.lineTo(290, 100); g.closePath(); g.stroke();
          g.beginPath(); // pliers
          g.moveTo(80, 250); g.lineTo(130, 330); g.moveTo(130, 250); g.lineTo(80, 330); g.stroke();
          g.beginPath();
          g.arc(210, 290, 34, 0, Math.PI * 2);
          g.moveTo(210, 256); g.lineTo(210, 324); g.stroke();
          g.strokeRect(320, 230, 130, 110);
        }, { srgb: true }),
        roughness: 0.7,
      }),
    );
    peg.position.set(-2.2, 2.2, -5.05);
    l2.add(peg);
    // L3: posters
    const l3 = mk();
    const poster = (x: number, y: number, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: canvasTex(256, Math.round((256 * h) / w), draw, { srgb: true }), roughness: 0.85, color: 0x9a9a9a }));
      m.position.set(x, y, -5.04);
      l3.add(m);
    };
    poster(2.0, 2.5, 1.5, 2.0, (g, w, h) => {
      g.fillStyle = '#8f3a0b';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#16120d';
      g.font = '800 54px "Barlow Condensed", Arial Narrow, sans-serif';
      g.textAlign = 'center';
      g.fillText('SAFETY', w / 2, 70);
      g.fillText('FIRST', w / 2, 126);
      g.font = '600 20px "Barlow Condensed", Arial Narrow, sans-serif';
      g.fillText('KEEP HANDS CLEAR', w / 2, 168);
      g.fillRect(24, 190, w - 48, 8);
      g.fillRect(24, 210, w - 48, 8);
    });
    poster(3.7, 2.2, 1.0, 1.3, (g, w, h) => {
      g.fillStyle = '#1b1f23';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#ff6a13';
      g.lineWidth = 4;
      g.strokeRect(24, 24, w - 48, h * 0.45);
      g.beginPath(); g.moveTo(w / 2, 40); g.lineTo(w / 2, h * 0.45); g.stroke();
      g.fillStyle = '#e9e6e0';
      g.font = '700 28px "Barlow Condensed", Arial Narrow, sans-serif';
      g.textAlign = 'center';
      g.fillText('MODEL 9', w / 2, h * 0.7);
      g.font = '500 16px "Barlow Condensed", Arial Narrow, sans-serif';
      g.fillText('HYDRAULIC PRESS', w / 2, h * 0.8);
    });
    // L4: epoxy floor and painted lanes
    const l4 = mk();
    const lane = new THREE.MeshStandardMaterial({ color: 0xd9a21b, roughness: 0.5 });
    for (const z of [-2.2, 2.3]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 0.14), lane);
      m.rotation.x = -Math.PI / 2;
      m.position.set(-2.3, W.floorY + 0.004, z);
      l4.add(m);
    }
    const zone = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 4.5), lane);
    zone.rotation.x = -Math.PI / 2;
    zone.position.set(-4.9, W.floorY + 0.004, 0);
    l4.add(zone);
    // L5: neon sign, shelves
    const l5 = mk();
    const neonTex = canvasTex(512, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.font = '800 96px "Barlow Condensed", Arial Narrow, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.shadowColor = '#ff6a13';
      g.shadowBlur = 18;
      g.fillStyle = '#ffd2b0';
      g.fillText('PRESS IT', w / 2, h / 2 + 4);
      g.lineWidth = 3;
      g.strokeStyle = '#ff6a13';
      g.strokeText('PRESS IT', w / 2, h / 2 + 4);
    }, { srgb: true });
    this.neon = new THREE.MeshBasicMaterial({ map: neonTex, transparent: true, toneMapped: false, color: new THREE.Color(2, 1.6, 1.3) });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), this.neon);
    sign.position.set(7.0, 5.5, -5.0);
    l5.add(sign);
    const shelf = new THREE.Group();
    for (const y of [0.7, 1.7]) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.6), paintDark);
      board.position.set(0, y, 0);
      shelf.add(board);
    }
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.2, 0.6), paintOrange);
      post.position.set(sx * 1.1, 1.0, 0);
      shelf.add(post);
    }
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3 + (i % 2) * 0.15, 0.4), darkSteel);
      b.position.set(-0.8 + i * 0.5, 0.9 + (i % 2) * 0.07, 0);
      shelf.add(b);
    }
    shelf.position.set(8.0, W.floorY, -4.3);
    l5.add(shelf);
  }

  /** Lucky Magnet upgrade: an electromagnet on a chain over the right side of the shop. */
  private buildMagnet() {
    const { darkSteel, chrome } = this.mats;
    const m = this.magnet;
    m.position.set(5.0, 5.2, -2.2);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 6, 6), darkSteel);
    chain.position.y = 3.5;
    m.add(chain);
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 0.4, 28), darkSteel);
    housing.castShadow = true;
    m.add(housing);
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.08, 28), this.magnetGlow);
    face.position.y = -0.24;
    m.add(face);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.2, 14), chrome);
    cap.position.y = 0.3;
    m.add(cap);
    m.add(this.magnetCoils);
    mergeStatic(m);
    m.visible = false;
    this.group.add(m);
  }

  /** Apply upgrade levels to the room: bin tier, workshop tiers, magnet size. */
  setUpgrades(l: Levels) {
    const prev = this.levels;
    this.levels = { ...l };
    const tier = l.bin === 0 ? 0 : l.bin <= 4 ? 1 : 2;
    this.binTiers.forEach((t, i) => (t.visible = i === tier));
    this.workshop.forEach((g, i) => (g.visible = l.workshop > i));
    const floorMat = this.mats.concreteFloor;
    floorMat.roughness = l.workshop >= 4 ? 0.34 : 0.78;
    this.keyBase = 900 * (1 + 0.04 * l.workshop);
    this.applyDim();
    if (!prev || prev.magnet !== l.magnet) {
      this.magnet.visible = l.magnet > 0;
      this.magnet.scale.setScalar(0.8 + 0.07 * l.magnet);
      while (this.magnetCoils.children.length) {
        const c = this.magnetCoils.children[0] as THREE.Mesh;
        this.magnetCoils.remove(c);
        c.geometry.dispose();
      }
      const copper = new THREE.MeshStandardMaterial({ color: 0xb87333, metalness: 1, roughness: 0.32 });
      for (let i = 0; i < 2 + l.magnet; i++) {
        const t = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.05, 8, 28), copper);
        t.rotation.x = Math.PI / 2;
        t.position.y = 0.17 - i * 0.075;
        t.castShadow = true;
        this.magnetCoils.add(t);
      }
      mergeStatic(this.magnetCoils);
    }
  }

  /** The Diamond on its pedestal in a lit glass case, visible from the very first second. */
  private buildDiamondCase() {
    const { darkSteel, paintOrange, chrome, paintDark } = this.mats;
    const g = this.caseGroup;
    g.position.set(-5.0, W.floorY, -2.5);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.3, 1.3), paintDark);
    ped.position.y = 1.15;
    ped.castShadow = true;
    ped.receiveShadow = true;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 1.4), paintOrange);
    trim.position.y = 2.32;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 1.5), darkSteel);
    base.position.y = 0.07;
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.34),
      new THREE.MeshStandardMaterial({
        map: canvasTex(256, 96, (c, w, h) => {
          c.fillStyle = '#1b1e22';
          c.fillRect(0, 0, w, h);
          c.fillStyle = '#e9e6e0';
          c.textAlign = 'center';
          c.font = '700 40px "Barlow Condensed", Arial Narrow, sans-serif';
          c.fillText('THE DIAMOND', w / 2, 46);
          c.fillStyle = '#ff6a13';
          c.font = '600 22px "Barlow Condensed", Arial Narrow, sans-serif';
          c.fillText('$3,000,000', w / 2, 78);
        }, { srgb: true }),
        roughness: 0.5,
      }),
    );
    plaque.position.set(0, 1.2, 0.66);
    g.add(ped, trim, base, plaque);
    // glass box, chrome corner posts and a lid that lifts when you own it
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.13, roughness: 0.02, metalness: 0, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 2.4 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.2, 1.15), glass);
    box.position.y = 2.38 + 0.6;
    box.renderOrder = 2;
    g.add(box);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.2, 0.05), chrome);
      post.position.set(sx * 0.575, 2.98, sz * 0.575);
      g.add(post);
    }
    for (const y of [2.38, 3.58]) {
      const fr = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 1.2), chrome);
      fr.position.y = y;
      this.caseLid.add(y > 3 ? fr : new THREE.Group());
      if (y < 3) g.add(fr);
    }
    this.caseLid.position.y = 0;
    g.add(this.caseLid);
    // glow behind the gem
    this.caseGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 2.2),
      new THREE.MeshBasicMaterial({
        map: canvasTex(64, 64, (c, w, h) => {
          const gr = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
          gr.addColorStop(0, 'rgba(170,215,255,0.9)');
          gr.addColorStop(1, 'rgba(170,215,255,0)');
          c.fillStyle = gr;
          c.fillRect(0, 0, w, h);
        }, { srgb: true }),
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.35,
      }),
    );
    this.caseGlow.position.set(0, 2.98, -0.3);
    g.add(this.caseGlow);
    // spotlight on the case
    this.caseSpot = new THREE.SpotLight(0xdfeeff, 260, 12, 0.32, 0.8, 1.6);
    this.caseSpot.position.set(-4.4, 5.8, -0.4);
    this.caseSpot.target.position.set(-5.0, W.floorY + 3.0, -2.5);
    this.group.add(this.caseSpot, this.caseSpot.target);
    // the real Diamond gets its own spot during the finale
    this.finaleSpot = new THREE.SpotLight(0xcfe6ff, 0, 14, 0.3, 0.8, 1.4);
    this.finaleSpot.position.set(0.5, 7.5, 5);
    this.finaleSpot.target.position.set(0, 0.9, 0);
    this.group.add(this.finaleSpot, this.finaleSpot.target);
    this.group.add(g);
  }

  /** Put a gem object (built by the caller) in the case. */
  setCaseGem(gem: THREE.Object3D) {
    this.caseGem = gem;
    gem.position.set(-5.0, W.floorY + 2.5, -2.5);
    gem.scale.setScalar(0.62);
    this.group.add(gem);
  }

  /** Owned diamonds leave the case: the lid lifts, the gem fades, the light goes out. */
  setDiamondOwned(owned: boolean) {
    this.caseOwned = owned;
  }

  /** Finale mood: 0 normal .. 1 the room is nearly dark; the Diamond's own spot comes up. */
  setDim(d: number) {
    this.dim = d;
    this.applyDim();
    this.finaleSpot.intensity = 520 * d;
  }
  private applyDim() {
    const k = 1 - 0.86 * this.dim;
    this.keyLight.intensity = this.keyBase * k;
    this.hemi.intensity = 0.55 * (1 - 0.9 * this.dim);
    this.rim.intensity = 1.5 * (1 - 0.7 * this.dim);
    this.fillLight.intensity = 0.25 * (1 - 0.9 * this.dim);
  }

  /** A powerup just appeared: the magnet flares. */
  pulseMagnet() {
    this.magnetPulse = 1;
  }

  // ---------------------------------------------------------------- lights
  private buildLights(): THREE.SpotLight {
    const g = this.group;
    const key = new THREE.SpotLight(0xffd2a6, 900, 40, 0.58, 0.85, 1.6);
    key.position.set(-4.5, 11, 9);
    key.target.position.set(1.4, 0.5, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 5;
    key.shadow.camera.far = 32;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    key.shadow.radius = 5;
    g.add(key, key.target);

    const hemi = new THREE.HemisphereLight(0x8a96b0, 0x2a2118, 0.55);
    this.hemi = hemi;
    g.add(hemi);

    const rim = new THREE.DirectionalLight(0x8fb0ff, 1.5);
    rim.position.set(8, 6, -6);
    this.rim = rim;
    g.add(rim);

    // low warm bounce from the front so shadows aren't pitch black
    const fill = new THREE.DirectionalLight(0xffd9b0, 0.25);
    fill.position.set(2, 2, 10);
    this.fillLight = fill;
    g.add(fill);
    return key;
  }

  /** `beltVel` in units/s (positive moves objects toward the bin). */
  update(dt: number, beltVel: number, heat01: number, time = 0) {
    this.beltTex.offset.x -= (beltVel * dt) / 0.6;
    // pile
    const target = Math.min(1, this.pileFill);
    const cur = this.pile.scale.y;
    const goal = Math.max(0.001, target * 1.35);
    this.pile.scale.y += (goal - cur) * (1 - Math.exp(-4 * dt));
    this.pile.visible = this.pile.scale.y > 0.02;
    if (this.binShake > 0) {
      this.binShake = Math.max(0, this.binShake - dt * 2.2);
      this.bin.position.y = Math.sin(performance.now() * 0.06) * 0.04 * this.binShake;
    } else this.bin.position.y = 0;
    // the case: gem spins; when owned the lid lifts and the light fades
    this.caseOpen += ((this.caseOwned ? 1 : 0) - this.caseOpen) * (1 - Math.exp(-2.2 * dt));
    this.caseLid.position.y = this.caseOpen * 1.5;
    this.caseLid.visible = this.caseOpen < 0.98;
    this.caseSpot.intensity = 260 * (1 - this.caseOpen) * (1 - 0.9 * this.dim);
    (this.caseGlow.material as THREE.MeshBasicMaterial).opacity = 0.35 * (1 - this.caseOpen);
    if (this.caseGem) {
      this.caseGem.rotation.y = time * 0.5;
      this.caseGem.position.y = W.floorY + 2.5 + Math.sin(time * 1.1) * 0.04 + this.caseOpen * 0.9;
      this.caseGem.visible = this.caseOpen < 0.97;
    }
    this.magnetPulse = Math.max(0, this.magnetPulse - dt * 1.4);
    this.magnetGlow.emissiveIntensity = 0.35 + this.magnetPulse * 4 + Math.sin(time * 3) * 0.08;
    if (this.neon) this.neon.color.setScalar(1.6 + Math.sin(time * 23) * 0.04 + (Math.sin(time * 1.3) > 0.97 ? -0.8 : 0));
    const h = Math.max(0, (heat01 - 0.3) / 0.7);
    this.heatLight.intensity = 9 * h * h;
  }
}
