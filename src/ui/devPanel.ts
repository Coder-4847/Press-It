import { OBJECTS, POWERUPS, UPGRADES } from '../config';
import type { App } from '../app';

/** Hidden developer panel, only built when the URL has ?dev=1. Toggle with the backquote key. */
export function mountDevPanel(app: App, root: HTMLElement) {
  const el = document.createElement('div');
  el.id = 'dev';
  el.innerHTML = `
    <button class="devtab">DEV</button>
    <div class="devbody">
      <h4>Money</h4>
      <div class="drow">${[1e3, 1e5, 1e6, 1e8].map((v) => `<button data-m="${v}">+${v >= 1e6 ? v / 1e6 + 'M' : v / 1e3 + 'K'}</button>`).join('')}</div>
      <h4>Progress</h4>
      <div class="drow">
        <button data-a="unlockAll">Unlock all</button>
        <button data-a="maxUp">Max upgrades</button>
        <button data-a="diamondReady">Diamond-ready</button>
      </div>
      <h4>Select object</h4>
      <div class="drow">${OBJECTS.map((_o, i) => `<button data-o="${i}">${i + 1}</button>`).join('')}</div>
      <h4>Powerup</h4>
      <div class="drow">${POWERUPS.map((p) => `<button data-p="${p.id}">${p.name.split(' ')[0]}</button>`).join('')}</div>
      <h4>Heat / time</h4>
      <div class="drow"><button data-a="cool">Heat 0</button><button data-a="hot">Heat 95</button><button data-a="slow">Slow ×0.25</button><button data-a="normal">Normal</button></div>
      <h4>Run</h4>
      <div class="drow"><button data-a="skipLanding">Skip title</button><button data-a="finale">Instant finale</button><button data-a="reset">Wipe save</button></div>
      <p class="devfps" id="devFps"></p>
    </div>`;
  root.appendChild(el);
  const body = el.querySelector('.devbody') as HTMLElement;
  const toggle = () => body.classList.toggle('open');
  (el.querySelector('.devtab') as HTMLElement).addEventListener('click', toggle);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Backquote') toggle();
  });
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    const s = app.real;
    if (b.dataset.m) s.money += parseFloat(b.dataset.m);
    if (b.dataset.o) {
      s.unlocked[parseInt(b.dataset.o, 10)] = true;
      app.select(parseInt(b.dataset.o, 10));
    }
    if (b.dataset.p) {
      s.pending.push({ id: 9000 + Math.floor(Math.random() * 1e6), kind: b.dataset.p as never, ttl: 99, ttl0: 99 });
      const last = s.pending[s.pending.length - 1];
      app.collect(last.id);
    }
    switch (b.dataset.a) {
      case 'unlockAll':
        s.unlocked.fill(true);
        break;
      case 'maxUp':
        s.money = Math.max(s.money, 1e13);
        for (const u of UPGRADES) while (s.levels[u.id] < u.levels) s.buyUpgrade(u.id);
        break;
      case 'diamondReady':
        s.unlocked.fill(true);
        s.money = Math.max(s.money, 1e13);
        for (const u of UPGRADES) while (s.levels[u.id] < u.levels) s.buyUpgrade(u.id);
        app.select(OBJECTS.length - 1);
        break;
      case 'cool':
        s.heat = 0;
        break;
      case 'hot':
        s.heat = 95;
        break;
      case 'slow':
        app.devTimeScale = 0.25;
        break;
      case 'normal':
        app.devTimeScale = 1;
        break;
      case 'skipLanding':
        app.skipLanding();
        break;
      case 'finale':
        app.devFinale();
        break;
      case 'reset':
        app.resetProgress();
        break;
    }
    app.refreshNow();
  });
  const fps = el.querySelector('#devFps') as HTMLElement;
  window.setInterval(() => {
    fps.textContent = `${app.fps.toFixed(1)} fps · debris ${app.debris.activeCount} · ${app.sim === app.real ? 'real' : 'demo'} sim`;
  }, 500);
}
