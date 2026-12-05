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
  let turn, scissorsSince, awaySince, switched = false, pending = false, lastSample = -Infinity;
  // Angular speed grows gradually outside the centre of the mirrored preview.
  const axis = v => Math.abs(v) <= .085 ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v)-.085)/.29) ** 1.4;
  function clear() {
    cut.clear();
    pose = undefined; releasedUntil = 0;
    if (charging) options.cancel();
    charging = false;
    opened = undefined;
    closed = 0;
    turn = scissorsSince = awaySince = undefined;
    pending = false;
    lastSample = -Infinity;
    last = -Infinity;
  }
  function sync() {
    const next = options.selected();
    if (next !== key) { clear(); key = next; }
  }
  function sample(hand, now, aspect) {
    sync();
    const cutting = key === 'cleave';
    if (!cutting && now-last > 350 && charging) clear();
    if (now-lastSample > 300) scissorsSince = undefined;
    lastSample = now;
    const d = (a,b) => Math.hypot((hand[a].x-hand[b].x)*aspect, hand[a].y-hand[b].y);
    const size = hand ? Math.max(d(0,5),d(5,17)) : 0;
    const ratios = size >= .08 ? [8,12,16,20].map(i => d(i,0)/Math.max(.001,d(i-2,0))) : [];
    const scissors = ratios[0] > 1.12 && ratios[1] > 1.12 && ratios[2] < 1.04 && ratios[3] < 1.04
      && d(8,12) > size*.28 && d(4,8) > size*.45;
    if (now-awaySince >= 160) switched = false;
    if (scissors) {
      awaySince = undefined;
      if (cutting && ['draw','strike'].includes(options.phase())) switched = true;
      scissorsSince ??= now;
      if (!switched && now-scissorsSince >= 350) pending = switched = true;
    } else {
      scissorsSince = undefined;
      awaySince ??= now;
      pending = false;
    }
    if (cutting) return cut.sample(hand,now,aspect);
    pose = undefined;
    if (!ratios.length || now < until) { opened = turn = undefined; closed = 0; return; }
    last = now;
    const palm = ratios.filter(v => v > 1.12).length >= 3 && d(4,8)/size > 0.48;
    pose = ratios.filter(v => v < 1.02).length >= 3 ? 'fist' : palm ? 'palm' : 'open';
    if (palm) releasedUntil = 0;
    opened = palm ? opened ?? now : undefined;
    if (!charging && opened !== undefined && now-opened >= 200) charging = true;
    if (!charging || !palm) turn = undefined;
    else {
      const centre = k => (hand[0][k]+hand[5][k]+hand[9][k]+hand[13][k]+hand[17][k])/5;
      const target = [axis(.5-centre('x'))*1.65, axis(centre('y')-.52)*1.05];
      turn = target.map((v,i) => v && turn ? turn[i]*.35+v*.65 : v);
    }
    if (!charging) return;
    closed = pose === 'fist' ? closed+1 : 0;
    if (closed >= 2) {
      charging = false;
      clear();
      releasedUntil = now+250;
    }
  }
  function read(now, touch) {
    sync();
    if (touch || now-lastSample >= 300) pending = false;
    if (pending) {
      clear();
      return {cast:false, next:true};
    }
    if (key === 'cleave') return cut.read(now,touch);
    if (touch) { clear(); until = now+450; return {cast:true}; }
    if (now-last > 350 && (charging || opened !== undefined)) clear();
    return {cast:charging, gesture:charging, turn:now-last < 220 ? turn : undefined};
  }
  return {sample, read, clear, get charging() { return charging; }, feedback(now) {
    if (scissorsSince !== undefined && options.phase() !== 'draw' && options.phase() !== 'strike') return {switching:true, switched, held:(now-scissorsSince)/350};
    if (key === 'cleave') return cut.feedback(now);
    return {pose, charging, released:now < releasedUntil, held:opened === undefined || charging ? 0 : (now-opened)/200};
  }};

}
