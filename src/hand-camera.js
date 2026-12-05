import { createHandRoles } from './hand-roles.js';
import './hand-camera.css';
import { createHandOverlay } from './hand-overlay.js';

import { loadHands } from './hand-download.js';
import { getLanguage } from './i18n.js';
let loadingLibrary;

function loadLibrary(locate) {
  if (window.Hands) return Promise.resolve();
  loadingLibrary ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = locate('hands.js');
    const fail = () => { clearTimeout(timer); script.remove(); reject(new Error('MediaPipe script could not load')); };
    const timer = setTimeout(fail, 12000);
    script.onload = () => { clearTimeout(timer); if (window.Hands) resolve(); else fail(); };
    script.onerror = fail;
    document.head.append(script);
  }).catch(error => { loadingLibrary = undefined; throw error; });
  return loadingLibrary;
}

export function createHandCamera({ onSample, onStop, canTrack, cancelGesture, isCut, feedback, charge }) {
  const preview = document.createElement('aside');
  preview.id = 'hand-camera';
  preview.hidden = true;
  preview.innerHTML = `<div class="hand-video"><video autoplay muted playsinline></video><canvas class="hand-skeleton" width="320" height="200" aria-hidden="true" hidden></canvas></div>
    <progress hidden max="1" style="width:100%;height:6px;accent-color:#efc174"></progress><p class="hand-status" role="status"></p>
    <p class="hand-guide">Open palm to aim. Pinch, move, then release to cut. Hold a fist to reset.</p>`;
  document.body.append(preview);
  const video = preview.querySelector('video'), status = preview.querySelector('.hand-status');
  const meter = preview.querySelector('progress');
  const roles = createHandRoles();
  const overlay = createHandOverlay(preview.querySelector('.hand-skeleton'));
  const guide = preview.querySelector('.hand-guide');
  video.muted = video.defaultMuted = video.playsInline = true;
  video.setAttribute('webkit-playsinline', '');
  const feed = document.createElement('canvas');
  const ctx = feed.getContext('2d', { alpha: false });
  const retry = document.createElement('button');
  retry.textContent = 'Retry camera';
  retry.hidden = true;
  retry.onclick = () => document.querySelector('[data-action="camera"]')?.click();
  const dismiss = document.createElement('button');
  dismiss.className = 'dismiss-error';
  dismiss.textContent = 'Close';
  dismiss.onclick = () => { preview.hidden = true; };
  preview.append(retry, dismiss);
  let active;
  function deadline(session, ms, message) {
    clearTimeout(session.timer);
    session.timer = setTimeout(() => { if (active === session) fail(message); }, ms);
  }

  function show(message) {
    preview.hidden = false;
    status.textContent = message;
  }

  function stop() {
    const session = active;
    active = undefined;
    if (session) {
      clearTimeout(session.timer);
      session.controller.abort();
      cancelAnimationFrame(session.raf);
      session.stream?.getTracks().forEach(track => track.stop());
      if (session.model) {
        Promise.resolve(session.pending).catch(() => {}).then(() => session.model.close()).catch(() => {});
      }
    }
    meter.hidden = true;
    video.pause();
    video.srcObject = null;
    roles.clear();
    overlay.clear();
    preview.hidden = true;
    if (session) onStop();
  }

  function fail(message) {
    stop();
    show(message);
    retry.hidden = false;
    guide.hidden = true;
    preview.classList.add('camera-error');
  }

  async function start() {
    stop();
    retry.hidden = true;
    preview.classList.remove('camera-error');
    if (!navigator.mediaDevices?.getUserMedia) {
      fail('Open the HTTPS game link to use the camera.');
      return;
    }
    const session = { controller: new AbortController() };
    active = session;
    guide.hidden = true;
    show('Waiting for camera permission…');
    deadline(session, 45000, 'Camera permission timed out. Check site permissions and retry.');
    try {
      const permission = navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 } },
      });
      // Start the download alongside permission, while keeping getUserMedia on the tap.
      const progress = ({ loaded, total, attempt }) => {
        if (active !== session) return;
        meter.hidden = false; meter.value = loaded / total;
        if (!session.preview) return;
        deadline(session, 50000, 'Tracking download timed out. Check your connection and retry.');
        const zh = getLanguage() === 'zh';
        const label = attempt ? (zh ? '重试' : 'Retry') : (zh ? '手势模型' : 'Hand model');
        show(label + ' ' + Math.floor(100 * loaded / total) + '% · ' + (loaded / 1048576).toFixed(1) + '/' + (total / 1048576).toFixed(1) + ' MB');
      };
      let last;
      const download = loadHands(value => { last = value; progress(value); }, session.controller.signal);
      download.catch(() => {}); // Permission or playback may still be pending.
      const stream = await permission;
      if (active !== session) { stream.getTracks().forEach(track => track.stop()); return; }
      session.stream = stream;
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => { if (active === session) fail('Camera disconnected. Tap Camera to retry.'); });
      }
      deadline(session, 12000, 'Camera preview stalled. Tap Retry camera.');
      video.srcObject = stream;
      await video.play();
      if (active !== session) return;
      session.preview = true;
      session.phase = 'download';
      show('Loading hand tracking…');
      deadline(session, 50000, 'Tracking download timed out. Check your connection and retry.');
      if (last) progress(last);
      const locateFile = await download;
      if (active !== session) return;
      meter.hidden = true;
      session.phase = 'init';
      show('Starting hand recognition…');
      deadline(session, 30000, 'Gesture initialization timed out. Retry camera.');
      await loadLibrary(locateFile);
      if (active !== session) return;
      const model = session.model = new window.Hands({ locateFile });
      model.setOptions({ maxNumHands: 2, modelComplexity: 0, minDetectionConfidence: 0.6, minTrackingConfidence: 0.5 });
      model.onResults(({ multiHandLandmarks }) => {
        if (active !== session || !canTrack()) return;
        if (!session.ready) { session.ready = true; guide.hidden = false; }
        const now = performance.now(), cut = isCut();
        const aspect = video.videoWidth / video.videoHeight || 4 / 3;
        const hands = multiHandLandmarks || [];
        const {cast:hand,paired,entered} = roles.sample(hands,now,aspect);
        if (entered) cancelGesture();
        if (!paired) onSample(hand,now,aspect);
        const state = paired ? {} : feedback(now);
        overlay.draw(hands[0],state,paired ? 0 : charge(),cut && !paired,hands[1]);
        const zh = getLanguage() === 'zh';
        const label = paired ? (roles.turn(now)
          ? (zh ? '双掌移动转向' : 'Move both palms to turn')
          : (zh ? '双掌张开转向' : 'Open both palms to turn'))
          : !hand && state.drawing ? (zh ? '保持捏合，回到画面' : 'Return with fingers pinched')
          : state.switching ? (state.switched ? (zh ? '收起剪刀手再切换' : 'Relax before switching again') : (zh ? '保持剪刀手切换' : 'Hold V to switch'))
          : state.released ? (zh ? '已释放' : 'Released')
          : !hand ? (zh ? '双掌转向 · 单手施法' : 'Two palms turn · One hand casts')
          : cut && state.drawing ? (zh ? '划线中 · 松指释放' : 'Drawing · Unpinch to release')
          : cut ? (zh ? '捏合划线，松开斩击' : 'Pinch, draw and release')
          : state.charging ? (zh ? '蓄力中 · 握拳释放' : 'Charging · Fist to release')
          : (zh ? '张掌施法 · 剪刀手切换' : 'Palm to cast · V to switch');
        if (status.textContent !== label) show(label);
        guide.hidden = !cut || paired;
      });
      session.pending = model.initialize();
      await session.pending;
      if (active !== session) return;
      show('Checking first camera frame…');
      deadline(session, 15000, 'No camera frames. Tap Retry camera.');
      let sentAt = -Infinity, lastFrame = -1, busy = false;
      const tick = now => {
        if (active !== session) return;
        session.raf = requestAnimationFrame(tick);
        if (!canTrack()) { clearTimeout(session.timer); session.timer = null; return; }
        if (!session.timer) deadline(session, 15000, 'No camera frames. Tap Retry camera.');
        if (busy || video.readyState < 2 || !video.videoWidth || now - sentAt < (isCut() ? 40 : 66) || video.currentTime === lastFrame) return;
        sentAt = now;
        lastFrame = video.currentTime;
        busy = true;
        session.pending = Promise.resolve().then(() => {
          if (active !== session) return;
          const width = 320, height = Math.round(width * video.videoHeight / video.videoWidth);
          if (feed.width !== width || feed.height !== height) { feed.width = width; feed.height = height; }
          ctx.drawImage(video, 0, 0, width, height);
          return model.send({ image: feed });
        }).then(() => {
          if (active === session) deadline(session, 15000, 'No camera frames. Tap Retry camera.');
        });
        session.pending.catch(() => {
          if (active === session) fail('Hand tracking could not start. Tap Camera to retry.');
        }).finally(() => { busy = false; });
      };
      session.raf = requestAnimationFrame(tick);
    } catch (error) {
      if (active !== session) return;
      console.warn('Camera startup failed', error.name, error.message);
      if (session.phase === 'download') {
        const reason = String(error.message || error.name).slice(0, 72);
        fail((getLanguage() === 'zh' ? '模型下载失败，点重试可继续。' : 'Model download failed. Retry to resume. ') + reason);
      } else if (session.phase === 'init') fail('Gesture initialization failed. Retry camera.');
      else if (error.name === 'NotAllowedError') fail('Camera blocked. Allow camera access in your browser and retry.');
      else if (error.name === 'NotFoundError') fail('No camera found.');
      else if (error.name === 'NotReadableError') fail('Camera is busy. Close other camera apps and retry.');
      else fail('Hand tracking could not start. Tap Camera to retry.');
    }
  }

  return { start, stop, turn:roles.turn, resetTurn:roles.clear, get active() { return Boolean(active); }, get starting() { return Boolean(active && !active.ready); } };
}
