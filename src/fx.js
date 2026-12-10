// Visual effects: particles, floating text, telegraphs, rings, lightning, overlay drawing.
import { THREE, G, scene, camera, GEO, octx, view, toScreen, rand, fmt, gradientMap, glow } from './core.js';
import { save } from './save.js';

// ---------- Particles ----------
// Two instanced systems: lit "stuff" (goo, dirt, smoke) and unlit HDR sparks that bloom.
function particleSystem(material, max) {
  const mesh = new THREE.InstancedMesh(GEO.sphereLo, material, max);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  const parts = [];
  for (let i = 0; i < max; i++) {
    parts.push({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0.1, grav: 0, drag: 0 });
    mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
    mesh.setColorAt(i, _c.set(0xffffff));
  }
  scene.add(mesh);
  return { mesh, parts, max, cursor: 0, live: 0 };
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color();
const stuff = particleSystem(new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap }), 1800);
const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff }); sparkMat.color.multiplyScalar(3.2);
const sparks = particleSystem(sparkMat, 900);

export function spawnParticle(x, y, z, vx, vy, vz, color, size, life, grav = 18, drag = 1.5, glow = false) {
  const sys = glow ? sparks : stuff;
  const i = sys.cursor; sys.cursor = (sys.cursor + 1) % sys.max;
  const p = sys.parts[i];
  if (!p.alive) sys.live++;
  p.alive = true; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
  p.size = size; p.life = life; p.max = life; p.grav = grav; p.drag = drag;
  sys.mesh.setColorAt(i, _c.set(color));
  sys.mesh.instanceColor.needsUpdate = true;
}

export function burst(pos, color, n = 12, { speed = 6, size = 0.16, life = 0.6, up = 4, grav = 18, spread = 1, y = 0, glow = false, drag = 1.5 } = {}) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), u = rand(-1, 1) * spread;
    const s = rand(0.3, 1) * speed;
    spawnParticle(pos.x, pos.y + y, pos.z, Math.cos(a) * s, up * rand(0.4, 1.2) + u * s * 0.3, Math.sin(a) * s, color, size * rand(0.6, 1.3), life * rand(0.6, 1.2), grav, drag, glow);
  }
}

function updateSystem(sys, dt) {
  if (!sys.live) return;
  const { parts, mesh } = sys;
  for (let i = 0; i < sys.max; i++) {
    const p = parts[i];
    if (!p.alive) continue;
    p.life -= dt;
    if (p.life <= 0) { p.alive = false; sys.live--; mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); continue; }
    p.vy -= p.grav * dt;
    const k = Math.exp(-p.drag * dt);
    p.vx *= k; p.vz *= k;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.y < 0.05) { p.y = 0.05; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
    const s = p.size * Math.min(1, (p.life / p.max) * 2.5);
    _m.compose(_p.set(p.x, p.y, p.z), _q.identity(), _s.set(s, s, s));
    mesh.setMatrixAt(i, _m);
  }
  mesh.instanceMatrix.needsUpdate = true;
}
function updateParticles(dt) { updateSystem(stuff, dt); updateSystem(sparks, dt); }

// ---------- Goo splats ----------
// Popped jellies leave a puddle of goo that slowly shrinks away. One instanced draw call,
// a ring buffer of slots, and a procedurally drawn blob texture (alpha-tested, tinted).
const MAX_SPLATS = 140;
const splatTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  const blob = (cx, cy, r) => { x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); };
  blob(64, 64, 34);
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + Math.random() * 0.4, d = 30 + Math.random() * 12; blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 9 + Math.random() * 9); }
  for (let i = 0; i < 8; i++) { const a = Math.random() * Math.PI * 2, d = 46 + Math.random() * 14; blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 3 + Math.random() * 4); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const splatMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap, map: splatTex, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MAX_SPLATS);
