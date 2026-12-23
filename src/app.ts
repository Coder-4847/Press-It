import { platform } from './platform';
import { gsap } from 'gsap';
import { CONFIG, FINALE, FINISHES, OBJECTS, POWERUPS, UPGRADES, ECON, type ObjectDef } from './config';
import { Sim, type SimEvent } from './game/sim';
import { clearSave, loadSave, writeSave, type SaveData } from './game/save';
import { Renderer2D, type ItemView } from './r2d/renderer';
import { BED_Y, CX, GAUGE, GEO, U, type MachineState } from './r2d/machine';
import { breakItem, cashBurst, Crate, crunch, dust, goldenBurst, leak, materialOf, steam } from './r2d/fx';
import { makeItem, type ItemDef } from './r2d/items';
import { Tutorial, type Spot, type TutorialHost } from './ui/tutorial';
import { AudioEngine, neverThrows } from './audio/audio';
import { Hud, shortMoney } from './ui/hud';
import { Landing } from './ui/landing';
import { FinaleScreen, SettingsMenu, type SettingsValues } from './ui/overlays';

const STEP = 1 / 60;
const KEYS: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Digit6: 5, Digit7: 6, Digit8: 7, Digit9: 8, Digit0: 9, Minus: 10, Equal: 11 };
const DIAMOND = OBJECTS.length - 1;
/** What the title screen crushes, in order. */
const DEMO_ORDER = [2, 0, 1, 3, 4, 5, 6, 8, 9, 10];
/** Bit in the saved `hints`: the first-shift tutorial has been finished or skipped. */
const TUTORIAL_DONE = 8;
const R = Math.random;
/** Seconds from a break until the trapdoor starts to close. */
const TRAP_TIME = 1.02;

interface Exiting {
  def: ObjectDef;
  inst: ItemDef;
  golden: boolean;
  x: number;
  dy: number;
  vy: number;
  rot: number;
  t: number;
  damage: number;
  s: number;
}

export interface AppOpts {
  dev: boolean;
  low: boolean;
  /** Start on this object index, ignoring the save (dev only). */
  startObject: number | null;
  /** Don't read or write the save (tests). */
  fresh: boolean;
  /** Unused by the 2D renderer (kept so URLs and tests keep working). */
  prewarm: boolean;
  /** Show the title screen first. */
  landing: boolean;
  /** Drop to low quality automatically if the frame rate stays low. */
  autoQuality: boolean;
}

type FinaleState = 'idle' | 'freeze' | 'slow' | 'stats';

export class App {
  /** The simulation the renderer is currently showing: `demo` on the title screen, else `real`. */
  sim: Sim;
  readonly real: Sim;
  private demo: Sim;
  r: Renderer2D;
  audio = neverThrows(new AudioEngine());
  hud: Hud;

  private appRoot: HTMLElement;
  private landing: Landing | null = null;
  private landingBlend = 0;
  private settingsMenu: SettingsMenu;
  private finaleScreen: FinaleScreen;
  settings: SettingsValues;
  hints: number;
  private tutorial!: Tutorial;
  paused = false;
  private noSave = false;
  /** the site's own mute switch, on top of the player's */
  private siteMuted = false;

  /** The object on the press right now (null while the belt is empty). */
  private view: { def: ObjectDef; inst: ItemDef; golden: boolean } | null = null;
  /** its height ratio last step, so a break knows how squashed it was */
  private viewS = 1;
  private lever = 0;
  private leverV = 0;
  private leverGlow = 0;
  private leverGlowTo = 0;
  private exiting: Exiting[] = [];
  private crates: Crate[] = [];
  private pressSources = new Set<string>();
  pressing = false;
  private time = 0;
  private acc = 0;
  private last = performance.now();
  private hitStop = 0;
  private flash = 0;
  private flashColor: [number, number, number] = [1, 0.92, 0.8];
  private steamAcc = 0;
  private fxAcc = 0;
  private running = true;
  private fpsFrames = 0;
  private fpsT = 0;
  private shopT = 0;
  private saveT = 0;
  private hiddenAt = 0;
  private demoIdx = 0;
  fps = 60;

  // machine animation state
  private beltOffset = 0;
  private trap = 0;
  private trapT = 0;
  private carryV = 0;
  private binShake = 0;
  private magnetPulse = 0;
  private stampT = 0;

  // finale
  tension = 0;
  private heartAcc = 0;
  fin: { state: FinaleState; t: number } = { state: 'idle', t: 0 };
  timeScale = 1;
  /** Dev slider: extra time scale on top of the finale's. */
  devTimeScale = 1;
  private dimNow = 0;
  private diamondToasted = false;

