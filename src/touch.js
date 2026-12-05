import './touch.css';

export function createTouchControls(input, { state, pause, reset, chooseSpell, toggleCamera, selectedSpell, isCut, cutAiming, cancel, interrupt, wake, duel = false }) {
  const root = document.createElement('div');
  root.id = 'touch-controls';
  root.setAttribute('aria-label', 'Touch game controls');
  root.innerHTML = `<div class="touch-top">${duel ? '<button type="button" data-action="pause">Pause</button>' : '<button type="button" data-action="reset">Reset</button>'}</div>
    <div id="touch-stick" aria-label="Move joystick"><i></i><span>MOVE</span></div>
    <div class="touch-actions${duel ? ' duel-actions' : ''}">
      <button type="button" data-hold="dash">${duel ? 'Dash' : 'Dash / sprint'}</button>
      <button type="button" data-hold="jump">Jump</button>
      ${duel ? '<button type="button" data-hold="ward">Ward</button><button type="button" data-hold="frost">Frost</button><button type="button" data-hold="wall">Wall of stone</button><button type="button" data-hold="blast">Explosion</button>' : ''}
      <button type="button" data-hold="cast" class="touch-cast" aria-label="Cast button" draggable="false"></button>
    </div>
    ${duel ? '' : `<div class="touch-spells">${toggleCamera ? '<button type="button" data-action="camera" aria-pressed="false">Camera</button>' : ''}</div>`}`;
  document.body.append(root);
  const viewport = document.defaultView.visualViewport;
  const fitControls = () => {
    const height = Math.min(viewport?.height ?? Infinity, document.defaultView.innerHeight);
    if (!height) return;
    root.style.height = `${height}px`;
    document.body.classList.toggle('compact-game', height < 350);
  };
  fitControls();
  addEventListener('resize', fitControls);
  viewport?.addEventListener('resize', fitControls);
  const stick = root.querySelector('#touch-stick');
  const knob = stick.querySelector('i');
  const held = new Map();
  const edges = new Set();
  const castTransitions = [];
  const castButton = root.querySelector('[data-hold="cast"]');
  // iOS can show its callout even when pointerdown was cancelled. Keep the
  // artwork in CSS and suppress native selection only on this control.
  for (const type of ['contextmenu','selectstart','dragstart','touchstart']) {
    castButton.addEventListener(type, event => event.preventDefault(), { passive: false });
  }
  let armed = false, swipe = null, cutPoint = null;
  const point = e => {
    const r = input.el.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1];
  };
  function arm(value) {
    armed = value;
    castButton.classList.toggle('held', value);
    castButton.setAttribute('aria-pressed', String(value));
    if (!value) { swipe = null; cutPoint = null; }
  }
  let movement = { x: 0, y: 0 };
  let look = { x: 0, y: 0 };
  let moving = null;
  let looking = null;
  const available = () => {
    const s = state();
    return s.begun && !s.paused && !s.menu;
  };
  const has = name => [...held.values()].includes(name);
  const release = id => {
    const name = held.get(id);
    held.delete(id);
    if (name && !has(name)) root.querySelector(`[data-hold="${name}"]`).classList.remove('held');
    if (moving === id) {
      moving = null;
      movement = { x: 0, y: 0 };
      knob.style.transform = '';
    }
    if (looking?.id === id) looking = null;
  };
  const clear = () => {
    const casting = armed || has('cast') || castTransitions.length > 0;
    arm(false);
    for (const id of held.keys()) release(id);
    release(moving);
    looking = null;
    look = { x: 0, y: 0 };
    edges.clear();
    castTransitions.length = 0;
    if (casting || !available()) interrupt?.();
  };
  const capture = (e) => {
    e.preventDefault();
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* Safari can already have released capture. */ }
    wake?.();
  };
  const moveStick = (e) => {
    const box = stick.getBoundingClientRect();
    const radius = box.width * 0.36;
    let x = (e.clientX - box.left - box.width / 2) / radius;
    let y = (e.clientY - box.top - box.height / 2) / radius;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    movement = { x, y: -y };
    knob.style.transform = `translate(${x * radius}px, ${y * radius}px)`;
  };
  stick.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || !available() || moving !== null) return;
    capture(e);
    moving = e.pointerId;
    moveStick(e);
  });
  stick.addEventListener('pointermove', e => { if (e.pointerId === moving) moveStick(e); });
  for (const button of root.querySelectorAll('[data-hold]')) {
    button.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch' || !available()) return;
      capture(e);
      const name = button.dataset.hold;
      if (!duel && isCut?.() && name === 'cast') {
        if (armed) { clear(); return; }
        arm(true);
        if (!cutAiming?.()) castTransitions.push(true, false);
        held.set(e.pointerId, name);
        return;
      }
      if (!has(name)) {
        if (name === 'cast') castTransitions.push(true);
        else edges.add(name);
      }
      held.set(e.pointerId, name);
      button.classList.add('held');
    });
  }
  const actions = { pause, reset, spells: chooseSpell, camera: toggleCamera, selectedSpell, isCut, cutAiming, cancel };
  for (const button of root.querySelectorAll('[data-action]')) {
    // Use the trusted native click for camera permission, including Safari.
    if (button.dataset.action === 'camera') {
      button.addEventListener('click', e => {
        e.stopPropagation();
        if (available()) toggleCamera?.();
      });
      continue;
    }
    let pressed = null;
    button.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch' || !available()) return;
      pressed = e.pointerId;
      capture(e);
    });
    button.addEventListener('pointerup', e => {
      if (pressed !== e.pointerId) return;
      pressed = null;
      const target = document.elementFromPoint(e.clientX, e.clientY);
      if (available() && button.contains(target)) actions[button.dataset.action]?.();
    });
    button.addEventListener('pointercancel', e => { if (pressed === e.pointerId) pressed = null; });
    button.addEventListener('lostpointercapture', e => { if (pressed === e.pointerId) pressed = null; });
  }
  root.addEventListener('click', e => {
    if (e.pointerType === 'touch' || e.sourceCapabilities?.firesTouchEvents || !available()) return;
    const action = e.target.closest('[data-action]')?.dataset.action;
    actions[action]?.();
  });
  input.el.style.touchAction = 'none';
  input.el.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || !available() || looking) return;
    capture(e);
    if (armed) {
      swipe = e.pointerId;
      if (isCut?.()) castTransitions.push({ point: cutPoint = point(e) });
    }
    looking = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  input.el.addEventListener('pointermove', e => {
    if (looking?.id !== e.pointerId) return;
    if (cutPoint) { cutPoint = point(e); return; }
    look.x += e.clientX - looking.x;
    look.y += e.clientY - looking.y;
    looking.x = e.clientX;
    looking.y = e.clientY;
  });
  const interruptPointer = (e) => {
    const casting = held.get(e.pointerId) === 'cast' || swipe === e.pointerId;
    release(e.pointerId);
    if (casting && !has('cast')) { arm(false); castTransitions.length = 0; interrupt?.(); }
  };
  addEventListener('pointerup', e => {
    const casting = held.get(e.pointerId) === 'cast';
    release(e.pointerId);
    if (!duel && casting && armed) castButton.classList.add('held');
    if (swipe === e.pointerId) {
      const end = cutPoint && point(e);
      arm(false);
      // Apply the final swipe delta before the release edge.
      castTransitions.push(end ? { point: end } : true, false);
    } else if (!armed && casting && !has('cast')) castTransitions.push(false);
  });
  addEventListener('pointercancel', interruptPointer);
  addEventListener('lostpointercapture', interruptPointer);
  addEventListener('blur', clear);
  addEventListener('resize', clear);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });
  input.touch = {
    apply(frame) {
      if (!available()) return;
      frame.move = { ...movement };
      frame.look.x = look.x * input.sensitivity;
      frame.look.y = look.y * input.sensitivity;
      const edge = castTransitions.shift();
      frame.cutPoint = edge?.point ?? (edge == null ? cutPoint : null);
      frame.cast = edge?.point ? true : edge ?? (armed ? swipe !== null : has('cast'));
      frame.jump = edges.has('jump');
      frame.jumpHeld = has('jump');
      frame.dash = edges.has('dash');
      frame.sprint = has('dash');
      if (duel) {
        frame.duel = {
          fire: frame.cast,
          ward: has('ward'),
          frost: has('frost'),
          dash: frame.dash,
          wall: edges.has('wall'),
          blast: edges.has('blast'),
        };
      }
      look = { x: 0, y: 0 };
      edges.clear();
    },
    clear,
    cameraActive(value) {
      const button = root.querySelector('[data-action="camera"]');
      button?.setAttribute('aria-pressed', String(value));
      if (button) button.textContent = value ? 'Close camera' : 'Camera';
    },
  };
  let wasCut = false, lastIcon;
  const sync = () => {
    const cut = Boolean(!duel && isCut?.());
    const icon = duel ? 'lightning' : (selectedSpell?.() ?? (cut ? 8 : 0)) + 1;
    if (icon !== lastIcon) {
      const art = new URL('./ui/' + (icon === 10 ? 5 : icon) + '.webp', document.baseURI);
      castButton.style.setProperty('--cast-art', 'url("' + art.href + '")');
      castButton.setAttribute('aria-label', duel ? 'Lightning / fire' : cut ? 'Tap then swipe' : 'Cast; hold for more');
      lastIcon = icon;
    }
    if (cut !== wasCut) {
      if (armed || has('cast')) clear();
      wasCut = cut;
    }
    const wasVisible = !root.hidden;
    root.hidden = !available();
    if (root.hidden && wasVisible) clear();
    requestAnimationFrame(sync);
  };
  sync();
  return input.touch;
}
