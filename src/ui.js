// DOM UI: HUD, hub (armory / bristle / battle / settings), perk cards, pause, end screens.
import { THREE, G, renderer, fmt, view } from './core.js';
import { AREAS, GUNS, GUN_ORDER, GUN_UPGRADES, gunUpgradeCost, BRISTLE_UPGRADES, bristleCost, PERKS, WAVES_PER_AREA, STORY } from './data.js';
import { save, persist, resetSave } from './save.js';
import { makeGun } from './models.js';
import { sfx, applyVolumes } from './audio.js';
import { hurtPulse } from './post.js';
import { quality, SETTINGS } from './quality.js';
import { waveProgress, waveState } from './waves.js';

const $ = id => document.getElementById(id);
const berryIcon = '<span class="berry-dot"></span>';
export const icons = {};

// ---------- Gun icons (rendered once from the real 3D models) ----------
export function renderGunIcons() {
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0x887766, 2.2));
  const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(2, 3, 4); sc.add(d);
  const cam = new THREE.PerspectiveCamera(30, 2, 0.1, 20);
  const W = 256, H = 128;
  const c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
  const ctx = c2.getContext('2d');
  const prevClear = renderer.getClearAlpha();
  const prevColor = renderer.getClearColor(new THREE.Color());
  renderer.setClearColor(0x000000, 0);
  const dpr = renderer.getPixelRatio();
  const cw = W / dpr, ch = H / dpr;
  for (const id of GUN_ORDER) {
    const g = makeGun(id, GUNS[id]);
    g.traverse(o => { o.castShadow = false; });
    g.rotation.y = -Math.PI / 2;
    g.rotation.z = 0.12;
    sc.add(g);
    const box = new THREE.Box3().setFromObject(g);
    const ctr = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    g.position.sub(ctr);
    const dist = Math.max(size.x / 2 / Math.tan((30 * Math.PI) / 360) / 2, size.y / 2 / Math.tan((30 * Math.PI) / 360)) * 1.25;
    cam.position.set(0.3, 0.25, dist);
    cam.lookAt(0, 0, 0);
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, cw, ch);
    renderer.setViewport(0, 0, cw, ch);
    renderer.clear();
    renderer.render(sc, cam);
    const canvas = renderer.domElement;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(canvas, 0, canvas.height - H, W, H, 0, 0, W, H);
    icons[id] = c2.toDataURL();
    sc.remove(g);
  }
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, view.w, view.h);
  renderer.setClearColor(prevColor, prevClear);
}

// ---------- Screens ----------
export function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + name));
}
export function showHud(on) { $('hud').classList.toggle('hidden', !on); if (!on) $('lowhp').classList.remove('on'); }
export function showControlsHint(on) { $('controls-hint').style.opacity = on ? 0.85 : 0; }

let bannerTimer = null;
export function banner(main, sub = '', ms = 2200) {
  const b = $('banner');
  b.querySelector('.b-main').innerHTML = main;
  b.querySelector('.b-sub').textContent = sub;
  b.classList.remove('show');
  void b.offsetWidth;
  b.style.animationDuration = ms + 'ms';
  b.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => b.classList.remove('show'), ms);
}

// Cinematic boss introduction: letterbox bars + name card, HUD tucked away.
export function bossCard(def, on) {
  document.body.classList.toggle('cine', on);
  if (def) {
    $('boss-card-name').textContent = def.name;
    $('boss-card-title').textContent = def.title || '';
  }
}

export function screenFlash() {
  const f = $('white-flash');
  f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
}

export function hurtFlash() {
  const f = $('hurt-flash');
  f.classList.add('on');
  hurtPulse(1);
  requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on')));
}

// ---------- HUD ----------
const cache = {};
function set(id, prop, val) {
  const k = id + prop;
  if (cache[k] === val) return;
  cache[k] = val;
  const el = $(id);
  if (prop === 'text') el.textContent = val;
  else if (prop === 'html') el.innerHTML = val;
  else el.style[prop] = val;
}

export function refreshPerkChips() {
  const counts = {};
  for (const id of G.run.perks) counts[id] = (counts[id] || 0) + 1;
  $('perk-chips').innerHTML = Object.entries(counts).map(([id, n]) => {
    const p = PERKS.find(x => x.id === id);
    return `<div class="chip ${p.rarity}" title="${p.name}: ${p.desc}">${p.icon}${n > 1 ? `<small>x${n}</small>` : ''}</div>`;
  }).join('');
}

