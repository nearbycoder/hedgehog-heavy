// Procedural character, gun and pickup models built from primitives.
import { THREE, GEO, part, basic, glow, gradientMap } from './core.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bake } from './bake.js';

const UP = new THREE.Vector3(0, 1, 0);

// Quills: many small cones over part of an ellipsoid, merged into one geometry with vertex colors.
function quillGeometry({ radii, center = [0, 0, 0], count = 60, len = 0.26, rad = 0.055, filter = () => true, base = 0x4a3224, tip = 0xe9d5b0 }) {
  const geos = [];
  const cBase = new THREE.Color(base), cTip = new THREE.Color(tip);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const total = count * 3;
  for (let i = 0; i < total && geos.length < count; i++) {
    const y = 1 - (i / (total - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i;
    const dir = new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r);
    if (!filter(dir)) continue;
    const g = new THREE.ConeGeometry(rad, len, 5);
    g.translate(0, len / 2, 0);
    // vertex colors: tip lighter
    const pos = g.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) {
      const c = pos.getY(v) > len * 0.6 ? cTip : cBase;
      cols[v * 3] = c.r; cols[v * 3 + 1] = c.g; cols[v * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    // Tilt quills backward a bit so they feel swept.
    const d = dir.clone();
    d.z -= 0.35; d.y += 0.15; d.normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, d);
    g.applyQuaternion(q);
    g.translate(center[0] + dir.x * radii[0] * 0.92, center[1] + dir.y * radii[1] * 0.92, center[2] + dir.z * radii[2] * 0.92);
    geos.push(g);
  }
  const merged = mergeGeometries(geos);
  geos.forEach(g => g.dispose());
  merged.computeBoundingSphere();
  return merged;
}
const quillMat = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: gradientMap });
quillMat.defines = { TOON_RIM: '' };

let _bodyQuills = null, _headQuills = null, _ballQuills = null;

