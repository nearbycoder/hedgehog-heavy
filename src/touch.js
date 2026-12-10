// On-screen touch controls: a floating move stick on the left half, drag anywhere on
// the right half to aim, and buttons for fire (drag it to aim while shooting), roll,
// reload, swap and pause. Shown only while playing on a touch device.
import { renderScale, setRenderScale } from './core.js';
import { input, setDevice } from './input.js';

const LOOK_GAIN = 2.6;    // touch pixels feel much shorter than mouse pixels
const STICK_R = 56;

const el = document.createElement('div');
el.id = 'touch';
el.innerHTML = `
  <div class="t-zone t-move"></div>
  <div class="t-zone t-look"></div>
  <div class="t-stick hidden"><div class="t-knob"></div></div>
  <button class="t-btn t-fire" aria-label="Shoot">🔥</button>
  <button class="t-btn t-roll" aria-label="Roll">💨<small>ROLL</small></button>
  <button class="t-btn t-reload" aria-label="Reload">↻<small>RELOAD</small></button>
  <button class="t-btn t-swap" aria-label="Swap gun">⇄<small>SWAP</small></button>
  <button class="t-btn t-pause" aria-label="Pause">❚❚</button>`;
document.body.appendChild(el);
const $ = s => el.querySelector(s);
const stick = $('.t-stick'), knob = $('.t-knob');

// A touch anywhere switches the game into touch mode; mouse/keys/pad switch it back.
addEventListener('touchstart', () => setDevice('touch'), { capture: true, passive: true });
if (matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches) {
  setDevice('touch');
  // phones: cap the render resolution, fill rate is the bottleneck
  renderScale.max = Math.min(window.devicePixelRatio, 1.35);
  setRenderScale(renderScale.max);
}

const tracks = new Map(); // pointerId -> { kind, x, y, ox, oy }

function onDown(kind, e) {
  if (e.pointerType === 'mouse') return;
  e.preventDefault();
  e.target.setPointerCapture?.(e.pointerId);
  const t = { kind, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY };
  tracks.set(e.pointerId, t);
  if (kind === 'move') {
    stick.classList.remove('hidden');
    stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px';
    knob.style.transform = 'translate(-50%, -50%)';
  } else if (kind === 'fire') {
    input.touchFire = true;
    $('.t-fire').classList.add('on');
  }
}
function onMove(e) {
  const t = tracks.get(e.pointerId);
  if (!t) return;
  e.preventDefault();
  if (t.kind === 'move') {
    let dx = e.clientX - t.ox, dy = e.clientY - t.oy;
    const m = Math.hypot(dx, dy);
    if (m > STICK_R) { dx *= STICK_R / m; dy *= STICK_R / m; }
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    input.touchMove.x = dx / STICK_R;
    input.touchMove.y = -dy / STICK_R;
  } else {
    // look and fire both aim by dragging
    input.dx += (e.clientX - t.x) * LOOK_GAIN;
    input.dy += (e.clientY - t.y) * LOOK_GAIN;
  }
  t.x = e.clientX; t.y = e.clientY;
}
function onUp(e) {
  const t = tracks.get(e.pointerId);
  if (!t) return;
  tracks.delete(e.pointerId);
  if (t.kind === 'move') {
    stick.classList.add('hidden');
    input.touchMove.x = input.touchMove.y = 0;
  } else if (t.kind === 'fire') {
    if (![...tracks.values()].some(o => o.kind === 'fire')) { input.touchFire = false; $('.t-fire').classList.remove('on'); }
  }
}

$('.t-move').addEventListener('pointerdown', e => onDown('move', e));
$('.t-look').addEventListener('pointerdown', e => onDown('look', e));
$('.t-fire').addEventListener('pointerdown', e => onDown('fire', e));
for (const node of [$('.t-move'), $('.t-look'), $('.t-fire')]) {
  node.addEventListener('pointermove', onMove);
  node.addEventListener('pointerup', onUp);
  node.addEventListener('pointercancel', onUp);
}
const tap = (sel, act) => $(sel).addEventListener('pointerdown', e => {
  e.preventDefault();
  input.actions.add(act);
  const b = e.currentTarget;
  b.classList.add('on');
  setTimeout(() => b.classList.remove('on'), 120);
});
tap('.t-roll', 'roll');
tap('.t-reload', 'reload');
tap('.t-swap', 'swap');
tap('.t-pause', 'pause');
el.addEventListener('contextmenu', e => e.preventDefault());

// Called when the game leaves the playing state so nothing stays held down.
export function releaseTouch() {
  tracks.clear();
  input.touchFire = false;
  input.touchMove.x = input.touchMove.y = 0;
  stick.classList.add('hidden');
  $('.t-fire').classList.remove('on');
}
