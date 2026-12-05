// Exercise the actual published watchdog without waiting for real network timeouts.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = name => readFileSync(new URL('../dist/' + name, import.meta.url), 'utf8');
const light = read('light.html');
assert.doesNotMatch(light, /<script[^>]+src=|<link rel="stylesheet"/i);
for (const [file, started, expected] of [
  ['index.html', false, 1], ['index.html', true, 1], ['index.html', 'ready', 0], ['light.html', false, 0],
]) {
  const source = [...read(file).matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .find(match => match[1].includes('const downloadTimer'))[1];
  const timers = new Map(), redirects = [], window = {};
  const location = new URL('https://example.org/game/' + file + '?test=1');
  location.replace = url => redirects.push(url);
  runInNewContext(source, {
    URL, location, window, navigator: { language: 'zh' }, addEventListener() {},
    setInterval() {}, clearInterval() {},
    document: { getElementById: () => ({style:{setProperty(){}}}), addEventListener() {} },
    setTimeout(fn, delay) { timers.set(delay, fn); return delay; },
    clearTimeout(id) { timers.delete(id); },
  });
  if (started) window.bootStatus.stage('初始化', 'Starting');
  if (started === 'ready') window.bootStatus.done();
  assert.equal(timers.has(15000), false);
  timers.get(30000)?.();
  if (expected && !started) window.bootStatus.downloadFailed(new Error('Cancelled by navigation'));
  assert.equal(redirects.length, expected);
  if (expected) {
    assert.equal(redirects[0].pathname, '/game/light.html');
    assert.equal(redirects[0].searchParams.get('test'), '1');
  }
}
console.log('Startup fallback checks passed.');
