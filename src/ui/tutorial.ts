// First shift: a short, hands-on tutorial. Each step waits for the player to actually do the
// thing, points at the real object in the scene, and the interface appears as it becomes useful.
import { OBJECTS } from '../config';
import type { Sim } from '../game/sim';
import { unlockCost, upgradeCost } from '../game/upgrades';

export interface Spot {
  x: number;
  y: number;
  /** half size of what's being pointed at */
  rx: number;
  ry: number;
  round?: boolean;
}

export interface TutorialHost {
  sim: Sim;
  pressing: boolean;
  touch: boolean;
  lever(): Spot;
  object(): Spot;
  /** The working area of the press, which notes stay off. */
  work(): Spot;
  dial(): Spot;
  /** A piece of interface by selector, or null if it isn't on screen. */
  ui(selector: string): Spot | null;
  panelOpen(): boolean;
  openPanel(): void;
  narrow: boolean;
  /** Something is in the way (the Diamond, a dialog, the title). */
  busy(): boolean;
  /** What of the interface may show yet. */
  reveal(level: number): void;
  glow(k: number): void;
  done(): void;
}

type StepId = 'pull' | 'hold' | 'save' | 'buy' | 'heat' | 'duck' | 'off';
const ORDER: StepId[] = ['pull', 'hold', 'save', 'buy', 'duck'];
const cash = (n: number) => '$' + Math.floor(n).toLocaleString('en-US');

export class Tutorial {
  private el: HTMLElement;
  private ring: HTMLElement;
  private note: HTMLElement;
  private step: StepId = 'off';
  private t = 0;
  private wait = 0;
  private held = 0;
  private heatDone = false;
  private resumeTo: StepId = 'off';
  private html = '';
  /** which side the note is on, so it doesn't flip back and forth */
  private at = -1;
  private pickNext = -1;
  /** Replayed from the settings: walk through it without needing the first purchases again. */
  private replay = false;
  private base = { crushed: 0, bought: 0 };

