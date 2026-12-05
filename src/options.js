import { getLanguage } from './i18n.js';
import { PRESETS, saveGraphics, presetName } from './graphics.js';
import './options.css';

export function createPlayerOptions(initial, apply) {
  let selected = presetName(initial);
  const root = document.createElement('div');
  root.id = 'player-options';
  root.innerHTML = `
    <div class="player-tools">
      <button id="fullscreen-toggle" type="button" aria-pressed="false">Fullscreen</button>
      <button id="graphics-open" type="button" aria-expanded="false" aria-controls="graphics-panel">Graphics</button>
    </div>
    <p id="fullscreen-notice" role="status" hidden>Fullscreen is unavailable here. Try opening the game in your browser.</p>
    <div id="graphics-backdrop" hidden></div>
    <section id="graphics-panel" role="dialog" aria-labelledby="graphics-title" hidden>
      <div class="graphics-heading"><h2 id="graphics-title">Graphics settings</h2><button id="graphics-close" type="button">Close</button></div>
      <div class="graphics-presets">
        <button type="button" data-preset="low">Low</button>
        <button type="button" data-preset="medium">Medium</button>
        <button type="button" data-preset="high">High</button>
        <button type="button" data-preset="ultra">Ultra</button>
      </div>
      <div class="hand-settings">
        <label for="turn-hand">Hand controls</label>
        <select id="turn-hand"><option value="left">Left turns, right casts</option><option value="right">Right turns, left casts</option></select>
        <label for="turn-speed">Turn sensitivity</label>
        <div><input id="turn-speed" type="range" min="25" max="250" step="5" value="100"><output for="turn-speed" id="turn-value"></output></div>
        <small>Open your steering palm, then move it to turn. Relax to stop.</small>
      </div>
    </section>`;
  document.body.append(root);
  const panel = root.querySelector('#graphics-panel');
  const open = root.querySelector('#graphics-open');
  const closeButton = root.querySelector('#graphics-close');
  const fullscreen = root.querySelector('#fullscreen-toggle');
  const notice = root.querySelector('#fullscreen-notice');
  const presets = [...root.querySelectorAll('[data-preset]')];
  const backdrop = root.querySelector('#graphics-backdrop');
  const hand = root.querySelector('#turn-hand'), speed = root.querySelector('#turn-speed');
  const value = root.querySelector('#turn-value');
  try {
    hand.value = localStorage.getItem('magic.turnHand') === 'right' ? 'right' : 'left';
    const saved = Number(localStorage.getItem('magic.turnSpeed'));
    if (saved >= 25 && saved <= 250) speed.value = String(saved);
  } catch {}
  const displaySpeed = () => { value.textContent = speed.value + '%'; };
  displaySpeed();
  hand.addEventListener('change', () => { try { localStorage.setItem('magic.turnHand',hand.value); } catch {} });
  speed.addEventListener('input', () => {
    displaySpeed();
    try { localStorage.setItem('magic.turnSpeed',speed.value); } catch {}
  });
  const api = { get turnHand() { return hand.value; }, get turnSpeed() { return Number(speed.value)/100; }, onOpen: null, onClose: null, get isOpen() { return !panel.hidden; } };

  const draw = () => {
    for (const button of presets) button.setAttribute('aria-pressed', String(button.dataset.preset === selected));
  };
  for (const button of presets) {
    button.addEventListener('click', () => {
      const preset = button.dataset.preset;
      if (preset !== selected) {
        selected = preset;
        saveGraphics(selected);
        apply(PRESETS[selected]);
        draw();
      }
      close();
    });
  }
  let noticeTimer;
  const syncFullscreen = () => {
    const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    fullscreen.textContent = active ? 'Exit fullscreen' : 'Fullscreen';
    fullscreen.setAttribute('aria-pressed', String(active));
    notice.hidden = true;
  };
  fullscreen.addEventListener('click', async () => {
    clearTimeout(noticeTimer);
    try {
      const page = document.documentElement;
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.webkitFullscreenElement) await document.webkitExitFullscreen();
      else if (page.requestFullscreen && document.fullscreenEnabled !== false) await page.requestFullscreen();
      else if (page.webkitRequestFullscreen) await page.webkitRequestFullscreen();
      else throw new Error('Fullscreen unavailable');
      syncFullscreen();
    } catch {
      if (navigator.standalone || globalThis.matchMedia?.('(display-mode: standalone)').matches) {
        notice.textContent = getLanguage() === 'zh' ? '已在独立窗口运行。' : 'Already running as a web app.';
      } else if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
        notice.textContent = getLanguage() === 'zh' ? '在 Safari 点分享 → 添加到主屏幕。如有“作为网页 App 打开”，请开启。添加后从主屏幕图标启动。' : 'In Safari, tap Share → Add to Home Screen. Enable Open as Web App if shown, then launch from the Home Screen.';
      }
      notice.hidden = false;
      noticeTimer = setTimeout(() => { notice.hidden = true; }, 12000);
    }
  });
  document.addEventListener('fullscreenchange', syncFullscreen);
  document.addEventListener('webkitfullscreenchange', syncFullscreen);

  const close = () => {
    if (panel.hidden) return;
    panel.hidden = backdrop.hidden = true;
    open.setAttribute('aria-expanded', 'false');
    open.focus({ preventScroll: true });
    api.onClose?.();
  };
  open.addEventListener('click', () => {
    if (!panel.hidden) return close();
    panel.hidden = backdrop.hidden = false;
    api.onOpen?.();
    open.setAttribute('aria-expanded', 'true');
    presets.find(button => button.dataset.preset === selected)?.focus();
  });
  closeButton.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  document.addEventListener('keydown', event => {
    if (!panel.hidden && event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    }
  }, true);
  draw();
  return api;
}
