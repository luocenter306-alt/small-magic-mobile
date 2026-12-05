// Render settings are independent of the gameplay update rate.
export const PRESETS = {
  low: { scale: 40, height: 360, particles: 15, fps: 30, grass: 0, flowers: 0, shadows: 0, samples: 0, rays: false, bloom: false },
  medium: { scale: 60, height: 540, particles: 30, fps: 45, grass: 10, flowers: 10, shadows: 0, samples: 0, rays: false, bloom: false },
  high: { scale: 100, height: 1080, particles: 75, fps: 60, grass: 60, flowers: 60, shadows: 2048, samples: 2, rays: true, bloom: true },
  ultra: { scale: 125, height: 1440, particles: 100, fps: 60, grass: 70, flowers: 70, shadows: 2048, samples: 2, rays: true, bloom: true },
};
export const DEFAULT_PRESET = navigator.maxTouchPoints > 0 || globalThis.matchMedia?.('(pointer: coarse)').matches ? 'low' : 'high';
const detailFields = ['grass', 'flowers', 'shadows', 'samples', 'rays', 'bloom'];
export function presetName(value) {
  if (typeof value === 'string' && Object.hasOwn(PRESETS, value)) return value;
  // Older presets were saved as an object. Keep the prior level when its scene details match.
  if (value && typeof value === 'object') {
    if (value.grass === 100 && value.flowers === 100 && value.shadows === 4096 && value.samples === 4) return 'ultra';
    if (value.grass === 30 && value.flowers === 30 && value.shadows === 1024 && value.samples === 2) return 'high';
    return Object.keys(PRESETS).find(key => detailFields.every(field => value[field] === PRESETS[key][field])) ?? DEFAULT_PRESET;
  }
  return DEFAULT_PRESET;
}
export function loadGraphics() {
  try { return PRESETS[presetName(JSON.parse(localStorage.getItem('small-magic.graphics')))]; }
  catch { return PRESETS[DEFAULT_PRESET]; }
}
export function saveGraphics(value) { try { localStorage.setItem('small-magic.graphics', JSON.stringify(presetName(value))); } catch {} }
export function renderPixelRatio(ratio, scale, width = 1, height = 1, cap = Infinity) {
  const native = Number.isFinite(Number(ratio)) && Number(ratio) > 0 ? Number(ratio) : 1;
  return Math.min(native * scale / 100, cap / Math.min(width, height), (cap * 16 / 9) / Math.max(width, height));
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
export function setVegetationCounts(layers, config, capacity = 100) {
  layers.forEach((layer, i) => layer.traverse((mesh) => {
    if (!mesh.geometry?.isInstancedBufferGeometry) return;
    const base = mesh.geometry.getAttribute('seed').count;
    mesh.geometry.instanceCount = Math.min(base, Math.round(base * (i < 2 ? config.grass : config.flowers) / capacity));
  }));
}

// Measure presented frames, independent of simulation ticks. Drop quickly under
// sustained load and require several healthy windows before increasing resolution.
export function adaptiveResolution(target, initial = 1, onSlow, shadowControl) {
  let shadows = shadowControl?.current ?? 0;
  const ceiling = shadowControl?.maximum ?? 0;
  let level = Math.round(initial * 10), start, previous, frames = 0, healthy = 0, slow = 0;
  return now => {
    if (start === undefined || now - previous > 2000 || now < previous) {
      start = previous = now;
      frames = healthy = slow = 0;
      return level / 10;
    }
    previous = now;
    frames++;
    const elapsed = now - start;
    if (elapsed >= 1500) {
      const ratio = frames * 1000 / elapsed / target;
      // Ignore brief stalls and stable 30 FPS on displays capped by power saving.
      slow = frames * 1000 / elapsed < Math.min(29, target * .76) ? slow + 1 : 0;
      if (slow === 3) onSlow?.();
      // Measure the effect of each shadow change before reducing clarity.
      if (ratio < .83) {
        if (shadows) {
          shadows = shadows > 1024 ? 1024 : 0;
          shadowControl.apply(shadows);
        } else level = Math.max(6, level - (ratio < .58 ? 2 : 1));
      }
      healthy = ratio >= .95 ? healthy + 1 : 0;
      if (level < 10 && healthy >= 4) {
        level++;
        healthy = 0;
      } else if (level === 10 && shadows < ceiling && healthy >= 8) {
        // Wait longer before restoring expensive shadows to avoid flicker.
        shadows = shadows ? ceiling : Math.min(1024, ceiling);
        shadowControl.apply(shadows);
        healthy = 0;
      }
      start = now;
      frames = 0;
    }
    return level / 10;
  };
}
