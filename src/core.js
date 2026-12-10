import * as THREE from 'three';
import { quality, bootDetail } from './quality.js';
export { THREE };

// Shared mutable game context.
export const G = {
  time: 0, dt: 0,
  state: 'boot',
  player: null,
  enemies: [],
  world: null,
  areaIdx: 0,
  run: null,
  boss: null,
  shake: 0,
  hitStop: 0,
  windTime: { value: 0 },
};

const canvas = document.getElementById('game');
// No backbuffer MSAA: the scene is drawn into an off-screen target (MSAA or FXAA per
// quality tier) and only a full-screen pass touches the canvas.
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
// Render scale: pixel ratio, capped by the quality tier. The adaptive controller in
// quality.js lowers it when frames run long and raises it back when there is headroom.
export const renderScale = { max: Math.min(window.devicePixelRatio, quality.t.scale), min: quality.t.minScale, cur: 0 };
renderScale.min = Math.min(renderScale.min, renderScale.max);
renderScale.cur = renderScale.max;
renderer.setPixelRatio(renderScale.cur);
export function setRenderScale(pr, force = false) {
  pr = Math.max(renderScale.min, Math.min(renderScale.max, pr));
  if (!force && Math.abs(pr - renderScale.cur) < 0.01) return;
  renderScale.cur = pr;
  renderer.setPixelRatio(pr);
  renderer.setSize(view.w, view.h);
  for (const fn of resizeHooks) fn();
}
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 500);
scene.add(camera);

// 2D overlay for damage numbers, health bars and callouts.
const ov = document.getElementById('overlay');
export const octx = ov.getContext('2d');
export const view = { w: innerWidth, h: innerHeight, dpr: 1 };

function resize() {
  view.w = innerWidth; view.h = innerHeight;
  view.dpr = Math.min(window.devicePixelRatio, 2);
  renderer.setSize(view.w, view.h);
  camera.aspect = view.w / view.h;
  camera.updateProjectionMatrix();
  ov.width = view.w * view.dpr; ov.height = view.h * view.dpr;
  ov.style.width = view.w + 'px'; ov.style.height = view.h + 'px';
  for (const fn of resizeHooks) fn();
}
export const resizeHooks = [];
addEventListener('resize', resize);
resize();

// ---------- Toon materials ----------
const gradient = new THREE.DataTexture(new Uint8Array([105, 175, 255]), 3, 1, THREE.RedFormat);
gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
gradient.generateMipmaps = false;
gradient.needsUpdate = true;
export const gradientMap = gradient;

// Toon extras, opted into per material with defines:
//   TOON_RIM    a crisp rim of light on silhouettes (stronger on top, none underneath),
//               tinted by the surface colour; reads as a sky bounce on the cartoon shapes
//   TOON_GLOSS  a hard-edged sun highlight, for the jelly bodies
THREE.ShaderLib.toon.fragmentShader = THREE.ShaderLib.toon.fragmentShader.replace('#include <opaque_fragment>', /* glsl */`
  #ifdef TOON_RIM
  {
    float ndv = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
    float up = clamp(dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) * 0.7 + 0.45, 0.0, 1.0);
    outgoingLight += (diffuseColor.rgb * 0.55 + 0.1) * smoothstep(0.6, 0.68, ndv) * up * 0.5;
  }
  #endif
  #if defined( TOON_GLOSS ) && NUM_DIR_LIGHTS > 0
  {
    vec3 hv = normalize(directionalLights[0].direction + normalize(vViewPosition));
    float sp = smoothstep(0.94, 0.965, dot(normal, hv));
    outgoingLight += directionalLights[0].color * sp * 0.4;
  }
  #endif
  #include <opaque_fragment>`);
export const RIM = { TOON_RIM: '' };

const matCache = new Map();
export function toon(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: gradient, ...opts });
    m.defines = { ...RIM };
    matCache.set(key, m);
  }
  return m;
}
const basicCache = new Map();
export function basic(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  let m = basicCache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, ...opts });
    basicCache.set(key, m);
  }
  return m;
}

// Glowing, unlit material: the colour is pushed past 1.0 so the bloom pass (threshold ~1.5)
// picks it up while ordinary lit surfaces stay crisp.
const glowCache = new Map();
export function glow(color, k = 3, opts = {}) {
  const key = color + ':' + k + JSON.stringify(opts);
  let m = glowCache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, ...opts });
    m.color.multiplyScalar(k);
    glowCache.set(key, m);
  }
  return m;
}

