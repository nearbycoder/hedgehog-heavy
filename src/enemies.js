// Jelly enemies, bosses and berry/heart pickups.
import { THREE, G, scene, camera, rand, pick, weighted, flashMat, after } from './core.js';
import { ENEMIES, BOSSES, AREAS } from './data.js';
import { makeJelly, makeBerry, makeHeart } from './models.js';
import { resolveCollision, ARENA_R } from './world.js';
import { sfx } from './audio.js';
import { burst, splat, shockRing, telegraphCircle, telegraphLine, removeTransient, floatText, shake, explosion } from './fx.js';
import { enemyShoot, ringShots, explodeAt } from './combat.js';

const _v = new THREE.Vector3(), _d = new THREE.Vector3();

// ---------------- Spawning ----------------
export function spawnEnemy(type, x, z, { hpMult = 1, dmgMult = 1, elite = false, delay = 0, noBerries = false } = {}) {
  const def = ENEMIES[type];
  const r = def.radius * (elite ? 1.45 : 1);
  const model = makeJelly(type, elite ? new THREE.Color(def.color).offsetHSL(0, 0.1, -0.08).getHex() : def.color);
  model.root.scale.setScalar(0.001);
  scene.add(model.root);
  const hp = def.hp * hpMult * (elite ? 6 : 1);
  const e = {
    type, def, model, root: model.root, body: model.body,
    pos: new THREE.Vector3(x, 0, z), kv: new THREE.Vector3(), radius: r, height: r * 1.7,
    hp, maxHp: hp, dmg: def.dmg * dmgMult * (elite ? 1.5 : 1), speed: def.speed * rand(0.9, 1.1),
    phase: rand(0, 10), atkCd: rand(0.5, 2), lastHit: -10, flashT: 0, slowT: 0,
    dead: false, active: false, spawnT: -delay, elite, isBoss: false,
    strafe: Math.random() < 0.5 ? 1 : -1, fuse: 0, tele: null, noBerries,
    berries: def.berries * (elite ? 8 : 1),
  };
  G.enemies.push(e);
  return e;
}

export function spawnBoss(id, x, z, hpMult, dmgMult) {
  const def = BOSSES[id];
  const model = makeJelly('boss', def.color, def.look);
  model.root.scale.setScalar(0.001);
  scene.add(model.root);
  const hp = def.hp * hpMult;
  const e = {
    type: 'boss', id, def, model, root: model.root, body: model.body,
    pos: new THREE.Vector3(x, 0, z), kv: new THREE.Vector3(), radius: def.radius, height: def.radius * 1.7,
    hp, maxHp: hp, dmg: def.dmg * dmgMult, speed: def.speed,
    phase: 0, atkCd: 2.5, lastHit: -10, flashT: 0, slowT: 0,
    dead: false, active: false, spawnT: -0.6, elite: false, isBoss: true,
    berries: 80, ai: { state: 'idle', t: 0, step: 0 }, hpMult, dmgMult, baseY: def.fly ? 1.2 : 0,
  };
  G.enemies.push(e);
  G.boss = e;
  return e;
}

