import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
const window = new Window({ url: 'http://localhost/' });
for (const key of ['document', 'navigator', 'localStorage', 'MutationObserver']) Object.defineProperty(globalThis, key, { configurable: true, value: window[key] });
globalThis.matchMedia = window.matchMedia.bind(window);
const { initTranslations, setLanguage, getLanguage } = await import('../src/i18n.js');
const graphics = await import('../src/graphics.js');
// Use a source loader that strips only the stylesheet and resolves the real modules by file URL.
let source = readFileSync(new URL('../src/options.js', import.meta.url), 'utf8').replace("import './options.css';", '');
for (const file of ['i18n', 'graphics']) source = source.replace(`'./${file}.js'`, JSON.stringify(new URL(`../src/${file}.js`, import.meta.url).href));
const { createPlayerOptions } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
setLanguage('en');
document.body.innerHTML = '<p id="spell">Fire</p><p id="pause">Paused</p><p id="help">Swipe the world to aim</p>';
const stop = initTranslations();
let applied = null, opens = 0, closes = 0;
const api = createPlayerOptions(graphics.PRESETS.high, (config) => { applied = config; }); api.onOpen = () => opens++; api.onClose = () => closes++;
const settle = async () => { await new Promise(resolve => setTimeout(resolve, 0)); };
const el = (id) => document.getElementById(id);
assert.equal(api.turnHand,'left');
assert.equal(api.turnSpeed,1);
el('turn-hand').value = 'right';
el('turn-hand').dispatchEvent(new window.Event('change'));
el('turn-speed').value = '175';
el('turn-speed').dispatchEvent(new window.Event('input'));
assert.equal(api.turnSpeed,1.75);
assert.equal(api.turnHand,'right');
assert.equal(localStorage.getItem('magic.turnHand'),'right');
assert.equal(localStorage.getItem('magic.turnSpeed'),'175');
assert.equal(el('turn-value').textContent,'175%');
const buttons = [...el('graphics-panel').querySelectorAll('[data-preset]')];
setLanguage(getLanguage() === 'en' ? 'zh' : 'en'); await settle();
assert.equal(getLanguage(), 'zh'); assert.equal(document.documentElement.lang, 'zh-CN');
assert.equal(el('spell').textContent, '火焰'); assert.equal(el('pause').textContent, '已暂停');
assert.equal(el('graphics-open').textContent, '画质'); assert.equal(el('language-switch'), null);
assert.deepEqual(buttons.map(button => button.textContent), ['低', '中', '高', '极致']);
assert.equal(el('fullscreen-toggle').textContent, '全屏');
el('spell').textContent = 'Cleave'; await settle(); assert.equal(el('spell').textContent, '斩击');
setLanguage(getLanguage() === 'en' ? 'zh' : 'en'); await settle(); assert.equal(el('spell').textContent, 'Cleave');
assert.equal(el('graphics-open').textContent, 'Graphics');
assert.deepEqual(buttons.map(button => button.textContent), ['Low', 'Medium', 'High', 'Ultra']);
assert.equal(el('graphics-panel').querySelectorAll('.graphics-presets select, .graphics-presets input').length, 0);
el('graphics-open').click(); assert.equal(opens, 1); assert(!el('graphics-panel').hidden);
for (const button of buttons) {
  if (!api.isOpen) el('graphics-open').click();
  button.click();
  assert(!api.isOpen && el('graphics-backdrop').hidden);
  const preset = button.dataset.preset;
  assert.equal(applied, graphics.PRESETS[preset]);
  assert.equal(applied.fps, {low:30,medium:45,high:60,ultra:60}[preset]);
  assert.equal(graphics.loadGraphics(), applied, 'preset persists');
  assert.deepEqual(buttons.filter(b => b.getAttribute('aria-pressed') === 'true'), [button]);
}
el('graphics-open').click(); buttons.at(-1).click();
assert(!api.isOpen, 'reselecting the current preset also returns to play');
el('graphics-open').click(); el('graphics-backdrop').click();
assert(!api.isOpen);
el('graphics-open').click(); el('graphics-close').click(); assert(el('graphics-panel').hidden);
assert.equal(opens, closes);
assert.equal(graphics.renderPixelRatio(3, graphics.PRESETS.low.scale), 1.2);
for (const p of Object.values(graphics.PRESETS)) {
  for (const [w,h] of [[1920,1080],[1080,1920],[2400,1080]]) {
    const r = graphics.renderPixelRatio(3,p.scale,w,h,p.height);
    assert(Math.abs(Math.max(w,h)*r-p.height*16/9)<0.001);
  }
}
for (const preset of Object.values(graphics.PRESETS)) {
  localStorage.setItem('small-magic.graphics', JSON.stringify({ ...preset, scale: 60, fps: 60 }));
  assert.deepEqual(graphics.loadGraphics(), preset, 'saved presets inherit the new defaults');
}
for (const legacy of ['null', 'broken-json', '{"grass":35}']) {
  localStorage.setItem('small-magic.graphics', legacy);
  assert.equal(graphics.loadGraphics(), graphics.PRESETS[graphics.DEFAULT_PRESET]);
}
const mesh = (count) => ({ geometry: { isInstancedBufferGeometry: true, instanceCount: count, getAttribute: () => ({ count }) } });
const grass1=mesh(300000), grass2=mesh(420000), stem=mesh(110000), flower=mesh(110000);
const layers = [[grass1], [grass2], [stem,flower]].map(list => ({ traverse: (fn) => list.forEach(fn) }));
graphics.setVegetationCounts(layers, graphics.PRESETS.low); assert.equal(grass1.geometry.instanceCount, 0); assert.equal(flower.geometry.instanceCount, 0);
graphics.setVegetationCounts(layers, graphics.PRESETS.high); assert.equal(grass1.geometry.instanceCount, 180000); assert.equal(stem.geometry.instanceCount, 66000);
graphics.setVegetationCounts(layers, graphics.PRESETS.ultra);
assert.equal(grass1.geometry.instanceCount, 210000);
assert.equal(stem.geometry.instanceCount, 77000);
assert.equal(graphics.presetName({grass:30,flowers:30,shadows:1024,samples:2}), 'high');
for (const cap of [30, 45, 60]) {
  for (const rate of [30, 60, 90, 120, 144, 240]) {
    const gate = graphics.createFrameGate(cap);
    let count = 0;
    for (let frame = 0; frame < rate * 10; frame++) if (gate(frame * 1000 / rate)) count++;
    assert(Math.abs(count - Math.min(rate, cap) * 10) <= 2, `${cap} FPS cap at ${rate} Hz: ${count}`);
  }
}
let active = false;
document.documentElement.webkitRequestFullscreen = () => { active = true; document.webkitFullscreenElement = document.documentElement; };
document.exitFullscreen = undefined;
document.webkitExitFullscreen = () => { active = false; document.webkitFullscreenElement = null; };
document.documentElement.requestFullscreen = undefined;
el('fullscreen-toggle').click(); await settle(); assert(active);
el('fullscreen-toggle').click(); await settle(); assert(!active);
stop(); await window.happyDOM.close();
console.log('Options checks passed: four translated presets, selection and persistence, saved preset migration, vegetation counts, and frame scheduling.');

