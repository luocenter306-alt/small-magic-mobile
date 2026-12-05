import * as T from 'three';
import { plan, SITES } from './structures.js';

// Same village and weld graph as the GPU simulation. Only detached pieces move.
// Use box bounds and terrain contacts instead of solving every rubble pair.
export function createMobileRuin(world, scene) {
  const { builder, floors } = plan((x,z) => world.ground(x,z));
  for (const floor of floors) world.pave(floor);
  const pieces = builder.pieces.filter(p => SITES[p.group] && !p.fixed);
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), pieces.length);
  mesh.frustumCulled = false;
  scene.add(mesh, new T.HemisphereLight(0xfff6ed,0xb4b1c7,1.15));
  const colors = { stone:0xbcb19c, tile:0xba5935, plaster:0xefe2c9, timber:0x684830, brick:0xa25844 };
  const matrix = new T.Matrix4(), unit = new T.Box3(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5));
  const pos = new Float32Array(pieces.length*3), rot = new Float32Array(pieces.length*4);
  // Rotate through the moving set without deleting debris or losing rewind data.
  const budget = 240;
  let clock = 0, stepped = 0;
  const moving = new Set(), detached = new Set(), held = new Set(), breaks = [];
  const bodies = pieces.map((p,i) => {
    const [x,y,z,w] = p.rot;
    const home = new T.Vector3(p.pos[0],p.pos[2],-p.pos[1]);
    const initial = new T.Quaternion(x,z,-y,w);
    mesh.setColorAt(i,new T.Color(colors[p.mat] ?? 0x96734a).multiplyScalar(.85+p.seed*.3));
    return { i,home,initial,p:home.clone(),q:initial.clone(),size:new T.Vector3(p.size[0],p.size[2],p.size[1]),
      v:new T.Vector3(),box:new T.Box3(),links:[],anchor:false,spin:p.seed*6-3 };
  });
  const byId = new Map(pieces.map((p,i)=>[p.id,bodies[i]]));
  for (const {a,b} of builder.welds) {
    const u=byId.get(a), v=byId.get(b);
    if (u && v) { u.links.push(v); v.links.push(u); }
    else if (u || v) (u || v).anchor=true;
  }
  function draw(b) {
    matrix.compose(b.p,b.q,b.size);
    mesh.setMatrixAt(b.i,matrix);
    b.box.copy(unit).applyMatrix4(matrix);
    b.p.toArray(pos,b.i*3); b.q.toArray(rot,b.i*4);
  }
  function reset() {
    stepped=0; moving.clear(); detached.clear(); held.clear(); breaks.length=0;
    for(const b of bodies) { b.p.copy(b.home); b.q.copy(b.initial); b.v.setScalar(0); draw(b); }
    mesh.instanceMatrix.needsUpdate=true;
  }
  reset();
  for(const b of bodies) b.anchor ||= b.box.min.y <= world.ground(b.p.x,b.p.z)+.18;
  function supported() {
    const seen=new Set(bodies.filter(b=>b.anchor && !detached.has(b)));
    for(const b of seen) for(const other of b.links) if(!detached.has(other)) seen.add(other);
    return seen;
  }
  // Decorative pieces without a structural joint stay in place until hit.
  const original=supported();
  function free(b) {
    if(!detached.has(b)) { detached.add(b); breaks.push(b.i); }
    if (!moving.has(b)) b.lastStep = clock;
    moving.add(b);
  }
  function affect(hit, impulse) {
    const before=breaks.length;
    let count=0;
    for(const b of bodies) if(hit(b)) { free(b); impulse(b); count++; }
    if(breaks.length!==before) {
      const connected=supported();
      for(const b of original) if(!detached.has(b) && !connected.has(b)) free(b);
    }
    return count;
  }
  const delta=new T.Vector3(), axis=new T.Vector3(1,.4,.2).normalize(), spin=new T.Quaternion();
  const ray=new T.Ray(), hitPoint=new T.Vector3();
  function replay() {
    for(const b of bodies) { b.p.fromArray(pos,b.i*3); b.q.fromArray(rot,b.i*4); draw(b); }
    mesh.instanceMatrix.needsUpdate=true;
  }
  const memory={pos,rot,count:bodies.length,breaks,trees:()=>[],replay:false,
    restore(vel,_spin,kept) {
      breaks.splice(kept); detached.clear(); moving.clear(); held.clear(); replay();
      for(const i of breaks) { const b=bodies[i]; detached.add(b); free(b); b.v.fromArray(vel,i*3); }
    }};
  return {
    mode:'mobile',memory,reset,get stepped(){return stepped;},get moving(){return moving.size;},get broken(){return detached.size;},get fallen(){return detached.size;},get held(){return held.size;},
    update(elapsed) {
      stepped=0;
      if(memory.replay) return replay();
      if(!moving.size || elapsed<=0) return;
      clock+=elapsed;
      const limit=Math.min(budget,moving.size);
      const queue=moving.values();
      while(stepped<limit) {
        const b=queue.next().value;
        moving.delete(b);
        moving.add(b);
        stepped++;
        const dt=Math.min(.25,clock-b.lastStep);
        b.lastStep=clock;
        b.v.y-=18*dt;
        b.p.addScaledVector(b.v,dt);
        b.q.multiply(spin.setFromAxisAngle(axis,b.spin*dt)).normalize();
        draw(b);
        const lift=world.ground(b.p.x,b.p.z)-b.box.min.y;
        if(lift>0) {
          b.p.y+=lift; b.v.y=Math.abs(b.v.y)*.19; b.v.x*=.57; b.v.z*=.57;
          if(b.v.lengthSq()<.2) { moving.delete(b); b.v.setScalar(0); }
          draw(b);
        }
      }
      mesh.instanceMatrix.needsUpdate=true;
    },
    ray(o,d,max) {
      ray.set(o,d); let best=max;
      for(const b of bodies) if(ray.intersectBox(b.box,hitPoint)) best=Math.min(best,o.distanceTo(hitPoint));
      return best<max?best:null;
    },
    touches(p,r) { return bodies.some(b=>b.box.distanceToPoint(p)<=r); },
    block(f) {
      for(const b of bodies) {
        const {min,max}=b.box;
        if(f.y+.45>max.y || f.y+1.7<min.y || f.x<min.x-.3 || f.x>max.x+.3 || f.z<min.z-.3 || f.z>max.z+.3) continue;
        const dx=f.x<(min.x+max.x)/2?min.x-.3-f.x:max.x+.3-f.x;
        const dz=f.z<(min.z+max.z)/2?min.z-.3-f.z:max.z+.3-f.z;
        if(Math.abs(dx)<Math.abs(dz)) f.x+=dx; else f.z+=dz;
      }
    },
    blast(p,r,power) {
      return affect(b=>b.box.distanceToPoint(p)<r,b=>{
        b.v.subVectors(b.p,p).normalize().multiplyScalar(6*power*(1-b.box.distanceToPoint(p)/r)); b.v.y+=4*power;
      });
    },
    cleave({eye,n,e1,e2,theta,reach,slide}) {
      const pieces=affect(b=>{
        delta.subVectors(b.p,eye);
        const angle=Math.atan2(delta.dot(e2),delta.dot(e1));
        const extent=Math.abs(n.x)*(b.box.max.x-b.box.min.x)+Math.abs(n.y)*(b.box.max.y-b.box.min.y)+Math.abs(n.z)*(b.box.max.z-b.box.min.z);
        return angle>-.04 && angle<theta+.04 && delta.length()<reach && Math.abs(delta.dot(n))<extent/2+.2;
      },b=>{b.v.copy(slide).multiplyScalar(5);b.v.y+=3;});
      return {pieces,welds:pieces,trees:0};
    },
    gust(x,z,dx,dz,width,power) {
      affect(b=>Math.hypot(b.p.x-x,b.p.z-z)<width*.5,b=>b.v.set(dx*10,4+power*4,dz*10));
    },
    push(x,z,dx,dz,width,accel,dt) {
      for(const b of moving) if(Math.hypot(b.p.x-x,b.p.z-z)<width) {b.v.x+=dx*accel*dt;b.v.z+=dz*accel*dt;}
    },
    orbit(c,n,reach,radius,shut,dt) {
      affect(b=>b.p.distanceTo(c)<reach,b=>{
        held.add(b);delta.subVectors(c,b.p);
        b.v.copy(delta).multiplyScalar(2).addScaledVector(hitPoint.crossVectors(n,delta),2);
      });
    },
    fling(c,speed) { for(const b of held) {free(b);b.v.subVectors(b.p,c).normalize().multiplyScalar(speed);} held.clear(); },
    twist(t) {
      if(!t.on) return;
      affect(b=>Math.hypot(b.p.x-t.x,b.p.z-t.z)<t.reach && b.p.y<t.y+t.H,b=>{
        const x=b.p.x-t.x,z=b.p.z-t.z;b.v.set(-z*2-x,12,x*2-z);
      });
    },
  };
}
