import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/courier-prime/400.css';
import '@fontsource/courier-prime/700.css';
import '@fontsource/caveat/700.css';
import './style.css';
import { gsap } from 'gsap';
import { App } from './app';
import { ON_CRAZYGAMES, platform } from './platform';
import { mountDevPanel } from './ui/devPanel';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const hud = document.getElementById('hud') as HTMLElement;

function canvasOk() {
  try {
    return !!document.createElement('canvas').getContext('2d');
  } catch {
    return false;
  }
}

if (!canvasOk()) {
  document.body.innerHTML = '<p style="color:#efe6cf;font:600 20px sans-serif;padding:40px;text-align:center">Press It needs a browser with canvas support.</p>';
} else {
  // the site's cloud save has to be ready before the game reads it
  await platform.init();
  const dev = params.get('dev') === '1';
  // GSAP slows animations down when frames take >500 ms; in test/dev runs keep them on the wall clock
  if (dev || params.get('hooks') === '1') gsap.ticker.lagSmoothing(0);
  const app = new App(canvas, hud, {
    dev,
    low: params.get('q') === 'low',
    startObject: params.has('obj') && dev ? Math.max(0, parseInt(params.get('obj') ?? '0', 10) || 0) : null,
    fresh: params.get('fresh') === '1',
    prewarm: !dev || params.get('prewarm') === '1',
    // (CrazyGames wants new players dropped straight into the game)
    landing: params.get('landing') === '1' || (!dev && !ON_CRAZYGAMES && params.get('play') !== '1'),
    autoQuality: !dev && params.get('hooks') !== '1',
  });
  app.start();
  if (dev) mountDevPanel(app, document.getElementById('app') as HTMLElement);
  if (dev || params.get('hooks') === '1') (window as unknown as { __press: App }).__press = app;
}
