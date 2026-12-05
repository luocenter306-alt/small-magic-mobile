import {createHandRoles} from '../src/hand-roles.js';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { guideStroke } from '../src/cleave.js';
import { createCleaveGestures, createSpellGestures } from '../src/hand-gestures.js';

const palm = [[0,0],[-.3,-.15],[-.45,-.4],[-.65,-.72],[-.88,-1.1],[-.3,-.95],[-.35,-1.35],[-.37,-1.6],[-.38,-1.85],[0,-1],[0,-1.45],[0,-1.72],[0,-2],[.25,-.95],[.28,-1.35],[.29,-1.6],[.3,-1.82],[.48,-.85],[.52,-1.20],[.56,-1.37],[.6,-1.52]];
const fist = [[0,0],[-.3,-.15],[-.45,-.4],[-.35,-.65],[-.1,-.75],[-.3,-.95],[-.38,-1.25],[-.33,-.95],[-.3,-.62],[0,-1],[-.02,-1.3],[-.05,-.98],[-.06,-.64],[.25,-.95],[.25,-1.3],[.24,-.96],[.22,-.62],[.48,-.85],[.48,-1.08],[.46,-.86],[.43,-.62]];
const pinch = palm.map((xy, i) => i === 4 ? [-.39,-1.8] : xy);
const neutral = palm.map((xy, i) => i === 4 ? [-.8,-.7] : i === 12 ? [0,-1.46] : xy);
let phase = 'idle', previous = false, time = 300, cancels = 0, resets = 0;
const gestures = createCleaveGestures({
  phase: () => phase,
  cancel: () => { phase = 'idle'; previous = false; cancels++; },
  reset: () => { phase = 'idle'; resets++; },
});
const next = (pose, x = 0.5, touch = false, ms = 50) => {
  time += ms;
  if (pose !== undefined) gestures.sample(pose?.map(([dx, dy]) => ({ x: x + dx * .18, y: .7 + dy * .18 })) ?? null, time, 4 / 3);
  const state = gestures.read(time, touch);
  if (state.cast && !previous) phase = phase === 'idle' ? 'aim' : phase === 'aim' ? 'draw' : phase;
  else if (!state.cast && previous && phase === 'draw') phase = 'strike';
  previous = state.cast;
  return state;
};

for (let i = 0; i < 6; i++) next(palm);
assert.equal(phase, 'idle');
next(palm);
assert.equal(phase, 'aim');
next(pinch); next(pinch); next(pinch);
assert.equal(phase, 'draw');
const from = next(pinch, .55).point;
const to = next(pinch, .71).point;
assert(to[0] < from[0], 'pinch moves across the mirrored preview');
assert.equal(gestures.feedback(time).drawing,true);
const loose = pinch.map((xy,i) => i === 4 ? [0.06,-1.8] : xy);
for (let i=0; i<7; i++) next(loose);
assert.equal(phase,'draw','a loose moving pinch stays connected');
next(fist);
assert.equal(phase,'draw','one mistaken fist cannot cancel a stroke');
next(pinch);
next(null);
const retained = next(undefined,.5,false,410);
assert(retained.cast && retained.point,'brief occlusion keeps the last point');
assert(next(pinch,.72).cast,'pinch resumes without starting a new stroke');
next(neutral);
next(undefined,.5,false,180);
assert.equal(phase,'draw','a single open sample cannot release on a timer');
next(pinch);
for (let i = 0; i < 5; i++) next(neutral);
assert.equal(phase, 'draw', 'opening briefly does not release the cut');
next(neutral);
assert.equal(phase, 'strike', 'pinch release strikes');

phase = 'idle';
for (let i = 0; i < 5; i++) next(pinch);
assert.equal(phase, 'draw');
next(null); next(undefined, .5, false, 680);
assert.equal(phase, 'idle');
assert.equal(cancels, 1, 'tracking loss cancels a cut without striking');
for (let i = 0; i < 43; i++) next(fist);
assert.equal(resets, 1, 'one reset per held fist');
next(neutral);
for (let i = 0; i < 21; i++) next(fist);
assert.equal(resets, 2, 'a new fist can reset again');
next(neutral, .5, true);
assert.equal(phase, 'aim', 'touch cast is still available');
console.log('Hand gesture checks passed: stable palm, confirmed pinch, movement, release, tracking loss, fist latch and touch cast.');