  constructor(private canvas: HTMLCanvasElement, private hudRoot: HTMLElement, readonly opts: AppOpts) {
    this.appRoot = (canvas.parentElement as HTMLElement) ?? document.body;
    const save: SaveData | undefined = opts.fresh ? undefined : loadSave();
    this.real = new Sim(0, { save });
    if (opts.startObject !== null) {
      this.real.unlocked[opts.startObject] = true;
      this.real.select(opts.startObject);
      this.real.selectedIndex = opts.startObject;
    }
    this.demo = new Sim(DEMO_ORDER[0], { powerups: false });
    this.demo.unlocked.fill(true);
    this.demo.noHeatT = 1e9;
    this.sim = opts.landing ? this.demo : this.real;

    const osReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.settings = {
      volume: save?.volume ?? CONFIG.audio.masterVolume,
      music: save?.music ?? 0.55,
      muted: save?.muted ?? false,
      reducedMotion: save?.reducedMotion ?? osReduced,
      lowQuality: opts.low || (save?.lowQuality ?? false),
    };
    this.hints = save?.hints ?? 0;
    // a returning player who has clearly played doesn't need the tutorial again
    if (this.real.crushed > 8 || Object.values(this.real.levels).some((v) => v > 0)) this.hints = 15;

    this.r = new Renderer2D(canvas);
    this.r.low = this.settings.lowQuality;
    this.r.bits.onHit = (mat, speed, size) => {
      this.audio.debrisHit(mat, speed, size);
      if (size > 60 && speed > 320) this.r.shake(0.1);
    };

    this.r.bits.onToss = () => this.audio.toss();
    this.hud = new Hud(hudRoot, {
      onSelect: (i) => this.select(i),
      onUnlock: (i) => this.sim.unlockObject(i),
      onBuy: (id) => this.sim.buyUpgrade(id),
      onMute: () => {
        this.audio.unlock();
        this.updateSettings({ muted: !this.settings.muted });
        return this.settings.muted;
      },
      onVolume: (v) => this.updateSettings({ volume: v }),
      onCollect: (id) => this.collect(id),
      onPanelWidth: (right, bottom, top) => this.r.setInsets(right, bottom, top),
      onPause: () => this.setPaused(true),
    });
    platform.onMute = (m) => {
      this.siteMuted = m;
      this.applySettings();
    };
    platform.syncMute();
    this.settingsMenu = new SettingsMenu(this.appRoot, this.settings, {
      onChange: (v) => this.updateSettings(v, true),
      onResume: () => this.setPaused(false),
      onReset: () => this.resetProgress(),
      onTutorial: () => {
        this.setPaused(false);
        this.tutorial.start(0.3, true);
      },
    });
    this.finaleScreen = new FinaleScreen(this.appRoot, {
      onPrestige: () => void this.doPrestige(),
      onContinue: () => this.continueAfterFinale(),
    });

    this.hud.avoid = () => {
      const p = this.r.leverPoint(0.5);
      return new DOMRect(p.x - p.r * 1.6, p.y - p.r * 1.8, p.r * 3.2, p.r * 3.6);
    };
    this.tutorial = new Tutorial(this.appRoot, this.tutorialHost());
    this.applySettings();
    // powerups that were running when the page was closed carry on
    for (const p of POWERUPS) if (p.duration > 0 && this.real.active[p.id] > 0) this.hud.startChip(p.id, p.duration * this.real.stats.magnetDuration);
    if (opts.landing) this.hud.setPanel(false, true);
    this.hud.setMoney(this.real.money, 0, true);
    this.hud.setVolume(this.settings.volume);
    this.hud.setMuted(this.settings.muted);
    this.r.resize();
    this.hud.relayout();
    this.refreshShop();

    this.bindInput();
    this.handleEvents(this.sim.update(0, false));
    if (opts.landing) this.mountLanding(save);
    else this.enterPlayInstant();
    const onResize = () => {
      this.r.resize();
      this.hud.relayout();
    };
    window.addEventListener('resize', onResize);
    new ResizeObserver(onResize).observe(canvas);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.hiddenAt = performance.now();
        this.pressSources.clear();
        this.pressing = false;
        this.audio.suspend();
        this.save();
      } else {
        this.last = performance.now();
        if (performance.now() - this.hiddenAt > 15000) this.r.freshScreen();
        else this.r.invalidate();
        if (!this.paused) this.audio.resume();
      }
    });
    window.addEventListener('pagehide', () => this.save());
    window.addEventListener('beforeunload', () => this.save());
    // the canvas draws text in the house fonts: redraw the cached background once they load
    document.fonts?.ready.then(() => this.r.invalidate());
  }

  // ---------------------------------------------------------------- settings, persistence
  save() {
    if (this.opts.fresh || this.noSave) return;
    writeSave({
      ...this.real.toSave(this.settings.volume, this.settings.muted),
      music: this.settings.music,
      reducedMotion: this.settings.reducedMotion,
      lowQuality: this.settings.lowQuality,
      hints: this.hints,
    });
  }

  private updateSettings(v: Partial<SettingsValues>, fromMenu = false) {
    const lowChanged = v.lowQuality !== undefined && v.lowQuality !== this.settings.lowQuality;
    Object.assign(this.settings, v);
    this.applySettings(lowChanged);
    if (!fromMenu) this.settingsMenu.set(v);
    this.hud.setMuted(this.settings.muted);
    this.hud.setVolume(this.settings.volume);
    this.save();
  }

  private applySettings(qualityChanged = false) {
    const s = this.settings;
    this.audio.setVolume(s.volume);
    this.audio.setMuted(s.muted || this.siteMuted);
    this.audio.setMusicLevel(s.music);
    this.r.motion = s.reducedMotion ? 0.2 : 1;
    document.body.classList.toggle('reduced-motion', s.reducedMotion);
    if (qualityChanged) this.r.setLowQuality(s.lowQuality);
  }

  get reduced() {
    return this.settings.reducedMotion;
  }

  setPaused(p: boolean) {
    if (p === this.paused || this.landing) return;
    if (p && (this.fin.state === 'freeze' || this.fin.state === 'slow' || this.fin.state === 'stats')) return;
    this.paused = p;
    platform.play(!p);
    this.pressSources.clear();
    this.pressing = false;
    if (p) {
      this.settingsMenu.show();
      this.audio.suspend();
    } else {
      this.settingsMenu.hide();
      this.audio.resume();
      this.last = performance.now();
      this.save();
    }
  }

  /** Wipe the save and reload into a fresh game. */
  resetProgress() {
    this.noSave = true;
    clearSave();
    location.reload();
  }

  // ---------------------------------------------------------------- landing ↔ play
  private mountLanding(save: SaveData | undefined) {
    document.body.classList.add('landing');
    this.landingBlend = 1;
    const progress = save && save.crushed > 0 ? `$${save.earned.toLocaleString('en-US')} earned · ${save.crushed.toLocaleString('en-US')} crushed` : null;
    this.landing = new Landing(this.appRoot, {
      onPlay: () => void this.startGame(),
      onStamp: () => {
        this.r.shake(0.45);
        this.audio.stamp();
      },
      reducedMotion: this.reduced,
      progress,
      prestige: this.real.prestige,
    });
  }

  /** Straight into the game (dev, tests, `?play=1`). */
  private enterPlayInstant() {
    document.body.classList.remove('landing');
    this.landingBlend = 0;
    this.beginTutorial(0.8);
  }

  /** Play pressed: unlock audio, swap to the real game and glide the view into place. */
  async startGame() {
    const landing = this.landing;
    if (!landing) return;
    this.landing = null;
    this.audio.unlock();
    this.audio.startMusic();
    this.audio.click();
    this.r.bits.reset();
    this.switchTo(this.real);
    document.body.classList.remove('landing');
    document.body.classList.add('entering');
    const dur = this.reduced ? 0.01 : 1.6;
    const st = { b: this.landingBlend };
    gsap.to(st, {
      b: 0, duration: dur, ease: 'power3.inOut',
      onUpdate: () => {
        this.landingBlend = st.b;
      },
      onComplete: () => document.body.classList.remove('entering'),
    });
    this.beginTutorial(dur + 0.3);
    if (!this.tutorial.active) gsap.delayedCall(dur * 0.6, () => this.hud.autoPanel());
    await landing.hide();
    landing.destroy();
  }

  skipLanding() {
    if (this.landing) void this.startGame();
  }

  /** Point the renderer at a different sim. */
  private switchTo(sim: Sim) {
    this.view = null;
    this.sim = sim;
    this.handleEvents(sim.resend());
    this.refreshShop();
    this.hud.setMoney(this.real.money, 0, true);
  }

  // ---------------------------------------------------------------- input
  private setPress(src: string, down: boolean) {
    if (this.landing || this.paused) {
      if (!down) this.pressSources.delete(src);
      return;
    }
    if (down) {
      this.audio.unlock();
      this.audio.startMusic();
      if (!this.pressing) this.audio.lever(true);
      this.pressSources.add(src);
    } else if (this.pressSources.delete(src) && !this.pressSources.size) this.audio.lever(false);
    this.pressing = this.pressSources.size > 0;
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
      const typing = (e.target as HTMLElement)?.tagName === 'INPUT';
      if (this.landing) {
        if ((e.code === 'Enter' || e.code === 'Space') && !typing && (document.querySelector('#playBtn') as HTMLButtonElement | null)?.disabled === false) {
          e.preventDefault();
          void this.startGame();
        }
        return;
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (!e.repeat) this.setPaused(!this.paused);
        return;
      }
      if (this.paused) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) this.setPress('key', true);
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        if (!e.repeat) this.setPress('arrow', true);
      } else if (e.code in KEYS && !e.repeat) {
        const i = KEYS[e.code];
        if (this.sim.unlocked[i]) this.select(i);
        else this.hud.toast('Locked — click it to buy', 'bad');
      } else if (e.code === 'KeyM' && !e.repeat) {
        this.audio.unlock();
        this.updateSettings({ muted: !this.settings.muted });
      } else if (e.code === 'KeyU' && !e.repeat) {
        this.hud.togglePanel();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') this.setPress('key', false);
      if (e.code === 'ArrowDown') this.setPress('arrow', false);
    });
    window.addEventListener('blur', () => {
      this.pressSources.clear();
      this.pressing = false;
    });
  }

  select(i: number) {
    if (this.landing) return;
    this.audio.unlock();
    if (this.sim.select(i)) {
      this.audio.click();
      this.hud.revealChip(i);
      this.refreshShop();
    } else this.hud.toast('Locked', 'bad');
  }

  collect(id: number) {
    this.audio.unlock();
    if (this.sim.collect(id)) {
      this.hud.removeOrb(id, true);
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
        this.checkQuality();
      }
      this.frame(real);
    };
    requestAnimationFrame(tick);
  }

  private slowWindows = 0;
  private autoQualityDone = false;
  /** Six half-second windows in a row under 32 fps (with the tab visible): switch to low quality once. */
  private checkQuality() {
    if (!this.opts.autoQuality || this.autoQualityDone || this.settings.lowQuality || document.hidden || this.paused) {
      this.slowWindows = 0;
      return;
    }
    this.slowWindows = this.fps < 32 ? this.slowWindows + 1 : 0;
    if (this.slowWindows >= 6) {
      this.autoQualityDone = true;
      this.updateSettings({ lowQuality: true });
      this.hud.toast('Switched to low quality for smoother play', 'info');
    }
  }

  private advanceFailed = false;
  frame(real: number) {
    try {
      if (!this.paused) this.advance(real);
    } catch (e) {
      // one bad step must not cost the picture
      if (!this.advanceFailed) console.error(e);
      this.advanceFailed = true;
    }
    this.render();
  }

  /** Advance the world by `real` seconds (honours hit-stop and the finale's slow motion). */
  advance(real: number) {
    this.updateFinale(real);
    let dt = real * this.timeScale * this.devTimeScale;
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
    this.r.update(real);
    this.flash = Math.max(0, this.flash - real * 2.2);
    this.visuals(real);
  }

  /** One fixed simulation step. */
  private step(dt: number) {
    this.time += dt;
    const sim = this.sim;
    const demo = sim === this.demo;
    const frozen = this.fin.state === 'stats';
    const bits = this.r.bits;
    const pb = BED_Y - sim.plateY * U;
    if (!frozen) this.handleEvents(sim.update(dt, demo ? true : this.pressing));
    if (sim.phase !== 'away') this.viewS = sim.shown;
    const pn = BED_Y - sim.plateY * U;
    bits.plate.v = (pn - pb) / dt;
    bits.plate.bottom = pn;
    bits.plate.top = pn - CONFIG.press.plateThickness * U;
    bits.belt = sim.beltVel * U;
    // whatever is still lying on the bed gets shoved along by the next object
    const inst = this.view?.inst;
    bits.pusher = sim.phase === 'rollIn' && inst ? CX + sim.objX * U + (inst.w * this.r.itemScale(sim.def, inst)) / 2 : null;
    // the object is squeezed between the plate and the bed, and sways when the belt stops
    if (inst && sim.phase !== 'away') {
      const k = 1 / this.r.itemScale(sim.def, inst);
      const over = sim.phase === 'ready' ? sim.plateY * U * k : 1e6;
      const v = sim.phase === 'rollIn' ? sim.beltVel * U : 0;
      inst.soft.step(dt, over, Math.max(-9000, Math.min(9000, (this.carryV - v) / dt)) * k * 0.14);
      this.carryV = v;
    }
    // the lever follows the hand (or the robot) with a bit of spring
    this.leverV += ((sim.pressAmount - this.lever) * 700 - this.leverV * 30) * dt;
    this.lever += this.leverV * dt;
    if (demo) sim.noHeatT = 1e9;
    // trapdoor: opens once the bed has tossed the scrap up, shuts before the next object arrives
    if (this.trapT > 0) {
      this.trapT -= dt;
    }
    const wasOpen = this.r.bits.trapOpen;
    const want = this.trapT > 0 && this.trapT < TRAP_TIME - 0.34 ? 1 : 0;
    this.trap += (want - this.trap) * (1 - Math.exp(-(want ? 22 : 16) * dt));
    this.r.bits.trapOpen = this.trap > 0.5;
    if (!wasOpen && this.r.bits.trapOpen && !demo) this.audio.trapdoor();
    this.r.bits.update(dt);
    this.beltOffset += sim.beltVel * U * dt;
    this.binShake = Math.max(0, this.binShake - dt * 1.6);
    this.magnetPulse = Math.max(0, this.magnetPulse - dt * 0.8);
    this.stampT = Math.max(0, this.stampT - dt * 3);
    // steam from the press when it runs hot
    const heat = sim.heat;
    if (heat > CONFIG.heat.warnAt || sim.locked) {
      const rate = sim.locked ? 40 : 8 + 40 * ((heat - CONFIG.heat.warnAt) / (100 - CONFIG.heat.warnAt));
      this.steamAcc += rate * dt;
      while (this.steamAcc >= 1) {
        this.steamAcc -= 1;
        steam(this.r.bits, 1);
      }
    }
    this.powerupFx(dt);
    // sustained crush audio + rumble
    if (sim.contact && sim.phase === 'ready') {
      this.audio.strain(sim.def.kind, sim.strain, sim.damage);
      if (inst) leak(bits, sim.def.kind, inst, sim.objTop * U, sim.damage, sim.strain, dt);
      this.r.rumble(0.04 + 0.1 * sim.damage * sim.strain);
    }
    // heartbeat while the Diamond is under the plate
    if (this.tension > 0.04 && sim === this.real) {
      const [lo, hi] = FINALE.heartbeatBpm;
      this.heartAcc += (dt * (lo + (hi - lo) * this.tension)) / 60;
      if (this.heartAcc >= 1) {
        this.heartAcc -= 1;
        this.audio.heartbeat(this.tension);
        this.r.shake(0.025 + 0.07 * this.tension);
      }
    }
    // crates from the Cash Crate powerup
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      const ev = c.update(dt);
      if (ev === 'landed') {
        this.audio.crateLand();
        this.r.shake(0.2);
        dust(this.r.bits, 0.7);
      } else if (ev === 'opened') {
        cashBurst(this.r.bits, c.x, c.y - 60);
        this.audio.crateOpen();
        this.r.shake(0.14);
        const s = this.r.project(c.center.x, c.center.y);
        this.hud.flyCash(s.x, s.y, 12, (k) => {
          this.audio.coin(k);
          if (k % 3 === 0) this.hud.pulseMoney();
        });
        this.hud.setMoney(this.real.money, 0.7);
      } else if (ev === 'done') {
        this.crates.splice(i, 1);
      }
    }
    // things swapped off the belt slide away to the right and drop
    for (let i = this.exiting.length - 1; i >= 0; i--) {
      const e = this.exiting[i];
      e.t += dt;
      e.x += (Math.max(0, sim.beltVel) * U + 260) * dt;
      if (e.x > GEO.bedX1 + 20) {
        e.vy += 2600 * dt;
        e.dy += e.vy * dt;
        e.rot += 3 * dt;
      }
      if (e.dy > 360 || e.t > 6) this.exiting.splice(i, 1);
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
    if (this.fxAcc < 1 / 30) return;
    this.fxAcc = 0;
    const bits = this.r.bits;
    const pb = BED_Y - this.sim.plateY * U;
    if (a.overdrive > 0) {
      for (let i = 0; i < 2; i++) {
        const side = R() < 0.5 ? -1 : 1;
        bits.emit('spark', CX + side * (250 + R() * 30), pb - 10 - R() * 40, side * (200 + R() * 500), -100 - R() * 400, 0.2 + R() * 0.25, 2 + R() * 2, 1, '#ffd27a', 1, 1800, 1);
      }
    }
    if (a.coolant > 0) steam(bits, 1, true);
    if (a.goldrush > 0 && R() < 0.8) {
      bits.emit('spark', 380 + R() * 640, BED_Y - R() * 20, (R() - 0.5) * 40, -90 - R() * 140, 1 + R() * 0.9, 3, 1, '#ffd75a', 0.9, -20, 0.4);
    }
  }

  refreshNow() {
    this.refreshShop();
    this.hud.setMoney(this.real.money, 0, true);
  }

  private refreshShop() {
    const sim = this.real;
    this.hud.setCrushed(sim.crushed);
    this.hud.refreshShop({ money: sim.money, levels: sim.levels, unlocked: sim.unlocked, current: this.sim === sim ? sim.objIndex : -1, selected: sim.selectedIndex, damage: this.sim === sim ? sim.damage : 0 });
  }

  /** Per-render-frame visual sync (not part of the fixed step). */
  private visuals(real: number) {
    const sim = this.sim;
    const live = sim === this.real;
    const heat01 = sim.heat / 100;
    this.updateMood(real);
    this.tutorial.update(real);
    this.real.powerupsOn = !this.tutorial.active;
    this.real.ordersOn = live && !this.tutorial.active;
    if (live) this.hud.setOrder(this.real.order, this.real.ordersDone);
    platform.play(live && !this.paused && this.fin.state !== 'stats');
    this.leverGlow += (this.leverGlowTo - this.leverGlow) * Math.min(1, real * 6);
    // audio levels
    const moving = Math.min(1, Math.abs(sim.plateVel) / (CONFIG.press.lowerSpeed * 0.9));
    this.audio.update(live ? moving : 0, live && sim.contact ? sim.strain : 0, heat01, sim.beltVel / CONFIG.flow.beltPeak, sim.locked);
    this.audio.setPowerHums(sim.active.overdrive > 0, sim.active.nitro > 0, sim.active.coolant > 0);
    // HUD
    if (live) {
      this.hud.setHeat(sim.heat, sim.locked, CONFIG.heat.riskZone);
      if (sim.locked) this.hud.setBannerProgress((100 - sim.heat) / (100 - CONFIG.heat.unlockAt));
      this.hud.updateChips(sim.active);
      this.updateGoal();
    }
    this.shopT += real;
    if (this.shopT > 0.12) {
      this.shopT = 0;
      this.refreshShop();
    }
  }

  /** Draw the current state. */
  render() {
    const sim = this.sim;
    const real = this.real;
    const levels = sim === real ? real.levels : real.levels;
    const machine: MachineState = {
      plateY: sim.plateY,
      plateVel: sim.plateVel,
      heat: sim.heat,
      locked: sim.locked,
      levels,
      prestige: real.prestige,
      time: this.time,
      pressAmount: sim.pressAmount,
      lever: this.lever,
      leverGlow: this.leverGlow,
      auto: sim === real && sim.stats.autoForce > 0 && sim.autoOn,
      binFill: sim.binFill,
      trap: this.trap,
      beltOffset: this.beltOffset,
      ready: sim.phase === 'ready',
      stamp: this.stampT,
      binShake: this.binShake,
      dim: this.dimNow,
      fx: { overdrive: sim.active.overdrive > 0, coolant: sim.active.coolant > 0, nitro: sim.active.nitro > 0, goldrush: sim.active.goldrush > 0 },
    };
    let item: ItemView | null = null;
    if (this.view && sim.phase !== 'away') {
      item = {
        def: this.view.def,
        inst: this.view.inst,
        x: CX + sim.objX * U,
        damage: sim.damage,
        s: sim.shown,
        strain: sim.strain,
        golden: this.view.golden,
      };
    }
    const exiting: ItemView[] = this.exiting.map((e) => ({
      def: e.def, inst: e.inst, x: e.x, damage: e.damage, s: e.s, strain: 0, golden: e.golden, rot: e.rot, dy: e.dy, alpha: 1 - Math.max(0, e.dy - 120) / 240,
    }));
    const def = this.view?.def ?? OBJECTS[sim.selectedIndex];
    const price = def.finale ? 'PRICELESS' : shortMoney(Math.round(def.payout * (sim === real ? sim.stats.payoutMult : 1)));
    this.r.render({
      machine,
      room: { levels, diamondOwned: real.unlocked[DIAMOND] },
      item,
      exiting,
      crates: this.crates,
      tag: { name: def.name, price, golden: !!this.view?.golden },
      tension: this.tension,
      landing: this.landingBlend,
      dim: this.dimNow,
      flash: this.flash,
      flashColor: this.flashColor,
      magnetPulse: this.magnetPulse,
      time: this.time,
      heat01: sim.heat / 100,
    });
  }

  // ---------------------------------------------------------------- onboarding
  /** Say so once the goal is within reach. */
  private updateGoal() {
    const sim = this.real;
    if (this.diamondToasted || sim.unlocked[DIAMOND] || sim.money < sim.objectCost(DIAMOND)) return;
    this.diamondToasted = true;
    this.hud.toast('You can afford The Diamond. Click it in the strip.', 'good');
    this.hud.revealChip(DIAMOND);
  }

  private beginTutorial(delay: number) {
    if (this.hints & TUTORIAL_DONE) return;
    this.hud.setPanel(false, true);
    this.tutorial.start(delay);
  }

  /** What the tutorial can see and point at. */
  private tutorialHost(): TutorialHost {
    const app = this;
    const at = (x: number, y: number, rx: number, ry: number, round = false): Spot => ({ ...app.r.project(x, y), rx: rx * app.r.scale, ry: ry * app.r.scale, round });
    return {
      get sim() { return app.real; },
      get pressing() { return app.pressing; },
      touch: typeof matchMedia === 'function' && matchMedia('(hover: none)').matches,
      lever: () => {
        const p = app.r.leverPoint(app.lever);
        return { x: p.x, y: p.y, rx: p.r, ry: p.r * (app.r.portrait ? 0.62 : 1), round: true };
      },
      object: () => at(CX, BED_Y - (app.real.objTop * U) / 2, 170, (app.real.objTop * U) / 2 + 14),
      work: () => at(CX, 540, 300, 230),
      dial: () => at(GAUGE.x, GAUGE.y, GAUGE.r, GAUGE.r, true),
      ui: (sel) => {
        const r = app.hudRoot.querySelector(sel)?.getBoundingClientRect();
        return r && r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2, rx: r.width / 2, ry: r.height / 2 } : null;
      },
      panelOpen: () => app.hud.panelIsOpen,
      openPanel: () => app.hud.setPanel(true),
      get narrow() { return app.hud.isSheetMode; },
      busy: () => app.paused || !!app.landing || app.fin.state !== 'idle' || app.tension > 0.03,
      reveal: (n) => {
        document.body.dataset.tut = String(n);
      },
      glow: (k) => {
        app.leverGlowTo = k;
      },
      done: () => {
        app.hints |= TUTORIAL_DONE;
        app.save();
        if (!app.hud.isSheetMode) app.hud.autoPanel();
      },
    };
  }

  // ---------------------------------------------------------------- finale
  /** Tension builds as the Diamond takes damage: the room dims, the music drops, the view pushes in. */
  private updateMood(real: number) {
    const sim = this.sim;
    const diamondUnderPlate = sim === this.real && sim.def.finale && sim.phase === 'ready';
    let target = diamondUnderPlate ? Math.min(1, sim.damage * 1.5) : 0;
    if (this.fin.state === 'freeze' || this.fin.state === 'slow') target = 1;
    else if (this.fin.state === 'stats') target = 0.5;
    const k = target > this.tension ? FINALE.tensionIn : FINALE.tensionOut;
    this.tension += (target - this.tension) * (1 - Math.exp(-k * real));
    if (this.tension < 0.002 && target === 0) this.tension = 0;
    let dim = this.tension * FINALE.dim;
    if (this.fin.state === 'freeze') dim = 0;
    else if (this.fin.state === 'slow') dim = 0.3;
    this.dimNow += (dim - this.dimNow) * (1 - Math.exp(-(this.fin.state === 'slow' ? 1.5 : 6) * real));
    this.audio.setMusicDuck(Math.min(1, this.tension * 1.7));
    // the interface steps back while the room goes dark
    if (this.tension > 0.01 && this.fin.state !== 'stats') this.hudRoot.style.opacity = String(1 - 0.7 * this.tension);
    else if (this.hudRoot.style.opacity) this.hudRoot.style.opacity = '';
  }

  private startFinale() {
    this.fin = { state: 'freeze', t: 0 };
    this.hitStop = Math.max(this.hitStop, (this.reduced ? 120 : FINALE.freezeMs) / 1000);
    this.flash = 1;
    this.flashColor = [0.9, 0.96, 1];
    this.audio.finaleBreak();
    this.heartAcc = 0;
    // shards of light: slow, drifting, long-lived
    for (let i = 0; i < 160; i++) {
      const a = R() * Math.PI * 2;
      const sp = 100 + R() * 700;
      this.r.bits.emit('spark', CX + (R() - 0.5) * 60, BED_Y - 90 - R() * 50, Math.cos(a) * sp, Math.sin(a) * sp * 0.8 - 200, 1.4 + R() * 2.2, 2 + R() * 5, 0.5, R() < 0.5 ? '#dff4ff' : '#a8dcff', 1, 120, 0.5);
    }
  }

  private updateFinale(real: number) {
    const f = this.fin;
    if (f.state === 'idle') {
      this.timeScale = 1;
      this.audio.setMuffle(0);
      return;
    }
    f.t += real;
    if (f.state === 'freeze') {
      this.timeScale = 1;
      if (this.hitStop <= 0) {
        f.state = 'slow';
        f.t = 0;
      }
    } else if (f.state === 'slow') {
      const total = this.reduced ? 0.8 : FINALE.slowSeconds;
      const ramp = Math.min(1, Math.max(0, (f.t - total * 0.55) / (total * 0.45)));
      const slow = this.reduced ? 1 : FINALE.slowScale;
      this.timeScale = slow + (1 - slow) * ramp * ramp;
      this.audio.setMuffle((1 - this.timeScale) * 0.9);
      if (f.t >= FINALE.statsDelay - (this.reduced ? 2.2 : 0.8)) {
        f.state = 'stats';
        f.t = 0;
        this.timeScale = 1;
        this.audio.setMuffle(0);
        this.showStats();
      }
    }
  }

  private showStats() {
    const s = this.real;
    this.save();
    platform.cheer();
    this.finaleScreen.show(
      { time: s.playTime, crushed: s.crushed, earned: s.earned, overheats: s.overheats, prestige: s.prestige, nextBonusPct: Math.round(ECON.prestigeBonus * (s.prestige + 1) * 100) },
      this.reduced,
    );
    this.audio.setMusicDuck(0.4);
  }

  private continueAfterFinale() {
    this.finaleScreen.hide();
    this.fin = { state: 'idle', t: 0 };
    // keep playing: aim the next object at the best paying one rather than another Diamond
    this.real.select(OBJECTS.length - 2);
    this.audio.setMusicDuck(0);
  }

  private async doPrestige() {
    this.finaleScreen.hide();
    await platform.adBreak((on) => this.audio.setMuted(on || this.settings.muted || this.siteMuted));
    this.fin = { state: 'idle', t: 0 };
    this.view = null;
    const events = this.real.prestigeReset();
    this.hud.setMoney(0, 0, true);
    this.refreshShop();
    this.handleEvents(events);
    this.audio.setMusicDuck(0);
    this.hints = 15;
    this.save();
  }

  /** Dev: line up the Diamond so a held press breaks it in about six seconds. */
  devFinale() {
    if (this.landing) this.skipLanding();
    const s = this.real;
    s.unlocked.fill(true);
    s.select(DIAMOND);
    s.heat = 0;
    s.noHeatT = 120;
    s.stats.force = OBJECTS[DIAMOND].toughness / (6 * CONFIG.press.baseForce * s.stats.damageMult);
    this.refreshNow();
  }

  // ---------------------------------------------------------------- events
  private handleEvents(events: SimEvent[]) {
    const sim = this.sim;
    const live = sim === this.real;
    const bits = this.r.bits;
    for (const e of events) {
      switch (e.type) {
        case 'spawn': {
          const def = OBJECTS[e.objIndex];
          this.view = { def, inst: makeItem(def.kind, (R() * 1e9) | 0), golden: !!(e.golden && live) };
          this.viewS = 1;
          if (!live) sim.stats.force = Math.max(1, def.toughness / (CONFIG.press.baseForce * 1.9));
          if (e.golden && live) {
            this.audio.goldenAppear();
            this.hud.toast('Golden object — pays 10×', 'good');
          }
          this.audio.rollIn();
          break;
        }
        case 'discard': {
          if (this.view) {
            this.exiting.push({ def: this.view.def, inst: this.view.inst, s: this.viewS, golden: this.view.golden, x: CX + sim.objX * U, dy: 0, vy: 0, rot: 0, t: 0, damage: 0 });
            this.view = null;
          }
          break;
        }
        case 'impact': {
          const def = OBJECTS[e.objIndex];
          const k = Math.min(1, e.speed / CONFIG.press.lowerSpeed);
          this.audio.impact(0.35 + 0.65 * def.impactShake * 5 * k);
          this.r.shake(def.impactShake * (0.5 + 0.7 * k));
          this.r.thump(0.25 * k);
          dust(bits, k * 0.6);
          if (!this.reduced) this.hitStop = Math.max(this.hitStop, (def.hitStopMs * 0.3) / 1000);
          break;
        }
        case 'yield': {
          // it holds... then gives: a sudden drop, new place every time
          const def = OBJECTS[e.objIndex];
          this.audio.crunch(def.kind, e.k, sim.damage);
          this.r.shake((0.1 + def.impactShake * 0.7) * Math.min(1.6, e.k));
          this.r.thump(0.18 * Math.min(1.6, e.k));
          if (!this.reduced) this.hitStop = Math.max(this.hitStop, 0.012 + 0.018 * e.k);
          if (this.view) crunch(bits, def.kind, this.view.inst, sim.objTop * U, e.k);
          break;
        }
        case 'slam': {
          const def = OBJECTS[e.objIndex];
          const hard = def.mode === 'shatter';
          this.audio.slam(def.kind, hard);
          this.r.thump(hard ? 0.9 : 0.35);
          this.r.shake(def.shake * (hard ? 0.7 : 0.25));
          dust(bits, hard ? 1 : 0.4);
          break;
        }
        case 'break': {
          const def = OBJECTS[e.objIndex];
          const topY = def.height * CONFIG.objectScale * this.viewS * U;
          if (this.view) {
            const inst = this.view.inst;
            breakItem(bits, { kind: def.kind, item: inst, painter: this.r.painter, s: this.viewS, flat: def.minCrush * inst.h, scale: this.r.itemScale(def, inst), golden: this.view.golden, time: this.time, husk: def.mode === 'husk' });
          }
          if (e.golden) {
            goldenBurst(bits, topY);
            this.audio.goldenBreak();
          }
          if (!e.finale) this.audio.breakSound(def.kind, e.risk);
          else this.audio.debrisHit(materialOf(def.kind), 900, 40);
          this.r.shake(def.shake);
          if (!this.reduced && !e.finale) this.hitStop = Math.max(this.hitStop, def.hitStopMs / 1000);
          this.flash = Math.max(this.flash, this.reduced ? 0.02 : def.mode === 'husk' ? 0 : 0.03 + def.shake * 0.05);
          this.flashColor = e.golden ? [1, 0.78, 0.25] : [1, 0.92, 0.8];
          this.view = null;
          this.trapT = TRAP_TIME;
          if (!live) {
            // the title screen just carries on to the next object
            this.demoIdx = (this.demoIdx + 1) % DEMO_ORDER.length;
            this.demo.select(DEMO_ORDER[this.demoIdx]);
            break;
          }
          if (e.finale) {
            this.startFinale();
            break;
          }
          // money
          const p = this.r.project(CX, BED_Y - topY - 50);
          const chips = Math.max(3, Math.min(12, Math.round(2 + Math.log2(e.payout + 1))));
          const tag = e.golden ? 'GOLDEN ×10' : e.goldRush ? 'GOLD RUSH ×2' : e.risk ? `${e.heat >= CONFIG.heat.redZone ? 'RED HOT' : 'HOT'} ×${e.heatBonus.toFixed(2).replace(/0$/, '')}${e.streak > 1 ? ` · STREAK ${e.streak}` : ''}` : undefined;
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
          if (this.view) this.view.inst = makeItem(this.view.def.kind, (R() * 1e9) | 0);
          this.hud.toast('Released — the Diamond healed', 'bad');
          this.flash = Math.max(this.flash, this.reduced ? 0 : 0.03);
          break;
        case 'overheat': {
          if (!live) break;
          this.audio.overheat();
          steam(bits, 40);
          this.r.shake(0.4);
          this.flash = Math.max(this.flash, this.reduced ? 0.02 : 0.1);
          this.flashColor = [1, 0.25, 0.12];
          this.hud.showBanner('Overheated', 'Press locked — cooling');
          break;
        }
        case 'cooled':
          if (!live) break;
          this.audio.cooled();
          this.hud.hideBanner();
          break;
        case 'bottom':
          this.r.shake(0.12);
          break;
        case 'purchase': {
          const u = UPGRADES.find((x) => x.id === e.id)!;
          this.audio.purchase(e.level, u.levels);
          this.r.shake(0.07);
          this.stampT = 1;
          this.hud.flashCard(e.id);
          this.hud.setMoney(sim.money);
          this.refreshShop();
          this.save();
          break;
        }
        case 'unlock': {
          this.audio.unlockObject();
          if (e.objIndex === DIAMOND) this.hud.toast('The Diamond is yours to break. Hold. Do not let go.', 'good');
          else this.hud.toast(`Unlocked ${OBJECTS[e.objIndex].name}`, 'good');
          this.hud.setMoney(sim.money);
          this.refreshShop();
          this.save();
          break;
        }
        case 'binEmptied': {
          bits.empty();
          this.binShake = 1;
          this.audio.binEmpty();
          if (e.bonus > 0 && live) {
            const p = this.r.project((GEO.binX0 + GEO.binX1) / 2, GEO.binTop);
            this.hud.floatText(p.x, p.y, '+$' + e.bonus.toLocaleString('en-US'), { tag: 'BIN BONUS', color: '#ffb27a' });
            this.hud.flyCash(p.x, p.y, 6, (k) => this.audio.coin(k));
            this.hud.setMoney(sim.money, 0.6);
          }
          break;
        }
        case 'orderNew':
          if (live) this.audio.click();
          break;
        case 'orderDone': {
          if (!live) break;
          this.audio.stamp();
          const p = this.hud.finishOrder();
          gsap.delayedCall(0.3, () => {
            this.hud.flyCash(p.x, p.y, 8, (k) => this.audio.coin(k));
            this.hud.setMoney(this.real.money, 0.6);
          });
          this.save();
          break;
        }
        case 'powerupSpawn':
          this.hud.spawnOrb(e.id, e.kind, e.ttl);
          this.audio.powerupAppear();
          this.magnetPulse = 1;
          break;
        case 'powerupExpire':
          this.hud.removeOrb(e.id, false);
          break;
        case 'powerupStart': {
          const def = POWERUPS.find((p) => p.id === e.kind)!;
          this.audio.powerupStart(e.kind);
          this.flashColor = [1, 0.8, 0.3];
          this.flash = Math.max(this.flash, this.reduced ? 0.02 : 0.06);
          this.r.shake(0.12);
          if (e.duration > 0) this.hud.startChip(e.kind, e.duration);
          else this.hud.toast(def.name, 'good');
          if (e.kind === 'coolant') steam(bits, 28, true);
          this.hud.setMoney(sim.money);
          break;
        }
        case 'powerupEnd':
          this.audio.powerupEnd(e.kind);
          break;
        case 'cashCrate': {
          this.crates.push(new Crate(250));
          this.hud.toast(`Cash crate +$${e.amount.toLocaleString('en-US')}`, 'good');
          break;
        }
        case 'prestige': {
          const f = FINISHES[e.count % FINISHES.length];
          this.flash = 1;
          this.flashColor = [1, 0.8, 0.45];
          this.audio.unlockObject();
          this.r.shake(0.3);
          this.hud.toast(`Prestige ${e.count}: +${Math.round(ECON.prestigeBonus * e.count * 100)}% payout, ${f.name} finish`, 'good');
          break;
        }
      }
    }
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
    if (render) this.render();
  }

  pause() {
    this.running = false;
  }
}
