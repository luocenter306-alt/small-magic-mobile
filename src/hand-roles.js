// The model expects mirrored input. Our video is mirrored only for display,
// so its Right label corresponds to the player's left hand.
export function createHandRoles() {
  let previous = {}, origin, velocity, last = -Infinity, side;
  function clear() {
    previous = {};
    origin = velocity = undefined;
    last = -Infinity;
  }
  const axis = v => Math.abs(v) <= .035 ? 0 :
    Math.sign(v)*Math.min(1,(Math.abs(v)-.035)/.18)**1.35;
  function sample(hands, labels, turnHand, now, aspect) {
    if (now-last > 350 || side !== turnHand) clear();
    const dt = now-last;
    last = now;
    side = turnHand;
    // Score both assignments together so model order can change between frames.
    const cost = (i,key) => {
      const wrist = hands[i][0], old = previous[key];
      const label = labels?.[i]?.label;
      const left = label ? label === 'Right' : wrist.x > .5;
      const mismatch = left !== (key === 'left');
      const distance = old && now-old.time < 350
        ? Math.min(.48,Math.hypot((wrist.x-old.x)*aspect,wrist.y-old.y)) : .3;
      return distance + (mismatch ? (label ? .21 : .06) : 0);
    };
    const pair = {};
    if (hands.length) {
      const score = (a,b) => cost(0,a)+(hands[1] ? cost(1,b) : 0);
      const firstLeft = score('left','right') <= score('right','left');
      pair[firstLeft?'left':'right'] = hands[0];
      pair[firstLeft?'right':'left'] = hands[1];
    }
    for (const key of ['left','right']) {
      if (pair[key]) previous[key] = {...pair[key][0],time:now};
    }
    const steer = pair[side], cast = pair[side==='left'?'right':'left'];
    const d = (a,b) => Math.hypot((steer[a].x-steer[b].x)*aspect,steer[a].y-steer[b].y);
    const open = steer && Math.max(d(0,5),d(5,17)) >= .065 &&
      [8,12,16,20].filter(i=>d(i,0)>1.12*d(i-2,0)).length >= 3;
    if (!open) origin = velocity = undefined;
    else {
      const centre = k => (steer[0][k]+steer[5][k]+steer[9][k]+steer[13][k]+steer[17][k])/5;
      const x = centre('x'), y = centre('y');
      origin ??= {x,y};
      const target = [axis((origin.x-x)*aspect)*1.65,axis(y-origin.y)*1.05];
      const ease = 1-Math.exp(-dt/65);
      velocity = target.map((v,i)=>v && velocity ? velocity[i]+(v-velocity[i])*ease : v);
    }
    return {steer,cast};
  }
  return {clear,sample,turn:now=>now-last<250 ? velocity : undefined};
}
