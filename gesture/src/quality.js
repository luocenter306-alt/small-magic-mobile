// Florence's cut: how much the page asks of the machine. Read from the address, and may drop itself if
// a second of frames each take more than 20 ms (a MacBook's retina screen and its integrated GPU, after a cut).
//   &quality=low     drawn at 1x, smaller shadows, one physics step a frame, less dust, lite hand model
//   &quality=high    keep the heavier defaults even on a retina screen
//   &rec             recording-friendly: 30 fps cap, static or no shadows, earlier debris sleep, lite hands
//                    (also the default for ?cleave&clean&hands; &rec=0 turns it off)
//   &pr=1            the view's pixel ratio, overriding the default (1 on a retina screen, else 1.25 at most;
//                    0.75 in &rec unless overridden)
//   &shadow=2048     the size of the sun's shadow map (0, or &shadow=off, turns shadows off)
//   &shadowevery=3   the shadows drawn again every so many frames
//   &handmodel=1     the heavier MediaPipe model (0, the lite one, is the default)
//   &handsize=256    the hand tracker's input, in pixels (the long side)
//   &handfps=20
const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : d);
const flag = (k) => {
  if (!q.has(k)) return null;
  return !['0', 'false', 'off', 'no'].includes((q.get(k) || '1').toLowerCase());
};
const locked = q.has('quality') || q.has('pr');
const wantLow = q.get('quality') === 'low';
const wantHigh = q.get('quality') === 'high';
const retina = typeof devicePixelRatio === 'number' && devicePixelRatio >= 2;
// &rec, or ?cleave&clean&hands (Florence's recording URL) unless &rec=0 or &quality=high
const rec = flag('rec') === true || (flag('rec') !== false && q.has('cleave') && q.has('clean') && q.has('hands') && !wantHigh);
let low = wantLow || rec;

export const QUALITY = {
  get low() { return low; },
  get rec() { return rec; },
  retina,
  // 0: every animation frame; 30 in rec, so a screen recording is not asked to keep up with 60–120
  get fps() { return rec ? 30 : 0; },
  pixelRatio: (capture) => (capture ? 1 : Math.min(devicePixelRatio, num('pr', rec ? (retina ? 0.75 : 1) : (low || (retina && !wantHigh) ? 1 : 1.25)))),
  get shadow() {
    if (q.get('shadow') === 'off') return 0;
    return num('shadow', rec ? 0 : (low || (retina && !wantHigh) ? 2048 : 3072));
  },
  // -1: draw the shadow map once (and after a rebuild); 0: shadows off
  get shadowEvery() {
    if (this.shadow <= 0) return 0;
    if (rec && !q.has('shadowevery')) return -1; // once, then left as they are (static)
    return Math.max(1, Math.round(num('shadowevery', low || (retina && !wantHigh) ? 3 : 2)));
  },
  get shadows() { return this.shadow <= 0 ? 'off' : (this.shadowEvery < 0 ? 'static' : 'live'); },
  get substeps() { return low || rec || (retina && !wantHigh) ? 1 : 2; },
  get cutSubsteps() { return 1; },
  get iterations() { return rec ? 6 : (low || (retina && !wantHigh) ? 8 : 12); },
  get cutIterations() { return rec ? 4 : (low || retina ? 6 : 8); },
  get dust() { return rec ? 0.06 : (low ? 0.1 : (retina && !wantHigh ? 0.14 : 0.22)); },
  get dustPerFrame() { return rec ? 2 : (low ? 4 : 8); },
  handModel: Math.max(0, Math.min(1, Math.round(num('handmodel', 0)))),
  handFps: num('handfps', rec || low || (retina && !wantHigh) ? 15 : 20),
  handSize: Math.max(128, Math.round(num('handsize', rec ? 192 : 256))),
  sleepAfter: rec ? 1.5 : 3.2,
  // earlier, slightly broader freeze/hide of loose debris after a cut
  debrisHideAfter: rec ? 0.45 : 1.0,
  debrisFreezeAfter: rec ? 0.7 : 2.0,
  debrisSmallVol: rec ? 0.035 : 0.02,
  debrisSmallBig: rec ? 0.22 : 0.16,
  debrisTinyVol: rec ? 0.008 : 0.004,
  debrisTinyBig: rec ? 0.1 : 0.07,
  previewWide: rec ? 200 : 320,
};

const hooks = [];
/** Called when the page itself drops to low quality, so the renderer and the shadows can follow. */
export const onQualityChange = (fn) => hooks.push(fn);

let over = 0, dropped = false;
/** One real frame, `ms` milliseconds long. After about a second of frames over 20 ms, quality drops itself. */
export function watchFrame(ms, capture = false) {
  if (capture || locked || dropped || wantHigh || rec) return;
  if (ms > 20) over += ms;
  else over = Math.max(0, over - ms * 0.6);
  if (over >= 1000) {
    dropped = true; low = true; over = 0;
    console.info('quality: low (frames over 20 ms for about a second)');
    for (const fn of hooks) fn();
  }
}
