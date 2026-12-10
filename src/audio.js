// Audio engine. Every sound and music track is an ElevenLabs-generated file listed in
// audio-manifest.js (regenerate with `npm run gen-audio`). This module decodes them,
// trims leading silence, normalises levels, and mixes them with variation and voice limits.
import { save } from './save.js';
import { SFX, MUSIC, MUSIC_BY_INDEX, sfxFile, musicFile } from './audio-manifest.js';

let ctx = null, master = null, sfxBus = null, musicBus = null;
let muted = false;
const BASE = import.meta.env.BASE_URL;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 1;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 4;
  comp.attack.value = 0.003; comp.release.value = 0.2;
  master.connect(comp).connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.connect(master);
  applyVolumes();
  loadAllSfx();
  if (wantedMusic) startMusic(wantedMusic);
}

export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 1; }

export function applyVolumes() {
  if (!ctx) return;
  sfxBus.gain.value = save.settings.sfx * 0.9;
  musicBus.gain.cancelScheduledValues(0);
  musicBus.gain.value = save.settings.music * 0.45;
}

// ---------- loading ----------
const buffers = new Map();   // url -> Promise<AudioBuffer|null>
function load(url, { trim = true, peak = 0.9 } = {}) {
  if (!buffers.has(url)) {
    buffers.set(url, fetch(BASE + url)
      .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(data => ctx.decodeAudioData(data))
      .then(buf => tidy(buf, trim, peak))
      .catch(e => { console.warn('audio: could not load', url, e.message); return null; }));
  }
  return buffers.get(url);
}

// Trim generated silence off the front and level-match: sound effects are normalised by
// the loudness of their active part (capped by peak) so variants of one sound match and
// the manifest's vol values decide the mix. Near-silent takes are rejected.
const SFX_RMS = 0.16;
function tidy(buf, trim, peak) {
  const n = buf.length, chans = buf.numberOfChannels;
  let max = 0, start = n, end = 0;
  for (let c = 0; c < chans; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) {
      const a = Math.abs(d[i]);
      if (a > max) max = a;
      if (a > 0.02) { if (i < start) start = i; if (i > end) end = i; }
    }
  }
  if (max < 0.1) return null;          // a dud generation
  if (!trim) start = 0;
  start = Math.max(0, start - Math.floor(buf.sampleRate * 0.004));
  let gain = peak / max;
  if (trim) {
    let sum = 0, cnt = 0;
    const d = buf.getChannelData(0);
    for (let i = start; i <= end; i++) { sum += d[i] * d[i]; cnt++; }
    const rms = Math.sqrt(sum / Math.max(1, cnt));
    gain = Math.min(gain, SFX_RMS / Math.max(rms, 1e-4));
  }
  if (start === 0 && Math.abs(gain - 1) < 0.05) return buf;
  const out = ctx.createBuffer(chans, n - start, buf.sampleRate);
  for (let c = 0; c < chans; c++) {
    const src = buf.getChannelData(c), dst = out.getChannelData(c);
    for (let i = start; i < n; i++) dst[i - start] = src[i] * gain;
  }
  return out;
}

const sfxBufs = {};          // name -> AudioBuffer[]
function loadAllSfx() {
  for (const [name, s] of Object.entries(SFX)) {
    sfxBufs[name] = [];
    for (let i = 0; i < s.variants; i++) {
      load(sfxFile(name, i)).then(b => { if (b) sfxBufs[name].push(b); });
    }
  }
}

// ---------- playback ----------
const lastPlayed = new Map();
const active = new Map();    // name -> [{src, gain}]
const lastVariant = new Map();

function play(name, { vol = 1, rate = 1, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const s = SFX[name], list = sfxBufs[name];
  if (!s || !list || !list.length) return;
  const now = performance.now();
  if (s.throttle && now - (lastPlayed.get(name) || 0) < s.throttle) return;
  lastPlayed.set(name, now);

  // pick a variant, avoiding an immediate repeat
  let vi = Math.floor(Math.random() * list.length);
  if (list.length > 1 && vi === lastVariant.get(name)) vi = (vi + 1) % list.length;
  lastVariant.set(name, vi);

  const voices = active.get(name) || [];
  active.set(name, voices);
  while (voices.length >= (s.voices || 4)) {
    const old = voices.shift();
    try { old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.01); old.src.stop(ctx.currentTime + 0.05); } catch { /* ended */ }
  }

  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = list[vi];
  const [p0, p1] = s.pitch || [1, 1];
  src.playbackRate.value = rate * (p0 + Math.random() * (p1 - p0));
  const g = ctx.createGain();
  g.gain.value = s.vol * vol;
  src.connect(g).connect(sfxBus);
  src.start(t);
  if (s.cut) {
    const end = t + s.cut / src.playbackRate.value;
    g.gain.setValueAtTime(s.vol * vol, Math.max(t, end - 0.06));
    g.gain.linearRampToValueAtTime(0, end);
    src.stop(end + 0.01);
  }
  const v = { src, gain: g };
  voices.push(v);
  src.onended = () => { const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); };
}

