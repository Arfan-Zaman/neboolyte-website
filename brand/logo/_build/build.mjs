// Neboolyte flat logo set, mark F ("Growth, completed").
// Run: node build.mjs   (from brand/logo/_build). Regenerates every SVG/PNG in brand/logo and logo-sheet.html.
// Shape comes from site/src/motion/mark-f.js, the single source of truth shared with the website.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { VIEW, STROKE, GAP, LIGHT, markPoint } from "../../../site/src/motion/mark-f.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, "..");
const G = JSON.parse(fs.readFileSync(path.join(here, "glyphs-380.json"), "utf8"));
const g = G.glyphs;
const C = { ground: "#0A0F16", surface: "#131B26", chrome: "#C9CFD8", dim: "#7F8A99", text: "#EEF2F6", lemon: "#DFFF3C" };
const f = (n) => Math.round(n * 100) / 100;

// ---------- geometry helpers ----------
const seg = (u0, u1, n = 160) => { let d = ""; for (let i = 0; i <= n; i++) { const [x, y] = markPoint(u0 + ((u1 - u0) * i) / n); d += (i ? "L" : "M") + f(x) + " " + f(y); } return d; };
// u offset from u0 that covers `len` viewBox units of arc length (dir = +1 or -1).
function uAt(u0, len, dir) {
  let acc = 0, u = u0, p = markPoint(u0); const step = 0.0004 * dir;
  while (acc < len) { u += step; const q = markPoint(u); acc += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; }
  return u;
}
// Loop extents (centre line), used to place the mark by its ink box.
const EXT = (() => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < 2000; i++) { const [x, y] = markPoint(i / 2000); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x0, x1, y0, y1 }; })();
const ink = (sw) => ({ l: EXT.x0 - sw / 2, r: EXT.x1 + sw / 2, t: EXT.y0 - sw / 2, b: EXT.y1 + sw / 2, w: EXT.x1 - EXT.x0 + sw, h: EXT.y1 - EXT.y0 + sw });

// ---------- the mark ----------
// paint: "chrome" (gradient band + lemon piece) or a solid colour for the band. piece: colour of the completing piece.
// weave: real gap in the strand that passes under (through u = 0.75); the strand through u = 0.25 passes over.
function mark({ sw = STROKE, paint = "chrome", piece = C.lemon, weave = true, small = false, id = "m" }) {
  const margin = small ? sw * 0.42 : sw * 0.3;              // clear space between separate parts
  // The chrome band: open at the gap in the large lobe.
  let g0 = GAP[1], g1 = GAP[0] + 1, l0 = LIGHT[0], l1 = LIGHT[1];
  if (small) {                                               // widen the clearances so the piece stays separate when tiny
    const mid0 = uAt(GAP[0], 0, 1), mid1 = GAP[1];
    l0 = uAt(GAP[0], margin * 0.9, 1); l1 = uAt(GAP[1], margin * 0.9, -1);
    g1 = uAt(GAP[0], margin * 0.9, -1) + 1; g0 = uAt(GAP[1], margin * 0.9, 1);
  }
  const stroke = paint === "chrome" ? `url(#${id})` : paint;
  let parts = [];
  if (weave) {
    const clear = (sw / 2 + sw * 0.2) / Math.sin(2 * Math.atan(1.25));   // strands cross at about 103 degrees
    const a = uAt(0.75, clear, -1) + 1, b = uAt(0.75, clear, 1) + 1;
    parts = [seg(g0, a), seg(b, g1, 60)];
  } else parts = [seg(g0, g1, 300)];
  const defs = paint === "chrome" ? `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${VIEW.w}" y2="${VIEW.h}"><stop offset="0" stop-color="${C.dim}"/><stop offset=".28" stop-color="${C.text}"/><stop offset=".52" stop-color="#8D97A5"/><stop offset=".78" stop-color="${C.text}"/><stop offset="1" stop-color="${C.dim}"/></linearGradient></defs>` : "";
  return `${defs}<g fill="none" stroke-width="${f(sw)}" stroke-linejoin="round"><path d="${parts.join("")}" stroke="${stroke}"/><path d="${seg(l0, l1, 60)}" stroke="${piece}"/></g>`;
}