// ---------------- Kill ----------------
export function killEnemy(e, { silent = false } = {}) {
  if (e.dead) return;
  e.dead = true;
  const c = new THREE.Vector3(e.pos.x, e.pos.y + e.radius * 0.8, e.pos.z);
  removeTransient(e.tele);
  if (!silent) {
    burst(c, e.def.color, e.isBoss ? 60 : 14 + Math.floor(e.radius * 8), { speed: 6 + e.radius * 3, size: 0.12 + e.radius * 0.12, life: 0.8, up: 6 });
    burst(c, 0xffffff, 7, { speed: 5, size: 0.09, life: 0.4, glow: true, grav: 8 });
    shockRing(e.pos, e.radius * 2.2, 0xffffff, 0.3);
    if (!e.isBoss) splat(e.pos, e.def.color, e.radius * 2.6);
    sfx.pop(e.radius > 0.9);
  }
  if (G.run && !silent) {
    G.run.kills++;
    G.onKill?.(e);
    const m = G.run.mods;
    if (m.lifesteal && G.player) G.player.heal(m.lifesteal);
    if (!e.noBerries) dropBerries(c, e.berries * AREAS[G.areaIdx].berryMult * m.berry * (1 + 0.1 * (G.bounty || 0)));
    if (!e.isBoss && Math.random() < (e.elite ? 0.6 : 0.025)) dropHeart(c);
    if (m.burst && !e.isBoss) {
      // chain reaction pop, damage scaled to the enemy's toughness
      const dmg = e.maxHp * 0.35 * m.burst;
      after(0.06, () => explodeAt(c, 2.2 + e.radius, dmg, m.crit, e.def.color));
    }
  }
  if (e.def.splits && !silent) {
    for (let i = 0; i < e.def.splits; i++) {
      const a = (i / e.def.splits) * Math.PI * 2;
      const s = spawnEnemy('blobby', e.pos.x + Math.cos(a) * 0.8, e.pos.z + Math.sin(a) * 0.8, { hpMult: e.maxHp / ENEMIES.splitter.hp * 0.45 / (e.elite ? 6 : 1), dmgMult: e.dmg / ENEMIES.splitter.dmg });
      s.spawnT = 0.3; s.kv.set(Math.cos(a) * 6, 0, Math.sin(a) * 6);
    }
  }
  if (e.isBoss) {
    // pop all minions
    for (const o of G.enemies) if (!o.dead && o !== e) after(rand(0.1, 0.9), () => killEnemy(o));
    // finale: slow motion, a ripple of blasts across the body, then one big pop
    G.slowmo = G.slowmoMax = 1.8;
    G.onBossKilled?.();
    for (let i = 0; i < 7; i++) {
      after(i * 0.11, () => {
        const p = new THREE.Vector3(c.x + rand(-1, 1) * e.radius, c.y + rand(-0.3, 1.2) * e.radius, c.z + rand(-1, 1) * e.radius);
        explosion(p, 1.8 + rand(0, 1.4), pick([e.def.color, 0xffffff, 0xffd23f]));
        sfx.boom();
      });
    }
    after(0.85, () => {
      explosion(c, 7, e.def.color);
      shockRing(e.pos, 14, 0xffffff, 0.6);
      after(0.12, () => shockRing(e.pos, 9, e.def.color, 0.5));
      burst(c, 0xffffff, 40, { speed: 16, size: 0.14, life: 0.9, up: 10, glow: true, grav: 9 });
      burst(c, e.def.color, 30, { speed: 12, size: 0.22, life: 1.1, up: 9, glow: true, grav: 12 });
      splat(e.pos, e.def.color, 9);
      shake(1.2);
      sfx.slam();
    });
    shake(0.8);
  }
}

function removeEnemy(i) {
  const e = G.enemies[i];
  scene.remove(e.root);
  G.enemies.splice(i, 1);
  if (G.boss === e) G.boss = null;
}

export function clearEnemies() {
  for (let i = G.enemies.length - 1; i >= 0; i--) { removeTransient(G.enemies[i].tele); removeEnemy(i); }
  G.boss = null;
  clearPickups();
}

// ---------------- Update ----------------
export function updateEnemies(dt) {
  const P = G.player;
  const list = G.enemies;
  for (let i = list.length - 1; i >= 0; i--) {
    const e = list[i];
    if (e.dead) {
      // squash out
      e.deadT = (e.deadT || 0) + dt;
      const s = Math.max(0.001, 1 - e.deadT * 8);
      e.root.scale.set(e.radius * (1 + e.deadT * 3), e.radius * s, e.radius * (1 + e.deadT * 3));
      if (e.deadT > 0.12) removeEnemy(i);
      continue;
    }
    // spawn-in
    if (!e.active) {
      e.spawnT += dt;
      if (e.spawnT < 0) { e.root.visible = false; continue; }
      e.root.visible = true;
      if (!e.puffed) { e.puffed = true; burst(e.pos, 0xffffff, 8, { speed: 3, size: 0.25, life: 0.5, up: 2, grav: 2 }); }
      const k = Math.min(1, e.spawnT / 0.35);
      const s = e.radius * (k < 1 ? 1 + Math.sin(k * Math.PI) * 0.3 : 1) * k;
      e.root.scale.setScalar(Math.max(0.001, s));
      e.root.position.copy(e.pos);
      if (k >= 1) e.active = true;
      continue;
    }
    if (e.isBoss) updateBoss(e, dt, P);
    else updateMinion(e, dt, P);

    // hit flash
    if (e.flashT > 0) {
      e.flashT -= dt;
      const on = e.flashT > 0;
      for (const m of e.model.flash) {
        if (on && !m.userData.orig) { m.userData.orig = m.material; m.material = flashMat; }
        else if (!on && m.userData.orig) { m.material = m.userData.orig; m.userData.orig = null; }
      }
    }
    // A jelly right up against the camera would fill the screen: hide it until it moves off.
    if (!e.isBoss) {
      const c = camera.position, r = e.radius + 0.7;
      const dx = e.pos.x - c.x, dy = e.pos.y + e.height * 0.5 - c.y, dz = e.pos.z - c.z;
      e.root.visible = dx * dx + dy * dy + dz * dz > r * r;
    }
  }
  separate();
  updatePickups(dt);
}

