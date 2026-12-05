// Builds the block's demo into dist/ (index.html at the top) with the files it loads and their licences:
// `npm install`, then `npm run build`.
import { build } from 'vite';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, 'dist');
execSync(`node "${path.join(here, 'node_modules/vite/bin/vite.js')}" build --config vite.config.mjs`, { cwd: here, stdio: 'inherit' });

// Keep the watchdog independent of external stylesheets, which can delay inline scripts.
const indexPath = path.join(dist, 'index.html');
const original = fs.readFileSync(indexPath, 'utf8');
const cssTag = /<link rel="stylesheet"[^>]*href="\.\/(assets\/[^"]+\.css)"[^>]*>/g;
const html = original.replace(cssTag, (_, file) => {
  const css = fs.readFileSync(path.join(dist, file), 'utf8');
  if (/url\(|<\/style/i.test(css)) throw Error('Check inline CSS paths and escaping');
  return '<style>' + css + '</style>';
});


// A separate classic script needs neither the module download nor module parsing.
// It runs after the cover and error handler exist, even if decorative images are pending.
const lightBuild = await build({
  configFile: path.join(here, 'vite.config.mjs'),
  define: { 'import.meta.env.VITE_INLINE_LIGHT': JSON.stringify('1') },
  build: {
    write: false, copyPublicDir: false, license: false,
    rolldownOptions: { input: path.join(here, 'src/main.js'), output: { format: 'iife', name: 'SmallMagicLight' } },
  },
});
const chunks = lightBuild.output.filter(item => item.type === 'chunk');
if (chunks.length !== 1 || chunks[0].imports.length || chunks[0].dynamicImports.length)
  throw Error('Light startup must be self-contained');
const entry = /<script type="module"[^>]*src="\.\/assets\/[^"]+\.js"><\/script>/;
if (!entry.test(html)) throw Error('Game entry missing');
// The normal build has one ES module. Count decoded stream bytes against its
// build size (HTTP Content-Length can instead describe the compressed transfer).
const src = html.match(entry)[0].match(/src="([^"]+)"/)[1];
const size = fs.statSync(path.join(dist, src)).size;
const loader = `<script>
(async () => {
  const response = await fetch(${JSON.stringify(src)});
  if (!response.ok) throw Error('HTTP ' + response.status);
  const buffers = [];
  let received = 0;
  if (response.body && response.body.getReader) {
    const reader = response.body.getReader();
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      buffers.push(part.value);
      received += part.value.byteLength;
      window.bootStatus.download(received, ${size});
    }
  } else buffers.push(await response.arrayBuffer());
  const url = URL.createObjectURL(new Blob(buffers, {type:'text/javascript'}));
  try { await import(url); } finally { URL.revokeObjectURL(url); }
})().catch(window.bootStatus.downloadFailed);
</script>`;
fs.writeFileSync(indexPath, html.replace(entry, '').replace('</body>', () => loader + '</body>'));
const code = chunks[0].code.replace(/<\/script/gi, '<\\/script');
const light = html.replace(entry, '').replace('</body>', () => '<script>' + code + '</script></body>');
fs.writeFileSync(path.join(dist, 'light.html'), light);

const put = (from, to) => fs.cpSync(path.join(here, from), path.join(dist, to), { recursive: true });
put('LICENSE', 'LICENSE.txt');
// which recordings are there for the page to ask for (none, in a copy of this repo: see MISSING_ASSETS.md)
const audio = path.join(dist, 'audio');
fs.mkdirSync(audio, { recursive: true });
fs.writeFileSync(path.join(audio, 'manifest.json'), `${JSON.stringify(fs.readdirSync(audio).filter((f) => f.endsWith('.ogg')).map((f) => f.slice(0, -4)).sort())}\n`);
put('LICENCE-NOTES.md', 'LICENCE-NOTES.md');
// the destruction engine's own licence and the notices of what it is built on
put('vendor/three-avbd/LICENSE', 'LICENSE-three-avbd.txt');
put('vendor/three-avbd/THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.md');

let bytes = 0;
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else bytes += fs.statSync(p).size;
  }
};
walk(dist);
console.log(`dist: ${(bytes / 1048576).toFixed(1)} MB`);

await import('./tools/startup-check.mjs');