export function makeHedgehog() {
  const C = { fur: 0x9c6a43, face: 0xf3dcb5, quill: 0x4f3426, nose: 0x1d1412, eye: 0x140d0b, paw: 0x7a4e33 };
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const OL = 0.03;

  // Torso
  part(GEO.sphere, C.face, { parent: body, pos: [0, 0.6, 0.03], scale: [0.38, 0.46, 0.34], outline: OL });
  part(GEO.sphere, C.quill, { parent: body, pos: [0, 0.64, -0.07], scale: [0.43, 0.51, 0.38], outline: OL });
  if (!_bodyQuills) _bodyQuills = quillGeometry({ radii: [0.43, 0.51, 0.38], center: [0, 0.64, -0.07], count: 70, len: 0.3, rad: 0.06, filter: d => d.z < 0.15 && d.y > -0.6 });
  const bq = new THREE.Mesh(_bodyQuills, quillMat); bq.castShadow = true; body.add(bq);

  // Head
  const head = new THREE.Group(); head.position.set(0, 1.08, 0.04); body.add(head);
  part(GEO.sphere, C.fur, { parent: head, pos: [0, 0, -0.02], scale: [0.3, 0.27, 0.29], outline: OL });
  part(GEO.sphere, C.face, { parent: head, pos: [0, -0.04, 0.1], scale: [0.24, 0.2, 0.22] });
  part(GEO.cone, C.face, { parent: head, pos: [0, -0.06, 0.33], rot: [Math.PI / 2, 0, 0], scale: [0.12, 0.24, 0.1], outline: 0.02 });
  part(GEO.sphere, C.nose, { parent: head, pos: [0, -0.06, 0.45], scale: 0.055 });
  for (const s of [-1, 1]) {
    part(GEO.sphere, C.eye, { parent: head, pos: [s * 0.11, 0.04, 0.24], scale: [0.045, 0.06, 0.04] });
    part(GEO.sphere, null, { parent: head, pos: [s * 0.11 + 0.012, 0.065, 0.27], scale: 0.014, mat: basic(0xffffff), shadow: false });
    part(GEO.sphere, C.fur, { parent: head, pos: [s * 0.2, 0.18, -0.02], scale: [0.07, 0.08, 0.04], outline: 0.02 });
    part(GEO.sphere, 0xe89a8a, { parent: head, pos: [s * 0.2, 0.18, 0.005], scale: [0.045, 0.055, 0.02], shadow: false });
    // cheeks
    part(GEO.sphere, 0xf2a3a0, { parent: head, pos: [s * 0.16, -0.05, 0.2], scale: [0.04, 0.025, 0.02], shadow: false });
  }
  // grumpy brows
  part(GEO.box, C.quill, { parent: head, pos: [-0.1, 0.12, 0.24], rot: [0, 0, -0.35], scale: [0.09, 0.022, 0.02], shadow: false });
  part(GEO.box, C.quill, { parent: head, pos: [0.1, 0.12, 0.24], rot: [0, 0, 0.35], scale: [0.09, 0.022, 0.02], shadow: false });
  if (!_headQuills) _headQuills = quillGeometry({ radii: [0.3, 0.27, 0.29], center: [0, 0, -0.02], count: 34, len: 0.24, rad: 0.05, filter: d => d.z < -0.05 && d.y > -0.2 });
  const hq = new THREE.Mesh(_headQuills, quillMat); hq.castShadow = true; head.add(hq);

  // Feet
  const feet = [];
  for (const s of [-1, 1]) {
    const f = part(GEO.sphere, C.paw, { parent: root, pos: [s * 0.15, 0.06, 0.06], scale: [0.1, 0.07, 0.15], outline: 0.02 });
    feet.push(f);
  }
  // Gun mount + arms
  const gunMount = new THREE.Group(); gunMount.position.set(0.1, 0.68, 0.22); body.add(gunMount);
  const arms = [];
  for (const s of [-1, 1]) {
    const a = part(GEO.capsule, C.fur, { parent: body, pos: [s * 0.3, 0.72, 0.16], rot: [Math.PI / 2.4, 0, -s * 0.5], scale: [0.11, 0.22, 0.11], outline: 0.02 });
    arms.push(a);
  }

  // Rolled-up ball form
  const ball = new THREE.Group(); ball.visible = false; ball.position.y = 0.45; root.add(ball);
  part(GEO.sphere, C.quill, { parent: ball, scale: 0.4, outline: OL });
  if (!_ballQuills) _ballQuills = quillGeometry({ radii: [0.4, 0.4, 0.4], count: 90, len: 0.26, rad: 0.06, filter: () => true });
  const blq = new THREE.Mesh(_ballQuills, quillMat); blq.castShadow = true; ball.add(blq);

  return { root, body, head, feet, arms, gunMount, ball };
}

