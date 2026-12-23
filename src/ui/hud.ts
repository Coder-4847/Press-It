import { orderText, type Order } from '../game/orders';
import { gsap } from 'gsap';
import { OBJECTS, POWERUPS, UPGRADES, type ObjectKind, type PowerupId, type UpgradeId } from '../config';
import { describeUpgrade, unlockCost, upgradeCost, type Levels } from '../game/upgrades';

const G = (inner: string) => `<svg viewBox="0 0 32 32">${inner}</svg>`;
export const GLYPHS: Record<ObjectKind, string> = {
  can: G('<path d="M10 7h12v19c0 1.1-2.7 2-6 2s-6-.9-6-2z"/><ellipse cx="16" cy="7" rx="6" ry="1.8"/><path d="M10 12h12M10 22h12"/>'),
  duck: G('<path d="M6 20c0-4 3-6 6-6h4c2 0 3-1.5 3-3.5V10a4 4 0 118 0v1l3 1.5-3 1.5V15c0 5-5 9-11 9S6 24 6 20z"/><circle cx="23" cy="9.5" r=".6"/>'),
  melon: G('<ellipse cx="16" cy="17" rx="12" ry="9"/><path d="M8 11c3 4 3 10 0 14M16 8v18M24 11c-3 4-3 10 0 14"/>'),
  clock: G('<circle cx="16" cy="18" r="9"/><path d="M16 13v5l3 2M8 7l3 3M24 7l-3 3M7 27l2-2M25 27l-2-2"/>'),
  bowling: G('<circle cx="16" cy="16" r="11"/><circle cx="13" cy="11" r="1.3"/><circle cx="18" cy="10.5" r="1.3"/><circle cx="16" cy="15" r="1.5"/>'),
  tv: G('<rect x="4" y="9" width="24" height="17" rx="3"/><rect x="8" y="12.5" width="13" height="10" rx="1.5"/><path d="M12 9l-3-5M18 9l4-5M24 15v1M24 19v1"/>'),
  piggy: G('<path d="M6 17c0-4.5 4-8 10-8 3 0 5 .8 6.500 2l3-1-.5 3.500c1 1 1.500 2.300 1.500 3.500 0 .8-.2 1.500-.6 2L26 22v3h-3.500v-2c-1.500.5-3.500.8-6.500.8s-5-.3-6.500-.8v2H6v-3.500C5 19.800 6 18.500 6 17z"/><circle cx="21.500" cy="14.500" r=".6"/><path d="M13 11.500h4"/>'),
  engine: G('<rect x="5" y="14" width="22" height="11" rx="2"/><path d="M9 14v-4h4v4M15 14v-4h4v4M21 14v-4h3v4M8 25v2M24 25v2M5 19H3M27 19h2"/>'),
  safe: G('<rect x="5" y="5" width="22" height="22" rx="3"/><rect x="9" y="9" width="14" height="14" rx="1.500"/><circle cx="14" cy="16" r="3"/><path d="M19 14v4M9 27v1.500M23 27v1.500"/>'),
  gold: G('<path d="M5 24l3-9h16l3 9z"/><path d="M11 15l1.500-4h7l1.500 4"/>'),
  meteor: G('<path d="M7 12l4-5 6 1 5 4 1 6-3 5-6 2-5-3-2-6z"/><path d="M20 6l2-3M24 9l4-1M26 14l3 1"/><circle cx="13" cy="15" r="1.200"/><circle cx="18" cy="19" r="1"/>'),
  diamond: G('<path d="M8 6h16l5 7-13 15L3 13z"/><path d="M3 13h26M12 6l-3 7 7 15 7-15-3-7M12 6l4 7 4-7"/>'),
};

