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
    const session = {};
    active = session;
    guide.hidden = true;
    show('Waiting for camera permission…');
    deadline(session, 45000, 'Camera permission timed out. Check site permissions and retry.');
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
      deadline(session, 12000, 'Camera preview stalled. Tap Retry camera.');
      video.srcObject = stream;
      await video.play();
      if (active !== session) return;
      show('Loading hand tracking…');
      deadline(session, 45000, 'Tracking download timed out. Check your connection and retry.');
      await loadLibrary();
      if (active === session) show('Preparing gesture model…');
      if (active !== session) return;
      const model = session.model = new window.Hands({ locateFile: file => new URL(file, base).href });
      model.setOptions({ maxNumHands: 1, modelComplexity: 0, minDetectionConfidence: 0.6, minTrackingConfidence: 0.5 });
      model.onResults(({ multiHandLandmarks }) => {
        if (active !== session || !canTrack()) return;
        if (!session.ready) { session.ready = true; guide.hidden = false; show('Show one hand'); }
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
      show('Checking first camera frame…');
      deadline(session, 15000, 'No camera frames. Tap Retry camera.');
      let sentAt = -Infinity, lastFrame = -1, busy = false;
      const tick = now => {
        if (active !== session) return;
        session.raf = requestAnimationFrame(tick);
        if (!canTrack()) { clearTimeout(session.timer); session.timer = null; return; }
        if (!session.timer) deadline(session, 15000, 'No camera frames. Tap Retry camera.');
        if (busy || video.readyState < 2 || !video.videoWidth || now - sentAt < 66 || video.currentTime === lastFrame) return;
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
      if (error.name === 'NotAllowedError') fail('Camera blocked. Allow camera access in your browser and retry.');
      else if (error.name === 'NotFoundError') fail('No camera found.');
      else if (error.name === 'NotReadableError') fail('Camera is busy. Close other camera apps and retry.');
      else fail('Hand tracking could not start. Tap Camera to retry.');
    }
  }

  return { start, stop, get active() { return Boolean(active); }, get starting() { return Boolean(active && !active.ready); } };
}
