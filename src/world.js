// Area environments: ground, sky, lighting, giant-scale garden props, colliders.
import { THREE, G, scene, camera, view, renderer, renderScale, GEO, part, toon, basic, gradientMap, rand, pick, glow } from './core.js';
import { onQuality, quality } from './quality.js';
import { makeAmbient, updateAmbient } from './ambient.js';
import { bake } from './bake.js';

export const ARENA_R = 26;
const built = new Map();

// ---------- helpers ----------
// Ground textures are designed on a 256 grid and drawn at up to 1024 px (crisp edges at
// low viewing angles), then get a fine speckle so close-ups aren't flat.
const TEX_RES = [512, 1024, 1024][quality.t.detail] || 1024;
const MAX_ANISO = Math.min(16, renderer.capabilities.getMaxAnisotropy());
function canvasTex(size, draw, repeat) {
  const res = Math.max(size, TEX_RES);
  const c = document.createElement('canvas');
  c.width = c.height = res;
  const g = c.getContext('2d');
  g.scale(res / size, res / size);
  draw(g, size);
  g.setTransform(1, 0, 0, 1, 0, 0);
  speckle(g, res);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = MAX_ANISO;
  return t;
}
// Tileable fine grain: tiny light and dark flecks at low alpha.
function speckle(g, s) {
  const n = Math.round(s * s / 90);
  for (let i = 0; i < n; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = 0.6 + Math.random() * (s / 512);
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,230,0.07)' : 'rgba(20,30,10,0.08)';
    g.fillRect(x, y, r * 2, r * 2);
  }
}
function blobs(g, s, colors, n, rmin, rmax) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = pick(colors);
    g.beginPath();
    const x = Math.random() * s, y = Math.random() * s, r = rmin + Math.random() * (rmax - rmin);
    for (const [ox, oy] of [[0, 0], [s, 0], [-s, 0], [0, s], [0, -s]]) {
      g.moveTo(x + ox + r, y + oy);
      g.ellipse(x + ox, y + oy, r, r * 0.7, Math.random(), 0, Math.PI * 2);
    }
    g.fill();
  }
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
const outlineInstMat = new THREE.MeshBasicMaterial({ color: 0x24161c, side: THREE.BackSide });

/** Instanced props. items: [{pos:[x,y,z], scale:[x,y,z]|n, rot:[x,y,z]}] */
function inst(parent, geo, color, items, { outline = 0, shadow = true, mat } = {}) {
  const material = mat || toon(color);
  const im = new THREE.InstancedMesh(geo, material, items.length);
  im.castShadow = shadow; im.receiveShadow = true;
  let ol = null;
  if (outline) { ol = new THREE.InstancedMesh(geo, outlineInstMat, items.length); }
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  const br = geo.boundingSphere.radius;
  items.forEach((it, i) => {
    _p.set(...it.pos);
    const sc = Array.isArray(it.scale) ? it.scale : [it.scale ?? 1, it.scale ?? 1, it.scale ?? 1];
    _s.set(...sc);
    _q.setFromEuler(_e.set(...(it.rot || [0, 0, 0])));
    _m.compose(_p, _q, _s);
    im.setMatrixAt(i, _m);
    if (ol) {
      _s.set(sc[0] + outline / br, sc[1] + outline / br, sc[2] + outline / br);
      _m.compose(_p, _q, _s);
      ol.setMatrixAt(i, _m);
    }
  });
  im.computeBoundingSphere();
  parent.add(im);
  if (ol) { ol.computeBoundingSphere(); parent.add(ol); }
  return im;
}

