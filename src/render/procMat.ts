import * as THREE from 'three';

type Uniforms = Record<string, { value: unknown }>;

export interface Patch {
  uniforms: Uniforms;
  /** GLSL placed before main() in the fragment shader (uniform decls are added automatically). */
  fragHeader?: string;
  /** GLSL inserted after <color_fragment> (diffuseColor is available). */
  afterColor?: string;
  /** GLSL inserted after <roughnessmap_fragment> (roughnessFactor). */
  afterRoughness?: string;
  /** GLSL inserted after <emissivemap_fragment> (totalEmissiveRadiance). */
  afterEmissive?: string;
  key: string;
}

export const NOISE_GLSL = /* glsl */ `
vec3 hash33(vec3 p){
  p = vec3(dot(p, vec3(127.1,311.7,74.7)), dot(p, vec3(269.5,183.3,246.1)), dot(p, vec3(113.5,271.9,124.6)));
  return fract(sin(p) * 43758.5453123);
}
float hash13(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
float vnoise(vec3 p){
  vec3 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  float n000=hash13(i), n100=hash13(i+vec3(1,0,0)), n010=hash13(i+vec3(0,1,0)), n110=hash13(i+vec3(1,1,0));
  float n001=hash13(i+vec3(0,0,1)), n101=hash13(i+vec3(1,0,1)), n011=hash13(i+vec3(0,1,1)), n111=hash13(i+vec3(1,1,1));
  return mix(mix(mix(n000,n100,f.x), mix(n010,n110,f.x), f.y), mix(mix(n001,n101,f.x), mix(n011,n111,f.x), f.y), f.z);
}
// x: distance-to-edge style value, y: per-cell threshold in 0..1
vec2 vor(vec3 x){
  vec3 ip = floor(x), fp = fract(x);
  float f1 = 8.0, f2 = 8.0, t1 = 0.0, t2 = 0.0;
  for (int k=-1;k<=1;k++) for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
    vec3 g = vec3(float(i),float(j),float(k));
    vec3 o = hash33(ip+g);
    vec3 r = g + o - fp;
    float d = dot(r,r);
    float t = hash13(ip+g+17.0);
    if (d < f1){ f2=f1; t2=t1; f1=d; t1=t; }
    else if (d < f2){ f2=d; t2=t; }
  }
  return vec2(sqrt(f2)-sqrt(f1), min(t1,t2));
}
float crackMask(vec3 p, float dmg, float scale, float wmax){
  vec2 v = vor(p*scale + vec3(0.0, 0.0, 3.1));
  float start = v.y * 0.8;
  float grow = clamp((dmg - start) * 2.4, 0.0, 1.0);
  float w = wmax * grow;
  return (1.0 - smoothstep(w*0.35, w, v.x)) * step(0.001, grow);
}
`;

/** Add an `aBase` varying and inject procedural fragment code into a standard/physical material. */
export function patchMaterial<T extends THREE.Material>(mat: T, patch: Patch): T {
  mat.onBeforeCompile = (shader) => {
    for (const k of Object.keys(patch.uniforms)) shader.uniforms[k] = patch.uniforms[k] as THREE.IUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aBase;\nvarying vec3 vBase;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBase = aBase;');
    const decls = Object.entries(patch.uniforms)
      .map(([k, u]) => `uniform ${typeof u.value === 'number' ? 'float' : (u.value as THREE.Color).isColor ? 'vec3' : 'float'} ${k};`)
      .join('\n');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBase;\n${decls}\n${NOISE_GLSL}\n${patch.fragHeader ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${patch.afterColor ?? ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${patch.afterRoughness ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${patch.afterEmissive ?? ''}`);
  };
  mat.customProgramCacheKey = () => patch.key;
  return mat;
}