splatMesh.receiveShadow = true;
splatMesh.frustumCulled = false;
splatMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
const splats = [];
for (let i = 0; i < MAX_SPLATS; i++) {
  splats.push({ alive: false, x: 0, z: 0, size: 1, rot: 0, t: 0, life: 12 });
  splatMesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
  splatMesh.setColorAt(i, _c.set(0xffffff));
}
scene.add(splatMesh);
let splatCursor = 0, splatLive = 0;
export function splat(pos, color, size = 1.5) {
  const i = splatCursor; splatCursor = (splatCursor + 1) % MAX_SPLATS;
  const s = splats[i];
  if (!s.alive) splatLive++;
  Object.assign(s, { alive: true, x: pos.x, z: pos.z, size: size * rand(0.85, 1.2), rot: rand(0, Math.PI * 2), t: 0, y: 0.02 + (i % 7) * 0.002 });
  // a bit darker and juicier than the jelly itself
  splatMesh.setColorAt(i, _c.set(color).multiplyScalar(0.85));
  splatMesh.instanceColor.needsUpdate = true;
}
function updateSplats(dt) {
  if (!splatLive) return;
  for (let i = 0; i < MAX_SPLATS; i++) {
    const s = splats[i];
    if (!s.alive) continue;
    s.t += dt;
    if (s.t > s.life) { s.alive = false; splatLive--; splatMesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); continue; }
    // splash out fast, then shrink away over the last few seconds
    const grow = Math.min(1, s.t / 0.12), shrink = Math.min(1, (s.life - s.t) / 4);
    const k = s.size * (0.6 + 0.4 * grow) * shrink;
    _q.setFromAxisAngle(_up, s.rot);
    _m.compose(_p.set(s.x, s.y, s.z), _q, _s.set(k, 1, k));
    splatMesh.setMatrixAt(i, _m);
  }
  splatMesh.instanceMatrix.needsUpdate = true;
}
const _up = new THREE.Vector3(0, 1, 0);

// ---------- Transient meshes (rings, flashes, telegraphs, bolts) ----------
// Every transient comes from a per-kind pool with its own material, so nothing is
// created or disposed mid-fight (disposing the last user of a shader frees the
// program, and the next effect would recompile it and hitch).
const transients = [];
const pools = {};
function acquire(kind, make) {
  const p = pools[kind] || (pools[kind] = []);
  const m = p.pop() || make();
  m.userData.poolKind = kind;
  return m;
}
function addTransient(mesh, life, update) {
  scene.add(mesh);
  const t = { mesh, life, max: life, update, dead: false };
  transients.push(t);
  update?.(t, 1);
  return t;
}
const fadeMat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });

export function shockRing(pos, radius, color = 0xffffff, life = 0.4) {
  const m = acquire('ring', () => new THREE.Mesh(GEO.ring, fadeMat(0xffffff, 0.9)));
  m.material.color.set(color).multiplyScalar(2);
  m.position.set(pos.x, 0.08, pos.z);
  addTransient(m, life, (t, k) => { const s = radius * (0.2 + 0.8 * (1 - k)); m.scale.set(s, 1, s); m.material.opacity = k * 0.9; });
}

export function flashBall(pos, radius, color = 0xffb347, life = 0.25) {
  const m = acquire('flash', () => new THREE.Mesh(GEO.sphereLo, fadeMat(0xffffff, 0.85)));
  m.material.color.set(color).multiplyScalar(3);
  m.position.copy(pos);
  addTransient(m, life, (t, k) => { m.scale.setScalar(radius * (1.1 - k * 0.7)); m.material.opacity = k * 0.85; });
}

export function explosion(pos, radius, color = 0xff8c42) {
  flashBall(pos, radius, 0xfff1a8, 0.18);
  flashBall(pos, radius * 0.9, color, 0.32);
  shockRing(pos, radius * 1.2, 0xffffff, 0.35);
  burst(pos, color, 18, { speed: radius * 4, size: 0.25, life: 0.7, up: 6 });
  burst(pos, 0xffd27a, 14, { speed: radius * 6, size: 0.1, life: 0.45, up: 7, glow: true, grav: 10 });
  burst(pos, 0x5c4b51, 8, { speed: radius * 2, size: 0.35, life: 0.9, up: 4, grav: 4 });
  shake(0.35);
}

