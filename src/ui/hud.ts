import { gsap } from 'gsap';
import { OBJECTS, type ObjectKind } from '../config';

const GLYPHS: Record<ObjectKind, string> = {
  can: '<svg viewBox="0 0 32 32"><path d="M10 7h12v19c0 1.1-2.7 2-6 2s-6-.9-6-2z"/><ellipse cx="16" cy="7" rx="6" ry="1.8"/><path d="M10 12h12M10 22h12"/></svg>',
  duck: '<svg viewBox="0 0 32 32"><path d="M6 20c0-4 3-6 6-6h4c2 0 3-1.5 3-3.5V10a4 4 0 118 0v1l3 1.5-3 1.5V15c0 5-5 9-11 9S6 24 6 20z"/><circle cx="23" cy="9.5" r=".6"/></svg>',
  melon: '<svg viewBox="0 0 32 32"><ellipse cx="16" cy="17" rx="12" ry="9"/><path d="M8 11c3 4 3 10 0 14M16 8v18M24 11c-3 4-3 10 0 14"/></svg>',
  clock: '<svg viewBox="0 0 32 32"><circle cx="16" cy="18" r="9"/><path d="M16 13v5l3 2M8 7l3 3M24 7l-3 3M7 27l2-2M25 27l-2-2"/></svg>',
};

const ICON_SOUND = '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11"/></svg>';
const ICON_MUTE = '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';

export interface HudHandlers {
  onSelect(index: number): void;
  onHold(down: boolean): void;
  onMute(): boolean;
  onVolume(v: number): void;
}

export function formatMoney(v: number): string {
  return '$' + Math.floor(v).toLocaleString('en-US');
}

export class Hud {
  private el: Record<string, HTMLElement> = {};
  private chips: HTMLButtonElement[] = [];
  private cashPool: HTMLElement[] = [];
  private moneyState = { v: 0 };
  private tween: gsap.core.Tween | null = null;
  private gaugeH = 200;

