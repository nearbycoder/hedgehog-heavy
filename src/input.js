// Input from keyboard + mouse, gamepads and touch, merged into one model:
//   moveAxes()      analog movement (x = right, y = forward), length <= 1
//   input.dx / dy   look delta this frame, in "mouse pixels"
//   input.fire      trigger held
//   action(name)    one-shot actions this frame: roll, swap, reload, slot1, slot2, pause,
//                   and for menus: up, down, left, right, confirm, back, tabPrev, tabNext
//   input.device    the last device used: 'kbm' | 'pad' | 'touch' (drives hints and touch UI)
import { renderer } from './core.js';

export const input = {
  keys: new Set(),
  pressed: new Set(),     // keyboard codes pressed this frame
  actions: new Set(),     // device-agnostic actions this frame (pad / touch)
  mouseDown: false,
  mousePressed: false,
  dx: 0, dy: 0,
  wheel: 0,
  locked: false,
  padMove: { x: 0, y: 0 },
  touchMove: { x: 0, y: 0 },
  padFire: false,
  touchFire: false,
  get fire() { return this.mouseDown || this.padFire || this.touchFire; },
  device: 'kbm',
  onDeviceChange: null,
};

// Pointer lock only matters for mouse play; pads and touch aim without it.
export const aimReady = () => input.locked || input.device !== 'kbm';

export function setDevice(d) {
  if (input.device === d) return;
  input.device = d;
  document.body.dataset.input = d;
  input.onDeviceChange?.(d);
}
document.body.dataset.input = input.device;

const canvas = renderer.domElement;

