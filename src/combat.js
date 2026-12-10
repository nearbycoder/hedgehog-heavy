// Projectiles (player + enemy), hit detection, explosions, puddles, chain zaps.
import { THREE, G, scene, GEO, basic, rand, toon, gradientMap, glow } from './core.js';
import { sfx } from './audio.js';
import { burst, explosion, damageNumber, lightning, splat } from './fx.js';
import { killEnemy } from './enemies.js';

export const projectiles = [];
export const enemyShots = [];
export const puddles = [];

const LOOKS = {
  pea:      { geo: GEO.sphereLo, color: 0x9be15d, scale: [0.13, 0.13, 0.13] },
  needle:   { geo: GEO.cylLo, color: 0xd09cff, scale: [0.05, 0.5, 0.05], align: true },
  acorn:    { geo: GEO.sphereLo, color: 0xb8733e, scale: [0.12, 0.1, 0.14] },
  pinecone: { geo: GEO.coneLo, color: 0x8a5a2b, scale: [0.22, 0.34, 0.22], spin: true, toon: true },
  dew:      { geo: GEO.cylLo, color: 0x8ff7ff, scale: [0.08, 1.0, 0.08], align: true },
  honey:    { geo: GEO.sphereLo, color: 0xffb703, scale: [0.27, 0.27, 0.27], toon: true },
  thorn:    { geo: GEO.coneLo, color: 0xff4d6d, scale: [0.14, 1.8, 0.14], align: true },
  quill:    { geo: GEO.cylLo, color: 0xf6e0b5, scale: [0.05, 0.55, 0.05], align: true },
  goo:      { geo: GEO.sphereLo, color: 0xff2e88, scale: [0.26, 0.26, 0.26] },
  gooBig:   { geo: GEO.sphereLo, color: 0xff2e88, scale: [0.42, 0.42, 0.42] },
};
const coreMat = glow(0xffffff, 4);
// how hard each projectile glows (1 = flat colour, no bloom)
const GLOW = { pea: 2, needle: 2.6, acorn: 1, dew: 4.5, thorn: 4, quill: 2.2, goo: 2.6, gooBig: 2.6 };
const pools = {};
function getMesh(kind) {
  const pool = pools[kind] || (pools[kind] = []);
  let m = pool.pop();
  if (!m) {
    const L = LOOKS[kind];
    m = new THREE.Mesh(L.geo, L.toon ? toon(L.color) : (GLOW[kind] || 1) > 1 ? glow(L.color, GLOW[kind]) : basic(L.color));
    if (kind === 'goo' || kind === 'gooBig') {
      const inner = new THREE.Mesh(GEO.sphereLo, coreMat); inner.scale.setScalar(0.55); m.add(inner);
      const ol = new THREE.Mesh(GEO.sphereLo, basic(0x4a0026, { side: THREE.BackSide })); ol.scale.setScalar(1.18); m.add(ol);
    }
    m.scale.set(...L.scale);
    m.userData.kind = kind;
  }
  scene.add(m);
  return m;
}
function freeMesh(m) {
  scene.remove(m);
  (pools[m.userData.kind] ||= []).push(m);
}

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Vector3();

export function enemyCenter(e, out) {
  return out.set(e.pos.x, e.pos.y + e.radius * 0.85, e.pos.z);
}

// ---------------- Player firing ----------------
export function fireGun(gs, origin, dir, aimPoint) {
  const st = gs.stats;
  const shots = 1 + (Math.random() < st.extraShot ? 1 : 0);
  for (let s = 0; s < shots; s++) {
    for (let p = 0; p < st.pellets; p++) {
      const d = dir.clone();
      const spread = st.spread * (s > 0 ? 1.8 : 1) + (s > 0 ? 0.02 : 0);
      if (spread > 0) {
        d.x += rand(-1, 1) * spread; d.y += rand(-1, 1) * spread * 0.6; d.z += rand(-1, 1) * spread;
        d.normalize();
      }
      if (st.kind === 'zap') zap(origin, d, st, aimPoint);
      else spawnProjectile(st.kind, origin, d, st);
    }
  }
}

export function spawnProjectile(kind, origin, dir, st, overrides = {}) {
  const m = getMesh(kind);
  const p = {
    kind, mesh: m,
    pos: origin.clone(), prev: origin.clone(),
    vel: dir.clone().multiplyScalar(st.speed),
    dmg: st.dmg, crit: st.crit, grav: st.gravity || 0,
    pierce: (st.pierce || 0) + (st.bonusPierce || 0),
    explode: st.explode || 0, puddle: st.puddle || 0,
    knock: st.knock || 1, life: overrides.life ?? (st.gravity ? 4 : 1.4),
    hits: new Set(), radius: kind === 'acorn' ? 0.15 : kind === 'honey' || kind === 'pinecone' ? 0.3 : 0.12,
    ...overrides,
  };
  m.position.copy(p.pos);
  orient(p);
  projectiles.push(p);
  return p;
}

function orient(p) {
  const L = LOOKS[p.kind];
  if (L.align) { _v.copy(p.vel).normalize(); p.mesh.quaternion.setFromUnitVectors(UP, _v); }
}

