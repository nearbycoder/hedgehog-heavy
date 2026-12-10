// Autoplay bot used to test balance and pacing. Enable with ?bot=good|casual&speed=8
// It plays through the real game loop (same input, same rules) and records metrics.
import { THREE, G, rand, clamp } from './core.js';
import { AREAS, GUNS, GUN_ORDER, GUN_UPGRADES, gunUpgradeCost, BRISTLE_UPGRADES, bristleCost } from './data.js';
import { save, persist } from './save.js';
import { input } from './input.js';
import { enemyShots } from './combat.js';
import { pickups } from './enemies.js';
import { ARENA_R } from './world.js';

const SKILLS = {
  // aimNoise in radians, turn in rad/s, reaction in seconds
  casual: { aimNoise: 0.09, turn: 5.5, reaction: 0.32, dodge: 0.45, kite: 0.75, rollUse: 0.25, greed: 0.5, tidy: false, swap: false, shopNoise: 0.6, save: false, saveForNext: 0.5 },
  good:   { aimNoise: 0.035, turn: 10, reaction: 0.14, dodge: 0.9, kite: 1, rollUse: 0.75, greed: 0.8, tidy: true, swap: true, shopNoise: 0, save: true },
};

const PERK_PREF = {
  good: { nova: 9, burst: 9, heavy: 8, double: 7, lucky: 6, quills: 6, paws: 6, pierce: 6, shield: 6, skin: 5, snack: 5, fingers: 4, pockets: 4, bounty: 4, feet: 3, prickly: 3, nose: 2 },
};

// ---- economy helpers (shared with the report) ----
function statsAt(id, lv) {
  const d = GUNS[id], U = GUN_UPGRADES;
  return {
    dmg: d.dmg * (1 + U.dmg.per * lv.dmg), rate: d.rate * (1 + U.rate.per * lv.rate),
    mag: Math.max(1, Math.round(d.mag * (1 + U.mag.per * lv.mag))), reload: d.reload / (1 + U.reload.per * lv.reload),
  };
}
export function effDps(id, lv = save.owned[id] || { dmg: 0, rate: 0, mag: 0, reload: 0 }) {
  const d = GUNS[id], s = statsAt(id, lv);
  let dps = (s.dmg * d.pellets * s.mag) / (s.mag / s.rate + s.reload);
  if (d.explode) dps *= 2.2;
  if (d.chain) dps *= 2.4;
  if (d.pierce) dps *= 1 + Math.min(d.pierce, 4) * 0.3;
  if (d.puddle) dps *= 1.3;
  if (d.pellets > 1) dps *= 0.75;
  return dps;
}

