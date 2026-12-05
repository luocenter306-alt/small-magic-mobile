import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

// The game always selects complexity 0. Rebuild the vendor archive's offset table
// from its own metadata so the full palm model never travels to the phone.
export function handPack() {
  const read = name => readFileSync(new URL('../public/vendor/hands/' + name, import.meta.url));
  const loader = 'hands_solution_packed_assets_loader.js', data = 'hands_solution_packed_assets.data';
  const source = read(loader).toString(), raw = read(data);
  const match = source.match(/loadPackage\((\{"files":.*\})\);/);
  const meta = JSON.parse(match[1]);
  const pieces = [];
  let offset = 0;
  meta.files = meta.files.filter(f => !f.filename.endsWith('/palm_detection_full.tflite'));
  for (const f of meta.files) {
    const part = raw.subarray(f.start, f.end);
    pieces.push(part);
    f.start = offset;
    f.end = offset += part.length;
  }
  meta.remote_package_size = offset;
  const assets = new Map();
  function group(files) {
    const buffers = Object.values(files);
    const packed = gzipSync(Buffer.concat(buffers), { level: 9 });
    const chunks = [];
    for (let i = 0; i < packed.length; i += 384 * 1024) {
      const bytes = packed.subarray(i, i + 384 * 1024);
      const hash = createHash('sha256').update(bytes).digest('hex');
      assets.set('gesture/' + hash + '.bin', bytes);
      chunks.push([hash, bytes.length]);
    }
    return { files: Object.keys(files).map((name, i) => [name, buffers[i].length]), chunks };
  }
  const runtime = prefix => group(Object.fromEntries(['.js', '.wasm'].map(ext => [prefix + ext, read(prefix + ext)])));
  const manifest = {
    common: group({
      'hands.js': read('hands.js'), 'hands.binarypb': read('hands.binarypb'),
      'hand_landmark_lite.tflite': read('hand_landmark_lite.tflite'),
      [loader]: Buffer.from('// Modified for Small Magic: lite palm model only.\n' + source.replace(match[1], JSON.stringify(meta))),
      [data]: Buffer.concat(pieces),
    }),
    simd: runtime('hands_solution_simd_wasm_bin'), plain: runtime('hands_solution_wasm_bin'),
  };
  return {
    name: 'mobile-hand-pack', apply: 'build',
    config: () => ({ define: { __HAND_PACK__: JSON.stringify(manifest) } }),
    generateBundle() {
      for (const [fileName, source] of assets) this.emitFile({ type: 'asset', fileName, source });
    },
  };
}