const svg = (w, h, inner, attrs = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(w)} ${f(h)}" ${attrs}>${inner}</svg>`;
// Mark on its own, cropped to its ink box plus a little air.
function markFile(opts) {
  const sw = opts.sw ?? STROKE, k = ink(sw), pad = 6;
  return svg(k.w + pad * 2, k.h + pad * 2, `<g transform="translate(${f(pad - k.l)} ${f(pad - k.t)})">${mark(opts)}</g>`, `role="img" aria-label="Neboolyte mark"`);
}

// ---------- wordmark ----------
const ASC = 710, DESC = 150, PAD = 70;
const O_TOP = g.o.bounds[3], O_BOT = g.o.bounds[1];           // the letter o, with overshoot
const STEM = 78;                                              // Geist 380 stem, font units: the mark's band matches it
const SPAN = EXT.y1 - EXT.y0;                                 // loop height on the centre line
const MS = (O_TOP - O_BOT - STEM) / SPAN;                     // mark scale: its ink height equals the o height
const WSW = STEM / MS;                                        // band thickness (viewBox units) inside the wordmark
const glyph = (ch, x, fill) => `<path transform="translate(${f(x)} 0)" d="${g[ch].d}" fill="${fill}"/>`;

function wordmark({ letters, markOpts, id }) {
  const k = ink(WSW); let x = 0, out = "";
  for (const ch of "neb") { out += glyph(ch, x, letters); x += g[ch].adv; }
  const bRight = x - g.b.adv + g.b.bounds[2];
  const markLeft = bRight + 84;                               // round-to-round, as b to o
  const markRight = markLeft + k.w * MS;
  x = markRight + 112 - g.l.bounds[0];                        // round-to-stem, a touch tighter than o to l
  for (const ch of "lyte") { out += glyph(ch, x, letters); x += g[ch].adv; }
  const W = x - g.e.adv + g.e.bounds[2] + PAD * 2, H = ASC + DESC + PAD * 2, base = PAD + ASC;
  const mid = (O_TOP + O_BOT) / 2;
  const m = `<g transform="translate(${f(PAD + markLeft - k.l * MS)} ${f(base - mid - VIEW.cy * MS)}) scale(${f(MS * 1000) / 1000})">${mark({ ...markOpts, sw: WSW, id })}</g>`;
  return { w: W, h: H, inner: `<g transform="translate(${PAD} ${base}) scale(1 -1)">${out}</g>${m}` };
}

function stacked({ letters, markOpts, id }) {
  const TR = 26; let x = 0, out = "";                        // real letters below, tracked out slightly
  for (const ch of "neboolyte") { out += glyph(ch, x, letters); x += g[ch].adv + TR; }
  const wordW = x - TR - (g.e.adv - g.e.bounds[2]);
  const k = ink(STROKE), ms = (wordW * 0.5) / k.w, markH = k.h * ms, GAPY = 250;
  const W = wordW + PAD * 2, H = PAD * 2 + markH + GAPY + ASC + DESC;
  const base = PAD + markH + GAPY + ASC;
  // Centre on the word's ink (n has a left bearing).
  const cx = PAD + (g.n.bounds[0] + wordW) / 2;
  const m = `<g transform="translate(${f(cx - (k.w * ms) / 2 - k.l * ms)} ${f(PAD - k.t * ms)}) scale(${f(ms * 1000) / 1000})">${mark({ ...markOpts, id })}</g>`;
  return { w: W, h: H, inner: `${m}<g transform="translate(${PAD} ${base}) scale(1 -1)">${out}</g>` };
}

