// Converts hand landmarks into the same press and release sequence as the Cast button.
export function createCleaveGestures({ phase, cancel, reset }) {
  const fingers = [[8, 6], [12, 10], [16, 14], [20, 18]];
  let pose, point, lastSeen = -Infinity, palmSince, fistSince, openedSince;
  const grace = 650;
  let openFrames = 0, misses = 0;
  let pinchFrames = 0, pinched = false, fistUsed = false;
  let stage = 'idle', manualUntil = 0;

  function clear() {
    if (stage !== 'idle' && phase() !== 'strike') cancel();
    stage = 'idle';
    loseHand();
    fistUsed = false;
  }

  function loseHand() {
    pose = point = palmSince = fistSince = openedSince = undefined;
    pinchFrames = openFrames = misses = 0;
    lastSeen = -Infinity;
    pinched = false;
  }

  function sample(hand, now, aspect) {
    // A missing sample is not a release. Keep the last stroke point until
    // tracking returns, but require new evidence before releasing or resetting.
    if (now - lastSeen > (stage === 'draw' ? grace : 300)) clear();
    const gap = () => {
      pose = openedSince = palmSince = fistSince = undefined;
      openFrames = pinchFrames = 0;
      if (stage !== 'draw') pinched = false;
    };
    if (!hand) { gap(); return; }
    const dist = (a, b) => Math.hypot((hand[a].x - hand[b].x) * aspect, hand[a].y - hand[b].y);
    const size = Math.max(dist(0, 5), dist(5, 17));
    if (size < (stage === 'draw' ? 0.055 : 0.08)) { gap(); return; }
    lastSeen = now;
    const ratio = dist(4, 8) / size;
    const fist = fingers.every(([tip, joint]) => dist(tip, 0) < dist(joint, 0));
    const palm = !fist && ratio > 0.53 && dist(4, 17) > size * 0.85
      && fingers.every(([tip, joint]) => dist(tip, 0) > dist(joint, 0) * 1.12);
    // Separate entry and exit thresholds so a moving pinch can wobble.
    const continuing = stage === 'draw' || pinched;
    if (!fist && ratio < (continuing ? 0.60 : 0.32)) {
      misses = 0;
      pinchFrames++;
      pinched = continuing || pinchFrames >= 2;
    } else {
      pinched = false;
      if (++misses > 1 || fist) pinchFrames = 0;
    }
    pose = fist ? 'fist' : pinched ? 'pinch' : palm ? 'palm' : 'open';
    palmSince = pose === 'palm' ? palmSince ?? now : undefined;
    fistSince = pose === 'fist' ? fistSince ?? now : undefined;
    if (pose !== 'fist') fistUsed = false;
    if (pose === 'pinch' || pose === 'fist') { openedSince = undefined; openFrames = 0; }
    else { openedSince ??= now; openFrames++; }
    // Mirror the front camera to match the movement shown in the preview.
    const fingertip = hand[8], thumb = hand[4];
    const x = pinched ? (fingertip.x + thumb.x) * 0.5 : fingertip.x;
    const y = pinched ? (fingertip.y + thumb.y) * 0.5 : fingertip.y;
    if (pinched || stage !== 'draw') {
      const position = [(0.5 - x) * 2.4, (y - 0.5) * 2.4];
      const ease = point && Math.hypot(position[0]-point[0], position[1]-point[1]) > .18 ? .78 : .48;
      point = point ? point.map((v, i) => v + (position[i] - v) * ease) : position;
    }
  }

  function read(now, touchCast) {
    if (touchCast) {
      manualUntil = now + 450;
      const owned = stage !== 'idle';
      if (owned) clear();
      return { cast: !owned };
    }
    if (now < manualUntil) return { cast: false };
    const current = phase();
    if (current === 'strike') { stage = 'idle'; return { cast: false }; }
    if (now - lastSeen > (stage === 'draw' ? grace : 300)) { clear(); return { cast: false }; }
    if (pose === 'fist') {
      if (stage === 'draw') {
        if (lastSeen - fistSince < 350) return {cast:true, point};
        cancel();
        stage = 'idle';
        pinched = false;
        pinchFrames = 0;
        fistUsed = true;
        return {cast:false};
      }
      if (!fistUsed && fistSince !== undefined && lastSeen - fistSince >= 950) {
        reset();
        stage = 'idle';
        fistUsed = true;
      }
      return { cast: false };
    }
    if (stage === 'arm') {
      stage = current === 'aim' ? 'aim' : 'idle';
      return { cast: false, point };
    }
    if (stage === 'draw') {
      if (current !== 'draw') { stage = 'idle'; return { cast: false }; }
      if (!pose || pose === 'pinch' || openFrames < 3 || lastSeen - openedSince < 250) return { cast: true, point };
      stage = 'aim';
      return { cast: false };
    }
    if (stage === 'aim' && current !== 'aim') stage = 'idle';
    if (!pose) return { cast: false };
    if (current === 'idle' && (pose === 'pinch' || (palmSince !== undefined && now - palmSince >= 300))) {
      stage = 'arm';
      return { cast: true };
    }
    if (current === 'aim' && pose === 'pinch') {
      stage = 'draw';
      return { cast: true, point };
    }
    return { cast: false, point: stage === 'aim' ? point : undefined };
  }

  return { sample, read, clear, feedback(now) {
    const held = pose === 'fist' ? (now-fistSince)/950 : pose === 'palm' ? (now-palmSince)/300 : 0;
    return { pose, drawing:stage === 'draw', pinched, held, released:phase() === 'strike' };
  } };
}

