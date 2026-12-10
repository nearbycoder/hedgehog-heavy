// Bristle the hedgehog: movement, camera, aiming, shooting, rolling, health.
import { THREE, G, scene, camera, rand, clamp, damp } from './core.js';
import { GUNS, GUN_UPGRADES } from './data.js';
import { save } from './save.js';
import { makeHedgehog, makeGun } from './models.js';
import { input, action, moveAxes, aimReady } from './input.js';
import { resolveCollision } from './world.js';
import { sfx } from './audio.js';
import { fireGun, spawnProjectile, hitEnemy, enemyCenter } from './combat.js';
import { burst, floatText, showCallout, shake, shockRing, flashBall } from './fx.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Vector3();
// scratch vectors for the per-frame camera / movement maths (no garbage per frame)
const _target = new THREE.Vector3(), _head = new THREE.Vector3(), _look = new THREE.Vector3();
const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _wish = new THREE.Vector3();
const _q = new THREE.Quaternion();

export function computeGunStats(id, mods) {
  const def = GUNS[id];
  const up = save.owned[id] || { dmg: 0, rate: 0, mag: 0, reload: 0 };
  const U = GUN_UPGRADES;
  return {
    ...def,
    id,
    dmg: def.dmg * (1 + U.dmg.per * up.dmg) * mods.dmg,
    rate: def.rate * (1 + U.rate.per * up.rate) * mods.rate,
    mag: Math.max(1, Math.round(def.mag * (1 + U.mag.per * up.mag) * mods.mag)),
    reload: def.reload / ((1 + U.reload.per * up.reload) * mods.reload),
    crit: mods.crit,
    extraShot: mods.extraShot,
    bonusPierce: mods.pierce,
  };
}

const AA_MOUSE = { cos: 0.8, pad: 0.07 };
// Follow-camera tuning (see updateCamera).
const CAM = { dist: 5.4, height: 1.85, shoulder: 0.85, orbitPitch: 0.55, orbitUp: 0.9, tilt: -0.05, followXZ: 11, followY: 6 };
const AA_STICK = { cos: 0.7, pad: 0.13 };

export class Player {
  constructor() {
    this.model = makeHedgehog();
    scene.add(this.model.root);
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = Math.PI; this.pitch = -0.12;
    this.recoil = 0;
    this.alive = true;
    this.guns = [];
    this.active = 0;
    this.gunModels = {};
    this.aimDir = new THREE.Vector3(0, 0, -1);
    this.aimPoint = new THREE.Vector3();
    this.camPos = new THREE.Vector3();
    this.follow = new THREE.Vector3();
    this.camDist = CAM.dist; this.camKick = 0; this.kickT = 0; this.camEase = 0; this.camYaw = this.yaw; this.camPitch = this.pitch;
    this.walkT = 0;
  }

  setupRun(mods) {
    this.mods = mods;
    this.alive = true;
    this.pos.set(0, 0, 6);
    this.vel.set(0, 0, 0);
    this.yaw = Math.PI; this.pitch = -0.1;
    this.rollT = 0; this.rollCd = 0; this.invuln = 0; this.swapT = 0;
    this.shieldT = 0; this.novaT = 3;
    this.guns = save.slots.filter(Boolean).map(id => ({ id, stats: null, ammo: 0, reloading: 0, cd: 0 }));
    this.active = 0;
    this.refreshStats(true);
    this.hp = this.maxHp;
    this.resetPose();
    this.equipModel();
    this.snapCamera();
  }

  refreshStats(fill = false) {
    const m = this.mods;
    const b = save.bristle;
    const oldMax = this.maxHp || 0;
    this.maxHp = 120 + 20 * b.hp + m.maxHp;
    if (!fill && this.maxHp > oldMax) this.hp += this.maxHp - oldMax;
    this.speed = 7.2 * (1 + 0.05 * b.speed) * m.speed;
    this.magnetR = 3.2 * (1 + 0.25 * b.magnet) * m.magnet;
    this.rollCdMax = 1.25 * Math.pow(0.92, b.roll) * m.rollCd;
    for (const g of this.guns) {
      const ratio = g.stats ? g.ammo / g.stats.mag : 1;
      g.stats = computeGunStats(g.id, m);
      g.ammo = fill ? g.stats.mag : Math.round(ratio * g.stats.mag);
    }
  }

