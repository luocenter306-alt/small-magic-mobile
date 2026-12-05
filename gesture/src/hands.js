// ?hands uses the webcam. Open a palm to hold the selected spell, close it or flick down to release.
// Cleave keeps its own pinch-and-draw controls below.
//
// Tracking is MediaPipe Hands (Apache-2.0), bundled under public/vendor/hands and loaded from there, nothing from
// other hosts. It is set up, and the pinch, fist and smoothing are read, as in Florence's Fog Mirror
// (prototypes/fog-mirror/dev/index.html): one hand, model 1, detection 0.6, tracking 0.5; a pinch is the thumb and index
// tips within PINCH_DOWN of the palm's size and let go past PINCH_UP; a fist is every fingertip nearer the wrist than its
// middle joint; the point is eased twice (EASE1, EASE2); a pinch let go for RELEASE_FRAMES frames and RELEASE_MS ms is let go.
//
// The gestures (each read on the hand as seen in a mirror, as a selfie is):
//   an open palm, raised and held still PALM_MS     the Cleave is taken out (time stops): as the first click
//   a confirmed pinch (even with no palm-aim first)  starts the cut; let the pinch go and it falls
//   then, a pinch held PINCH_FRAMES, moved           draws the cut where it goes; let the pinch go and it falls
//   a fist held FIST_MS                               the house is built again: as R
//   an open hand (not a pinch, not a fist) at the camera region's edge
//                                                     turns the view that way; the middle does not
//   (&swipe: a fast swipe of the index also draws; off by default — it fired before a pinch, Florence, 2 Dec)
// The mouse goes on working as before. C shows or hides the preview (?clean starts with it hidden).
import { QUALITY } from './quality.js';

const CFG = {
  // a pinch: thumb tip to index tip, over a tilt-stable palm width (the larger of wrist→index MCP and index MCP→pinky
  // MCP, in 3D). Held PINCH_FRAMES frames; two missed frames do not start the count over. Hysteresis (pinchoff above
  // pinchon) keeps a near-pinch from firing on its own; swipe stays off unless &swipe.
  pinchDown: 0.30, pinchUp: 0.45, pinchFrames: 3, minConf: 0.35,
  ease1: 0.65, ease2: 0.40, releaseMs: 250, releaseFrames: 2, freshMs: 300,
  // the Cleave's own
  palmMs: 300, palmStill: 0.9, minSize: 0.09, aimSettleMs: 180, swipeStart: 1.6, swipeFrames: 2, swipeStop: 0.45,
  swipeStopMs: 90, swipeMinTravel: 0.18, swipeMaxMs: 1600, fistMs: 1000, coolMs: 350, resetCoolMs: 2200,
  // where the hand is put on the screen. The camera's view is mapped about (cx, cy); REGION of it each way fills the
  // screen. GAIN > 1 needs less movement for the same reach. YOFF moves the point down (halves of the screen's height);
  // XOFF moves it right. A hand in the middle of the camera is the middle of the screen when both are 0, except YOFF
  // (a comfortable laptop height sits high in the camera). &yoff=0.3&xoff=0.1&gain=1.2&pinchon=0.30&pinchoff=0.45
  // (the dashed box is most of the camera: about 90% across, and down to the lower part of the frame. cy is set so
  // the mapping's middle — and so the cursor's height, with yoff 0.3 — stays where it was when region was 0.36)
  region: 0.45, gain: 1, yoff: 0.3, xoff: 0, cx: 0.5, cy: 0.527,
  // view turning is off unless &turn (Florence, 2 Dec: the edge gesture was not working well). With &turn, an open
  // hand in the outer TURNZONE of the camera box turns the view; speed is at the rim, in rad/s
  turnZone: 0, turnSpeed: 1.1,
  swipe: false,
};
{
  const q = new URLSearchParams(location.search);
  CFG.swipe = q.has('swipe');
  CFG.debug = q.has('debug');
  const alias = { pinchon: 'pinchDown', pinchoff: 'pinchUp', turnzone: 'turnZone', turnspeed: 'turnSpeed' };
  for (const k of ['yoff', 'xoff', 'gain', 'cx', 'cy', 'region', 'pinchon', 'pinchoff', 'turnzone', 'turnspeed']) {
    if (q.has(k) && Number.isFinite(Number(q.get(k)))) CFG[alias[k] ?? k] = Number(q.get(k));
  }
  // only an explicit &turn enables it; a leftover &turnzone= in the address is not enough
  const turnOn = q.has('turn') && !['0', 'false', 'off', 'no'].includes((q.get('turn') || '1').toLowerCase());
  if (turnOn) { if (!q.has('turnzone')) CFG.turnZone = 0.2; }
  else CFG.turnZone = 0;
}
const FIST = [[8, 6], [12, 10], [16, 14], [20, 18]];
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];

