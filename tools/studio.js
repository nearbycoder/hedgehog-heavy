// Renders the game's own models on a transparent background for marketing art.
// Driven by tools/studio capture scripts: window.studio.render(spec) -> PNG data URL.
import { THREE, gradientMap } from '../src/core.js';
import { makeHedgehog, makeGun, makeJelly } from '../src/models.js';
import { GUNS, ENEMIES, BOSSES } from '../src/data.js';

const canvas = document.getElementById('out');
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: false });
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
scene.add(new THREE.HemisphereLight(0xdff2ff, 0x8a6a50, 1.75));
const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(4, 7, 6); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.5, far: 40 });
key.shadow.bias = -0.0005; key.shadow.normalBias = 0.03;
scene.add(key);
const rim = new THREE.DirectionalLight(0xfff0d8, 1.2); rim.position.set(-5, 4, -6); scene.add(rim);
// contact shadow catcher
const shadowMat = new THREE.ShadowMaterial({ opacity: 0.28 });
const ground = new THREE.Mesh(new THREE.CircleGeometry(8, 48), shadowMat); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

const holder = new THREE.Group(); scene.add(holder);

function build(spec) {
  holder.clear();
  let obj;
  if (spec.kind === 'hedgehog') {
    const m = makeHedgehog();
    const gun = makeGun(spec.gun || 'thistle', GUNS[spec.gun || 'thistle']);
    m.gunMount.add(gun);
    obj = m.root;
  } else if (spec.kind === 'gun') {
    obj = new THREE.Group();
    const g = makeGun(spec.id, GUNS[spec.id]);
    obj.add(g);
  } else if (spec.kind === 'jelly') {
    const def = ENEMIES[spec.id];
    obj = makeJelly(spec.id, def.color).root;
  } else if (spec.kind === 'boss') {
    const def = BOSSES[spec.id];
    obj = makeJelly('boss', def.color, def.look).root;
  }
  obj.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
    // glow materials are pushed above 1.0 for the game's bloom; bring them back in range, keeping the hue
    const m = o.material;
    if (m && m.isMeshBasicMaterial && m.color) {
      const k = Math.max(m.color.r, m.color.g, m.color.b);
      if (k > 1) { o.material = m.clone(); o.material.color.multiplyScalar(1 / k); }
    }
  });
  holder.add(obj);
  return obj;
}

function frameTo(obj, spec) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  // re-centre horizontally, sit on the ground
  obj.position.x -= center.x; obj.position.z -= center.z;
  if (spec.kind === 'gun') obj.position.y -= center.y;
  ground.visible = spec.kind !== 'gun' && spec.shadow !== false;
  box.setFromObject(obj); box.getCenter(center); box.getSize(size);
  const radius = size.length() / 2;
  const fov = camera.fov * Math.PI / 180;
  const dist = (radius * (spec.zoom ?? 1.05)) / Math.sin(fov / 2);
  const elev = spec.elev ?? 0.12, az = spec.az ?? 0.35;
  camera.position.set(center.x + Math.sin(az) * Math.cos(elev) * dist, center.y + Math.sin(elev) * dist, center.z + Math.cos(az) * Math.cos(elev) * dist);
  camera.near = dist / 20; camera.far = dist * 4; camera.updateProjectionMatrix();
  camera.lookAt(center.x, center.y + (spec.lift ?? 0), center.z);
  return { center, radius };
}

// Crop to the visible pixels plus a margin (fraction of the larger side).
function trimmed(pad = 0.04) {
  const w = canvas.width, h = canvas.height;
  const c2 = document.createElement('canvas'); c2.width = w; c2.height = h;
  const ctx = c2.getContext('2d'); ctx.drawImage(canvas, 0, 0);
  const d = ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return canvas.toDataURL('image/png');
  const p = Math.round(Math.max(x1 - x0, y1 - y0) * pad);
  x0 = Math.max(0, x0 - p); y0 = Math.max(0, y0 - p); x1 = Math.min(w - 1, x1 + p); y1 = Math.min(h - 1, y1 + p);
  const out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(c2, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

window.studio = {
  ready: true,
  // spec: { kind, id, gun, size:[w,h], az, elev, zoom, spin } -> data URL
  render(spec) {
    const [w, h] = spec.size || [1024, 1024];
    renderer.setPixelRatio(1); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const obj = build(spec);
    if (spec.pose) spec.pose(obj);
    if (spec.kind === 'gun') obj.rotation.y = -Math.PI / 2;      // side-on
    frameTo(obj, spec);
    if (spec.spin) holder.rotation.y = spec.spin; else holder.rotation.y = 0;
    renderer.render(scene, camera);
    return spec.trim === false ? canvas.toDataURL('image/png') : trimmed(spec.pad ?? 0.03);
  },
  // turntable: returns n frames rotating the model about Y, framing fixed from frame 0
  turntable(spec, n) {
    const [w, h] = spec.size || [512, 512];
    renderer.setPixelRatio(1); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const obj = build(spec);
    holder.rotation.y = 0;
    frameTo(obj, { ...spec, zoom: (spec.zoom ?? 1.05) * 1.02 });
    const frames = [];
    for (let i = 0; i < n; i++) { holder.rotation.y = (i / n) * Math.PI * 2; renderer.render(scene, camera); frames.push(canvas.toDataURL('image/png')); }
    return frames;
  },
};
