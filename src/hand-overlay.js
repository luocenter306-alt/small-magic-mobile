// Coordinates come from the unmirrored camera. Mirror once to match the preview.
const paths = [[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[17,0]];
const white = '#ffffff', red = '#ff2020';
const clamp = n => Math.min(1,Math.max(0,n || 0));

export function createHandOverlay(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  let H = canvas.height;
  const circle = (x,y,r) => { ctx.beginPath(); ctx.arc(x,y,r,0,2*Math.PI); };
  function clear() {
    canvas.hidden = true;
    canvas.style.opacity = '';
    ctx.clearRect(0,0,W,H);
  }
  function draw(hand,state,charge,cut,steer) {
    if (!hand && !steer) {
      if (state.drawing) canvas.style.opacity = '.35';
      else clear();
      return;
    }
    // Match the displayed video, including compact landscape's height cap.
    const box = canvas.parentElement;
    const height = Math.round(W * box.clientHeight / box.clientWidth);
    if (Number.isFinite(height) && height > 0 && height !== H) canvas.height = H = height;
    canvas.hidden = false;
    canvas.style.opacity = '';
    ctx.clearRect(0,0,W,H);
    if (steer) skeleton(steer,white);
    if (!hand) return;
    const power = clamp(charge);
    const tint = state.released && !state.charging && !state.drawing ? red : white;
    skeleton(hand,tint,cut);
    const progress = state.charging || state.drawing ? power : clamp(state.held);
    if (progress || state.charging || state.drawing || state.released) {
      circle(W-26,26,17); ctx.strokeStyle='#160f23d9'; ctx.lineWidth=9; ctx.stroke();
      ctx.beginPath(); ctx.arc(W-26,26,17,-Math.PI/2,-Math.PI/2+2*Math.PI*(state.released?1:progress));
      ctx.strokeStyle=tint; ctx.lineWidth=6; ctx.stroke();
    }
  }
  function skeleton(hand,tint,cut = false) {
    const points = hand.map(p => [(1-p.x)*W,p.y*H]);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const chain of paths) {
      ctx.moveTo(...points[chain[0]]);
      for (let i=1;i<chain.length;i++) ctx.lineTo(...points[chain[i]]);
    }
    // Draw the pinch guide in the same pass so its line and outline match the fingers.
    if (cut) {
      const [ax,ay] = points[4], [bx,by] = points[8];
      const x = (ax+bx)/2, y = (ay+by)/2, radius = 6;
      const span = Math.hypot(bx-ax,by-ay);
      if (span > 2*radius) {
        const dx = (bx-ax)*radius/span, dy = (by-ay)*radius/span;
        ctx.moveTo(ax,ay); ctx.lineTo(x-dx,y-dy);
        ctx.moveTo(x+dx,y+dy); ctx.lineTo(bx,by);
      }
      ctx.moveTo(x+radius,y);
      ctx.arc(x,y,radius,0,2*Math.PI);
    }
    ctx.strokeStyle = '#090611f2'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = tint; ctx.lineWidth = 1.8; ctx.stroke();
  }
  return {clear,draw};
}