// Keep the cut's pinch state separate from ordinary spell charging.
export function createSpellGestures(options) {
  const cut = createCleaveGestures(options);
  let pose, releasedUntil = 0;
  let key, charging = false, opened, last = -Infinity, closed = 0, until = 0;
  const wrist = [];
  function clear() {
    cut.clear();
    pose = undefined; releasedUntil = 0;
    if (charging) options.cancel();
    charging = false;
    opened = undefined;
    closed = 0;
    wrist.length = 0;
    last = -Infinity;
  }
  function sync() {
    const next = options.selected();
    if (next !== key) { clear(); key = next; }
  }
  function sample(hand, now, aspect) {
    sync();
    if (key === 'cleave') return cut.sample(hand, now, aspect);
    if (now - last > 350 && charging) clear();
    pose = undefined;
    if (!hand || now < until) { opened = undefined; closed = 0; wrist.length = 0; return; }
    const d = (a,b) => Math.hypot((hand[a].x-hand[b].x)*aspect, hand[a].y-hand[b].y);
    const size = Math.max(d(0,5), d(5,17));
    if (size < 0.08) { opened = undefined; closed = 0; wrist.length = 0; return; }
    last = now;
    const ratios = [8,12,16,20].map(i => d(i,0)/Math.max(0.001,d(i-2,0)));
    const palm = ratios.filter(v => v > 1.12).length >= 3 && d(4,8)/size > 0.48;
    pose = ratios.filter(v => v < 1.02).length >= 3 ? 'fist' : palm ? 'palm' : 'open';
    opened = palm ? opened ?? now : undefined;
    if (!charging && opened !== undefined && now-opened >= 200) charging = true;
    if (!charging) return;
    closed = ratios.filter(v => v < 1.02).length >= 3 ? closed+1 : 0;
    wrist.push({now,y:hand[0].y});
    while (now-wrist[0].now > 200) wrist.shift();
    if (closed >= 2 || (wrist.length >= 3 && hand[0].y-wrist[0].y > Math.max(0.16,size*0.9))) {
      charging = false;
      clear();
      releasedUntil = until = now+450;
    }
  }
  function read(now, touch) {
    sync();
    if (key === 'cleave') return cut.read(now,touch);
    if (touch) { clear(); until = now+450; return {cast:true}; }
    if (now-last > 350 && (charging || opened !== undefined)) clear();
    return {cast:charging, gesture:charging};
  }
  return {sample, read, clear, get charging() { return charging; }, feedback(now) {
    if (key === 'cleave') return cut.feedback(now);
    return {pose, charging, released:now < releasedUntil, held:opened === undefined || charging ? 0 : (now-opened)/200};
  }};

}
