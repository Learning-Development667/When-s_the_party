// A burst of confetti in brand colours for the big moments.
import { haptic, reducedMotion } from './util.js';

const COLOURS = ['#FF3D8B', '#FFC531', '#22E1A5', '#36B5FF', '#9B5CFF', '#FFFFFF', '#7B2FF7'];

export function celebrate({ duration = 2800 } = {}) {
  haptic([30, 60, 30, 60, 80]);
  if (reducedMotion()) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth; const h = window.innerHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const count = Math.min(170, Math.round(w / 3) + 60);
  const pieces = Array.from({ length: count }, (_, i) => {
    const fromLeft = i % 2 === 0;
    const angle = (fromLeft ? -Math.PI / 3 : -2 * Math.PI / 3) + (Math.random() - 0.5) * 0.9;
    const speed = 9 + Math.random() * 12;
    return {
      x: fromLeft ? -10 : w + 10, y: h * (0.55 + Math.random() * 0.25),
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      size: 6 + Math.random() * 7, rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4,
      colour: COLOURS[i % COLOURS.length], round: i % 4 === 0, wobble: Math.random() * 10,
    };
  });
  const start = performance.now();
  function frame(now) {
    const t = now - start;
    ctx.clearRect(0, 0, w, h);
    const fade = t > duration - 600 ? Math.max(0, (duration - t) / 600) : 1;
    for (const p of pieces) {
      p.vy += 0.32; p.vx *= 0.99; p.vy *= 0.99;
      p.x += p.vx + Math.sin((t / 120) + p.wobble) * 0.8; p.y += p.vy; p.rot += p.vr;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.colour;
      if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2); ctx.fill(); }
      else ctx.fillRect(-p.size / 2, -p.size * 0.8, p.size, p.size * 1.6);
      ctx.restore();
    }
    if (t < duration) requestAnimationFrame(frame); else canvas.remove();
  }
  requestAnimationFrame(frame);
}
