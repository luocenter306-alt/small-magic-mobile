// Florence's cut, ?hands: the caster's own arm and hand, seen as one's own (first person), in place of the staff.
// Made here, of plain shapes: a sleeve of the wizard's dark cloth with a gold band, the forearm, a palm and five
// fingers of three joints each. It is posed every frame from the hand the webcam sees (hands.js): each finger is
// bent as much as the tracked one is, so a pinch closes thumb and index here too, a fist closes it, an open palm
// opens it; it leans the way the tracked hand leans, goes where it points, and while a cut is drawn it reaches
// after the stroke. The light of the spell (the staff's circle, and the point the Cleave's fire comes from) is
// at the tip of its index finger. Drawn in the staff's scene, over the world, so it is never cut or hidden.
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// finger: where it starts on the palm (x, y), its three bones' lengths (m), its sideways spread (rad)
const FINGERS = [
  { name: 'index', at: [-0.029, 0.084], len: [0.042, 0.026, 0.021], spread: 0.08, lm: [5, 6, 7, 8] },
  { name: 'middle', at: [-0.009, 0.088], len: [0.046, 0.029, 0.022], spread: 0.0, lm: [9, 10, 11, 12] },
  { name: 'ring', at: [0.011, 0.085], len: [0.043, 0.027, 0.021], spread: -0.07, lm: [13, 14, 15, 16] },
  { name: 'pinky', at: [0.029, 0.078], len: [0.033, 0.021, 0.018], spread: -0.16, lm: [17, 18, 19, 20] },
];
const THUMB = { at: [-0.036, 0.022], len: [0.036, 0.03, 0.026], lm: [1, 2, 3, 4] };
const REST = V(0.15, -0.2, -0.5);

