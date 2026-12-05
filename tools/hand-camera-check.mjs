// Run against a served build with a local photo containing a clearly visible hand.
// node tools/hand-camera-check.mjs <game-url> <photo.jpg> [webkit|chromium]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, webkit } from 'playwright-core';

const [url, photo, engine = 'webkit'] = process.argv.slice(2);
const browser = await (engine === 'webkit' ? webkit : chromium).launch({
  executablePath: process.env.TEST_BROWSER || undefined,
  args: engine === 'chromium' ? ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [],
});
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 420 }, hasTouch: true, isMobile: true });
  // Replace only the camera source. The game still runs the shipped model and draws its fingertip.
  await page.addInitScript(src => {
    const image = new Image();
    image.src = 'data:image/jpeg;base64,' + src;
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => {
      await image.decode();
      return { getTracks: () => [], getVideoTracks: () => [] };
    } } });
    Object.defineProperties(HTMLVideoElement.prototype, {
      srcObject: { set() {} }, play: { value: async () => {} }, readyState: { get: () => 4 },
      videoWidth: { get: () => image.width }, videoHeight: { get: () => image.height },
      currentTime: { get: () => performance.now() / 1000 },
    });
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function(source, ...args) {
      return draw.call(this, source instanceof HTMLVideoElement ? image : source, ...args);
    };
  }, readFileSync(photo).toString('base64'));

  let missing, block = true, requests = [];
  await page.route('**/gesture/**', route => {
    const key = route.request().url().split('?')[0];
    requests.push(key);
    missing ??= key;
    return block && key === missing ? route.abort() : route.continue();
  });
  const click = selector => page.locator(selector).evaluate(button => button.click());
  const camera = '[data-action=camera]';
  const detected = () => page.locator('.hand-skeleton:not([hidden])').waitFor({ timeout: 60000 });
  async function start() {
    await page.goto(url);
    await page.waitForFunction(() => window.lab?.ready, null, { timeout: 60000 });
    await click('#begin');
    await click(camera);
  }
  await start();
  if (new URL(url).pathname.endsWith('/light.html')) {
    const result = await page.evaluate(() => {
      const { ruin, world, THREE } = window.lab;
      const before = ruin.memory.pos.slice();
      ruin.blast(new THREE.Vector3(-22, world.ground(-22,17)+3, 17), 10, 2);
      if (ruin.moving <= 240) return false;
      for (let i=0; i<30; i++) {
        ruin.update(1/60);
        if (ruin.stepped > 240) return false;
      }
      const moved = ruin.memory.pos.some((v,i) => Math.abs(v-before[i]) > .1);
      const broken = ruin.broken;
      ruin.reset();
      return moved && broken > 0 && !ruin.broken && ruin.memory.pos.every((v,i) => v === before[i]);
    });
    assert.ok(result, 'Light buildings must break, move and reset');
  }
  await page.locator('.camera-error').waitFor({ timeout: 60000 });
  assert.equal(requests.filter(key => key === missing).length, 3);
  block = false;
  requests = [];
  await click('#hand-camera button:not(.dismiss-error)');
  await detected();
  assert.ok(await page.locator('.hand-skeleton').evaluate(canvas => {
    const pixels = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    return pixels.some((value,i) => i % 4 === 3 && value > 0);
  }), 'Detected hand must draw a visible skeleton');
  assert.ok(requests.includes(missing));
  console.log('Recovered and detected a hand after retry, requests:', requests.length);
  await click(camera);
  await click(camera);
  await detected();
  requests = [];
  await start();
  await detected();
  assert.equal(requests.length, 0, 'Reload should use the saved model');
  console.log('Camera reopen and cached recognition passed.');
} finally {
  await browser.close();
}
