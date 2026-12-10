import { THREE, G, scene, camera, renderer, after, updateTimers, clearTimers, renderScale, setRenderScale } from './core.js';
import { AREAS, PERKS, RARITY_WEIGHT, WAVES_PER_AREA, freshMods, STORY } from './data.js';
import { save, persist } from './save.js';
import { input, requestLock, exitLock, endFrame, action, aimReady, pollInput } from './input.js';
import { updateNav } from './nav.js';
import { post, renderFrame, setEffects } from './post.js';
import { releaseTouch } from './touch.js';
import { initAudio, sfx, playMusic, setMuted } from './audio.js';
import { getWorld, showWorld, updateWorld } from './world.js';
import { Player } from './player.js';
import { makeJelly } from './models.js';
import * as enemiesMod from './enemies.js';
import { updateEnemies, clearEnemies } from './enemies.js';
import * as combatMod from './combat.js';
import { updateCombat, clearCombat } from './combat.js';
import { updateFx, drawOverlay, clearFx, shake } from './fx.js';
import { startWave, updateWaves, waveState } from './waves.js';
import * as ui from './ui.js';

const params = new URLSearchParams(location.search);
G.debug = params.has('debug') || params.has('bot');

const player = new Player();
G.player = player;

// Pointer lock is only used for mouse play, and skipped entirely in debug/bot mode.
const lock = () => { if (!G.debug) requestLock(); };
const unlock = () => { releaseTouch(); if (!G.debug) exitLock(); };

// ---------- Hub / title backdrop ----------
const hubCam = { t: 0 };
const ORIGIN = new THREE.Vector3();
function previewArea(i) {
  showWorld(getWorld(i, AREAS[i].id));
}
function setupBackdrop() {
  setupDecor();
  player.mods = freshMods();
  player.guns = save.slots.filter(Boolean).map(id => ({ id, stats: null, ammo: 0, reloading: 0, cd: 0 }));
  player.active = 0;
  player.refreshStats(true);
  player.equipModel();
  player.pos.set(0, 0, 0);
  player.vel.set(0, 0, 0);
  player.alive = true;
  player.resetPose();
}
// A few jellies bouncing around behind Bristle on the title and hub screens.
const decor = new THREE.Group();
scene.add(decor);
const decorJellies = [];
function setupDecor() {
  if (decorJellies.length) { decor.visible = true; return; }
  const specs = [['blobby', 0x86e36a, -3.2, -7.5], ['zoomer', 0x62d6f5, 1.2, -9.5], ['blobby', 0xf59ad0, -6.5, -10.5], ['splitter', 0xffb347, 3.6, -12.5], ['blobby', 0x86e36a, -1.0, -13.5]];
  specs.forEach(([type, color, x, z], i) => {
    const m = makeJelly(type, color);
    m.root.position.set(x, 0, z);
    m.root.scale.setScalar(type === 'splitter' ? 0.75 : 0.55);
    m.root.traverse(o => { o.castShadow = false; });
    decor.add(m.root);
    decorJellies.push({ m, x, z, phase: i * 1.3, s: m.root.scale.x, fly: type === 'zoomer' });
  });
}
function updateDecor(dt) {
  for (const j of decorJellies) {
    const t = hubCam.t * 2.4 + j.phase;
    const hop = Math.max(0, Math.sin(t));
    const squash = 1 - Math.max(0, -Math.sin(t)) * 0.25;
    j.m.root.position.set(j.x + Math.sin(hubCam.t * 0.4 + j.phase) * 1.2, j.fly ? 1.3 + Math.sin(t) * 0.3 : hop * 0.9, j.z);
    j.m.root.scale.set(j.s / Math.sqrt(squash), j.s * squash, j.s / Math.sqrt(squash));
    j.m.root.rotation.y = Math.sin(hubCam.t * 0.5 + j.phase) * 0.8;
  }
}

