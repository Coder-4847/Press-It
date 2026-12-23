import { gsap } from 'gsap';
import { OBJECTS } from '../config';
import { GLYPHS } from './hud';

export interface LandingOpts {
  onPlay: () => void;
  /** Fired the instant the plate hits the wordmark (shake + thud). */
  onStamp: () => void;
  reducedMotion: boolean;
  /** e.g. "$12,400 earned · 38 crushed" for returning players. */
  progress: string | null;
  prestige: number;
}

const HOWTO = [
  { n: '01', t: 'Pull the lever', d: 'Hold the lever on the wall with a finger or the mouse, or hold Space. The plate comes down and crushes. Let go and it lifts. The dents stay.' },
  { n: '02', t: 'Watch the heat', d: 'Crushing builds heat. At 100 the press locks and has to cool. Break something above 75 for a 25% bonus.' },
  { n: '03', t: 'Spend it', d: 'Cash buys upgrades and unlocks tougher objects. Everything you buy shows up on the machine.' },
];

const SHOP = [
  { t: 'Pistons that grow', d: 'Thicker cylinders, more hoses, chrome rods and motion trails.' },
  { t: 'Fans, frost and tungsten', d: 'A cooling fan that multiplies, ice on the cylinders, spiked and diamond-tipped plates.' },
  { t: 'A robot on the lever', d: 'Buy Auto Press and an arm bolts itself next to the machine and works the lever for you.' },
  { t: 'A workshop that fills up', d: 'Work lights, tool boards, posters, an epoxy floor and a neon sign.' },
];

/** The title screen: the live press behind a stamped wordmark, then a how-to below the fold. */
export class Landing {
  el: HTMLElement;
  private tl: gsap.core.Timeline | null = null;

  constructor(root: HTMLElement, private o: LandingOpts) {
    const el = document.createElement('div');
    el.id = 'landing';
    el.innerHTML = `
      <div class="shade"></div>
      <section class="hero">
        <div class="brand">
          <div class="stage" id="wordStage">
            <div class="plate" id="stampPlate"><i></i></div>
            <h1 class="word" id="word" aria-label="Press It"><span class="w1">PRESS</span><span class="w2">IT</span></h1>
            <div class="dust" id="dust"></div>
          </div>
          <p class="tag">Crush things. Earn money. Break <b>The Diamond</b>.</p>
          <button class="play" id="playBtn" disabled><span>${o.progress ? 'CONTINUE' : 'PLAY'}</span></button>
          <p class="resume" id="resume">${o.progress ?? ''}${o.prestige > 0 ? `${o.progress ? ' · ' : ''}Prestige ${o.prestige}` : ''}</p>
        </div>
        <button class="cue" id="cue" aria-label="How it works">How it works<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>
      </section>
      <section class="info" id="info">
        <div class="wrap">
          <h2>How it works</h2>
          <div class="steps">${HOWTO.map((s) => `<div class="step"><span class="n num">${s.n}</span><h3>${s.t}</h3><p>${s.d}</p></div>`).join('')}</div>
        </div>
        <div class="wrap">
          <h2>What you'll crush</h2>
          <div class="lineup">${OBJECTS.map((ob, i) => {
            const last = i === OBJECTS.length - 1;
            const name = i < 4 ? ob.name : last ? 'The Diamond' : '???';
            return `<div class="sil${last ? ' gem' : ''}${i < 4 ? ' known' : ''}">${GLYPHS[ob.kind]}<b class="num">${String(i + 1).padStart(2, '0')}</b><span>${name}</span></div>`;
          }).join('')}</div>
        </div>
        <div class="wrap">
          <h2>What you'll build</h2>
          <div class="shop">${SHOP.map((s) => `<div class="card2"><h3>${s.t}</h3><p>${s.d}</p></div>`).join('')}</div>
        </div>
        <footer>
          <p>Your progress saves in this browser.</p>
          <p class="keys"><kbd>Space</kbd> hold to press &nbsp; <kbd>1</kbd>–<kbd>0</kbd> pick object &nbsp; <kbd>U</kbd> upgrades &nbsp; <kbd>M</kbd> mute &nbsp; <kbd>P</kbd> pause</p>
        </footer>
      </section>`;
    root.appendChild(el);
    this.el = el;
    const q = (s: string) => el.querySelector(s) as HTMLElement;
    q('#playBtn').addEventListener('click', () => o.onPlay());
    q('#cue').addEventListener('click', () => q('#info').scrollIntoView({ behavior: o.reducedMotion ? 'auto' : 'smooth' }));
    this.stamp();
  }