export function refreshGunHud() {
  const P = G.player;
  const g = P.gun;
  if (!g) return;
  $('gun-icon').src = icons[g.id] || '';
  set('gun-name', 'text', g.stats.name);
  $('gun-slots').innerHTML = P.guns.map((x, i) => `<span class="slot ${i === P.active ? 'on' : ''}">${i + 1} · ${GUNS[x.id].name}</span>`).join('');
}

let nextBeat = 0;

// ---------- Pop combo ----------
// Kills within 2.2s of each other build a streak; the counter bounces and heats up.
const combo = { n: 0, t: 0, best: 0 };
const COMBO_COLORS = [[5, '#ffffff'], [15, '#ffd23f'], [30, '#ff9f43'], [60, '#ff5a5f'], [1e9, '#c77dff']];
G.onKill = () => {
  combo.n++; combo.t = 2.2;
  if (combo.n < 3) return;
  const el = $('combo');
  el.classList.add('show');
  $('combo-n').textContent = combo.n;
  $('combo-n').style.color = COMBO_COLORS.find(([k]) => combo.n < k)[1];
  el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
};
function updateCombo(dt) {
  if (combo.t <= 0) return;
  combo.t -= dt;
  $('combo-fill').style.transform = `scaleX(${Math.max(0, combo.t / 2.2)})`;
  if (combo.t <= 0) {
    if (combo.n >= 12) banner(`${combo.n} POP COMBO!`, combo.n >= 40 ? 'Unstoppable!' : combo.n >= 25 ? 'Jelly carnage!' : 'Nice popping!', 1300);
    combo.n = 0;
    $('combo').classList.remove('show');
  }
}
export function resetCombo() { combo.n = 0; combo.t = 0; $('combo').classList.remove('show'); }
export function updateHud() {
  const P = G.player, run = G.run;
  if (!P || !run) return;
  updateCombo(G.dt || 0.016);
  set('hp-fill', 'width', Math.max(0, (P.hp / P.maxHp) * 100).toFixed(1) + '%');
  set('hp-text', 'text', `${Math.ceil(P.hp)} / ${Math.round(P.maxHp)}`);
  // low health: pulsing vignette + heartbeat that quickens as health drops
  const frac = P.hp / P.maxHp, low = P.alive && frac < 0.3;
  $('lowhp').classList.toggle('on', low);
  if (low && G.time >= nextBeat) {
    const urgency = 1 - frac / 0.3;
    sfx.heartbeat(1 + urgency * 0.25);
    nextBeat = G.time + 0.95 - urgency * 0.4;
    $('lowhp').style.animationDuration = (0.95 - urgency * 0.4) + 's';
  }
  set('roll-fill', 'width', (Math.max(0, 1 - P.rollCd / P.rollCdMax) * 100).toFixed(0) + '%');
  $('shield-ico').classList.toggle('hidden', !(run.mods.shield && P.shieldT <= 0));
  set('area-name', 'text', AREAS[G.areaIdx].name);
  set('wave-text', 'text', waveState.boss ? 'BOSS WAVE' : `WAVE ${waveState.wave} / ${WAVES_PER_AREA}`);
  set('wave-fill', 'width', (Math.max(0, Math.min(1, waveProgress())) * 100).toFixed(1) + '%');
  set('berry-count', 'text', fmt(run.berries));
  set('kill-count', 'text', `${fmt(run.kills)} popped`);
  const g = P.gun;
  if (g) {
    set('ammo', 'text', g.reloading > 0 ? '—' : String(g.ammo));
    set('ammo-max', 'text', '/ ' + g.stats.mag);
    $('ammo').parentElement.classList.toggle('low', g.ammo <= Math.ceil(g.stats.mag * 0.25));
    set('reload-fill', 'width', g.reloading > 0 ? ((1 - g.reloading / g.stats.reload) * 100).toFixed(0) + '%' : '0%');
  }
  $('crosshair').classList.toggle('hit', !!P.aimTarget);
  const boss = G.boss;
  $('boss-bar').classList.toggle('hidden', !boss || !boss.active);
  if (boss) {
    set('boss-name', 'text', boss.def.name);
    set('boss-fill', 'width', Math.max(0, (boss.hp / boss.maxHp) * 100).toFixed(1) + '%');
  }
}

export function bumpBerries() {
  const el = $('berry-count').parentElement;
  el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
}

// ---------- Story ----------
export function playStory(lines, done) {
  showScreen('story');
  const box = $('story-lines');
  box.innerHTML = lines.map(l => `<p>${l}</p>`).join('');
  const ps = [...box.children];
  ps.forEach((p, i) => setTimeout(() => p.classList.add('in'), 300 + i * 900));
  $('btn-story').onclick = () => { sfx.click(); done(); };
}