  constructor(root: HTMLElement, private h: TutorialHost) {
    const el = document.createElement('div');
    el.id = 'tut';
    el.innerHTML = `<div class="tring"></div>
      <div class="tnote" role="status" aria-live="polite"><span class="ttape"></span><p></p><div class="tbar"><i></i></div><div class="tbtns"><button class="tnext">Got it</button><button class="tskip">Skip tutorial</button></div></div>`;
    root.appendChild(el);
    this.el = el;
    this.ring = el.querySelector('.tring')!;
    this.note = el.querySelector('.tnote')!;
    el.querySelector('.tskip')!.addEventListener('click', () => this.finish());
    el.querySelector('.tnext')!.addEventListener('click', () => this.next());
    for (const b of el.querySelectorAll('button')) b.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  get active() {
    return this.step !== 'off';
  }

  start(delay: number, replay = false) {
    this.replay = replay;
    this.heatDone = false;
    this.base = { crushed: this.h.sim.crushed, bought: this.bought() };
    this.go('pull', delay);
    if (!replay) this.h.reveal(0);
  }

  private bought() {
    return Object.values(this.h.sim.levels).reduce((a, b) => a + b, 0);
  }

  private go(s: StepId, wait = 0.35) {
    this.step = s;
    this.t = 0;
    this.held = 0;
    this.wait = wait;
    this.el.classList.remove('show');
  }

  private next() {
    if (this.step === 'heat') return this.go(this.resumeTo);
    const i = ORDER.indexOf(this.step);
    if (i < 0 || i === ORDER.length - 1) this.finish();
    else this.go(ORDER[i + 1]);
  }

  finish() {
    this.step = 'off';
    this.el.classList.remove('show');
    this.h.glow(0);
    this.h.reveal(3);
    this.h.done();
  }

  update(dt: number) {
    if (this.step === 'off') return;
    const h = this.h, s = h.sim;
    if (h.busy()) {
      this.el.classList.remove('show');
      return;
    }
    if (this.wait > 0) {
      this.wait -= dt;
      return;
    }
    this.t += dt;
    let spot: Spot | null = null;
    let tape = '', text = '', bar = -1, next = this.replay;
    let glow = 0;
    const lever = h.touch ? 'Pull the lever and <b>hold it down</b>.' : 'Pull the lever: hold it with the mouse, or hold <kbd>SPACE</kbd>.';

    // the first time it gets warm is when the dial means something
    if (!this.heatDone && this.step !== 'pull' && this.step !== 'heat' && this.step !== 'hold' && (s.heat >= 34 || (this.replay && this.step === 'buy'))) {
      this.heatDone = true;
      this.resumeTo = this.step;
      this.go('heat', 0);
    }

    switch (this.step) {
      case 'pull':
        tape = 'First shift';
        text = lever;
        spot = h.lever();
        glow = 1;
        if (s.contact) {
          this.held += dt;
          if (this.held > 0.12) this.go('hold', 0);
        }
        break;
      case 'hold': {
        const letGo = !h.pressing && s.phase === 'ready';
        tape = letGo ? 'Not yet' : 'Keep holding';
        text = letGo ? 'It keeps the dents. Pull again to finish it off.' : 'It creaks, it buckles, then it gives.';
        spot = letGo ? h.lever() : h.object();
        glow = letGo ? 1 : 0;
        if (s.crushed > this.base.crushed) this.go('save', 1.3);
        break;
      }
      case 'save': {
        const cost = upgradeCost('force', s.levels.force) ?? 0;
        h.reveal(1);
        tape = 'Payday';
        text = `Scrap pays. Crush a few more and save <b>${cash(cost)}</b> for a stronger press.`;
        spot = h.ui('#moneyBox');
        bar = cost ? Math.min(1, s.money / cost) : 1;
        if (!this.replay && (s.money >= cost || this.bought() > this.base.bought)) this.go('buy', 0.2);
        break;
      }
      case 'buy': {
        h.reveal(2);
        const open = h.panelOpen();
        if (!open && !h.narrow && this.t < dt * 1.5) h.openPanel();
        tape = 'Spend it';
        text = open ? 'Buy <b>Hydraulic force</b>. It gets bolted onto the machine.' : 'Open <b>Requisitions</b> to see what you can buy.';
        spot = open ? h.ui('.card[data-id="force"]') : h.ui('#panelBtn');
        if (this.bought() > this.base.bought) this.go('duck', 0.8);
        break;
      }
      case 'heat':
        tape = 'Watch the heat';
        text = 'Let go to cool down. At <b>100</b> the press locks up. Finish something past <b>75</b> for <b>+25%</b>, and more each time in a row.';
        spot = h.dial();
        next = true;
        if (s.locked || (!this.replay && this.t > 9)) this.go(this.resumeTo);
        break;
      case 'duck': {
        h.reveal(3);
        const i = OBJECTS.findIndex((_o, k) => !s.unlocked[k]);
        if (i < 0 || (!this.replay && s.unlocked.filter(Boolean).length > 1)) return this.finish();
        const cost = unlockCost(i);
        const can = s.money >= cost;
        tape = can ? 'Bigger things' : 'Up next';
        text = can ? `You can afford the <b>${OBJECTS[i].name}</b>. Tap its tag.` : `Tougher objects pay more. The <b>${OBJECTS[i].name}</b> costs <b>${cash(cost)}</b>. The last one is The Diamond.`;
        spot = h.panelOpen() && h.narrow ? null : h.ui(`.chip:nth-child(${i + 1})`);
        bar = can ? -1 : s.money / cost;
        next = true;
        break;
      }
    }
    if (this.wait > 0 || (this.step as StepId) === 'off') return;
    h.glow(glow);
    if (!spot) {
      this.el.classList.remove('show');
      return;
    }
    this.show(spot, tape, text, bar, next);
  }

  private show(s: Spot, tape: string, text: string, bar: number, next: boolean) {
    const html = tape + text;
    if (html !== this.html) {
      this.html = html;
      this.note.querySelector('.ttape')!.textContent = tape;
      this.note.querySelector('p')!.innerHTML = text;
    }
    const b = this.note.querySelector('.tbar') as HTMLElement;
    b.style.display = bar < 0 ? 'none' : '';
    (b.firstElementChild as HTMLElement).style.width = `${Math.max(0, bar) * 100}%`;
    (this.note.querySelector('.tnext') as HTMLElement).style.display = next ? '' : 'none';
    const W = window.innerWidth, H = window.innerHeight;
    const pad = 8;
    const rs = this.ring.style;
    rs.transform = `translate(${s.x - s.rx - pad}px, ${s.y - s.ry - pad}px)`;
    rs.width = `${(s.rx + pad) * 2}px`;
    rs.height = `${(s.ry + pad) * 2}px`;
    rs.borderRadius = s.round ? '50%' : '8px';
    // the note goes on whichever side has room, and never over what it points at
    const nw = this.note.offsetWidth, nh = this.note.offsetHeight, gap = 26, m = 10;
    const cy = Math.min(H - nh - m, Math.max(m, s.y - nh / 2)), cx = Math.min(W - nw - m, Math.max(m, s.x - nw / 2));
    const spots: [number, number][] = [
      [s.x + s.rx + gap, cy],
      [s.x - s.rx - gap - nw, cy],
      [cx, s.y + s.ry + gap],
      [cx, s.y - s.ry - gap - nh],
      [m, H - nh - m],
      [m, m + 12],
      [W - nw - m, H - nh - m],
    ];
    const over = (px: number, py: number, o: Spot, grow: number) =>
      Math.max(0, Math.min(px + nw, o.x + o.rx + grow) - Math.max(px, o.x - o.rx - grow)) * Math.max(0, Math.min(py + nh, o.y + o.ry + grow) - Math.max(py, o.y - o.ry - grow));
    const work = this.h.work();
    let x = cx, y = m, best = Infinity;
    spots.forEach(([px, py], i) => {
      const off = Math.max(0, m - px) + Math.max(0, px + nw - W + m) + Math.max(0, m - py) + Math.max(0, py + nh - H + m);
      const score = off * 1e4 + over(px, py, s, 10) * 6 + over(px, py, work, 0) + (i === 5 ? 4000 : i * 40) + (this.at === i ? -200 : 0);
      if (score < best) {
        best = score;
        [x, y] = [px, py];
        this.pickNext = i;
      }
    });
    this.at = this.pickNext;
    this.note.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) rotate(-0.6deg)`;
    this.el.classList.add('show');
  }
}