function updateBackdrop(dt) {
  hubCam.t += dt;
  updateDecor(dt);
  const M = player.model;
  M.root.position.set(0, 0, 0);
  M.root.rotation.set(0, 0.55 + Math.sin(hubCam.t * 0.4) * 0.12, 0);
  M.body.position.y = Math.sin(hubCam.t * 2.2) * 0.02;
  M.body.rotation.z = 0;
  M.gunMount.rotation.set(-0.55 + Math.sin(hubCam.t * 1.1) * 0.03, 1.15, 0.25);
  M.gunMount.position.set(0.05, 0.62, 0.3);
  M.head.rotation.x = Math.sin(hubCam.t * 0.7) * 0.05;
  M.feet[0].position.set(-0.15, 0.06, 0.06); M.feet[1].position.set(0.15, 0.06, 0.06);
  const a = Math.sin(hubCam.t * 0.15) * 0.15;
  camera.position.set(Math.sin(a) * 4.2 - 0.2, 1.05, Math.cos(a) * 4.2);
  camera.lookAt(1.45, 0.95, 0);
  updateWorld(dt, ORIGIN);
}

// ---------- Flow ----------
function goTitle() {
  G.state = 'title';
  ui.showHud(false);
  ui.showScreen('title');
  previewArea(save.lastArea || 0);
  setupBackdrop();
}

function goHub(tab) {
  G.state = 'hub';
  clearTimers();
  unlock();
  clearRunWorld();
  ui.showHud(false);
  previewArea(save.lastArea || 0);
  setupBackdrop();
  playMusic(5);
  ui.openHub({
    preview: i => previewArea(i),
    start: i => startRun(i),
    equip: () => setupBackdrop(),
    story: () => ui.playStory(STORY.intro, () => goHub()),
  }, tab);
  G.bot?.onHub();
}

function clearRunWorld() {
  ui.resetCombo();
  G.slowmo = 0;
  if (G.cine) { G.cine = null; ui.bossCard(null, false); }
  clearEnemies();
  clearCombat();
  clearFx();
  G.boss = null;
}

function startRun(areaIdx) {
  decor.visible = false;
  if (!save.slots[0]) save.slots[0] = 'pea';
  clearTimers();
  G.areaIdx = areaIdx;
  G.bounty = save.bristle.bounty;
  G.run = { mods: freshMods(), kills: 0, berries: 0, damage: 0, perks: [], start: G.time, wave: 0 };
  clearRunWorld();
  showWorld(getWorld(areaIdx, AREAS[areaIdx].id));
  // compile every shader the area needs now, not mid-fight on first use
  if (!G.skipRender) renderer.compile(scene, camera);
  player.setupRun(G.run.mods);
  ui.showScreen('none');
  ui.showHud(true);
  ui.refreshGunHud();
  ui.refreshPerkChips();
  G.state = 'playing';
  waveState.done = true; waveState.wave = 0; waveState.boss = false; waveState.queue = [];
  playMusic(AREAS[areaIdx].music);
  ui.banner(AREAS[areaIdx].name.toUpperCase(), AREAS[areaIdx].tag, 2600);
  lock();
  after(2.4, () => beginWave(1));
  ui.showControlsHint(!save.clearedAny);
  after(14, () => ui.showControlsHint(false));
  G.bot?.onRunStart();
}

function beginWave(n) {
  if (G.state !== 'playing' || !player.alive) return;
  G.run.wave = n;
  startWave(n);
  if (n === WAVES_PER_AREA) {
    ui.banner('<em>BOSS</em> WAVE', 'Something big is coming…', 2200);
    sfx.roar();
  } else {
    ui.banner(`WAVE ${n}`, n === 1 ? 'Pop those jellies!' : '', 1500);
    sfx.wave();
  }
  G.bot?.onWaveStart(n);
}

// Boss entrance: gameplay holds for a moment while the camera swings round to frame the
// boss under letterbox bars and a title card, then hands control back.
G.onBossSpawn = def => {
  sfx.roar();
  if (G.bot) { ui.banner(def.name.toUpperCase(), def.title, 2400); return; }
  G.cine = { t: 0, dur: 3.0, from: camera.position.clone() };
  ui.bossCard(def, true);
  after(0.5, () => shake(0.6));
};
const cineLook = new THREE.Vector3(), cineTo = new THREE.Vector3(), cineSide = new THREE.Vector3();
function updateCinematic(dt) {
  const c = G.cine, b = G.boss;
  c.t += dt;
  if (!b || c.t >= c.dur) {
    G.cine = null;
    ui.bossCard(null, false);
    player.camPos.copy(camera.position);   // ease back into the follow camera
    return;
  }
  const k = Math.min(1, c.t / 0.9), ease = k * k * (3 - 2 * k);
  // stand a little to the side of the line from Bristle to the boss, low and looking up
  cineSide.subVectors(b.pos, player.pos).setY(0);
  const d = cineSide.length() || 1;
  cineSide.divideScalar(d);
  cineTo.copy(player.pos).addScaledVector(cineSide, d * 0.35)
    .add(new THREE.Vector3(-cineSide.z, 0, cineSide.x).multiplyScalar(4.5)).setY(2.2 + c.t * 0.25);
  camera.position.lerpVectors(c.from, cineTo, ease);
  if (G.shake > 0) { const s = G.shake * 0.25; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; }
  cineLook.set(b.pos.x, b.pos.y + b.radius * 1.1, b.pos.z);
  camera.lookAt(cineLook);
}