// ---------- icons ----------
function icon(size, simple, id) {
  const r = size * 0.22, sw = simple ? STROKE * 1.75 : STROKE, k = ink(sw), s = (size * (simple ? 0.8 : 0.74)) / k.w;
  const opts = simple ? { sw, paint: C.text, piece: C.lemon, weave: false, small: true, id } : { paint: "chrome", id };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Neboolyte"><rect width="${size}" height="${size}" rx="${f(r)}" fill="${C.ground}"/><g transform="translate(${f(size / 2 - (k.l + k.w / 2) * s)} ${f(size / 2 - VIEW.cy * s)}) scale(${f(s * 10000) / 10000})">${mark(opts)}</g></svg>`;
}

// ---------- write files ----------
const files = {};
const put = (name, s) => { files[name] = s; fs.mkdirSync(path.dirname(path.join(OUT, name)), { recursive: true }); fs.writeFileSync(path.join(OUT, name), s); };
fs.rmSync(path.join(OUT, "candidates"), { recursive: true, force: true });
for (const d of ["mark", "wordmark", "icon"]) fs.rmSync(path.join(OUT, d), { recursive: true, force: true });
for (const p of ["proof-candidates.png"]) fs.rmSync(path.join(here, p), { force: true });

put("mark/neboolyte-mark-colour.svg", markFile({ paint: "chrome", id: "nc" }));
put("mark/neboolyte-mark-light.svg", markFile({ paint: C.text, piece: C.lemon }));
put("mark/neboolyte-mark-light-mono.svg", markFile({ paint: C.text, piece: C.text }));
put("mark/neboolyte-mark-dark.svg", markFile({ paint: C.ground, piece: C.ground }));
put("mark/neboolyte-mark-lemon.svg", markFile({ paint: C.lemon, piece: C.lemon }));
put("mark/neboolyte-mark-small.svg", markFile({ sw: STROKE * 1.75, paint: C.text, piece: C.lemon, weave: false, small: true }));

const wm = (o, id) => { const r = wordmark({ ...o, id }); return svg(r.w, r.h, r.inner, `role="img" aria-label="neboolyte"`); };
const st = (o, id) => { const r = stacked({ ...o, id }); return svg(r.w, r.h, r.inner, `role="img" aria-label="neboolyte"`); };
const onDark = { letters: C.text, markOpts: { paint: "chrome" } };
const onLight = { letters: C.ground, markOpts: { paint: C.ground, piece: C.ground } };
put("wordmark/neboolyte-wordmark-on-dark.svg", wm(onDark, "wd"));
put("wordmark/neboolyte-wordmark-on-light.svg", wm(onLight, "wl"));
put("wordmark/neboolyte-stacked-on-dark.svg", st(onDark, "sd"));
put("wordmark/neboolyte-stacked-on-light.svg", st(onLight, "sl"));

put("icon/icon-512.svg", icon(512, false, "i5"));
put("icon/icon-180.svg", icon(180, false, "i1"));
put("icon/icon-32.svg", icon(32, true, "i3"));
put("icon/icon-16.svg", icon(16, true, "i6"));
for (const s of [512, 180, 32, 16]) await sharp(Buffer.from(files[`icon/icon-${s}.svg`]), { density: 72 * Math.max(1, 512 / s / 4) }).resize(s, s).png().toFile(path.join(OUT, `icon/icon-${s}.png`));