// ---------- Hub ----------
let hubTab = 'battle';
let hubHandlers = {};
export function openHub(handlers, tab) {
  hubHandlers = handlers;
  if (tab) hubTab = tab;
  showScreen('hub');
  renderHub();
}
document.querySelectorAll('.hub-tabs button').forEach(b => {
  b.addEventListener('click', () => { sfx.click(); hubTab = b.dataset.tab; renderHub(); });
});

function costHtml(n) { return `<span class="cost">${berryIcon}${fmt(n)}</span>`; }
function pips(lv, max) { return `<div class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div>`; }

export function renderHub() {
  $('hub-berries').textContent = fmt(save.berries);
  document.querySelectorAll('.hub-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === hubTab));
  // nudge: flag the Armory tab when a new gun is affordable
  const canBuy = GUN_ORDER.some(id => !save.owned[id] && GUNS[id].price <= save.berries);
  document.querySelector('.hub-tabs [data-tab="armory"]').classList.toggle('notify', canBuy && hubTab !== 'armory');
  const panel = $('hub-panel');
  const scroll = panel.scrollTop;
  if (hubTab === 'battle') panel.innerHTML = battleHtml();
  else if (hubTab === 'armory') panel.innerHTML = armoryHtml();
  else if (hubTab === 'bristle') panel.innerHTML = bristleHtml();
  else panel.innerHTML = `<h3>Settings</h3><p class="lead">Tweak how things feel.</p>${settingsHtml()}
    <div style="margin-top:22px"><button class="btn ghost small" data-act="story">Replay intro</button>
    <button class="btn ghost small" data-act="reset">Reset save</button></div>`;
  panel.scrollTop = scroll;
  bindPanel(panel);
}

const AREA_COLORS = ['#7bd35a', '#f4a261', '#4cc9f0', '#c68b59', '#9b5de5'];
function battleHtml() {
  const sel = save.lastArea;
  return `<h3>Pick an area</h3><p class="lead">Clear 10 waves and beat the boss to unlock the next area.</p>` +
    AREAS.map((a, i) => {
      const locked = i >= save.unlocked;
      const best = save.best[a.id];
      const badge = locked ? '<span class="badge">🔒 Locked</span>' : save.cleared[a.id] ? '<span class="badge cleared">★ Cleared</span>' : best ? `<span class="badge">Best: wave ${best}</span>` : '<span class="badge">New!</span>';
      return `<div class="card area-card ${locked ? 'locked' : ''} ${i === sel && !locked ? 'selected' : ''}" data-area="${i}">
        <div class="area-num" style="background:${AREA_COLORS[i]}">${i + 1}</div>
        <div class="meta"><div class="name">${a.name}</div><div class="tag">${locked ? 'Clear the previous area first.' : a.tag}</div></div>${badge}</div>`;
    }).join('') +
    `<div class="start-row"><button class="btn big" data-act="start" data-default>GO! <span data-for="pad"><span class="pad-glyph">☰</span></span></button></div>`;
}

function statLine(id) {
  const g = GUNS[id], up = save.owned[id] || { dmg: 0, rate: 0, mag: 0, reload: 0 };
  const dmg = g.dmg * (1 + GUN_UPGRADES.dmg.per * up.dmg);
  const rate = g.rate * (1 + GUN_UPGRADES.rate.per * up.rate);
  const mag = Math.round(g.mag * (1 + GUN_UPGRADES.mag.per * up.mag));
  const rel = g.reload / (1 + GUN_UPGRADES.reload.per * up.reload);
  return `DMG ${fmt(dmg)}${g.pellets > 1 ? '×' + g.pellets : ''} · RATE ${rate.toFixed(1)}/s · MAG ${mag} · RELOAD ${rel.toFixed(2)}s`;
}

function armoryHtml() {
  return `<h3>Armory</h3><p class="lead">Buy guns, upgrade them, and pick two to carry. Swap between them in battle.</p>` +
    GUN_ORDER.map(id => {
      const g = GUNS[id];
      const owned = !!save.owned[id];
      const up = save.owned[id];
      let acts;
      if (!owned) acts = `<button class="btn small ${save.berries >= g.price ? 'green pulse' : ''}" data-act="buy" data-gun="${id}" ${save.berries < g.price ? 'disabled' : ''}>Buy ${costHtml(g.price)}</button>`;
      else acts = [0, 1].map(s => `<button class="btn small ${save.slots[s] === id ? 'on' : 'blue'}" data-act="slot" data-gun="${id}" data-slot="${s}">Slot ${s + 1}</button>`).join('');
      const ups = owned ? `<div class="upgrades">${Object.entries(GUN_UPGRADES).map(([k, u]) => {
        const lv = up[k];
        const maxed = lv >= u.max;
        const c = gunUpgradeCost(id, k, lv);
        return `<div class="upg"><div><div class="label">${u.name}</div>${pips(lv, u.max)}</div>
          <button class="btn small green" data-act="up" data-gun="${id}" data-stat="${k}" ${maxed || save.berries < c ? 'disabled' : ''}>${maxed ? 'MAX' : costHtml(c)}</button></div>`;
      }).join('')}</div>` : '';
      return `<div class="card gun-card ${owned ? '' : 'locked-ish'}"><div class="top"><img src="${icons[id] || ''}" alt="">
        <div><div class="gname">${g.name}</div><div class="gdesc">${g.desc}</div><div class="gstats">${statLine(id)}</div>${!owned && save.berries < g.price ? `<div class="save-goal"><div class="bar"><div style="width:${(100 * save.berries / g.price).toFixed(0)}%"></div></div><span>${fmt(g.price - save.berries)} to go</span></div>` : ''}</div>
        <div class="acts">${acts}</div></div>${ups}</div>`;
    }).join('');
}

function bristleHtml() {
  return `<h3>Bristle</h3><p class="lead">Permanent upgrades for one grumpy hedgehog.</p>` +
    Object.entries(BRISTLE_UPGRADES).map(([k, u]) => {
      const lv = save.bristle[k];
      const maxed = lv >= u.max;
      const c = bristleCost(k, lv);
      return `<div class="card upg" style="padding:10px 12px"><div style="display:flex;gap:12px;align-items:center">
        <div style="font-size:30px">${u.icon}</div><div><div class="label" style="font-size:20px">${u.name}</div>
        <div style="font-weight:800;opacity:.7;font-size:13px">${u.desc}</div>${pips(lv, u.max)}</div></div>
        <button class="btn small green" data-act="bup" data-stat="${k}" ${maxed || save.berries < c ? 'disabled' : ''}>${maxed ? 'MAX' : costHtml(c)}</button></div>`;
    }).join('');
}

export function settingsHtml() {
  const s = save.settings;
  return `<label class="setting">Mouse sensitivity <input type="range" min="0.2" max="2.5" step="0.05" value="${s.sens}" data-set="sens"></label>
    <label class="setting">Sound effects <input type="range" min="0" max="1" step="0.05" value="${s.sfx}" data-set="sfx"></label>
    <label class="setting">Music <input type="range" min="0" max="1" step="0.05" value="${s.music}" data-set="music"></label>
    <label class="setting">Screen shake <input type="checkbox" ${s.shake ? 'checked' : ''} data-set="shake"></label>
    <label class="setting">Glow effects <input type="checkbox" ${s.fx !== false ? 'checked' : ''} data-set="fx"></label>
    <div class="setting">Graphics quality <button class="btn small cycle" data-cycle="quality">${qualityLabel()}</button></div>
    <label class="setting">Show FPS <input type="checkbox" ${s.fps ? 'checked' : ''} data-set="fps"></label>`;
}
const QUALITY_NAMES = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };
function qualityLabel() {
  const q = save.settings.quality || 'auto';
  return q === 'auto' ? `Auto (${quality.t.name})` : QUALITY_NAMES[q];
}
export function bindSettings(root) {
  root.querySelectorAll('[data-set]').forEach(inp => {
    inp.addEventListener('input', () => {
      const k = inp.dataset.set;
      save.settings[k] = inp.type === 'checkbox' ? inp.checked : parseFloat(inp.value);
      applyVolumes();
      G.onSettings?.();
      persist();
    });
  });
  root.querySelectorAll('[data-cycle="quality"]').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = SETTINGS.indexOf(save.settings.quality || 'auto');
      save.settings.quality = SETTINGS[(i + 1) % SETTINGS.length];
      G.onSettings?.();
      persist();
      sfx.click();
      btn.textContent = qualityLabel();
    });
  });
}

