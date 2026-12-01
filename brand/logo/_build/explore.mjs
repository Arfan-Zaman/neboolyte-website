// Redesign exploration: four more distinctive takes on the loop. Output: proof-redesign.png
// Run: node explore.mjs
import sharp from "sharp";

const W = 240, H = 112, CX = 120, CY = 56, SW = 13;
const GROUND = "#0A0F16", LEMON = "#DFFF3C";
const f = (n) => Math.round(n * 100) / 100;

// Lemniscate with independent lobe sizes. Returns points; crossing at index n/4 (over) and 3n/4 (under).
function lemniscate({ sl = 1, sr = 1, A = 92, K = 1.25, n = 400 }) {
  const ox = CX + (A * (sl - sr)) / 2;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2, s = Math.sin(t), c = Math.cos(t), d = 1 + s * s;
    const k = c >= 0 ? sr : sl;
    pts.push([ox + (k * A * c) / d, CY + (k * K * A * s * c) / d]);
  }
  return pts;
}

// Two true circles (letter o's) joined by straight tangent crossings. Same index convention as above.
function twinO({ rl = 34, rr = 34, gap = 1.14, n = 400 }) {
  const cl = rl * gap, cr = rr * gap;                 // centre distances from the crossing
  const ox = CX + (cl + rl - (cr + rr)) / 2;
  const al = Math.acos(rl / cl), ar = Math.acos(rr / cr);
  const q = n / 4, pts = [];
  // Start at rightmost point, go down-right arc to lower tangent, line to crossing (i = n/4) ...
  const arc = (cx, r, a0, a1, m) => { for (let i = 0; i < m; i++) { const a = a0 + ((a1 - a0) * i) / m; pts.push([ox + cx + r * Math.cos(a), CY + r * Math.sin(a)]); } };
  const line = (p0, p1, m) => { for (let i = 0; i < m; i++) pts.push([p0[0] + ((p1[0] - p0[0]) * i) / m, p0[1] + ((p1[1] - p0[1]) * i) / m]); };
  const TR = (sign) => [ox + cr - rr * Math.cos(ar), CY + sign * rr * Math.sin(ar)];
  const TL = (sign) => [ox - cl + rl * Math.cos(al), CY + sign * rl * Math.sin(al)];
  const O = [ox, CY];
  const m1 = Math.round(q * 0.72), m2 = q - m1;
  arc(cr, rr, 0, Math.PI - ar, m1); line(TR(1), O, m2);            // right lower half, to crossing
  line(O, TL(-1), m2); arc(-cl, rl, -al, -Math.PI, m1);             // into left upper
  arc(-cl, rl, Math.PI, al, m1); line(TL(1), O, m2);                // left lower, to crossing
  line(O, TR(-1), m2); arc(cr, rr, -(Math.PI - ar), 0, m1);         // into right upper
  return pts;
}

const d = (pts, a, b, close = false) => {
  const n = pts.length; let s = "";
  for (let i = a; i <= b; i++) { const p = pts[((i % n) + n) % n]; s += (i === a ? "M" : "L") + f(p[0]) + " " + f(p[1]); }
  return s + (close ? "Z" : "");
};

function mark(pts, { bridge = false, id }) {
  const n = pts.length;
  const cross = Math.round(n / 4), w = Math.round(n * 0.035);
  // Light sits on the top arc of the right-hand lobe (indices just before n, where y is above centre).
  const l0 = Math.round(n * 0.86), l1 = Math.round(n * 0.985), g = Math.round(n * 0.012);
  const chrome = `stroke="url(#${id})" stroke-width="${SW}" fill="none" stroke-linejoin="round"`;
  let s = `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${W}" y2="${H}">
    <stop offset="0" stop-color="#7F8A99"/><stop offset=".28" stop-color="#EEF2F6"/><stop offset=".52" stop-color="#8D97A5"/><stop offset=".78" stop-color="#EEF2F6"/><stop offset="1" stop-color="#7F8A99"/></linearGradient></defs>`;
  s += `<path d="${d(pts, 0, n, true)}" ${chrome}/>`;
  // Weave: the strand through index n/4 passes over; knock a channel either side, then redraw it.
  s += `<path d="${d(pts, cross - w, cross + w)}" stroke="${GROUND}" stroke-width="${SW + 7}" fill="none"/>`;
  s += `<path d="${d(pts, cross - w - 4, cross + w + 4)}" ${chrome}/>`;
  if (bridge) {
    s += `<path d="${d(pts, l0, l1)}" stroke="${GROUND}" stroke-width="${SW + 2}" fill="none"/>`;
    s += `<path d="${d(pts, l0 + g, l1 - g)}" stroke="${LEMON}" stroke-width="${SW}" fill="none"/>`;
  } else {
    s += `<path d="${d(pts, l0, l1)}" stroke="${LEMON}" stroke-width="${SW * 0.42}" fill="none" stroke-linecap="round"/>`;
  }
  return s;
}

const cands = [
  ["D  Growth", mark(lemniscate({ sl: 0.74, sr: 1.14 }), { id: "gd" })],
  ["E  Completed loop", mark(lemniscate({}), { bridge: true, id: "ge" })],
  ["F  Growth, completed", mark(lemniscate({ sl: 0.74, sr: 1.14 }), { bridge: true, id: "gf" })],
  ["G  Twin o", mark(twinO({ rl: 27, rr: 37 }), { bridge: true, id: "gg" })],
];

const CELL = 300, PAD = 24, rows = 250;
let inner = `<rect width="${CELL * cands.length}" height="${rows}" fill="${GROUND}"/>`;
cands.forEach(([name, m], i) => {
  const x = i * CELL + PAD, sc = (CELL - PAD * 2) / W;
  inner += `<g transform="translate(${x} 22) scale(${sc})">${m}</g>`;
  inner += `<g transform="translate(${x + 96} 158) scale(0.25)">${m.replaceAll(`g${"defg"[i]}`, `s${i}`)}</g>`;
  inner += `<text x="${x}" y="${rows - 18}" font-family="Helvetica, Arial" font-size="15" fill="#C9CFD8">${name}</text>`;
});
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CELL * cands.length}" height="${rows}" viewBox="0 0 ${CELL * cands.length} ${rows}">${inner}</svg>`;
await sharp(Buffer.from(svg), { density: 192 }).png().toFile(new URL("./proof-redesign.png", import.meta.url).pathname);
console.log("wrote proof-redesign.png");