// Grass blade: a tapered, forward-curving strip (3 segments + tip) on the detailed tiers,
// a single flat triangle pair on low. Colour runs from shaded base to a bright tip.
function bladeGeometry() {
  const geo = new THREE.BufferGeometry();
  const w = 0.09;
  if (quality.t.detail === 0) {
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, 0.02, 1, 0, -w, 0, 0, 0.02, 1, 0, w, 0, 0], 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(Array(6).fill([0, 1, 0.3]).flat(), 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute([0.55, 0.55, 1.15, 0.55, 1.15, 0.55].flatMap(v => [v, v, v]), 3));
    return geo;
  }
  const rows = [[0, 1], [0.35, 0.86], [0.7, 0.58]];
  const pos = [], col = [], idx = [];
  const bend = y => 0.22 * y * y;
  for (const [y, k] of rows) {
    pos.push(-w * k, y, bend(y), w * k, y, bend(y));
    const c = 0.5 + y * 0.75;
    col.push(c, c, c, c, c, c);
  }
  pos.push(0.015, 1, bend(1)); col.push(1.2, 1.2, 1.2);
  for (let r = 0; r < 2; r++) { const a = r * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  idx.push(4, 5, 6);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(Array(7).fill([0, 1, 0.3]).flat(), 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

// Density follows the quality tier: the field is built at the Ultra count and each tier
// draws a share of it (instances are placed in random order, so any prefix is uniform).
function grassField(parent, { count = 12000, radius = 48, inner = 0, colors = [0x4caf50, 0x8bd450], height = [0.25, 0.7], avoid = [] }) {
  const base = count;
  count = Math.round(base * 1.5);
  const geo = bladeGeometry();
  const mat = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = G.windTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wpos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float sway = sin(uTime * 1.7 + wpos.x * 0.21 + wpos.z * 0.17) * 0.5 + sin(uTime * 3.1 + wpos.x * 0.7) * 0.15;
      transformed.x += sway * position.y * position.y * 0.4;
      transformed.z += sway * position.y * position.y * 0.17;`);
  };
  const im = new THREE.InstancedMesh(geo, mat, count);
  const c = new THREE.Color();
  const palette = colors.map(h => new THREE.Color(h));
  let n = 0;
  for (let i = 0; i < count * 3 && n < count; i++) {
    const r = Math.sqrt(rand(inner * inner, radius * radius));
    const a = rand(0, Math.PI * 2);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (avoid.some(o => (x - o.x) ** 2 + (z - o.z) ** 2 < o.r * o.r)) continue;
    const h = rand(height[0], height[1]);
    _m.compose(_p.set(x, 0, z), _q.setFromEuler(_e.set(rand(-0.15, 0.15), rand(0, Math.PI), rand(-0.15, 0.15))), _s.set(rand(0.8, 1.3), h, 1));
    im.setMatrixAt(n, _m);
    c.copy(pick(palette)).offsetHSL(rand(-0.02, 0.02), 0, rand(-0.05, 0.05));
    im.setColorAt(n, c);
    n++;
  }
  const placed = n;
  im.computeBoundingSphere();
  // High and Ultra also let the grass take shadows (one more lookup per blade pixel).
  onQuality(t => { im.count = Math.min(placed, Math.round(base * t.grass)); im.receiveShadow = t.detail >= 2; });
  parent.add(im);
  return im;
}

function sky(parent, top, bottom, { stars = false } = {}) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(bottom) } },
    vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vp; void main(){ float t = smoothstep(-0.05, 0.55, vp.y); gl_FragColor = vec4(mix(bottom, top, t), 1.0);\n#include <colorspace_fragment>\n}',
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(380, 24, 16), mat);
  m.renderOrder = -10;
  parent.add(m);
  if (stars) {
    const pts = [];
    for (let i = 0; i < 900; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(0.05, 1), rand(-1, 1)).normalize().multiplyScalar(360);
      pts.push(v.x, v.y, v.z);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    parent.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false })));
  }
}

function clouds(parent, color = 0xffffff, n = 14, y = [45, 90]) {
  const grp = new THREE.Group();
  const items = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.2, 0.2);
    const d = rand(160, 230);
    const cy = rand(y[0], y[1]);
    const cx = Math.cos(a) * d, cz = Math.sin(a) * d;
    const puffs = 4 + Math.floor(rand(0, 4));
    for (let j = 0; j < puffs; j++) {
      const s = rand(8, 16);
      items.push({ pos: [cx + rand(-18, 18), cy + rand(-3, 5), cz + rand(-8, 8)], scale: [s * 1.4, s * 0.8, s] });
    }
  }
  inst(grp, GEO.sphereLo, color, items, { shadow: false, mat: new THREE.MeshToonMaterial({ color, gradientMap, fog: false }) });
  parent.add(grp);
  return grp;
}

const SHADOW_EXTENT = 32;
function lights(parent, { sky: skyC, ground, hemi = 1.6, sun = 0xffffff, sunI = 2.6, sunPos = [30, 50, 20] }) {
  const h = new THREE.HemisphereLight(skyC, ground, hemi);
  parent.add(h);
  const d = new THREE.DirectionalLight(sun, sunI);
  d.position.set(...sunPos);
  d.castShadow = true;
  // The shadow box follows the player and covers what the camera can see of the arena;
  // its size and resolution come from the quality tier.
  const sc = d.shadow.camera;
  sc.left = -SHADOW_EXTENT; sc.right = SHADOW_EXTENT; sc.top = SHADOW_EXTENT; sc.bottom = -SHADOW_EXTENT; sc.near = 1; sc.far = 160;
  d.shadow.bias = -0.0005;
  d.shadow.normalBias = 0.035;
  parent.add(d); parent.add(d.target);
  onQuality(t => {
    if (d.shadow.mapSize.x !== t.shadow) {
      d.shadow.mapSize.set(t.shadow, t.shadow);
      d.shadow.map?.dispose(); d.shadow.map = null;
    }
    d.shadow.radius = t.shadowRadius;
  });
  return { hemi: h, sun: d, offset: new THREE.Vector3(...sunPos) };
}

function ground(parent, tex, color = 0xffffff, radius = 140, y = 0) {
  const geo = new THREE.CircleGeometry(radius, 64).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshToonMaterial({ color, map: tex, gradientMap });
  // Large, soft world-space light/dark patches break up the texture repeat.
  mat.onBeforeCompile = sh => {
    sh.vertexShader = 'varying vec2 vGround;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vGround = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = 'varying vec2 vGround;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec2 q = vGround * 0.045;
        float n = sin(q.x * 1.7 + sin(q.y * 1.3)) * sin(q.y * 1.9 + sin(q.x * 0.9) * 1.4) + 0.5 * sin(q.x * 4.1 - q.y * 3.3);
        diffuseColor.rgb *= 1.0 + n * 0.07;
      }`);
  };
  const m = new THREE.Mesh(geo, mat);
  m.position.y = y;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function ringPositions(n, r, jitter = 0) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-jitter, jitter);
    out.push([Math.cos(a) * r, Math.sin(a) * r, a]);
  }
  return out;
}

// ---------- reusable giant props ----------
function picketFence(parent, r, n, h = 9, color = 0xf4f1ea) {
  const planks = [], tips = [];
  for (const [x, z, a] of ringPositions(n, r)) {
    const hh = h + rand(-0.4, 0.4);
    planks.push({ pos: [x, hh / 2, z], rot: [0, -a + Math.PI / 2, 0], scale: [1.5, hh, 0.35] });
    tips.push({ pos: [x, hh + 0.5, z], rot: [0, -a + Math.PI / 2 + Math.PI / 4, 0], scale: [1.07, 1.0, 1.07] });
  }
  inst(parent, GEO.box, color, planks, { outline: 0.12 });
  inst(parent, GEO.coneLo.clone().rotateY(Math.PI / 4), color, tips, { outline: 0.1 });
  // rails
  const rails = [];
  for (const [x, z, a] of ringPositions(n / 2, r - 0.4)) {
    for (const y of [2.5, h - 2]) rails.push({ pos: [x, y, z], rot: [0, -a + Math.PI / 2, 0], scale: [r * Math.PI * 2 / (n / 2) + 0.2, 0.7, 0.25] });
  }
  inst(parent, GEO.box, 0xd9d3c7, rails, { outline: 0.08 });
}

function tree(parent, x, z, s = 1, leaf = 0x4caf50, trunk = 0x8d5a3b) {
  part(GEO.cyl, trunk, { parent, pos: [x, 6 * s, z], scale: [1.2 * s, 12 * s, 1.2 * s], outline: 0.2 });
  const g = new THREE.Group(); g.position.set(x, 14 * s, z); parent.add(g);
  for (let i = 0; i < 5; i++) {
    part(GEO.sphere, i % 2 ? leaf : new THREE.Color(leaf).offsetHSL(0, 0, 0.06).getHex(), { parent: g, pos: [rand(-4, 4) * s, rand(-1.5, 3) * s, rand(-4, 4) * s], scale: rand(4.5, 6.5) * s, outline: 0.25 });
  }
}

