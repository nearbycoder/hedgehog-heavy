// Graphics quality: tiers, auto-detection and the adaptive controller.
//
// A tier sets the ceiling (resolution cap, anti-aliasing, bloom, shadow resolution, grass
// density). The adaptive controller then works inside that ceiling to hold the display's
// refresh rate: it measures the refresh rate on boot, lowers the render scale when frames
// run long and raises it again when there is headroom. In Auto it can also step whole
// tiers up or down.
// core.js imports this module for the boot tier; the bindings below are only used at call time.
import { renderScale, setRenderScale, G } from './core.js';

export const TIERS = {
  low:    { id: 'low',    name: 'Low',    scale: 1.0,  minScale: 0.5,  msaa: 0, fxaa: true,  bloom: false, bloomLevels: 0, shadow: 1024, shadowRadius: 1,   grass: 0.45, detail: 0 },
  medium: { id: 'medium', name: 'Medium', scale: 1.25, minScale: 0.6,  msaa: 0, fxaa: true,  bloom: true,  bloomLevels: 4, shadow: 2048, shadowRadius: 1.5, grass: 0.75, detail: 1 },
  high:   { id: 'high',   name: 'High',   scale: 1.5,  minScale: 0.7,  msaa: 2, fxaa: false, bloom: true,  bloomLevels: 5, shadow: 2048, shadowRadius: 2,   grass: 1.0,  detail: 2 },
  ultra:  { id: 'ultra',  name: 'Ultra',  scale: 2.0,  minScale: 0.75, msaa: 4, fxaa: false, bloom: true,  bloomLevels: 6, shadow: 4096, shadowRadius: 2.5, grass: 1.5,  detail: 2 },
};
export const ORDER = ['low', 'medium', 'high', 'ultra'];
export const SETTINGS = ['auto', ...ORDER];

const params = new URLSearchParams(location.search);
const isPhone = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;

function readSetting() {
  if (params.has('quality')) return params.get('quality');
  try { return JSON.parse(localStorage.getItem('hedgehog-heavy-save-v1'))?.settings?.quality || 'auto'; } catch { return 'auto'; }
}