function separate() {
  const list = G.enemies;
  const n = list.length;
  for (let i = 0; i < n; i++) {
    const a = list[i];
    if (a.dead || !a.active) continue;
    for (let j = i + 1; j < n; j++) {
      const b = list[j];
      if (b.dead || !b.active) continue;
      if (a.def.fly !== b.def.fly && !a.isBoss && !b.isBoss) continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const min = (a.radius + b.radius) * 0.9;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const push = (min - d) * 0.5;
        const nx = dx / d, nz = dz / d;
        const wa = a.isBoss ? 0.05 : b.isBoss ? 0.95 : 0.5;
        a.pos.x -= nx * push * 2 * wa; a.pos.z -= nz * push * 2 * wa;
        b.pos.x += nx * push * 2 * (1 - wa); b.pos.z += nz * push * 2 * (1 - wa);
      }
    }
  }
}

function faceTo(e, tx, tz, dt, k = 8) {
  const want = Math.atan2(tx - e.pos.x, tz - e.pos.z);
  let d = want - e.root.rotation.y;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  e.root.rotation.y += d * Math.min(1, k * dt);
}

// Touch damage. Minions share their attack cooldown with other attacks; bosses use a separate
// body-contact cooldown so bumping into them still hurts mid-attack.
function contact(e, P, extra = 0, cd = 'atkCd') {
  if (!P || !P.alive || e[cd] > 0) return;
  const dx = P.pos.x - e.pos.x, dz = P.pos.z - e.pos.z;
  const r = e.radius * 0.9 + 0.45 + extra;
  if (dx * dx + dz * dz < r * r && Math.abs(P.pos.y - e.pos.y) < e.height + 0.5) {
    if (P.hurt(e.dmg, e.pos)) {
      e[cd] = 1.0;
      if (!e.isBoss) { const d = Math.hypot(dx, dz) || 1; e.kv.x -= dx / d * 5; e.kv.z -= dz / d * 5; }
    }
  }
}

