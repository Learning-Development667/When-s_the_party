// The app's own camera: a live picture, a flip button (selfie or back camera) and
// a shutter. It replaces the iPhone's camera for websites, which can black out
// when switched to the selfie camera. Photos never leave the phone until they
// have been shrunk (see lib/images.js).
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { Sheet } from './kit.jsx';
import { haptic } from '../lib/util.js';

export const canUseCamera = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

/**
 * shape: 'square' (profile photo) or 'wide' (calendar background, 4:3).
 * onCapture(canvas) gets the picture; onLibrary() opens the photo library instead.
 */
export function CameraSheet({ title = 'Take a photo', shape = 'square', facing: startFacing = 'user', onCapture, onLibrary, onClose }) {
  const video = useRef(null);
  const [facing, setFacing] = useState(startFacing);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    let stream = null; let gone = false;
    setReady(false); setError('');
    navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then(async (s) => {
        if (gone) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        const v = video.current;
        v.srcObject = s;
        try { await v.play(); } catch { /* starts once visible */ }
        setReady(true);
      })
      .catch((err) => {
        console.warn('camera', err);
        setError(err && err.name === 'NotAllowedError'
          ? 'The camera is turned off for this site. You can allow it in your phone\'s settings, or choose a photo instead.'
          : 'The camera couldn\'t start. You can choose a photo instead.');
      });
    return () => { gone = true; if (stream) stream.getTracks().forEach((t) => t.stop()); };
  }, [facing]);

  const mirror = facing === 'user';
  const snap = (close) => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const vw = v.videoWidth; const vh = v.videoHeight;
    // Keep the same part of the picture that the preview shows.
    const ratio = shape === 'square' ? 1 : 4 / 3;
    let sw = vw; let sh = Math.round(vw / ratio);
    if (sh > vh) { sh = vh; sw = Math.round(vh * ratio); }
    const sx = Math.round((vw - sw) / 2); const sy = Math.round((vh - sh) / 2);
    const canvas = document.createElement('canvas');
    canvas.width = sw; canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (mirror) { ctx.translate(sw, 0); ctx.scale(-1, 1); } // a selfie looks the way the preview did
    ctx.drawImage(v, sx, sy, sw, sh, 0, 0, sw, sh);
    haptic(12);
    setFlash(true);
    setTimeout(() => { onCapture(canvas); close(); }, 160);
  };

  return (
    <Sheet title={title} onClose={onClose}
      footer={(close) => (
        <div class="camera-controls">
          <button type="button" class="btn sm" onClick={() => { close(); setTimeout(onLibrary, 200); }}><Icon name="image" size={16} /> Library</button>
          <button type="button" class="shutter" aria-label="Take the photo" disabled={!ready} onClick={() => snap(close)} data-autofocus><span /></button>
          <button type="button" class="btn sm" aria-label={facing === 'user' ? 'Switch to the back camera' : 'Switch to the selfie camera'}
            onClick={() => { haptic(8); setFacing(facing === 'user' ? 'environment' : 'user'); }}><Icon name="repeat" size={16} /> Flip</button>
        </div>
      )}>
      <div class={`camera ${shape}${mirror ? ' mirror' : ''}${flash ? ' flash' : ''}`}>
        <video ref={video} playsInline muted autoPlay />
        {!ready && !error && <p class="camera-note">Starting the camera...</p>}
        {error && <p class="camera-note">{error}</p>}
      </div>
    </Sheet>
  );
}