// ---------- proofs ----------
const strip = (s) => s.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
const vb = (s) => s.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).slice(1).map(Number);
const place = (name, x, y, w) => { const [vw, vh] = vb(files[name]); const k = w / vw; return { h: vh * k, s: `<g transform="translate(${x} ${y}) scale(${f(k * 10000) / 10000})">${strip(files[name])}</g>` }; };
const proof = async (name, w, h, inner) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`), { density: 144 }).png().toFile(path.join(here, name));
{
  const a = place("wordmark/neboolyte-wordmark-on-dark.svg", 40, 30, 720), b = place("wordmark/neboolyte-wordmark-on-light.svg", 40, 30 + a.h + 60, 720);
  await proof("proof-wordmarks.png", 800, a.h + b.h + 120, `<rect width="800" height="${a.h + 60}" fill="${C.ground}"/><rect y="${a.h + 60}" width="800" height="${b.h + 60}" fill="#F4F5F7"/>${a.s}${b.s}`);
  const c = place("wordmark/neboolyte-stacked-on-dark.svg", 40, 30, 320), d = place("wordmark/neboolyte-stacked-on-light.svg", 440, 30, 320);
  await proof("proof-stacked.png", 800, c.h + 60, `<rect width="400" height="${c.h + 60}" fill="${C.ground}"/><rect x="400" width="400" height="${c.h + 60}" fill="#F4F5F7"/>${c.s}${d.s}`);
  const names = ["colour", "light", "light-mono", "lemon", "dark", "small"]; let s = "", x = 0;
  for (const n of names) { const bg = n === "dark" ? "#F4F5F7" : C.ground; const p = place(`mark/neboolyte-mark-${n}.svg`, x + 30, 40, 240); s += `<rect x="${x}" width="300" height="200" fill="${bg}"/>${p.s}<text x="${x + 30}" y="185" font-family="Helvetica" font-size="13" fill="${n === "dark" ? "#333" : C.chrome}">${n}</text>`; x += 300; }
  await proof("proof-mono.png", x, 200, s);
}
for (const s of [16, 32]) await sharp(path.join(OUT, `icon/icon-${s}.png`)).resize(s * 10, s * 10, { kernel: "nearest" }).toFile(path.join(here, `proof-icon-${s}.png`));