G.onBossKilled = () => { if (!G.bot) ui.screenFlash(); };

G.onWaveCleared = n => {
  if (!player.alive) return;
  G.vacuum = true;
  after(1.6, () => { G.vacuum = false; });
  G.bot?.onWaveCleared(n);
  if (n >= WAVES_PER_AREA) {
    ui.banner('<em>VICTORY!</em>', AREAS[G.areaIdx].name + ' is safe', 2600);
    sfx.win();
    after(3.2, () => endRun(true));
    return;
  }
  ui.banner('WAVE CLEARED!', '', 1400);
  // small breather heal so a rough wave doesn't doom the whole run
  player.heal(player.maxHp * 0.1);
  if (n % 2 === 0 || n === WAVES_PER_AREA - 1) after(1.5, () => offerPerks(n));
  else after(2.4, () => beginWave(n + 1));
};

G.onDeath = () => {
  sfx.lose();
  ui.banner('KNOCKED OUT!', '', 2000);
  after(2.2, () => endRun(false));
};
G.onHurt = () => ui.hurtFlash();
G.onBerry = () => ui.bumpBerries();
G.onSwap = () => ui.refreshGunHud();

function rollPerks(n = 3) {
  // Perks that can't do anything any more (e.g. max stacks) are skipped.
  const pool = PERKS.filter(p => !p.max || G.run.perks.filter(x => x === p.id).length < p.max);
  const out = [];
  while (out.length < n && pool.length) {
    const total = pool.reduce((s, p) => s + RARITY_WEIGHT[p.rarity], 0);
    let r = Math.random() * total;
    let idx = 0;
    for (; idx < pool.length - 1; idx++) { r -= RARITY_WEIGHT[pool[idx].rarity]; if (r <= 0) break; }
    out.push(pool.splice(idx, 1)[0]);
  }
  return out;
}

function applyPerk(perk, n) {
  perk.apply(G.run.mods, player);
  G.run.perks.push(perk.id);
  player.refreshStats();
  ui.refreshPerkChips();
  ui.refreshGunHud();
  ui.showScreen('none');
  G.state = 'playing';
  lock();
  ui.banner(perk.icon + ' ' + perk.name.toUpperCase(), perk.desc, 1300);
  after(1.5, () => beginWave(n + 1));
}

function offerPerks(n) {
  if (G.state !== 'playing' || !player.alive) return;
  const choices = rollPerks();
  if (G.bot) { applyPerk(G.bot.choosePerk(choices), n); return; }
  G.state = 'perk';
  unlock();
  ui.showPerks(choices, perk => applyPerk(perk, n));
}

function endRun(win) {
  if (G.state === 'end') return;
  const run = G.run;
  const area = AREAS[G.areaIdx];
  const earned = Math.round(run.berries);
  save.berries += earned;
  const reached = win ? WAVES_PER_AREA : Math.max(1, run.wave);
  save.best[area.id] = Math.max(save.best[area.id] || 0, reached);
  let final = false;
  if (win) {
    final = G.areaIdx === AREAS.length - 1 && !save.cleared[area.id];
    save.cleared[area.id] = true;
    save.clearedAny = true;
    save.unlocked = Math.max(save.unlocked, Math.min(AREAS.length, G.areaIdx + 2));
    if (G.areaIdx + 1 < AREAS.length) save.lastArea = G.areaIdx + 1;
  }
  persist();
  G.state = 'end';
  unlock();
  ui.showHud(false);
  const data = { win, area, areaIdx: G.areaIdx, wave: reached, kills: run.kills, berries: earned, time: G.time - run.start, final };
  ui.showEnd(data, {
    hub: () => {
      if (final && !save.seenEnding) { save.seenEnding = true; persist(); ui.playStory(STORY.ending, () => goHub('battle')); }
      else goHub(win ? 'battle' : 'armory');
    },
    retry: () => startRun(G.areaIdx),
  });
  G.bot?.onRunEnd(data);
}

