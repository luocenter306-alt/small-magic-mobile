import './hand-camera.css';

const base = new URL('./vendor/hands/', document.baseURI);
let loadingLibrary;

function loadLibrary() {
  if (window.Hands) return Promise.resolve();
  loadingLibrary ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('hands.js', base).href;
    script.onload = resolve;
    script.onerror = () => { script.remove(); reject(new Error('MediaPipe script could not load')); };
    document.head.append(script);
  }).catch(error => { loadingLibrary = undefined; throw error; });
  return loadingLibrary;
}

export function createHandCamera({ onSample, onStop, canTrack }) {
  const preview = document.createElement('aside');
  preview.id = 'hand-camera';
  preview.hidden = true;
  preview.innerHTML = `<div class="hand-video"><video autoplay muted playsinline></video><span class="hand-dot" hidden></span></div>
    <p class="hand-status" role="status"></p>
    <p class="hand-guide">Open palm to aim. Pinch, move, then release to cut. Hold a fist to reset.</p>`;
  document.body.append(preview);
  const video = preview.querySelector('video'), status = preview.querySelector('.hand-status');
  const dot = preview.querySelector('.hand-dot');
  const guide = preview.querySelector('.hand-guide');
  let active;

  function show(message) {
    preview.hidden = false;
    status.textContent = message;
  }

  function stop() {
    const session = active;
    active = undefined;
    if (session) {
      cancelAnimationFrame(session.raf);
      session.stream?.getTracks().forEach(track => track.stop());
      if (session.model) {
        Promise.resolve(session.pending).catch(() => {}).then(() => session.model.close()).catch(() => {});
      }
    }
    video.pause();
    video.srcObject = null;
    dot.hidden = true;
    preview.hidden = true;
    if (session) onStop();
  }

  function fail(message) {
    stop();
    show(message);
    preview.classList.add('camera-error');
  }

  async function start() {
    stop();
    preview.classList.remove('camera-error');
    if (!navigator.mediaDevices?.getUserMedia) {
      fail('Open the HTTPS game link to use the camera.');
      return;
    }
    const session = {};
    active = session;
    guide.hidden = true;
    show('Waiting for camera permission…');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 30 } },
      });
      if (active !== session) { stream.getTracks().forEach(track => track.stop()); return; }
      session.stream = stream;
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => { if (active === session) fail('Camera disconnected. Tap Camera to retry.'); });
      }
      video.srcObject = stream;
      await video.play();
      if (active !== session) return;
      show('Loading hand tracking…');
      await loadLibrary();
      if (active !== session) return;
      const model = session.model = new window.Hands({ locateFile: file => new URL(file, base).href });
      model.setOptions({ maxNumHands: 1, modelComplexity: 0, minDetectionConfidence: 0.6, minTrackingConfidence: 0.5 });
      model.onResults(({ multiHandLandmarks }) => {
        if (active !== session || !canTrack()) return;
        const hand = multiHandLandmarks?.[0] ?? null;
        const aspect = video.videoWidth / video.videoHeight || 4 / 3;
        dot.hidden = !hand;
        if (hand) {
          dot.style.left = ((1 - hand[8].x) * 100) + '%';
          dot.style.top = (hand[8].y * 100) + '%';
        }
        onSample(hand, performance.now(), aspect);
      });
      session.pending = model.initialize();
      await session.pending;
      if (active !== session) return;
      guide.hidden = false;
      show('Show one hand');
      let sentAt = -Infinity, lastFrame = -1, busy = false;
      const tick = now => {
        if (active !== session) return;
        session.raf = requestAnimationFrame(tick);
        if (busy || !canTrack() || video.readyState < 2 || now - sentAt < 50 || video.currentTime === lastFrame) return;
        sentAt = now;
        lastFrame = video.currentTime;
        busy = true;
        session.pending = Promise.resolve().then(() => model.send({ image: video }));
        session.pending.catch(() => {
          if (active === session) fail('Hand tracking could not start. Tap Camera to retry.');
        }).finally(() => { busy = false; });
      };
      session.ready = true;
      session.raf = requestAnimationFrame(tick);
    } catch (error) {
      if (active !== session) return;
      if (error.name === 'NotAllowedError') fail('Camera blocked. Allow camera access in your browser and retry.');
      else if (error.name === 'NotFoundError') fail('No camera found.');
      else if (error.name === 'NotReadableError') fail('Camera is busy. Close other camera apps and retry.');
      else fail('Hand tracking could not start. Tap Camera to retry.');
    }
  }

  return { start, stop, get active() { return Boolean(active); }, get starting() { return Boolean(active && !active.ready); } };
}