function zap(origin, dir, st, aimPoint) {
  // first target along the aim ray
  let best = null, bestT = 45;
  for (const e of G.enemies) {
    if (e.dead || !e.active) continue;
    enemyCenter(e, _c);
    _v.subVectors(_c, origin);
    const t = _v.dot(dir);
    if (t < 0 || t > bestT) continue;
    _w.copy(dir).multiplyScalar(t).add(origin);
    if (_w.distanceTo(_c) < e.radius + 0.6) { best = e; bestT = t; }
  }
  const pts = [origin.clone()];
  if (!best) {
    pts.push(aimPoint ? aimPoint.clone() : origin.clone().addScaledVector(dir, 25));
    lightning(pts);
    return;
  }
  const hit = new Set();
  let cur = best, dmg = st.dmg;
  for (let i = 0; i <= (st.chain || 0) + (st.bonusPierce || 0) && cur; i++) {
    hit.add(cur);
    pts.push(enemyCenter(cur, new THREE.Vector3()));
    hitEnemy(cur, dmg, st.crit, dir, 0.5);
    burst(pts[pts.length - 1], 0xfff27a, 5, { speed: 5, size: 0.08, life: 0.25, glow: true });
    dmg *= 0.85;
    let next = null, nd = 7.5 * 7.5;
    for (const e of G.enemies) {
      if (e.dead || !e.active || hit.has(e)) continue;
      const d2 = e.pos.distanceToSquared(cur.pos);
      if (d2 < nd) { nd = d2; next = e; }
    }
    cur = next;
  }
  lightning(pts);
}

// ---------------- Damage ----------------
export function hitEnemy(e, base, critChance = 0, dir = null, knock = 1) {
  if (e.dead) return;
  const crit = Math.random() < critChance;
  const amt = base * (crit ? 2 : 1) * (rand(0.92, 1.08));
  e.hp -= amt;
  if (G.time - e.lastHit > 0.06) e.wob = Math.min(1, (e.wob || 0) + 0.7);
  e.lastHit = G.time;
  if (G.time - (e.lastFlash || 0) > (e.isBoss ? 0.2 : 0.11)) { e.flashT = 0.05; e.lastFlash = G.time; }
  enemyCenter(e, _c);
  _c.y += e.radius * 0.6;
  damageNumber(_c, amt, crit);
  if (crit) sfx.crit(); else sfx.hit();
  if (dir && !e.isBoss) {
    const k = knock * (e.def.heavy ? 0.3 : 1);
    e.kv.x += dir.x * k * 2.2; e.kv.z += dir.z * k * 2.2;
  }
  if (G.run) G.run.damage += amt;
  if (e.hp <= 0) killEnemy(e);
}

export function explodeAt(pos, radius, dmg, critChance = 0, color = 0xff8c42) {
  explosion(pos, radius, color);
  sfx.boom();
  for (const e of G.enemies) {
    if (e.dead || !e.active) continue;
    const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z;
    const d = Math.hypot(dx, dz) - e.radius;
    if (d < radius && Math.abs(e.pos.y + e.radius - pos.y) < radius + e.radius * 2) {
      _v.set(dx, 0, dz).normalize();
      hitEnemy(e, dmg, critChance, _v, 1.6);
    }
  }
}

const puddlePool = [];
function makePuddle(pos, radius, dps, crit) {
  const m = puddlePool.pop() || new THREE.Mesh(GEO.circle, new THREE.MeshToonMaterial({ color: 0xffb703, gradientMap, transparent: true, opacity: 0.85 }));
  const mat = m.material;
  m.position.set(pos.x, 0.05, pos.z);
  m.scale.set(0.1, 1, 0.1);
  m.receiveShadow = true;
  scene.add(m);
  puddles.push({ pos: new THREE.Vector3(pos.x, 0, pos.z), radius, dps, crit, life: 4.5, tick: 0, mesh: m, mat });
}

