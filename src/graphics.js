// Render settings are independent of the gameplay update rate.
export const PRESETS = {
  low: { scale: 75, fps: 30, grass: 20, flowers: 20, shadows: 0, samples: 0, rays: false, bloom: false },
  medium: { scale: 100, fps: 30, grass: 50, flowers: 50, shadows: 1024, samples: 2, rays: true, bloom: false },
  high: { scale: 100, fps: 30, grass: 100, flowers: 100, shadows: 4096, samples: 4, rays: true, bloom: true },
};
export const DEFAULT_PRESET = navigator.maxTouchPoints > 0 || globalThis.matchMedia?.('(pointer: coarse)').matches ? 'low' : 'high';
const legacyFields = ['grass', 'flowers', 'shadows', 'samples', 'rays', 'bloom'];
export function sanitizeGraphics(value = {}) {
  const base = PRESETS[DEFAULT_PRESET];
  // Existing saved presets inherit their new scale. Other settings carry forward as saved.
  const legacyPreset = Object.values(PRESETS).find(p => legacyFields.every(key => p[key] === value[key]));
  const number = (key) => Number.isFinite(Number(value[key])) ? Math.round(Math.min(100, Math.max(0, Number(value[key])))) : base[key];
  const choice = (key, choices) => choices.includes(value[key]) ? value[key] : base[key];
  return {
    scale: [60, 75, 100].includes(value.scale) ? value.scale : (legacyPreset ?? base).scale,
    fps: choice('fps', [30, 60]),
    grass: number('grass'), flowers: number('flowers'),
    shadows: choice('shadows', [0, 512, 1024, 2048, 4096]), samples: choice('samples', [0, 2, 4]),
    rays: typeof value.rays === 'boolean' ? value.rays : base.rays,
    bloom: typeof value.bloom === 'boolean' ? value.bloom : base.bloom,
  };
}
export function loadGraphics() {
  try { return sanitizeGraphics(JSON.parse(localStorage.getItem('small-magic.graphics') ?? '{}') ?? {}); }
  catch { return sanitizeGraphics(); }
}
export function saveGraphics(value) { try { localStorage.setItem('small-magic.graphics', JSON.stringify(sanitizeGraphics(value))); } catch {} }
export function presetName(value) { return Object.keys(PRESETS).find((key) => Object.keys(PRESETS[key]).every((field) => value[field] === PRESETS[key][field])) ?? 'custom'; }
export function renderPixelRatio(ratio, scale) {
  const native = Number.isFinite(Number(ratio)) && Number(ratio) > 0 ? Number(ratio) : 1;
  return native * (scale / 100);
}

// Carry the target deadline forward to avoid drifting on displays with uneven refresh intervals.
export function createFrameGate(rate = 60) {
  const interval = 1000 / rate; let next = null;
  return (now) => {
    if (next !== null && now + 0.01 < next) return false;
    next = next === null ? now + interval : next + interval;
    if (next <= now) next = now + interval;
    return true;
  };
}
export function setVegetationCounts(layers, config) {
  layers.forEach((layer, i) => layer.traverse((mesh) => {
    if (!mesh.geometry?.isInstancedBufferGeometry) return;
    const base = mesh.geometry.getAttribute('seed').count;
    mesh.geometry.instanceCount = Math.round(base * (i < 2 ? config.grass : config.flowers) / 100);
  }));
}
