import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
const window = new Window({ url: 'http://localhost/' });
for (const key of ['document', 'navigator', 'localStorage', 'MutationObserver']) Object.defineProperty(globalThis, key, { configurable: true, value: window[key] });
globalThis.matchMedia = window.matchMedia.bind(window);
const { initTranslations, setLanguage, getLanguage, t } = await import('../src/i18n.js');
const graphics = await import('../src/graphics.js');
// Use a source loader that strips only the stylesheet and resolves the real modules by file URL.
let source = readFileSync(new URL('../src/options.js', import.meta.url), 'utf8').replace("import './options.css';", '');
for (const file of ['i18n', 'graphics']) source = source.replace(`'./${file}.js'`, JSON.stringify(new URL(`../src/${file}.js`, import.meta.url).href));
const { createPlayerOptions } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
setLanguage('en');
document.body.innerHTML = '<p id="spell">Fire</p><p id="pause">Paused</p><p id="help">Swipe the world to aim</p>';
const stop = initTranslations();
let applied = null, opens = 0;
const api = createPlayerOptions(graphics.PRESETS.high, (config) => { applied = config; }); api.onOpen = () => opens++;
const settle = async () => { await new Promise(resolve => setTimeout(resolve, 0)); };
const el = (id) => document.getElementById(id);
const change = (id, value, event = 'input') => { el(id).value = value; el(id).dispatchEvent(new window.Event(event, { bubbles: true })); };
el('language-switch').click(); await settle();
assert.equal(getLanguage(), 'zh'); assert.equal(document.documentElement.lang, 'zh-CN');
assert.equal(el('spell').textContent, '火焰'); assert.equal(el('pause').textContent, '已暂停');
assert.equal(el('graphics-open').textContent, '画面'); assert.equal(el('language-switch').textContent, 'English');
assert.equal(el('graphics-grass').labels[0].firstChild.textContent, '草地密度');
assert.equal(el('graphics-fps').labels[0].firstChild.textContent, '帧率上限');
el('spell').textContent = 'Cleave'; await settle(); assert.equal(el('spell').textContent, '斩击');
el('language-switch').click(); await settle(); assert.equal(el('spell').textContent, 'Cleave');
assert.equal(el('graphics-open').textContent, 'Graphics'); assert.equal(t('Fire'), 'Fire');
el('graphics-open').click(); assert.equal(opens, 1); assert(!el('graphics-panel').hidden);
el('graphics-close').click(); assert(el('graphics-panel').hidden);
for (const preset of ['low', 'medium', 'high']) {
  change('graphics-preset', preset, 'change');
  assert.deepEqual(applied, graphics.PRESETS[preset]);
  assert.equal(el('graphics-scale').value, String(applied.scale));
  assert.equal(el('graphics-fps').value, '30');
}
change('graphics-preset', 'low', 'change');
assert.equal(graphics.renderPixelRatio(3, applied.scale), 2.25);
change('graphics-scale', '60');
change('graphics-fps', '60');
assert.equal(graphics.loadGraphics().scale, 60, 'render scale persists');
assert.equal(graphics.loadGraphics().fps, 60, 'frame-rate limit persists');
change('graphics-grass', '35'); assert.equal(applied.grass, 35); assert.equal(el('graphics-preset').value, 'custom');
assert.equal(graphics.loadGraphics().grass, 35, 'custom settings persist');
const sanitized = graphics.sanitizeGraphics({ grass: -50, flowers: 900, shadows: 123, samples: 16, rays: 'yes', scale: 5, fps: 120 });
assert.equal(sanitized.grass, 0); assert.equal(sanitized.flowers, 100); assert.equal(sanitized.fps, 30);
assert.equal(sanitized.scale, graphics.PRESETS[graphics.DEFAULT_PRESET].scale);
for (const preset of Object.values(graphics.PRESETS)) {
  const { scale, fps, ...legacy } = preset;
  localStorage.setItem('small-magic.graphics', JSON.stringify(legacy));
  assert.deepEqual(graphics.loadGraphics(), preset, 'saved presets inherit the new defaults');
}
localStorage.setItem('small-magic.graphics', 'null'); assert.doesNotThrow(() => graphics.loadGraphics());
const mesh = (count) => ({ geometry: { isInstancedBufferGeometry: true, instanceCount: count, getAttribute: () => ({ count }) } });
const grass1=mesh(300000), grass2=mesh(420000), stem=mesh(110000), flower=mesh(110000);
const layers = [[grass1], [grass2], [stem,flower]].map(list => ({ traverse: (fn) => list.forEach(fn) }));
graphics.setVegetationCounts(layers, graphics.PRESETS.low); assert.equal(grass1.geometry.instanceCount, 60000); assert.equal(flower.geometry.instanceCount, 22000);
graphics.setVegetationCounts(layers, graphics.PRESETS.high); assert.equal(grass1.geometry.instanceCount, 300000); assert.equal(stem.geometry.instanceCount, 110000);
for (const cap of [30, 60]) {
  for (const rate of [30, 60, 90, 120, 144, 240]) {
    const gate = graphics.createFrameGate(cap);
    let count = 0;
    for (let frame = 0; frame < rate * 10; frame++) if (gate(frame * 1000 / rate)) count++;
    assert(Math.abs(count - Math.min(rate, cap) * 10) <= 2, `${cap} FPS cap at ${rate} Hz: ${count}`);
  }
}
stop(); await window.happyDOM.close();
console.log('Options checks passed: translations, preset migration, saved render scale and FPS, vegetation counts, and both render limits at 30–240 Hz.');
