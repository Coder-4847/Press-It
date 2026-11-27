import * as THREE from 'three';
import { CONFIG, OBJECTS } from './config';
import { Sim, heightFraction, type SimEvent } from './game/sim';
import { Stage } from './render/stage';
import { makeMaterials, type Mats } from './render/materials';
import { World } from './render/world';
import { PressModel } from './render/pressModel';
import { createCrushObject, type CrushObject } from './render/objects';
import { DebrisField } from './render/debris';
import { ParticleSystem, Stains } from './render/particles';
import { burst, impactDust, steam, steamBurst, type FxCtx } from './render/breakFx';
import { AudioEngine } from './audio/audio';
import { Hud } from './ui/hud';

const W = CONFIG.world;
const STEP = 1 / 60;

interface Exiting {
  obj: CrushObject;
  x: number;
  t: number;
}

export interface AppOpts {
  dev: boolean;
  low: boolean;
  startObject: number;
}

export class App {
  sim: Sim;
  stage: Stage;
  world: World;
  press: PressModel;
  debris: DebrisField;
  smoke = new ParticleSystem(520, { soft: 1 });
  sparks = new ParticleSystem(220, { additive: true, soft: 1 });
  drops = new ParticleSystem(360, { soft: 0 });
  stains = new Stains(90);
  audio = new AudioEngine();
  hud: Hud;
  fx: FxCtx;
  mats: Mats;

  private view: CrushObject | null = null;
  private exiting: Exiting[] = [];
  private pressSources = new Set<string>();
  private pressing = false;
  private time = 0;
  private acc = 0;
  private last = performance.now();
  private hitStop = 0;
  private flash = 0;
  private flashColor = new THREE.Color(1, 0.92, 0.8);
  private steamAcc = 0;
  private hintShown = true;
  private running = true;
  private fpsFrames = 0;
  private fpsT = 0;
  fps = 60;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();

  constructor(private canvas: HTMLCanvasElement, hudRoot: HTMLElement, readonly opts: AppOpts) {
    this.sim = new Sim(Math.min(OBJECTS.length - 1, Math.max(0, opts.startObject)));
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
    this.stage.resize();

    this.debris.hooks.onHit = (kind, speed) => this.audio.debrisHit(kind, speed);
    this.debris.hooks.onBinFull = () => {
      this.audio.binEmpty();
      this.world.shakeBin(1);
      this.debris.emptyBin();
    };

    this.hud = new Hud(hudRoot, {
      onSelect: (i) => this.select(i),
      onHold: (d) => this.setPress('hud', d),
      onMute: () => {
        this.audio.unlock();
        this.audio.setMuted(!this.audio.isMuted);
        return this.audio.isMuted;
      },
      onVolume: (v) => this.audio.setVolume(v),
    });
    this.hud.setMoney(0, 0, true);

    this.bindInput();
    this.handleEvents(this.sim.update(0, false));
    window.addEventListener('resize', () => this.stage.resize());
    new ResizeObserver(() => this.stage.resize()).observe(canvas);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pressSources.clear();
        this.pressing = false;
        this.hud.setHold(false);
        this.audio.suspend();
      } else {
        this.last = performance.now();
        this.audio.resume();
      }
    });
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
      } else if (e.code.startsWith('Digit') && !e.repeat) {
        const n = parseInt(e.code.slice(5), 10) - 1;
        if (n >= 0) this.select(n);
      } else if (e.code === 'KeyM' && !e.repeat) {
        this.audio.unlock();
        this.audio.setMuted(!this.audio.isMuted);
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
    if (this.sim.select(i)) this.audio.click();
  }

  // ---------------------------------------------------------------- loop
  start() {
    const tick = (now: number) => {
      if (!this.running) return;
      requestAnimationFrame(tick);
      const real = Math.min(CONFIG.fx.maxSlowDt, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      this.fpsFrames++;
      this.fpsT += real;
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
    // sustained crush audio + rumble
    if (sim.contact && sim.phase === 'ready') {
      this.audio.strain(sim.def.kind, sim.strain, sim.damage);
      this.stage.rumble(0.04 + 0.1 * sim.damage * sim.strain);
    }
  }

  /** Per-render-frame visual sync (not part of the fixed step). */
  private visuals(real: number) {
    const sim = this.sim;
    this.world.update(real, sim.beltVel, sim.heat / 100);
    this.world.setFill(this.debris.fill);
    this.world.heatLight.position.y = sim.plateY - 0.25;
    this.press.setPlateY(sim.plateY);
    this.press.setHeat(sim.heat / 100, sim.locked, this.time);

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
    this.audio.update(moving, sim.contact ? sim.strain : 0, sim.heat / 100, sim.beltVel / CONFIG.flow.beltPeak, sim.locked);

    // HUD
    this.hud.setHeat(sim.heat, sim.locked, CONFIG.heat.riskZone);
    if (sim.locked) this.hud.setBannerProgress((100 - sim.heat) / (100 - CONFIG.heat.unlockAt));
    this.hud.setSelection(sim.objIndex, sim.selectedIndex, sim.damage);
  }

  // ---------------------------------------------------------------- events
  private handleEvents(events: SimEvent[]) {
    const sim = this.sim;
    for (const e of events) {
      switch (e.type) {
        case 'spawn': {
          const def = OBJECTS[e.objIndex];
          this.view = createCrushObject(def.kind, def);
          this.view.group.scale.setScalar(CONFIG.objectScale);
          this.view.group.position.set(-W.beltEndX * 2, 0.004, 0);
          this.stage.scene.add(this.view.group);
          this.view.update(0, 1, this.time, 0);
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
          if (def.kind === 'clock') {
            for (let i = 0; i < 6 + e.stage * 3; i++)
              this.sparks.emit({
                x: (Math.random() - 0.5) * 1.2, y: sim.objTop * 0.8, z: 0.4,
                vx: (Math.random() - 0.5) * 7, vy: 2 + Math.random() * 4, vz: 1 + Math.random() * 3,
                life: 0.3 + Math.random() * 0.3, size0: 0.1, size1: 0.02, c0: [4, 2.4, 0.7, 1], c1: [2, 0.5, 0.05, 0], gravity: -16, drag: 0.5,
              });
          }
          break;
        }
        case 'break': {
          const def = OBJECTS[e.objIndex];
          const topY = def.height * CONFIG.objectScale * def.minCrush;
          burst(def.kind, this.fx, topY);
          this.audio.breakSound(def.kind, e.risk);
          this.stage.shake(def.shake);
          this.hitStop = Math.max(this.hitStop, def.hitStopMs / 1000);
          this.flash = Math.max(this.flash, 0.05 + def.shake * 0.12);
          this.flashColor.setRGB(1, 0.92, 0.8);
          if (this.view) {
            this.stage.scene.remove(this.view.group);
            this.view.dispose();
            this.view = null;
          }
          // money
          const p = this.stage.project(this.tmp.set(0, topY + 0.5, 0), this.tmp2);
          const chips = Math.max(3, Math.min(12, Math.round(2 + Math.log2(e.payout + 1))));
          this.hud.floatText(p.x, p.y - 30, '+$' + e.payout.toLocaleString('en-US'), {
            big: true,
            tag: e.risk ? `RISK BONUS ×${CONFIG.heat.riskBonus}` : undefined,
            color: e.risk ? '#ffb27a' : undefined,
          });
          this.hud.flyCash(p.x, p.y, chips, (i) => {
            this.audio.coin(i);
            if (i === chips - 1 || i % 3 === 0) this.hud.pulseMoney();
          });
          this.hud.setMoney(sim.money, 0.5);
          break;
        }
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