  constructor(private root: HTMLElement, h: HudHandlers) {
    root.innerHTML = `
      <div class="money" id="moneyBox"><span class="lbl">Cash</span><span class="val" id="money">$0</span><span class="rule"></span></div>
      <div class="sound">
        <input class="vol" id="vol" type="range" min="0" max="1" step="0.01" value="0.7" aria-label="Volume" />
        <button class="icon-btn" id="mute" aria-label="Mute">${ICON_SOUND}</button>
      </div>
      <div class="gauge" id="gauge">
        <span class="glbl">HEAT</span>
        <div class="track" id="track"><div class="risk"></div><div class="fill" id="fill"></div><div class="lockmark"></div></div>
        <span class="gval" id="gval">0</span>
        <span class="gnote" id="gnote">+25% RISK</span>
      </div>
      <div class="banner" id="banner"><span id="btxt">Overheated</span><span class="sub" id="bsub">Cooling down</span><span class="bar"><i id="bbar"></i></span></div>
      <div class="hint" id="hint">Hold <kbd>SPACE</kbd> or click and hold to press</div>
      <button class="hold" id="hold" aria-label="Hold to press">HOLD<small>SPACE</small></button>
      <div class="strip" id="strip"></div>
      <div id="floaters"></div>`;
    for (const id of ['moneyBox', 'money', 'mute', 'vol', 'gauge', 'track', 'fill', 'gval', 'gnote', 'banner', 'btxt', 'bsub', 'bbar', 'hint', 'hold', 'strip', 'floaters']) {
      this.el[id] = root.querySelector('#' + id)!;
    }
    // object strip
    OBJECTS.forEach((o, i) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.innerHTML = `${GLYPHS[o.kind]}<span class="nm">${o.name}</span><span class="pay">$${o.payout}</span><span class="key">${i + 1}</span><span class="prog"><i></i></span>`;
      b.addEventListener('click', () => h.onSelect(i));
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      this.el.strip.appendChild(b);
      this.chips.push(b);
    });
    // mute + volume
    (this.el.mute as HTMLButtonElement).addEventListener('click', () => {
      const muted = h.onMute();
      this.el.mute.innerHTML = muted ? ICON_MUTE : ICON_SOUND;
    });
    (this.el.vol as HTMLInputElement).addEventListener('input', (e) => h.onVolume(parseFloat((e.target as HTMLInputElement).value)));
    // hold button
    const hold = this.el.hold;
    const down = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      (e.target as Element).setPointerCapture?.((e as PointerEvent).pointerId);
      h.onHold(true);
    };
    const up = (e: Event) => {
      e.stopPropagation();
      h.onHold(false);
    };
    hold.addEventListener('pointerdown', down);
    hold.addEventListener('pointerup', up);
    hold.addEventListener('pointercancel', up);
    hold.addEventListener('lostpointercapture', up);
    hold.addEventListener('contextmenu', (e) => e.preventDefault());
    this.el.strip.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  // ---------------------------------------------------------------- money
  setMoney(target: number, delay = 0, instant = false) {
    this.tween?.kill();
    if (instant) {
      this.moneyState.v = target;
      this.el.money.textContent = formatMoney(target);
      return;
    }
    this.tween = gsap.to(this.moneyState, {
      v: target,
      duration: Math.min(1.1, 0.4 + Math.log10(Math.max(1, target - this.moneyState.v)) * 0.25),
      delay,
      ease: 'power2.out',
      onUpdate: () => {
        this.el.money.textContent = formatMoney(this.moneyState.v);
      },
    });
  }

  pulseMoney() {
    gsap.fromTo(this.el.moneyBox, { scale: 1.07 }, { scale: 1, duration: 0.35, ease: 'power3.out', overwrite: true });
  }

  moneyCenter() {
    const r = this.el.money.getBoundingClientRect();
    const o = this.root.getBoundingClientRect();
    return { x: r.left - o.left + Math.min(60, r.width * 0.4), y: r.top - o.top + r.height / 2 };
  }

  // ---------------------------------------------------------------- floating things
  private grabCash(): HTMLElement {
    const e = this.cashPool.pop() ?? Object.assign(document.createElement('div'), { className: 'cash' });
    this.el.floaters.appendChild(e);
    return e;
  }

  /** Cash chips burst out of (x,y) and fly to the counter; `onLand(i)` fires per chip. */
  flyCash(x: number, y: number, count: number, onLand: (i: number) => void) {
    const to = this.moneyCenter();
    for (let i = 0; i < count; i++) {
      const e = this.grabCash();
      const ang = Math.random() * Math.PI * 2;
      const dist = 40 + Math.random() * 90;
      const bx = x + Math.cos(ang) * dist;
      const by = y + Math.sin(ang) * dist * 0.6 - 40;
      const rot = (Math.random() - 0.5) * 120;
      gsap.set(e, { x, y, rotation: 0, scale: 0.4, opacity: 0 });
      const tl = gsap.timeline({
        delay: i * 0.035,
        onComplete: () => {
          e.remove();
          this.cashPool.push(e);
          onLand(i);
        },
      });
      tl.to(e, { x: bx, y: by, rotation: rot, scale: 1, opacity: 1, duration: 0.28, ease: 'power3.out' });
      tl.to(e, { x: to.x, y: to.y, rotation: rot + 90, scale: 0.55, duration: 0.55 + Math.random() * 0.25, ease: 'power2.in' }, '+=0.04');
      tl.to(e, { opacity: 0, duration: 0.08 }, '-=0.08');
    }
  }

  floatText(x: number, y: number, text: string, opts: { tag?: string; big?: boolean; color?: string } = {}) {
    const e = document.createElement('div');
    e.className = 'pop num' + (opts.big ? ' big' : '');
    e.innerHTML = `${text}${opts.tag ? `<span class="tag">${opts.tag}</span>` : ''}`;
    if (opts.color) e.style.color = opts.color;
    this.el.floaters.appendChild(e);
    const w = e.offsetWidth;
    gsap.set(e, { x: x - w / 2, y, opacity: 0, scale: 0.7 });
    gsap
      .timeline({ onComplete: () => e.remove() })
      .to(e, { opacity: 1, scale: 1, y: y - 26, duration: 0.22, ease: 'back.out(2)' })
      .to(e, { y: y - 86, duration: 1.1, ease: 'power1.out' }, '<')
      .to(e, { opacity: 0, duration: 0.45, ease: 'power1.in' }, '-=0.45');
  }

  // ---------------------------------------------------------------- gauge & status
  placeGauge(xPx: number, topPx: number, heightPx: number) {
    const g = this.el.gauge;
    g.style.left = xPx + 'px';
    g.style.top = topPx + 'px';
    g.style.height = heightPx + 'px';
    this.gaugeH = Math.max(60, heightPx - 52);
    (this.el.fill as HTMLElement).style.setProperty('--gh', this.gaugeH + 'px');
  }

  setHeat(heat: number, locked: boolean, riskZone: number) {
    this.el.fill.style.height = heat + '%';
    this.el.gval.textContent = String(Math.round(heat));
    this.el.gauge.classList.toggle('locked', locked);
    this.el.gauge.classList.toggle('risky', heat >= riskZone && !locked);
    this.el.hold.classList.toggle('locked', locked);
  }

  showBanner(text: string, sub: string) {
    this.el.btxt.textContent = text;
    this.el.bsub.textContent = sub;
    this.el.banner.classList.add('show');
  }
  hideBanner() {
    this.el.banner.classList.remove('show');
  }
  setBannerProgress(p: number) {
    (this.el.bbar as HTMLElement).style.width = Math.max(0, Math.min(1, p)) * 100 + '%';
  }

  setHold(down: boolean) {
    this.el.hold.classList.toggle('down', down);
  }

  hideHint() {
    this.el.hint.classList.add('hide');
  }

  // ---------------------------------------------------------------- strip
  setSelection(current: number, selected: number, progress: number) {
    this.chips.forEach((c, i) => {
      c.classList.toggle('sel', i === selected);
      c.classList.toggle('cur', i === current);
      c.classList.toggle('queued', i === selected && selected !== current);
      if (i === current) (c.querySelector('.prog i') as HTMLElement).style.width = progress * 100 + '%';
    });
  }
}