  resetPose() {
    const M = this.model;
    M.root.visible = true; M.ball.visible = false; M.body.visible = true;
    M.feet.forEach(f => (f.visible = true));
    M.root.rotation.set(0, 0, 0);
    M.gunMount.rotation.order = 'YXZ';
    M.gunMount.rotation.set(0, 0, 0);
  }

  fullHeal() { this.hp = this.maxHp; }
  heal(n) { this.hp = Math.min(this.maxHp, this.hp + n); }

  get gun() { return this.guns[this.active]; }

  equipModel() {
    const mount = this.model.gunMount;
    while (mount.children.length) mount.remove(mount.children[0]);
    const g = this.gun;
    if (!g) return;
    if (!this.gunModels[g.id]) this.gunModels[g.id] = makeGun(g.id, GUNS[g.id]);
    mount.add(this.gunModels[g.id]);
  }

  swap(idx) {
    if (this.guns.length < 2) return;
    if (idx == null) idx = (this.active + 1) % this.guns.length;
    if (idx === this.active || !this.guns[idx]) return;
    this.active = idx;
    this.swapT = 0.25;
    this.equipModel();
    sfx.reload();
    G.onSwap?.();
  }

  reload() {
    const g = this.gun;
    if (!g || g.reloading > 0 || g.ammo >= g.stats.mag) return;
    g.reloading = g.stats.reload;
    sfx.reload();
  }