function bankAndQuit() {
  save.berries += Math.round(G.run.berries);
  save.best[AREAS[G.areaIdx].id] = Math.max(save.best[AREAS[G.areaIdx].id] || 0, G.run.wave);
  persist();
  goHub();
}

function pause() {
  if (G.state !== 'playing') return;
  G.state = 'paused';
  releaseTouch();
  // mouse players resume by re-capturing the pointer (onLockChange resumes); pads and touch resume directly
  ui.showPause({ resume: () => { if (input.device === 'kbm' && !G.debug && !input.locked) lock(); else resume(); }, quit: bankAndQuit });
}
function resume() {
  if (G.state !== 'paused') return;
  G.state = 'playing';
  ui.showScreen('none');
}
input.onLockChange = locked => {
  if (locked && G.state === 'paused') resume();
  else if (!locked && G.state === 'playing' && !G.debug && input.device === 'kbm') pause();
};
renderer.domElement.addEventListener('click', () => {
  initAudio();
  if (G.state === 'playing' && !aimReady()) lock();
});
// Losing focus (alt-tab) pauses the game.
document.addEventListener('visibilitychange', () => { if (document.hidden && !G.bot) pause(); });

document.getElementById('btn-play').onclick = () => {
  initAudio();
  sfx.click();
  if (!save.seenIntro) {
    save.seenIntro = true; persist();
    ui.playStory(STORY.intro, () => goHub('battle'));
  } else goHub('battle');
};

// ---------- Simulation ----------
const focus = new THREE.Vector3();
function step(dt) {
  G.time += dt;
  G.windTime.value += dt;
  let gdt = dt;
  if (G.hitStop > 0) { G.hitStop -= dt; gdt = dt * 0.15; }
  // boss-kill slow motion: starts at 20% speed and eases back to normal
  if (G.slowmo > 0) { G.slowmo -= dt; const k = 1 - Math.max(0, G.slowmo) / G.slowmoMax; gdt *= 0.2 + 0.8 * k * k; }
  G.dt = gdt;

  if (G.state === 'playing') {
    G.bot?.update(gdt);
    if (G.cine) {
      updateEnemies(gdt); updateTimers(gdt); updateFx(gdt); updateWorld(gdt, player.pos);
      updateCinematic(gdt);
      G.shake = Math.max(0, G.shake - dt * 2.5);
      return;
    }
    player.update(gdt);
    updateWaves(gdt);
    updateEnemies(gdt);
    updateCombat(gdt);
    updateTimers(gdt);
    updateFx(gdt);
    focus.copy(player.pos);
    updateWorld(gdt, focus);
  } else if (G.state === 'end') {
    updateFx(dt);
    G.bot?.update(dt);
  } else if (G.state === 'title' || G.state === 'hub') {
    updateBackdrop(dt);
    updateFx(dt);
    G.bot?.update(dt);
  }
  G.shake = Math.max(0, G.shake - dt * 2.5);
}

// ---------- Adaptive resolution ----------
// Watches real frame times while playing. Sustained slow frames (< ~50 fps) step the render
// scale down; a long stretch of fast frames steps it back up. Changes are spaced out so it
// settles instead of oscillating.
const adapt = { t: 0, n: 0, sum: 0, slow: 0, calm: 0, hold: 0 };
function adaptResolution(dt) {
  if (G.bot || G.state !== 'playing' || document.hidden) { adapt.n = adapt.sum = 0; adapt.t = 0; return; }
  adapt.hold -= dt;
  adapt.t += dt; adapt.sum += dt; adapt.n++;
  if (adapt.t < 1) return;
  const avg = adapt.sum / adapt.n;
  adapt.t = adapt.sum = adapt.n = 0;
  if (avg > 0.0205) { adapt.slow++; adapt.calm = 0; } else if (avg < 0.0175) { adapt.calm++; adapt.slow = 0; } else { adapt.slow = adapt.calm = 0; }
  if (adapt.slow >= 2 && renderScale.cur <= renderScale.min && post.bloom.enabled) {
    post.bloom.enabled = false; adapt.slow = 0; adapt.hold = 12;   // last resort: drop the glow
  } else if (adapt.slow >= 2 && renderScale.cur > renderScale.min) {
    setRenderScale(renderScale.cur * 0.85); adapt.slow = 0; adapt.hold = 12;
  } else if (adapt.calm >= 8 && adapt.hold <= 0 && renderScale.cur < renderScale.max) {
    setRenderScale(renderScale.cur * 1.1); adapt.calm = 0; adapt.hold = 4;
  }
}