function updateMinion(e, dt, P) {
  const def = e.def;
  e.atkCd -= dt;
  e.phase += dt;
  const slow = e.slowT > 0 ? 0.5 : 1;
  e.slowT -= dt;
  const tx = P ? P.pos.x : 0, tz = P ? P.pos.z : 0;
  _d.set(tx - e.pos.x, 0, tz - e.pos.z);
  const dist = _d.length() || 1;
  _d.divideScalar(dist);
  let speed = e.speed * slow;
  let y = 0, sy = 1, sxz = 1;
  let mx = _d.x, mz = _d.z;

  switch (def.ai) {
    case 'hop': {
      const hp = (e.phase * 1.9) % 1;
      const air = hp < 0.62;
      y = air ? Math.sin((hp / 0.62) * Math.PI) * 0.55 * e.radius : 0;
      speed *= air ? 1.45 : 0.05;
      if (air) { sy = 1.12; sxz = 0.92; } else { const k = (hp - 0.62) / 0.38; sy = 0.78 + k * 0.22; sxz = 1.15 - k * 0.15; }
      break;
    }
    case 'weave': {
      const s = Math.sin(e.phase * 3.2) * 0.9;
      mx = _d.x - _d.z * s; mz = _d.z + _d.x * s;
      y = 1.0 + Math.sin(e.phase * 2.3) * 0.35;
      for (const f of e.model.extra.flaps) f.rotation.x = Math.sin(e.phase * 40) * 0.6;
      break;
    }
    case 'ranged': {
      if (dist < def.range * 0.5) { mx = -_d.x; mz = -_d.z; }
      else if (dist < def.range) { mx = -_d.z * e.strafe; mz = _d.x * e.strafe; speed *= 0.6; if (Math.random() < dt * 0.3) e.strafe *= -1; }
      y = Math.abs(Math.sin(e.phase * 4)) * 0.12;
      if (e.atkCd <= 0 && dist < def.range + 5 && !e.windup) { e.windup = 0.5; }
      if (e.windup) {
        e.windup -= dt; speed *= 0.2;
        sy = 1 + (0.5 - e.windup) * 0.6; sxz = 1 - (0.5 - e.windup) * 0.3;
        if (e.windup <= 0) {
          e.windup = 0; e.atkCd = def.fireEvery * rand(0.8, 1.2);
          const from = new THREE.Vector3(e.pos.x, e.pos.y + e.height * 1.05, e.pos.z);
          const target = new THREE.Vector3(tx + (P ? P.vel.x * 0.35 : 0), 0.6, tz + (P ? P.vel.z * 0.35 : 0));
          enemyShoot(from, target.sub(from).normalize(), 10, e.dmg, { life: 3 });
        }
      }
      break;
    }
    case 'bomber': {
      if (e.fuse > 0) {
        speed = 0;
        e.fuse -= dt;
        const blink = Math.sin(e.fuse * 40) > 0;
        if (e.model.extra.spark) e.model.extra.spark.scale.setScalar(blink ? 0.25 : 0.1);
        sy = 1 + (0.9 - e.fuse) * 0.4; sxz = sy;
        sfx.fuse();
        if (e.fuse <= 0) {
          removeTransient(e.tele);
          explosion(e.pos.clone().setY(0.6), def.blast, 0xff7b00);
          sfx.boom();
          if (P && P.alive && P.pos.distanceTo(e.pos) < def.blast + 0.3) P.hurt(e.dmg, e.pos);
          e.noBerries = false;
          killEnemy(e, { silent: true });
          return;
        }
      } else {
        if (e.model.extra.spark) e.model.extra.spark.scale.setScalar(0.1 + Math.abs(Math.sin(e.phase * 12)) * 0.08);
        y = Math.abs(Math.sin(e.phase * 9)) * 0.15;
        if (dist < 2.6) { e.fuse = 0.9; e.tele = telegraphCircle(e.pos, def.blast, 0.9); }
      }
      break;
    }
    case 'walk':
    default:
      y = Math.abs(Math.sin(e.phase * 5)) * 0.08;
      sy = 1 + Math.sin(e.phase * 10) * 0.04;
      break;
  }

  if (!def.fly) { const st = steerAround(e, mx, mz); mx = st[0]; mz = st[1]; }
  e.pos.x += mx * speed * dt + e.kv.x * dt;
  e.pos.z += mz * speed * dt + e.kv.z * dt;
  e.kv.multiplyScalar(Math.exp(-6 * dt));
  resolveCollision(e.pos, e.radius * 0.8);
  e.pos.y = y;
  if (def.ai !== 'bomber' && def.ai !== 'ranged') contact(e, P);
  else if (def.ai === 'ranged') contact(e, P);

  faceTo(e, tx, tz, dt);
  e.root.position.copy(e.pos);
  const s = e.radius;
  // hit wobble: a quick damped squash-and-stretch
  if (e.wob > 0.01) {
    e.wob *= Math.exp(-9 * dt);
    const w = e.wob * Math.sin((G.time - e.lastHit) * 38) * 0.16;
    sy *= 1 - w; sxz *= 1 + w * 0.6;
  }
  e.root.scale.set(s * sxz, s * sy, s * sxz);
}

// Slide around pumpkins/pots/crates instead of pushing straight into them.
const _steer = [0, 0];
function steerAround(e, mx, mz) {
  const cols = G.world ? G.world.colliders : [];
  let ox = 0, oz = 0;
  for (const c of cols) {
    const cx = c.x - e.pos.x, cz = c.z - e.pos.z;
    const ahead = cx * mx + cz * mz;
    if (ahead <= 0) continue;
    const reach = c.r + e.radius + 0.4;
    const dist2 = cx * cx + cz * cz;
    if (dist2 > (reach + 2.5) ** 2) continue;
    // perpendicular offset of the obstacle from our path
    const px = cx - mx * ahead, pz = cz - mz * ahead;
    const pd = Math.hypot(px, pz);
    if (pd > reach) continue;
    // push sideways, away from the obstacle centre (pick a side if dead ahead)
    const k = (1 - pd / reach) * 2.2;
    if (pd < 0.05) { ox += -mz * k * (e.strafe || 1); oz += mx * k * (e.strafe || 1); }
    else { ox -= (px / pd) * k; oz -= (pz / pd) * k; }
  }
  if (!ox && !oz) { _steer[0] = mx; _steer[1] = mz; return _steer; }
  const nx = mx + ox, nz = mz + oz, l = Math.hypot(nx, nz) || 1;
  _steer[0] = nx / l; _steer[1] = nz / l;
  return _steer;
}

