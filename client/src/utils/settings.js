const SETTINGS_KEY = 'bbf_settings_v1';

export const DEFAULT_SETTINGS = {
  graphics: 'medium', // low | medium | high
  masterVol: 0.9,
  musicVol: 0.85,
  sfxVol: 0.9,
  keys: {
    throttle: 'KeyW',
    brake: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    drift: 'ShiftLeft',
    nitro: 'KeyE',
    fire: 'Space',
    drop: 'KeyQ',
  },
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    const parsed = JSON.parse(raw);
    return {
      graphics: ['low', 'medium', 'high'].includes(parsed.graphics) ? parsed.graphics : 'medium',
      masterVol: clamp01(parsed.masterVol ?? 0.9),
      musicVol: clamp01(parsed.musicVol ?? 0.85),
      sfxVol: clamp01(parsed.sfxVol ?? 0.9),
      keys: {
        ...DEFAULT_SETTINGS.keys,
        ...(parsed.keys && typeof parsed.keys === 'object' ? parsed.keys : {}),
      },
    };
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(next) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function formatKeyCode(code) {
  if (!code) return '?';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'SHIFT';
  if (code === 'Space') return 'SPACE';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  return code.toUpperCase();
}

function clamp01(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0.9;
  return Math.max(0, Math.min(1, n));
}