const PGLYPHS: Record<PowerupId, string> = {
  overdrive: G('<path d="M18 3L7 18h8l-2 11 12-16h-8z"/>'),
  coolant: G('<path d="M16 3v26M5 9.500l22 13M27 9.500L5 22.500M12 5l4 3 4-3M12 27l4-3 4 3"/>'),
  goldrush: G('<ellipse cx="16" cy="10" rx="9" ry="3.500"/><path d="M7 10v6c0 1.900 4 3.500 9 3.500s9-1.600 9-3.500v-6M7 16v6c0 1.900 4 3.500 9 3.500s9-1.600 9-3.500v-6"/>'),
  nitro: G('<path d="M5 8l9 8-9 8M15 8l9 8-9 8"/><path d="M24 11l4 5-4 5"/>'),
  crate: G('<path d="M4 11l12-6 12 6v12l-12 6-12-6z"/><path d="M4 11l12 6 12-6M16 17v12"/>'),
  golden: G('<path d="M16 3l3.800 8.200 9 1-6.700 6.100 1.900 8.900L16 22.500 8 27.200l1.900-8.900L3.200 12.200l9-1z"/>'),
};

const ICON_SOUND = '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.500 9a4 4 0 010 6M18 6.500a8 8 0 010 11"/></svg>';
const ICON_MUTE = '<svg viewBox="0 0 24 24"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/><path d="M16 9.500l5 5M21 9.500l-5 5"/></svg>';
const ICON_WRENCH = '<svg viewBox="0 0 24 24"><path d="M14.500 6.500a4 4 0 005.300 5.300L11 20.500a2.100 2.100 0 01-3-3l8.700-8.700"/><path d="M14.500 6.500l3 3"/></svg>';
const ICON_GEAR = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 3v2.500M12 19v2.500M3 12h2.500M19 12h2.500M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M5.600 18.400l1.800-1.800M16.600 7.400l1.800-1.800"/></svg>';
const SPECIAL = new Set<UpgradeId>(['auto', 'magnet', 'workshop']);
const ICON_LOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>';

export interface HudHandlers {
  onSelect(index: number): void;
  /** Try to buy an object unlock; returns true when bought. */
  onUnlock(index: number): boolean;
  onBuy(id: UpgradeId): boolean;
  onMute(): boolean;
  onVolume(v: number): void;
  onCollect(id: number): void;
  /** Called with the (animated) width in px the upgrade panel occupies on desktop. */
  onPanelWidth(right: number, bottom: number, top: number): void;
  onPause(): void;
}

export interface ShopView {
  money: number;
  levels: Levels;
  unlocked: boolean[];
  current: number;
  selected: number;
  damage: number;
}

export function formatMoney(v: number): string {
  if (v >= 1e10) return shortMoney(v);
  return '$' + Math.floor(v).toLocaleString('en-US');
}

const compact = (n: number) => (n >= 1e12 ? (n / 1e12).toFixed(n >= 1e13 ? 0 : 1) + 'T' : n >= 1e9 ? (n / 1e9).toFixed(n >= 1e10 ? 0 : 1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 2).replace(/\.?0+$/, '') + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n.toLocaleString('en-US'));
export const shortMoney = (n: number) => '$' + compact(n);

interface Orb {
  id: number;
  el: HTMLElement;
  tween: gsap.core.Tween;
}

export class Hud {
  private el: Record<string, HTMLElement> = {};
  private chips: HTMLButtonElement[] = [];
  private cards = new Map<UpgradeId, { el: HTMLButtonElement; lv: HTMLElement; pips: HTMLElement[]; cur: HTMLElement; nxt: HTMLElement; arrow: HTMLElement; cost: HTMLElement; lastLevel: number }>();
  private cashPool: HTMLElement[] = [];
  private moneyState = { v: 0 };
  private tween: gsap.core.Tween | null = null;
  private orbs = new Map<number, Orb>();
  private pchips = new Map<PowerupId, { el: HTMLElement; bar: HTMLElement; time: HTMLElement; total: number }>();
  private panelState = { w: 0 };
  private panelOpen = false;
  private toastTimer: gsap.core.Tween | null = null;