// ---------- Main loop ----------
let last = performance.now();
let unlockedFor = 0;
let prevFrame = performance.now();
let overlayDt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (G.capture) { last = now; return; }   // capture mode: frames advance only via __game.advance()
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  pollInput(dt, save.settings.sens);
  adaptResolution(Math.min(0.1, (now - prevFrame) / 1000));
  prevFrame = now;
  if (document.body.dataset.state !== G.state) document.body.dataset.state = G.state;
  if (G.state === 'playing') {
    if (action('pause')) { if (input.locked) exitLock(); else pause(); }
    // If the mouse isn't captured (lock refused or lost), pause instead of running blind.
    unlockedFor = aimReady() || G.debug ? 0 : unlockedFor + dt;
    if (unlockedFor > 0.5) { unlockedFor = 0; pause(); }
  } else if (G.state === 'paused' && input.device !== 'kbm' && action('pause')) {
    resume();
  } else if (!G.bot) updateNav();
  // a pad press may not count as a user gesture everywhere; keep nudging the audio context awake
  if (input.device === 'pad' && input.actions.size && !G.bot) initAudio();

  const t0 = performance.now();
  if (G.botSpeed) {
    // Fast-forward: several fixed steps per rendered frame.
    for (let i = 0; i < G.botSpeed; i++) { step(1 / 60); endFrame(); }
    overlayDt = 1 / 60;
  } else {
    step(dt);
    overlayDt = G.state === 'playing' ? G.dt : 0;
  }
  const t1 = performance.now();
  if (G.state === 'playing') ui.updateHud();
  if (!G.skipRender) renderFrame(G.botSpeed ? 1 / 60 : dt);
  drawOverlay(overlayDt);
  G.perf.record(t1 - t0, performance.now() - t1);
  endFrame();
}

// Rolling frame-time stats (used by the adaptive resolution and the perf test).
G.perf = {
  sim: 0, render: 0, n: 0,
  record(sim, render) { this.sim += sim; this.render += render; this.n++; G.onPerf?.(sim, render); },
  take() { const r = { sim: this.sim / Math.max(1, this.n), render: this.render / Math.max(1, this.n), frames: this.n }; this.sim = this.render = this.n = 0; return r; },
};

// ---------- Visual effects setting ----------
// Phones keep the colour grade but skip bloom (fill rate); the setting turns it all off.
const isPhone = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
function applyFx() { setEffects(save.settings.fx !== false, { bloomOn: save.settings.fx !== false && !isPhone }); }
G.onSettings = applyFx;
applyFx();

// ---------- Boot ----------
async function boot() {
  try { await document.fonts.load('40px "Lilita One"'); } catch { /* font optional */ }
  ui.renderGunIcons();
  goTitle();
  document.getElementById('loading').classList.add('hidden');
  if (params.has('bot')) {
    const { createBot } = await import('./bot.js');
    G.bot = createBot(params.get('bot') || 'good', { startRun, goHub });
    G.botSpeed = Math.max(1, +(params.get('speed') || 1));
    G.skipRender = params.has('norender');
    setMuted(true);
    goHub('battle');
  }
  requestAnimationFrame(frame);
  // Pre-build unlocked areas in idle time so switching is instant.
  setTimeout(() => AREAS.forEach((a, i) => i < save.unlocked && getWorld(i, a.id)), 500);
}
boot();

// Capture mode (?capture): the page stops advancing by itself and a recorder steps it frame by frame,
// so footage is perfectly smooth regardless of how long each screenshot takes.
// G.camHook(camera, dt) can replace the camera for cinematic shots.
G.capture = params.has('capture');
function advance(n = 1, dt = 1 / 30) {
  for (let i = 0; i < n; i++) {
    step(dt);
    if (G.camHook && G.state === 'playing') G.camHook(camera, G.dt);
    if (G.state === 'playing') ui.updateHud();
    endFrame();
  }
  renderFrame(dt);
  drawOverlay(G.state === 'playing' ? G.dt : 0);
}

// Debug / test hooks
window.__game = { G, save, startRun, goHub, input, player, persist, beginWave, offerPerks, endRun, renderer, enemies: enemiesMod, combat: combatMod, ui, advance, camera, scene, THREE };