// ---------------- Bosses ----------------
function updateBoss(e, dt, P) {
  const ai = e.ai;
  const def = e.def;
  e.atkCd -= dt;
  e.phase += dt;
  ai.t += dt;
  const enraged = e.hp < e.maxHp * 0.5;
  const tx = P ? P.pos.x : 0, tz = P ? P.pos.z : 0;
  _d.set(tx - e.pos.x, 0, tz - e.pos.z);
  const dist = _d.length() || 1;
  _d.divideScalar(dist);
  let sy = 1 + Math.sin(e.phase * 3) * 0.04, sxz = 1 - Math.sin(e.phase * 3) * 0.03;
  const center = () => new THREE.Vector3(e.pos.x, e.pos.y + e.radius * 0.9, e.pos.z);
  const shotDmg = e.dmg * 0.6;

  if (e.model.extra.halo) e.model.extra.halo.rotation.z += dt * 2;
  if (e.model.extra.flaps.length) e.model.extra.flaps.forEach((f, i) => { f.rotation.x = Math.sin(e.phase * 4 + i) * 0.3; f.rotation.z = Math.cos(e.phase * 4 + i) * 0.3; });
  if (e.model.extra.spark) e.model.extra.spark.visible = Math.sin(e.phase * 10) > 0;

  if (ai.state === 'idle') {
    // drift toward a comfortable distance
    const want = dist > 9 ? 1 : dist < 6 ? -0.6 : 0.25;
    e.pos.x += (_d.x * want + -_d.z * 0.3) * e.speed * dt;
    e.pos.z += (_d.z * want + _d.x * 0.3) * e.speed * dt;
    e.pos.y = e.baseY + (def.fly ? Math.sin(e.phase * 1.5) * 0.4 : Math.abs(Math.sin(e.phase * 2.5)) * 0.25);
    if (e.atkCd <= 0) {
      ai.state = pick(def.attacks);
      ai.t = 0; ai.step = 0;
    }
  } else {
    switch (ai.state) {
      case 'slam': {
        if (ai.step === 0) {
          ai.from = e.pos.clone();
          ai.to = new THREE.Vector3(tx, 0, tz);
          ai.dur = 1.0;
          ai.tele = telegraphCircle(ai.to, 4.5, ai.dur + 0.15);
          e.tele = ai.tele;
          ai.step = 1;
        }
        if (ai.step === 1) {
          // crouch then leap
          const k = ai.t / ai.dur;
          if (k < 0.35) { sy = 1 - k * 0.8; sxz = 1 + k * 0.5; }
          else {
            const j = (k - 0.35) / 0.65;
            e.pos.lerpVectors(ai.from, ai.to, j);
            e.pos.y = e.baseY + Math.sin(j * Math.PI) * 9;
            sy = 1.15; sxz = 0.9;
          }
          if (k >= 1) {
            e.pos.copy(ai.to); e.pos.y = e.baseY;
            sfx.slam(); shake(0.9);
            shockRing(e.pos, 6, 0xffffff, 0.5);
            burst(e.pos, 0x8d6e63, 26, { speed: 10, size: 0.3, life: 0.7, up: 6 });
            if (P && P.alive && Math.hypot(P.pos.x - e.pos.x, P.pos.z - e.pos.z) < 4.5 && P.pos.y < 1.5) P.hurt(e.dmg * 1.3, e.pos);
            ringShots(new THREE.Vector3(e.pos.x, 0.6, e.pos.z), enraged ? 20 : 14, 8, shotDmg);
            ai.step = 2; ai.t = 0;
          }
        } else if (ai.step === 2 && ai.t > 0.5) endAttack(e, enraged);
        break;
      }
      case 'ring': {
        const bursts = enraged ? 4 : 3;
        if (ai.t < 0.6) { sy = 1 + ai.t * 0.4; sxz = 1 - ai.t * 0.2; }
        else if (ai.step < bursts && ai.t > 0.6 + ai.step * 0.4) {
          ringShots(center(), enraged ? 22 : 16, 7.5, shotDmg, ai.step * 0.2);
          ai.step++; sy = 0.85; sxz = 1.1;
        } else if (ai.step >= bursts && ai.t > 0.6 + bursts * 0.4 + 0.3) endAttack(e, enraged);
        break;
      }
      case 'spray': {
        const vol = enraged ? 4 : 3;
        if (ai.t > 0.4 + ai.step * 0.35 && ai.step < vol) {
          const c = center();
          const base = Math.atan2(tz - e.pos.z, tx - e.pos.x);
          for (let k = -2; k <= 2; k++) {
            const a = base + k * 0.16;
            enemyShoot(c, _v.set(Math.cos(a), -0.04, Math.sin(a)), 12, shotDmg);
          }
          ai.step++; sy = 0.9;
        } else if (ai.step >= vol && ai.t > 0.4 + vol * 0.35 + 0.4) endAttack(e, enraged);
        break;
      }
      case 'spiral': {
        const dur = enraged ? 3 : 2.3;
        ai.acc = (ai.acc || 0) + dt;
        if (ai.t > 0.4 && ai.t < dur) {
          while (ai.acc > 0.09) {
            ai.acc -= 0.09;
            const a = ai.t * 3.1;
            const arms = enraged ? 3 : 2;
            for (let k = 0; k < arms; k++) {
              const aa = a + (k / arms) * Math.PI * 2;
              enemyShoot(center(), _v.set(Math.cos(aa), 0, Math.sin(aa)), 7, shotDmg * 0.8);
            }
          }
          e.root.rotation.y += dt * 6;
        } else if (ai.t >= dur + 0.4) endAttack(e, enraged);
        break;
      }
      case 'spawn': {
        if (ai.t < 0.7) { sy = 1 + Math.sin(ai.t * 30) * 0.08; }
        else if (ai.step === 0) {
          const area = AREAS[G.areaIdx];
          const n = enraged ? 6 : 4;
          for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2 + rand(0, 1);
            const type = weighted(area.pool);
            spawnEnemy(type, e.pos.x + Math.cos(a) * (e.radius + 2), e.pos.z + Math.sin(a) * (e.radius + 2), { hpMult: e.hpMult * 1.4, dmgMult: e.dmgMult, delay: k * 0.05 });
          }
          floatText(center().setY(e.height + 1), 'MINIONS!', { color: '#ff8fab', size: 28, life: 1 });
          ai.step = 1;
        } else if (ai.t > 1.3) endAttack(e, enraged);
        break;
      }
      case 'charge': {
        if (ai.step === 0) {
          ai.dir = _d.clone();
          ai.tele = telegraphLine(e.pos, ai.dir, 22, e.radius * 2, 0.9);
          e.tele = ai.tele;
          ai.step = 1;
        }
        if (ai.step === 1) {
          sy = 0.85; sxz = 1.1;
          e.root.rotation.y = Math.atan2(ai.dir.x, ai.dir.z);
          if (ai.t > 0.9) { ai.step = 2; ai.t = 0; sfx.roar(); }
        } else if (ai.step === 2) {
          const sp = 24;
          e.pos.x += ai.dir.x * sp * dt; e.pos.z += ai.dir.z * sp * dt;
          e.atkCd = 0;
          contact(e, P, 0.4);
          e.atkCd = 0.01;
          burst(e.pos, 0x8d6e63, 2, { speed: 3, size: 0.25, life: 0.4, up: 2 });
          const d = Math.hypot(e.pos.x, e.pos.z);
          if (ai.t > 22 / sp || d > ARENA_R - e.radius - 0.2) {
            shake(0.6); sfx.slam();
            ringShots(new THREE.Vector3(e.pos.x, 0.6, e.pos.z), 10, 7, shotDmg);
            ai.step = 3; ai.t = 0;
          }
        } else if (ai.step === 3 && ai.t > 0.6) endAttack(e, enraged);
        break;
      }
      default: endAttack(e, enraged);
    }
  }

  if (ai.state !== 'charge' || ai.step !== 2) contactBoss(e, P);
  resolveCollision(e.pos, e.radius * 0.7);
  if (ai.state !== 'charge' && ai.state !== 'spiral') faceTo(e, tx, tz, dt, 3);
  e.root.position.copy(e.pos);
  if (e.wob > 0.01) {
    e.wob *= Math.exp(-8 * dt);
    const w = e.wob * Math.sin((G.time - e.lastHit) * 30) * 0.06;
    sy *= 1 - w; sxz *= 1 + w * 0.6;
  }
  e.root.scale.set(e.radius * sxz, e.radius * sy, e.radius * sxz);
}

