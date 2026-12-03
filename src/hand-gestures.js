// Converts hand landmarks into the same press and release sequence as the Cast button.
export function createCleaveGestures({ phase, cancel, reset }) {
  const fingers = [[8, 6], [12, 10], [16, 14], [20, 18]];
  let pose, point, lastSeen = -Infinity, palmSince, fistSince, openedSince;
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
    pinchFrames = 0;
    pinched = false;
  }

  function sample(hand, now, aspect) {
    if (!hand) { loseHand(); return; }
    const dist = (a, b) => Math.hypot((hand[a].x - hand[b].x) * aspect, hand[a].y - hand[b].y);
    const size = Math.max(dist(0, 5), dist(5, 17));
    if (size < 0.08) { loseHand(); return; }
    lastSeen = now;
    const ratio = dist(4, 8) / size;
    const fist = fingers.every(([tip, joint]) => dist(tip, 0) < dist(joint, 0));
    const palm = !fist && ratio > 0.53 && dist(4, 17) > size * 0.85
      && fingers.every(([tip, joint]) => dist(tip, 0) > dist(joint, 0) * 1.12);
    if (!fist && ratio < (pinched ? 0.45 : 0.30)) pinchFrames += 1;
    else { pinchFrames = 0; pinched = false; }
    if (pinchFrames >= 3) pinched = true;
    pose = fist ? 'fist' : pinched ? 'pinch' : palm ? 'palm' : 'open';
    palmSince = pose === 'palm' ? palmSince ?? now : undefined;
    fistSince = pose === 'fist' ? fistSince ?? now : undefined;
    if (pose !== 'fist') fistUsed = false;
    if (pose === 'pinch' || pose === 'fist') openedSince = undefined;
    else openedSince ??= now;
    // Mirror the front camera to match the movement shown in the preview.
    const fingertip = hand[8], thumb = hand[4];
    const x = pinched ? (fingertip.x + thumb.x) * 0.5 : fingertip.x;
    const y = pinched ? (fingertip.y + thumb.y) * 0.5 : fingertip.y;
    if (pinched || stage !== 'draw') {
      const position = [(0.5 - x) * 2.4, (y - 0.5) * 2.4];
      point = point ? point.map((v, i) => v + (position[i] - v) * 0.55) : position;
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
    if (now - lastSeen > 300) { clear(); return { cast: false }; }
    if (pose === 'fist') {
      if (stage === 'draw') clear();
      if (!fistUsed && fistSince !== undefined && now - fistSince >= 950) {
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
      if (!pose || pose === 'pinch' || now - openedSince < 160) return { cast: true, point };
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

  return { sample, read, clear };
}