// ---------------- Guns ----------------
export function makeGun(id, def) {
  const g = new THREE.Group();
  const [c1, c2, c3] = def.colors;
  const OL = 0.025;
  const muzzle = new THREE.Object3D();
  const P = (geo, color, o) => part(geo, color, { parent: g, outline: OL, ...o });
  const R90 = [Math.PI / 2, 0, 0];
  switch (id) {
    case 'pea':
      P(GEO.cyl, c1, { pos: [0, 0, 0.25], rot: R90, scale: [0.09, 0.75, 0.09] });
      P(GEO.cyl, c2, { pos: [0, 0, 0.64], rot: R90, scale: [0.12, 0.06, 0.12] });
      P(GEO.box, c2, { pos: [0, -0.04, -0.25], rot: [0.15, 0, 0], scale: [0.12, 0.18, 0.35] });
      P(GEO.sphere, 0x7ccf4f, { pos: [0, 0.14, 0.15], scale: [0.07, 0.06, 0.28] });
      P(GEO.box, c2, { pos: [0, -0.15, 0.0], rot: [0.3, 0, 0], scale: [0.07, 0.2, 0.08] });
      muzzle.position.set(0, 0, 0.7);
      break;
    case 'thistle':
      P(GEO.box, c1, { pos: [0, 0, 0.05], scale: [0.18, 0.2, 0.6] });
      P(GEO.cyl, c2, { pos: [0, 0.02, 0.55], rot: R90, scale: [0.045, 0.5, 0.045] });
      P(GEO.cyl, c3, { pos: [0, -0.2, 0.05], rot: [0, 0, Math.PI / 2], scale: [0.16, 0.14, 0.16] });
      P(GEO.sphere, 0xc77dff, { pos: [0, 0.02, 0.82], scale: 0.07 });
      P(GEO.box, c2, { pos: [0, -0.02, -0.33], scale: [0.1, 0.14, 0.25] });
      muzzle.position.set(0, 0.02, 0.86);
      break;
    case 'acorn':
      for (const s of [-1, 1]) P(GEO.cyl, c2, { pos: [s * 0.07, 0, 0.3], rot: R90, scale: [0.07, 0.75, 0.07] });
      P(GEO.box, c1, { pos: [0, -0.02, -0.05], scale: [0.24, 0.2, 0.4] });
      P(GEO.sphere, c3, { pos: [0, 0, 0.66], scale: [0.18, 0.15, 0.1] });
      P(GEO.box, c2, { pos: [0, -0.06, -0.35], rot: [0.2, 0, 0], scale: [0.14, 0.2, 0.3] });
      muzzle.position.set(0, 0, 0.72);
      break;
    case 'pinecone':
      P(GEO.cyl, c1, { pos: [0, 0.03, 0.2], rot: R90, scale: [0.17, 0.9, 0.17] });
      P(GEO.torus, c3, { pos: [0, 0.03, 0.66], scale: [0.17, 0.17, 0.3] });
      P(GEO.cone, c2, { pos: [0, 0.03, 0.62], rot: R90, scale: [0.1, 0.16, 0.1] });
      P(GEO.box, c2, { pos: [0, -0.18, 0.0], scale: [0.08, 0.22, 0.1] });
      P(GEO.box, 0x333333, { pos: [0, 0.24, 0.1], scale: [0.05, 0.08, 0.2] });
      muzzle.position.set(0, 0.03, 0.72);
      break;
    case 'dew':
      P(GEO.capsule, c2, { pos: [0, 0, 0.15], rot: R90, scale: [0.24, 0.6, 0.22] });
      P(GEO.sphere, null, { pos: [0, 0.1, 0.1], scale: 0.1, mat: basic(c1) });
      for (let i = 0; i < 3; i++) P(GEO.torus, c3, { pos: [0, 0, 0.42 + i * 0.12], scale: [0.09, 0.09, 0.2] });
      P(GEO.cyl, c3, { pos: [0, 0, 0.6], rot: R90, scale: [0.04, 0.45, 0.04] });
      muzzle.position.set(0, 0, 0.84);
      break;
    case 'firefly': {
      const jar = new THREE.MeshToonMaterial({ color: 0xd8f3ff, transparent: true, opacity: 0.45, gradientMap: gradientMap });
      P(GEO.cyl, null, { pos: [0, 0.05, 0.05], scale: [0.18, 0.42, 0.18], mat: jar, outline: 0.02 }).castShadow = false;
      P(GEO.cyl, c2, { pos: [0, 0.29, 0.05], scale: [0.19, 0.06, 0.19] });
      for (let i = 0; i < 4; i++) P(GEO.sphere, null, { pos: [Math.cos(i * 1.7) * 0.08, -0.05 + i * 0.07, 0.05 + Math.sin(i * 1.7) * 0.08], scale: 0.035, mat: basic(c1), outline: 0 });
      for (const s of [-1, 1]) P(GEO.cyl, c3, { pos: [s * 0.06, 0.05, 0.48], rot: R90, scale: [0.025, 0.5, 0.025] });
      P(GEO.box, c2, { pos: [0, -0.05, -0.28], scale: [0.12, 0.15, 0.3] });
      muzzle.position.set(0, 0.05, 0.75);
      break;
    }
    case 'honey':
      P(GEO.sphere, c3, { pos: [0, 0.05, 0.0], scale: [0.24, 0.22, 0.26] });
      P(GEO.cyl, c2, { pos: [0, 0.26, 0.0], scale: [0.14, 0.06, 0.14] });
      P(GEO.cyl, c1, { pos: [0, 0.02, 0.42], rot: R90, scale: [0.09, 0.5, 0.09] });
      P(GEO.cone, c1, { pos: [0, 0.02, 0.72], rot: [-Math.PI / 2, 0, 0], scale: [0.14, 0.14, 0.14] });
      P(GEO.box, c2, { pos: [0, -0.1, -0.35], scale: [0.1, 0.14, 0.28] });
      muzzle.position.set(0, 0.02, 0.8);
      break;
    case 'thorn':
      P(GEO.box, c2, { pos: [0, 0, 0.0], scale: [0.16, 0.18, 0.7] });
      for (const s of [-1, 1]) P(GEO.box, 0x9aa5b1, { pos: [s * 0.05, 0, 0.75], scale: [0.03, 0.08, 0.9] });
      P(GEO.cone, c1, { pos: [0, 0, 1.0], rot: R90, scale: [0.05, 0.4, 0.05] });
      P(GEO.cyl, 0x333333, { pos: [0, 0.16, 0.1], rot: R90, scale: [0.045, 0.3, 0.045] });
      P(GEO.box, c2, { pos: [0, -0.04, -0.45], scale: [0.12, 0.16, 0.3] });
      muzzle.position.set(0, 0, 1.2);
      break;
  }
  g.add(muzzle);
  g.userData.muzzle = muzzle;
  return g;
}

