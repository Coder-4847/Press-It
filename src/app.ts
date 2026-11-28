import * as THREE from 'three';
import { CONFIG, OBJECTS, POWERUPS, UPGRADES } from './config';
import { Sim, heightFraction, type SimEvent } from './game/sim';
import type { Levels } from './game/upgrades';
import { loadSave, writeSave } from './game/save';
import { Stage } from './render/stage';
import { makeMaterials, type Mats } from './render/materials';
import { World } from './render/world';
import { PressModel } from './render/pressModel';
import { createCrushObject, type CrushObject } from './render/objects';
import { CashCrate } from './render/crate';
import { DebrisField } from './render/debris';
import { ParticleSystem, Stains } from './render/particles';
import { burst, cashBurst, goldenBurst, impactDust, steam, steamBurst, type FxCtx } from './render/breakFx';
import { AudioEngine } from './audio/audio';
import { Hud } from './ui/hud';

const W = CONFIG.world;
const STEP = 1 / 60;
const KEYS: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Digit6: 5, Digit7: 6, Digit8: 7, Digit9: 8, Digit0: 9, Minus: 10, Equal: 11 };

interface Exiting {
  obj: CrushObject;
  x: number;
  t: number;
}

export interface AppOpts {
  dev: boolean;
  low: boolean;
  /** Start on this object index, ignoring the save (dev only). */
  startObject: number | null;
  /** Don't read or write the save (tests). */
  fresh: boolean;
  /** Compile shaders for every object and upgrade in the background after start. */
  prewarm: boolean;
}

export class App {
  sim: Sim;
  stage: Stage;
  world: World;
  press: PressModel;
  debris: DebrisField;
  smoke = new ParticleSystem(520, { soft: 1 });
  sparks = new ParticleSystem(320, { additive: true, soft: 1 });
  drops = new ParticleSystem(360, { soft: 0 });
  stains = new Stains(90);
  audio = new AudioEngine();
  hud: Hud;
  fx: FxCtx;
  mats: Mats;

  private view: CrushObject | null = null;
  /** The next object, built ahead of time (during the break hit-stop) so spawning never hitches. */
  private nextView: { objId: number; obj: CrushObject } | null = null;
  private alive = true;
  private exiting: Exiting[] = [];
  private crates: CashCrate[] = [];
  private pressSources = new Set<string>();
  private pressing = false;
  private time = 0;
  private acc = 0;
  private last = performance.now();
  private hitStop = 0;
  private flash = 0;
  private flashColor = new THREE.Color(1, 0.92, 0.8);
  private steamAcc = 0;
  private fxAcc = 0;
  private hintShown = true;
  private running = true;
  private fpsFrames = 0;
  private fpsT = 0;
  private shopT = 0;
  private saveT = 0;
  private volume = CONFIG.audio.masterVolume;
  private muted = false;
  fps = 60;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();

