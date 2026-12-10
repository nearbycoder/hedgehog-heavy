// Post-processing, built around fill rate:
//   1. the scene renders once into an HDR target (MSAA x2/x4 on the higher tiers, none on low)
//   2. bloom runs at half resolution and below: a soft-threshold prefilter, then a dual-filter
//      (Kawase) down/up chain that blends each level back in on the way up
//   3. one full-resolution pass does everything else: FXAA (tiers without MSAA), the bloom
//      composite, sRGB encode, the colour grade (vignette, saturation, contrast, hurt and
//      low-health effects) and dithering
// That is two full-resolution passes per frame, down from four plus an MSAA resolve.
import { THREE, G, renderer, scene, camera, view, renderScale, resizeHooks } from './core.js';
import { onQuality } from './quality.js';

// A single triangle that covers the screen (cheaper than a quad: no diagonal seam to shade twice).
const fsGeo = new THREE.BufferGeometry();
fsGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
fsGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const tri = new THREE.Mesh(fsGeo);
tri.frustumCulled = false;
function pass(material, target) {
  tri.material = material;
  renderer.setRenderTarget(target);
  renderer.render(tri, fsCam);
}

const VERT = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const shader = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
const halfRT = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });

// ---------- bloom ----------
// Prefilter: four bilinear taps (a 4x4 box) down to half resolution with a soft-knee
// threshold. Only colours pushed past ~1.3 (glow materials, muzzle flashes) bloom.
const prefilter = shader(/* glsl */`
  uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThreshold, uKnee;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
           + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
    c = min(c * 0.25, vec3(16.0));   // clamp fireflies
    float br = max(c.r, max(c.g, c.b));
    float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 1e-4);
    c *= max(soft, br - uThreshold) / max(br, 1e-4);
    gl_FragColor = vec4(c, 1.0);
  }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1.4 }, uKnee: { value: 0.35 } });

const downMat = shader(/* glsl */`
  uniform sampler2D tSrc; uniform vec2 uTexel;
  varying vec2 vUv;
  void main() {
    vec2 h = uTexel;
    vec3 c = texture2D(tSrc, vUv).rgb * 4.0
      + texture2D(tSrc, vUv - h).rgb + texture2D(tSrc, vUv + h).rgb
      + texture2D(tSrc, vUv + vec2(h.x, -h.y)).rgb + texture2D(tSrc, vUv - vec2(h.x, -h.y)).rgb;
    gl_FragColor = vec4(c * 0.125, 1.0);
  }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });

const upMat = shader(/* glsl */`
  uniform sampler2D tSrc, tAdd; uniform vec2 uTexel; uniform float uRadius;
  varying vec2 vUv;
  void main() {
    vec2 h = uTexel;
    vec3 c = texture2D(tSrc, vUv + vec2(-h.x * 2.0, 0.0)).rgb + texture2D(tSrc, vUv + vec2(h.x * 2.0, 0.0)).rgb
           + texture2D(tSrc, vUv + vec2(0.0, -h.y * 2.0)).rgb + texture2D(tSrc, vUv + vec2(0.0, h.y * 2.0)).rgb
           + (texture2D(tSrc, vUv + vec2(-h.x, h.y)).rgb + texture2D(tSrc, vUv + vec2(h.x, h.y)).rgb
           +  texture2D(tSrc, vUv + vec2(-h.x, -h.y)).rgb + texture2D(tSrc, vUv + vec2(h.x, -h.y)).rgb) * 2.0;
    gl_FragColor = vec4(texture2D(tAdd, vUv).rgb + c * (uRadius / 12.0), 1.0);
  }`, { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: 1.0 } });