// ---------------- Jellies ----------------
// Built at unit radius; caller scales root by enemy radius.
export function makeJelly(type, color, bossLook = null) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const OL = 0.06;
  const flash = [];
  const main = part(GEO.sphereMid, color, { parent: body, pos: [0, 0.85, 0], scale: [1, 0.85, 1], outline: OL });
  flash.push(main);
  // belly lighter
  const light = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35).getHex();
  const belly = part(GEO.sphereMid, light, { parent: body, pos: [0, 0.68, 0.28], scale: [0.72, 0.55, 0.75], shadow: false });
  flash.push(belly);
  // gloss highlight
  part(GEO.sphereLo, null, { parent: body, pos: [-0.42, 1.38, 0.42], rot: [0.4, 0, 0.5], scale: [0.2, 0.09, 0.12], mat: basic(0xffffff), shadow: false });
  // eyes
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = part(GEO.sphereLo, 0xffffff, { parent: body, pos: [s * 0.34, 1.05, 0.74], scale: [0.25, 0.3, 0.2], shadow: false, outline: 0.04 });
    part(GEO.sphereLo, null, { parent: e, pos: [0, -0.1, 0.72], scale: [0.55, 0.55, 0.4], mat: basic(0x1a1020), shadow: false });
    part(GEO.sphereLo, null, { parent: e, pos: [0.2, 0.15, 0.95], scale: 0.18, mat: basic(0xffffff), shadow: false });
    eyes.push(e);
  }
  part(GEO.sphereLo, null, { parent: body, pos: [0, 0.72, 0.93], scale: [0.16, 0.08, 0.06], mat: basic(0x3a1020), shadow: false });

  const extra = { flaps: [], spark: null };
  switch (type) {
    case 'zoomer':
      for (const s of [-1, 1]) {
        const w = part(GEO.sphereMid, 0xffffff, { parent: body, pos: [s * 0.8, 1.3, -0.2], rot: [0, 0, s * 0.5], scale: [0.55, 0.12, 0.3], outline: 0.04, shadow: false });
        extra.flaps.push(w);
      }
      part(GEO.cyl, 0x2a2a2a, { parent: body, pos: [0, 1.75, 0.2], rot: [0.3, 0, 0], scale: [0.03, 0.4, 0.03] });
      part(GEO.sphereMid, 0xffe066, { parent: body, pos: [0, 1.95, 0.27], scale: 0.1, outline: 0.03 });
      break;
    case 'spitter':
      part(GEO.cyl, new THREE.Color(color).multiplyScalar(0.7).getHex(), { parent: body, pos: [0, 1.7, 0.15], rot: [0.5, 0, 0], scale: [0.2, 0.45, 0.2], outline: 0.04 });
      part(GEO.cyl, null, { parent: body, pos: [0, 1.88, 0.27], rot: [0.5, 0, 0], scale: [0.14, 0.05, 0.14], mat: basic(0x3a1020) });
      break;
    case 'splitter':
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        flash.push(part(GEO.sphereMid, color, { parent: body, pos: [Math.cos(a) * 0.45, 1.55, Math.sin(a) * 0.45 - 0.1], scale: 0.32, outline: 0.04 }));
      }
      break;
    case 'bomber':
      part(GEO.cyl, 0x4a4a4a, { parent: body, pos: [0, 1.62, 0], scale: [0.25, 0.18, 0.25], outline: 0.04 });
      part(GEO.cyl, 0xb08968, { parent: body, pos: [0.05, 1.85, 0], rot: [0, 0, -0.4], scale: [0.04, 0.35, 0.04] });
      extra.spark = part(GEO.sphereMid, null, { parent: body, pos: [0.13, 2.02, 0], scale: 0.12, mat: glow(0xffe14d, 3), shadow: false });
      break;
    case 'bruiser': {
      const bucket = part(GEO.cyl, 0x9aa7b4, { parent: body, pos: [0, 1.55, -0.05], rot: [-0.15, 0, 0.12], scale: [0.72, 0.5, 0.72], outline: 0.05 });
      part(GEO.torus, 0x6c7a89, { parent: bucket, pos: [0, -0.48, 0], rot: [Math.PI / 2, 0, 0], scale: [1.02, 1.02, 0.5] });
      for (const s of [-1, 1]) part(GEO.box, 0x1a1020, { parent: body, pos: [s * 0.32, 1.32, 0.78], rot: [0, 0, s * 0.45], scale: [0.32, 0.07, 0.05], shadow: false });
      break;
    }
  }

  if (bossLook) {
    switch (bossLook) {
      case 'crown':
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          part(GEO.cone, 0xffd23f, { parent: body, pos: [Math.cos(a) * 0.35, 1.82, Math.sin(a) * 0.35], scale: [0.12, 0.35, 0.12], outline: 0.03 });
        }
        part(GEO.cyl, 0xffd23f, { parent: body, pos: [0, 1.66, 0], scale: [0.42, 0.12, 0.42], outline: 0.03 });
        break;
      case 'rose':
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          part(GEO.sphereMid, 0xd1004f, { parent: body, pos: [Math.cos(a) * 0.3, 1.78, Math.sin(a) * 0.3], rot: [Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6], scale: [0.28, 0.18, 0.28], outline: 0.03 });
        }
        part(GEO.sphereMid, 0x9d0040, { parent: body, pos: [0, 1.88, 0], scale: 0.2 });
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          part(GEO.cone, 0x2d6a4f, { parent: body, pos: [Math.cos(a) * 0.98, 0.7, Math.sin(a) * 0.98], rot: [Math.sin(a) * 1.57, 0, -Math.cos(a) * 1.57], scale: [0.08, 0.3, 0.08], outline: 0.02 });
        }
        break;
      case 'hat':
        part(GEO.cyl, 0x1d3557, { parent: body, pos: [0, 1.72, -0.05], rot: [0, Math.PI / 2, 0.1], scale: [0.85, 0.22, 0.35], outline: 0.04 });
        part(GEO.sphereMid, 0xffd23f, { parent: body, pos: [0, 1.82, 0.28], scale: [0.14, 0.14, 0.05] });
        // tentacles
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const t = part(GEO.capsule, color, { parent: body, pos: [Math.cos(a) * 0.65, 0.05, Math.sin(a) * 0.65], scale: [0.18, 0.7, 0.18], outline: 0.03 });
          extra.flaps.push(t);
        }
        break;
      case 'can':
        part(GEO.cyl, 0xa7b1bc, { parent: body, pos: [0, 0.35, 0], scale: [1.15, 0.7, 1.15], outline: 0.05 });
        part(GEO.torus, 0x6c7a89, { parent: body, pos: [0, 0.7, 0], rot: [Math.PI / 2, 0, 0], scale: [1.15, 1.15, 0.6] });
        part(GEO.torus, 0x6c7a89, { parent: body, pos: [0, 0.05, 0], rot: [Math.PI / 2, 0, 0], scale: [1.15, 1.15, 0.6] });
        for (const s of [-1, 1]) part(GEO.box, 0x1a1020, { parent: body, pos: [s * 0.32, 1.33, 0.78], rot: [0, 0, s * 0.45], scale: [0.32, 0.07, 0.05], shadow: false });
        part(GEO.cyl, 0x6c7a89, { parent: body, pos: [0.4, 1.75, -0.3], rot: [0.2, 0, -0.3], scale: [0.08, 0.6, 0.08], outline: 0.03 });
        extra.spark = part(GEO.sphereMid, null, { parent: body, pos: [0.5, 2.05, -0.36], scale: 0.12, mat: glow(0xff595e, 3), shadow: false });
        break;
      case 'halo': {
        const halo = part(GEO.torus, null, { parent: body, pos: [0, 2.05, 0], rot: [Math.PI / 2, 0, 0], scale: [0.6, 0.6, 0.6], mat: glow(0xf7aef8, 2.2) });
        extra.halo = halo;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          part(GEO.ico, null, { parent: body, pos: [Math.cos(a) * 0.85, 1.25, Math.sin(a) * 0.85], scale: 0.2, mat: basic(0x72efdd) });
        }
        break;
      }
    }
  }
  // Bake all static parts into one mesh; animated bits stay separate.
  const keep = new Set([...extra.flaps, extra.spark, extra.halo].filter(Boolean));
  const baked = bake(body, { key: `jelly:${type}:${color}:${bossLook}`, includeBasic: true, gloss: true, skip: o => keep.has(o) });
  flash.length = 0;
  flash.push(baked.mesh);
  return { root, body, extra, flash };
}

// ---------------- Pickups ----------------
export function makeBerry() {
  const g = new THREE.Group();
  part(GEO.sphere, 0xe63946, { parent: g, scale: 0.17, outline: 0.025 });
  part(GEO.sphere, 0xff8fa3, { parent: g, pos: [-0.06, 0.07, 0.08], scale: 0.04, shadow: false, mat: basic(0xffc2cc) });
  part(GEO.cone, 0x2d6a4f, { parent: g, pos: [0, 0.18, 0], scale: [0.1, 0.08, 0.1], shadow: false });
  bake(g, { key: 'berry', includeBasic: true });
  return g;
}
export function makeHeart() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) part(GEO.sphere, 0xff4d8d, { parent: g, pos: [s * 0.1, 0.06, 0], scale: 0.14, outline: 0.025 });
  part(GEO.cone, 0xff4d8d, { parent: g, pos: [0, -0.1, 0], rot: [Math.PI, 0, 0], scale: [0.22, 0.24, 0.14], outline: 0.025 });
  bake(g, { key: 'heart' });
  return g;
}
