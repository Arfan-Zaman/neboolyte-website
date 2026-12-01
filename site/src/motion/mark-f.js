// The Neboolyte mark, "Growth, completed": an infinity loop with a small lobe and a large lobe,
// and a gap in the large lobe that the neon-lemon piece fills.
// Single source of truth for the website (2D and 3D) and the logo export scripts. Plain ESM.
//
// u runs 0..1 around the loop. u = 0 is the far right; the loop crosses itself at
// u = 0.25 (this strand passes OVER) and u = 0.75 (this strand passes UNDER).
// The right lobe is u in (0.75, 1.25); the left lobe is u in (0.25, 0.75).

export const VIEW = { w: 240, h: 112, cx: 120, cy: 56 };
export const STROKE = 13;            // band thickness for flat artwork, in viewBox units
export const SL = 0.74;              // left lobe scale
export const SR = 1.14;              // right lobe scale
export const GAP = [0.86, 0.985];    // where the chrome loop is open (top of the large lobe)
export const LIGHT = [0.872, 0.973]; // the lemon piece, with clearance inside the gap
const A = 92, K = 1.25;
const OX = VIEW.cx + (A * (SL - SR)) / 2;   // x of the crossing, so the whole mark is centred

// Starting rings for the intro: a small ring (your business) and a large ring (Neboolyte).
const RING = { l: { r: 22, x: 62 }, r: { r: 34, x: 72 } };

// Point on the finished loop.
export function markPoint(u) {
  return markPointAt(u, 1);
}

// Point at intro progress p: 0 = two separate rings, 1 = the finished loop.
export function markPointAt(u, p) {
  const t = (((u % 1) + 1) % 1) * Math.PI * 2;
  const right = Math.cos(t) >= 0;
  // tau is the position within the lobe, from -PI/2 (crossing) through 0 (outermost) to PI/2 (crossing).
  let tau = right ? t : t - Math.PI;
  if (tau > Math.PI / 2) tau -= Math.PI * 2;
  const s = Math.sin(tau), c = Math.cos(tau), d = 1 + s * s;
  const k = right ? SR : SL, side = right ? 1 : -1, ring = right ? RING.r : RING.l;
  const lx = (k * A * c) / d, ly = (k * K * A * s * c) / d;                 // loop
  const rx = ring.x + ring.r * Math.cos(2 * tau), ry = ring.r * Math.sin(2 * tau);  // ring
  return [OX + side * (rx + (lx - rx) * p), VIEW.cy + (ry + (ly - ry) * p)];
}

const f = (n) => Math.round(n * 100) / 100;

// SVG path data along the loop from u0 to u1 (u1 may exceed 1 to wrap).
export function markPath(u0, u1, n = 200) {
  let d = "";
  for (let i = 0; i <= n; i++) {
    const [x, y] = markPoint(u0 + ((u1 - u0) * i) / n);
    d += (i ? "L" : "M") + f(x) + " " + f(y);
  }
  return d;
}