  constructor(private root: HTMLElement, private h: HudHandlers) {
    root.innerHTML = `
      <div class="money" id="moneyBox"><span class="lbl">PETTY CASH</span><span class="val" id="money"></span><span class="sub">OBJECTS CRUSHED <b id="crushed">0</b></span></div>
      <div class="order" id="order" aria-live="polite"><span class="otape">WORK ORDER</span><span class="otext" id="otext"></span><span class="obar"><i id="obar"></i></span><span class="ofoot"><b id="ocount"></b><em id="opay"></em></span><span class="ostamp">DONE</span></div>
      <div class="pchips" id="pchips"></div>
      <div class="topright">
        <div class="sound">
          <input class="vol" id="vol" type="range" min="0" max="1" step="0.01" value="0.7" aria-label="Volume" />
          <button class="icon-btn" id="mute" aria-label="Mute">${ICON_SOUND}</button>
        </div>
        <button class="icon-btn wide" id="panelBtn" aria-label="Requisitions">${ICON_WRENCH}<span>REQUISITIONS</span></button>
        <button class="icon-btn" id="pauseBtn" aria-label="Pause and settings">${ICON_GEAR}</button>
      </div>
      <div class="gauge" id="gauge">
        <span class="glbl">HEAT</span>
        <div class="track" id="track"><div class="risk"></div><div class="fill" id="fill"></div><div class="lockmark"></div></div>
        <span class="gval" id="gval">0</span>
        <span class="gnote" id="gnote">+25% RISK</span>
      </div>
      <div class="banner" id="banner"><span id="btxt">Overheated</span><span class="sub" id="bsub">Cooling down</span><span class="bar"><i id="bbar"></i></span></div>
      <div class="strip" id="strip"></div>
      <aside class="panel" id="panel" aria-label="Upgrades">
        <header><h2>REQUISITIONS</h2><button class="icon-btn small" id="panelClose" aria-label="Close requisitions">×</button></header><p class="pnote">Everything you buy gets bolted onto the machine.</p>
        <div class="cards" id="cards"></div>
      </aside>
      <div class="toast" id="toast"></div>
      <div id="orbs"></div>
      <div id="floaters"></div>`;
    for (const id of ['moneyBox', 'money', 'crushed', 'mute', 'vol', 'gauge', 'track', 'fill', 'gval', 'gnote', 'banner', 'btxt', 'bsub', 'bbar', 'strip', 'floaters', 'panel', 'panelBtn', 'panelClose', 'cards', 'toast', 'orbs', 'pchips', 'order', 'otext', 'obar', 'ocount', 'opay']) {
      this.el[id] = root.querySelector('#' + id)!;
    }
    this.buildStrip();
    this.buildCards();

    (this.el.mute as HTMLButtonElement).addEventListener('click', () => {
      const muted = h.onMute();
      this.setMuted(muted);
    });
    (this.el.vol as HTMLInputElement).addEventListener('input', (e) => h.onVolume(parseFloat((e.target as HTMLInputElement).value)));
    this.el.panelBtn.addEventListener('click', () => this.togglePanel());
    root.querySelector('#pauseBtn')!.addEventListener('click', () => h.onPause());
    this.el.panelClose.addEventListener('click', () => this.setPanel(false));
    for (const id of ['panel', 'panelBtn', 'strip', 'pchips']) this.el[id].addEventListener('pointerdown', (e) => e.stopPropagation());

    // open by default only where there is room beside the scene
    this.setPanel(this.roomForPanel(), true);
    window.addEventListener('resize', () => {
      this.panelState.w = this.panelOpen ? (this.isSheet() ? this.sheetPx() : this.panelPx()) : 0;
      this.applyPanelWidth(this.panelState.w);
    });
  }

  // ---------------------------------------------------------------- layout helpers
  private isSheet() {
    return window.matchMedia('(max-width: 700px), (max-aspect-ratio: 1/1)').matches;
  }
  private roomForPanel() {
    return window.innerWidth >= 880 && !this.isSheet();
  }
  private sheetPx() {
    return Math.min(window.innerHeight * 0.56, 470);
  }
  private panelPx() {
    return Math.min(320, Math.max(262, window.innerWidth * 0.24));
  }
  /** Open the side panel if there's room for it (desktop); closed on phones. */
  autoPanel(instant = false) {
    this.setPanel(this.roomForPanel(), instant);
  }

