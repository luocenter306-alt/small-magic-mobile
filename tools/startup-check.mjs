// Exercise the actual published watchdog without waiting for real network timeouts.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = name => readFileSync(new URL('../dist/' + name, import.meta.url), 'utf8');
const light = read('light.html');
assert.doesNotMatch(light, /<script[^>]+src=|<link rel="stylesheet"/i);
for (const started of [false,true,'ready','error']) {
  const source = [...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .find(match => match[1].includes('const downloadTimer'))[1];
  const timers = new Map(), redirects = [], scripts = [], elements = new Map();
  const node = () => ({hidden:true,setAttribute(){},style:{setProperty(){}}});
  const getElementById = id => {
    if (!elements.has(id)) elements.set(id,node());
    return elements.get(id);
  };
  const document = {getElementById,createElement:node,body:{append(){}},head:{append:s=>scripts.push(s)},addEventListener(){}};
  const location = new URL('https://example.org/game/?test=1');
  location.replace = url => redirects.push(url);
  const window = {lightRuntime:'./light.js'};
  runInNewContext(source, {
    URL, location, window, document, navigator:{language:'zh'}, addEventListener(){},
    setInterval(){}, clearInterval(){}, console:{error(){}},
    setTimeout(fn,delay){timers.set(delay,fn);return delay;},
    clearTimeout(id){timers.delete(id);},
  });
  const status = window.bootStatus, help = getElementById('boot-help');
  if (started === 'error') status.downloadFailed(Error('offline'));
  else if (started) status.stage('初始化','Starting');
  if (started === 'ready') status.done();
  assert.equal(help.hidden,started !== 'error');
  timers.get(30000)?.();
  assert.equal(redirects.length + scripts.length,0);
  assert.equal(help.hidden,started === 'ready');
  if (started === 'ready') continue;
  getElementById('boot-retry').onclick();
  if (!started) {
    assert.equal(scripts[0].src,window.lightRuntime);
    status.done();
    status.download(75,100);
    assert.equal(status.downloaded(),false);
  } else {
    assert.equal(redirects[0].pathname,'/game/light.html');
    assert.equal(redirects[0].searchParams.get('test'),'1');
  }
}
console.log('Manual recovery and background download checks passed.');