export const OUTLINE_COLOR = 0x24161c;
export const outlineMat = new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide });
export const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

// ---------- Shared geometry ----------
// Tessellation follows the boot quality tier: geometry is cheap next to fill rate on
// desktop GPUs, so medium and up get smooth silhouettes; low keeps the light meshes.
export const DETAIL = bootDetail;
// detail 0 = light, 1 = in between, 2 = full
const D = (lo, hi) => (DETAIL >= 2 ? hi : DETAIL === 1 ? Math.round((lo + hi) / 2) : lo);
export const GEO = {
  sphere: new THREE.SphereGeometry(1, D(22, 36), D(16, 26)),
  sphereLo: new THREE.SphereGeometry(1, D(10, 16), D(8, 12)),
  sphereMid: new THREE.SphereGeometry(1, D(16, 30), D(11, 22)),
  ico: new THREE.IcosahedronGeometry(1, 0),
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, D(18, 32)),
  cylLo: new THREE.CylinderGeometry(1, 1, 1, D(8, 12)),
  cone: new THREE.ConeGeometry(1, 1, D(14, 28)),
  coneLo: new THREE.ConeGeometry(1, 1, 6),
  torus: new THREE.TorusGeometry(1, 0.25, D(8, 14), D(24, 48)),
  capsule: new THREE.CapsuleGeometry(0.5, 1, D(6, 10), D(12, 24)),
  circle: new THREE.CircleGeometry(1, D(40, 64)).rotateX(-Math.PI / 2),
  ring: new THREE.RingGeometry(0.86, 1, D(48, 96)).rotateX(-Math.PI / 2),
  plane: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
};
for (const g of Object.values(GEO)) g.computeBoundingSphere();

/**
 * Create a mesh part.
 * opts: parent, pos [x,y,z], scale number|[x,y,z], rot [x,y,z], outline (world thickness), shadow, mat (material override)
 */
export function part(geo, color, opts = {}) {
  const mat = opts.mat || (color == null ? flashMat : toon(color));
  const m = new THREE.Mesh(geo, mat);
  if (opts.pos) m.position.set(...opts.pos);
  if (opts.scale != null) {
    if (Array.isArray(opts.scale)) m.scale.set(...opts.scale); else m.scale.setScalar(opts.scale);
  }
  if (opts.rot) m.rotation.set(...opts.rot);
  if (opts.shadow !== false) { m.castShadow = true; }
  if (opts.receive) m.receiveShadow = true;
  if (opts.outline) addOutline(m, opts.outline);
  if (opts.parent) opts.parent.add(m);
  return m;
}

export function addOutline(mesh, thickness = 0.04) {
  const g = mesh.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  const s = mesh.scale;
  const sx = 1 + thickness / Math.max(0.0001, g.boundingSphere.radius * Math.abs(s.x));
  const sy = 1 + thickness / Math.max(0.0001, g.boundingSphere.radius * Math.abs(s.y));
  const sz = 1 + thickness / Math.max(0.0001, g.boundingSphere.radius * Math.abs(s.z));
  const o = new THREE.Mesh(g, outlineMat);
  o.scale.set(sx, sy, sz);
  o.userData.outline = true;
  o.raycast = () => {};
  mesh.add(o);
  return o;
}

// ---------- Math helpers ----------
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export function weighted(obj) {
  let total = 0;
  for (const k in obj) total += obj[k];
  let r = Math.random() * total;
  for (const k in obj) { r -= obj[k]; if (r <= 0) return k; }
  return Object.keys(obj)[0];
}
export function fmt(n) {
  n = Math.round(n);
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M';
  if (n >= 1e4) return (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'K';
  return n.toLocaleString('en-US');
}

const _v = new THREE.Vector3();
export function toScreen(pos, out) {
  _v.copy(pos).project(camera);
  out.x = (_v.x * 0.5 + 0.5) * view.w;
  out.y = (-_v.y * 0.5 + 0.5) * view.h;
  out.visible = _v.z < 1 && _v.z > -1;
  return out;
}

// ---------- Game-time scheduler (pauses with the simulation) ----------
const timers = [];
export function after(sec, fn) { timers.push({ t: sec, fn }); }
export function updateTimers(dt) {
  for (let i = timers.length - 1; i >= 0; i--) {
    const t = timers[i];
    t.t -= dt;
    if (t.t <= 0) { timers.splice(i, 1); t.fn(); }
  }
}
export function clearTimers() { timers.length = 0; }