// ---------- logo sheet ----------
const inl = (name, style = "") => files[name].replace("<svg ", `<svg style="${style}" `);
const sheet = `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Neboolyte logo sheet</title>
<style>
:root{--g:${C.ground};--s:${C.surface};--l:#223041;--c:${C.chrome};--d:${C.dim};--t:${C.text};--y:${C.lemon}}
*{box-sizing:border-box}body{margin:0;background:var(--g);color:var(--t);font:16px/1.55 "Geist","Helvetica Neue",Arial,sans-serif}
main{max-width:1080px;margin:0 auto;padding:56px 24px 96px;display:grid;gap:64px}
h1{font-size:2rem;font-weight:500;letter-spacing:-.03em;margin:0}h2{font-size:1.15rem;font-weight:500;margin:0 0 6px}p{margin:0;color:var(--c);max-width:62ch}
.lab{font:12px ui-monospace,Menlo,monospace;letter-spacing:.1em;text-transform:uppercase;color:var(--d)}
section{display:grid;gap:20px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px}
.tile{background:var(--s);border:1px solid var(--l);border-radius:14px;padding:26px;display:grid;gap:16px;align-content:space-between;min-width:0}
.tile.light{background:#F4F5F7;border-color:#F4F5F7;color:#0A0F16}.tile.light .lab{color:#5a6472}
.tile svg{width:100%;height:auto;display:block}.wide{grid-column:1/-1}
.icons{display:flex;gap:28px;align-items:flex-end;flex-wrap:wrap}.icons figure{margin:0;display:grid;gap:8px;justify-items:start}
.clear{position:relative;padding:13%;border:1px dashed var(--d);border-radius:8px}.clear::after{content:"clear space = height of the small loop";position:absolute;left:10px;top:6px;font:11px ui-monospace,Menlo,monospace;color:var(--d)}
img{max-width:100%;border-radius:14px;display:block}ul{margin:0;padding-left:1.1em;color:var(--c)}li{margin:.25em 0}
</style></head><body><main>
<header style="display:grid;gap:14px"><span class="lab">Neboolyte · logo sheet · mark F</span>
<div style="max-width:560px">${inl("wordmark/neboolyte-wordmark-on-dark.svg")}</div></header>

<section><h2>What it means</h2>
<p>One continuous loop that grows: a small loop on the left becomes a large loop on the right. The large loop is open, and the neon-lemon piece is the part that completes it. The business grows; Neboolyte is the piece that closes the loop.</p></section>

<section><h2>The mark</h2><div class="grid">
<div class="tile">${inl("mark/neboolyte-mark-colour.svg")}<span class="lab">Full colour · dark grounds</span></div>
<div class="tile">${inl("mark/neboolyte-mark-light.svg")}<span class="lab">Light with lemon piece</span></div>
<div class="tile">${inl("mark/neboolyte-mark-light-mono.svg")}<span class="lab">One colour · light</span></div>
<div class="tile light">${inl("mark/neboolyte-mark-dark.svg")}<span class="lab">One colour · dark, for light grounds</span></div>
<div class="tile">${inl("mark/neboolyte-mark-lemon.svg")}<span class="lab">Solid lemon</span></div>
<div class="tile">${inl("mark/neboolyte-mark-small.svg")}<span class="lab">Small mark · under 48 px</span></div>
</div></section>

<section><h2>Wordmark</h2><p>The double "oo" of neboolyte is the mark. Letters are Geist, outlined, so the files do not need the font installed.</p><div class="grid">
<div class="tile wide">${inl("wordmark/neboolyte-wordmark-on-dark.svg")}<span class="lab">Horizontal · on dark</span></div>
<div class="tile light wide">${inl("wordmark/neboolyte-wordmark-on-light.svg")}<span class="lab">Horizontal · on light</span></div>
<div class="tile">${inl("wordmark/neboolyte-stacked-on-dark.svg")}<span class="lab">Stacked · on dark</span></div>
<div class="tile light">${inl("wordmark/neboolyte-stacked-on-light.svg")}<span class="lab">Stacked · on light</span></div>
</div></section>

<section><h2>Icons at real size</h2><div class="tile"><div class="icons">
${[512, 180, 32, 16].map((s) => `<figure>${files[`icon/icon-${s}.svg`].replace("<svg ", `<svg style="width:${Math.min(s, 160)}px;height:${Math.min(s, 160)}px" `)}<span class="lab">${s}${s === 512 ? " (shown at 160)" : ""}</span></figure>`).join("")}
</div><p>512 and 180 use the full-colour mark. 32 and 16 use the thick small mark, with no weave, so the two loops and the separate piece stay readable.</p></div></section>

<section><h2>3D / hero use</h2><p>The modelled chrome version is for the website hero, social posts and video. It adds real depth at the crossing and a thin neon line along the band. Use the flat files everywhere else.</p>
<div class="grid"><img src="3d/mark-f-3d-front.png" alt="3D mark, front view"><img src="3d/mark-f-3d-hero.png" alt="3D mark, angled view"></div></section>

<section><h2>Rules</h2><div class="grid">
<div class="tile"><div class="clear">${inl("mark/neboolyte-mark-colour.svg")}</div><span class="lab">Clear space</span></div>
<div class="tile" style="align-content:start"><ul>
<li>Clear space on every side equals the height of the small loop.</li>
<li>Wordmark: at least 120 px wide on screen, 30 mm in print.</li>
<li>Full mark: at least 48 px wide. Below that use the small mark.</li>
<li>Favicon sizes (16 and 32 px) use the icon files as supplied.</li>
<li>The piece is neon lemon ${C.lemon} on dark grounds. On light grounds the whole mark is ${C.ground}.</li>
<li>Do not close the gap, make the loops equal, recolour the band, or add shadows or outlines.</li>
<li>Use the mark with the name as the main logo; the mark alone is for icons and avatars.</li>
</ul></div></div></section>
</main></body></html>`;
fs.writeFileSync(path.join(OUT, "logo-sheet.html"), sheet);
console.log("built", Object.keys(files).length, "svgs; mark scale in wordmark", f(MS), "band", f(WSW));