const DANGER = 0xff3b3b;
/** Red danger zone on the ground that fills up over `time` seconds. */
export function telegraphCircle(pos, radius, time) {
  const g = acquire('teleC', () => {
    const grp = new THREE.Group();
    const base = new THREE.Mesh(GEO.circle, fadeMat(DANGER, 0.22));
    const fill = new THREE.Mesh(GEO.circle, fadeMat(DANGER, 0.35)); fill.position.y = 0.01;
    const edge = new THREE.Mesh(GEO.ring, fadeMat(DANGER, 0.85)); edge.position.y = 0.02;
    edge.material.color.multiplyScalar(2.2);
    grp.add(base, fill, edge);
    return grp;
  });
  const [base, fill, edge] = g.children;
  g.position.set(pos.x, 0.06, pos.z);
  base.scale.set(radius, 1, radius); edge.scale.set(radius, 1, radius);
  return addTransient(g, time, (tt, k) => {
    const s = Math.max(0.01, radius * (1 - k));
    fill.scale.set(s, 1, s);
    edge.material.opacity = 0.55 + Math.sin((1 - k) * time * 18) * 0.3;
  });
}

/** Long rectangle telegraph for charges. */
export function telegraphLine(from, dir, length, width, time) {
  const g = acquire('teleL', () => {
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(GEO.plane, fadeMat(DANGER, 0.25)), new THREE.Mesh(GEO.plane, fadeMat(DANGER, 0.4)));
    grp.children[1].position.y = 0.01;
    return grp;
  });
  const [base, fill] = g.children;
  g.position.set(from.x, 0.07, from.z);
  g.rotation.y = Math.atan2(dir.x, dir.z);
  base.scale.set(width, 1, length); base.position.z = length / 2;
  return addTransient(g, time, (tt, k) => { const l = Math.max(0.01, length * (1 - k)); fill.scale.set(width, 1, l); fill.position.z = l / 2; });
}

export function removeTransient(t) { if (t) t.life = 0; }

const boltMat = glow(0xfff27a, 3.5);
const boltMat2 = glow(0xffffff, 5);
const _d = new THREE.Vector3(), _prev = new THREE.Vector3(), _next = new THREE.Vector3();
function segment(group, a, b, mat, w) {
  const m = acquire(mat === boltMat ? 'bolt' : 'bolt2', () => new THREE.Mesh(GEO.box, mat));
  _d.subVectors(b, a);
  m.position.lerpVectors(a, b, 0.5);
  m.scale.set(w, w, _d.length());
  m.lookAt(b);
  group.add(m);
}
export function lightning(points) {
  const g = acquire('bolts', () => new THREE.Group());
  for (let i = 0; i < points.length - 1; i++) {
    const A = points[i], B = points[i + 1];
    _prev.copy(A);
    for (let s = 1; s <= 5; s++) {
      _next.lerpVectors(A, B, s / 5);
      if (s < 5) _next.set(_next.x + rand(-0.35, 0.35), _next.y + rand(-0.35, 0.35), _next.z + rand(-0.35, 0.35));
      segment(g, _prev, _next, boltMat, 0.12);
      segment(g, _prev, _next, boltMat2, 0.05);
      _prev.copy(_next);
    }
  }
  addTransient(g, 0.11, null);
}

export function tracer(from, to, color = 0xffffff, width = 0.08, life = 0.12) {
  const m = acquire('tracer', () => new THREE.Mesh(GEO.box, fadeMat(0xffffff, 1)));
  m.material.color.set(color);
  _d.subVectors(to, from);
  m.position.lerpVectors(from, to, 0.5);
  m.scale.set(width, width, _d.length());
  m.lookAt(to);
  addTransient(m, life, (t, k) => { m.material.opacity = k; m.scale.x = m.scale.y = width * k; });
}

function release(m) {
  scene.remove(m);
  if (m.userData.poolKind === 'bolts') {
    // bolt groups hand their segments back individually
    for (const c of [...m.children]) { m.remove(c); pools[c.userData.poolKind].push(c); }
  }
  pools[m.userData.poolKind].push(m);
}