  get isSheetMode() {
    return this.isSheet();
  }
  /** Space the UI takes from the scene: the side panel on desktop, the strip/sheet on phones. */
  private insets(w: number): { right: number; bottom: number; top: number } {
    const H = this.root.getBoundingClientRect().height;
    if (!this.isSheet()) {
      const stripTop = this.el.strip.getBoundingClientRect().top - this.root.getBoundingClientRect().top;
      return { right: w, bottom: Math.max(0, H - stripTop) + (H < 560 ? -6 : 4), top: H < 560 ? 4 : 58 };
    }
    const stripTop = this.el.strip.getBoundingClientRect().top - this.root.getBoundingClientRect().top;
    const baseBottom = Math.max(0, H - stripTop) + 8;
    // in short landscape the cash plate sits beside the press, not above it
    const wideShort = window.innerWidth / window.innerHeight > 1.3;
    const top = wideShort ? 6 : this.el.moneyBox.getBoundingClientRect().bottom - this.root.getBoundingClientRect().top + 8;
    return { right: 0, bottom: Math.max(baseBottom, w), top };
  }
  private stripTopGap() {
    const r = this.root.getBoundingClientRect();
    return Math.max(0, r.bottom - this.el.strip.getBoundingClientRect().top);
  }
  private applyPanelWidth(w: number) {
    const sheet = this.isSheet();
    this.root.style.setProperty('--panel-w', (sheet ? 0 : w) + 'px');
    const i = this.insets(w);
    // on phones the slip sits on the floor beside the lever, clear of the press
    this.el.order.style.top = sheet ? 'auto' : '';
    this.el.order.style.bottom = sheet ? this.stripTopGap() + 8 + 'px' : '';
    this.el.order.classList.toggle('slim', sheet);
    this.h.onPanelWidth(i.right, i.bottom, i.top);
  }
  /** Re-send the layout insets (after a resize or when the strip moves). */
  relayout() {
    this.applyPanelWidth(this.panelState.w);
  }
  togglePanel() {
    this.setPanel(!this.panelOpen);
  }
  setPanel(open: boolean, instant = false) {
    this.panelOpen = open;
    this.el.panel.classList.toggle('open', open);
    this.el.panelBtn.classList.toggle('active', open);
    const target = open ? (this.isSheet() ? this.sheetPx() : this.panelPx()) : 0;
    if (instant) {
      this.panelState.w = target;
      this.applyPanelWidth(target);
      return;
    }
    gsap.to(this.panelState, { w: target, duration: 0.55, ease: 'power3.inOut', onUpdate: () => this.applyPanelWidth(this.panelState.w) });
  }
  get panelIsOpen() {
    return this.panelOpen;
  }

  setMuted(muted: boolean) {
    this.el.mute.innerHTML = muted ? ICON_MUTE : ICON_SOUND;
  }
  setVolume(v: number) {
    (this.el.vol as HTMLInputElement).value = String(v);
  }

  // ---------------------------------------------------------------- strip
  private buildStrip() {
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='];
    OBJECTS.forEach((o, i) => {
      const b = document.createElement('button');
      b.className = 'chip locked';
      b.innerHTML = `${GLYPHS[o.kind]}<span class="nm">${o.name}</span><span class="pay"></span><span class="key">${keys[i] ?? ''}</span><span class="lk">${ICON_LOCK}</span><span class="prog"><i></i></span>`;
      b.addEventListener('click', () => {
        if (b.classList.contains('locked')) {
          if (this.h.onUnlock(i)) this.h.onSelect(i);
          else this.shake(b);
        } else this.h.onSelect(i);
      });
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      this.el.strip.appendChild(b);
      this.chips.push(b);
    });
  }

