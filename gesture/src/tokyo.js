// Florence's cut (?cleave): in place of the cottage, a small Japanese house of the kind still found in Tokyo's old
// quarters (Yanaka, Asakusa): dark wooden posts on a stone plinth, white plaster and lit shoji between them, a
// veranda along the front, and a heavy roof of grey kawara that sags between ridge and eave and sweeps up at its
// corners. A red torii stands before it, two stone lanterns by the path, and paper lanterns hang from the eaves.
//
// It is built as Blendi's own buildings are (structures.js): every piece a box, each welded to what it touches,
// so the Cleave splits it into beams, tiles and plaster as it does the cottage. (Small Magic is Blendi's, MIT.)
//
// Measures as in `plan`: x east, y north, z up, from the site's middle (the front, with the door, faces y-).
import { Builder } from './physics/builder.ts';

/** @param {{ b: Builder, s: any, G: number, R: () => number }} o */
export function raiseTokyo({ b, s, G, R }) {
  const H = 2.4, A = 3.6; // half the depth and half the length, to the posts' middle lines
  s.foot(-3.9, -2.7, 3.9, 2.7);
  // the plinth: stone all round, that the frame stands on
  for (const e of [-1, 1]) { for (let k = 0; k < 6; k++) s.box('stone', -3.75 + 1.25 * k, e * 2.4 - 0.15, 0, -2.5 + 1.25 * k, e * 2.4 + 0.15, 0.6, { role: 'base' }); for (let k = 0; k < 4; k++) s.box('stone', e * 3.6 - (e > 0 ? 0.15 : 0.1), -2.25 + 1.125 * k, 0, e * 3.6 + (e > 0 ? 0.1 : 0.15), -1.125 + 1.125 * k, 0.6, { role: 'base' }); }
  // the frame: square posts of dark wood, and the beam along their tops
  const post = (x, y) => s.box('timber', x - 0.11, y - 0.11, 0.6, x + 0.11, y + 0.11, 3.0, { role: 'j-post' });
  for (const e of [-1, 1]) { for (let k = 0; k <= 6; k++) post(-A + 1.2 * k, e * H); for (let k = 1; k <= 3; k++) post(e * A, -H + 1.2 * k); }
  for (const e of [-1, 1]) { for (const [xa, xb] of [[-3.72, 0], [0, 3.72]]) s.box('timber', xa, e * H - 0.12, 3.0, xb, e * H + 0.12, 3.2, { role: 'j-beam' }); s.box('timber', e * A - 0.12, -2.28, 3.0, e * A + 0.12, 2.28, 3.2, { role: 'j-beam' }); }
  // between the posts: a dark board skirt, a rail, and above it white plaster or lit shoji; the doors are shoji to the floor
  const bay = (face, k, kind) => {
    const long = face[0] === 'y', e = face[1] === '-' ? -1 : 1, a0 = (long ? -A : -H) + 1.2 * k + 0.11, a1 = a0 + 0.98, w = long ? H : A;
    const put = (mat, za, zb, half, role, aA = a0, aB = a1) => (long ? s.box(mat, aA, e * w - half, za, aB, e * w + half, zb, { role }) : s.box(mat, e * w - half, aA, za, e * w + half, aB, zb, { role }));
    put('timber', 2.72, 2.84, 0.09, 'j-rail');
    put('plaster', 2.84, 3.0, 0.07, 'j-wall');
    // (shoji: paper in panels, a thin bar of wood between each, lit from within)
    const shoji = (za, zb, n) => { const bar = 0.04, h = (zb - za - (n - 1) * bar) / n; for (let i = 0; i < n; i++) { const z = za + i * (h + bar); put('board', z, z + h, 0.035, 'j-shoji'); if (i < n - 1) put('timber', z + h, z + h + bar, 0.045, 'j-kumiko'); } };
    if (kind === 'door') { shoji(0.6, 2.72, 4); return; }
    put('board', 0.6, 1.0, 0.05, 'j-koshi');
    put('timber', 1.0, 1.12, 0.09, 'j-rail');
    if (kind === 'shoji') shoji(1.12, 2.72, 3);
    else put('plaster', 1.12, 2.72, 0.07, 'j-wall');
  };
  for (let k = 0; k < 6; k++) { bay('y-', k, k === 2 || k === 3 ? 'door' : k === 1 || k === 4 ? 'shoji' : 'wall'); bay('y+', k, k === 2 ? 'shoji' : 'wall'); }
  for (let k = 0; k < 4; k++) { bay('x-', k, k === 1 || k === 2 ? 'shoji' : 'wall'); bay('x+', k, k === 1 ? 'shoji' : 'wall'); }
  // the veranda (engawa): boards along the front, level with the plinth's top, on stone feet
  for (let k = 0; k < 6; k++) s.box('board', -3.75 + 1.25 * k, -3.25, 0.48, -2.5 + 1.25 * k, -2.55, 0.6, { role: 'j-engawa', shade: R() });
  for (let k = 0; k < 4; k++) { const x = -3.4 + 2.27 * k; s.box('stone', x - 0.17, -3.1, G, x + 0.17, -2.75, 0.48, { role: 'base' }); }
  // a stone step up to it
  s.box('stone', -0.7, -3.75, G, 0.7, -3.25, 0.28, { role: 'base' });

  // ---------------------------------------------------------------------------------------------- the roof
  // Its section, ridge to eave on either side: z(c) falls steeply off the ridge and ever more gently toward the eave
  // (the kawara roof's sag), then lifts at the tip; and the eave itself lifts toward the corners (the sori).
  const ZR = 5.6, E = 3.55, DROP = 2.45, OVER = 0.95, t = 0.13;
  const zOf = (c) => { const u = c / E; return ZR - DROP * (1.5 * u - 0.5 * u * u); };
  const cAt = (z) => { const f = (ZR - z) / DROP; return E * (1.5 - Math.sqrt(2.25 - 2 * f)); };
  const knots = [0, 0.25, 0.5, 0.75, 1].map((u) => u * E);
  // gables at each end: stepped, white, each step as wide as the roof over it allows; its top carries a purlin
  const purlins = [knots[2], knots[1], knots[0]], tops = [3.55, zOf(knots[2]) - 0.16, zOf(knots[1]) - 0.16, 5.0, zOf(0) - 0.16];
  for (const a of [-A, A]) { let z = 3.2; for (const top of tops) { const w = Math.min(H + 0.1, cAt(top) - 0.02); s.box('plaster', a - 0.1, -w, z, a + 0.1, w, top, { role: 'j-gable' }); z = top; } }
  // a beam along each side on the wall's top, up to the roof's underside, and the purlins from gable to gable
  for (const e of [-1, 1]) for (const [xa, xb] of [[-A + 0.1, 0], [0, A - 0.1]]) s.box('timber', xa, e * H - 0.1, 3.2, xb, e * H + 0.1, zOf(H + 0.1) - 0.02, { role: 'j-beam' });
  for (const c of purlins) for (const e of c ? [-1, 1] : [1]) for (const [xa, xb] of [[-A - 0.1, 0], [0, A + 0.1]]) s.box('timber', xa, e * c - 0.08, zOf(c) - 0.16, xb, e * c + 0.08, zOf(c), { role: 'j-purlin' });
  // the tiles: slabs from knot to knot, a row of them along the roof for each stretch of the section, and a short tip
  const r0 = -A - OVER, r1 = A + OVER, cols = 7, da = (r1 - r0) / cols, capOn = [];
  const lift = (x) => { const v = Math.max(0, (Math.abs(x) - 2.2) / (r1 - 2.2)); return 0.55 * v * v; };
  for (const e of [-1, 1]) for (let k = 0; k < cols; k++) {
    const am = r0 + (k + 0.5) * da, up = lift(am);
    const pts = knots.map((c, i) => [c, zOf(c) + (i === 4 ? up : i === 3 ? up * 0.35 : 0)]);
    pts.push([E + 0.42, zOf(E) + up + 0.16 + up * 0.5]);
    let prev = -1;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ca, za] = pts[i], [cb, zb] = pts[i + 1], L = Math.hypot(cb - ca, zb - za) + 0.03, th = Math.atan2(za - zb, cb - ca), phi = -e * th;
      const n = [0, e * Math.sin(th), Math.cos(th)], mid = [am, e * (ca + cb) / 2 + n[1] * t / 2, (za + zb) / 2 + n[2] * t / 2];
      const id = b.box('tile', s.at(...mid), [da, L, t], { rot: [Math.sin(phi / 2), 0, 0, Math.cos(phi / 2)], role: 'j-kawara', shade: R() });
      const aw = Math.min(A, Math.max(-A, am));
      // nailed to the purlin under each of its ends, to the beam on the wall it passes over, and to the slab before it
      for (const c of [ca, cb]) if (purlins.includes(c)) b.weldToAny(id, s.at(aw, e * c, zOf(c) - 0.08), 0.03);
      if (ca < H && cb > H) b.weldToAny(id, s.at(Math.min(A - 0.2, Math.max(-A + 0.2, am)), e * H, zOf(H + 0.1) - 0.08), 0.03);
      if (prev >= 0) b.weld(prev, id, s.at(am, e * ca, za));
      if (i === 0) capOn.push([id, am, e]);
      prev = id;
    }
  }
  // the ridge: a heavy cap of dark tile along the top, tying both slopes, and at each end a raised onigawara
  const caps = [];
  for (let k = 0; k < cols; k++) {
    const cap = s.box('tile', r0 + k * da, -0.24, ZR + 0.05, r0 + (k + 1) * da, 0.24, ZR + 0.42, { role: 'j-ridge', manual: true });
    for (const [id, am, e] of capOn) if (Math.abs(am - (r0 + (k + 0.5) * da)) < 0.01) b.weld(cap, id, s.at(am, e * 0.12, ZR + 0.06));
    if (k) b.weld(caps[k - 1], cap, s.at(r0 + k * da, 0, ZR + 0.2));
    caps.push(cap);
  }
  for (const [x0, x1, cap] of [[r0 - 0.05, r0 + 0.3, caps[0]], [r1 - 0.3, r1 + 0.05, caps[cols - 1]]]) { const o = s.box('tile', x0, -0.3, ZR + 0.42, x1, 0.3, ZR + 0.95, { role: 'j-ridge', manual: true }); b.weld(o, cap, s.at((x0 + x1) / 2, 0, ZR + 0.42)); }

  // ---------------------------------------------------------------------------------------------- lanterns under the eaves
  for (const x of [-1.2, 1.2]) {
    s.box('timber', x - 0.05, -2.95, 2.9, x + 0.05, -2.51, 3.0, { role: 'j-cord' });
    s.box('timber', x - 0.02, -2.88, 2.66, x + 0.02, -2.84, 2.9, { role: 'j-cord' });
    s.box('board', x - 0.2, -3.06, 2.16, x + 0.2, -2.66, 2.66, { role: 'j-lantern' });
    s.box('timber', x - 0.22, -3.08, 2.1, x + 0.22, -2.64, 2.16, { role: 'j-cord' });
  }
  // ---------------------------------------------------------------------------------------------- two stone lanterns (toro) by the path
  for (const x of [-2.1, 2.1]) {
    const y = -4.6;
    s.box('stone', x - 0.34, y - 0.34, G, x + 0.34, y + 0.34, G + 0.2, { role: 'j-toro' });
    s.box('stone', x - 0.13, y - 0.13, G + 0.2, x + 0.13, y + 0.13, G + 0.95, { role: 'j-toro' });
    s.box('stone', x - 0.3, y - 0.3, G + 0.95, x + 0.3, y + 0.3, G + 1.07, { role: 'j-toro' });
    s.box('board', x - 0.2, y - 0.2, G + 1.07, x + 0.2, y + 0.2, G + 1.45, { role: 'j-lamp' });
    s.box('stone', x - 0.42, y - 0.42, G + 1.45, x + 0.42, y + 0.42, G + 1.6, { role: 'j-toro' });
    s.box('stone', x - 0.12, y - 0.12, G + 1.6, x + 0.12, y + 0.12, G + 1.82, { role: 'j-toro' });
  }
  // ---------------------------------------------------------------------------------------------- the torii, before the house to the west
  {
    const cx = -5.4, cy = -5.2, half = 1.45, P = 0.17;
    for (const e of [-1, 1]) { const x = cx + e * half; s.box('stone', x - 0.3, cy - 0.3, G, x + 0.3, cy + 0.3, G + 0.3, { role: 'j-toro' }); s.box('timber', x - P, cy - P, G + 0.3, x + P, cy + P, G + 4.0, { role: 'j-torii' }); }
    for (const [xa, xb] of [[cx - half - 0.45, cx - half - P], [cx - half + P, cx + half - P], [cx + half + P, cx + half + 0.45]]) s.box('timber', xa, cy - 0.11, G + 3.1, xb, cy + 0.11, G + 3.34, { role: 'j-torii' }); // the nuki, through the pillars
    s.box('timber', cx - 0.12, cy - 0.12, G + 3.34, cx + 0.12, cy + 0.12, G + 4.0, { role: 'j-torii' }); // the gakuzuka, between it and the top
    s.box('timber', cx - half - 0.7, cy - 0.2, G + 4.0, cx + half + 0.7, cy + 0.2, G + 4.26, { role: 'j-torii' }); // the shimaki
    const top = s.box('timber', cx - half - 0.6, cy - 0.24, G + 4.26, cx + half + 0.6, cy + 0.24, G + 4.48, { role: 'j-kasagi' }); // the kasagi
    // its ends sweep up
    for (const e of [-1, 1]) {
      const ang = e * 0.2, x = cx + e * (half + 0.6 + 0.4);
      const id = b.box('timber', s.at(x, cy, G + 4.42), [0.84, 0.48, 0.22], { rot: [0, Math.sin(ang / 2) * -1, 0, Math.cos(ang / 2)], role: 'j-kasagi' });
      b.weld(top, id, s.at(cx + e * (half + 0.6), cy, G + 4.37));
    }
  }
}

/** How the house's pieces are painted (see lookOf in ruin.js): [look, colour], or null if the role is not one of its own. */
export function tokyoLook(r) {
  switch (r) {
    case 'j-post': case 'j-beam': case 'j-rail': case 'j-purlin': return [1, '#3b2618'];
    case 'j-cord': case 'j-kumiko': return [1, '#22160e'];
    case 'j-koshi': return [4, '#3e2b1d'];
    case 'j-engawa': return [4, '#80603e'];
    case 'j-shoji': return [10, '#f6ead2'];
    case 'j-wall': case 'j-gable': return [2, '#f5f2ea'];
    case 'j-kawara': return [3, '#59626d'];
    case 'j-ridge': return [3, '#30353c'];
    case 'j-torii': return [1, '#d4381c'];
    case 'j-kasagi': return [1, '#1d1a19'];
    case 'j-lantern': return [9, '#d3302a'];
    case 'j-lamp': return [10, '#ffd08a'];
    case 'j-toro': return [0, '#a9a397'];
    default: return null;
  }
}
