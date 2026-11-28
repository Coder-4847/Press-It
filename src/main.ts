import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/ibm-plex-mono/500.css';
import './style.css';
import { gsap } from 'gsap';
import { App } from './app';
import { mountDevPanel } from './ui/devPanel';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const hud = document.getElementById('hud') as HTMLElement;

function webglOk() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

if (!webglOk()) {
  document.body.innerHTML = '<p style="color:#e9e6e0;font:600 20px sans-serif;padding:40px;text-align:center">Press It needs WebGL. Try a different browser or enable hardware acceleration.</p>';
} else {
  const dev = params.get('dev') === '1';
  // GSAP slows animations down when frames take >500 ms; in test/dev runs (software GL) keep them on the wall clock
  if (dev || params.get('hooks') === '1') gsap.ticker.lagSmoothing(0);
  const app = new App(canvas, hud, {
    dev,
    low: params.get('q') === 'low',
    startObject: params.has('obj') && dev ? Math.max(0, parseInt(params.get('obj') ?? '0', 10) || 0) : null,
    fresh: params.get('fresh') === '1',
    prewarm: !dev || params.get('prewarm') === '1',
    landing: params.get('landing') === '1' || (!dev && params.get('play') !== '1'),
    autoQuality: !dev && params.get('hooks') !== '1',
  });
  app.start();
  if (dev) mountDevPanel(app, document.getElementById('app') as HTMLElement);
  if (dev || params.get('hooks') === '1') (window as unknown as { __press: App }).__press = app;
}
