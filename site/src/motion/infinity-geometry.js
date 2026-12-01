// Single source of truth for the Neboolyte infinity mark.
// Plain ESM so both the site and the logo export scripts can import it.
// Canvas: viewBox 0 0 240 112, centre (120, 56).

export const VIEW = { w: 240, h: 112, cx: 120, cy: 56 };
export const STROKE = 14;        // loop thickness in viewBox units
const A = 92;                    // half-width of the finished loop
const K = 1.25;                  // lobe fatness (1 = classic thin lemniscate)
const RING_R = 30;               // radius of each starting ring
const RING_X = 78;               // starting ring centre, distance from centre

const f = (n) => Math.round(n * 100) / 100;

// Point on the finished loop. t runs 0..2π around the whole figure eight.
export function loopPoint(t) {
  const s = Math.sin(t), c = Math.cos(t), d = 1 + s * s;
  return [VIEW.cx + (A * c) / d, VIEW.cy + (K * A * s * c) / d];
}

// The finished loop as one closed path. Used for the running light and static logos.
export function loopPath(n = 240) {
  let d = "";
  for (let i = 0; i <= n; i++) {
    const [x, y] = loopPoint((i / n) * Math.PI * 2);
    d += (i ? "L" : "M") + f(x) + " " + f(y);
  }
  return d + "Z";
}

// One lobe at morph progress p: 0 = a separate ring, 1 = half of the loop.
// side: 1 = right, -1 = left.
export function lobePath(side, p, n = 96) {
  let d = "";
  for (let i = 0; i <= n; i++) {
    const t = -Math.PI / 2 + (i / n) * Math.PI;      // lobe parameter
    const s = Math.sin(t), c = Math.cos(t), den = 1 + s * s;
    const lx = (A * c) / den, ly = (K * A * s * c) / den;      // lobe point
    const th = 2 * t;                                           // matching ring angle
    const rx = RING_X + RING_R * Math.cos(th), ry = RING_R * Math.sin(th);
    const x = VIEW.cx + side * (rx + (lx - rx) * p);
    const y = VIEW.cy + (ry + (ly - ry) * p);
    d += (i ? "L" : "M") + f(x) + " " + f(y);
  }
  return d + "Z";
}