function updateTransients(dt) {
  for (let i = transients.length - 1; i >= 0; i--) {
    const t = transients[i];
    t.life -= dt;
    if (t.life <= 0) {
      release(t.mesh);
      transients.splice(i, 1);
      continue;
    }
    t.update?.(t, t.life / t.max);
  }
}

export function clearFx() {
  for (let i = 0; i < MAX_SPLATS; i++) { splats[i].alive = false; splatMesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); }
  splatMesh.instanceMatrix.needsUpdate = true; splatLive = 0;
  for (const t of transients) t.life = 0;
  updateTransients(0);
  for (const sys of [stuff, sparks]) {
    for (let i = 0; i < sys.max; i++) { sys.parts[i].alive = false; sys.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); }
    sys.mesh.instanceMatrix.needsUpdate = true;
    sys.live = 0;
  }
  texts.length = 0;
}

// ---------- Screen shake ----------
export function shake(a) { if (save.settings.shake) G.shake = Math.min(1.2, G.shake + a); }

// ---------- Floating text (drawn on the 2D overlay) ----------
const texts = [];
export function floatText(pos, str, { color = '#ffffff', size = 22, life = 0.8, vy = 3, crit = false, stroke = '#2a1a22', spread = 0.6 } = {}) {
  if (texts.length > 160) texts.shift();
  texts.push({ x: pos.x + rand(-spread, spread), y: pos.y, z: pos.z + rand(-spread, spread), vy, str, color, size, life, max: life, crit, stroke });
}
export function damageNumber(pos, amount, crit) {
  floatText(pos, fmt(amount), crit
    ? { color: '#ffd23f', size: 30, crit: true, life: 0.85, vy: 3.6 }
    : { color: '#ffffff', size: 21, life: 0.65, vy: 2.8 });
}

// Callout text that hovers near the player (e.g. "THRRRRT!")
let callout = null;
export function showCallout(str) {
  callout = { str, life: 0.9, max: 0.9, ox: rand(-30, 30), rot: rand(-0.15, 0.15) };
}

const sp = { x: 0, y: 0, visible: false };
const tmpV = new THREE.Vector3();

function strokeText(str, x, y, size, color, stroke, rot = 0, alpha = 1) {
  octx.save();
  octx.globalAlpha = alpha;
  octx.translate(x, y);
  if (rot) octx.rotate(rot);
  octx.font = `${size}px "Lilita One", "Arial Black", sans-serif`;
  octx.textAlign = 'center';
  octx.textBaseline = 'middle';
  octx.lineJoin = 'round';
  octx.lineWidth = Math.max(3, size * 0.22);
  octx.strokeStyle = stroke;
  octx.strokeText(str, 0, 0);
  octx.fillStyle = color;
  octx.fillText(str, 0, 0);
  octx.restore();
}

export function drawOverlay(dt) {
  octx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  octx.clearRect(0, 0, view.w, view.h);
  if (G.state !== 'playing' && G.state !== 'perk' && G.state !== 'paused') return;

  // enemy health bars
  for (const e of G.enemies) {
    if (e.dead || e.isBoss || e.hp >= e.maxHp || G.time - e.lastHit > 3) continue;
    tmpV.set(e.pos.x, e.pos.y + e.height + 0.35, e.pos.z);
    toScreen(tmpV, sp);
    if (!sp.visible) continue;
    const d = tmpV.distanceTo(camera.position);
    const w = Math.max(26, Math.min(70, 520 * e.radius / d));
    const h = 6;
    octx.fillStyle = 'rgba(30,15,25,0.85)';
    octx.fillRect(sp.x - w / 2 - 2, sp.y - 2, w + 4, h + 4);
    octx.fillStyle = '#ff5a5f';
    octx.fillRect(sp.x - w / 2, sp.y, w * Math.max(0, e.hp / e.maxHp), h);
    if (e.elite) { octx.fillStyle = '#ffd23f'; octx.fillRect(sp.x - w / 2, sp.y - 4, w, 2); }
  }

  drawThreats();

  // floating texts
  for (let i = texts.length - 1; i >= 0; i--) {
    const t = texts[i];
    t.life -= dt;
    if (t.life <= 0) { texts.splice(i, 1); continue; }
    t.y += t.vy * dt; t.vy *= Math.exp(-3 * dt);
    tmpV.set(t.x, t.y, t.z);
    toScreen(tmpV, sp);
    if (!sp.visible) continue;
    const k = t.life / t.max;
    const age = 1 - k;
    const pop = age < 0.12 ? 0.6 + (age / 0.12) * 0.6 : 1.2 - Math.min(0.2, (age - 0.12));
    strokeText(t.str, sp.x, sp.y, t.size * pop, t.color, t.stroke, 0, Math.min(1, k * 3));
  }

  // callout near the player
  if (callout && G.player) {
    callout.life -= dt;
    if (callout.life <= 0) callout = null;
    else {
      tmpV.copy(G.player.pos); tmpV.y += 1.6;
      toScreen(tmpV, sp);
      const k = callout.life / callout.max;
      const pop = k > 0.85 ? 1 + (k - 0.85) * 3 : 1;
      strokeText(callout.str, sp.x + 70 + callout.ox, sp.y - 10 - (1 - k) * 20, 30 * pop, '#ffffff', '#2a1a22', callout.rot, Math.min(1, k * 2.5));
    }
  }
}

