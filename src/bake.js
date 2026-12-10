// Geometry baking: collapse many small static meshes into one vertex-coloured
// mesh plus one outline mesh. Cuts draw calls for jellies, pickups and scenery.
import { THREE, gradientMap, outlineMat } from './core.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const vcToon = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap });
vcToon.defines = { TOON_RIM: '' };
// jelly bodies: rim plus a hard sun highlight
export const vcToonGloss = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap });
vcToonGloss.defines = { TOON_RIM: '', TOON_GLOSS: '' };

const cache = new Map();
const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4();

function prep(geo, matrix, color) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position' && k !== 'normal' && !(k === 'color' && color)) g.deleteAttribute(k);
  }
  g.applyMatrix4(matrix);
  if (color && !g.attributes.color) {
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = color.r; arr[i * 3 + 1] = color.g; arr[i * 3 + 2] = color.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  } else if (color && g.attributes.color && !(color.r === 1 && color.g === 1 && color.b === 1)) {
    const c = g.attributes.color;
    for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * color.r, c.getY(i) * color.g, c.getZ(i) * color.b);
  }
  return g;
}

function bakeable(o, opts) {
  if (!o.isMesh || o.isInstancedMesh || o.userData.outline || o.userData.noBake) return false;
  const m = o.material;
  if (!m || Array.isArray(m) || m.transparent || m.map) return false;
  if (m.isMeshToonMaterial) return true;
  return !!(opts.includeBasic && m.isMeshBasicMaterial && m.side !== THREE.BackSide);
}

/**
 * Merge every bakeable mesh under `container` into one mesh + one outline mesh,
 * added to `container`. opts.skip(o) excludes subtrees, opts.filter(o) picks meshes,
 * opts.key caches geometry, opts.noShadow disables shadow casting.
 */
export function bake(container, opts = {}) {
  container.updateMatrixWorld(true);
  _inv.copy(container.matrixWorld).invert();
  const sources = [];
  const walk = o => {
    if (o !== container && opts.skip && opts.skip(o)) return;
    if (bakeable(o, opts) && (!opts.filter || opts.filter(o))) sources.push(o);
    for (const c of o.children) walk(c);
  };
  walk(container);
  if (!sources.length) return null;

  let entry = opts.key ? cache.get(opts.key) : null;
  if (!entry) {
    const body = [], outline = [];
    let shadow = false;
    for (const o of sources) {
      _m.multiplyMatrices(_inv, o.matrixWorld);
      const col = o.material.vertexColors ? new THREE.Color(1, 1, 1).multiply(o.material.color) : o.material.color;
      body.push(prep(o.geometry, _m, col));
      shadow ||= o.castShadow;
      for (const c of o.children) {
        if (!c.userData.outline) continue;
        _m.multiplyMatrices(_inv, c.matrixWorld);
        outline.push(prep(c.geometry, _m, null));
      }
    }
    entry = {
      body: mergeGeometries(body),
      outline: outline.length ? mergeGeometries(outline) : null,
      shadow,
    };
    body.forEach(g => g.dispose()); outline.forEach(g => g.dispose());
    entry.body.computeBoundingSphere();
    entry.outline?.computeBoundingSphere();
    if (opts.key) cache.set(opts.key, entry);
  }

  // Detach the originals (their outline children go with them).
  for (const o of sources) {
    const kept = o.children.filter(c => !c.userData.outline && !sources.includes(c));
    for (const k of kept) { o.parent.add(k); k.applyMatrix4(o.matrix); }
    o.parent.remove(o);
  }
  const mesh = new THREE.Mesh(entry.body, opts.gloss ? vcToonGloss : vcToon);
  mesh.userData.noBake = true;
  mesh.castShadow = entry.shadow && !opts.noShadow;
  mesh.receiveShadow = true;
  container.add(mesh);
  let ol = null;
  if (entry.outline) {
    ol = new THREE.Mesh(entry.outline, outlineMat);
    ol.userData.outline = true;
    container.add(ol);
  }
  return { mesh, outline: ol };
}
