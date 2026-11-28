import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CONFIG, FINALE } from '../config';
import { makeEnvironment } from './materials';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uHeat: { value: 0 },
    uVig: { value: 0.55 },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color(1, 0.92, 0.8) },
    uTime: { value: 0 },
    uAspect: { value: 1.7 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uHeat, uVig, uFlash, uTime, uAspect; uniform vec3 uFlashColor;
    varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 p = (vUv - 0.5) * vec2(min(uAspect, 1.6), 1.0);
      float v = smoothstep(0.18, 0.78, length(p));
      c.rgb *= 1.0 - v * uVig;
      // heat warms the screen edge
      float hh = smoothstep(0.5, 1.0, uHeat);
      float e = smoothstep(0.5, 1.0, length(p) * 1.25);
      e *= e;
      c.rgb += vec3(1.0, 0.2, 0.03) * e * hh * 0.24;
      c.rgb = mix(c.rgb, c.rgb * vec3(1.0, 0.9, 0.84), hh * 0.2);
      c.rgb += uFlashColor * uFlash;
      // fine grain keeps gradients from banding
      c.rgb += (h(vUv * 900.0 + fract(uTime)) - 0.5) * 0.012;
      gl_FragColor = c;
    }`,
};

export interface StageOpts {
  low: boolean;
}

export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  private trauma = 0;
  private shakeT = 0;
  private baseCam = new THREE.Vector3();
  private look = new THREE.Vector3();
  width = 1;
  height = 1;
  /** Called after each resize with the pixel-scale for point sprites. */
  onResize: (pointScale: number) => void = () => {};

  constructor(public canvas: HTMLCanvasElement, private opts: StageOpts) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(0x07080a);

    this.scene.background = new THREE.Color(0x07080a);
    this.scene.fog = new THREE.Fog(0x07080a, 24, 48);
    this.scene.environment = makeEnvironment(this.renderer);
    this.scene.environmentIntensity = 0.7;

    this.camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1.7, 0.5, 80);

    const size = new THREE.Vector2();
    this.renderer.getSize(size);
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: opts.low ? 0 : 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.16, 0.32, 1.15);
    this.bloom.enabled = !opts.low;
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.resize();
  }

  /** Width (px) of UI covering the right side of the canvas; the scene re-centres in what's left. */
  private panelPx = 0;
  private bottomPx = 0;
  private topPx = 0;
  private pointScale = 600;
  /** 0..1: landing-page hero pose (closer, lower, drifting). Tweened to 0 on Play. */
  landing = 0;
  /** 0..1: finale tension. Pushes the camera in on the Diamond. */
  tension = 0;
  /** Camera shake multiplier (reduced motion lowers it). */
  motion = 1;
  private focus = new THREE.Vector3(0, 0.95, 0);
  private sway = 0;

  resize() {
    const w = Math.max(2, this.canvas.clientWidth);
    const h = Math.max(2, this.canvas.clientHeight);
    this.width = w;
    this.height = h;
    // 1.5 is visually close to 2 on retina screens at ~56% of the pixels (MSAA + bloom are per pixel)
    const pr = this.opts.low ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    const tan = Math.tan(THREE.MathUtils.degToRad(CONFIG.camera.fov) / 2);
    this.pointScale = (h * pr) / (2 * tan);
    this.updateCamera();
  }

  /** Cheap: reframe without touching render targets (safe to call every frame while animating). */
  setPanelOffset(right: number, bottom = this.bottomPx, top = this.topPx) {
    if (Math.abs(right - this.panelPx) + Math.abs(bottom - this.bottomPx) + Math.abs(top - this.topPx) < 0.01) return;
    this.panelPx = right;
    this.bottomPx = bottom;
    this.topPx = top;
    this.updateCamera();
  }

  /** Landing blend and finale tension are animated from outside; reframe when they change. */
  setCameraBlend(landing: number, tension: number) {
    if (Math.abs(landing - this.landing) < 1e-4 && Math.abs(tension - this.tension) < 1e-4) return;
    this.landing = landing;
    this.tension = tension;
    this.updateCamera();
  }

  /** Room mood for the finale: 0 normal .. 1 almost dark with a heavy vignette. */
  setMood(dim: number) {
    this.scene.environmentIntensity = 0.7 * (1 - 0.82 * dim);
    this.renderer.toneMappingExposure = 1.05 * (1 - 0.4 * dim);
    this.grade.uniforms.uVig.value = 0.55 + 0.42 * dim;
  }

  setLowQuality(low: boolean) {
    this.opts.low = low;
    this.bloom.enabled = !low;
    const samples = low ? 0 : 4;
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      rt.samples = samples;
      rt.dispose();
    }
    this.resize();
  }

  private updateCamera() {
    const w = this.width;
    const h = this.height;
    const C = CONFIG.camera;
    const tan = Math.tan(THREE.MathUtils.degToRad(C.fov) / 2);
    // fit the framed region into the part of the screen the UI leaves free
    const freeW = Math.max(120, w - this.panelPx);
    const freeH = Math.max(120, h - this.bottomPx - this.topPx);
    const portrait = freeW / freeH < 0.9;
    const distH = (C.fitHeight * (h / freeH)) / (2 * tan);
    const fitW = portrait ? C.portraitWidth : C.fitWidth;
    const cx = portrait ? C.portraitCenterX : C.centerX;
    const distW = (fitW * h) / (2 * tan * freeW);
    let dist = Math.max(distH, distW);
    let pitch = THREE.MathUtils.degToRad(C.pitchDeg);
    const L = this.landing;
    const T = this.tension;
    const cy = C.centerY + C.yShift;
    // landing hero pose: closer, a touch lower, a little off-centre
    dist *= 1 - 0.04 * L;
    pitch = THREE.MathUtils.lerp(pitch, THREE.MathUtils.degToRad(9), L);
    // finale: push in on the Diamond
    dist *= 1 - FINALE.pushIn * T;
    pitch = THREE.MathUtils.lerp(pitch, THREE.MathUtils.degToRad(8), T);
    this.look.set(cx - 0.3 * L, cy + 0.45 * L, 0);
    this.look.lerp(this.focus, Math.min(1, T * 0.85));
    this.baseCam.set(this.look.x, this.look.y + Math.sin(pitch) * dist, Math.cos(pitch) * dist);
    // fog and far plane follow the camera so a far-away framing (bottom sheet open) never fades to black
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = dist + 8;
      this.scene.fog.far = dist + 32;
    }
    this.camera.far = dist + 70;
    this.camera.position.copy(this.baseCam);
    this.camera.lookAt(this.look);
    const offX = this.panelPx / 2;
    const offY = (this.bottomPx - this.topPx) / 2 - L * 0.21 * h;
    if (Math.abs(offX) > 0.5 || Math.abs(offY) > 0.5) this.camera.setViewOffset(w, h, offX, offY, w, h);
    else this.camera.clearViewOffset();
    this.camera.fov = C.fov * (1 - 0.1 * T);
    this.camera.updateProjectionMatrix();
    (this.grade.uniforms.uAspect as { value: number }).value = this.camera.aspect;
    this.onResize(this.pointScale);
  }

  /** Add camera trauma (0..1). Shake amplitude goes with trauma squared. */
  shake(amount: number) {
    this.trauma = Math.min(1, Math.max(this.trauma, amount * this.motion));
  }
  rumble(amount: number) {
    // sustained low-level shake while crushing; never lowers existing trauma
    this.trauma = Math.max(this.trauma, Math.min(0.3, amount) * this.motion);
  }

  setGrade(heat01: number, flash: number, flashColor?: THREE.Color) {
    this.grade.uniforms.uHeat.value = heat01;
    this.grade.uniforms.uFlash.value = flash;
    if (flashColor) (this.grade.uniforms.uFlashColor.value as THREE.Color).copy(flashColor);
  }

  update(dt: number, time: number) {
    this.grade.uniforms.uTime.value = time;
    this.trauma = Math.max(0, this.trauma - CONFIG.fx.shakeDecay * dt * (0.4 + this.trauma));
    this.shakeT += dt * 38;
    const a = this.trauma * this.trauma * CONFIG.fx.shakeMaxAmp;
    const t = this.shakeT;
    const nx = Math.sin(t * 1.3) + Math.sin(t * 2.7 + 1.2) * 0.5;
    const ny = Math.sin(t * 1.7 + 2.1) + Math.sin(t * 3.1) * 0.5;
    this.sway = Math.sin(time * 0.22) * 0.8 * this.landing;
    this.camera.position.set(this.baseCam.x + nx * a + this.sway, this.baseCam.y + ny * a + Math.sin(time * 0.31) * 0.12 * this.landing, this.baseCam.z);
    this.camera.lookAt(this.look.x + nx * a * 0.3 + this.sway * 0.2, this.look.y + ny * a * 0.3, this.look.z);
    this.camera.rotateZ(Math.sin(t * 0.9) * a * 0.02);
  }

  render() {
    this.composer.render();
  }

  /** Project a world point to CSS pixels relative to the canvas. */
  project(v: THREE.Vector3, out = new THREE.Vector3()) {
    out.copy(v).project(this.camera);
    out.x = (out.x * 0.5 + 0.5) * this.width;
    out.y = (-out.y * 0.5 + 0.5) * this.height;
    return out;
  }
}
