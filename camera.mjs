/* In-app camera: live viewfinder, shutter, retake / use. Photos stay on the device.
   Falls back to the phone's own camera app when live camera access is unavailable. */
const MAX_SIDE = 1600;

function fallbackCapture() {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.capture = 'environment';
    input.style.display = 'none';
    input.addEventListener('change', () => {
      resolve(input.files?.[0] || null);
      input.remove();
    });
    document.body.appendChild(input);
    input.click();
  });
}

export function openCamera({ notify = () => {} } = {}) {
  if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) return fallbackCapture();
  return new Promise(resolve => {
    let stream = null, facing = 'environment', shot = null, shotURL = '';
    const box = document.createElement('div');
    box.className = 'camera-overlay';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'カメラ');
    box.innerHTML =
      '<video class="camera-video" playsinline muted autoplay></video><img class="camera-shot" alt="撮影した写真" hidden>' +
      '<div class="camera-top"><button class="camera-icon" data-cam="close" aria-label="閉じる">✕</button><span>写真を撮る</span><button class="camera-icon" data-cam="flip" aria-label="カメラを切り替え">⟲</button></div>' +
      '<div class="camera-bottom"><div class="camera-live"><button class="camera-shutter" data-cam="shoot" aria-label="撮影"></button></div>' +
      '<div class="camera-review" hidden><button class="camera-text" data-cam="retake">撮り直す</button><button class="camera-use" data-cam="use">この写真を使う</button></div></div>';
    document.body.appendChild(box);
    document.body.classList.add('camera-open');
    const video = box.querySelector('video'), img = box.querySelector('.camera-shot');
    const live = box.querySelector('.camera-live'), review = box.querySelector('.camera-review');

    const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; };
    const close = () => {
      stop();
      if (shotURL) URL.revokeObjectURL(shotURL);
      document.body.classList.remove('camera-open');
      box.remove();
    };
    const finish = value => { close(); resolve(value); };
    async function start() {
      stop();
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
        video.srcObject = stream;
        await video.play().catch(() => {});
      } catch (e) {
        if (e?.name === 'NotAllowedError') {
          finish(null);
          notify('カメラの使用が許可されていません。ブラウザの設定でカメラを許可してください。');
        } else {
          // No usable live camera: hand over to the phone's own camera app.
          close();
          fallbackCapture().then(resolve);
        }
      }
    }

    function showReview(on) {
      live.hidden = on;
      review.hidden = !on;
      img.hidden = !on;
      video.hidden = on;
    }
    box.addEventListener('click', async e => {
      const a = e.target.closest('[data-cam]')?.dataset.cam;
      if (!a) return;
      if (a === 'close') finish(null);
      else if (a === 'flip') { facing = facing === 'environment' ? 'user' : 'environment'; await start(); }
      else if (a === 'shoot') {
        const w = video.videoWidth, h = video.videoHeight;
        if (!w || !h) return notify('カメラの準備中です。');
        const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        const ctx = canvas.getContext('2d');
        if (facing === 'user') { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        shot = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.86));
        if (!shot) return notify('撮影できませんでした。');
        if (shotURL) URL.revokeObjectURL(shotURL);
        shotURL = URL.createObjectURL(shot);
        img.src = shotURL;
        showReview(true);
      } else if (a === 'retake') { shot = null; showReview(false); }
      else if (a === 'use') finish(shot);
    });
    start();
  });
}
