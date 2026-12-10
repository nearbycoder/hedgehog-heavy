// Wave director: decides what spawns, when, and when a wave is over.
import { G, rand, weighted, pick } from './core.js';
import { AREAS, WAVES_PER_AREA, BOSSES, ENEMIES } from './data.js';
import { spawnEnemy, spawnBoss } from './enemies.js';
import { ARENA_R } from './world.js';
import { playMusic } from './audio.js';

const W = { queue: [], timer: 0, wave: 0, boss: false, done: false, total: 0, spawned: 0 };
export const waveState = W;

function spawnPoint() {
  const P = G.player;
  for (let tries = 0; tries < 20; tries++) {
    const a = rand(0, Math.PI * 2);
    const d = rand(ARENA_R * 0.6, ARENA_R - 1.5);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (!P || (x - P.pos.x) ** 2 + (z - P.pos.z) ** 2 > 12 * 12) return [x, z];
  }
  const a = rand(0, Math.PI * 2);
  return [Math.cos(a) * (ARENA_R - 2), Math.sin(a) * (ARENA_R - 2)];
}

export function startWave(n) {
  const area = AREAS[G.areaIdx];
  W.wave = n; W.queue = []; W.timer = 0.6; W.done = false; W.boss = n === WAVES_PER_AREA; W.spawned = 0;
  const hpMult = area.hpMult * (1 + 0.11 * (n - 1));
  const dmgMult = area.dmgMult * (1 + 0.04 * (n - 1));
  W.hpMult = hpMult; W.dmgMult = dmgMult;

  if (W.boss) {
    W.bossPending = 2.2;
    W.total = 1;
    // a light trickle of minions alongside the boss
    for (let i = 0; i < 6; i++) W.queue.push({ type: weighted(area.pool), delay: 6 + i * 4, group: 2 });
    return;
  }
  const count = Math.round((7 + n * 4.5) * (1 + G.areaIdx * 0.12));
  let left = count;
  let t = 0;
  while (left > 0) {
    const g = Math.min(left, Math.round(rand(3, 5 + n * 0.5)));
    const pool = { ...area.pool };
    if (n >= 4) for (const k in area.late) pool[k] = (pool[k] || 0) + area.late[k];
    W.queue.push({ type: weighted(pool), group: g, delay: t });
    t += rand(1.4, 2.6) * (1 - n * 0.04);
    left -= g;
  }
  // elites on wave 5 and later even waves
  if (n === 5 || (n > 5 && n % 2 === 1)) W.queue.push({ type: pick(Object.keys(area.pool)), group: 1, delay: t * 0.5, elite: true });
  W.total = W.queue.reduce((s, q) => s + q.group * worth(q.type), 0);
}

export function updateWaves(dt) {
  if (W.done) return;
  const area = AREAS[G.areaIdx];
  W.timer += dt;

  if (W.boss && W.bossPending > 0) {
    W.bossPending -= dt;
    if (W.bossPending <= 0) {
      spawnBoss(area.boss, 0, -8, area.hpMult * 1.25, W.dmgMult);
      playMusic('boss');
      G.onBossSpawn?.(BOSSES[area.boss]);
    }
  }

  let alive = 0;
  for (const e of G.enemies) if (!e.dead) alive++;
  for (let i = W.queue.length - 1; i >= 0; i--) {
    const q = W.queue[i];
    if (W.timer < q.delay) continue;
    if (alive > 70 && !q.elite) { q.delay = W.timer + 0.5; continue; }
    if (W.boss && !G.boss) { W.queue.splice(i, 1); continue; }
    const [x, z] = spawnPoint();
    for (let k = 0; k < q.group; k++) {
      const a = rand(0, Math.PI * 2), r = rand(0, 1.8);
      spawnEnemy(q.type, x + Math.cos(a) * r, z + Math.sin(a) * r, { hpMult: W.hpMult, dmgMult: W.dmgMult, elite: q.elite, delay: k * 0.12 });
      W.spawned++;
    }
    W.queue.splice(i, 1);
    // keep boss trickle looping while boss is alive
    if (W.boss && G.boss) W.queue.push({ type: weighted(area.pool), delay: W.timer + rand(6, 10), group: 2 });
  }

  if (W.boss) {
    if (W.bossPending <= 0 && !G.boss && !G.enemies.some(e => e.isBoss)) { W.done = true; G.onWaveCleared?.(W.wave); }
  } else if (W.queue.length === 0 && alive === 0) {
    W.done = true;
    G.onWaveCleared?.(W.wave);
  }
}

// A splitter counts as itself plus the blobbies it pops into, so the bar never runs backwards.
const worth = type => 1 + (ENEMIES[type]?.splits || 0);

export function waveProgress() {
  if (W.boss) return G.boss ? G.boss.hp / G.boss.maxHp : 0;
  let remaining = 0;
  for (const e of G.enemies) if (!e.dead && !e.isBoss) remaining += worth(e.type);
  for (const q of W.queue) remaining += q.group * worth(q.type);
  return W.total ? Math.max(0, 1 - remaining / W.total) : 0;
}
