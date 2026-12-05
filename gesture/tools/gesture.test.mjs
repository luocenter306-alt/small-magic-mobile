// Run with node --test tools/gesture.test.mjs. No camera or GPU required.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location = { search: '?cleave&hands=sim' };
globalThis.addEventListener = () => {};
globalThis.document = {
  body: { append() {} },
  createElement: () => ({ querySelector: () => ({ getContext: () => ({}) }) }),
};
const { createHands } = await import('../src/hands.js');

function pose(closed = false, dy = 0) {
  const p = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.62 + dy }));
  p[4].x = 0.32;
  for (let i = 0; i < 4; i++) {
    const base = 5 + 4 * i;
    for (let j = 0; j < 4; j++) p[base + j] = {
      x: 0.42 + i * 0.05,
      y: dy + (closed && j === 3 ? 0.54 : 0.48 - j * 0.07),
    };
  }
  return p;
}

function setup() {
  const events = [];
  const spells = {
    selectedKey: 'fire', gesturing: false,
    gestureStart() { this.gesturing = true; events.push('start'); },
    gestureEnd(commit) { this.gesturing = false; events.push(commit ? 'release' : 'cancel'); },
  };
  const h = createHands({ spells, cleave: { phase: 'idle' }, sim: true });
  h.shown = false;
  let time = 0;
  const send = (lm, label = 'Right', gap = 50) => {
    h.frame(lm, time += gap, 4 / 3, 1, label);
    h.update();
  };
  const charge = () => { for (let i = 0; i < 6; i++) send(pose()); };
  return { events, spells, h, send, charge };
}

test('stable palm starts once, a sustained fist releases once, transient handedness noise is ignored', () => {
  const { events, h, send, charge } = setup();
  send(pose(true));
  charge();
  send(pose(true), 'Left');
  assert.equal(h.state.physicalLeft, true);
  assert.deepEqual(events, ['start']);
  for (let i = 0; i < 30; i++) send(pose(true));
  assert.deepEqual(events, ['start', 'release']);
  assert.ok(Number.isFinite(h.state.releasedAt));
});
test('a quick downward wrist movement releases a charged spell', () => {
  const { events, send, charge } = setup();
  charge();
  send(pose(false, 0.09));
  send(pose(false, 0.25));
  assert.deepEqual(events, ['start', 'release']);
});
test('brief occlusion is tolerated, prolonged loss cancels without firing', () => {
  const { events, send, charge } = setup();
  charge();
  send(null);
  send(pose());
  assert.deepEqual(events, ['start']);
  send(null, 'Right', 350);
  send(pose(true));
  send(pose(true));
  assert.deepEqual(events, ['start', 'cancel']);
});
test('changing spells cancels a charge and requires fresh input', () => {
  const { events, spells, h, charge } = setup();
  charge();
  spells.selectedKey = 'cleave';
  h.update();
  assert.equal(h.state.mode, 'idle');
  assert.deepEqual(events, ['start', 'cancel']);
});