function sunflower(parent, x, z, h) {
  part(GEO.cyl, 0x5a9e3a, { parent, pos: [x, h / 2, z], scale: [0.45, h, 0.45], outline: 0.1 });
  const head = new THREE.Group(); head.position.set(x, h, z); head.rotation.set(rand(0.2, 0.5), Math.atan2(-x, -z), 0); parent.add(head);
  part(GEO.cyl, 0x6b3e1f, { parent: head, rot: [Math.PI / 2, 0, 0], scale: [2.2, 0.5, 2.2], outline: 0.12 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    part(GEO.sphere, 0xffc93c, { parent: head, pos: [Math.cos(a) * 3.2, Math.sin(a) * 3.2, -0.1], rot: [0, 0, a], scale: [1.4, 0.6, 0.2], outline: 0.1 });
  }
  for (const s of [-1, 1]) part(GEO.sphere, 0x6fbf4a, { parent, pos: [x + s * 1.6, h * 0.45, z], rot: [0, 0, s * 0.6], scale: [1.8, 0.3, 0.9], outline: 0.08 });
}

function pumpkin(parent, x, z, s, colliders) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rand(0, 6); parent.add(g);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    part(GEO.sphere, i % 2 ? 0xf28c28 : 0xf6a13a, { parent: g, pos: [Math.cos(a) * 0.35 * s, 0.75 * s, Math.sin(a) * 0.35 * s], scale: [0.62 * s, 0.75 * s, 0.62 * s], outline: 0.08 });
  }
  part(GEO.cyl, 0x5d7a2e, { parent: g, pos: [0, 1.55 * s, 0], rot: [0.2, 0, 0.2], scale: [0.12 * s, 0.5 * s, 0.12 * s], outline: 0.05 });
  colliders?.push({ x, z, r: 0.95 * s });
}

function rock(parent, x, z, s, color = 0x9e9e9e, colliders) {
  part(GEO.ico, color, { parent, pos: [x, s * 0.35, z], rot: [rand(0, 3), rand(0, 3), rand(0, 3)], scale: [s, s * 0.7, s * 0.9], outline: 0.08 });
  colliders?.push({ x, z, r: s * 0.85 });
}

const taperGeo = new THREE.CylinderGeometry(1, 0.72, 1, 20); taperGeo.computeBoundingSphere();
function flowerPot(parent, x, z, s, colliders, plant = true) {
  part(taperGeo, 0xd2693c, { parent, pos: [x, s * 0.8, z], scale: [s, s * 1.6, s], outline: 0.1 });
  part(GEO.cyl, 0xe07a48, { parent, pos: [x, s * 1.6, z], scale: [s * 1.08, s * 0.25, s * 1.08], outline: 0.08 });
  part(GEO.cyl, 0x5b3a29, { parent, pos: [x, s * 1.7, z], scale: [s * 0.95, 0.05, s * 0.95], shadow: false });
  if (plant) {
    for (let i = 0; i < 5; i++) {
      part(GEO.sphere, pick([0x52b788, 0x40916c, 0x74c69d]), { parent, pos: [x + rand(-0.5, 0.5) * s, s * (2.1 + rand(0, 0.8)), z + rand(-0.5, 0.5) * s], scale: [s * 0.55, s * 0.4, s * 0.55], outline: 0.08 });
    }
    if (Math.random() < 0.6) {
      for (let i = 0; i < 3; i++) part(GEO.sphere, pick([0xff595e, 0xffca3a, 0xff70a6]), { parent, pos: [x + rand(-0.6, 0.6) * s, s * 2.9, z + rand(-0.6, 0.6) * s], scale: s * 0.2, outline: 0.04 });
    }
  }
  colliders?.push({ x, z, r: s * 0.95 });
}

function wateringCan(parent, x, z, s, rotY, colliders) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY; parent.add(g);
  part(GEO.cyl, 0x2a9d8f, { parent: g, pos: [0, 1.6 * s, 0], scale: [1.4 * s, 3.2 * s, 1.4 * s], outline: 0.1 });
  part(GEO.cyl, 0x21867a, { parent: g, pos: [2.0 * s, 2.0 * s, 0], rot: [0, 0, -0.9], scale: [0.25 * s, 3.4 * s, 0.25 * s], outline: 0.08 });
  part(GEO.cyl, 0x21867a, { parent: g, pos: [3.4 * s, 3.1 * s, 0], rot: [0, 0, -0.9], scale: [0.45 * s, 0.4 * s, 0.45 * s], outline: 0.06 });
  part(GEO.torus, 0x21867a, { parent: g, pos: [-0.6 * s, 3.4 * s, 0], rot: [0, 0, 0.3], scale: [1.0 * s, 1.0 * s, 1.2 * s], outline: 0.05 });
  colliders?.push({ x, z, r: 1.5 * s });
}

function crate(parent, x, z, s, colliders, color = 0xc8955c) {
  const g = new THREE.Group(); g.position.set(x, s / 2, z); g.rotation.y = rand(0, 1.5); parent.add(g);
  part(GEO.box, color, { parent: g, scale: s, outline: 0.08 });
  for (const y of [-0.38, 0.38]) for (const zz of [-0.51, 0.51]) part(GEO.box, 0x8d5a3b, { parent: g, pos: [0, y * s, zz * s], scale: [s * 1.02, s * 0.16, s * 0.04] });
  colliders?.push({ x, z, r: s * 0.7 });
}