  constructor(private canvas: HTMLCanvasElement, hudRoot: HTMLElement, readonly opts: AppOpts) {
    const save = opts.fresh ? undefined : loadSave();
    this.sim = new Sim(0, { save });
    if (opts.startObject !== null) {
      this.sim.unlocked[opts.startObject] = true;
      this.sim.select(opts.startObject);
      this.sim.selectedIndex = opts.startObject;
    }
    if (save) {
      this.volume = save.volume;
      this.muted = save.muted;
    }
    this.audio.setVolume(this.volume);
    this.audio.setMuted(this.muted);

    this.stage = new Stage(canvas, { low: opts.low });
    this.mats = makeMaterials();
    this.world = new World(this.mats);
    this.press = new PressModel(this.mats);
    this.debris = new DebrisField();
    this.fx = { debris: this.debris, smoke: this.smoke, sparks: this.sparks, drops: this.drops };

    this.stage.scene.add(this.world.group, this.press.group, this.debris.group, this.stains.mesh, this.smoke.points, this.drops.points, this.sparks.points);
    this.stage.onResize = (s) => {
      this.smoke.setScale(s);
      this.sparks.setScale(s);
      this.drops.setScale(s);
      this.placeGauge();
    };
    if (opts.low) this.world.keyLight.shadow.mapSize.set(1024, 1024);

    this.debris.hooks.onHit = (kind, speed) => this.audio.debrisHit(kind, speed);

    this.hud = new Hud(hudRoot, {
      onSelect: (i) => this.select(i),
      onUnlock: (i) => this.sim.unlockObject(i),
      onBuy: (id) => this.sim.buyUpgrade(id),
      onHold: (d) => this.setPress('hud', d),
      onMute: () => {
        this.audio.unlock();
        this.setMuted(!this.muted);
        return this.muted;
      },
      onVolume: (v) => {
        this.volume = v;
        this.audio.setVolume(v);
      },
      onCollect: (id) => this.collect(id),
      onPanelWidth: (px) => this.stage.setPanelOffset(px),
    });
    this.hud.setMoney(this.sim.money, 0, true);
    this.hud.setVolume(this.volume);
    this.hud.setMuted(this.muted);
    this.stage.resize();
    this.applyUpgradeVisuals();
    this.refreshShop();
    this.world.setFill(this.sim.binFill);
    this.debris.setFill(this.sim.binFill);

    this.bindInput();
    this.handleEvents(this.sim.update(0, false));
    if (opts.prewarm) void this.prewarm();
    window.addEventListener('resize', () => this.stage.resize());
    new ResizeObserver(() => this.stage.resize()).observe(canvas);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pressSources.clear();
        this.pressing = false;
        this.hud.setHold(false);
        this.audio.suspend();
        this.save();
      } else {
        this.last = performance.now();
        this.audio.resume();
      }
    });
    window.addEventListener('pagehide', () => this.save());
    window.addEventListener('beforeunload', () => this.save());
  }

  // ---------------------------------------------------------------- persistence
  save() {
    if (this.opts.fresh) return;
    writeSave(this.sim.toSave(this.volume, this.muted));
  }

  private setMuted(m: boolean) {
    this.muted = m;
    this.audio.setMuted(m);
    this.hud.setMuted(m);
  }

  // ---------------------------------------------------------------- input
  private setPress(src: string, down: boolean) {
    if (down) {
      this.audio.unlock();
      this.pressSources.add(src);
      if (this.hintShown) {
        this.hintShown = false;
        this.hud.hideHint();
      }
    } else this.pressSources.delete(src);
    this.pressing = this.pressSources.size > 0;
    this.hud.setHold(this.pressing);
  }

  private bindInput() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      c.setPointerCapture(e.pointerId);
      this.setPress('ptr' + e.pointerId, true);
    });
    const up = (e: PointerEvent) => this.setPress('ptr' + e.pointerId, false);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('lostpointercapture', up);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) this.setPress('key', true);
      } else if (e.code in KEYS && !e.repeat) {
        const i = KEYS[e.code];
        if (this.sim.unlocked[i]) this.select(i);
        else this.hud.toast('Locked — click it to buy', 'bad');
      } else if (e.code === 'KeyM' && !e.repeat) {
        this.audio.unlock();
        this.setMuted(!this.muted);
      } else if (e.code === 'KeyU' && !e.repeat) {
        this.hud.togglePanel();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') this.setPress('key', false);
    });
    window.addEventListener('blur', () => {
      this.pressSources.clear();
      this.pressing = false;
      this.hud.setHold(false);
    });
  }

  select(i: number) {
    this.audio.unlock();
    if (this.sim.select(i)) {
      this.audio.click();
      this.hud.revealChip(i);
      this.refreshShop();
    } else this.hud.toast('Locked', 'bad');
  }

  collect(id: number) {
    this.audio.unlock();
    const at = this.hud.orbCenter(id);
    if (this.sim.collect(id)) {
      this.hud.removeOrb(id, true);
      if (at) void at;
      this.handleEvents(this.sim.update(0, this.pressing));
    }
  }

  // ---------------------------------------------------------------- loop
  start() {
    const tick = (now: number) => {
      if (!this.running) return;
      requestAnimationFrame(tick);
      const wall = Math.max(0, (now - this.last) / 1000);
      const real = Math.min(CONFIG.fx.maxSlowDt, wall);
      this.last = now;
      this.fpsFrames++;
      this.fpsT += wall; // wall-clock, so slow frames show up as a low fps instead of hiding in the dt clamp
      if (this.fpsT >= 0.5) {
        this.fps = this.fpsFrames / this.fpsT;
        this.fpsFrames = 0;
        this.fpsT = 0;
      }
      this.frame(real);
    };
    requestAnimationFrame(tick);
  }

  frame(real: number) {
    this.advance(real);
    this.stage.render();
  }

  /** Advance the world by `real` seconds (honours hit-stop). */
  advance(real: number) {
    let dt = real;
    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - real);
      dt = 0;
    }
    this.acc += dt;
    let steps = 0;
    while (this.acc >= STEP && steps < 4) {
      this.step(STEP);
      this.acc -= STEP;
      steps++;
    }
    if (steps === 4) this.acc = 0;
    this.stage.update(real, this.time);
    this.flash = Math.max(0, this.flash - real * 2.2);
    this.stage.setGrade(this.sim.heat / 100, this.flash, this.flashColor);
    this.visuals(real);
  }

  /** One fixed simulation step. */
  private step(dt: number) {
    this.time += dt;
    const sim = this.sim;
    this.handleEvents(sim.update(dt, this.pressing));
    this.debris.update(dt, sim.beltVel);
    this.stains.update(dt, sim.beltVel);
    this.smoke.update(dt);
    this.sparks.update(dt);
    this.drops.update(dt, (x, y, z, i) => {
      if (y <= 0.01 && x > W.beltMinX && x < W.beltEndX && Math.abs(z) < W.beltHalfWidth) {
        const c = this.drops.getColor(i);
        this.stains.add(x, z, 0.14 + Math.random() * 0.26, c[0], c[1], c[2]);
        return true;
      }
      if (x > W.binX - W.binHalfW && x < W.binX + W.binHalfW && y < W.binRimY) return true;
      return y < W.floorY;
    });
    // steam from the press when it runs hot
    const heat = sim.heat;
    if (heat > CONFIG.heat.warnAt || sim.locked) {
      const rate = sim.locked ? 55 : 14 + 70 * ((heat - CONFIG.heat.warnAt) / (100 - CONFIG.heat.warnAt));
      this.steamAcc += rate * dt;
      while (this.steamAcc >= 1) {
        this.steamAcc -= 1;
        const v = this.press.vents[Math.random() < 0.5 ? 0 : 1];
        steam(this.fx, v.x, v.y, v.z, 1);
      }
    }
    this.powerupFx(dt);
    // sustained crush audio + rumble
    if (sim.contact && sim.phase === 'ready') {
      this.audio.strain(sim.def.kind, sim.strain, sim.damage);
      this.stage.rumble(0.04 + 0.1 * sim.damage * sim.strain);
    }
    // crates from the Cash Crate powerup
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      const ev = c.update(dt);
      if (ev === 'landed') {
        this.audio.crateLand();
        this.stage.shake(0.2);
        impactDust(this.fx, 0.7);
      } else if (ev === 'opened') {
        const p = c.group.position;
        cashBurst(this.fx, p.x, 0.9);
        this.audio.crateOpen();
        this.stage.shake(0.14);
        const s = this.stage.project(c.center, this.tmp2);
        this.hud.flyCash(s.x, s.y, 12, (k) => {
          this.audio.coin(k);
          if (k % 3 === 0) this.hud.pulseMoney();
        });
        this.hud.setMoney(sim.money, 0.7);
      } else if (ev === 'done') {
        this.stage.scene.remove(c.group);
        c.dispose();
        this.crates.splice(i, 1);
      }
    }
    // autosave
    this.saveT += dt;
    if (this.saveT >= 5) {
      this.saveT = 0;
      this.save();
    }
  }

  /** Continuous visuals for active powerups. */
  private powerupFx(dt: number) {
    const a = this.sim.active;
    this.fxAcc += dt;
    const tick = this.fxAcc >= 1 / 40;
    if (tick) this.fxAcc = 0;
    if (!tick) return;
    const py = this.sim.plateY;
    if (a.overdrive > 0) {
      for (let i = 0; i < 2; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        this.sparks.emit({
          x: side * (1.15 + Math.random() * 0.5), y: py + 0.7 + Math.random() * 1.6, z: 0.3 + Math.random() * 0.4,
          vx: side * (1 + Math.random() * 3), vy: (Math.random() - 0.3) * 4, vz: Math.random() * 2,
          life: 0.18 + Math.random() * 0.2, size0: 0.1, size1: 0.01, c0: [5, 4, 1.6, 1], c1: [2.5, 1.5, 0.3, 0], drag: 2,
        });
      }
    }
    if (a.coolant > 0) {
      const v = this.press.vents[Math.random() < 0.5 ? 0 : 1];
      this.smoke.emit({
        x: v.x + (Math.random() - 0.5) * 0.4, y: v.y - 0.3, z: v.z + 0.3,
        vx: (Math.random() - 0.5) * 1.2, vy: -0.2 - Math.random() * 0.6, vz: Math.random() * 1.2,
        life: 1.2 + Math.random() * 0.8, size0: 0.3, size1: 1.3, c0: [0.7, 0.88, 1, 0.34], c1: [0.8, 0.92, 1, 0], drag: 1.2,
      });
    }
    if (a.goldrush > 0 && Math.random() < 0.7) {
      this.sparks.emit({
        x: -4 + Math.random() * 8.5, y: Math.random() * 0.4, z: (Math.random() - 0.5) * 2,
        vx: (Math.random() - 0.5) * 0.4, vy: 0.9 + Math.random() * 1.4, vz: 0,
        life: 1 + Math.random() * 0.9, size0: 0.11, size1: 0.01, c0: [3.4, 2.6, 0.7, 0.9], c1: [1.6, 1, 0.2, 0], drag: 0.4,
      });
    }
    if (a.nitro > 0 && Math.abs(this.sim.plateVel) > 2.5) {
      for (let k = 0; k < 3; k++) {
        this.sparks.emit({
          x: (Math.random() - 0.5) * 3.4, y: py + 0.3 + Math.random() * 0.4, z: 0.9 + Math.random() * 0.2,
          vx: 0, vy: 0, vz: 0, life: 0.2, size0: 0.14, size1: 0.02, c0: [2.2, 2.4, 3, 0.6], c1: [1, 1.2, 1.8, 0],
        });
      }
    }
  }

  /** While no object is on the belt, build the one that will roll in next. */
  private prebuildNext() {
    const sim = this.sim;
    if (sim.phase !== 'away') return;
    const want = OBJECTS[sim.selectedIndex];
    if (this.nextView && this.nextView.objId === want.id) return;
    if (this.nextView) {
      this.stage.scene.remove(this.nextView.obj.group);
      this.nextView.obj.dispose();
    }
    const obj = createCrushObject(want.kind, want);
    obj.group.scale.setScalar(CONFIG.objectScale);
    obj.group.position.set(-60, 0, 0);
    obj.group.visible = false;
    this.stage.scene.add(obj.group);
    this.nextView = { objId: want.id, obj };
  }

  /**
   * Compile every shader the game will ever need (all 12 objects, every upgrade variant) a little
   * at a time after start, so the first appearance of anything never stalls a frame.
   */
  private async prewarm() {
    const renderer = this.stage.renderer;
    // Only worth doing when the driver can compile off the main thread; otherwise compiling here
    // would just move the stall to start-up and slow the game, so shaders compile lazily instead.
    if (!renderer.extensions.has('KHR_parallel_shader_compile')) return;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    await wait(1500);
    try {
      // all upgrade visuals at once
      const max = Object.fromEntries(UPGRADES.map((u) => [u.id, u.levels])) as unknown as Levels;
      this.press.setUpgrades(max);
      this.world.setUpgrades(max);
      await renderer.compileAsync(this.stage.scene, this.stage.camera);
      this.applyUpgradeVisuals();
      for (const def of OBJECTS) {
        if (!this.alive) return;
        await wait(350);
        const obj = createCrushObject(def.kind, def);
        obj.group.scale.setScalar(CONFIG.objectScale);
        obj.group.position.set(0, -80, 0);
        this.stage.scene.add(obj.group);
        await renderer.compileAsync(this.stage.scene, this.stage.camera);
        this.stage.scene.remove(obj.group);
        obj.dispose();
      }
    } catch {
      /* compile hints are best-effort */
    }
  }

  private refreshShop() {
    const sim = this.sim;
    this.hud.refreshShop({ money: sim.money, levels: sim.levels, unlocked: sim.unlocked, current: sim.objIndex, selected: sim.selectedIndex, damage: sim.damage });
  }

  private applyUpgradeVisuals() {
    this.press.setUpgrades(this.sim.levels);
    this.world.setUpgrades(this.sim.levels);
  }

  /** Per-render-frame visual sync (not part of the fixed step). */
  private visuals(real: number) {
    const sim = this.sim;
    const heat01 = sim.heat / 100;
    this.world.update(real, sim.beltVel, heat01, this.time);
    this.world.setFill(sim.binFill);
    this.debris.setFill(sim.binFill);
    this.world.heatLight.position.y = sim.plateY - 0.25;
    this.press.setPlateY(sim.plateY);
    this.press.setHeat(heat01, sim.locked, this.time);
    this.press.setFx({ overdrive: sim.active.overdrive > 0, coolant: sim.active.coolant > 0, nitro: sim.active.nitro > 0, goldrush: sim.active.goldrush > 0 });
    this.press.animate(real, this.time, { pressAmount: sim.pressAmount, plateVel: sim.plateVel, heat01, locked: sim.locked, auto: sim.stats.autoForce > 0 && sim.autoOn, objTop: sim.phase === 'ready' ? sim.objTop : 0.9, ready: sim.phase === 'ready' });

    this.prebuildNext();
    if (this.view) {
      const s = heightFraction(sim.def, sim.damage);
      this.view.group.position.set(sim.objX, 0.004, 0);
      this.view.update(sim.damage, s, this.time, sim.strain);
    }
    // objects sliding off the belt after being swapped out
    for (let i = this.exiting.length - 1; i >= 0; i--) {
      const e = this.exiting[i];
      e.t += real;
      e.x += (sim.beltVel + 2.2) * real;
      e.obj.group.position.x = e.x;
      if (e.x > W.beltEndX + 0.2) {
        e.obj.group.position.y -= real * 9;
        e.obj.group.rotation.z -= real * 3;
      }
      if (e.x > W.binX || e.t > 6) {
        this.stage.scene.remove(e.obj.group);
        e.obj.dispose();
        this.exiting.splice(i, 1);
      }
    }

    // audio levels
    const moving = Math.min(1, Math.abs(sim.plateVel) / (CONFIG.press.lowerSpeed * 0.9));
    this.audio.update(moving, sim.contact ? sim.strain : 0, heat01, sim.beltVel / CONFIG.flow.beltPeak, sim.locked);
    this.audio.setPowerHums(sim.active.overdrive > 0, sim.active.nitro > 0, sim.active.coolant > 0);

    // HUD
    this.hud.setHeat(sim.heat, sim.locked, CONFIG.heat.riskZone);
    if (sim.locked) this.hud.setBannerProgress((100 - sim.heat) / (100 - CONFIG.heat.unlockAt));
    this.hud.updateChips(sim.active);
    this.shopT += real;
    if (this.shopT > 0.12) {
      this.shopT = 0;
      this.refreshShop();
    }
  }

  // ---------------------------------------------------------------- events
  private handleEvents(events: SimEvent[]) {
    const sim = this.sim;
    for (const e of events) {
      switch (e.type) {
        case 'spawn': {
          const def = OBJECTS[e.objIndex];
          if (this.nextView && this.nextView.objId === def.id) {
            this.view = this.nextView.obj;
            this.nextView = null;
          } else {
            this.view = createCrushObject(def.kind, def);
            this.view.group.scale.setScalar(CONFIG.objectScale);
            this.stage.scene.add(this.view.group);
          }
          this.view.group.position.set(-W.beltEndX * 2, 0.004, 0);
          this.view.group.visible = true;
          this.view.update(0, 1, this.time, 0);
          if (e.golden) {
            this.view.makeGolden();
            this.audio.goldenAppear();
            this.hud.toast('Golden object — pays 10×', 'good');
          }
          this.audio.rollIn();
          break;
        }
        case 'discard': {
          if (this.view) {
            this.exiting.push({ obj: this.view, x: this.view.group.position.x, t: 0 });
            this.view = null;
          }
          break;
        }
        case 'impact': {
          const def = OBJECTS[e.objIndex];
          const k = Math.min(1, e.speed / CONFIG.press.lowerSpeed);
          this.audio.impact(0.35 + 0.65 * def.impactShake * 5 * k);
          this.stage.shake(def.impactShake * (0.5 + 0.7 * k));
          impactDust(this.fx, k);
          this.hitStop = Math.max(this.hitStop, (def.hitStopMs * 0.3) / 1000);
          break;
        }
        case 'stage': {
          const def = OBJECTS[e.objIndex];
          this.audio.stage(def.kind, e.stage);
          this.stage.shake(0.12 + 0.07 * e.stage + def.impactShake * 0.5);
          this.hitStop = Math.max(this.hitStop, 0.025);
          this.flash = Math.max(this.flash, 0.02);
          const sparky = ['clock', 'tv', 'engine', 'meteor', 'safe'].includes(def.kind);
          if (sparky) {
            const col: [number, number, number, number] = def.kind === 'tv' ? [1.8, 2.6, 4.2, 1] : def.kind === 'meteor' ? [5, 1.8, 0.3, 1] : [4, 2.4, 0.7, 1];
            for (let i = 0; i < 6 + e.stage * 3; i++)
              this.sparks.emit({
                x: (Math.random() - 0.5) * 1.4, y: sim.objTop * 0.8, z: 0.5,
                vx: (Math.random() - 0.5) * 7, vy: 2 + Math.random() * 4, vz: 1 + Math.random() * 3,
                life: 0.3 + Math.random() * 0.3, size0: 0.1, size1: 0.02, c0: col, c1: [col[0] * 0.5, col[1] * 0.2, 0.05, 0], gravity: -16, drag: 0.5,
              });
          }
          break;
        }
        case 'break': {
          const def = OBJECTS[e.objIndex];
          const topY = def.height * CONFIG.objectScale * def.minCrush;
          burst(def.kind, this.fx, topY);
          if (e.golden) {
            goldenBurst(this.fx, topY);
            this.audio.goldenBreak();
          }
          this.audio.breakSound(def.kind, e.risk);
          this.stage.shake(def.shake);
          this.hitStop = Math.max(this.hitStop, def.hitStopMs / 1000);
          this.flash = Math.max(this.flash, 0.05 + def.shake * 0.12);
          this.flashColor.setRGB(1, 0.92, 0.8);
          if (e.golden) this.flashColor.setRGB(1, 0.78, 0.25);
          if (this.view) {
            this.stage.scene.remove(this.view.group);
            this.view.dispose();
            this.view = null;
          }
          if (e.finale) {
            // Phase 3 builds the real finale; for now acknowledge the break.
            this.hud.toast('The Diamond breaks — finale coming in Phase 3', 'good');
            break;
          }
          // money
          const p = this.stage.project(this.tmp.set(0, topY + 0.5, 0), this.tmp2);
          const chips = Math.max(3, Math.min(12, Math.round(2 + Math.log2(e.payout + 1))));
          const tag = e.golden ? 'GOLDEN ×10' : e.goldRush ? 'GOLD RUSH ×2' : e.risk ? `RISK BONUS ×${CONFIG.heat.riskBonus}` : undefined;
          this.hud.floatText(p.x, p.y - 30, '+$' + e.payout.toLocaleString('en-US'), {
            big: true,
            tag,
            color: e.golden || e.goldRush ? '#ffd75a' : e.risk ? '#ffb27a' : undefined,
          });
          this.hud.flyCash(p.x, p.y, chips, (i) => {
            this.audio.coin(i);
            if (i === chips - 1 || i % 3 === 0) this.hud.pulseMoney();
          });
          this.hud.setMoney(sim.money, 0.5);
          break;
        }
        case 'reset':
          this.audio.diamondReset();
          this.hud.toast('Released — the Diamond healed', 'bad');
          this.flash = Math.max(this.flash, 0.03);
          break;
        case 'overheat': {
          this.audio.overheat();
          steamBurst(this.fx, this.press.vents);
          this.stage.shake(0.4);
          this.flash = Math.max(this.flash, 0.1);
          this.flashColor.setRGB(1, 0.25, 0.12);
          this.hud.showBanner('Overheated', 'Press locked — cooling');
          break;
        }
        case 'cooled':
          this.audio.cooled();
          this.hud.hideBanner();
          break;
        case 'bottom':
          this.stage.shake(0.12);
          break;
        case 'purchase': {
          const u = UPGRADES.find((x) => x.id === e.id)!;
          this.applyUpgradeVisuals();
          this.audio.purchase(e.level, u.levels);
          this.stage.shake(0.07);
          this.hud.flashCard(e.id);
          this.hud.setMoney(sim.money);
          this.refreshShop();
          this.press.stamp();
          this.save();
          break;
        }
        case 'unlock': {
          this.audio.unlockObject();
          this.hud.toast(`Unlocked ${OBJECTS[e.objIndex].name}`, 'good');
          this.hud.setMoney(sim.money);
          this.refreshShop();
          this.save();
          break;
        }
        case 'binEmptied': {
          this.debris.emptyBin();
          this.world.shakeBin(1);
          this.audio.binEmpty();
          if (e.bonus > 0) {
            const p = this.stage.project(this.tmp.set(W.binX, 0.6, 0), this.tmp2);
            this.hud.floatText(p.x, p.y, '+$' + e.bonus.toLocaleString('en-US'), { tag: 'BIN BONUS', color: '#ffb27a' });
            this.hud.flyCash(p.x, p.y, 6, (k) => this.audio.coin(k));
            this.hud.setMoney(sim.money, 0.6);
          }
          break;
        }
        case 'powerupSpawn':
          this.hud.spawnOrb(e.id, e.kind, e.ttl);
          this.audio.powerupAppear();
          this.world.pulseMagnet();
          break;
        case 'powerupExpire':
          this.hud.removeOrb(e.id, false);
          break;
        case 'powerupStart': {
          const def = POWERUPS.find((p) => p.id === e.kind)!;
          this.audio.powerupStart(e.kind);
          this.flashColor.setRGB(1, 0.8, 0.3);
          this.flash = Math.max(this.flash, 0.06);
          this.stage.shake(0.12);
          if (e.duration > 0) this.hud.startChip(e.kind, e.duration);
          else this.hud.toast(def.name, 'good');
          if (e.kind === 'coolant') {
            for (const v of this.press.vents) for (let i = 0; i < 14; i++) steam(this.fx, v.x, v.y, v.z, 1);
          }
          this.hud.setMoney(sim.money);
          break;
        }
        case 'powerupEnd':
          this.audio.powerupEnd(e.kind);
          break;
        case 'cashCrate': {
          const crate = new CashCrate(this.mats, -3.4);
          this.stage.scene.add(crate.group);
          this.crates.push(crate);
          this.hud.toast(`Cash crate +$${e.amount.toLocaleString('en-US')}`, 'good');
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------- layout helpers
  private placeGauge() {
    const a = this.stage.project(this.tmp.set(-4.55, -0.2, 0.2), new THREE.Vector3());
    const b = this.stage.project(this.tmp.set(-4.55, 4.9, 0.2), new THREE.Vector3());
    const top = Math.min(a.y, b.y);
    this.hud?.placeGauge(a.x, top - 22, Math.abs(a.y - b.y) + 52);
  }

  // ---------------------------------------------------------------- dev / test hooks
  /** Deterministic stepping for tests and screenshots: advances `seconds` with the given input. */
  devAdvance(seconds: number, pressing = this.pressing, render = true) {
    const prev = this.pressing;
    this.pressing = pressing;
    let t = 0;
    while (t < seconds) {
      const d = Math.min(1 / 30, seconds - t);
      this.advance(d);
      t += d;
    }
    this.pressing = prev;
    if (render) this.stage.render();
  }

  pause() {
    this.running = false;
  }
}