function bindPanel(panel) {
  bindSettings(panel);
  panel.querySelectorAll('[data-area]').forEach(el => el.addEventListener('click', () => {
    const i = +el.dataset.area;
    if (i >= save.unlocked) { sfx.deny(); return; }
    sfx.click();
    save.lastArea = i; persist();
    hubHandlers.preview?.(i);
    renderHub();
  }));
  panel.querySelectorAll('[data-act]').forEach(el => el.addEventListener('click', e => {
    e.stopPropagation();
    const act = el.dataset.act, id = el.dataset.gun;
    if (act === 'start') { sfx.click(); hubHandlers.start?.(save.lastArea); return; }
    if (act === 'story') { hubHandlers.story?.(); return; }
    if (act === 'reset') {
      // two-step instead of confirm(), which a gamepad can't answer
      if (el.dataset.armed) { resetSave(); hubHandlers.preview?.(0); renderHub(); }
      else { el.dataset.armed = '1'; el.textContent = 'Really reset? Press again'; sfx.deny(); }
      return;
    }
    if (act === 'buy') {
      const price = GUNS[id].price;
      if (save.berries < price) return sfx.deny();
      save.berries -= price;
      save.owned[id] = { dmg: 0, rate: 0, mag: 0, reload: 0 };
      if (!save.slots[1]) save.slots[1] = id; else save.slots[0] = id;
      sfx.buy();
      hubHandlers.equip?.();
    } else if (act === 'slot') {
      const s = +el.dataset.slot;
      const other = save.slots[1 - s];
      if (save.slots[s] === id) {
        // unequip slot 2 only (slot 1 must always hold a gun)
        if (s === 1) save.slots[1] = null; else return sfx.deny();
      } else {
        if (other === id) save.slots[1 - s] = save.slots[s];
        save.slots[s] = id;
      }
      if (!save.slots[0]) { save.slots[0] = save.slots[1]; save.slots[1] = null; }
      sfx.click();
      hubHandlers.equip?.();
    } else if (act === 'up') {
      const k = el.dataset.stat;
      const c = gunUpgradeCost(id, k, save.owned[id][k]);
      if (save.berries < c) return sfx.deny();
      save.berries -= c; save.owned[id][k]++;
      sfx.buy();
    } else if (act === 'bup') {
      const k = el.dataset.stat;
      const c = bristleCost(k, save.bristle[k]);
      if (save.berries < c) return sfx.deny();
      save.berries -= c; save.bristle[k]++;
      sfx.buy();
    }
    persist();
    renderHub();
  }));
}