function houseFacade(parent, x, z, rotY, color, roof) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY; parent.add(g);
  part(GEO.box, color, { parent: g, pos: [0, 18, 0], scale: [60, 36, 8], outline: 0.4 });
  const prism = new THREE.CylinderGeometry(1, 1, 1, 3); prism.computeBoundingSphere();
  part(prism, roof, { parent: g, pos: [0, 44, 0], rot: [0, 0, Math.PI / 2], scale: [12, 64, 12], outline: 0.4 });
  for (const wx of [-18, 18]) {
    part(GEO.box, 0xffffff, { parent: g, pos: [wx, 22, 4.2], scale: [11, 13, 0.5], outline: 0.2 });
    part(GEO.box, 0x9ad1ff, { parent: g, pos: [wx, 22, 4.5], scale: [9, 11, 0.3] });
    part(GEO.box, 0xffffff, { parent: g, pos: [wx, 22, 4.7], scale: [0.6, 11, 0.2] });
    part(GEO.box, 0xffffff, { parent: g, pos: [wx, 22, 4.7], scale: [9, 0.6, 0.2] });
    for (const s of [-1, 1]) part(GEO.box, 0x2a9d8f, { parent: g, pos: [wx + s * 7, 22, 4.3], scale: [3, 13, 0.4], outline: 0.15 });
  }
  part(GEO.box, 0xd62828, { parent: g, pos: [0, 9, 4.2], scale: [10, 18, 0.6], outline: 0.2 });
  part(GEO.sphere, 0xffd23f, { parent: g, pos: [3, 9, 4.7], scale: 0.6 });
}