  // ---------------------------------------------------------------- upgrade cards
  private buildCards() {
    for (const u of UPGRADES) {
      const el = document.createElement('button');
      el.className = 'card' + (SPECIAL.has(u.id) ? ' special' : '');
      el.dataset.id = u.id;
      el.innerHTML = `
        <div class="ctop"><span class="cname">${u.name}</span><span class="clvl"></span></div>
        <div class="cblurb">${u.blurb}.</div>
        <div class="cvals"><span class="cur"></span><span class="arrow">→</span><span class="nxt"></span></div>
        <div class="crow"><div class="pips${u.levels > 12 ? ' many' : ''}">${Array.from({ length: u.levels }, () => '<i></i>').join('')}</div><span class="cbuy"><i class="led"></i><span class="cost"></span></span></div>`;
      const q = (s: string) => el.querySelector(s) as HTMLElement;
      this.cards.set(u.id, { el, lv: q('.clvl'), pips: Array.from(el.querySelectorAll('.pips i')) as HTMLElement[], cur: q('.cur'), nxt: q('.nxt'), arrow: q('.arrow'), cost: q('.cost'), lastLevel: -1 });
      // click to buy, hold to keep buying
      let holdT: number | undefined;
      let rep: number | undefined;
      const stop = () => {
        window.clearTimeout(holdT);
        window.clearInterval(rep);
      };
      el.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (!this.h.onBuy(u.id)) {
          this.shake(el);
          return;
        }
        holdT = window.setTimeout(() => {
          rep = window.setInterval(() => {
            if (!this.h.onBuy(u.id)) stop();
          }, 95);
        }, 380);
      });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(ev, stop);
      this.el.cards.appendChild(el);
    }
  }

  /** Refresh everything that depends on money / levels / unlocks. Cheap enough to call often. */
  refreshShop(v: ShopView) {
    for (const u of UPGRADES) {
      const c = this.cards.get(u.id)!;
      const lv = v.levels[u.id];
      if (c.lastLevel !== lv) {
        c.lastLevel = lv;
        c.lv.textContent = lv >= u.levels ? 'MAX' : `LV ${lv}/${u.levels}`;
        c.pips.forEach((p, i) => p.classList.toggle('on', i < lv));
        const d = describeUpgrade(u.id, lv);
        c.cur.textContent = d.current;
        c.nxt.textContent = d.next ?? '';
        c.arrow.style.visibility = d.next ? 'visible' : 'hidden';
        c.el.classList.toggle('max', d.next === null);
      }
      const cost = upgradeCost(u.id, lv);
      c.cost.textContent = cost === null ? 'MAXED' : formatMoney(cost);
      const afford = cost !== null && v.money >= cost;
      c.el.classList.toggle('afford', afford);
      c.el.classList.toggle('poor', cost !== null && !afford);
    }
    OBJECTS.forEach((o, i) => {
      const chip = this.chips[i];
      const un = v.unlocked[i];
      chip.classList.toggle('locked', !un);
      chip.classList.toggle('afford', !un && v.money >= unlockCost(i));
      chip.classList.toggle('sel', un && i === v.selected);
      chip.classList.toggle('cur', i === v.current);
      chip.classList.toggle('queued', un && i === v.selected && v.selected !== v.current);
      (chip.querySelector('.pay') as HTMLElement).textContent = un ? (o.finale ? 'FINALE' : '$' + compact(o.payout)) : shortMoney(unlockCost(i));
      if (i === v.current) (chip.querySelector('.prog i') as HTMLElement).style.width = v.damage * 100 + '%';
    });
  }

  /** Scroll the strip so a chip is visible (when it overflows on small screens). */
  revealChip(i: number) {
    this.chips[i]?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }

  flashCard(id: UpgradeId) {
    const c = this.cards.get(id);
    if (c) gsap.fromTo(c.el, { boxShadow: '0 0 0 2px rgba(255,138,61,0.9)' }, { boxShadow: '0 0 0 0px rgba(255,138,61,0)', duration: 0.6, ease: 'power2.out' });
  }

  shake(el: HTMLElement) {
    gsap.fromTo(el, { x: -5 }, { x: 0, duration: 0.4, ease: 'elastic.out(1.2, 0.25)', overwrite: true });
  }

  toast(msg: string, kind: 'info' | 'good' | 'bad' = 'info') {
    const t = this.el.toast;
    t.textContent = msg;
    t.className = 'toast show ' + kind;
    this.toastTimer?.kill();
    this.toastTimer = gsap.delayedCall(2.2, () => t.classList.remove('show'));
  }

  // ---------------------------------------------------------------- money
  private moneyStr = '';
  private renderMoney(v: number) {
    const str = formatMoney(v);
    if (str === this.moneyStr) return;
    this.moneyStr = str;
    this.el.money.innerHTML = [...str].map((c) => (/[0-9]/.test(c) ? `<i>${c}</i>` : `<u>${c}</u>`)).join('');
    this.el.money.setAttribute('aria-label', str);
  }

  setCrushed(n: number) {
    this.el.crushed.textContent = n.toLocaleString('en-US');
  }

  setMoney(target: number, delay = 0, instant = false) {
    this.tween?.kill();
    if (instant) {
      this.moneyState.v = target;
      this.renderMoney(target);
      return;
    }
    this.tween = gsap.to(this.moneyState, {
      v: target,
      duration: Math.min(1.1, 0.4 + Math.log10(Math.max(1, Math.abs(target - this.moneyState.v))) * 0.25),
      delay,
      ease: 'power2.out',
      onUpdate: () => this.renderMoney(this.moneyState.v),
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

  // ---------------------------------------------------------------- work order
  private orderKey = '';
  setOrder(o: Order | null, n: number) {
    const key = o ? `${n}|${o.kind}|${o.got}` : '';
    if (key === this.orderKey) return;
    const grew = this.orderKey.startsWith(`${n}|`) && o;
    this.orderKey = key;
    if (!o) return;
    this.el.otext.textContent = orderText(o);
    this.el.ocount.textContent = `${o.got}/${o.need}`;
    this.el.opay.textContent = '+' + shortMoney(o.reward);
    (this.el.obar as HTMLElement).style.width = (o.got / o.need) * 100 + '%';
    if (grew) gsap.fromTo(this.el.order, { scale: 1.06 }, { scale: 1, duration: 0.35, ease: 'back.out(3)' });
    else {
      this.el.order.classList.remove('done');
      this.el.order.classList.add('show');
      gsap.fromTo(this.el.order, { x: -260, rotation: -7 }, { x: 0, rotation: -1.4, duration: 0.6, ease: 'back.out(1.4)' });
    }
  }
  /** Stamp it, pay it, take it away. Returns where the money comes from. */
  finishOrder(): { x: number; y: number } {
    const e = this.el.order;
    (this.el.obar as HTMLElement).style.width = '100%';
    this.el.ocount.textContent = this.el.ocount.textContent!.replace(/^\d+\/(\d+)$/, '$1/$1');
    e.classList.add('done');
    gsap.fromTo(e.querySelector('.ostamp'), { scale: 2.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.2, ease: 'power3.in' });
    gsap.to(e, { x: -280, rotation: -9, duration: 0.45, delay: 1.5, ease: 'power2.in', onComplete: () => e.classList.remove('show') });
    const r = e.getBoundingClientRect(), o = this.root.getBoundingClientRect();
    return { x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2 };
  }

  // ---------------------------------------------------------------- gauge & status
  placeGauge(xPx: number, topPx: number, heightPx: number) {
    const g = this.el.gauge;
    g.style.left = xPx + 'px';
    g.style.top = topPx + 'px';
    g.style.height = heightPx + 'px';
    (this.el.fill as HTMLElement).style.setProperty('--gh', Math.max(60, heightPx - 52) + 'px');
  }

  setHeat(heat: number, locked: boolean, riskZone: number) {
    this.el.fill.style.height = heat + '%';
    this.el.gval.textContent = String(Math.round(heat));
    this.el.gauge.classList.toggle('locked', locked);
    this.el.gauge.classList.toggle('risky', heat >= riskZone && !locked);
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

  // ---------------------------------------------------------------- powerup orbs + timer chips
  /** Screen area of the lever, kept clear of powerups. */
  avoid: (() => DOMRect) | null = null;
  private reservedRects(): DOMRect[] {
    const out: DOMRect[] = [];
    for (const id of ['moneyBox', 'order', 'pchips', 'strip', 'panel', 'gauge', 'banner']) {
      const e = this.el[id];
      if (!e) continue;
      if (id === 'panel' && !this.panelOpen) continue;
      const r = e.getBoundingClientRect();
      if (r.width > 0) out.push(r);
    }
    if (this.avoid) out.push(this.avoid());
    const tr = this.root.querySelector('.topright');
    if (tr) out.push(tr.getBoundingClientRect());
    return out;
  }

  /** Pick a random spot that never covers a control. */
  safeSpot(size = 72): { x: number; y: number } {
    const o = this.root.getBoundingClientRect();
    const reserved = this.reservedRects();
    const pad = 22;
    const stageW = o.width - (this.panelOpen && !this.isSheet() ? this.panelPx() : 0);
    let best = { x: o.width * 0.3, y: o.height * 0.35 };
    for (let k = 0; k < 60; k++) {
      const x = size / 2 + 14 + Math.random() * (stageW - size - 28);
      const y = o.height * 0.14 + size / 2 + Math.random() * (o.height * 0.62 - size);
      const rect = { left: x - size / 2 - pad, right: x + size / 2 + pad, top: y - size / 2 - pad, bottom: y + size / 2 + pad };
      const hit = reserved.some((r) => rect.left < r.right - o.left && rect.right > r.left - o.left && rect.top < r.bottom - o.top && rect.bottom > r.top - o.top);
      if (!hit) {
        best = { x, y };
        break;
      }
    }
    return best;
  }

  spawnOrb(id: number, kind: PowerupId, ttl: number) {
    const def = POWERUPS.find((p) => p.id === kind)!;
    const size = 72;
    const pos = this.safeSpot(size);
    const el = document.createElement('button');
    el.className = 'orb ' + kind;
    const C = 2 * Math.PI * 31;
    el.innerHTML = `<svg class="ring" viewBox="0 0 72 72"><circle cx="36" cy="36" r="31" stroke-dasharray="${C}" stroke-dashoffset="0"/></svg><span class="oi">${PGLYPHS[kind]}</span><span class="on">${def.name}</span>`;
    el.setAttribute('aria-label', def.name);
    this.el.orbs.appendChild(el);
    gsap.set(el, { x: pos.x - size / 2, y: pos.y - size / 2 });
    gsap.fromTo(el, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(2.2)' });
    const circle = el.querySelector('circle') as SVGCircleElement;
    const tween = gsap.to(circle, { strokeDashoffset: C, duration: ttl, ease: 'none' });
    gsap.to(el.querySelector('.oi'), { y: -3, duration: 0.8, yoyo: true, repeat: -1, ease: 'sine.inOut' });
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.h.onCollect(id);
    });
    this.orbs.set(id, { id, el, tween });
  }

  /** `collected` pops the orb toward the timer area, otherwise it fades away. */
  removeOrb(id: number, collected: boolean) {
    const o = this.orbs.get(id);
    if (!o) return;
    this.orbs.delete(id);
    o.tween.kill();
    o.el.style.pointerEvents = 'none';
    if (collected) gsap.to(o.el, { scale: 1.9, opacity: 0, duration: 0.35, ease: 'power2.out', onComplete: () => o.el.remove() });
    else gsap.to(o.el, { scale: 0.3, opacity: 0, duration: 0.4, ease: 'power2.in', onComplete: () => o.el.remove() });
  }

  orbCenter(id: number) {
    const o = this.orbs.get(id);
    if (!o) return null;
    const r = o.el.getBoundingClientRect();
    const b = this.root.getBoundingClientRect();
    return { x: r.left - b.left + r.width / 2, y: r.top - b.top + r.height / 2 };
  }

  startChip(kind: PowerupId, duration: number) {
    const def = POWERUPS.find((p) => p.id === kind)!;
    let c = this.pchips.get(kind);
    if (!c) {
      const el = document.createElement('div');
      el.className = 'pchip ' + kind;
      el.innerHTML = `<span class="pi">${PGLYPHS[kind]}</span><span class="pn">${def.name}<small>${def.blurb}</small></span><span class="pt num"></span><span class="pb"><i></i></span>`;
      this.el.pchips.appendChild(el);
      c = { el, bar: el.querySelector('.pb i') as HTMLElement, time: el.querySelector('.pt') as HTMLElement, total: duration };
      this.pchips.set(kind, c);
      gsap.fromTo(el, { x: -24, opacity: 0 }, { x: 0, opacity: 1, duration: 0.35, ease: 'power3.out' });
    }
    c.total = duration;
  }

  /** Per frame: remaining seconds per timed powerup. */
  updateChips(active: Record<PowerupId, number>) {
    for (const [kind, c] of this.pchips) {
      const left = active[kind];
      if (left <= 0) {
        this.pchips.delete(kind);
        gsap.to(c.el, { x: -24, opacity: 0, duration: 0.3, ease: 'power2.in', onComplete: () => c.el.remove() });
        continue;
      }
      c.bar.style.width = Math.min(100, (left / c.total) * 100) + '%';
      c.time.textContent = left.toFixed(1) + 's';
    }
  }
}