export function createArm({ staff }) {
  const skin = new THREE.MeshStandardMaterial({ color: '#e7b292', roughness: 0.62, metalness: 0 });
  const nail = new THREE.MeshStandardMaterial({ color: '#f3d3c3', roughness: 0.35 });
  const cloth = new THREE.MeshStandardMaterial({ color: '#2c3160', roughness: 0.92 });
  const gold = new THREE.MeshStandardMaterial({ color: '#d8a640', roughness: 0.35, metalness: 0.8 });
  const root = new THREE.Group(), hand = new THREE.Group();
  root.add(hand);
  staff.scene.add(root);
  // (the staff's scene is drawn with its own shaders; these plain ones want light)
  const hemi = new THREE.HemisphereLight('#fff3df', '#4a4c63', 2.2), sun = new THREE.DirectionalLight('#fff4e4', 2.4);
  sun.position.set(-0.6, 1, 0.8); staff.scene.add(hemi, sun);
  const bone = (r, len, mat = skin) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 6, 12), mat); m.position.y = len / 2; return m; };

  // the palm: a rounded slab, back of the hand to the eye; the wrist at the origin, fingers up (+y), thumb to the left
  const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), skin);
  palm.scale.set(0.044, 0.052, 0.016); palm.position.set(-0.002, 0.048, 0); hand.add(palm);
  const heel = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), skin);
  heel.scale.set(0.034, 0.03, 0.017); heel.position.set(0.004, 0.012, 0.002); hand.add(heel);
  // the forearm and the sleeve, back and down out of the view
  const arm = new THREE.Group(); arm.rotation.set(-0.55, 0, -0.35); hand.add(arm);
  const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.036, 0.36, 16), skin); fore.position.set(0, -0.18, 0); arm.add(fore);
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.075, 0.42, 20, 1, true), cloth); sleeve.material.side = THREE.DoubleSide; sleeve.position.set(0, -0.36, 0); arm.add(sleeve);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.057, 0.008, 8, 28), gold); cuff.rotation.x = Math.PI / 2; cuff.position.set(0, -0.15, 0); arm.add(cuff);

  // fingers: a chain of three joints, each a capsule; bent about x (toward the palm, away from the eye)
  const chain = (f, r) => {
    const base = new THREE.Group(); base.position.set(f.at[0], f.at[1], 0); hand.add(base);
    const joints = []; let parent = base;
    f.len.forEach((L, i) => {
      const j = new THREE.Group(); parent.add(j); joints.push(j);
      j.add(bone(r * (1 - 0.12 * i), L));
      const next = new THREE.Group(); next.position.y = L; j.add(next); parent = next;
    });
    const tipNail = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), nail); tipNail.scale.set(r * 0.8, r * 1.1, r * 0.35); tipNail.position.set(0, -f.len[2] * 0.35, r * 0.75); parent.add(tipNail);
    const tip = new THREE.Object3D(); tip.position.y = r * 0.6; parent.add(tip);
    return { base, joints, tip, bend: [0, 0, 0] };
  };
  const fingers = FINGERS.map((f, i) => ({ ...f, ...chain(f, i === 3 ? 0.0078 : 0.0092) }));
  const thumb = { ...THUMB, ...chain(THUMB, 0.0105) };
  // the light at the index finger's tip
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 10), new THREE.MeshBasicMaterial({ color: '#fff1c9', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  const glowOut = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  fingers[0].tip.add(glow, glowOut);
  for (const o of [root, hand]) o.traverse((m) => { m.frustumCulled = false; });

  // how much each tracked finger is bent: the angles between its bones (0 straight), in 3D where the camera gives depth
  const a = V(0, 0, 0), b = V(0, 0, 0);
  const angle = (P, i, j, k) => { a.set(P[j].x - P[i].x, P[j].y - P[i].y, (P[j].z ?? 0) - (P[i].z ?? 0)); b.set(P[k].x - P[j].x, P[k].y - P[j].y, (P[k].z ?? 0) - (P[j].z ?? 0)); return a.lengthSq() && b.lengthSq() ? a.angleTo(b) : 0; };
  const OPEN = [0.12, 0.1, 0.06], PINCH_I = [0.78, 0.7, 0.42], PINCH_T = { z: -0.15, x: -0.5, j: [0.34, 0.28] };
  const pos = REST.clone(), want = V(0, 0, 0), lean = new THREE.Vector2(), tipW = V(0, 0, 0);
  let roll = 0, thumbZ = 0.75, thumbX = -0.15, pinchK = 0, shown = true;

  return {
    group: root,
    set visible(v) { shown = v; root.visible = v; },
    /** S: hands.js's state (the tracked hand, mirrored, 0..1); phase: the Cleave's; at: where it points on the screen (-1..1). */
    update(dt, S, phase, at) {
      const k = (r) => 1 - Math.exp(-dt * r);
      const fresh = S.pts && S.t - S.seen < 300, P = S.pts;
      // each finger bent as the tracked one is (shared out over its joints), else held loosely open
      fingers.forEach((f, n) => {
        let tot = OPEN[0] + OPEN[1] + OPEN[2];
        if (fresh) { const [m, p, d, t] = f.lm; tot = angle(P, 0, m, p) * 0.6 + angle(P, m, p, d) + angle(P, p, d, t); }
        tot = Math.min(2.6, tot);
        const goal = [tot * 0.42, tot * 0.36, tot * 0.22];
        if (n === 0) for (let i = 0; i < 3; i++) goal[i] += (PINCH_I[i] - goal[i]) * pinchK;
        for (let i = 0; i < 3; i++) { f.bend[i] += (goal[i] - f.bend[i]) * k(18); f.joints[i].rotation.x = -f.bend[i]; }
        f.base.rotation.z = f.spread * (1 - Math.min(1, tot / 2));
      });
      // the thumb: open, out to the side; in, across the palm; pinched, to meet the index finger's tip
      pinchK += ((fresh && S.pinch ? 1 : 0) - pinchK) * k(16);
      let tz = 0.75, tx = -0.15, tj = [0.12, 0.08];
      if (fresh) { const c = Math.min(2.2, angle(P, 1, 2, 3) + angle(P, 2, 3, 4) + angle(P, 0, 1, 2) * 0.5), across = Math.min(1, Math.hypot(P[4].x - P[17].x, P[4].y - P[17].y) / Math.max(0.01, S.size || 0.2)); tz = -0.2 + 0.95 * Math.min(1, across / 1.1); tx = -0.15 - 0.7 * (1 - Math.min(1, across)); tj = [c * 0.5, c * 0.4]; }
      tz += (PINCH_T.z - tz) * pinchK; tx += (PINCH_T.x - tx) * pinchK; tj = tj.map((v, i) => v + (PINCH_T.j[i] - v) * pinchK);
      thumbZ += (tz - thumbZ) * k(18); thumbX += (tx - thumbX) * k(18);
      thumb.base.rotation.set(thumbX, 0, thumbZ);
      thumb.joints[0].rotation.x = 0; thumb.joints[1].rotation.x = -tj[0]; thumb.joints[2].rotation.x = -tj[1];
      // pinched, the thumb's tip is put on the index finger's: its joints bent so that it reaches, and it turned to point there
      if (pinchK > 0.02) {
        hand.updateMatrixWorld(true);
        const target = hand.worldToLocal(fingers[0].tip.getWorldPosition(V(0, 0, 0))), from = thumb.base.position, d = target.distanceTo(from);
        let best = 0, err = 1e9;
        for (let th = 0; th <= 1.4; th += 0.05) { thumb.base.rotation.set(0, 0, 0); thumb.joints[1].rotation.x = -th; thumb.joints[2].rotation.x = -th * 0.8; thumb.base.updateMatrixWorld(true); const e = Math.abs(thumb.base.worldToLocal(thumb.tip.getWorldPosition(V(0, 0, 0))).length() - d); if (e < err) { err = e; best = th; } }
        thumb.joints[1].rotation.x = -best; thumb.joints[2].rotation.x = -best * 0.8; thumb.base.rotation.set(0, 0, 0); thumb.base.updateMatrixWorld(true);
        const u = thumb.base.worldToLocal(thumb.tip.getWorldPosition(V(0, 0, 0))).normalize(), w = target.clone().sub(from).normalize();
        const qAim = new THREE.Quaternion().setFromUnitVectors(u, w), qOpen = new THREE.Quaternion().setFromEuler(new THREE.Euler(thumbX, 0, thumbZ));
        thumb.base.quaternion.copy(qOpen.slerp(qAim, pinchK));
        thumb.joints[1].rotation.x = -(tj[0] + (best - tj[0]) * pinchK); thumb.joints[2].rotation.x = -(tj[1] + (best * 0.8 - tj[1]) * pinchK);
      }
      // where it is and how it leans: after the tracked hand (its roll), and where it points on the screen
      if (fresh) { const vx = P[9].x - P[0].x, vy = P[9].y - P[0].y; roll += (Math.max(-0.9, Math.min(0.9, Math.atan2(vx, -vy))) - roll) * k(10); } else roll += (0 - roll) * k(3);
      const casting = phase === 'aim' || phase === 'draw';
      want.set(REST.x + (fresh ? at[0] * 0.13 : 0), REST.y - (fresh ? at[1] * 0.08 : 0) + (casting ? 0.03 : 0), REST.z + (phase === 'draw' ? -0.05 : 0));
      // (while the cut is drawn it reaches after the stroke: leaned the way the hand is going)
      const go = S.mode === 'draw' && S.hist.length > 2 ? [S.hist[S.hist.length - 1].x - S.hist[S.hist.length - 3].x, S.hist[S.hist.length - 1].y - S.hist[S.hist.length - 3].y] : [0, 0];
      lean.x += (Math.max(-0.5, Math.min(0.5, go[0] * 12)) - lean.x) * k(12); lean.y += (Math.max(-0.5, Math.min(0.5, go[1] * 12)) - lean.y) * k(12);
      pos.lerp(want, k(phase === 'draw' ? 22 : 9));
      root.position.copy(pos);
      // (pinched, it turns a little to show the pinch side on)
      hand.rotation.set(-0.25 - lean.y * 0.6 + (casting ? 0.15 : 0), lean.x * 0.5 + 0.65 * pinchK, -roll * 0.8 - lean.x * 0.7);
      root.visible = shown;
      // the light at the fingertip: brighter while the Cleave is in hand
      const bright = phase === 'draw' ? 1 : phase === 'aim' ? 0.8 : 0.35;
      glow.material.opacity = bright; glowOut.material.opacity = 0.18 + 0.3 * bright; glowOut.scale.setScalar(0.8 + 0.5 * bright + 0.08 * Math.sin(performance.now() / 120));
      // and that is where the spell's light comes from
      root.updateMatrixWorld(true);
      fingers[0].tip.getWorldPosition(tipW);
      staff.heart.copy(tipW);
      staff.ring.position.copy(tipW); staff.ring.position.z += 0.02;
      return tipW;
    },
  };
}