// ---------- area builders ----------
const builders = {
  patch(w) {
    const g = w.group;
    sky(g, 0x4aa8ff, 0xc9ecff);
    clouds(g);
    w.light = lights(g, { sky: 0xbfe6ff, ground: 0x5a8f3a, hemi: 1.7, sunI: 2.7 });
    w.fog = new THREE.Fog(0xc9ecff, 70, 260);
    const tex = canvasTex(256, (c, s) => {
      c.fillStyle = '#69bf45'; c.fillRect(0, 0, s, s);
      blobs(c, s, ['#5fb33d', '#74c94f', '#62b740'], 60, 10, 30);
    }, 18);
    ground(g, tex);
    // dirt path
    part(GEO.circle, 0xc8a06a, { parent: g, pos: [0, 0.01, 0], scale: [9, 1, 9], shadow: false, receive: true });
    grassField(g, { count: 16000, radius: 60, colors: [0x4fae3a, 0x6cc94a, 0x8fd65a], avoid: [{ x: 0, z: 0, r: 8.5 }] });
    picketFence(g, 47, 110);
    houseFacade(g, 0, -90, 0, 0xf6d7a7, 0x8d4b3b);
    houseFacade(g, -95, 10, Math.PI / 2, 0x7aa6e0, 0x3d5a80);
    for (let i = 0; i < 9; i++) {
      const a = rand(0, Math.PI * 2), d = rand(60, 110);
      tree(g, Math.cos(a) * d, Math.sin(a) * d, rand(1.2, 1.8));
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      sunflower(g, Math.cos(a) * rand(33, 42), Math.sin(a) * rand(33, 42), rand(14, 22));
    }
    // giant cabbages & carrot tops beyond the arena
    for (let i = 0; i < 14; i++) {
      const a = rand(0, Math.PI * 2), d = rand(30, 43);
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.random() < 0.5) {
        for (let j = 0; j < 6; j++) part(GEO.sphere, pick([0x80b918, 0x55a630, 0xaacc00]), { parent: g, pos: [x + rand(-1, 1), 1.6 + rand(0, 1.2), z + rand(-1, 1)], scale: [2.4, 1.6, 2.4], rot: [rand(-0.5, 0.5), rand(0, 3), 0], outline: 0.12 });
      } else {
        part(GEO.cone, 0xf3722c, { parent: g, pos: [x, 0.6, z], rot: [Math.PI, 0, 0], scale: [1.4, 1.6, 1.4], outline: 0.1 });
        for (let j = 0; j < 5; j++) part(GEO.cone, 0x52b788, { parent: g, pos: [x + rand(-0.4, 0.4), 4, z + rand(-0.4, 0.4)], rot: [rand(-0.4, 0.4), 0, rand(-0.4, 0.4)], scale: [0.5, 6, 0.5], outline: 0.08 });
      }
    }
    // in-arena obstacles
    pumpkin(g, 10, 6, 2.4, w.colliders);
    pumpkin(g, -13, -9, 2.0, w.colliders);
    pumpkin(g, -6, 16, 1.6, w.colliders);
    rock(g, 15, -12, 2.2, 0xa8a8a8, w.colliders);
    rock(g, -18, 6, 1.6, 0x9e9e9e, w.colliders);
    wateringCan(g, 4, -17, 1.1, 0.7, w.colliders);
    flowerPot(g, -11, 11, 1.5, w.colliders);
    flowerPot(g, 19, 9, 1.8, w.colliders);
    for (let i = 0; i < 20; i++) {
      const a = rand(0, 6.28), d = rand(10, 25);
      part(GEO.cyl, 0xfff3e0, { parent: g, pos: [Math.cos(a) * d, 0.25, Math.sin(a) * d], scale: [0.12, 0.5, 0.12] });
      part(GEO.sphere, pick([0xe63946, 0xff8fab, 0xffb703]), { parent: g, pos: [Math.cos(a) * d, 0.55, Math.sin(a) * d], scale: [0.35, 0.2, 0.35], outline: 0.04 });
    }
  },

  greenhouse(w) {
    const g = w.group;
    sky(g, 0x8fd3ff, 0xfff1d6);
    clouds(g, 0xffffff, 10);
    w.light = lights(g, { sky: 0xfff4dc, ground: 0xb58b5a, hemi: 1.8, sun: 0xfff0d0, sunI: 2.5, sunPos: [-25, 55, 15] });
    w.fog = new THREE.Fog(0xfff1d6, 70, 240);
    // sun pouring through the glass roof
    w.shafts = [[-14, 8], [6, -12], [16, 10], [-4, 18]].map(([x, z], i) =>
      lightShaft(g, [x - 14, 34, z + 6], [x, 0, z], 2.5, 4.5, 0xfff4d6, 0.13 + (i % 2) * 0.04));
    const tex = canvasTex(256, (c, s) => {
      const t = s / 2;
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        c.fillStyle = (i + j) % 2 ? '#f3e2c4' : '#e7b48a';
        c.fillRect(i * t, j * t, t, t);
      }
      c.strokeStyle = '#c99a72'; c.lineWidth = 6;
      for (let i = 0; i <= 2; i++) { c.beginPath(); c.moveTo(i * t, 0); c.lineTo(i * t, s); c.stroke(); c.beginPath(); c.moveTo(0, i * t); c.lineTo(s, i * t); c.stroke(); }
      blobs(c, s, ['rgba(255,255,255,0.08)', 'rgba(120,70,30,0.06)'], 30, 5, 18);
    }, 45);
    ground(g, tex);
    // glass walls
    const frames = [], panes = [], beams = [];
    for (const [x, z, a] of ringPositions(28, 42)) {
      frames.push({ pos: [x, 14, z], rot: [0, -a + Math.PI / 2, 0], scale: [0.6, 28, 0.6] });
      panes.push({ pos: [x, 14, z], rot: [0, -a + Math.PI / 2 + Math.PI / 28, 0], scale: [9.3, 28, 0.15] });
      beams.push({ pos: [x * 0.5, 34, z * 0.5], rot: [0, -a, 0.42], scale: [46, 0.6, 0.6] });
    }
    inst(g, GEO.box, 0xffffff, frames, { outline: 0.1 });
    inst(g, GEO.box, 0, panes, { shadow: false, mat: new THREE.MeshToonMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.28, gradientMap, depthWrite: false }) });
    inst(g, GEO.box, 0xffffff, beams, { outline: 0.1, shadow: false });
    const rails = [];
    for (const [x, z, a] of ringPositions(28, 41.8)) for (const y of [8, 18, 28]) rails.push({ pos: [x, y, z], rot: [0, -a + Math.PI / 2 + Math.PI / 28, 0], scale: [9.4, 0.4, 0.4] });
    inst(g, GEO.box, 0xffffff, rails, { shadow: false });
    // giant potting tables with pots beyond the arena
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.25, d = 35;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const tg = new THREE.Group(); tg.position.set(x, 0, z); tg.rotation.y = -a + Math.PI / 2; g.add(tg);
      part(GEO.box, 0xa47148, { parent: tg, pos: [0, 7, 0], scale: [16, 0.8, 6], outline: 0.15 });
      for (const lx of [-7, 7]) for (const lz of [-2.5, 2.5]) part(GEO.box, 0x8d5a3b, { parent: tg, pos: [lx, 3.5, lz], scale: [0.7, 7, 0.7], outline: 0.1 });
      for (let k = -1; k <= 1; k++) flowerPot(tg, k * 5, 0, rand(1.3, 1.8));
    }
    // hanging tomato vines
    for (let i = 0; i < 10; i++) {
      const a = rand(0, 6.28), d = rand(30, 39);
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      part(GEO.cyl, 0x2d6a4f, { parent: g, pos: [x, 10, z], scale: [0.3, 20, 0.3], outline: 0.06 });
      for (let k = 0; k < 6; k++) part(GEO.sphere, k % 3 ? 0x52b788 : 0xe63946, { parent: g, pos: [x + rand(-1, 1), rand(3, 18), z + rand(-1, 1)], scale: k % 3 ? [1, 0.4, 0.6] : 0.7, outline: 0.06 });
    }
    // in-arena: pots, seed bags, trowel
    flowerPot(g, 9, 8, 2.0, w.colliders);
    flowerPot(g, -12, -6, 1.6, w.colliders);
    flowerPot(g, -4, 15, 1.4, w.colliders);
    flowerPot(g, 14, -12, 1.5, w.colliders);
    crate(g, -16, 10, 2.6, w.colliders, 0xe9c46a);
    crate(g, 5, -15, 2.2, w.colliders, 0xf4a261);
    part(GEO.box, 0xbcc6cc, { parent: g, pos: [-19, 0.15, -3], rot: [0, 0.6, 0], scale: [1.4, 0.3, 6], outline: 0.05 });
    part(GEO.cyl, 0x8d5a3b, { parent: g, pos: [-17.5, 0.5, 0.5], rot: [Math.PI / 2, 0, 0.6], scale: [0.4, 4, 0.4], outline: 0.05 });
  },

  pond(w) {
    const g = w.group;
    sky(g, 0x3a86c8, 0xffd6a5);
    clouds(g, 0xfff3e6, 12);
    w.light = lights(g, { sky: 0xd8f0ff, ground: 0x4a7c59, hemi: 1.6, sun: 0xffe0b5, sunI: 2.6, sunPos: [40, 35, -25] });
    w.fog = new THREE.Fog(0xffe3c2, 70, 250);
    const tex = canvasTex(256, (c, s) => {
      c.fillStyle = '#d6c08f'; c.fillRect(0, 0, s, s);
      blobs(c, s, ['#cdb27c', '#e0cb9e', '#c9ad78'], 50, 6, 20);
      blobs(c, s, ['#a39071', '#b9a888'], 25, 2, 5);
    }, 22);
    ground(g, tex, 0xffffff, 31.5, 0);
    // grassy rim
    const rim = new THREE.Mesh(new THREE.RingGeometry(27, 31.5, 64).rotateX(-Math.PI / 2), toon(0x7cc35a));
    rim.position.y = 0.02; rim.receiveShadow = true; g.add(rim);
    grassField(g, { count: 5000, radius: 31, inner: 25, colors: [0x5fae3a, 0x7fc95a, 0x96d65e], height: [0.3, 0.9] });
    // shore edge & water
    part(GEO.cyl, 0x8a6f4d, { parent: g, pos: [0, -0.83, 0], scale: [31.6, 1.6, 31.6], shadow: false, receive: true });
    const water = new THREE.Mesh(new THREE.CircleGeometry(200, 64).rotateX(-Math.PI / 2), new THREE.MeshToonMaterial({ color: 0x3fb8c9, gradientMap }));
    water.position.y = -0.55; water.receiveShadow = true; g.add(water);
    const foam = new THREE.Mesh(new THREE.RingGeometry(31.6, 33, 64).rotateX(-Math.PI / 2), basic(0xe8fbff, { transparent: true, opacity: 0.8 }));
    foam.position.y = -0.5; g.add(foam);
    w.foam = foam;
    // lily pads & lotus
    w.pads = [];
    for (let i = 0; i < 26; i++) {
      const a = rand(0, 6.28), d = rand(36, 80), s = rand(3, 7);
      const pad = new THREE.Group(); pad.position.set(Math.cos(a) * d, -0.45, Math.sin(a) * d); pad.rotation.y = rand(0, 6.28); g.add(pad);
      const geo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, false, 0.3, Math.PI * 2 - 0.3); geo.computeBoundingSphere();
      part(geo, pick([0x52b788, 0x40916c, 0x6cc073]), { parent: pad, scale: [s, 0.2, s], outline: 0.1 });
      if (Math.random() < 0.35) {
        for (let k = 0; k < 7; k++) {
          const ka = (k / 7) * 6.28;
          part(GEO.sphere, k % 2 ? 0xffafcc : 0xffc8dd, { parent: pad, pos: [Math.cos(ka) * 0.9, 0.9, Math.sin(ka) * 0.9], rot: [Math.sin(ka) * 0.6, 0, -Math.cos(ka) * 0.6], scale: [0.6, 1.1, 0.35], outline: 0.05 });
        }
        part(GEO.sphere, 0xffd23f, { parent: pad, pos: [0, 0.9, 0], scale: 0.5 });
      }
      w.pads.push(pad);
    }
    // cattails & reeds ring
    for (let i = 0; i < 40; i++) {
      const a = rand(0, 6.28), d = rand(33, 48);
      const x = Math.cos(a) * d, z = Math.sin(a) * d, h = rand(10, 20);
      part(GEO.cyl, 0x6a994e, { parent: g, pos: [x, h / 2 - 1, z], rot: [rand(-0.08, 0.08), 0, rand(-0.08, 0.08)], scale: [0.22, h, 0.22] });
      if (i % 2) part(GEO.capsule, 0x7f4f24, { parent: g, pos: [x, h - 2, z], scale: [0.9, 2.2, 0.9], outline: 0.08 });
    }
    for (let i = 0; i < 8; i++) {
      const a = rand(0, 6.28), d = rand(90, 140);
      tree(g, Math.cos(a) * d, Math.sin(a) * d, rand(1.6, 2.2), 0x2d6a4f);
    }
    // in-arena: rocks, log, mushrooms
    rock(g, 11, 7, 2.4, 0x8d99ae, w.colliders);
    rock(g, -14, -8, 2.0, 0x8d99ae, w.colliders);
    rock(g, -5, 17, 1.6, 0xa3b1c2, w.colliders);
    rock(g, 16, -14, 1.5, 0x8d99ae, w.colliders);
    part(GEO.cyl, 0x7f5539, { parent: g, pos: [-17, 1.1, 8], rot: [Math.PI / 2, 0, 0.9], scale: [1.1, 9, 1.1], outline: 0.08 });
    for (let k = 0; k < 4; k++) w.colliders.push({ x: -17 + Math.sin(0.9) * (k - 1.5) * 2.4, z: 8 + Math.cos(0.9) * (k - 1.5) * 2.4 * -1, r: 1.3 });
    for (let i = 0; i < 8; i++) {
      const a = rand(0, 6.28), d = rand(8, 24), x = Math.cos(a) * d, z = Math.sin(a) * d;
      part(GEO.cyl, 0xfff3e0, { parent: g, pos: [x, 0.35, z], scale: [0.18, 0.7, 0.18] });
      part(GEO.sphere, 0xd62828, { parent: g, pos: [x, 0.72, z], scale: [0.5, 0.3, 0.5], outline: 0.04 });
    }
  },

  shed(w) {
    const g = w.group;
    sky(g, 0x2b2d42, 0xf4a261);
    w.light = lights(g, { sky: 0xffd6a5, ground: 0x6d4c3d, hemi: 1.35, sun: 0xffb36b, sunI: 2.6, sunPos: [-40, 30, 30] });
    w.fog = new THREE.Fog(0x7a5240, 60, 160);
    const tex = canvasTex(256, (c, s) => {
      const pw = s / 4;
      for (let i = 0; i < 4; i++) {
        c.fillStyle = ['#b07d4f', '#a4714a', '#b98758', '#a87750'][i];
        c.fillRect(0, i * pw, s, pw);
        c.fillStyle = '#6f4a30'; c.fillRect(0, i * pw, s, 4);
        const off = (i * 97) % s;
        c.fillRect(off, i * pw, 4, pw);
        c.fillStyle = '#5a3a24';
        c.beginPath(); c.arc(off + 12, i * pw + pw / 2, 3, 0, 7); c.fill();
      }
      blobs(c, s, ['rgba(60,30,10,0.08)', 'rgba(255,220,180,0.06)'], 30, 4, 20);
    }, 30);
    ground(g, tex);
    // walls: big vertical planks
    const planks = [];
    for (const [x, z, a] of ringPositions(70, 46)) planks.push({ pos: [x, 20, z], rot: [0, -a + Math.PI / 2, 0], scale: [4.3, 40, 1], });
    inst(g, GEO.box, 0x8b5e3c, planks, { outline: 0.12 });
    // window with warm glow
    const win = new THREE.Group(); win.position.set(-38, 18, 26); win.lookAt(0, 18, 0); g.add(win);
    part(GEO.box, 0xffe8b0, { parent: win, pos: [0, 0, 0.6], scale: [16, 12, 0.3], mat: glow(0xffd59a, 2.2) });
    part(GEO.box, 0x5a3a24, { parent: win, pos: [0, 0, 0.9], scale: [0.7, 12, 0.3] });
    part(GEO.box, 0x5a3a24, { parent: win, pos: [0, 0, 0.9], scale: [16, 0.7, 0.3] });
    // dusty sunbeams falling through the window
    w.shafts = [
      lightShaft(g, [-37, 21, 23], [-4, 0, 4], 2.2, 5.5, 0xffd9a0, 0.32),
      lightShaft(g, [-37, 16, 29], [-9, 0, 15], 1.8, 4.5, 0xffd9a0, 0.26),
      lightShaft(g, [-36, 19, 19], [-12, 0, -6], 1.6, 4.2, 0xffd9a0, 0.22),
    ];
    // shelves with paint cans along the wall
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 1.0, d = 41;
      const sg = new THREE.Group(); sg.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); sg.rotation.y = -a - Math.PI / 2; g.add(sg);
      for (const y of [6, 13]) {
        part(GEO.box, 0x6f4a30, { parent: sg, pos: [0, y, 0], scale: [14, 0.6, 4.5], outline: 0.1 });
        for (let k = -2; k <= 2; k++) {
          const c = pick([0xe63946, 0x457b9d, 0xffb703, 0x2a9d8f, 0xf1faee]);
          part(GEO.cyl, 0xc0c6cc, { parent: sg, pos: [k * 2.6, y + 1.9, 0], scale: [1.1, 3.2, 1.1], outline: 0.08 });
          part(GEO.cyl, c, { parent: sg, pos: [k * 2.6, y + 1.7, 0.02], scale: [1.12, 1.6, 1.12] });
        }
      }
    }
    // giant rake & hammer
    part(GEO.cyl, 0xc68b59, { parent: g, pos: [30, 16, -24], rot: [0.25, 0, 0.3], scale: [0.6, 34, 0.6], outline: 0.1 });
    part(GEO.box, 0x8d99ae, { parent: g, pos: [34.5, 1.2, -28], rot: [0, 0.6, 0], scale: [10, 1, 1], outline: 0.1 });
    // hanging bulb
    part(GEO.cyl, 0x222222, { parent: g, pos: [0, 50, 0], scale: [0.1, 24, 0.1], shadow: false });
    part(GEO.sphere, null, { parent: g, pos: [0, 37, 0], scale: 1.4, mat: basic(0xfff1c1), shadow: false });
    const bulb = new THREE.PointLight(0xffd39a, 600, 90, 1.6); bulb.position.set(0, 35, 0); g.add(bulb);
    // in-arena obstacles
    crate(g, 9, 9, 3, w.colliders);
    crate(g, -14, -6, 2.4, w.colliders);
    crate(g, -10, 15, 2, w.colliders, 0xd4a373);
    for (const [x, z, c] of [[14, -11, 0x457b9d], [-19, 5, 0xe63946], [3, -17, 0xffb703]]) {
      part(GEO.cyl, 0xc0c6cc, { parent: g, pos: [x, 1.8, z], scale: [1.6, 3.6, 1.6], outline: 0.08 });
      part(GEO.cyl, c, { parent: g, pos: [x, 1.6, z], scale: [1.62, 1.8, 1.62] });
      w.colliders.push({ x, z, r: 1.7 });
    }
    flowerPot(g, 19, 6, 1.4, w.colliders, false);
    // spilled screws
    for (let i = 0; i < 16; i++) {
      const a = rand(0, 6.28), d = rand(5, 25);
      part(GEO.cyl, 0x9aa5b1, { parent: g, pos: [Math.cos(a) * d, 0.15, Math.sin(a) * d], rot: [Math.PI / 2, rand(0, 3), 0], scale: [0.12, 1.1, 0.12] });
    }
  },

  crater(w) {
    const g = w.group;
    sky(g, 0x10002b, 0x7b2cbf, { stars: true });
    clouds(g, 0x5a189a, 10, [40, 70]);
    w.light = lights(g, { sky: 0xc8b6ff, ground: 0x3c096c, hemi: 1.5, sun: 0xd0bfff, sunI: 2.2, sunPos: [-30, 45, -40] });
    w.fog = new THREE.Fog(0x4a1d7a, 55, 200);
    const tex = canvasTex(256, (c, s) => {
      c.fillStyle = '#4a3a63'; c.fillRect(0, 0, s, s);
      blobs(c, s, ['#544270', '#41325a', '#5b4a78'], 50, 8, 26);
      c.strokeStyle = '#b07cff'; c.lineWidth = 2.5;
      for (let i = 0; i < 10; i++) {
        c.beginPath(); let x = Math.random() * s, y = Math.random() * s; c.moveTo(x, y);
        for (let k = 0; k < 5; k++) { x += rand(-30, 30); y += rand(-30, 30); c.lineTo(x, y); }
        c.stroke();
      }
    }, 20);
    ground(g, tex);
    // moon
    part(GEO.sphere, null, { parent: g, pos: [-120, 140, -220], scale: 30, mat: basic(0xfff3c4, { fog: false }), shadow: false });
    // crater rim of rocks
    const rocks = [];
    for (const [x, z] of ringPositions(46, 40, 0.05)) {
      const s = rand(4, 9);
      rocks.push({ pos: [x * rand(1, 1.15), s * 0.3, z * rand(1, 1.15)], rot: [rand(0, 3), rand(0, 3), rand(0, 3)], scale: [s, s * rand(0.7, 1.3), s] });
    }
    inst(g, GEO.ico, 0x5a4a7a, rocks, { outline: 0.2 });
    // big glowing meteor
    part(GEO.ico, 0x3c2a52, { parent: g, pos: [0, 8, -60], rot: [0.4, 0.4, 0], scale: [14, 12, 13], outline: 0.3 });
    for (let i = 0; i < 9; i++) part(GEO.coneLo, null, { parent: g, pos: [rand(-10, 10), rand(6, 18), -50 + rand(-4, 4)], rot: [rand(-0.6, 0.6), 0, rand(-0.6, 0.6)], scale: [rand(1, 2), rand(4, 8), rand(1, 2)], mat: glow(0x72efdd, 2.4) });
    const meteorLight = new THREE.PointLight(0x9d4edd, 800, 120, 1.5); meteorLight.position.set(0, 12, -45); g.add(meteorLight);
    // crystals (decor + obstacles)
    w.crystals = [];
    for (let i = 0; i < 26; i++) {
      const a = rand(0, 6.28), d = rand(28, 38);
      const c = part(GEO.coneLo, null, { parent: g, pos: [Math.cos(a) * d, 2, Math.sin(a) * d], rot: [rand(-0.4, 0.4), 0, rand(-0.4, 0.4)], scale: [rand(0.6, 1.4), rand(3, 7), rand(0.6, 1.4)], mat: glow(pick([0x72efdd, 0xf7aef8, 0xb388eb]), 1.9) });
      c.castShadow = false;
      w.crystals.push(c);
    }
    for (const [x, z, s] of [[10, 8, 1.6], [-13, -7, 1.4], [-6, 16, 1.2], [15, -13, 1.3], [-18, 9, 1.0]]) {
      const cg = new THREE.Group(); cg.position.set(x, 0, z); g.add(cg);
      rock(cg, 0, 0, s * 1.5, 0x5a4a7a);
      for (let k = 0; k < 4; k++) part(GEO.coneLo, null, { parent: cg, pos: [rand(-0.6, 0.6) * s, 2 * s, rand(-0.6, 0.6) * s], rot: [rand(-0.5, 0.5), 0, rand(-0.5, 0.5)], scale: [0.45 * s, rand(2.5, 4) * s, 0.45 * s], mat: glow(pick([0x72efdd, 0xf7aef8]), 1.7), shadow: false });
      w.colliders.push({ x, z, r: s * 1.5 });
    }
    grassField(g, { count: 4000, radius: 36, colors: [0x7b5ea7, 0x9d79bc, 0x5e4b8b], height: [0.2, 0.5] });
  },
};

