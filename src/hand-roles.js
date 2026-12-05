// Two open palms steer around their initial midpoint. Either hand alone casts.
export function createHandRoles() {
  let origin, velocity, paired, last, castAfter;
  function clear() {
    origin = velocity = undefined;
    paired = false;
    last = castAfter = -Infinity;
  }
  clear();
  const axis = v => Math.abs(v) <= .035 ? 0 :
    Math.sign(v)*Math.min(1,(Math.abs(v)-.035)/.18)**1.35;
  function palm(h,aspect) {
    const d = (a,b) => Math.hypot((h[a].x-h[b].x)*aspect,h[a].y-h[b].y);
    if (Math.max(d(0,5),d(5,17)) < .065 ||
        [8,12,16,20].filter(i=>d(i,0)>1.12*d(i-2,0)).length < 3) return;
    const centre = k => (h[0][k]+h[5][k]+h[9][k]+h[13][k]+h[17][k])/5;
    return {x:centre('x'),y:centre('y')};
  }
  function sample(hands,now,aspect) {
    const dt = now-last;
    last = now;
    const entered = !paired && hands.length >= 2;
    paired = hands.length >= 2;
    if (!paired) {
      origin = velocity = undefined;
      return {cast:now >= castAfter ? hands[0] : undefined};
    }
    // Briefly losing one hand during a turn must not start a spell.
    castAfter = now+180;
    const a = palm(hands[0],aspect), b = palm(hands[1],aspect);
    if (!a || !b) origin = velocity = undefined;
    else {
      const x = (a.x+b.x)/2, y = (a.y+b.y)/2;
      if (!origin || dt >= 250) origin = {x,y};
      const target = [axis((origin.x-x)*aspect)*1.65,axis(y-origin.y)*1.05];
      const ease = 1-Math.exp(-dt/65);
      velocity = target.map((v,i)=>v && velocity ? velocity[i]+(v-velocity[i])*ease : v);
    }
    return {paired,entered};
  }
  return {clear,sample,turn:now=>now-last<250 ? velocity : undefined};
}