const adapt = graphics.adaptiveResolution(30);
let stamp = 0;
assert.equal(adapt(stamp),1);
for (let i=0;i<60;i++) adapt(stamp+=100);
assert.equal(adapt(stamp),.6);
assert.equal(adapt(stamp+=5000),.6);
for (let i=0;i<900;i++) adapt(stamp+=1000/30);
assert.equal(adapt(stamp),1);
console.log('Adaptive resolution floor, pause and recovery passed.');

assert.equal(graphics.PRESETS.ultra.shadows,2048);
assert.equal(graphics.PRESETS.ultra.samples,2);
assert.equal(graphics.presetName({grass:100,flowers:100,shadows:4096,samples:4}), 'ultra');
let warnings = 0;
const monitor = graphics.adaptiveResolution(60,1,()=>warnings++);
for (let i=0;i<=180;i++) monitor(i*1000/30);
for (let i=1;i<=30;i++) monitor(6000+i*100);
assert.equal(warnings,0);
for (let i=31;i<=100;i++) monitor(6000+i*100);
assert.equal(warnings,1);

for (const preset of Object.values(graphics.PRESETS)) {
  let now = 0, shadows = preset.shadows;
  const sample = graphics.adaptiveResolution(preset.fps, 1, null, {
    current: shadows, maximum: shadows, apply(size) { shadows = size; },
  });
  sample(now);
  function windows(count, interval) {
    let resolution;
    for (let i=0; i<count*1500/interval; i++) resolution = sample(now+=interval);
    return [resolution, shadows];
  }
  if (!preset.shadows) {
    windows(3,100);
    assert.deepEqual(windows(40,15), [1,0]);
    continue;
  }
  assert.deepEqual(windows(1,50), [1,1024]);
  assert.deepEqual(windows(1,50), [1,0]);
  assert.deepEqual(windows(1,50), [.8,0]);
  assert.deepEqual(windows(4,15), [.9,0]);
  assert.deepEqual(windows(4,15), [1,0]);
  assert.deepEqual(windows(7,15), [1,0]);
  assert.deepEqual(windows(1,15), [1,1024]);
  assert.deepEqual(windows(8,15), [1,2048]);
}
console.log('Shadow-first reduction, resolution-first recovery and preset limits passed.');