// ---------- Perks ----------
export function showPerks(choices, onPick) {
  showScreen('perk');
  const box = $('perk-cards');
  box.innerHTML = choices.map((p, i) => `<div class="perk ${p.rarity}" data-i="${i}">
    <div class="rar">${p.rarity}</div><div class="ico">${p.icon}</div><div class="pname">${p.name}</div><div class="pdesc">${p.desc}</div><div class="key">${i + 1}</div></div>`).join('');
  const cards = [...box.children];
  cards.forEach((c, i) => setTimeout(() => { c.classList.add('in'); sfx.card(); }, 150 + i * 180));
  let picked = false;
  const pick = i => {
    if (picked || !choices[i]) return;
    picked = true;
    removeEventListener('keydown', onKey);
    sfx.perk();
    onPick(choices[i]);
  };
  const onKey = e => { if (['Digit1', 'Digit2', 'Digit3'].includes(e.code)) pick(+e.code.slice(5) - 1); };
  addEventListener('keydown', onKey);
  cards.forEach((c, i) => c.addEventListener('click', () => pick(i)));
}

// ---------- End ----------
export function showEnd({ win, area, wave, kills, berries, time, final }, handlers) {
  showScreen('end');
  $('end-title').textContent = win ? (final ? 'Garden Saved!' : 'Area Cleared!') : 'Knocked Out!';
  $('end-sub').textContent = win ? `${area.name} is jelly-free.${final ? '' : ' A new area is open!'}` : `The jellies got you on wave ${wave} of ${area.name}.`;
  const mins = Math.floor(time / 60), secs = Math.floor(time % 60);
  $('end-stats').innerHTML = `
    <div><b>${fmt(berries)}</b><span>berries banked</span></div>
    <div><b>${fmt(kills)}</b><span>jellies popped</span></div>
    <div><b>${wave}/${WAVES_PER_AREA}</b><span>waves</span></div>
    <div><b>${mins}:${String(secs).padStart(2, '0')}</b><span>time</span></div>`;
  $('btn-end-continue').onclick = () => { sfx.click(); handlers.hub(); };
  $('btn-end-retry').onclick = () => { sfx.click(); handlers.retry(); };
}

export function showPause(handlers) {
  showScreen('pause');
  const ps = $('pause-settings');
  ps.innerHTML = settingsHtml();
  bindSettings(ps);
  $('btn-resume').onclick = () => { sfx.click(); handlers.resume(); };
  $('btn-quit').onclick = () => { sfx.click(); handlers.quit(); };
}

