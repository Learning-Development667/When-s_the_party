// The app's own camera: a live picture, a flip button (selfie or back camera) and
// a shutter. It replaces the iPhone's camera for websites, which can black out
// when switched to the selfie camera. Photos never leave the phone until they
// have been shrunk (see lib/images.js).
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { Sheet } from './kit.jsx';
import { haptic } from '../lib/util.js';
import { fileToCanvas, pickImage } from '../lib/images.js';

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
  // After a shot (or a library pick) the photo is shown in its final shape with Retake and
  // Use photo; nothing is saved until Use photo.
  const [shot, setShot] = useState(null); // { canvas, url }
  const showShot = (canvas) => setShot({ canvas, url: canvas.toDataURL('image/jpeg', 0.88) });
  const fromLibrary = async () => {
    const file = await pickImage();
    if (!file) return;
    try { showShot(await fileToCanvas(file, shape === 'square' ? 1 : 4 / 3)); }
    catch { setError('That photo couldn\'t be opened. Try a different one.'); }
  };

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
          ? 'The camera is turned off for The Get Together. To use it, open your phone\'s Settings, find The Get Together (or your browser) and allow the camera. Or choose a photo instead.'
          : 'The camera couldn\'t start. You can choose a photo instead.');
      });
    return () => { gone = true; if (stream) stream.getTracks().forEach((t) => t.stop()); };
  }, [facing]);

  const mirror = facing === 'user';
  const snap = () => {
    const v = video.current;
    if (!ready || !v || !v.videoWidth) return;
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
    setTimeout(() => { setFlash(false); showShot(canvas); }, 160);
  };

  return (
    <Sheet title={title} onClose={onClose} dirty={() => !!shot}
      footer={(close) => (shot ? (
        <div class="camera-controls">
          <button type="button" class="btn" onClick={() => { haptic(6); setShot(null); }}><Icon name="refresh" size={16} /> Retake</button>
          <button type="button" class="btn primary" data-autofocus onClick={() => { haptic([10, 30, 10]); onCapture(shot.canvas); close(); }}><Icon name="check" size={16} /> Use photo</button>
        </div>
      ) : (
        <div class="camera-controls">
          <button type="button" class="btn" onClick={fromLibrary}><Icon name="image" size={16} /> Library</button>
          <button type="button" class="shutter" aria-label={ready ? 'Take the photo' : 'Take the photo (the camera is starting)'} aria-disabled={!ready} onClick={snap} data-autofocus><span /></button>
          <button type="button" class="btn" aria-label={facing === 'user' ? 'Flip to the back camera' : 'Flip to the selfie camera'}
            onClick={() => { haptic(8); setFacing(facing === 'user' ? 'environment' : 'user'); }}><Icon name="repeat" size={16} /> Flip</button>
        </div>
      ))}>
      <div class={`camera ${shape}${mirror && !shot ? ' mirror' : ''}${flash ? ' flash' : ''}`}>
        <video ref={video} playsInline muted autoPlay style={shot ? { visibility: 'hidden' } : undefined} />
        {shot && <img class="camera-shot" src={shot.url} alt="Your photo, as it will look" />}
        {!shot && !ready && !error && <p class="camera-note">Starting the camera...</p>}
        {!shot && error && (
          <div class="camera-note" role="alert">
            <p>{error}</p>
            <button type="button" class="btn sm" onClick={fromLibrary}><Icon name="image" size={16} /> Choose a photo instead</button>
          </div>
        )}
      </div>
      {shot && <p class="small muted center" style={{ marginTop: '10px' }}>This is how it will look. Happy with it?</p>}
    </Sheet>
  );
}