  hurt(dmg, from) {
    if (!this.alive || this.invuln > 0 || this.rollT > 0) return false;
    if (this.mods.shield && this.shieldT <= 0) {
      this.shieldT = 8 / this.mods.shield;
      this.invuln = 0.4;
      sfx.block();
      shockRing(this.pos, 2, 0xd4a373, 0.3);
      floatText(_v.copy(this.pos).setY(1.8), 'BLOCKED!', { color: '#ffd23f', size: 24 });
      return true;
    }
    this.hp -= dmg;
    this.invuln = 0.55;
    sfx.hurt();
    shake(0.45);
    G.onHurt?.();
    floatText(_v.copy(this.pos).setY(1.9), '-' + Math.round(dmg), { color: '#ff5a5f', size: 24 });
    if (from) { _v.subVectors(this.pos, from).setY(0).normalize(); this.vel.addScaledVector(_v, 6); }
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      burst(_v.copy(this.pos).setY(0.6), 0x9c6a43, 30, { speed: 6, size: 0.2, life: 1 });
      G.onDeath?.();
    }
    return true;
  }

  snapCamera() { this.updateCamera(1, true); }

  // Over-the-shoulder follow camera, tuned to stay calm:
  //  - turning follows the mouse/stick closely (a ~25 ms smoothing), while the follow point trails the player's movement
  //    slightly (more so vertically), so dashes, rolls and hops don't yank the view
  //  - looking up/down mostly tilts the view; the camera itself only orbits a little,
  //    so Bristle stays in the same spot on screen
  //  - obstacles pull the camera in instantly and let it back out slowly
  //  - recoil and shake are small, smooth and recover by themselves
  updateCamera(dt, snap = false) {
    const f = this.follow;
    if (snap) { f.copy(this.pos); this.camDist = CAM.dist; this.camEase = 0; }
    else {
      f.x = damp(f.x, this.pos.x, CAM.followXZ, dt);
      f.z = damp(f.z, this.pos.z, CAM.followXZ, dt);
      f.y = damp(f.y, this.pos.y, CAM.followY, dt);
    }
    // recoil: shots add to a target that the kick eases towards, so it rises and settles smoothly
    this.kickT = damp(this.kickT, 0, 7, dt);
    this.camKick = damp(this.camKick, this.kickT, 22, dt);
    // a touch of smoothing on the look angles irons out mouse jitter (~25 ms, too short to feel as lag)
    if (snap) { this.camYaw = this.yaw; this.camPitch = this.pitch; }
    else {
      this.camYaw += Math.atan2(Math.sin(this.yaw - this.camYaw), Math.cos(this.yaw - this.camYaw)) * (1 - Math.exp(-40 * dt));
      this.camPitch = damp(this.camPitch, this.pitch, 40, dt);
    }
    const yaw = this.camYaw;
    const pitch = clamp(this.camPitch + this.camKick, -0.8, 0.6);
    // orbit pitch: a soft share of the look pitch downward, more upward so Bristle stays in frame
    const op = pitch * (pitch > 0 ? CAM.orbitUp : CAM.orbitPitch) + CAM.tilt;
    const orbit = _v.set(Math.sin(yaw) * Math.cos(op), Math.sin(op), Math.cos(yaw) * Math.cos(op));
    const right = _w.set(-Math.cos(yaw), 0, Math.sin(yaw));
    const pivot = _c.copy(f).setY(f.y + CAM.height).addScaledVector(right, CAM.shoulder);

    // keep the camera out of pumpkins, pots and crates
    const cols = G.world ? G.world.colliders : [];
    const steps = 12;
    let frac = 1;
    outer: for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      const px = pivot.x - orbit.x * CAM.dist * k, py = pivot.y - orbit.y * CAM.dist * k, pz = pivot.z - orbit.z * CAM.dist * k;
      for (const c of cols) {
        const rr = c.r + 0.4;
        if (py < c.r * 1.7 + 0.4 && (px - c.x) ** 2 + (pz - c.z) ** 2 < rr * rr) { frac = Math.max(0.15, (i - 1) / steps); break outer; }
      }
    }
    const want = CAM.dist * frac;
    // pull in instantly (never clip into a prop), ease back out
    this.camDist = snap || want < this.camDist ? want : damp(this.camDist, want, 3, dt);
    const target = _target.copy(pivot).addScaledVector(orbit, -this.camDist);
    target.y = Math.max(0.8, target.y);   // stay above the grass

    // after a cinematic, blend from where that camera ended up
    if (this.camEase > 0.001) {
      this.camEase = damp(this.camEase, 0, 3.5, dt);
      camera.position.lerpVectors(target, this.camPos, this.camEase);
    } else camera.position.copy(target);
    this.camPos.copy(camera.position);

    const lookDir = _head.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const look = _look.copy(pivot).addScaledVector(lookDir, 30);
    // shake: smooth layered sines instead of per-frame random jumps
    if (G.shake > 0) {
      const a = Math.min(1, G.shake) * 0.11, t = G.time * 31;
      const ox = (Math.sin(t) + Math.sin(t * 2.37 + 1.3) * 0.5) * a;
      const oy = (Math.sin(t * 1.21 + 2.1) + Math.sin(t * 2.71) * 0.5) * a;
      camera.position.x += ox * right.x; camera.position.z += ox * right.z; camera.position.y += oy;
    }
    camera.lookAt(look);
  }

  /** Called when a cinematic camera hands control back. */
  easeCameraFrom(pos) { this.camPos.copy(pos); this.camEase = 1; }

  computeAim() {
    // ray from camera through screen center
    const origin = camera.position;
    const dir = _v; camera.getWorldDirection(dir);
    const minT = origin.distanceTo(this.pos) * 0.9;
    let bestT = 70, hitEnemy = null;
    let assist = null, assistScore = Infinity;
    for (const e of G.enemies) {
      if (e.dead || !e.active) continue;
      enemyCenter(e, _c);
      _w.subVectors(_c, origin);
      const t = _w.dot(dir);
      if (t < minT || t > 45) continue;
      const d2 = _w.lengthSq() - t * t;
      const r = e.radius * 1.05 + 0.2 + t * 0.01;
      if (d2 < r * r && t < bestT) { bestT = t; hitEnemy = e; }
    }
    // Soft auto-aim on the ground plane: the swarm lives on the lawn, so only the
    // horizontal angle matters. Pick the nearest jelly inside a narrow wedge.
    const fx = dir.x, fz = dir.z, fl = Math.hypot(fx, fz) || 1;
    // thumbsticks and thumbs are less precise than a mouse, so they get a wider wedge
    const aa = input.device === 'kbm' ? AA_MOUSE : AA_STICK;
    for (const e of G.enemies) {
      if (e.dead || !e.active) continue;
      const vx = e.pos.x - this.pos.x, vz = e.pos.z - this.pos.z;
      const dist = Math.hypot(vx, vz);
      if (dist < 0.5 || dist > 38) continue;
      const cos = (vx * fx + vz * fz) / (dist * fl);
      if (cos < aa.cos) continue;
      const ang = Math.acos(Math.min(1, cos));
      const tol = Math.atan((e.radius + 0.35) / dist) + aa.pad;
      if (ang < tol) {
        const score = dist * (1 + ang * 3);
        if (score < assistScore) { assistScore = score; assist = e; }
      }
    }
    if (hitEnemy) {
      this.aimPoint.copy(origin).addScaledVector(dir, bestT);
      this.aimTarget = hitEnemy;
      return;
    }
    if (assist) {
      enemyCenter(assist, this.aimPoint);
      this.aimTarget = assist;
      return;
    }
    this.aimTarget = null;
    // Nothing targeted: aim at body height where the crosshair meets the ground,
    // so shots fly level across the lawn instead of hitting the dirt.
    let t = 40;
    if (dir.y < -0.001) t = Math.min(40, Math.max(minT + 6, -origin.y / dir.y));
    this.aimPoint.copy(origin).addScaledVector(dir, t);
    if (this.aimPoint.y < 0.75) this.aimPoint.y = 0.75;
  }

  update(dt) {
    const m = this.mods;
    const sens = 0.0022 * save.settings.sens;
    // reloads keep ticking on the holstered gun too
    for (const gs of this.guns) {
      if (gs !== this.gun && gs.reloading > 0) { gs.reloading -= dt; if (gs.reloading <= 0) gs.ammo = gs.stats.mag; }
    }
    this.yaw -= input.dx * sens;
    this.pitch = clamp(this.pitch - input.dy * sens, -0.75, 0.55);

    this.invuln -= dt; this.rollCd -= dt; this.swapT -= dt; this.shieldT -= dt;

    // movement
    const fwd = _fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const right = _right.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    // analog: a half-pushed stick walks at half speed
    const ax = moveAxes();
    const wish = _wish.set(0, 0, 0).addScaledVector(fwd, ax.y).addScaledVector(right, ax.x);

    if (this.alive && action('roll') && this.rollCd <= 0 && this.rollT <= 0) {
      this.rollT = 0.4;
      this.rollCd = this.rollCdMax;
      this.rollDir = (wish.lengthSq() > 0.01 ? wish.clone().normalize() : fwd.clone());
      this.rollHits = new Set();
      sfx.roll();
      burst(this.pos, 0xd7c4a3, 8, { speed: 3, size: 0.18, life: 0.4, up: 1.5, grav: 3 });
    }

    if (this.rollT > 0) {
      this.rollT -= dt;
      const sp = 16 * (0.55 + 0.45 * (this.rollT / 0.4));
      this.vel.copy(this.rollDir).multiplyScalar(sp);
      this.model.ball.rotation.x += dt * sp / 0.45;
      // prickly roll damage
      for (const e of G.enemies) {
        if (e.dead || !e.active || this.rollHits.has(e)) continue;
        if (e.pos.distanceTo(this.pos) < e.radius + 0.6 && e.pos.y < 1.5) {
          this.rollHits.add(e);
          const g = this.gun;
          const base = g ? g.stats.dmg * Math.min(g.stats.rate, 6) * 0.5 : 10;
          if (m.rollDmg) hitEnemy(e, base * m.rollDmg, m.crit, this.rollDir, 3);
          else { e.kv.addScaledVector(this.rollDir, 8); }
        }
      }
      if (this.rollT <= 0) burst(this.pos, 0xd7c4a3, 5, { speed: 2, size: 0.15, life: 0.3 });
    } else if (this.alive) {
      const target = wish.multiplyScalar(this.speed);
      const k = 1 - Math.exp(-14 * dt);
      this.vel.x += (target.x - this.vel.x) * k;
      this.vel.z += (target.z - this.vel.z) * k;
    } else {
      this.vel.multiplyScalar(Math.exp(-6 * dt));
    }
    this.pos.addScaledVector(this.vel, dt);
    resolveCollision(this.pos, 0.45);

    // model
    const M = this.model;
    const rolling = this.rollT > 0;
    M.ball.visible = rolling;
    M.body.visible = !rolling;
    M.feet.forEach(f => (f.visible = !rolling));
    M.root.position.copy(this.pos);
    M.root.rotation.y = this.yaw;
    const moving = Math.hypot(this.vel.x, this.vel.z);
    this.walkT += dt * moving * 1.8;
    const bob = Math.abs(Math.sin(this.walkT)) * Math.min(1, moving / 4) * 0.08;
    M.body.position.y = bob;
    M.body.rotation.z = Math.sin(this.walkT) * 0.06 * Math.min(1, moving / 4);
    M.feet[0].position.z = 0.06 + Math.sin(this.walkT) * 0.16 * Math.min(1, moving / 4);
    M.feet[1].position.z = 0.06 - Math.sin(this.walkT) * 0.16 * Math.min(1, moving / 4);
    M.feet[0].position.y = 0.06 + Math.max(0, Math.sin(this.walkT)) * 0.08 * Math.min(1, moving / 4);
    M.feet[1].position.y = 0.06 + Math.max(0, -Math.sin(this.walkT)) * 0.08 * Math.min(1, moving / 4);
    if (!this.alive) { M.root.rotation.z = damp(M.root.rotation.z, Math.PI / 2, 6, dt); M.root.position.y = 0.3; }
    else M.root.rotation.z = 0;
    // flicker while invulnerable
    M.body.visible = !rolling && !(this.invuln > 0 && Math.sin(G.time * 50) > 0.3);

    this.updateCamera(dt);
    this.computeAim();

    // gun aim
    const g = this.gun;
    if (!g) return;
    const muzzle = this.gunModels[g.id].userData.muzzle;
    muzzle.getWorldPosition(_c);
    const aimDir = _w.subVectors(this.aimPoint, _c);
    if (aimDir.lengthSq() < 4) camera.getWorldDirection(aimDir);
    aimDir.normalize();
    this.aimDir.copy(aimDir);
    // orient gun mount in body space
    _q.copy(M.root.quaternion).invert();
    const local = aimDir.clone().applyQuaternion(_q);
    M.gunMount.rotation.order = 'YXZ';
    M.gunMount.rotation.y = Math.atan2(local.x, local.z);
    M.gunMount.rotation.x = -Math.asin(clamp(local.y, -1, 1)) - this.recoil * 0.5;
    M.gunMount.position.z = 0.22 - this.recoil * 0.25;
    M.head.rotation.x = clamp(-this.pitch * 0.4, -0.3, 0.3);
    this.recoil = damp(this.recoil, 0, 14, dt);

    // weapon logic
    if (action('swap') || input.wheel !== 0) this.swap();
    if (action('slot1')) this.swap(0);
    if (action('slot2')) this.swap(1);
    if (action('reload')) this.reload();

    g.cd = Math.max(-dt, g.cd - dt);
    if (g.reloading > 0) {
      g.reloading -= dt;
      if (g.reloading <= 0) { g.ammo = g.stats.mag; sfx.reloaded(); }
    }
    if (this.alive && input.fire && (aimReady() || G.debug) && !rolling && this.swapT <= 0 && g.reloading <= 0 && G.state === 'playing') {
      if (g.ammo <= 0) { this.reload(); }
      else if (g.cd <= 0) {
        g.cd += 1 / g.stats.rate;
        g.ammo--;
        fireGun(g, _c.clone(), aimDir.clone(), this.aimPoint);
        sfx.shoot(g.stats.kind);
        this.recoil = Math.min(1, this.recoil + (g.stats.rate > 8 ? 0.12 : 0.5));
        this.kickT += (g.stats.rate > 8 ? 0.0025 : 0.012) * (g.id === 'thorn' ? 2.5 : 1);
        burst(_c, 0xfff1a8, 4, { speed: 4, size: 0.08, life: 0.12, up: 1, grav: 0, glow: true });
        flashBall(_c, g.stats.rate > 8 ? 0.16 : 0.26, 0xfff1a8, 0.06);
        if (g.id === 'thorn') shake(0.25);
        this.callCount = (this.callCount || 0) + 1;
        if (!this.lastCall || G.time - this.lastCall > 2.2) { this.lastCall = G.time; showCallout(g.stats.callout); }
        if (g.ammo <= 0) this.reload();
      }
    }

    // quill nova perk
    if (m.nova && this.alive) {
      this.novaT -= dt;
      if (this.novaT <= 0) {
        this.novaT = 3 / (1 + (m.nova - 1) * 0.5);
        const n = 16;
        const origin = _v.copy(this.pos).setY(0.7);
        const st = { speed: 30, dmg: g.stats.dmg * Math.max(1, g.stats.rate / 3) * 0.8, crit: m.crit, pierce: 1 };
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          spawnProjectile('quill', origin, new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), st, { life: 0.7 });
        }
        sfx.shoot('nova');
      }
    }
  }
}