  /** The plate comes down, the wordmark is inked, the plate lifts away. */
  private stamp() {
    const q = (s: string) => this.el.querySelector(s) as HTMLElement;
    const word = q('#word');
    const plate = q('#stampPlate');
    const play = q('#playBtn') as HTMLButtonElement;
    const letters = word.querySelectorAll('span');
    const reveal = () => {
      gsap.set(letters, { opacity: 1, scaleY: 1, y: 0 });
      gsap.set(plate, { autoAlpha: 0 });
      play.disabled = false;
      gsap.fromTo(['.tag', '#playBtn', '#resume', '#cue'].map((s) => this.el.querySelector(s)), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: this.o.reducedMotion ? 0.01 : 0.6, stagger: 0.08, ease: 'power3.out' });
    };
    if (this.o.reducedMotion) {
      reveal();
      return;
    }
    gsap.set(letters, { opacity: 0, transformOrigin: '50% 100%' });
    gsap.set(['.tag', '#playBtn', '#resume', '#cue'].map((s) => this.el.querySelector(s)), { opacity: 0 });
    const h = word.getBoundingClientRect().height;
    const tl = gsap.timeline({ delay: 0.5 });
    this.tl = tl;
    gsap.set(plate, { y: -h * 2.2, autoAlpha: 1 });
    tl.to(plate, { y: -h * 0.5, duration: 0.55, ease: 'power2.out' }) // arrives overhead
      .to(plate, { y: -h * 0.62, duration: 0.2, ease: 'sine.out' }) // wind-up
      .to(plate, { y: h * 0.04, duration: 0.16, ease: 'power4.in' }) // slam
      .add(() => {
        this.o.onStamp();
        gsap.set(letters, { opacity: 1, scaleY: 0.72, scaleX: 1.04 });
        this.dust();
        gsap.fromTo(this.el.querySelector('.brand'), { y: 0 }, { y: 7, duration: 0.05, yoyo: true, repeat: 3, ease: 'sine.inOut' });
        gsap.fromTo(word, { filter: 'brightness(2.2)' }, { filter: 'brightness(1)', duration: 0.5, ease: 'power2.out' });
      })
      .to(letters, { scaleY: 1, scaleX: 1, duration: 0.7, ease: 'elastic.out(1, 0.35)' }, '>')
      .to(plate, { y: -h * 2.4, duration: 0.9, ease: 'power3.inOut' }, '>0.12')
      .add(() => {
        play.disabled = false;
      }, '<0.4')
      .fromTo(['.tag', '#playBtn', '#resume', '#cue'].map((s) => this.el.querySelector(s)), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.09, ease: 'power3.out' }, '<0.3');
  }

  /** Ink-dust puff from under the plate. */
  private dust() {
    const d = this.el.querySelector('#dust') as HTMLElement;
    for (let i = 0; i < 18; i++) {
      const p = document.createElement('i');
      d.appendChild(p);
      const dir = i % 2 ? 1 : -1;
      gsap.fromTo(p, { x: dir * (10 + Math.random() * 60), y: 0, opacity: 0.9, scale: 0.4 + Math.random() * 0.6 }, {
        x: dir * (80 + Math.random() * 260), y: -20 - Math.random() * 70, opacity: 0, scale: 1.4 + Math.random(), duration: 0.8 + Math.random() * 0.5, ease: 'power2.out', onComplete: () => p.remove(),
      });
    }
  }

  /** Slide the title away. Resolves when it's gone. */
  hide(): Promise<void> {
    this.tl?.kill();
    const dur = this.o.reducedMotion ? 0.01 : 0.9;
    return new Promise((res) => {
      this.el.style.pointerEvents = 'none';
      gsap.to(this.el.querySelector('.hero .brand'), { y: -60, opacity: 0, duration: dur * 0.7, ease: 'power2.in' });
      gsap.to(this.el.querySelector('.cue'), { opacity: 0, duration: dur * 0.4 });
      gsap.to(this.el, {
        opacity: 0, duration: dur, ease: 'power2.inOut', delay: dur * 0.2,
        onComplete: () => {
          this.el.style.display = 'none';
          res();
        },
      });
    });
  }

  destroy() {
    this.tl?.kill();
    this.el.remove();
  }
}