// ---------------- Update ----------------
export function updateCombat(dt) {
  const player = G.player;

  // player projectiles
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.life -= dt;
    p.prev.copy(p.pos);
    p.vel.y -= p.grav * dt;
    p.pos.addScaledVector(p.vel, dt);
    p.mesh.position.copy(p.pos);
    if (p.grav) orient(p);
    if (LOOKS[p.kind].spin) { p.mesh.rotation.x += dt * 12; p.mesh.rotation.z += dt * 7; }

    let dead = p.life <= 0;
    // swept sphere test against enemies
    if (!dead) {
      _w.subVectors(p.pos, p.prev);
      const segLen2 = Math.max(1e-6, _w.lengthSq());
      for (const e of G.enemies) {
        if (e.dead || !e.active || p.hits.has(e)) continue;
        enemyCenter(e, _c);
        _v.subVectors(_c, p.prev);
        const t = Math.max(0, Math.min(1, _v.dot(_w) / segLen2));
        const cx = p.prev.x + _w.x * t - _c.x, cy = p.prev.y + _w.y * t - _c.y, cz = p.prev.z + _w.z * t - _c.z;
        const rr = e.radius * 0.95 + p.radius;
        if (cx * cx + cy * cy + cz * cz < rr * rr) {
          if (p.explode) {
            p.pos.set(p.prev.x + _w.x * t, p.prev.y + _w.y * t, p.prev.z + _w.z * t);
            dead = true;
            break;
          }
          p.hits.add(e);
          _v.copy(p.vel).normalize();
          hitEnemy(e, p.dmg, p.crit, _v, p.knock);
          burst(_c, e.def.color ?? 0xffffff, 3, { speed: 4, size: 0.1, life: 0.3, up: 2 });
          burst(_c, 0xfff4c2, 2, { speed: 6, size: 0.06, life: 0.16, up: 2, glow: true, grav: 4 });
          if (p.pierce-- <= 0) { dead = true; break; }
          p.dmg *= 0.85;
        }
      }
    }
    // ground / bounds
    if (!dead && p.pos.y <= 0.05) {
      dead = true;
      if (!p.explode) burst(p.pos, LOOKS[p.kind].color, 3, { speed: 3, size: 0.07, life: 0.25, up: 3, glow: true });
    }
    if (!dead && p.pos.lengthSq() > 90 * 90) dead = true;
    if (dead) {
      if (p.explode) {
        p.pos.y = Math.max(0.3, p.pos.y);
        explodeAt(p.pos, p.explode, p.dmg, p.crit, p.kind === 'honey' ? 0xffb703 : 0xff8c42);
        if (p.puddle) makePuddle(p.pos, p.puddle, p.dmg * 0.9, p.crit);
      }
      freeMesh(p.mesh);
      projectiles.splice(i, 1);
    }
  }

  // puddles
  for (let i = puddles.length - 1; i >= 0; i--) {
    const pd = puddles[i];
    pd.life -= dt;
    const grow = Math.min(1, (4.5 - pd.life) * 6);
    const s = pd.radius * grow * (pd.life < 0.5 ? pd.life / 0.5 : 1);
    pd.mesh.scale.set(Math.max(0.01, s), 1, Math.max(0.01, s));
    pd.tick -= dt;
    if (pd.tick <= 0) {
      pd.tick = 0.33;
      for (const e of G.enemies) {
        if (e.dead || !e.active || e.def.fly) continue;
        if (e.pos.distanceTo(pd.pos) < pd.radius + e.radius * 0.5) {
          hitEnemy(e, pd.dps * 0.33, pd.crit, null);
          e.slowT = 0.6;
        }
      }
    }
    if (pd.life <= 0) { scene.remove(pd.mesh); puddlePool.push(pd.mesh); puddles.splice(i, 1); }
  }

  // enemy shots
  for (let i = enemyShots.length - 1; i >= 0; i--) {
    const s = enemyShots[i];
    s.life -= dt;
    s.vel.y -= (s.grav || 0) * dt;
    s.pos.addScaledVector(s.vel, dt);
    s.mesh.position.copy(s.pos);
    const pul = 1 + Math.sin(G.time * 20 + i) * 0.12;
    s.mesh.scale.setScalar(s.size * pul);
    let dead = s.life <= 0 || s.pos.y < 0.05;
    if (!dead && player && player.alive) {
      const dx = s.pos.x - player.pos.x, dy = s.pos.y - (player.pos.y + 0.6), dz = s.pos.z - player.pos.z;
      const rr = s.radius + 0.42;
      if (dx * dx + dy * dy + dz * dz < rr * rr) {
        if (player.hurt(s.dmg, s.pos)) dead = true;
      }
    }
    if (dead) {
      burst(s.pos, 0xff2e88, 5, { speed: 3, size: 0.12, life: 0.35, glow: true });
      if (s.pos.y < 0.8) splat(s.pos, 0xff2e88, 0.8);
      freeMesh(s.mesh);
      enemyShots.splice(i, 1);
    }
  }
}

export function enemyShoot(from, dir, speed, dmg, { big = false, grav = 0, life = 4 } = {}) {
  const m = getMesh(big ? 'gooBig' : 'goo');
  const size = big ? 0.38 : 0.26;
  const s = { pos: from.clone(), vel: dir.clone().multiplyScalar(speed), dmg, radius: size * 0.85, size, life, grav, mesh: m };
  m.position.copy(s.pos);
  enemyShots.push(s);
  sfx.enemyShoot();
  return s;
}

export function ringShots(center, n, speed, dmg, offset = 0, opts) {
  for (let i = 0; i < n; i++) {
    const a = offset + (i / n) * Math.PI * 2;
    enemyShoot(center, _v.set(Math.cos(a), 0, Math.sin(a)), speed, dmg, opts);
  }
}

export function clearCombat() {
  for (const p of projectiles) freeMesh(p.mesh);
  for (const s of enemyShots) freeMesh(s.mesh);
  for (const pd of puddles) { scene.remove(pd.mesh); puddlePool.push(pd.mesh); }
  projectiles.length = 0; enemyShots.length = 0; puddles.length = 0;
}