// ---------- final pass ----------
const finalMat = shader(/* glsl */`
  uniform sampler2D tScene, tBloom;
  uniform vec2 uTexel;
  uniform float uBloom, uHurt, uLow, uVig, uSat, uAspect, uTime;
  varying vec2 vUv;

  #ifdef USE_FXAA
  // FXAA 3.11 console variant: cheap edge smoothing for tiers without MSAA.
  vec3 fxaa(vec2 uv) {
    const vec3 L = vec3(0.299, 0.587, 0.114);
    vec3 nw = texture2D(tScene, uv + uTexel * vec2(-0.5, -0.5)).rgb, ne = texture2D(tScene, uv + uTexel * vec2(0.5, -0.5)).rgb;
    vec3 sw = texture2D(tScene, uv + uTexel * vec2(-0.5, 0.5)).rgb, se = texture2D(tScene, uv + uTexel * vec2(0.5, 0.5)).rgb;
    vec3 m = texture2D(tScene, uv).rgb;
    float lnw = sqrt(dot(min(nw, 1.0), L)), lne = sqrt(dot(min(ne, 1.0), L)), lsw = sqrt(dot(min(sw, 1.0), L)), lse = sqrt(dot(min(se, 1.0), L)), lm = sqrt(dot(min(m, 1.0), L));
    float lmin = min(lm, min(min(lnw, lne), min(lsw, lse))), lmax = max(lm, max(max(lnw, lne), max(lsw, lse)));
    if (lmax - lmin < max(0.05, lmax * 0.125)) return m;
    vec2 dir = vec2(-((lnw + lne) - (lsw + lse)), (lnw + lsw) - (lne + lse));
    float red = max((lnw + lne + lsw + lse) * 0.03125, 1.0 / 128.0);
    dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -8.0, 8.0) * uTexel;
    vec3 a = 0.5 * (texture2D(tScene, uv - dir * (1.0 / 6.0)).rgb + texture2D(tScene, uv + dir * (1.0 / 6.0)).rgb);
    vec3 b = a * 0.5 + 0.25 * (texture2D(tScene, uv - dir * 0.5).rgb + texture2D(tScene, uv + dir * 0.5).rgb);
    float lb = sqrt(dot(min(b, 1.0), L));
    return (lb < lmin || lb > lmax) ? a : b;
  }
  #endif

  vec3 toSRGB(vec3 c) {
    c = max(c, 0.0);
    return mix(pow(c, vec3(0.41666)) * 1.055 - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
  }

  void main() {
    vec2 d = vUv - 0.5;
    float ca = uHurt * 0.006 + uLow * 0.002;
    #ifdef USE_FXAA
      vec3 c = fxaa(vUv);
    #else
      vec3 c = texture2D(tScene, vUv).rgb;
    #endif
    if (ca > 0.0001) {
      c.r = texture2D(tScene, vUv - d * ca).r;
      c.b = texture2D(tScene, vUv + d * ca).b;
    }
    #ifdef USE_BLOOM
      c += texture2D(tBloom, vUv).rgb * uBloom;
    #endif
    c = toSRGB(c);
    // hue-preserving soft clip: hot pixels keep their colour and run towards white-hot
    // instead of clipping per channel (which turns hot pink into flat magenta)
    float m = max(max(c.r, c.g), c.b);
    if (m > 1.0) c = mix(c / m, vec3(1.0), clamp((m - 1.0) * 0.3, 0.0, 0.65));
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, uSat - uLow * 0.45);
    c += (c - 0.5) * 0.07;                                              // gentle contrast
    vec2 e = d * vec2(uAspect, 1.0) / max(uAspect, 1.0);
    float vig = 1.0 - smoothstep(0.2, 0.78, length(e) * 1.15);
    c *= mix(1.0 - uVig - uLow * 0.25, 1.0, vig);
    c = mix(c, c * vec3(1.15, 0.75, 0.75), uLow * (1.0 - vig) * 0.6);   // red edges when low
    // triangular-PDF dither: no banding in dark vignettes and soft glows
    vec2 p = gl_FragCoord.xy + uTime * vec2(37.0, 17.0);
    float n = fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) + fract(sin(dot(p, vec2(39.3468, 11.1351))) * 24634.6345) - 1.0;
    gl_FragColor = vec4(c + n / 255.0, 1.0);
  }`, {
  tScene: { value: null }, tBloom: { value: null }, uTexel: { value: new THREE.Vector2() }, uBloom: { value: 0.8 },
  uHurt: { value: 0 }, uLow: { value: 0 }, uVig: { value: 0.32 }, uSat: { value: 1.1 }, uAspect: { value: 1 }, uTime: { value: 0 },
});

// ---------- targets ----------
let sceneRT = null;
const down = [], up = [];

export const post = {
  enabled: true,                 // "glow effects" setting
  bloom: { enabled: true },      // bloom allowed by settings / device
  tierBloom: true,               // bloom allowed by the quality tier
  levels: 5, msaa: 4, fxaa: false,
  final: finalMat, prefilter, upMat,
  get sceneRT() { return sceneRT; },
};

