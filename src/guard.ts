// Notices when the game stops or breaks, says so on screen, and starts the next visit in a simpler
// "safe mode" if the last one froze.

declare const __BUILD__: string;
export const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';

const KEY = 'pressit.running';

export class Guard {
  /** The last visit stopped without closing properly (or ?safe=1). */
  readonly safe: boolean;
  private beatAt = performance.now();
  private savedAt = 0;
  private late = 0;
  private box: HTMLElement | null = null;
  private reported = false;

  constructor(private root: HTMLElement, forceSafe: boolean) {
    let froze = false;
    try {
      const last = Number(localStorage.getItem(KEY));
      // a beat from the last few seconds is another tab playing right now, not a freeze
      froze = last > 0 && Date.now() - last > 3000;
      localStorage.removeItem(KEY);
    } catch {
      /* storage unavailable */
    }
    this.safe = forceSafe || froze;
    window.addEventListener('pagehide', () => this.clear());
    document.addEventListener('visibilitychange', () => {
      this.beatAt = performance.now();
      this.late = 0;
      if (document.hidden) this.clear();
    });
    window.setInterval(() => this.check(), 1000);
    if (this.safe && !forceSafe) this.say('The game stopped last time, so this is safe mode: simpler graphics and no sound. Reload the page for normal mode.', true);
  }

  /** Called every frame. */
  beat() {
    const now = performance.now();
    this.beatAt = now;
    if (this.late) {
      this.late = 0;
      if (!this.reported) this.hide();
    }
    if (now - this.savedAt < 1000 || document.hidden) return;
    this.savedAt = now;
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* storage unavailable */
    }
  }

  /** A frame failed. The first one is shown; the game keeps trying. */
  report(e: unknown) {
    if (this.reported) return;
    this.reported = true;
    console.error(e);
    const err = e instanceof Error ? `${e.name}: ${e.message}\n${(e.stack ?? '').split('\n').slice(0, 4).join('\n')}` : String(e);
    this.say(`Something in the game broke. Reloading usually helps.\n\n${err}\nVersion ${BUILD}`, true);
  }

  private check() {
    if (document.hidden || performance.now() - this.beatAt < 4000) return;
    // two in a row, so waking the computer up doesn't count
    if (++this.late === 2) this.say(`The browser has stopped drawing the game. Try reloading the page.\nVersion ${BUILD}`, false);
  }

  private clear() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* storage unavailable */
    }
  }

  private hide() {
    this.box?.remove();
    this.box = null;
  }

  private say(text: string, closable: boolean) {
    this.hide();
    const d = document.createElement('div');
    d.className = 'notice';
    d.setAttribute('role', 'alert');
    const p = document.createElement('p');
    p.textContent = text;
    d.append(p);
    const b = document.createElement('button');
    b.textContent = closable ? 'OK' : 'Reload';
    b.addEventListener('click', () => (closable ? this.hide() : location.reload()));
    d.append(b);
    this.root.append(d);
    this.box = d;
  }
}