function contactBoss(e, P) {
  if (e.bossHitCd > 0) { e.bossHitCd -= G.dt; return; }
  contact(e, P, 0, 'bossHitCd');
}

function endAttack(e, enraged) {
  e.ai.state = 'idle';
  e.ai.t = 0;
  e.tele = null;
  e.atkCd = rand(1.3, 2.2) * (enraged ? 0.65 : 1);
}

// ---------------- Pickups ----------------
export const pickups = [];
const berryPool = [], heartPool = [];
export function dropBerries(pos, amount) {
  amount = Math.max(1, Math.round(amount));
  const n = Math.min(amount, amount > 40 ? 14 : 6);
  const per = amount / n;
  for (let i = 0; i < n; i++) {
    const m = berryPool.pop() || makeBerry();
    scene.add(m);
    const a = rand(0, Math.PI * 2), s = rand(1.5, 4);
    pickups.push({ kind: 'berry', mesh: m, pos: pos.clone(), vel: new THREE.Vector3(Math.cos(a) * s, rand(5, 8), Math.sin(a) * s), value: per, t: 0, magnet: false });
  }
}
function dropHeart(pos) {
  const m = heartPool.pop() || makeHeart();
  scene.add(m);
  pickups.push({ kind: 'heart', mesh: m, pos: pos.clone(), vel: new THREE.Vector3(rand(-1, 1), 7, rand(-1, 1)), value: 0, t: 0, magnet: false });
}

