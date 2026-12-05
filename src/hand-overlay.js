// Coordinates come from the unmirrored camera. Mirror once to match the preview.
const paths = [[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[17,0]];
const gold = '#ffd76a', green = '#9fe8a0', red = '#ff7a6a';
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
  function draw(hand,state,charge,cut) {
    if (!hand) {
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
    const points = hand.map(p => [(1-p.x)*W,p.y*H]);
    const power = clamp(charge);
    const tint = state.released || state.pose === 'fist' ? red
      : state.drawing || state.pinched ? gold
      : state.charging ? 'rgb(' + Math.round(159+96*power) + ',' + Math.round(232-17*power) + ',' + Math.round(160-54*power) + ')'
      : state.pose === 'palm' ? green : '#fff';
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const chain of paths) {
      ctx.moveTo(...points[chain[0]]);
      for (let i=1;i<chain.length;i++) ctx.lineTo(...points[chain[i]]);
    }
    ctx.strokeStyle = '#140e24bb'; ctx.lineWidth = 8; ctx.stroke();
    ctx.strokeStyle = tint; ctx.lineWidth = 5; ctx.stroke();
    ctx.fillStyle = '#fff';
    for (const p of points) { circle(...p,3.5); ctx.fill(); }
    if (cut) {
      const a=points[4], b=points[8], x=(a[0]+b[0])/2, y=(a[1]+b[1])/2;
      ctx.strokeStyle = ctx.fillStyle = state.pinched ? gold : '#fff';
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
      circle(x,y,13); ctx.stroke(); circle(x,y,4); ctx.fill();
    }
    const progress = state.charging || state.drawing ? power : clamp(state.held);
    if (progress || state.charging || state.drawing || state.released) {
      circle(W-26,26,17); ctx.strokeStyle='#160f23d9'; ctx.lineWidth=9; ctx.stroke();
      ctx.beginPath(); ctx.arc(W-26,26,17,-Math.PI/2,-Math.PI/2+2*Math.PI*(state.released?1:progress));
      ctx.strokeStyle=tint; ctx.lineWidth=6; ctx.stroke();
    }
  }
  return {clear,draw};
}