function size() {
  return [Math.max(1, Math.round(view.w * renderScale.cur)), Math.max(1, Math.round(view.h * renderScale.cur))];
}

function build() {
  const [w, h] = size();
  if (!sceneRT || sceneRT.samples !== post.msaa) {
    sceneRT?.dispose();
    sceneRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: post.msaa, stencilBuffer: false, generateMipmaps: false });
  } else if (sceneRT.width !== w || sceneRT.height !== h) sceneRT.setSize(w, h);
  const n = post.levels;
  while (down.length > n) { down.pop().dispose(); up.pop().dispose(); }
  for (let i = 0; i < n; i++) {
    const lw = Math.max(1, w >> (i + 1)), lh = Math.max(1, h >> (i + 1));
    if (!down[i]) { down[i] = halfRT(lw, lh); up[i] = halfRT(lw, lh); } else if (down[i].width !== lw || down[i].height !== lh) { down[i].setSize(lw, lh); up[i].setSize(lw, lh); }
  }
  finalMat.uniforms.uAspect.value = view.w / view.h;
  finalMat.uniforms.uTexel.value.set(1 / w, 1 / h);
}
resizeHooks.push(build);

function applyDefines() {
  const defs = {};
  if (post.fxaa) defs.USE_FXAA = '';
  if (bloomActive()) defs.USE_BLOOM = '';
  const key = Object.keys(defs).join();
  if (finalMat.userData.key !== key) { finalMat.defines = defs; finalMat.needsUpdate = true; finalMat.userData.key = key; }
}
const bloomActive = () => post.enabled && post.bloom.enabled && post.tierBloom;

onQuality(t => {
  post.msaa = t.msaa;
  post.fxaa = t.fxaa;
  post.levels = Math.max(1, t.bloomLevels);
  post.tierBloom = t.bloom;
  applyDefines();
  build();
});

/** "Glow effects" setting: turns bloom off (the grade always runs; it costs almost nothing). */
export function setEffects(on, { bloomOn = on } = {}) {
  post.enabled = on;
  post.bloom.enabled = bloomOn;
  document.body.classList.toggle('post', on);
  applyDefines();
}

let hurt = 0;
export function hurtPulse(k = 1) { hurt = Math.max(hurt, k); }

function renderBloom() {
  const n = post.levels;
  prefilter.uniforms.tSrc.value = sceneRT.texture;
  prefilter.uniforms.uTexel.value.set(1 / sceneRT.width, 1 / sceneRT.height);
  pass(prefilter, down[0]);
  for (let i = 1; i < n; i++) {
    downMat.uniforms.tSrc.value = down[i - 1].texture;
    downMat.uniforms.uTexel.value.set(1 / down[i - 1].width, 1 / down[i - 1].height);
    pass(downMat, down[i]);
  }
  // back up the chain: each level = its own detail + the blurrier level below, spread out
  let src = down[n - 1];
  for (let i = n - 2; i >= 0; i--) {
    upMat.uniforms.tSrc.value = src.texture;
    upMat.uniforms.tAdd.value = down[i].texture;
    upMat.uniforms.uTexel.value.set(0.5 / src.width, 0.5 / src.height);
    pass(upMat, up[i]);
    src = up[i];
  }
  return src;
}

export function renderFrame(dt) {
  if (!sceneRT) build();
  applyDefines();
  hurt = Math.max(0, hurt - dt * 3.5);
  const P = G.player;
  const playing = G.state === 'playing' || G.state === 'paused' || G.state === 'perk';
  const frac = P && playing && P.alive ? P.hp / P.maxHp : 1;
  const low = frac < 0.3 ? 1 - frac / 0.3 : 0;
  const u = finalMat.uniforms;
  u.uHurt.value = hurt;
  u.uLow.value += (low - u.uLow.value) * Math.min(1, dt * 4);
  u.uTime.value = (u.uTime.value + 0.618) % 64;

  renderer.setRenderTarget(sceneRT);
  renderer.render(scene, camera);
  if (bloomActive()) u.tBloom.value = renderBloom().texture;
  u.tScene.value = sceneRT.texture;
  pass(finalMat, null);
}