function updatePickups(dt) {
  const P = G.player;
  const magnetR = P ? P.magnetR : 3;
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.t += dt;
    let collect = false;
    if (P && P.alive) {
      _v.set(P.pos.x - p.pos.x, P.pos.y + 0.6 - p.pos.y, P.pos.z - p.pos.z);
      const d = _v.length();
      if ((d < magnetR || p.magnet || G.vacuum) && p.t > 0.35) {
        p.magnet = true;
        const sp = 9 + p.t * 10;
        p.vel.copy(_v.normalize().multiplyScalar(sp));
      }
      if (d < 0.75 && p.t > 0.35) collect = true;
    }
    if (!p.magnet) {
      p.vel.y -= 22 * dt;
      p.vel.x *= Math.exp(-2 * dt); p.vel.z *= Math.exp(-2 * dt);
    }
    p.pos.addScaledVector(p.vel, dt);
    if (!p.magnet && p.pos.y < 0.25) { p.pos.y = 0.25; p.vel.y = Math.abs(p.vel.y) * 0.4; }
    const d0 = Math.hypot(p.pos.x, p.pos.z);
    if (d0 > ARENA_R - 0.5) { p.pos.x *= (ARENA_R - 0.5) / d0; p.pos.z *= (ARENA_R - 0.5) / d0; }
    p.mesh.position.copy(p.pos);
    p.mesh.position.y += p.magnet ? 0 : Math.sin(p.t * 4) * 0.08;
    p.mesh.rotation.y += dt * 3;
    if (collect) {
      if (p.kind === 'berry') {
        G.run.berries += p.value;
        sfx.berry();
        G.onBerry?.();
      } else {
        P.heal(P.maxHp * 0.15);
        floatText(P.pos.clone().setY(1.8), '+HEALTH', { color: '#ff7aa8', size: 24 });
        sfx.heart();
      }
      freePickup(i);
    } else if (p.t > 30) freePickup(i);
  }
}
function freePickup(i) {
  const p = pickups[i];
  scene.remove(p.mesh);
  (p.kind === 'berry' ? berryPool : heartPool).push(p.mesh);
  pickups.splice(i, 1);
}
export function clearPickups() {
  for (let i = pickups.length - 1; i >= 0; i--) freePickup(i);
}
export function pickupCount() { return pickups.length; }
