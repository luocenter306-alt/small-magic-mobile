// Stand-ins, made in code, for the recordings the Cleave plays (glint, slash, shing, clang, bladering, cuthit, slam,
// grind, rockbreak, creaks). The published game lays Sonniss recordings here, which this repo may not carry
// (MISSING_ASSETS.md); without them the Cleave was silent. Each stand-in is only made where its recording is absent,
// so a copy that has fetched the recordings plays those instead. Added for Florence's cut; not part of Small Magic.
export function stubSounds(ctx, buffers) {
  const RATE = ctx.sampleRate;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const make = (secs, fill, ch = 2) => {
    const n = Math.floor(RATE * secs), b = ctx.createBuffer(ch, n, RATE);
    for (let c = 0; c < ch; c++) fill(b.getChannelData(c), c);
    return b;
  };
  // one-pole low-pass and high-pass, in place, with a cutoff that may move (f: a number or a function of t)
  const lowpass = (d, f) => { let y = 0; for (let i = 0; i < d.length; i++) { const fc = typeof f === 'function' ? f(i / RATE) : f, a = 1 - Math.exp(-2 * Math.PI * fc / RATE); y += a * (d[i] - y); d[i] = y; } };
  const highpass = (d, f) => { let y = 0, x0 = 0; const a = Math.exp(-2 * Math.PI * f / RATE); for (let i = 0; i < d.length; i++) { y = a * (y + d[i] - x0); x0 = d[i]; d[i] = y; } };
  // a resonant band-pass (state-variable), cutoff may move
  const band = (d, f, q = 4) => { let lo = 0, bp = 0; for (let i = 0; i < d.length; i++) { const fc = typeof f === 'function' ? f(i / RATE) : f, F = 2 * Math.sin(Math.PI * Math.min(fc, RATE / 6) / RATE); const hi = d[i] - lo - bp / q; bp += F * hi; lo += F * bp; d[i] = bp; } };
  const norm = (d, peak = 0.9) => { let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < d.length; i++) d[i] *= peak / m; };
  const env = (t, att, dec) => (t < att ? t / att : Math.exp(-(t - att) / dec));
  const want = {
    // a soft glittering shimmer: high partials that drift and flicker, over a breath of air
    glint: () => make(3, (d, c) => {
      const parts = [2093, 2637, 3136, 3951, 5274].map((f) => [f * (1 + (rnd() - 0.5) * 0.01), rnd() * 6.28, 3 + rnd() * 6]);
      for (let i = 0; i < d.length; i++) { const t = i / RATE; let v = 0; for (const [f, ph, tr] of parts) v += Math.sin(6.283 * f * t + ph + c) * (0.6 + 0.4 * Math.sin(6.283 * tr * t + ph)); d[i] = v * 0.12 + (rnd() * 2 - 1) * 0.05; }
      const n = new Float32Array(d.length); for (let i = 0; i < n.length; i++) n[i] = rnd() * 2 - 1; band(n, 6000, 2); for (let i = 0; i < d.length; i++) d[i] = (d[i] + n[i] * 0.15) * env(i / RATE, 0.3, 1.2); norm(d, 0.7);
    }),
    // a whoosh: air torn, its pitch rising fast and falling away
    slash: () => make(0.7, (d) => { for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1; band(d, (t) => 400 + 5200 * Math.sin(Math.min(1, t / 0.5) * Math.PI) ** 2, 2.5); for (let i = 0; i < d.length; i++) { const t = i / RATE; d[i] *= Math.sin(Math.min(1, t / 0.55) * Math.PI) ** 1.5; } norm(d, 0.95); }),
    // steel drawn across steel: a bright scrape that rises
    shing: () => make(0.8, (d, c) => {
      for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
      band(d, (t) => 3000 + 3500 * Math.min(1, t / 0.35), 18);
      for (let i = 0; i < d.length; i++) { const t = i / RATE, f = 3400 + 2600 * Math.min(1, t / 0.3); d[i] = d[i] * 0.8 + Math.sin(6.283 * f * t + c) * 0.25; d[i] *= env(t, 0.12, 0.22); }
      norm(d, 0.85);
    }),
    // steel struck once: inharmonic partials ringing down
    clang: () => make(1.4, (d, c) => { const f0 = 640; const ps = [[1, 1, 0.5], [2.76, 0.6, 0.35], [5.4, 0.4, 0.22], [8.93, 0.25, 0.12], [13.3, 0.15, 0.07]]; for (let i = 0; i < d.length; i++) { const t = i / RATE; let v = 0; for (const [k, a, dec] of ps) v += a * Math.sin(6.283 * f0 * k * t + c * 0.3) * Math.exp(-t / dec); d[i] = v + (t < 0.01 ? (rnd() * 2 - 1) * (1 - t / 0.01) : 0); } norm(d, 0.8); }),
    // the blade ringing on: one high clear note, beating slowly
    bladering: () => make(1.6, (d, c) => { for (let i = 0; i < d.length; i++) { const t = i / RATE; d[i] = (Math.sin(6.283 * 2480 * t) + 0.8 * Math.sin(6.283 * (2487 + c * 2) * t) + 0.2 * Math.sin(6.283 * 4960 * t)) * env(t, 0.05, 0.5); } norm(d, 0.7); }),
    // the cut landing: a deep heavy hit, a drop in pitch, with a crack on top
    cuthit: () => make(1.6, (d) => {
      const n = new Float32Array(d.length); for (let i = 0; i < n.length; i++) n[i] = rnd() * 2 - 1; lowpass(n, (t) => 4000 * Math.exp(-t / 0.05) + 200);
      let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / RATE, f = 38 + 90 * Math.exp(-t / 0.08); ph += 6.283 * f / RATE; d[i] = Math.sin(ph) * env(t, 0.004, 0.45) * 1.2 + n[i] * env(t, 0.002, 0.18) * 0.9; }
      norm(d, 0.95);
    }),
    // something heavy coming down
    slam: () => make(1.2, (d) => { const n = new Float32Array(d.length); for (let i = 0; i < n.length; i++) n[i] = rnd() * 2 - 1; lowpass(n, 700); let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / RATE; ph += 6.283 * (45 + 40 * Math.exp(-t / 0.06)) / RATE; d[i] = Math.sin(ph) * env(t, 0.003, 0.3) + n[i] * 2.5 * env(t, 0.002, 0.15); } norm(d, 0.9); }),
    // stone grinding on stone: a low rough rumble that stutters
    grind: () => make(3, (d) => { let b = 0; for (let i = 0; i < d.length; i++) { b = (b + 0.02 * (rnd() * 2 - 1)) / 1.02; d[i] = b; } lowpass(d, 380); highpass(d, 40); let g = 0.5; for (let i = 0; i < d.length; i++) { if (i % 256 === 0) g += (rnd() - 0.5) * 0.4; g = Math.min(1.2, Math.max(0.2, g)); d[i] *= g; } norm(d, 0.85); }),
    // masonry breaking: a scatter of cracks and knocks
    rockbreak: () => make(1.6, (d) => {
      for (let k = 0; k < 46; k++) { const at = Math.floor(RATE * 1.3 * rnd() ** 1.6), len = Math.floor(RATE * (0.01 + 0.05 * rnd())), amp = 0.3 + 0.7 * rnd(), f = 300 + 2500 * rnd() ** 2;
        for (let i = 0; i < len && at + i < d.length; i++) { const t = i / RATE; d[at + i] += amp * (rnd() * 2 - 1 + 0.6 * Math.sin(6.283 * f * t)) * Math.exp(-t / (len / RATE / 3)); } }
      lowpass(d, 3000); norm(d, 0.8);
    }),
    // timber straining: a slow, low, rough groan
    creaks: () => make(1.6, (d) => { let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / RATE, f = 110 + 35 * Math.sin(6.283 * 0.9 * t) + 10 * (rnd() - 0.5); ph += 6.283 * f / RATE; d[i] = (((ph / 6.283) % 1) * 2 - 1) * (0.6 + 0.4 * Math.sin(6.283 * 23 * t)) * env(t, 0.2, 0.6); } band(d, 900, 3); norm(d, 0.6); }),
  };
  const made = [];
  for (const [name, fn] of Object.entries(want)) if (!buffers[name]) { buffers[name] = fn(); made.push(name); }
  if (made.length) console.info(`Sound: the Cleave's missing recordings stood in for by sound made in code (${made.join(', ')})`);
}