export function updateFx(dt) {
  updateParticles(dt);
  updateSplats(dt);
  updateTransients(dt);
}

// ---------- Off-screen threat arrows ----------
// Jellies you can't see but that can reach you soon get an arrow on an ellipse around
// the crosshair, pointing where they are. Closer = bigger and redder; bombers about to
// pop and the boss always show.
const threats = [];
function drawThreats() {
  const P = G.player;
  if (!P || !P.alive || G.state !== 'playing') return;
  const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
  threats.length = 0;
  for (const e of G.enemies) {
    if (e.dead || !e.active) continue;
    const vx = e.pos.x - P.pos.x, vz = e.pos.z - P.pos.z;
    const dist = Math.hypot(vx, vz);
    const urgent = e.isBoss || e.fuse > 0;
    if (dist > (urgent ? 30 : 11)) continue;
    tmpV.set(e.pos.x, e.pos.y + e.height * 0.5, e.pos.z);
    toScreen(tmpV, sp);
    if (sp.visible && sp.x > 40 && sp.x < view.w - 40 && sp.y > 40 && sp.y < view.h - 40) continue;
    threats.push({ e, dist, urgent, lx: vx * -fz + vz * fx, lz: vx * fx + vz * fz });
  }
  if (!threats.length) return;
  threats.sort((a, b) => (b.urgent - a.urgent) || a.dist - b.dist);
  const cx = view.w / 2, cy = view.h / 2, rx = view.w * 0.42, ry = view.h * 0.38;
  const pulse = 0.75 + 0.25 * Math.sin(G.time * 10);
  for (let i = 0; i < Math.min(8, threats.length); i++) {
    const t = threats[i];
    const ang = Math.atan2(t.lx, t.lz); // 0 = straight ahead, positive = to the right (player's right vector is screen-right)
    const x = cx + Math.sin(ang) * rx, y = cy - Math.cos(ang) * ry;
    const near = 1 - Math.min(1, t.dist / 11);
    const size = t.e.isBoss ? 22 : 11 + near * 9;
    const color = t.e.isBoss ? '#c77dff' : t.e.fuse > 0 ? '#ffd23f' : near > 0.5 ? '#ff3b4a' : '#ff9f43';
    octx.save();
    octx.translate(x, y);
    octx.rotate(ang);
    octx.globalAlpha = (t.urgent ? pulse : 0.55 + near * 0.45);
    octx.beginPath();
    octx.moveTo(0, -size); octx.lineTo(size * 0.8, size * 0.45); octx.lineTo(-size * 0.8, size * 0.45); octx.closePath();
    octx.lineWidth = 4; octx.strokeStyle = '#2a1a22'; octx.lineJoin = 'round';
    octx.stroke(); octx.fillStyle = color; octx.fill();
    octx.restore();
  }
  octx.globalAlpha = 1;
}
