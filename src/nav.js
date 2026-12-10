// Menu navigation for gamepads and arrow keys: spatial focus movement between the
// active screen's controls, A / Enter to press, B to go back, LB / RB to switch hub tabs.
import { input, action } from './input.js';

const SEL = 'button:not([disabled]), [data-area]:not(.locked), .perk, input[type=range], input[type=checkbox]';
let focused = null, focusKey = null, lastRoot = null;

const activeRoot = () => document.querySelector('.screen.active');
const visible = el => el.offsetParent !== null || getComputedStyle(el).position === 'fixed';
const candidates = root => [...root.querySelectorAll(SEL)].filter(visible);
// identifies a control across hub re-renders (the panel's innerHTML is rebuilt on every change)
const keyOf = el => el.id ? '#' + el.id : JSON.stringify({ ...el.dataset, c: el.className.split(' ')[0] });

function setFocus(el) {
  if (focused === el) return;
  focused?.classList.remove('nav-focus');
  focused = el;
  focusKey = el ? keyOf(el) : null;
  if (!el) return;
  el.classList.add('nav-focus');
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function defaultFocus(root, list) {
  return root.querySelector('[data-default]:not([disabled])') || root.querySelector('.nav-default:not([disabled])') || list[0];
}

function move(dir, list) {
  const a = focused.getBoundingClientRect();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
  let best = null, bestScore = Infinity;
  for (const el of list) {
    if (el === focused) continue;
    const b = el.getBoundingClientRect();
    const bx = b.left + b.width / 2, by = b.top + b.height / 2;
    const along = (bx - ax) * dx + (by - ay) * dy;
    if (along <= 4) continue;
    const across = Math.abs((bx - ax) * dy + (by - ay) * dx);
    const score = along + across * 2.2;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) setFocus(best);
}

// Mouse or touch use hides the focus ring again.
addEventListener('pointerdown', () => setFocus(null), true);

export function updateNav() {
  const root = activeRoot();
  if (!root) { setFocus(null); lastRoot = null; return; }
  const list = candidates(root);
  if (focused && !focused.isConnected) {
    const again = list.find(el => keyOf(el) === focusKey);
    focused = null;
    if (again) setFocus(again);
  }
  if (focused && !list.includes(focused)) setFocus(null);
  // Pads always show a focus so you can see where you are; keyboard after the first arrow press.
  if (root !== lastRoot) { lastRoot = root; setFocus(null); if (input.device === 'pad' && list.length) setFocus(defaultFocus(root, list)); }

  // hub tab switching
  if (action('tabPrev') || action('tabNext')) {
    const tabs = [...document.querySelectorAll('.hub-tabs button')];
    if (root.id === 'screen-hub' && tabs.length) {
      const on = tabs.findIndex(t => t.classList.contains('on'));
      const next = tabs[(on + (action('tabNext') ? 1 : -1) + tabs.length) % tabs.length];
      next.click();
      setFocus(null);
      return;
    }
  }
  if (action('back')) {
    const back = root.querySelector('[data-back]');
    if (back) { back.click(); return; }
  }
  if (action('start') && root.id === 'screen-hub') {
    const go = root.querySelector('[data-act="start"]');
    if (go) { go.click(); return; }
  }

  const dirs = ['up', 'down', 'left', 'right'].filter(d => action(d));
  if (!list.length) return;
  if (!focused && (dirs.length || action('confirm'))) {
    setFocus(defaultFocus(root, list));
    if (!action('confirm')) return;
  }
  for (const d of dirs) {
    // sliders take left / right as value changes
    if (focused?.type === 'range' && (d === 'left' || d === 'right')) {
      const step = parseFloat(focused.step) || 0.05;
      const v = Math.min(+focused.max, Math.max(+focused.min, parseFloat(focused.value) + (d === 'right' ? step * 2 : -step * 2)));
      focused.value = v;
      focused.dispatchEvent(new Event('input', { bubbles: true }));
    } else move(d, list);
  }
  // Enter on a real button/input already clicks it natively; only pads and plain divs need help.
  if (action('confirm') && focused && (input.actions.has('confirm') || !/^(BUTTON|INPUT)$/.test(focused.tagName))) focused.click();
}