export function getWorld(idx, areaId) {
  if (built.has(areaId)) return built.get(areaId);
  const w = { id: areaId, idx, group: new THREE.Group(), colliders: [], fog: null, light: null };
  builders[areaId](w);
  // Merge all static scenery into a couple of draw calls.
  const animated = new Set([...(w.pads || []), ...(w.crystals || [])]);
  // Background props far outside the arena don't need to cast shadows into it.
  const wp = new THREE.Vector3();
  const far = o => o.getWorldPosition(wp).setY(0).length() > ARENA_R + 14;
  bake(w.group, { skip: o => animated.has(o), filter: far, noShadow: true });
  bake(w.group, { skip: o => animated.has(o) });
  w.ambient = makeAmbient(areaId);
  if (w.ambient) w.group.add(w.ambient.points);
  w.group.visible = false;
  scene.add(w.group);
  built.set(areaId, w);
  return w;
}

export function showWorld(w) {
  for (const o of built.values()) o.group.visible = o === w;
  scene.fog = w.fog;
  G.world = w;
}

const _lm = new THREE.Matrix4(), _lq = new THREE.Quaternion(), _lqi = new THREE.Quaternion(), _up = new THREE.Vector3(), _dir = new THREE.Vector3(), _f = new THREE.Vector3();
export function updateWorld(dt, focus) {
  const w = G.world;
  if (!w) return;
  if (w.light && focus) {
    // Snap the shadow box to whole shadow-map texels (in light space) so edges don't
    // crawl as the player moves.
    const sun = w.light.sun;
    const texel = (SHADOW_EXTENT * 2) / sun.shadow.mapSize.x;
    _lq.setFromRotationMatrix(_lm.lookAt(w.light.offset, _dir.set(0, 0, 0), _up.set(0, 1, 0)));   // = shadow camera orientation
    _f.copy(focus).applyQuaternion(_lqi.copy(_lq).invert());
    _f.x = Math.round(_f.x / texel) * texel; _f.y = Math.round(_f.y / texel) * texel;
    _f.applyQuaternion(_lq);
    sun.position.copy(_f).add(w.light.offset);
    sun.target.position.copy(_f);
  }
  if (w.pads) w.pads.forEach((p, i) => { p.position.y = -0.45 + Math.sin(G.time * 1.2 + i) * 0.06; p.rotation.y += dt * 0.02 * (i % 2 ? 1 : -1); });
  if (w.foam) w.foam.material.opacity = 0.6 + Math.sin(G.time * 2) * 0.2;
  if (w.crystals) w.crystals.forEach((c, i) => { c.position.y = 2 + Math.sin(G.time * 1.5 + i) * 0.3; });
  updateAmbient(w.ambient, G.time, camera.position, view.h * renderScale.cur);
  if (w.shafts) for (const m of w.shafts) m.material.uniforms.uTime.value = G.time;
}

