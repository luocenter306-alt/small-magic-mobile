import { gunzipSync } from 'three/addons/libs/fflate.module.js';

const base = new URL('./vendor/hands/', document.baseURI);
const original = name => new URL(name, base).href;
let prepared;

async function valid(bytes, hash, size) {
  if (!bytes || bytes.byteLength !== size) return false;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, b => b.toString(16).padStart(2, '0')).join('') === hash;
}

// Store raw bytes by digest. Some WebKit builds list Cache Storage entries
// but cannot read their response bodies again after navigation.
function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function openStore() {
  const request = indexedDB.open('small-magic-gestures', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('parts');
  const db = await requestResult(request);
  db.onversionchange = () => db.close();
  return db;
}
function bounded(promise) {
  // A locked or unavailable private database must not hold up camera startup.
  let timer;
  const timeout = new Promise(resolve => { timer = setTimeout(resolve, 1200); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function part(cache, hash, size, progress, signal) {
  const url = new URL('./gesture/' + hash + '.bin', document.baseURI).href;
  try {
    const saved = cache && await bounded(requestResult(cache.transaction('parts').objectStore('parts').get(hash)));
    if (await valid(saved, hash, size)) return saved;
  } catch { /* Storage can be disabled in private browsing. */ }
  for (let attempt = 0; attempt < 3; attempt++) {
    if (signal.aborted) throw new Error('Cancelled');
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener('abort', abort);
    let timer;
    const reset = () => { clearTimeout(timer); timer = setTimeout(abort, attempt === 0 ? 6500 : 12000); };
    reset();
    try {
      progress(0, attempt);
      const response = await fetch(url + (attempt ? '?retry=' + Date.now() : ''), { signal: controller.signal, priority: 'high' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      let bytes;
      if (response.body?.getReader) {
        const reader = response.body.getReader(), buffer = new Uint8Array(size);
        let pos = 0;
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          reset();
          buffer.set(value, pos);
          pos += value.length;
          progress(pos, attempt);
        }
        bytes = buffer.buffer.slice(0, pos);
      } else bytes = await response.arrayBuffer();
      if (!await valid(bytes, hash, size)) throw new Error('Incomplete file');
      // Only persist verified bytes. Storage failures must not block recognition.
      try {
        if (cache) await bounded(requestResult(cache.transaction('parts', 'readwrite').objectStore('parts').put(bytes, hash)));
      } catch { /* Quota exceeded or storage unavailable. */ }
      return bytes;
    } catch (error) {
      abort();
      if (attempt === 2 || signal.aborted) throw error;
      await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }
  }
}

async function prepare(report, signal) {
  if (typeof __HAND_PACK__ === 'undefined') return original;
  // Same SIMD probe as the bundled MediaPipe Hands runtime.
  const simd = WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,10,9,1,7,0,65,0,253,15,26,11]));
  const groups = [__HAND_PACK__.common, simd ? __HAND_PACK__.simd : __HAND_PACK__.plain];
  const jobs = groups.flatMap(g => g.chunks);
  const total = jobs.reduce((n, item) => n + item[1], 0);
  const counts = jobs.map(() => 0), parts = new Map(), urls = new Map();
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.addEventListener('abort', cancel, { once: true });
  let cache, next = 0;
  report({ loaded: 0, total });
  try { cache = await bounded(openStore()); } catch {}
  async function worker() {
    while (next < jobs.length) {
      const i = next++, [hash, size] = jobs[i];
      const update = (n, attempt) => {
        if (controller.signal.aborted) return;
        counts[i] = n;
        report({ loaded: counts.reduce((a,b) => a+b, 0), total, attempt });
      };
      parts.set(hash, await part(cache, hash, size, update, controller.signal));
      update(size, 0);
    }
  }
  try {
    await Promise.all([worker(), worker(), worker()]);
    for (const group of groups) {
      const compressed = new Blob(group.chunks.map(([hash]) => parts.get(hash)));
      const bytes = gunzipSync(new Uint8Array(await compressed.arrayBuffer()));
      let offset = 0;
      for (const [name, length] of group.files) {
        const type = name.endsWith('.js') ? 'text/javascript' : name.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream';
        urls.set(name, URL.createObjectURL(new Blob([bytes.subarray(offset, offset + length)], { type })));
        offset += length;
      }
      if (offset !== bytes.length) throw new Error('Invalid gesture package');
    }
    // Keep the verified URLs for camera restarts within this page.
    return name => urls.get(name) || original(name);
  } catch (error) {
    controller.abort();
    for (const url of urls.values()) URL.revokeObjectURL(url);
    throw error;
  } finally {
    signal.removeEventListener('abort', cancel);
    cache?.close();
  }
}

export async function loadHands(onProgress, signal) {
  if (prepared) return prepared;
  const locate = await prepare(onProgress, signal);
  prepared = locate;
  return locate;
}