export function createHands({ spells, cleave, reset, clean = false, sim = false, base = './vendor/hands/' }) {
  const S = {
    status: sim ? 'simulated' : 'starting', pts: null, t: 0, size: 0, ratio: 9, pinch: false, fist: false, palm: false, indexExt: false,
    physicalLeft: false, releasedAt: -Infinity, mode: 'idle', palmSince: 0, fistSince: 0, coolUntil: 0, resetUntil: 0, aimAt: 0, swipeRun: 0, slowSince: 0, drawFrom: 0, travel: 0,
    raw: null, brush: null, hist: [], speed: 0, relCount: 0, relSince: 0, pinchRun: 0, pinchMiss: 0, score: 1, log: [], cuts: 0, resets: 0, aims: 0,
    turn: { x: 0, y: 0 }, wantTurn: { x: 0, y: 0 }, pinchGo: false, pinchWait: 0,
  };
  const queue = [];
  let pulse = 0, sideVotes = 0, sideKnown = false;
  let selected = spells.selectedKey, lastGood = -Infinity, closedFrames = 0;
  const wrist = [];
  function stopCast(commit) {
    if (S.mode === 'charge') {
      spells.gestureEnd(commit);
      if (commit) { S.releasedAt = S.t; S.coolUntil = S.t + 450; }
      S.mode = 'idle';
    }
    S.palmSince = 0; closedFrames = 0; wrist.length = 0;
  }
  function syncSpell() {
    // Reset and reselect can clear the spell without changing its key.
    if (selected === spells.selectedKey && !(S.mode === 'charge' && !spells.gesturing)) return;
    if (pulse || S.mode === 'draw') spells.release();
    stopCast(false);
    selected = spells.selectedKey;
    pulse = queue.length = 0;
    S.mode = 'idle'; S.pinchGo = false; S.fistSince = 0;
    S.wantTurn.x = S.wantTurn.y = 0;
  }
  function expire(now) {
    if (now - lastGood <= CFG.freshMs) return;
    if (selected !== 'cleave') stopCast(false);
    S.pts = null; S.palm = S.fist = S.pinch = false;
    S.raw = S.brush = null; S.hist.length = 0;
    sideKnown = false; sideVotes = 0;
  }
  function castFrame(now, open, closed, y) {
    if (S.mode !== 'charge') {
      if (!open || now < S.coolUntil) { S.palmSince = 0; return; }
      S.palmSince ||= now;
      if (now - S.palmSince < 200) return;
      spells.gestureStart(); S.mode = 'charge'; S.palmSince = 0;
    }
    closedFrames = closed ? closedFrames + 1 : 0;
    // Track the wrist, so curling fingers alone cannot look like a downward flick.
    wrist.push({ now, y });
    while (now - wrist[0].now > 180) wrist.shift();
    const flick = wrist.length >= 3 && y - wrist[0].y > Math.max(0.16, S.size * 0.9);
    if (closedFrames >= 2 || flick) stopCast(true);
  }
  const say = (what) => { S.log.push(`${Math.round(S.t)} ${what}`); if (S.log.length > 40) S.log.shift(); };

  // ---------------------------------------------------------------------------------------------- the preview
  const box = document.createElement('div');
  box.id = 'hands';
  box.innerHTML = '<canvas width="320" height="240"></canvas><div class="said"></div>';
  document.body.append(box);
  const cv = box.querySelector('canvas'), cx = cv.getContext('2d'), said = box.querySelector('.said');
  if (QUALITY.rec) {
    const w = QUALITY.previewWide, h = Math.round(w * 0.75);
    box.style.width = w + 'px';
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
  }
  // (Florence: the camera is to be seen the whole time the hands are playing, ?clean too; C hides it, and shows it again)
  let shown = true;
  box.hidden = !shown;
  addEventListener('keydown', (e) => { if (e.code === 'KeyC' && !e.repeat) { shown = !shown; box.hidden = !shown; } });
  const video = document.createElement('video');
  video.playsInline = true; video.muted = true;

  const draw = () => {
    if (!shown) return;
    const W = cv.width, H = cv.height;
    cx.save(); cx.clearRect(0, 0, W, H); cx.fillStyle = 'rgba(10,12,20,0.55)'; cx.fillRect(0, 0, W, H);
    if (video.readyState >= 2) { cx.translate(W, 0); cx.scale(-1, 1); cx.drawImage(video, 0, 0, W, H); cx.setTransform(1, 0, 0, 1, 0, 0); }
    // (the part of the view that is mapped onto the screen)
    const r = CFG.region / CFG.gain, x0 = CFG.cx + (-1 - CFG.xoff) * r, y0 = CFG.cy + (-1 - CFG.yoff) * r, rw = 2 * r * W, rh = 2 * r * H;
    const showTurn = CFG.turnZone > 0, zx = showTurn ? CFG.turnZone * rw : 0, zy = showTurn ? CFG.turnZone * rh : 0;
    // (the outer bands where an open hand turns the view: clearly marked inside the control box)
    if (showTurn) {
      cx.fillStyle = 'rgba(255,241,201,0.28)'; cx.fillRect(x0 * W, y0 * H, zx, rh); cx.fillRect(x0 * W + rw - zx, y0 * H, zx, rh);
      cx.fillStyle = 'rgba(255,241,201,0.16)'; cx.fillRect(x0 * W + zx, y0 * H, rw - 2 * zx, zy); cx.fillRect(x0 * W + zx, y0 * H + rh - zy, rw - 2 * zx, zy);
      cx.strokeStyle = 'rgba(255,241,201,0.55)'; cx.lineWidth = 1; cx.setLineDash([3, 3]);
      cx.strokeRect(x0 * W + zx, y0 * H + zy, rw - 2 * zx, rh - 2 * zy);
      cx.setLineDash([]);
    }
    cx.strokeStyle = 'rgba(255,241,201,0.55)'; cx.lineWidth = 2; cx.setLineDash([5, 4]); cx.strokeRect(x0 * W, y0 * H, rw, rh); cx.setLineDash([]);
    const arrow = (ax, ay, dir, amt, big) => {
      if (amt < 0.04) return;
      const s = (big ? 9 : 6) + (big ? 10 : 6) * Math.min(1, amt);
      cx.fillStyle = `rgba(255,241,201,${0.35 + 0.5 * Math.min(1, amt)})`;
      cx.beginPath();
      if (dir === 'r') { cx.moveTo(ax - s, ay - s); cx.lineTo(ax + s, ay); cx.lineTo(ax - s, ay + s); }
      else if (dir === 'l') { cx.moveTo(ax + s, ay - s); cx.lineTo(ax - s, ay); cx.lineTo(ax + s, ay + s); }
      else if (dir === 'd') { cx.moveTo(ax - s, ay - s); cx.lineTo(ax, ay + s); cx.lineTo(ax + s, ay - s); }
      else { cx.moveTo(ax - s, ay + s); cx.lineTo(ax, ay - s); cx.lineTo(ax + s, ay + s); }
      cx.fill();
    };
    if (showTurn) {
      arrow(x0 * W + rw - zx * 0.5, y0 * H + rh * 0.5, 'r', Math.max(0, S.turn.x), true);
      arrow(x0 * W + zx * 0.5, y0 * H + rh * 0.5, 'l', Math.max(0, -S.turn.x), true);
      arrow(x0 * W + rw * 0.5, y0 * H + zy * 0.5, 'u', Math.max(0, -S.turn.y), false);
      arrow(x0 * W + rw * 0.5, y0 * H + rh - zy * 0.5, 'd', Math.max(0, S.turn.y), false);
    }
    if (S.pts && S.t - S.seen < CFG.freshMs) {
      const P = S.pts.map((p) => [p.x * W, p.y * H]);
      cx.lineWidth = 2; cx.strokeStyle = S.mode === 'draw' ? '#ffd76a' : S.fist ? '#ff7a6a' : S.palm ? '#9fe8a0' : '#ffffff';
      cx.beginPath(); for (const [a, b] of BONES) { cx.moveTo(...P[a]); cx.lineTo(...P[b]); } cx.stroke();
      cx.fillStyle = '#ffffff'; for (const [x, y] of P) { cx.beginPath(); cx.arc(x, y, 2.2, 0, 6.283); cx.fill(); }
      // the pinch: a ring on the thumb and index, white until the pinch is held long enough, then gold
      { const mx = (P[4][0] + P[8][0]) / 2, my = (P[4][1] + P[8][1]) / 2;
        cx.strokeStyle = cx.fillStyle = S.pinch ? '#ffd76a' : '#ffffff'; cx.lineWidth = S.pinch ? 3.5 : 2;
        cx.beginPath(); cx.moveTo(...P[4]); cx.lineTo(...P[8]); cx.stroke();
        cx.beginPath(); cx.arc(mx, my, 13, 0, 6.283); cx.stroke();
        cx.beginPath(); cx.arc(mx, my, S.pinch ? 5 : 3.5, 0, 6.283); cx.fill(); }
      if (S.brush) { cx.fillStyle = S.pinch || S.mode === 'draw' ? '#ffd76a' : '#fff1c9'; cx.beginPath(); cx.arc(S.brush.x * W, S.brush.y * H, 5, 0, 6.283); cx.fill(); }
      // a ring that fills while a palm or a fist is held
      const held = S.palmSince ? (S.t - S.palmSince) / CFG.palmMs : S.fistSince ? (S.t - S.fistSince) / CFG.fistMs : 0;
      if (held > 0) { cx.strokeStyle = S.palmSince ? '#9fe8a0' : '#ff7a6a'; cx.lineWidth = 4; cx.beginPath(); cx.arc(W - 18, 18, 11, -1.571, -1.571 + 6.283 * Math.min(1, held)); cx.stroke(); }
    }
    if (CFG.debug && S.pts && S.t - S.seen < CFG.freshMs) {
      cx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
      const label = S.ratio.toFixed(2) + (S.pinch ? ' pinch' : '');
      const tw = cx.measureText(label).width + 8;
      cx.fillStyle = 'rgba(0,0,0,0.5)'; cx.fillRect(4, H - 18, tw, 14);
      cx.fillStyle = S.pinch ? '#ffd76a' : '#fff1c9';
      cx.fillText(label, 8, H - 7);
    }
    cx.restore();
    const phase = cleave?.phase ?? 'idle';
    said.textContent = S.status !== 'tracking' && S.status !== 'simulated' ? S.status
      : !S.pts || S.t - S.seen > CFG.freshMs ? '请将手放入画面' : selected !== 'cleave'
      ? (S.mode === 'charge' ? '握拳或快速下挥释放' : S.t - S.releasedAt < 450 ? '已释放' : '张开手掌施法')
      : S.mode === 'draw' ? (S.drawBy === 'pinch' ? '松开捏合，释放斩击' : '快速挥手')
      : S.pinch ? '保持捏合' : phase === 'aim' ? (CFG.swipe ? '捏合划线，或快速挥手' : '拇指和食指捏合后划线') : phase === 'idle' ? (S.fistSince ? '保持握拳重建场景' : '抬手张掌') : '';
  };

  // ---------------------------------------------------------------------------------------------- what the hand is doing
  const clamp1 = (v) => Math.max(-1, Math.min(1, v));
  const toScreen = (p) => [clamp1(((p.x - CFG.cx) / CFG.region) * CFG.gain + CFG.xoff), clamp1(((p.y - CFG.cy) / CFG.region) * CFG.gain + CFG.yoff)];
  /** One frame of landmarks (MediaPipe's, normalised 0..1, as the camera sees them), at `now` ms. `score` is the model's confidence, 0..1. */
  function frame(lm, now, aspect = 4 / 3, score = 1, label = null) {
    syncSpell(); expire(now);
    if (!lm) { closedFrames = 0; wrist.length = 0; }
    S.t = now; S.score = score;
    if (!lm) { if (S.mode === 'draw' && now - S.seen > CFG.freshMs) up('hand lost'); S.palmSince = 0; S.fistSince = 0; S.pinchRun = 0; S.pinchMiss = 0; S.wantTurn.x = S.wantTurn.y = 0; return; }
    // (mirrored, as a selfie; distances in heights of the frame, so a hand is the same size whichever way it turns)
    const pts = lm.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z ?? 0 }));
    S.aspect = aspect;
    // 2D and 3D distances (MediaPipe's z is in about the same units as x, from the wrist)
    const d = (a, b) => Math.hypot((pts[a].x - pts[b].x) * aspect, pts[a].y - pts[b].y);
    const d3 = (a, b) => Math.hypot((pts[a].x - pts[b].x) * aspect, pts[a].y - pts[b].y, (pts[a].z ?? 0) - (pts[b].z ?? 0));
    // palm scale that does not shrink when the hand tilts toward the camera: the larger of wrist→index MCP and the
    // palm's width (index MCP→pinky MCP). Wrist→middle MCP alone was shortening, and a real pinch then looked open.
    const size = Math.max(d3(0, 5), d3(5, 17), 1e-6);
    S.size = size; S.ratio = d3(4, 8) / size;
    S.fist = FIST.every(([tip, mid]) => d(tip, 0) < d(mid, 0));
    // a pinch: below PINCH_DOWN for a few frames, let go past PINCH_UP. Two missed frames do not restart the count.
    // Confidence is only a soft gate (a raised or tilted hand often sits under 0.7 and used to drop the pinch).
    const sure = size >= CFG.minSize && score >= CFG.minConf;
    if (sure) {
      lastGood = now;
      // MediaPipe assumes mirrored input. The camera canvas is unmirrored.
      if (label === 'Right' || label === 'Left') {
        const left = label === 'Right';
        sideVotes = left === S.physicalLeft ? 0 : sideVotes + 1;
        if (!sideKnown || sideVotes >= 4) { S.physicalLeft = left; sideKnown = true; sideVotes = 0; }
      }
    }
    const pinchLikely = !S.fist && size >= CFG.minSize && S.ratio < CFG.pinchDown;
    if (S.pinch) {
      if (S.fist || S.ratio >= CFG.pinchUp) { S.pinch = false; S.pinchRun = 0; S.pinchMiss = 0; }
    } else if (pinchLikely) {
      S.pinchMiss = 0;
      S.pinchRun += 1;
      if (S.pinchRun >= CFG.pinchFrames) S.pinch = true;
    } else {
      S.pinchMiss += 1;
      if (S.pinchMiss > 2) S.pinchRun = Math.max(0, S.pinchRun - 1);
    }
    S.indexExt = d(8, 0) > d(6, 0);
    S.palm = !S.fist && !S.pinch && FIST.every(([tip, mid]) => d(tip, 0) > d(mid, 0) * 1.12) && d(4, 17) / size > 0.85 && S.ratio > 0.5;
    S.pts = pts; S.seen = now;
    const near = size > CFG.minSize;
    // the point: between thumb and index while pinched, else the index tip; eased twice, as the Fog Mirror's pen
    const tip = S.pinch ? { x: (pts[4].x + pts[8].x) / 2, y: (pts[4].y + pts[8].y) / 2 } : { x: pts[8].x, y: pts[8].y };
    S.hist.push({ t: now, x: tip.x, y: tip.y }); while (S.hist.length > 12) S.hist.shift();
    const back = S.hist.find((h) => now - h.t <= 120) ?? S.hist[0];
    S.speed = now > back.t ? Math.hypot((tip.x - back.x) * aspect, tip.y - back.y) / ((now - back.t) / 1000) : 0;
    if (!S.raw) { S.raw = { ...tip }; S.brush = { ...tip }; }
    const swiping = S.mode === 'draw' && S.drawBy === 'swipe';
    S.raw.x += (tip.x - S.raw.x) * (swiping ? 0.85 : CFG.ease1); S.raw.y += (tip.y - S.raw.y) * (swiping ? 0.85 : CFG.ease1);
    S.brush.x += (S.raw.x - S.brush.x) * (swiping ? 0.7 : CFG.ease2); S.brush.y += (S.raw.y - S.brush.y) * (swiping ? 0.7 : CFG.ease2);

    if (selected !== 'cleave') {
      if (!sure) { S.palmSince = closedFrames = 0; wrist.length = 0; return; }
      const folded = FIST.filter(([tip, mid]) => d(tip, 0) < d(mid, 0) * 1.05).length;
      const extended = FIST.filter(([tip, mid]) => d(tip, 0) > d(mid, 0) * 1.16).length;
      S.fist = folded >= 3;
      S.palm = extended >= 3 && S.ratio > 0.48 && !S.pinch;
      castFrame(now, S.palm, S.fist, pts[0].y);
      return;
    }
    const phase = cleave.phase;
    const pr = CFG.region / CFG.gain, px0 = CFG.cx + (-1 - CFG.xoff) * pr, py0 = CFG.cy + (-1 - CFG.yoff) * pr;
    const palmU = ((pts[0].x + pts[9].x) * 0.5 - px0) / (2 * pr), palmV = ((pts[0].y + pts[9].y) * 0.5 - py0) / (2 * pr);
    const band = (t, z) => { const zz = Math.min(0.49, Math.max(0.01, z)); if (t < zz) return -Math.min(1, (zz - t) / zz); if (t > 1 - zz) return Math.min(1, (t - (1 - zz)) / zz); return 0; };
    const inTurn = CFG.turnZone > 0 && (Math.abs(band(palmU, CFG.turnZone)) > 0 || Math.abs(band(palmV, CFG.turnZone)) > 0);
    // a fist held: built again (not while a cut is being drawn)
    if (S.fist && near && S.mode !== 'draw') { S.fistSince ||= now; if (now - S.fistSince >= CFG.fistMs && now > S.resetUntil) { queue.push({ do: 'reset' }); S.resetUntil = now + CFG.resetCoolMs; S.coolUntil = now + CFG.coolMs; S.fistSince = 0; S.resets++; S.mode = 'idle'; S.pinchGo = false; say('fist: rebuild'); } } else S.fistSince = 0;
    // an open palm held still: the Cleave taken out (a turn at the edge may go on at the same time)
    if (phase === 'idle' && S.mode === 'idle' && S.palm && near && S.speed < CFG.palmStill && now > S.coolUntil) {
      S.palmSince ||= now;
      if (now - S.palmSince >= CFG.palmMs) { queue.push({ do: 'click' }); S.mode = 'aim'; S.aimAt = now; S.palmSince = 0; S.aims++; say('palm: aim'); }
    } else S.palmSince = 0;
    // a confirmed pinch while idle also starts the cut, without a palm-aim first
    if (phase === 'idle' && S.mode === 'idle' && S.pinch && near && now > S.coolUntil) {
      queue.push({ do: 'click' }); S.mode = 'aim'; S.aimAt = now; S.aims++; S.pinchGo = true; S.pinchWait = 0; say('pinch: aim');
    }
    if (S.mode === 'aim' && phase !== 'aim' && phase !== 'idle') S.mode = 'idle';
    if (S.mode === 'aim' && phase === 'idle' && now - S.aimAt > 600) S.mode = 'idle'; // (put away by the mouse, or never taken)
    // A short stroke returns Cleave to aim, even though the hand stopped drawing.
    // Rejoin the existing aim on a fresh pinch instead of requiring an idle spell.
    if (S.mode === 'idle' && phase === 'aim' && S.pinch && near && now > S.coolUntil) {
      S.mode = 'aim'; S.aimAt = now - CFG.aimSettleMs - 1;
    }
    if (S.mode === 'aim' && phase === 'aim') {
      queue.push({ do: 'point', at: toScreen(S.brush) });
      const settled = now - S.aimAt > CFG.aimSettleMs, goNow = S.pinchGo && now - S.aimAt > 80;
      S.swipeRun = CFG.swipe && S.speed > CFG.swipeStart && !S.fist && !S.pinch ? S.swipeRun + 1 : 0;
      // (a cut starts only on a confirmed pinch — never from an open palm, nor from a swipe unless &swipe)
      if ((settled || goNow) && S.pinch) { S.mode = 'draw'; S.drawBy = 'pinch'; S.relCount = 0; S.relSince = 0; S.drawFrom = now; S.pinchGo = false; queue.push({ do: 'down', at: toScreen(S.brush) }); say('pinch: draw'); }
      else if (CFG.swipe && settled && S.swipeRun >= CFG.swipeFrames) {
        // (from where the swipe began, a few frames back)
        const from = S.hist.find((h) => now - h.t <= 160) ?? S.hist[0];
        S.raw = { x: tip.x, y: tip.y }; S.brush = { x: tip.x, y: tip.y };
        S.mode = 'draw'; S.drawBy = 'swipe'; S.drawFrom = now; S.slowSince = 0; S.travel = Math.hypot((tip.x - from.x) * aspect, tip.y - from.y);
        queue.push({ do: 'down', at: toScreen(from) }, { do: 'point', at: toScreen(tip) }); say('swipe: draw');
      }
    } else if (S.mode === 'draw') {
      queue.push({ do: 'point', at: toScreen(S.brush) });
      if (S.fist) up('fist');
      else if (S.drawBy === 'pinch') {
        if (S.pinch) { S.relCount = 0; S.relSince = 0; } else { S.relCount++; S.relSince ||= now; if (S.relCount >= CFG.releaseFrames && now - S.relSince >= CFG.releaseMs) up('pinch let go'); }
      } else {
        const last = S.hist[S.hist.length - 2]; if (last) S.travel += Math.hypot((tip.x - last.x) * aspect, tip.y - last.y);
        if (S.speed < CFG.swipeStop && S.travel > CFG.swipeMinTravel) { S.slowSince ||= now; if (now - S.slowSince >= CFG.swipeStopMs) up('swipe slowed'); } else S.slowSince = 0;
        if (now - S.drawFrom > CFG.swipeMaxMs) up('swipe too long');
      }
    }
    // an open palm in the outer band turns the view; not while pinching or drawing, so aim and the cut stay still
    const nearPinch = S.pinch || S.pinchRun > 0 || S.ratio < CFG.pinchUp;
    const canTurn = CFG.turnZone > 0 && S.palm && near && !nearPinch && !S.fist && S.mode !== 'draw' && phase !== 'draw' && phase !== 'strike';
    if (canTurn && inTurn) {
      S.wantTurn.x = band(palmU, CFG.turnZone);
      S.wantTurn.y = band(palmV, CFG.turnZone);
    } else { S.wantTurn.x = 0; S.wantTurn.y = 0; }
  }
  function up(why) { S.releasedAt = S.t; queue.push({ do: 'up' }); S.mode = 'idle'; S.pinchGo = false; S.coolUntil = S.t + CFG.coolMs; S.cuts++; say(`cut (${why})`); }

  // ---------------------------------------------------------------------------------------------- each frame of the game
  function update(dt = 1 / 60) {
    syncSpell();
    if (!sim) expire(performance.now());
    // (a pinch or a cut stops the turn at once, so looking does not keep drifting while you draw)
    if (S.pinch || S.mode === 'draw') { S.turn.x = S.turn.y = 0; S.wantTurn.x = S.wantTurn.y = 0; }
    else {
      const k = 1 - Math.exp(-Math.max(0, dt) * 10);
      S.turn.x += (S.wantTurn.x - S.turn.x) * k; S.turn.y += (S.wantTurn.y - S.turn.y) * k;
      if (Math.abs(S.turn.x) < 0.01) S.turn.x = 0; if (Math.abs(S.turn.y) < 0.01) S.turn.y = 0;
    }
    if (pulse > 0 && --pulse === 0) spells.release();
    while (queue.length && pulse === 0) {
      const a = queue.shift();
      if (a.do === 'click') { spells.press(); pulse = 3; }
      else if (a.do === 'point') cleave.point(...a.at);
      else if (a.do === 'down') { cleave.point(...a.at); spells.press(); }
      else if (a.do === 'up') spells.release();
      else if (a.do === 'reset') { reset(); S.mode = 'idle'; S.pinchGo = false; }
    }
    draw();
  }

  // ---------------------------------------------------------------------------------------------- the camera, and MediaPipe on it
  async function start() {
    if (sim) return;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This page cannot use the camera here (open it from 127.0.0.1 or localhost)');
      S.status = 'Loading hand tracking';
      if (!window.Hands) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = base + 'hands.js'; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = () => no(new Error('Hand tracking files missing (public/vendor/hands)')); document.head.append(s); });
      S.status = 'Asking for the camera';
      const hw = QUALITY.handSize, hh = Math.round(QUALITY.handSize * 0.75);
      const feed = document.createElement('canvas'); feed.width = hw; feed.height = hh; const fctx = feed.getContext('2d', { alpha: false });
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: Math.max(320, hw) }, height: { ideal: Math.max(240, hh) }, facingMode: 'user' } });
      stream.getVideoTracks().forEach((tr) => { tr.onended = () => { S.status = 'Camera disconnected'; }; });
      video.srcObject = stream; await video.play();
      const hands = new window.Hands({ locateFile: (f) => base + f });
      hands.setOptions({ maxNumHands: 1, modelComplexity: QUALITY.handModel, minDetectionConfidence: 0.6, minTrackingConfidence: 0.5 });
      hands.onResults((res) => frame(res.multiHandLandmarks?.[0] ?? null, performance.now(), (video.videoWidth || 4) / (video.videoHeight || 3), res.multiHandedness?.[0]?.score ?? 0, res.multiHandedness?.[0]?.label));
      S.status = 'Loading hand model';
      await hands.initialize();
      S.status = 'tracking';
      let busy = false, sentAt = 0, sentFrame = -1;
      const kick = () => {
        requestAnimationFrame(kick);
        // (at most QUALITY.handFps a second, and only a frame the camera has not given before: the model was run on every
        // frame drawn, 60 or more a second on the same GPU as the game, for a camera that gives 30)
        const t = performance.now();
        if (busy || video.readyState < 2 || document.hidden || t - sentAt < 1000 / QUALITY.handFps - 4 || video.currentTime === sentFrame) return;
        busy = true; sentAt = t; sentFrame = video.currentTime; S.frames = (S.frames ?? 0) + 1;
        fctx.drawImage(video, 0, 0, hw, hh);
        hands.send({ image: feed }).catch((e) => console.warn('hand tracking frame:', e)).finally(() => { busy = false; });
      };
      kick();
    } catch (e) {
      S.status = e?.name === 'NotAllowedError' ? 'Camera blocked: allow it in the address bar and reload' : String(e?.message ?? e);
      console.warn('hands:', e);
    }
  }
  start();
  /** Where the hand points on the screen now (-1..1 each way), for the arm. */
  const pointing = () => (S.brush ? toScreen(S.brush) : [0, 0]);
  return { update, frame, pointing, state: S, cfg: CFG, get shown() { return shown; }, set shown(v) { shown = v; box.hidden = !v; } };
}
