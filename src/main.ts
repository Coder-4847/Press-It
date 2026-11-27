import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/ibm-plex-mono/500.css';
import './style.css';
import { App } from './app';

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
  const app = new App(canvas, hud, {
    dev,
    low: params.get('q') === 'low',
    startObject: parseInt(params.get('obj') ?? '0', 10) || 0,
  });
  app.start();
  if (dev || params.get('hooks') === '1') (window as unknown as { __press: App }).__press = app;
}