// Soft volumetric light beam: an open cone, additive, fading along its length and at
// its silhouette edges, with a slow shimmer.
export function lightShaft(parent, from, to, r0, r1, color, strength = 0.35) {
  const len = new THREE.Vector3(...to).sub(new THREE.Vector3(...from)).length();
  const geo = new THREE.CylinderGeometry(r0, r1, len, 24, 1, true).translate(0, -len / 2, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: strength }, uTime: { value: 0 } },
    vertexShader: /* glsl */`
      varying float vAlong; varying float vEdge; varying vec3 vW;
      void main() {
        vAlong = uv.y;
        vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz;
        vec3 n = normalize(mat3(modelMatrix) * normal);
        vEdge = abs(dot(n, normalize(cameraPosition - wp.xyz)));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uStrength, uTime;
      varying float vAlong; varying float vEdge; varying vec3 vW;
      void main() {
        // no pow(): Metal's fast pow(0, y) returns NaN, which bloom then smears over the frame
        float e = clamp(vEdge, 0.0, 1.0);
        float a = smoothstep(0.0, 0.35, vAlong) * e * e * sqrt(e);
        a *= 0.8 + 0.2 * sin(uTime * 0.6 + vW.x * 0.15 + vW.z * 0.1);
        gl_FragColor = vec4(uColor * a * uStrength, 1.0);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...from);
  m.lookAt(new THREE.Vector3(...to));
  m.rotateX(-Math.PI / 2);   // the cone's -Y now points at `to`
  m.renderOrder = 4;
  m.userData.noBake = true;
  m.castShadow = m.receiveShadow = false;
  parent.add(m);
  return m;
}

// Push a circle out of obstacles and keep it inside the arena.
export function resolveCollision(pos, r, arena = ARENA_R) {
  const w = G.world;
  if (w) {
    for (const c of w.colliders) {
      const dx = pos.x - c.x, dz = pos.z - c.z;
      const d2 = dx * dx + dz * dz, min = c.r + r;
      if (d2 < min * min && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        pos.x = c.x + (dx / d) * min;
        pos.z = c.z + (dz / d) * min;
      }
    }
  }
  const d = Math.hypot(pos.x, pos.z);
  if (d > arena - r) {
    pos.x *= (arena - r) / d;
    pos.z *= (arena - r) / d;
  }
}
