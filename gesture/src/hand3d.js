// The bundled WebXR right-hand skeleton is reflected once at the wrist for a left caster.
// Solve in the original bind space so bone lengths and fingertip spell anchors stay consistent.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const REST = V(-0.215, -0.155, -0.49);
const FINGERS = ['index', 'middle', 'ring', 'pinky'].map((f, n) => ({
  j: [`${f}-finger-metacarpal`, `${f}-finger-phalanx-proximal`, `${f}-finger-phalanx-intermediate`, `${f}-finger-phalanx-distal`, `${f}-finger-tip`],
  lm: [5 + 4 * n, 6 + 4 * n, 7 + 4 * n, 8 + 4 * n],
}));
const THUMB = { j: ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'], lm: [1, 2, 3, 4] };
// (a hand held up, open and easy, as hands.js would see it: where the model rests with no hand in view)
const IDLE = [
  [0, 0, 0], [-.3,-.15,0], [-.55,-.3,-.09], [-.72,-.48,-.16], [-.86,-.62,-.25],
  [-.3,-.95,0], [-.38,-1.33,-.05], [-.4,-1.51,-.23], [-.39,-1.56,-.42],
  [0,-1,0], [0,-1.43,-.06], [.01,-1.6,-.25], [.02,-1.62,-.46],
  [.25,-.95,0], [.31,-1.33,-.1], [.34,-1.46,-.3], [.34,-1.45,-.49],
  [.48,-.85,0], [.61,-1.13,-.06], [.65,-1.25,-.21], [.65,-1.27,-.37],
].map(([x,y,z]) => ({ x: x * 0.15, y: y * 0.2, z: z * 0.15 }));

// One continuous tapered sleeve. Offset the folds around the circumference so
// the linen winds around the arm, with a rolled cuff overlapping the wrist.
function wrappedSleeve() {
  const sides = 48, rows = 164, positions = [], colors = [], indices = [];
  const linen = new THREE.Color('#d0b495'), gold = new THREE.Color('#bd8738');
  const tint = new THREE.Color();
  for (let j = 0; j <= rows; j++) {
    const y = -0.012 + 0.41 * j / rows;
    for (let i = 0; i < sides; i++) {
      const a = i * 2 * Math.PI / sides;
      const wrap = y / 0.037 + i / sides + 0.12 * Math.sin(2 * a + 22 * y);
      const seam = Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * wrap), 6);
      const cuff = Math.exp(-Math.pow((y - 0.002) / 0.009, 2));
      const hem = THREE.MathUtils.smoothstep(y, 0.164, 0.175);
      const r = 0.032 + 0.029 * (1 - Math.exp(-Math.max(0, y) * 7))
        + 0.005 * cuff + 0.006 * hem - 0.002 * seam * (1 - hem)
        - 0.009 * Math.exp(-Math.pow((y + 0.012) / 0.004, 2));
      positions.push(r * Math.cos(a), y, 0.83 * r * Math.sin(a));
      tint.copy(linen).lerp(gold, hem).multiplyScalar(1 - 0.23 * seam * (1 - hem) - 0.12 * cuff);
      colors.push(tint.r, tint.g, tint.b);
      const k = j * sides + i, next = j * sides + (i + 1) % sides;
      if (j < rows) indices.push(k, k + sides, next, next, k + sides, next + sides);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
}

export function createHand3d({ staff, url = './vendor/xr-hand/right.glb' }) {
  const root = new THREE.Group(), pivot = new THREE.Group();
  root.add(pivot); staff.scene.add(root);
  pivot.scale.set(-1, 1, 1);
  // (the staff's scene is drawn with its own shaders; these want light: the sun from over the right shoulder)
  const hemi = new THREE.HemisphereLight('#e3e5ff', '#625372', 1.35), sun = new THREE.DirectionalLight('#fff3e2', 2.6);
  sun.position.set(0.9, 1, 0.28); staff.scene.add(hemi, sun);
  const skin = new THREE.MeshStandardMaterial({ color: '#755579', roughness: 0.78 });
  const fire = new THREE.PointLight('#ffad59', 0, 0.42, 2);
  root.add(fire);
  const glowM = new THREE.MeshBasicMaterial({ color: '#fff1c9', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 10), glowM);
  const glowOut = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  root.add(glow, glowOut);

  const fore = new THREE.Group();
  fore.add(wrappedSleeve());
  pivot.add(fore);

  let ready = false, bones = {}, bindP = {}, bindQ = {}, wristB = V(0, 0, 0), palmB = new THREE.Quaternion(), upB = V(0, 1, 0), acrossB = V(1, 0, 0);

  new GLTFLoader().loadAsync(url).then((gltf) => {
    const sc = gltf.scene;
    sc.traverse((o) => {
      if (o.isBone) bones[o.name] = o;
      if (o.isSkinnedMesh) {
        o.material = skin; o.frustumCulled = false;
      }
    });
    for (const [n, b] of Object.entries(bones)) { bindP[n] = b.position.clone(); bindQ[n] = b.quaternion.clone(); }
    wristB = bindP.wrist.clone();
    const W = bindP.wrist, M = bindP['middle-finger-phalanx-proximal'], I = bindP['index-finger-phalanx-proximal'], P = bindP['pinky-finger-phalanx-proximal'];
    palmB = basis(W, I, M, P, upB, acrossB);
    pivot.add(sc); sc.position.copy(wristB).multiplyScalar(-1);
    root.traverse((o) => { o.frustumCulled = false; });
    ready = true;
  }).catch((e) => console.warn('hand model:', e));

  // the palm's frame from its wrist (W), and the roots of the index (I), middle (M) and little (P) fingers
  function basis(W, I, M, P, up = V(0, 0, 0), across = V(0, 0, 0)) {
    up.copy(M).sub(W).normalize();
    across.copy(I).sub(P); across.addScaledVector(up, -across.dot(up)).normalize();
    const n = V(0, 0, 0).crossVectors(across, up);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, n));
  }
  const L = (a, b) => bindP[b].distanceTo(bindP[a]);
  const lmV = (p, A) => V((p.x - 0.5) * A, -(p.y - 0.5), (p.z ?? 0) * A);
  const want = {}, tmpQ = new THREE.Quaternion(), sw = new THREE.Quaternion(), dB = V(0, 0, 0), dT = V(0, 0, 0);
  const pos = REST.clone(), goal = V(0, 0, 0), lean = new THREE.Vector2(), tipW = V(0, 0, 0), thumbW = V(0, 0, 0);
  let palmK = 0, lastRelease = -Infinity, lastPhase, kickAge = 1, pinchK = 0, shown = true, seen = 0;

  // where each joint goes for landmarks Q (in the eye's frame): pos and turn, in the model's space, the wrist at its own place
  function solve(Q) {
    const R = basis(Q[0], Q[5], Q[9], Q[17]).multiply(tmpQ.copy(palmB).invert());
    const put = (n, p, q) => { want[n] = want[n] ?? { p: V(0, 0, 0), q: new THREE.Quaternion() }; want[n].p.copy(p); want[n].q.copy(q); };
    const rigid = (n) => V(0, 0, 0).copy(bindP[n]).sub(wristB).applyQuaternion(R).add(wristB);
    const swing = (a, b, from, to) => { dB.copy(bindP[b]).sub(bindP[a]).normalize().applyQuaternion(R); dT.copy(Q[to]).sub(Q[from]).normalize(); sw.setFromUnitVectors(dB, dT); return sw.clone().multiply(R).multiply(bindQ[a]); };
    put('wrist', wristB, R.clone().multiply(bindQ.wrist));
    for (const f of FINGERS) {
      const [mc, pr, im, di, tp] = f.j, [a, b, c, d] = f.lm;
      put(mc, rigid(mc), R.clone().multiply(bindQ[mc]));
      const p1 = rigid(pr), q1 = swing(pr, im, a, b);
      const p2 = p1.clone().addScaledVector(dT.copy(Q[b]).sub(Q[a]).normalize(), L(pr, im)), q2 = swing(im, di, b, c);
      const p3 = p2.clone().addScaledVector(dT.copy(Q[c]).sub(Q[b]).normalize(), L(im, di)), q3 = swing(di, tp, c, d);
      const p4 = p3.clone().addScaledVector(dT.copy(Q[d]).sub(Q[c]).normalize(), L(di, tp)), q4 = q3.clone().multiply(tmpQ.copy(bindQ[di]).invert().multiply(bindQ[tp]));
      put(pr, p1, q1); put(im, p2, q2); put(di, p3, q3); put(tp, p4, q4);
    }
    {
      const [mc, pr, di, tp] = THUMB.j, [a, b, c, d] = THUMB.lm;
      const p0 = rigid(mc), q0 = swing(mc, pr, a, b);
      const p1 = p0.clone().addScaledVector(dT.copy(Q[b]).sub(Q[a]).normalize(), L(mc, pr)), q1 = swing(pr, di, b, c);
      const p2 = p1.clone().addScaledVector(dT.copy(Q[c]).sub(Q[b]).normalize(), L(pr, di)), q2 = swing(di, tp, c, d);
      const p3 = p2.clone().addScaledVector(dT.copy(Q[d]).sub(Q[c]).normalize(), L(di, tp)), q3 = q2.clone().multiply(tmpQ.copy(bindQ[di]).invert().multiply(bindQ[tp]));
      put(mc, p0, q0); put(pr, p1, q1); put(di, p2, q2); put(tp, p3, q3);
    }
    return R;
  }

  return {
    group: root,
    set visible(v) { shown = v; root.visible = v; },
    get ready() { return ready; },
    /** S: hands.js's state (the tracked hand, mirrored, 0..1); phase: the Cleave's; at: where it points on the screen (-1..1). */
    update(dt, S, phase, at) {
      const k = (r) => 1 - Math.exp(-dt * r);
      const fresh = Boolean(S.pts && S.t - S.seen < 300);
      root.visible = shown && ready;
      if (!ready) { staff.heart.copy(root.getWorldPosition(tipW)); return tipW; }
      const A = fresh ? S.aspect || 4 / 3 : 4 / 3, src = fresh ? S.pts : IDLE;
      const Q = src.map((p) => lmV(p, A));
      // The camera feed is mirrored by hands.js. Normalize a physical left hand
      // before the display reflection to keep the palm and thumb facing correctly.
      if (fresh && S.physicalLeft) for (const p of Q) p.x = -p.x;
      const R = solve(Q);
      // (eased toward where they are wanted: fast while it is tracked, so that it keeps up; slowly back to rest)
      const e = seen++ === 0 ? 1 : k(fresh ? 26 : 6);
      for (const [n, w] of Object.entries(want)) { const b = bones[n]; if (!b) continue; b.position.lerp(w.p, e); b.quaternion.slerp(w.q, e); }
      // the forearm runs back from the wrist toward the elbow, down and out of the view, and turns with the hand
      {
        const up = V(0, 0, 0).copy(upB).applyQuaternion(R), across = V(0, 0, 0).copy(acrossB).applyQuaternion(R);
        const y = up.multiplyScalar(-0.18).add(V(0.62, -0.78, 0.4)).normalize();
        across.addScaledVector(y, -across.dot(y)).normalize();
        const z = V(0, 0, 0).crossVectors(across, y);
        const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, y, z));
        fore.quaternion.slerp(q, e); fore.position.set(0, 0, 0);
      }
      const casting = phase === 'aim' || phase === 'draw' || S.mode === 'charge';
      if ((phase === 'strike' && lastPhase !== phase) || (S.releasedAt > 0 && S.releasedAt !== lastRelease)) kickAge = 0;
      lastPhase = phase;
      lastRelease = S.releasedAt;
      kickAge += dt;
      const kick = kickAge < 0.42 ? Math.sin(Math.PI * Math.pow(kickAge / 0.42, 0.55)) : 0;
      const side = Math.min(1, staff.camera.aspect / 1.55);
      goal.set((REST.x + (fresh ? at[0] * 0.065 : 0)) * side,
        REST.y - (fresh ? at[1] * 0.045 : 0) + (casting ? 0.035 : 0) - kick * 0.105,
        REST.z - (casting ? 0.018 : 0));
      const go = S.mode === 'draw' && S.hist?.length > 2 ? [S.hist[S.hist.length - 1].x - S.hist[S.hist.length - 3].x, S.hist[S.hist.length - 1].y - S.hist[S.hist.length - 3].y] : [0, 0];
      lean.x += (Math.max(-0.5, Math.min(0.5, go[0] * 12)) - lean.x) * k(12); lean.y += (Math.max(-0.5, Math.min(0.5, go[1] * 12)) - lean.y) * k(12);
      pos.lerp(goal, k(kick > 0 || phase === 'draw' ? 22 : 9));
      root.position.copy(pos);
      root.rotation.set(-0.18 - lean.y * 0.5 - kick * 0.42, 0.14 + lean.x * 0.4, -0.23 - lean.x * 0.5 - kick * 0.38);
      // the light of the spell: at the index fingertip; between finger and thumb while they pinch
      pinchK += ((fresh && S.pinch ? 1 : 0) - pinchK) * k(16);
      root.updateMatrixWorld(true);
      bones['index-finger-tip'].getWorldPosition(tipW); bones['thumb-tip'].getWorldPosition(thumbW);
      // Keep precision cuts at the fingertip. Gather other spells in the open
      // space between index and thumb, just beyond the palm.
      palmK += ((S.mode === 'charge' ? 1 : 0) - palmK) * k(18);
      tipW.lerp(thumbW, 0.5 * pinchK * (1 - palmK) + 0.44 * palmK);
      tipW.x += 0.025 * palmK;
      tipW.z -= 0.025 * palmK;
      root.worldToLocal(glow.position.copy(tipW)); glowOut.position.copy(glow.position);
      const bright = phase === 'draw' ? 1 : casting ? 0.8 : kick * 0.55;
      fire.color.copy(staff.spellColor);
      glowOut.material.color.copy(staff.spellColor);
      fire.position.copy(glow.position);
      fire.position.z += 0.045;
      fire.intensity += (((casting ? 0.018 : 0) + kick * 0.025) - fire.intensity) * k(14);
      glowM.opacity = bright; glowOut.material.opacity = 0.48 * bright; glowOut.scale.setScalar(0.8 + 0.5 * bright + 0.08 * Math.sin(performance.now() / 120));
      staff.heart.copy(tipW);
      staff.ring.position.copy(tipW); staff.ring.position.z += 0.02;
      return tipW;
    },
  };
}
