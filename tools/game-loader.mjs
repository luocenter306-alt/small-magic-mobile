// Inlined by the build so the first network request is the game itself.
export async function loadGame(src, size, digest) {
  const status = window.bootStatus;
  const result = request => new Promise((resolve,reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const bounded = promise => Promise.race([promise, new Promise(resolve => setTimeout(resolve, 400))]);
  async function valid(data) {
    if (data?.byteLength !== size) return false;
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
    return Array.from(hash, b => b.toString(16).padStart(2,'0')).join('') === digest;
  }
  let db, bytes;
  try {
    const request = indexedDB.open('small-magic-game', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('build');
    db = await bounded(result(request));
    if (db) {
      const saved = await bounded(result(db.transaction('build').objectStore('build').get('current')));
      if (await valid(saved)) bytes = saved;
    }
  } catch { /* Private storage is optional. */ }
  if (!bytes) {
    const response = await fetch(src, {priority:'high'});
    if (!response.ok) throw Error('HTTP ' + response.status);
    if (response.body?.getReader) {
      const reader = response.body.getReader(), buffer = new Uint8Array(size);
      let received = 0;
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        buffer.set(part.value, received);
        received += part.value.length;
        status.download(received, size);
      }
      if (received !== size) throw Error('Incomplete game download');
      bytes = buffer.buffer;
    } else bytes = await response.arrayBuffer();
    if (crypto.subtle && !await valid(bytes)) throw Error('Game download failed verification');
    try { db?.transaction('build','readwrite').objectStore('build').put(bytes,'current'); } catch {}
  }
  db?.close();
  if (!status.downloaded()) return;
  const url = URL.createObjectURL(new Blob([bytes], {type:'text/javascript'}));
  try { await import(url); } finally { URL.revokeObjectURL(url); }
}
