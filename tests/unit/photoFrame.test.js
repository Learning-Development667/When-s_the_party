import { describe, it, expect } from 'vitest';
import { MAX_ZOOM, cameraBlockedHelp, clampView, coverSize, cropRect, panView, photoStyle, startView, zoomView } from '../../src/lib/photoFrame.js';

const W = 4000; const H = 3000; // a 4:3 phone photo

describe('framing a photo', () => {
  it('starts centred and filling the frame, like the camera preview', () => {
    expect(cropRect(startView(W, H), W, H, 1)).toEqual({ sx: 500, sy: 0, sw: 3000, sh: 3000 });
    expect(cropRect(startView(W, H), W, H, 4 / 3)).toEqual({ sx: 0, sy: 0, sw: 4000, sh: 3000 });
    // A tall photo in a wide frame keeps the middle band.
    const tall = cropRect(startView(3000, 4000), 3000, 4000, 4 / 3);
    expect(tall.sw).toBe(3000); expect(tall.sh).toBe(2250); expect(tall.sy).toBe(875);
  });

  it('follows the finger when dragged, and never shows an empty edge', () => {
    const v = startView(W, H);
    // Frame 300px across shows 3000 photo pixels: 1 screen px = 10 photo px. Drag right 30px: the photo moves right.
    const moved = panView(v, 30, 0, 300, W, H, 1);
    expect(moved.cx).toBe(2000 - 300);
    // Dragging much too far stops at the photo's edge.
    const far = panView(v, 5000, 5000, 300, W, H, 1);
    expect(cropRect(far, W, H, 1)).toEqual({ sx: 0, sy: 0, sw: 3000, sh: 3000 });
    // At zoom 1 a square crop of a landscape photo can't move up or down.
    expect(panView(v, 0, 40, 300, W, H, 1).cy).toBe(1500);
  });

  it('zooms between 1x and the maximum, keeping the pinched spot still', () => {
    const v = startView(W, H);
    expect(zoomView(v, 0.2, 0.5, 0.5, W, H, 1).zoom).toBe(1);
    expect(zoomView(v, 99, 0.5, 0.5, W, H, 1).zoom).toBe(MAX_ZOOM);
    const before = cropRect(v, W, H, 1);
    const z = zoomView(v, 2, 0.25, 0.25, W, H, 1);
    const after = cropRect(z, W, H, 1);
    const spot = (r) => [r.sx + 0.25 * r.sw, r.sy + 0.25 * r.sh];
    expect(after.sw).toBe(1500);
    expect(spot(after)[0]).toBeCloseTo(spot(before)[0]);
    expect(spot(after)[1]).toBeCloseTo(spot(before)[1]);
  });

  it('clamps a view that drifted outside the photo', () => {
    const c = clampView({ zoom: 2, cx: -100, cy: 99999 }, W, H, 1);
    expect(c).toEqual({ zoom: 2, cx: 750, cy: 3000 - 750 });
  });

  it('places the photo so the frame shows exactly the part that will be kept', () => {
    const v = zoomView(startView(W, H), 2, 0.5, 0.5, W, H, 1);
    const r = cropRect(v, W, H, 1);
    const st = photoStyle(v, W, H, 1);
    expect(st.width).toBe(`${Math.round((W / r.sw) * 10000) / 100}%`);
    expect(parseFloat(st.left)).toBeCloseTo((-r.sx / r.sw) * 100, 1);
    expect(parseFloat(st.top)).toBeCloseTo((-r.sy / r.sh) * 100, 1);
    expect(coverSize(W, H, 1)).toEqual({ sw: 3000, sh: 3000 });
  });
});

describe('camera turned off', () => {
  it('names the route for each kind of device, and offers the photo library', () => {
    const cases = [
      // The phone lists the app as "Get Together" (beta round 3).
      [{ native: true, iOS: true }, /iPhone's Settings, find Get Together .*switch on Camera/],
      [{ native: true, android: true }, /Apps, Get Together, Permissions, Camera, and choose Allow only while using the app/],
      [{ iOS: true, safari: true }, /Safari \(under Apps on newer iPhones\), then Camera/],
      [{ iOS: true }, /find your browser/],
      [{ android: true }, /left of the web address, then Permissions/],
      [{ desktop: true }, /Click the icon to the left of the web address/],
      [undefined, /web address/],
    ];
    for (const [pf, re] of cases) {
      const text = cameraBlockedHelp(pf);
      expect(text).toMatch(re);
      expect(text).toMatch(/choose a photo instead\.$/);
      expect(text).not.toMatch(/—/); // no em dashes in UI text
    }
  });
});
