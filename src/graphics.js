// Render settings are independent of the gameplay update rate.
export const PRESETS = {
  low: { scale: 75, fps: 30, grass: 20, flowers: 20, shadows: 0, samples: 0, rays: false, bloom: false },
  medium: { scale: 100, fps: 30, grass: 50, flowers: 50, shadows: 1024, samples: 2, rays: true, bloom: false },
  high: { scale: 100, fps: 30, grass: 100, flowers: 100, shadows: 4096, samples: 4, rays: true, bloom: true },
};
export const DEFAULT_PRESET = navigator.maxTouchPoints > 0 || globalThis.matchMedia?.('(pointer: coarse)').matches ? 'low' : 'high';
const detailFields = ['grass', 'flowers', 'shadows', 'samples', 'rays', 'bloom'];
export function presetName(value) {
  if (typeof value === 'string' && Object.hasOwn(PRESETS, value)) return value;
  // Older presets were saved as an object. Keep the prior level when its scene details match.
  if (value && typeof value === 'object') {
    return Object.keys(PRESETS).find(key => detailFields.every(field => value[field] === PRESETS[key][field])) ?? DEFAULT_PRESET;
  }
  return DEFAULT_PRESET;
}
export function loadGraphics() {
  try { return PRESETS[presetName(JSON.parse(localStorage.getItem('small-magic.graphics')))]; }
  catch { return PRESETS[DEFAULT_PRESET]; }
}
export function saveGraphics(value) { try { localStorage.setItem('small-magic.graphics', JSON.stringify(presetName(value))); } catch {} }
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
