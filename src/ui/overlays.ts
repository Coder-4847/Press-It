import { BUILD } from '../guard';
import { gsap } from 'gsap';
import { FINISHES } from '../config';

const fmtTime = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};

// ---------------------------------------------------------------- settings / pause
export interface SettingsValues {
  volume: number;
  music: number;
  muted: boolean;
  reducedMotion: boolean;
  lowQuality: boolean;
}

export interface SettingsHandlers {
  onChange(v: SettingsValues): void;
  onResume(): void;
  onReset(): void;
  onTutorial(): void;
}

export class SettingsMenu {
  el: HTMLElement;
  private v: SettingsValues;
  private resetArmed = false;
  open = false;

  constructor(root: HTMLElement, initial: SettingsValues, h: SettingsHandlers) {
    this.v = { ...initial };
    const el = document.createElement('div');
    el.id = 'settings';
    el.className = 'overlay';
    el.innerHTML = `
      <div class="modal" role="dialog" aria-label="Paused">
        <h2>Paused</h2>
        <small class="build">Version ${BUILD}</small>
        <label class="row"><span>Volume</span><input type="range" id="sVol" min="0" max="1" step="0.01" /></label>
        <label class="row"><span>Music</span><input type="range" id="sMus" min="0" max="1" step="0.01" /></label>
        <label class="row sw"><span>Mute everything</span><input type="checkbox" id="sMute" /><i></i></label>
        <label class="row sw"><span>Reduced motion<small>Less shake, no freeze frames or flashes</small></span><input type="checkbox" id="sMotion" /><i></i></label>
        <label class="row sw"><span>Low quality<small>Lower resolution, no film grain, for slower machines</small></span><input type="checkbox" id="sLow" /><i></i></label>
        <div class="btns"><button class="btn primary" id="sResume">Resume</button><button class="btn ghost" id="sReset">Reset progress</button></div>
        <p class="hintline"><button class="linkbtn" id="sTut">Replay the tutorial</button> · <kbd>P</kbd> or <kbd>Esc</kbd> to resume</p>
      </div>`;
    root.appendChild(el);
    this.el = el;
    const q = <T extends HTMLElement>(s: string) => el.querySelector(s) as T;
    const sync = () => {
      q<HTMLInputElement>('#sVol').value = String(this.v.volume);
      q<HTMLInputElement>('#sMus').value = String(this.v.music);
      q<HTMLInputElement>('#sMute').checked = this.v.muted;
      q<HTMLInputElement>('#sMotion').checked = this.v.reducedMotion;
      q<HTMLInputElement>('#sLow').checked = this.v.lowQuality;
    };
    sync();
    const emit = () => h.onChange({ ...this.v });
    q('#sVol').addEventListener('input', (e) => { this.v.volume = parseFloat((e.target as HTMLInputElement).value); emit(); });
    q('#sMus').addEventListener('input', (e) => { this.v.music = parseFloat((e.target as HTMLInputElement).value); emit(); });
    q('#sMute').addEventListener('change', (e) => { this.v.muted = (e.target as HTMLInputElement).checked; emit(); });
    q('#sMotion').addEventListener('change', (e) => { this.v.reducedMotion = (e.target as HTMLInputElement).checked; emit(); });
    q('#sLow').addEventListener('change', (e) => { this.v.lowQuality = (e.target as HTMLInputElement).checked; emit(); });
    q('#sResume').addEventListener('click', () => h.onResume());
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.target === el) h.onResume();
    });
    q('#sTut').addEventListener('click', () => h.onTutorial());
    const reset = q('#sReset');
    reset.addEventListener('click', () => {
      if (!this.resetArmed) {
        this.resetArmed = true;
        reset.textContent = 'Really erase everything?';
        reset.classList.add('danger');
        window.setTimeout(() => {
          this.resetArmed = false;
          reset.textContent = 'Reset progress';
          reset.classList.remove('danger');
        }, 3500);
      } else h.onReset();
    });
  }

  /** Keep the controls in step when settings change elsewhere (e.g. the M key). */
  set(v: Partial<SettingsValues>) {
    Object.assign(this.v, v);
    (this.el.querySelector('#sVol') as HTMLInputElement).value = String(this.v.volume);
    (this.el.querySelector('#sMus') as HTMLInputElement).value = String(this.v.music);
    (this.el.querySelector('#sMute') as HTMLInputElement).checked = this.v.muted;
    (this.el.querySelector('#sMotion') as HTMLInputElement).checked = this.v.reducedMotion;
    (this.el.querySelector('#sLow') as HTMLInputElement).checked = this.v.lowQuality;
  }

  show() {
    this.open = true;
    this.el.classList.add('show');
    gsap.fromTo(this.el.querySelector('.modal'), { y: 16, scale: 0.97, opacity: 0 }, { y: 0, scale: 1, opacity: 1, duration: 0.3, ease: 'power3.out' });
  }
  hide() {
    this.open = false;
    this.el.classList.remove('show');
  }
}

// ---------------------------------------------------------------- finale stats
export interface FinaleStats {
  time: number;
  crushed: number;
  earned: number;
  overheats: number;
  prestige: number;
  nextBonusPct: number;
}

export class FinaleScreen {
  el: HTMLElement;
  constructor(root: HTMLElement, h: { onPrestige(): void; onContinue(): void }) {
    const el = document.createElement('div');
    el.id = 'finale';
    el.className = 'overlay finale';
    el.innerHTML = `
      <div class="fcard" role="dialog" aria-label="The Diamond breaks">
        <p class="kicker">Run complete</p>
        <h2>The Diamond breaks</h2>
        <div class="fstats">
          <div><b class="num" id="fTime">0:00</b><span>Time</span></div>
          <div><b class="num" id="fCrushed">0</b><span>Objects crushed</span></div>
          <div><b class="num" id="fEarned">$0</b><span>Money earned</span></div>
          <div><b class="num" id="fHeat">0</b><span>Overheats</span></div>
        </div>
        <div class="prestige">
          <h3>Prestige</h3>
          <p id="fPrestigeText"></p>
        </div>
        <div class="btns"><button class="btn primary big" id="fPrestige">Prestige</button><button class="btn ghost" id="fContinue">Keep playing</button></div>
      </div>`;
    root.appendChild(el);
    this.el = el;
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    (el.querySelector('#fPrestige') as HTMLElement).addEventListener('click', () => h.onPrestige());
    (el.querySelector('#fContinue') as HTMLElement).addEventListener('click', () => h.onContinue());
  }

  show(s: FinaleStats, reduced: boolean) {
    const q = (id: string) => this.el.querySelector(id) as HTMLElement;
    q('#fTime').textContent = fmtTime(s.time);
    q('#fCrushed').textContent = s.crushed.toLocaleString('en-US');
    q('#fEarned').textContent = '$' + Math.floor(s.earned).toLocaleString('en-US');
    q('#fHeat').textContent = String(s.overheats);
    const fin = FINISHES[(s.prestige + 1) % FINISHES.length];
    q('#fPrestigeText').innerHTML = `Start over with a permanent <b>+${s.nextBonusPct}% payout</b> and a new press finish: <b>${fin.name}</b>. You keep nothing else, so go faster this time.`;
    this.el.classList.add('show');
    const items = this.el.querySelectorAll('.kicker, h2, .fstats > div, .prestige, .btns');
    if (reduced) gsap.set(items, { opacity: 1 });
    else gsap.fromTo(items, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.7, stagger: 0.12, ease: 'power3.out' });
  }

  hide() {
    this.el.classList.remove('show');
  }
}