// ---------- keyboard + mouse ----------
const KEY_ACTIONS = {
  Space: 'roll', ShiftLeft: 'roll', KeyQ: 'swap', KeyR: 'reload', Digit1: 'slot1', Digit2: 'slot2',
  Escape: 'pause', KeyP: 'pause',
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'confirm',
};
addEventListener('keydown', e => {
  if (e.repeat) return;
  input.keys.add(e.code);
  input.pressed.add(e.code);
  setDevice('kbm');
  if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', e => input.keys.delete(e.code));
addEventListener('blur', () => { input.keys.clear(); input.mouseDown = false; input.padFire = false; });

addEventListener('mousedown', e => {
  if (e.button === 0) { input.mouseDown = true; input.mousePressed = true; }
});
addEventListener('mouseup', e => { if (e.button === 0) input.mouseDown = false; });
addEventListener('mousemove', e => {
  if (!input.locked) return;
  if (e.movementX || e.movementY) setDevice('kbm');
  input.dx += e.movementX || 0;
  input.dy += e.movementY || 0;
});
addEventListener('wheel', e => { input.wheel += Math.sign(e.deltaY); }, { passive: true });
addEventListener('contextmenu', e => e.preventDefault());

document.addEventListener('pointerlockchange', () => {
  input.locked = document.pointerLockElement === canvas;
  input.onLockChange?.(input.locked);
});

export function requestLock() {
  if (input.device !== 'kbm' || document.pointerLockElement === canvas) return;
  try {
    const p = canvas.requestPointerLock({ unadjustedMovement: true });
    if (p && p.catch) p.catch(() => { try { canvas.requestPointerLock(); } catch { /* ignore */ } });
  } catch {
    try { canvas.requestPointerLock(); } catch { /* ignore */ }
  }
}
export function exitLock() {
  if (document.pointerLockElement) document.exitPointerLock();
}

// ---------- gamepad (standard mapping) ----------
// A roll · B back · X reload · Y swap · LB roll · RB/RT fire · LT roll · Start/Back pause · D-pad menus
const PAD_BUTTONS = { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT', 8: 'Back', 9: 'Start', 12: 'Up', 13: 'Down', 14: 'Left', 15: 'Right' };
const PAD_ACTIONS = {
  A: ['roll', 'confirm'], B: ['back'], X: ['reload'], Y: ['swap'], LB: ['roll', 'tabPrev'], RB: ['tabNext'],
  LT: ['roll'], Start: ['pause', 'start'], Back: ['pause'],
  Up: ['up'], Down: ['down'], Left: ['left'], Right: ['right'],
};
const padPrev = {};
const stickRepeat = { dir: null, t: 0 };
const DEAD = 0.18;
function deadzone(x, y) {
  const m = Math.hypot(x, y);
  if (m < DEAD) return [0, 0];
  const s = Math.min(1, (m - DEAD) / (1 - DEAD)) / m;
  return [x * s, y * s];
}
export const padState = { connected: false, lookX: 0, lookY: 0 };

function pollPad(dt) {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let pad = null;
  for (const p of pads) if (p && p.connected && p.buttons.length >= 10) { pad = p; break; }
  padState.connected = !!pad;
  input.padMove.x = input.padMove.y = 0;
  input.padFire = false;
  padState.lookX = padState.lookY = 0;
  if (!pad) return;
  let used = false;
  for (const [i, name] of Object.entries(PAD_BUTTONS)) {
    const b = pad.buttons[i];
    const down = !!b && (b.pressed || b.value > 0.4);
    if (down && !padPrev[name]) { for (const a of PAD_ACTIONS[name] || []) input.actions.add(a); used = true; }
    padPrev[name] = down;
  }
  const [mx, my] = deadzone(pad.axes[0] || 0, pad.axes[1] || 0);
  const [lx, ly] = deadzone(pad.axes[2] || 0, pad.axes[3] || 0);
  input.padMove.x = mx; input.padMove.y = -my;
  input.padFire = padPrev.RT || padPrev.RB;
  // response curve: fine aim near the centre, fast turns at the edge
  const curve = v => Math.sign(v) * Math.pow(Math.abs(v), 1.8);
  padState.lookX = curve(lx); padState.lookY = curve(ly);
  if (mx || my || lx || ly || input.padFire) used = true;

  // left stick also navigates menus, with key-repeat style timing
  const dir = Math.abs(mx) > 0.6 || Math.abs(my) > 0.6 ? (Math.abs(mx) > Math.abs(my) ? (mx > 0 ? 'right' : 'left') : (my > 0 ? 'down' : 'up')) : null;
  if (dir && dir !== stickRepeat.dir) { input.actions.add(dir); stickRepeat.t = 0.38; }
  else if (dir) { stickRepeat.t -= dt; if (stickRepeat.t <= 0) { input.actions.add(dir); stickRepeat.t = 0.11; } }
  stickRepeat.dir = dir;
  if (used) setDevice('pad');
}
addEventListener('gamepadconnected', () => setDevice('pad'));

// Called once per rendered frame, before the simulation runs.
// lookSens: stick turn speed in "mouse pixels" per second at full tilt.
export function pollInput(dt, lookSens = 1) {
  pollPad(dt);
  if (padState.lookX || padState.lookY) {
    input.dx += padState.lookX * 1150 * lookSens * dt;
    input.dy += padState.lookY * 700 * lookSens * dt;
  }
}

// ---------- queries ----------
const _axes = { x: 0, y: 0 };
export function moveAxes() {
  let x = 0, y = 0;
  if (input.keys.has('KeyW') || input.keys.has('ArrowUp')) y += 1;
  if (input.keys.has('KeyS') || input.keys.has('ArrowDown')) y -= 1;
  if (input.keys.has('KeyD') || input.keys.has('ArrowRight')) x += 1;
  if (input.keys.has('KeyA') || input.keys.has('ArrowLeft')) x -= 1;
  x += input.padMove.x + input.touchMove.x;
  y += input.padMove.y + input.touchMove.y;
  const m = Math.hypot(x, y);
  if (m > 1) { x /= m; y /= m; }
  _axes.x = x; _axes.y = y;
  return _axes;
}

export function action(name) {
  if (input.actions.has(name)) return true;
  for (const code of input.pressed) if (KEY_ACTIONS[code] === name) return true;
  return false;
}

export function endFrame() {
  input.pressed.clear();
  input.actions.clear();
  input.mousePressed = false;
  input.dx = 0; input.dy = 0; input.wheel = 0;
}

export const key = c => input.keys.has(c);
export const hit = c => input.pressed.has(c);
