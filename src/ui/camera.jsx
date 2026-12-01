// The app's own camera: a live picture, a flip button (selfie or back camera) and
// a shutter. It replaces the iPhone's camera for websites, which can black out
// when switched to the selfie camera. After a shot (or a photo from the library) the
// picture can be moved and zoomed in its final shape before it is used. Photos never
// leave the phone until they have been shrunk (see lib/images.js).
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { Sheet, Spinner, toast } from './kit.jsx';
import { haptic, platform } from '../lib/util.js';
import { cropToCanvas, fileToCanvas, pickImage } from '../lib/images.js';
import { MAX_ZOOM, cameraBlockedHelp, cropRect, panView, photoStyle, startView, zoomView } from '../lib/photoFrame.js';

export const canUseCamera = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

/**
 * shape: 'square' (profile photo) or 'wide' (calendar background, 4:3).
 * file: start from this photo (already picked from the library) instead of the camera.
 * onCapture(canvas) gets the framed picture.
 */
export function CameraSheet({ title = 'Take a photo', shape = 'square', facing: startFacing = 'user', file = null, onCapture, onClose }) {
  const ratio = shape === 'square' ? 1 : 4 / 3;
  const live = !file && canUseCamera(); // false: library only, no camera at all
  const video = useRef(null);
  const frame = useRef(null);
  const [facing, setFacing] = useState(startFacing);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null); // { text, kind: 'blocked' | 'camera' | 'photo' }
  const [flash, setFlash] = useState(false);
  const [loading, setLoading] = useState(!!file);
  // After a shot (or a library pick) the photo is shown in its final shape, to move and zoom,
  // with Retake and Use photo. Nothing is saved until Use photo.
  const [shot, setShot] = useState(null); // { canvas, url, from: 'camera' | 'library' }
  const [view, setView] = useState(null);
  const showShot = (canvas, from) => {
    setShot({ canvas, url: canvas.toDataURL('image/jpeg', 0.88), from });
    setView(startView(canvas.width, canvas.height));
    setError(null);
  };
  const openFile = async (f) => {
    setLoading(true);
    try { showShot(await fileToCanvas(f), 'library'); }
    catch {
      // With the camera on, keep it on and just say so; with no camera, explain in the panel.
      if (live) toast('That photo couldn\'t be opened. Try a different one.', { bad: true });
      else setError({ text: 'That photo couldn\'t be opened. Try a different one.', kind: 'photo' });
    }
    finally { setLoading(false); }
  };
  const fromLibrary = async () => {
    const f = await pickImage();
    if (f) openFile(f);
  };
  useEffect(() => { if (file) openFile(file); }, []);
  // Once there's a photo, put the keyboard on it (arrow keys move it), and keep Escape inside this sheet.
  useEffect(() => { if (shot && frame.current) frame.current.focus({ preventScroll: true }); }, [shot]);

  useEffect(() => {
    if (!live) return undefined;
    let stream = null; let gone = false;
    setReady(false); setError(null);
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
        const blocked = !!err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
        setError(blocked
          ? { text: cameraBlockedHelp(platform()), kind: 'blocked' }
          : { text: 'The camera couldn\'t start. You can choose a photo instead.', kind: 'camera' });
      });
    return () => { gone = true; if (stream) stream.getTracks().forEach((t) => t.stop()); };
  }, [facing, live]);

  const mirror = facing === 'user';
  const snap = () => {
    const v = video.current;
    if (!ready || !v || !v.videoWidth) return;
    // The whole picture is kept, so it can still be moved; it starts framed as the preview was.
    const vw = v.videoWidth; const vh = v.videoHeight;
    const canvas = document.createElement('canvas');
    canvas.width = vw; canvas.height = vh;
    const ctx = canvas.getContext('2d');
    if (mirror) { ctx.translate(vw, 0); ctx.scale(-1, 1); } // a selfie looks the way the preview did
    ctx.drawImage(v, 0, 0, vw, vh);
    haptic(12);
    setFlash(true);
    setTimeout(() => { setFlash(false); showShot(canvas, 'camera'); }, 160);
  };

  // Moving and zooming the photo: drag with one finger (or the mouse), pinch with two,
  // the mouse wheel, the slider, or the arrow keys and + and -.
  const w = shot ? shot.canvas.width : 1; const h = shot ? shot.canvas.height : 1;
  const pointers = useRef(new Map());
  const box = () => (frame.current ? frame.current.getBoundingClientRect() : { left: 0, top: 0, width: 1, height: 1 });
  const onPointerDown = (e) => {
    if (!shot) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* older browsers */ }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onPointerMove = (e) => {
    const map = pointers.current;
    const prev = map.get(e.pointerId);
    if (!prev || !shot) return;
    const r = box();
    const now = { x: e.clientX, y: e.clientY };
    if (map.size === 1) {
      setView((v) => panView(v, now.x - prev.x, now.y - prev.y, r.width, w, h, ratio));
    } else {
      const other = [...map.entries()].find(([id]) => id !== e.pointerId)[1];
      const d0 = Math.hypot(prev.x - other.x, prev.y - other.y) || 1;
      const d1 = Math.hypot(now.x - other.x, now.y - other.y) || 1;
      const m0 = { x: (prev.x + other.x) / 2, y: (prev.y + other.y) / 2 };
      const m1 = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 };
      setView((v) => {
        const moved = panView(v, m1.x - m0.x, m1.y - m0.y, r.width, w, h, ratio);
        return zoomView(moved, moved.zoom * (d1 / d0), (m1.x - r.left) / r.width, (m1.y - r.top) / r.height, w, h, ratio);
      });
    }
    map.set(e.pointerId, now);
  };
  const onPointerUp = (e) => { pointers.current.delete(e.pointerId); };
  const onWheel = (e) => {
    if (!shot) return;
    e.preventDefault();
    const r = box();
    const fx = (e.clientX - r.left) / r.width; const fy = (e.clientY - r.top) / r.height;
    setView((v) => zoomView(v, v.zoom * Math.exp(-e.deltaY * 0.0015), fx, fy, w, h, ratio));
  };
  const onKeyDown = (e) => {
    if (!shot) return;
    const step = box().width * 0.05;
    const pan = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (pan) { e.preventDefault(); setView((v) => panView(v, pan[0], pan[1], box().width, w, h, ratio)); return; }
    if (e.key === '+' || e.key === '=' || e.key === '-') {
      e.preventDefault();
      const by = e.key === '-' ? 1 / 1.2 : 1.2;
      setView((v) => zoomView(v, v.zoom * by, 0.5, 0.5, w, h, ratio));
    }
  };

  const usePhoto = (close) => {
    haptic([10, 30, 10]);
    const canvas = cropToCanvas(shot.canvas, cropRect(view, w, h, ratio), shape === 'square' ? 1024 : 1600);
    onCapture(canvas);
    close();
  };
  const again = () => {
    haptic(6);
    if (shot && shot.from === 'library') { fromLibrary(); return; }
    setShot(null); setView(null);
  };

  const footer = (close) => {
    if (shot) {
      return (
        <div class="camera-controls two">
          <button type="button" class="btn" onClick={again}>
            {shot.from === 'library' ? <><Icon name="image" size={16} /> Choose another</> : <><Icon name="refresh" size={16} /> Retake</>}
          </button>
          <button type="button" class="btn primary" data-autofocus onClick={() => usePhoto(close)}><Icon name="check" size={16} /> Use photo</button>
        </div>
      );
    }
    // No camera (turned off, broken, or a photo that wouldn't open): one clear way forward.
    if (error || !live) {
      if (loading) return null;
      return (
        <div class="camera-controls">
          {live && error && error.kind === 'camera' && (
            <button type="button" class="btn" aria-label={facing === 'user' ? 'Try the back camera' : 'Try the selfie camera'}
              onClick={() => { haptic(8); setFacing(facing === 'user' ? 'environment' : 'user'); }}><Icon name="repeat" size={16} /> Flip</button>
          )}
          <button type="button" class="btn primary grow" data-autofocus onClick={fromLibrary}><Icon name="image" size={16} /> {error && error.kind === 'photo' ? 'Choose another photo' : 'Choose a photo instead'}</button>
        </div>
      );
    }
    return (
      <div class="camera-controls">
        <button type="button" class="btn" onClick={fromLibrary}><Icon name="image" size={16} /> Library</button>
        <button type="button" class="shutter" aria-label={ready ? 'Take the photo' : 'Take the photo (the camera is starting)'} aria-disabled={!ready} onClick={snap} data-autofocus><span /></button>
        <button type="button" class="btn" aria-label={facing === 'user' ? 'Flip to the back camera' : 'Flip to the selfie camera'}
          onClick={() => { haptic(8); setFacing(facing === 'user' ? 'environment' : 'user'); }}><Icon name="repeat" size={16} /> Flip</button>
      </div>
    );
  };

  const hint = shape === 'square'
    ? 'Drag to move it, pinch or use the slider to zoom. The circle is what people see.'
    : 'Drag to move it, pinch or use the slider to zoom. The clear strip is what shows across the top of your group.';

  return (
    <Sheet title={title} onClose={onClose} dirty={() => !!shot} footer={footer}>
      <div ref={frame} class={`camera ${shape}${mirror && !shot ? ' mirror' : ''}${flash ? ' flash' : ''}${shot ? ' framing' : ''}`}
        tabIndex={shot ? 0 : undefined} role={shot ? 'group' : undefined}
        aria-label={shot ? 'Your photo, as it will look. Use the arrow keys to move it, and plus or minus to zoom.' : undefined}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onWheel={onWheel} onKeyDown={onKeyDown}>
        {live && <video ref={video} playsInline muted autoPlay style={shot ? { visibility: 'hidden' } : undefined} />}
        {shot && view && <img class="camera-shot" src={shot.url} alt="" draggable={false} style={photoStyle(view, w, h, ratio)} />}
        {(shot || !error) && <span class="camera-guide" aria-hidden="true" />}
        {!shot && (loading || (live && !ready && !error)) && (
          <p class="camera-note" role="status">{loading ? <><Spinner /> <span class="sr-only">Opening your photo</span></> : 'Starting the camera...'}</p>
        )}
        {!shot && !loading && error && <div class="camera-note" role="alert"><p>{error.text}</p></div>}
      </div>
      {shot && view && (
        <div class="stack sm" style={{ marginTop: '12px' }}>
          <label class="zoom-row">
            <Icon name="image" size={14} />
            <span class="sr-only">Zoom</span>
            <input type="range" class="zoom-slider" min="1" max={MAX_ZOOM} step="0.01" value={view.zoom}
              onInput={(e) => { const z = Number(e.currentTarget.value); setView((v) => zoomView(v, z, 0.5, 0.5, w, h, ratio)); }} />
            <Icon name="image" size={22} />
          </label>
          <p class="small muted center">{hint}</p>
        </div>
      )}
    </Sheet>
  );
}
