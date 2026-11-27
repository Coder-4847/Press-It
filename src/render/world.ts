import * as THREE from 'three';
import { CONFIG } from '../config';
import { canvasTex, rng, type Mats } from './materials';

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

  constructor(private mats: Mats) {
    this.beltTex = mats.beltTex;
    this.buildRoom();
    this.buildBelt();
    this.pile = this.buildBin();
    this.keyLight = this.buildLights();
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
    for (const [x, z] of [[-5.1, -3.4], [-4.3, -3.9], [8.3, -3.6]] as [number, number][]) {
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
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(2.2, 6.5, 32, 1, true),
      new THREE.MeshBasicMaterial({
        map: canvasTex(4, 128, (c, w, h) => {
          const gr = c.createLinearGradient(0, 0, 0, h);
          gr.addColorStop(0, 'rgba(255,200,140,0.0)');
          gr.addColorStop(0.08, 'rgba(255,200,140,0.22)');
          gr.addColorStop(1, 'rgba(255,200,140,0)');
          c.fillStyle = gr;
          c.fillRect(0, 0, w, h);
        }, { srgb: true }),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        opacity: 0.16,
      }),
    );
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
    const hw = W.binHalfW;
    const hd = W.binHalfD;
    const fy = W.binFloorY;
    const hgt = W.binRimY - fy;
    const t = 0.12;
    b.position.set(W.binX, 0, 0);
    b.add(box(hw * 2, t, hd * 2, binSteel, 0, fy - t / 2, 0));
    b.add(box(hw * 2, hgt, t, binSteel, 0, fy + hgt / 2, -hd)); // back
    b.add(box(t, hgt, hd * 2, binSteel, -hw, fy + hgt / 2, 0)); // left
    b.add(box(t, hgt, hd * 2, binSteel, hw, fy + hgt / 2, 0)); // right
    b.add(box(hw * 2, hgt * 0.62, t, binSteel, 0, fy + hgt * 0.31, hd)); // low front so we can see in
    // orange trim along the rim
    b.add(box(hw * 2 + 0.1, 0.08, 0.2, paintOrange, 0, fy + hgt * 0.62 + 0.02, hd));
    b.add(box(hw * 2 + 0.1, 0.08, 0.2, paintOrange, 0, W.binRimY, -hd));
    for (const s of [-1, 1]) b.add(box(0.2, 0.08, hd * 2 + 0.1, paintOrange, s * hw, W.binRimY, 0));
    // feet
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(box(0.22, 0.16, 0.22, darkSteel, sx * (hw - 0.2), fy - t - 0.08, sz * (hd - 0.2)));
    // corner ribs
    for (const sx of [-1, 1]) b.add(box(0.1, hgt, 0.1, darkSteel, sx * hw, fy + hgt / 2, hd));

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
    g.add(hemi);

    const rim = new THREE.DirectionalLight(0x8fb0ff, 1.5);
    rim.position.set(8, 6, -6);
    g.add(rim);

    // low warm bounce from the front so shadows aren't pitch black
    const fill = new THREE.DirectionalLight(0xffd9b0, 0.25);
    fill.position.set(2, 2, 10);
    g.add(fill);
    return key;
  }

  /** `beltVel` in units/s (positive moves objects toward the bin). */
  update(dt: number, beltVel: number, heat01: number) {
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
    const h = Math.max(0, (heat01 - 0.3) / 0.7);
    this.heatLight.intensity = 9 * h * h;
  }
}
