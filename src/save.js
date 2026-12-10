const KEY = 'hedgehog-heavy-save-v1';

function defaults() {
  return {
    berries: 0,
    owned: { pea: { dmg: 0, rate: 0, mag: 0, reload: 0 } },
    slots: ['pea', null],
    unlocked: 1,           // number of areas unlocked
    best: {},              // areaId -> best wave reached
    cleared: {},           // areaId -> true
    bristle: { hp: 0, speed: 0, magnet: 0, roll: 0, bounty: 0 },
    settings: { sens: 1, sfx: 0.7, music: 0.45, shake: true, fx: true, quality: 'auto', fps: false },
    seenIntro: false,
    seenEnding: false,
    lastArea: 0,
  };
}

function load() {
  const d = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const s = JSON.parse(raw);
    return {
      ...d, ...s,
      owned: { ...d.owned, ...(s.owned || {}) },
      bristle: { ...d.bristle, ...(s.bristle || {}) },
      settings: { ...d.settings, ...(s.settings || {}) },
    };
  } catch {
    return d;
  }
}

export const save = load();

export function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage unavailable */ }
}

export function resetSave() {
  const d = defaults();
  for (const k of Object.keys(save)) delete save[k];
  Object.assign(save, d);
  persist();
}