export function createBot(skillName, api) {
  const S = SKILLS[skillName] || SKILLS.good;
  const perkPref = PERK_PREF[skillName];
  const log = { skill: skillName, runs: [], purchases: [], startedAt: performance.now() };
  let run = null, wave = null;
  let think = 0, target = null, noise = 0, hubWait = 0, endWait = 0;
  let orbit = 1, prevHp = 0, rollWanted = false;
  const fails = {};
  const move = new THREE.Vector3();
  const tmp = new THREE.Vector3();

  const bot = {
    log, done: false,

    onHub() { hubWait = 0.8; },
    onRunStart() {
      const P = G.player;
      run = {
        area: G.areaIdx, start: G.time, waves: [], dmgTaken: 0, healed: 0, hpMin: 1, lowHpTime: 0, rolls: 0,
        nearTime: 0, idleTime: 0, playTime: 0, shotsTime: 0,
        loadout: save.slots.filter(Boolean).map(id => `${id}(${Object.values(save.owned[id]).join('')})`).join('+'),
        dps: Math.round(effDps(save.slots[0])), maxHp: P.maxHp, bristle: { ...save.bristle }, berriesBefore: save.berries,
      };
      prevHp = P.hp;
    },
    onWaveStart(n) {
      if (!run) return;
      if (wave && !wave.end) wave.end = G.time;
      const lastEnd = run.waves.length ? run.waves[run.waves.length - 1].end : run.start;
      wave = { n, start: G.time, gap: +(G.time - lastEnd).toFixed(1), dmg: 0, hpMin: 1, kills0: G.run.kills };
      run.waves.push(wave);
    },
    onWaveCleared() {
      if (wave) { wave.end = G.time; wave.dur = +(wave.end - wave.start).toFixed(1); wave.kills = G.run.kills - wave.kills0; }
    },
    onRunEnd(data) {
      if (!run) return;
      if (wave && !wave.end) { wave.end = G.time; wave.dur = +(wave.end - wave.start).toFixed(1); wave.died = !data.win; wave.kills = G.run.kills - wave.kills0; }
      Object.assign(run, {
        win: data.win, wave: data.wave, kills: data.kills, berries: data.berries, time: +(G.time - run.start).toFixed(1),
        perks: G.run.perks.join(','), dmgTaken: Math.round(run.dmgTaken), hpMin: +run.hpMin.toFixed(2),
        lowHpTime: +run.lowHpTime.toFixed(1), nearFrac: +(run.nearTime / Math.max(1, run.playTime)).toFixed(2),
        idleFrac: +(run.idleTime / Math.max(1, run.playTime)).toFixed(2), fireFrac: +(run.shotsTime / Math.max(1, run.playTime)).toFixed(2),
      });
      delete run.start;
      log.runs.push(run);
      fails[run.area] = data.win ? 0 : (fails[run.area] || 0) + 1;
      run = null; wave = null;
      endWait = 1.5;
      releaseInputs();
    },

    choosePerk(choices) {
      if (!perkPref) return choices[Math.floor(Math.random() * choices.length)];
      let best = choices[0], bs = -1;
      for (const c of choices) { const s = (perkPref[c.id] || 1) + rand(0, 1.5); if (s > bs) { bs = s; best = c; } }
      return best;
    },

    update(dt) {
      if (G.state === 'hub') {
        hubWait -= dt;
        if (hubWait <= 0 && !bot.done) { hubWait = 999; shop(); pickAreaAndGo(); }
        return;
      }
      if (G.state === 'end') {
        endWait -= dt;
        if (endWait <= 0) { endWait = 999; api.goHub('armory'); }
        return;
      }
      if (G.state !== 'playing' || !run) return;
      play(dt);
    },

    report() {
      return {
        skill: skillName, simTime: Math.round(G.time), realSec: Math.round((performance.now() - log.startedAt) / 1000),
        state: G.state, area: G.areaIdx, wave: G.run?.wave, hp: G.player ? Math.round(G.player.hp) : 0,
        enemies: G.enemies.length, berries: save.berries, unlocked: save.unlocked, cleared: Object.keys(save.cleared).length,
        runs: log.runs, purchases: log.purchases, done: bot.done, perf: G.perf.take(),
      };
    },
  };

  function releaseInputs() {
    input.mouseDown = false;
    for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) input.keys.delete(k);
  }

  // ---------------- shopping ----------------
  function shop() {
    const saveMood = Math.random() < (S.saveForNext || 0);
    const zero = { dmg: 0, rate: 0, mag: 0, reload: 0 };
    for (let guard = 0; guard < 200; guard++) {
      const primary = save.slots[0];
      const pDps = effDps(primary);
      const cands = [];
      for (const id of GUN_ORDER) {
        if (save.owned[id]) continue;
        const gain = effDps(id, zero) - pDps;
        // a new gun also raises the ceiling for every future upgrade
        if (gain > 0) cands.push({ kind: 'buy', id, cost: GUNS[id].price, gain: gain * 2.5 });
      }
      for (const [slot, w] of [[0, 1], [1, 0.3]]) {
        const id = save.slots[slot];
        if (!id) continue;
        const lv = save.owned[id];
        for (const k of Object.keys(GUN_UPGRADES)) {
          if (lv[k] >= GUN_UPGRADES[k].max) continue;
          const next = { ...lv, [k]: lv[k] + 1 };
          cands.push({ kind: 'up', id, stat: k, cost: gunUpgradeCost(id, k, lv[k]), gain: (effDps(id, next) - effDps(id, lv)) * w });
        }
      }
      const bw = { hp: 0.07, bounty: 0.035, speed: 0.03, roll: 0.02, magnet: 0.015 };
      for (const k of Object.keys(BRISTLE_UPGRADES)) {
        if (save.bristle[k] >= BRISTLE_UPGRADES[k].max) continue;
        cands.push({ kind: 'bristle', stat: k, cost: bristleCost(k, save.bristle[k]), gain: pDps * bw[k] });
      }
      for (const c of cands) c.value = (c.gain / c.cost) * (1 + rand(-S.shopNoise, S.shopNoise));
      // Save up for a clearly better gun if it is within reach.
      let reserve = 0;
      // casual players sometimes eye the next gun in the list (pricier = better, in their mind)
      if (S.saveForNext && saveMood) {
        const next = GUN_ORDER.find(id => !save.owned[id]);
        if (next && GUNS[next].price <= save.berries * 2.5) {
          if (GUNS[next].price <= save.berries) cands.push({ kind: 'buy', id: next, cost: GUNS[next].price, gain: 1e9, value: 1e9 });
          else reserve = GUNS[next].price;
        }
      }
      if (S.save) {
        const goal = cands.filter(c => c.kind === 'buy' && c.cost > save.berries && c.cost <= save.berries * 3).sort((a, b) => b.value - a.value)[0];
        if (goal && goal.gain > pDps * 0.25) reserve = goal.cost * 0.7;
      }
      const afford = cands.filter(c => c.cost <= save.berries && (c.kind === 'buy' || save.berries - c.cost >= reserve));
      if (!afford.length) break;
      afford.sort((a, b) => b.value - a.value);
      const c = afford[0];
      save.berries -= c.cost;
      if (c.kind === 'buy') {
        save.owned[c.id] = { ...zero };
      } else if (c.kind === 'up') save.owned[c.id][c.stat]++;
      else save.bristle[c.stat]++;
      log.purchases.push({ t: Math.round(G.time), what: c.kind === 'buy' ? 'buy ' + c.id : `${c.id || 'bristle'}.${c.stat}`, cost: c.cost });
      // carry the two strongest guns
      const owned = Object.keys(save.owned).sort((a, b) => effDps(b) - effDps(a));
      save.slots = [owned[0], owned[1] || null];
    }
    persist();
  }

  function pickAreaAndGo() {
    if (AREAS.every(a => save.cleared[a.id])) { bot.done = true; return; }
    let idx = Math.min(save.unlocked, AREAS.length) - 1;
    while (idx > 0 && save.cleared[AREAS[idx].id]) idx--;
    // After a few failures, farm the previous area once for berries.
    if ((fails[idx] || 0) >= 3 && idx > 0) { fails[idx] = 1; idx -= 1; }
    save.lastArea = idx;
    api.startRun(idx);
  }

  // ---------------- playing ----------------
  function play(dt) {
    const P = G.player;
    run.playTime += dt;
    if (P.hp < prevHp) { run.dmgTaken += prevHp - P.hp; if (wave) wave.dmg += prevHp - P.hp; }
    else if (P.hp > prevHp) run.healed += P.hp - prevHp;
    prevHp = P.hp;
    const frac = P.hp / P.maxHp;
    run.hpMin = Math.min(run.hpMin, frac);
    if (wave) wave.hpMin = Math.min(wave.hpMin, +frac.toFixed(2));
    if (frac < 0.3) run.lowHpTime += dt;
    if (!P.alive) { releaseInputs(); return; }

    let nearest = 99;
    let active = 0;
    for (const e of G.enemies) {
      if (e.dead || !e.active) continue;
      active++;
      nearest = Math.min(nearest, e.pos.distanceTo(P.pos));
    }
    if (nearest < 6) run.nearTime += dt;
    if (active === 0) run.idleTime += dt;

    think -= dt;
    if (think <= 0) {
      think = S.reaction * rand(0.7, 1.3);
      noise = rand(-1, 1) * S.aimNoise;
      chooseTarget(P);
      steer(P);
    }

    // aim
    let fire = false;
    if (target && !target.dead) {
      const want = Math.atan2(target.pos.x - P.pos.x, target.pos.z - P.pos.z) + noise;
      let diff = want - P.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      P.yaw += clamp(diff, -S.turn * dt, S.turn * dt);
      const dist = target.pos.distanceTo(P.pos);
      fire = Math.abs(diff) < 0.18 && dist < 34;
    }
    P.pitch += (-0.12 - P.pitch) * Math.min(1, dt * 5);
    input.mouseDown = fire;
    if (fire) run.shotsTime += dt;

    // move keys from desired direction
    const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
    const rx = -Math.cos(P.yaw), rz = Math.sin(P.yaw);
    const f = move.x * fx + move.z * fz, r = move.x * rx + move.z * rz;
    const setKey = (k, on) => (on ? input.keys.add(k) : input.keys.delete(k));
    setKey('KeyW', f > 0.38); setKey('KeyS', f < -0.38); setKey('KeyD', r > 0.38); setKey('KeyA', r < -0.38);

    if (rollWanted && P.rollCd <= 0 && move.lengthSq() > 0.01) { input.pressed.add('Space'); run.rolls++; rollWanted = false; }

    // housekeeping
    const g = P.gun;
    if (S.tidy && g && g.reloading <= 0 && g.ammo < g.stats.mag * 0.5 && nearest > 12) input.pressed.add('KeyR');
    if (S.swap && g && g.reloading > 0.4 && P.guns.length > 1) {
      const other = P.guns[1 - P.active];
      if (other.ammo > 0 && nearest < 10) input.pressed.add('KeyQ');
    }
  }

  function chooseTarget(P) {
    let best = null, bs = Infinity;
    let closeCount = 0;
    for (const e of G.enemies) if (!e.dead && e.active && e.pos.distanceTo(P.pos) < 4) closeCount++;
    for (const e of G.enemies) {
      if (e.dead || !e.active) continue;
      const d = e.pos.distanceTo(P.pos);
      if (d > 32) continue;
      const want = Math.atan2(e.pos.x - P.pos.x, e.pos.z - P.pos.z);
      const turn = Math.abs(Math.atan2(Math.sin(want - P.yaw), Math.cos(want - P.yaw)));
      let s = d + turn * 3;
      if (e.def.ai === 'bomber') s -= 5;
      if (e.def.ai === 'ranged') s -= 2;
      if (e.isBoss) s -= closeCount > 1 ? 0 : 8;
      if (s < bs) { bs = s; best = e; }
    }
    target = best;
  }

  function steer(P) {
    const d = tmp.set(0, 0, 0);
    let cx = 0, cz = 0, cn = 0, close = 0;
    for (const e of G.enemies) {
      if (e.dead || !e.active) continue;
      const dx = P.pos.x - e.pos.x, dz = P.pos.z - e.pos.z;
      const dist = Math.hypot(dx, dz) || 0.01;
      if (dist < 15) { cx += e.pos.x; cz += e.pos.z; cn++; }
      if (dist < 2.2 + e.radius) close++;
      const danger = e.isBoss ? 7 + e.radius : e.def.ai === 'bomber' ? 6 : e.def.heavy ? 5 : 4.5;
      if (dist < danger) {
        const w = ((danger - dist) / danger) ** 2 * 3 * S.kite;
        d.x += (dx / dist) * w; d.z += (dz / dist) * w;
      }
      if (e.fuse > 0 && dist < e.def.blast + 1.6 && Math.random() < S.dodge) { d.x += (dx / dist) * 6; d.z += (dz / dist) * 6; }
      if (e.isBoss && Math.random() < S.dodge) {
        const ai = e.ai;
        if (ai.state === 'slam' && ai.step === 1 && ai.to) {
          const sx = P.pos.x - ai.to.x, sz = P.pos.z - ai.to.z, sd = Math.hypot(sx, sz) || 0.01;
          if (sd < 6.2) { d.x += (sx / sd) * 6; d.z += (sz / sd) * 6; }
        }
        if (ai.state === 'charge' && (ai.step === 1 || ai.step === 2) && ai.dir) {
          // (dx, dz) is boss -> player; split it into along/perpendicular to the charge line
          const a = dx * ai.dir.x + dz * ai.dir.z;
          const perpX = dx - ai.dir.x * a, perpZ = dz - ai.dir.z * a;
          const pd = Math.hypot(perpX, perpZ) || 0.01;
          if (a > -1 && pd < e.radius + 1.8) {
            const sx = pd < 0.05 ? -ai.dir.z : perpX / pd, sz = pd < 0.05 ? ai.dir.x : perpZ / pd;
            d.x += sx * 7; d.z += sz * 7;
            if (pd < e.radius + 0.6 && ai.step === 2 && Math.random() < S.rollUse) rollWanted = true;
          }
        }
      }
    }
    // dodge incoming shots
    for (const s of enemyShots) {
      const rxp = P.pos.x - s.pos.x, rzp = P.pos.z - s.pos.z;
      const v2 = s.vel.x * s.vel.x + s.vel.z * s.vel.z;
      if (v2 < 0.01) continue;
      const tca = (rxp * s.vel.x + rzp * s.vel.z) / v2;
      if (tca < 0 || tca > 1.2) continue;
      const mx = rxp - s.vel.x * tca, mz = rzp - s.vel.z * tca;
      const miss = Math.hypot(mx, mz);
      if (miss > 1.4 || Math.random() > S.dodge) continue;
      const nx = miss < 0.05 ? -s.vel.z : mx / miss, nz = miss < 0.05 ? s.vel.x : mz / miss;
      const nl = Math.hypot(nx, nz) || 1;
      const w = (1.4 - miss) * (1.3 - tca) * 4;
      d.x += (nx / nl) * w; d.z += (nz / nl) * w;
      if (tca < 0.3 && miss < 0.8 && Math.random() < S.rollUse) rollWanted = true;
    }
    // circle the crowd at a comfortable distance
    if (cn > 0) {
      cx /= cn; cz /= cn;
      const ox = P.pos.x - cx, oz = P.pos.z - cz, od = Math.hypot(ox, oz) || 0.01;
      d.x += (-oz / od) * orbit * 0.7 * S.kite; d.z += (ox / od) * orbit * 0.7 * S.kite;
      if (od < 7) { d.x += (ox / od) * 0.8; d.z += (oz / od) * 0.8; }
      else if (od > 13) { d.x -= (ox / od) * 0.4; d.z -= (oz / od) * 0.4; }
    }
    // walls
    const pr = Math.hypot(P.pos.x, P.pos.z);
    if (pr > ARENA_R * 0.6) {
      const w = ((pr - ARENA_R * 0.6) / (ARENA_R * 0.4)) * 3.5;
      d.x -= (P.pos.x / pr) * w; d.z -= (P.pos.z / pr) * w;
      if (pr > ARENA_R * 0.8 && Math.random() < 0.15) orbit *= -1;
    }
    // obstacles
    for (const c of G.world.colliders) {
      const ox = P.pos.x - c.x, oz = P.pos.z - c.z, od = Math.hypot(ox, oz) || 0.01;
      if (od < c.r + 1.4) { d.x += (ox / od) * 1.5; d.z += (oz / od) * 1.5; }
    }
    // pickups when it's calm
    const calm = close === 0 && !G.enemies.some(e => !e.dead && e.active && e.pos.distanceTo(P.pos) < 6);
    if (calm) {
      let best = null, bd = 10;
      const wantHeart = P.hp < P.maxHp * 0.6;
      for (const p of pickups) {
        const pd = p.pos.distanceTo(P.pos);
        const eff = p.kind === 'heart' ? (wantHeart ? pd * 0.3 : 99) : pd;
        if (eff < bd) { bd = eff; best = p; }
      }
      if (best) {
        const ox = best.pos.x - P.pos.x, oz = best.pos.z - P.pos.z, od = Math.hypot(ox, oz) || 0.01;
        const w = best.kind === 'heart' ? 2.5 : S.greed;
        d.x += (ox / od) * w; d.z += (oz / od) * w;
      }
    }
    if (close >= 3 && Math.random() < S.rollUse) rollWanted = true;
    if (d.lengthSq() < 0.04) move.set(0, 0, 0);
    else move.copy(d).normalize();
  }

  window.__botReport = () => bot.report();
  return bot;
}
