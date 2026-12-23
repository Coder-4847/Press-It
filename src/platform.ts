// The site the game is running on. On CrazyGames (its own build, `npm run build:crazygames`) this
// talks to their SDK; everywhere else every call does nothing. The game never waits for it to work.

interface CrazySdk {
  init(): Promise<void>;
  game: {
    gameplayStart(): unknown;
    gameplayStop(): unknown;
    loadingStart(): unknown;
    loadingStop(): unknown;
    happytime(): unknown;
    settings?: { muteAudio?: boolean };
    addSettingsChangeListener?(f: (s?: { muteAudio?: boolean }) => void): void;
  };
  ad: { requestAd(type: 'midgame' | 'rewarded', cb: { adStarted(): void; adFinished(): void; adError(e: unknown): void }): unknown };
}

export const ON_CRAZYGAMES = import.meta.env.MODE === 'crazygames';
const SCRIPT = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';

/** Run an SDK call; failures are the platform's problem, never the player's. */
const safe = (f: () => unknown) => {
  try {
    const p = f();
    if (p instanceof Promise) p.catch(() => {});
  } catch {
    /* ignored */
  }
};

class Platform {
  private sdk: CrazySdk | null = null;
  private playing = false;
  private busy = false;
  onMute: (muted: boolean) => void = () => {};

  async init() {
    if (!ON_CRAZYGAMES) return;
    try {
      await new Promise<void>((ok, bad) => {
        const s = document.createElement('script');
        s.src = SCRIPT;
        s.onload = () => ok();
        s.onerror = () => bad(new Error('sdk'));
        document.head.appendChild(s);
      });
      const sdk = (window as unknown as { CrazyGames?: { SDK?: CrazySdk } }).CrazyGames?.SDK;
      if (!sdk) return;
      await sdk.init();
      this.sdk = sdk;
      safe(() => sdk.game.loadingStop());
      const mute = () => this.onMute(!!sdk.game.settings?.muteAudio);
      safe(() => sdk.game.addSettingsChangeListener?.(mute));
      mute();
      if (this.playing) safe(() => sdk.game.gameplayStart());
    } catch {
      /* blocked or offline: play on without it */
    }
  }

  /** The player is (or isn't) actually playing, as opposed to looking at a menu. */
  play(on: boolean) {
    if (on === this.playing) return;
    this.playing = on;
    const s = this.sdk;
    if (s) safe(() => (on ? s.game.gameplayStart() : s.game.gameplayStop()));
  }

  /** A big moment. */
  cheer() {
    const s = this.sdk;
    if (s) safe(() => s.game.happytime());
  }

  /** A natural break: show an ad if the site has one, then carry on either way. */
  adBreak(mute: (on: boolean) => void): Promise<void> {
    const s = this.sdk;
    if (!s || this.busy) return Promise.resolve();
    this.busy = true;
    return new Promise((done) => {
      let started = false;
      const end = () => {
        clearTimeout(timer);
        if (started) mute(false);
        started = false;
        this.busy = false;
        done();
      };
      // an ad that never answers must not trap the player
      const timer = setTimeout(() => !started && end(), 4000);
      safe(() => s.ad.requestAd('midgame', { adStarted: () => { started = true; mute(true); }, adFinished: end, adError: end }));
    });
  }
}

export const platform = new Platform();