const SHOT = { pea: 'shoot_pea', needle: 'shoot_needle', acorn: 'shoot_acorn', pinecone: 'shoot_pinecone', dew: 'shoot_dew', zap: 'shoot_zap', honey: 'shoot_honey', thorn: 'shoot_thorn', nova: 'shoot_nova' };

export const sfx = {
  shoot(kind) { play(SHOT[kind] || 'shoot_pea'); },
  enemyShoot() { play('enemy_shoot'); },
  hit() { play('hit'); },
  crit() { play('crit'); },
  pop(big) { play(big ? 'pop_big' : 'pop'); },
  boom() { play('boom'); },
  berry() { play('berry'); },
  heart() { play('heart'); },
  heartbeat(rate = 1) { play('lowhp', { rate }); },
  hurt() { play('hurt'); },
  block() { play('block'); },
  roll() { play('roll'); },
  reload() { play('reload'); },
  reloaded() { play('reloaded'); },
  click() { play('click'); },
  buy() { play('buy'); },
  deny() { play('deny'); },
  wave() { play('wave'); },
  perk() { play('perk'); },
  card() { play('card'); },
  roar() { play('roar'); },
  slam() { play('slam'); },
  fuse() { play('fuse'); },
  win() { duck(4); play('win'); },
  lose() { duck(4); play('lose'); },
};

// ---------- music: looped with a crossfade, one track at a time ----------
const XFADE = 2.5;
let wantedMusic = null;   // track name
let music = null;         // { name, gain, nodes, timer }

// playMusic(areaMusicIndex | 'boss' | 'hub')
export function playMusic(which) {
  const name = typeof which === 'number' ? MUSIC_BY_INDEX[which] : which;
  if (!MUSIC[name] || wantedMusic === name) return;
  wantedMusic = name;
  if (ctx) startMusic(name);
}

async function startMusic(name) {
  const buf = await load(musicFile(name), { trim: false, peak: 0.85 });
  if (!buf || wantedMusic !== name || (music && music.name === name)) return;
  fadeOutCurrent(1.2);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, ctx.currentTime);
  g.gain.linearRampToValueAtTime(MUSIC[name].vol, ctx.currentTime + 1.2);
  g.connect(musicBus);
  const m = { name, gain: g, nodes: [], next: ctx.currentTime + 0.05, timer: 0 };
  music = m;
  const schedule = () => {
    if (music !== m) return;
    // queue the next copy so it overlaps the previous one's tail by XFADE seconds
    while (m.next < ctx.currentTime + 4) {
      const src = ctx.createBufferSource(); src.buffer = buf;
      const env = ctx.createGain();
      const t = m.next, len = buf.duration;
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(1, t + XFADE);
      env.gain.setValueAtTime(1, t + len - XFADE);
      env.gain.linearRampToValueAtTime(0, t + len);
      src.connect(env).connect(g);
      src.start(t); src.stop(t + len + 0.05);
      m.nodes.push(src);
      src.onended = () => { const i = m.nodes.indexOf(src); if (i >= 0) m.nodes.splice(i, 1); };
      m.next = t + len - XFADE;
    }
  };
  schedule();
  m.timer = setInterval(schedule, 1000);
}

function fadeOutCurrent(sec) {
  if (!music) return;
  const m = music; music = null;
  clearInterval(m.timer);
  const t = ctx.currentTime;
  m.gain.gain.cancelScheduledValues(t);
  m.gain.gain.setValueAtTime(m.gain.gain.value, t);
  m.gain.gain.linearRampToValueAtTime(0, t + sec);
  for (const n of m.nodes) { try { n.stop(t + sec + 0.05); } catch { /* not started */ } }
  setTimeout(() => m.gain.disconnect(), (sec + 0.2) * 1000);
}

export function stopMusic() {
  wantedMusic = null;
  if (ctx) fadeOutCurrent(0.8);
}

// Briefly lower the music under a jingle.
function duck(sec) {
  if (!ctx) return;
  const g = musicBus.gain, t = ctx.currentTime, v = save.settings.music * 0.45;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(v * 0.25, t + 0.15);
  g.setValueAtTime(v * 0.25, t + sec);
  g.linearRampToValueAtTime(v, t + sec + 1);
}