for (const key of ['fire','frost','wind','growth','explosion','singularity','tornado','time','colossus']) {
  let cancelled = 0;
  const g = createSpellGestures({selected:()=>key,phase:()=> 'idle',cancel:()=>cancelled++});
  const frame = (shape,t,y=.6) => {
    g.sample(shape.map(([a,b])=>({x:.5+a*.16,y:y+b*.16})),t,1);
    return g.read(t,false).cast;
  };
  assert.equal(frame(palm,0),false);
  assert.equal(frame(palm,210),true);
  assert.equal(g.feedback(210).charging,true);
  assert.equal(frame(fist,260),true);
  assert.equal(frame(fist,320),false);
  assert.equal(g.feedback(340).released,true);
  frame(palm,900); frame(palm,1120); frame(palm,1190,.72);
  assert.equal(frame(palm,1260,.87),true,'downward motion keeps charging');
  assert.equal(g.feedback(1260).released,false);
  assert.equal(frame(fist,1320),true);
  assert.equal(frame(fist,1380),false);
  assert.equal(frame(palm,1430),false);
  assert.equal(g.feedback(1430).released,false,'new palm ends the red flash');
  assert.equal(cancelled,0);
  frame(palm,2000); frame(palm,2220);
  assert.equal(g.read(2600,false).cast,false);
  assert.equal(cancelled,1);
}
console.log('Palm, fist-only release and tracking loss passed for ordinary spells.');

{
  let key = 'fire', cancelled = 0;
  const g = createSpellGestures({selected:()=>key,phase:()=> 'idle',cancel:()=>cancelled++});
  const v = palm.map((p,i)=>i>=13 ? fist[i] : p);
  const frame = (shape,t,x=.5,y=.65) => {
    g.sample(shape?.map(([a,b])=>({x:x+a*.16,y:y+b*.16})),t,1);
    return g.read(t,false);
  };
  frame(palm,0);
  assert(frame(palm,210).cast);
  assert.equal(frame(null,360).turn,undefined);
  assert(!frame(v,420).next);
  assert(!frame(v,620).next);
  assert(frame(v,800).next);
  assert.equal(cancelled,1,'switch cancels charge without releasing');
  key = 'cleave';
  for(let t=850;t<=1500;t+=50) assert(!frame(v,t).next,'one switch per V');
  frame(neutral,1600);
  frame(v,1810); frame(v,2010);
  assert(frame(v,2200).next,'can switch away from Cleave');
  console.log('Palm steering, centre, tracking loss and V switching passed.');
}

{
  const roles = createHandRoles();
  const at = (shape,x,y=.62) => shape.map(([a,b])=>({x:x+a*.12,y:y+b*.12}));
  const left = at(palm,.74), right = at(fist,.25);
  const L={label:'Right'}, R={label:'Left'};
  assert.equal(roles.sample([left,right],[L,R],'left',0,1).cast,right);
  assert.deepEqual(roles.turn(0),[0,0]);
  assert.equal(roles.sample([right,at(palm,.6,.43)],[R,L],'left',90,1).cast,right);
  assert(roles.turn(90)[0]>0 && roles.turn(90)[1]<0);
  assert.equal(roles.sample([right],[L],'left',140,1).cast,right,'ignore transient label reversal');
  assert.equal(roles.turn(140),undefined);
  assert.equal(roles.sample([left],[L],'left',200,1).cast,undefined);
  assert.equal(roles.sample([left,at(palm,.24)],[L,R],'right',280,1).cast,left);
  roles.sample([at(palm,.37,.76)],[R],'right',360,1);
  assert(roles.turn(360)[0]<0 && roles.turn(360)[1]>0);
  assert.equal(roles.turn(620),undefined);
  roles.sample([right],[R],'right',640,1);
  assert.equal(roles.turn(640),undefined);
  console.log('Both hand assignments, changing detection order, direction and tracking loss passed.');
}

// Test arbitrary diagonal strokes, including a deliberately wide curve.
const normal = new Vector3(1,1,0).normalize();
const ray = (x,jitter) => new Vector3(x,-x,-1).addScaledVector(normal,jitter).normalize();
const path = [ray(-.4,0),ray(-.2,.025),ray(0,-.022),ray(.2,.025),ray(.39,0)];
const original = path.map(p=>p.clone()), guided = path.map(()=>new Vector3());
const end = ray(.4,0);
guideStroke(path,normal,end,guided);
assert.deepEqual(path,original);
assert.deepEqual(guided[0],path[0]);
assert.deepEqual(guided.at(-1),end);
for (const p of guided.slice(1,-1)) assert(Math.abs(p.dot(normal)) < .012);
path[2] = ray(0,.3);
guideStroke(path,normal,end,guided);
assert(guided[2].angleTo(path[2]) < .05);
console.log('Camera stroke smoothing preserves endpoints and deliberate bends.');
