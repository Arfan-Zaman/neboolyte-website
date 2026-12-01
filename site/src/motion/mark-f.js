// Mark F, "Growth, completed": an infinity loop with a small lobe and a large lobe,
// and a gap in the large lobe that the neon-lemon piece fills.
// u runs 0..1 around the loop. u = 0 is the far right; the loop crosses itself at u = 0.25 (over) and 0.75 (under).

export const VIEW = { w: 240, h: 112, cx: 120, cy: 56 };
export const SL = 0.74;            // left lobe scale
export const SR = 1.14;            // right lobe scale
export const GAP = [0.86, 0.985];  // where the chrome loop is open (top of the large lobe)
export const LIGHT = [0.872, 0.973]; // the lemon piece, with clearance inside the gap
const A = 92, K = 1.25;
const OX = VIEW.cx + (A * (SL - SR)) / 2;

export function markPoint(u) {
  const t = u * Math.PI * 2, s = Math.sin(t), c = Math.cos(t), d = 1 + s * s;
  const k = c >= 0 ? SR : SL;
  return [OX + (k * A * c) / d, VIEW.cy + (k * K * A * s * c) / d];
}