// Rough GPU class from the renderer string. Unknown hardware lands on High and the
// adaptive controller sorts it out from there.
// Uses a throwaway context because this runs before the game's renderer exists.
let gpuName = null;
export function detectGpu() {
  if (gpuName === null) {
    gpuName = '';
    try {
      const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      gpuName = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch { /* blocked */ }
  }
  const name = gpuName;
  const n = name.toLowerCase();
  let tier = 'high';
  if (isPhone) tier = /apple gpu|adreno \(tm\) (7|8)\d\d|mali-g7\d\d|xclipse/.test(n) ? 'medium' : 'low';
  else if (/swiftshader|llvmpipe|software|microsoft basic/.test(n)) tier = 'low';
  else if (/rtx|radeon rx [5-9]\d{3}|radeon pro w|rx 7\d{3}|arc a7|apple m\d (pro|max|ultra)/.test(n)) tier = 'ultra';
  else if (/apple m\d|gtx 1[06-9]\d0|gtx 16|radeon rx|arc/.test(n)) tier = 'high';
  else if (/intel.*(iris xe|arc)|radeon(\(tm\))? graphics|780m|680m|vega/.test(n)) tier = 'medium';
  else if (/intel|uhd|hd graphics|mali|adreno|powervr/.test(n)) tier = 'low';
  return { name, tier };
}

export const quality = {
  setting: readSetting(),           // what the player picked: auto | low | medium | high | ultra
  tier: 'high',                     // what is running now
  t: TIERS.high,
  gpu: '',
  refresh: 60,                      // measured display refresh rate (Hz)
  fixed: params.has('fixed'),       // benchmarks: no adaptation
  listeners: [],
};

function pickTier() {
  const d = detectGpu();
  quality.gpu = d.name;
  return SETTINGS.includes(quality.setting) && quality.setting !== 'auto' ? quality.setting : d.tier;
}

/** Detail level for geometry built at load time (0 = light, 2 = full). */
export const bootDetail = (() => { quality.tier = pickTier(); quality.t = TIERS[quality.tier] || TIERS.high; return quality.t.detail; })();

export function onQuality(fn) { quality.listeners.push(fn); fn(quality.t); }

export function setTier(id, { userChoice = false } = {}) {
  if (userChoice) quality.setting = id;
  const tierId = id === 'auto' ? pickTier() : id;
  quality.tier = tierId;
  quality.t = TIERS[tierId];
  renderScale.max = Math.min(window.devicePixelRatio || 1, quality.t.scale);
  renderScale.min = Math.min(renderScale.max, quality.t.minScale);
  setRenderScale(renderScale.max, true);
  for (const fn of quality.listeners) fn(quality.t);
  adapt.reset(4);
}

// ---------- Refresh-rate detection ----------
// Median of the fastest frame intervals over the first couple of seconds, snapped to a
// common panel rate. If the machine can't keep up even on the title screen we simply
// end up aiming lower, which is what we want.
const RATES = [60, 75, 90, 100, 120, 144, 165, 240];
const probe = [];
export function probeRefresh(intervalMs) {
  if (probe.length >= 150 || intervalMs <= 2 || intervalMs > 50) return;
  probe.push(intervalMs);
  if (probe.length === 150) {
    const s = [...probe].sort((a, b) => a - b);
    const fast = s[Math.floor(s.length * 0.25)];
    const hz = 1000 / fast;
    quality.refresh = RATES.reduce((best, r) => (Math.abs(r - hz) < Math.abs(best - hz) ? r : best), 60);
  }
}

// ---------- Adaptive controller ----------
// Works on half-second windows of frame intervals.
//   slow  = average interval > 112% of the refresh interval, twice in a row  -> scale down
//   calm  = average interval within 4% of the refresh interval for ~3 s        -> scale up
// A step up that immediately turns out slow sets a ceiling for 30 s so we don't oscillate.
const adapt = {
  t: 0, sum: 0, n: 0, slow: 0, calm: 0, hold: 0, ceiling: Infinity, ceilingT: 0, lastUp: -1, upAt: 0,
  reset(hold = 2) { this.t = this.sum = this.n = this.slow = this.calm = 0; this.hold = hold; },
};
export function updateAdaptive(dt, active) {
  if (quality.fixed || !active || document.hidden) { adapt.t = adapt.sum = adapt.n = 0; return; }
  adapt.hold -= dt; adapt.ceilingT -= dt; adapt.upAt += dt;
  if (adapt.ceilingT <= 0) adapt.ceiling = Infinity;
  adapt.t += dt; adapt.sum += dt; adapt.n++;
  if (adapt.t < 0.5) return;
  const avg = adapt.sum / adapt.n;
  adapt.t = adapt.sum = adapt.n = 0;
  const target = 1 / quality.refresh;
  if (avg > target * 1.12) { adapt.slow++; adapt.calm = 0; } else if (avg < target * 1.04) { adapt.calm++; adapt.slow = 0; } else { adapt.slow = adapt.calm = 0; }
  if (adapt.hold > 0) return;

  if (adapt.slow >= 2) {
    adapt.slow = 0; adapt.hold = 1.5;
    if (adapt.upAt < 3 && adapt.lastUp > 0) { adapt.ceiling = adapt.lastUp * 0.99; adapt.ceilingT = 30; }
    if (renderScale.cur > renderScale.min + 0.01) {
      // bigger steps when far off target
      const k = avg > target * 1.5 ? 0.8 : 0.9;
      setRenderScale(Math.max(renderScale.min, renderScale.cur * k));
    } else if (quality.setting === 'auto') {
      const i = ORDER.indexOf(quality.tier);
      if (i > 0) { stepTier(ORDER[i - 1]); adapt.hold = 4; }
    }
  } else if (adapt.calm >= 6) {
    adapt.calm = 0;
    const next = Math.min(renderScale.max, renderScale.cur * 1.08, adapt.ceiling);
    if (next > renderScale.cur + 0.01) { adapt.lastUp = next; adapt.upAt = 0; setRenderScale(next); adapt.hold = 1; }
    else if (quality.setting === 'auto' && renderScale.cur >= renderScale.max - 0.01 && adapt.ceiling === Infinity) {
      // at full resolution with room to spare: try the next tier (never above what the GPU class allows + 1)
      const i = ORDER.indexOf(quality.tier);
      const cap = Math.min(ORDER.length - 1, ORDER.indexOf(detectGpu().tier) + 1);
      if (i < cap && G.time > 20) { stepTier(ORDER[i + 1]); adapt.hold = 6; adapt.lastUp = renderScale.cur; adapt.upAt = 0; }
    }
  }
}
function stepTier(id) {
  quality.tier = id; quality.t = TIERS[id];
  renderScale.max = Math.min(window.devicePixelRatio || 1, quality.t.scale);
  renderScale.min = Math.min(renderScale.max, quality.t.minScale);
  setRenderScale(Math.min(renderScale.max, Math.max(renderScale.min, renderScale.cur)), true);
  for (const fn of quality.listeners) fn(quality.t);
}
