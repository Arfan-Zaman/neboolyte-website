// Builds the Neboolyte static logo set from the shared infinity geometry.
// Run: node build.mjs   (from brand/logo/_build)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { loopPoint, loopPath, VIEW, STROKE } from "../../../site/src/motion/infinity-geometry.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, "..");
const C = { ground: "#0A0F16", surface: "#131B26", chrome: "#C9CFD8", dim: "#7F8A99", text: "#EEF2F6", lemon: "#DFFF3C", hot: "#F6FFC4" };
const f = (n) => Math.round(n * 100) / 100;
const LOOP = loopPath();

function seg(t0, t1, n = 48) {
  let d = "";
  for (let i = 0; i <= n; i++) { const [x, y] = loopPoint(t0 + ((t1 - t0) * i) / n); d += (i ? "L" : "M") + f(x) + " " + f(y); }
  return d;
}

// Inner markup of the mark in the 240 x 112 canvas.
// variant: a = plain loop, b = woven crossing, c = thin technical line, s = simplified solid (small sizes)
// paint: "chrome" (gradient) or a solid colour. light: draw the lemon highlight.
function mark({ variant = "b", paint = "chrome", light = true, id = "m" }) {
  const sw = variant === "c" ? 6 : variant === "s" ? 26 : STROKE;
  const stroke = paint === "chrome" ? `url(#${id}-chr)` : paint;
  let defs = "";
  if (paint === "chrome") {
    defs += `<linearGradient id="${id}-chr" gradientUnits="userSpaceOnUse" x1="20" y1="20" x2="220" y2="92">` +
      `<stop offset="0" stop-color="${C.dim}"/><stop offset=".28" stop-color="${C.chrome}"/><stop offset=".5" stop-color="${C.text}"/>` +
      `<stop offset=".72" stop-color="${C.chrome}"/><stop offset="1" stop-color="${C.dim}"/></linearGradient>`;
  }
  let body = "";
  if (variant === "b") {
    const D = 0.3, gap = 7;
    defs += `<mask id="${id}-mk" maskUnits="userSpaceOnUse" x="0" y="0" width="${VIEW.w}" height="${VIEW.h}"><rect width="${VIEW.w}" height="${VIEW.h}" fill="#fff"/>` +
      `<path d="${seg(Math.PI / 2 - D, Math.PI / 2 + D)}" fill="none" stroke="#000" stroke-width="${sw + gap}"/></mask>`;
    body += `<path d="${LOOP}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" mask="url(#${id}-mk)"/>`;
    body += `<path d="${seg(Math.PI / 2 - D - 0.03, Math.PI / 2 + D + 0.03)}" fill="none" stroke="${stroke}" stroke-width="${sw}"/>`;
  } else {
    body += `<path d="${LOOP}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`;
  }
  if (light) {
    // The light sits on the upper right lobe, heading toward the outer edge.
    const t0 = -1.18, t1 = -0.3;
    const [x0, y0] = loopPoint(t0), [x1, y1] = loopPoint(t1);
    defs += `<linearGradient id="${id}-lt" gradientUnits="userSpaceOnUse" x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}">` +
      `<stop offset="0" stop-color="${C.lemon}" stop-opacity="0"/><stop offset=".45" stop-color="${C.lemon}"/><stop offset="1" stop-color="${C.hot}"/></linearGradient>`;
    const lw = variant === "c" ? sw : f(sw * 0.36);
    body += `<path d="${seg(t0, t1)}" fill="none" stroke="url(#${id}-lt)" stroke-width="${lw}" stroke-linecap="round"/>`;
  }
  return `<defs>${defs}</defs>${body}`;
}

const svg = (w, h, inner, extra = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(w)} ${f(h)}" ${extra}>${inner}</svg>`;
const markSvg = (opts, bg) => svg(VIEW.w, VIEW.h, (bg ? `<rect width="${VIEW.w}" height="${VIEW.h}" fill="${bg}"/>` : "") + mark(opts), `role="img" aria-label="Neboolyte mark"`);

// ---------- Wordmark ----------
const G = JSON.parse(fs.readFileSync(path.join(here, "glyphs-380.json"), "utf8"));
const g = G.glyphs;
const U = 0.1; // font units -> svg units
const O_TOP = g.o.bounds[3], O_BOT = g.o.bounds[1];           // 544 / -12
const MARK_INK_W = 184 + STROKE, MARK_INK_H = 81.4 + STROKE;   // loop extents incl. stroke
const MS = (O_TOP - O_BOT) / MARK_INK_H;                       // mark scale in font units
const rsb = (ch) => g[ch].adv - g[ch].bounds[2];
const lsb = (ch) => g[ch].bounds[0];

function wordmark({ letters, markOpts, id }) {
  // Horizontal lockup: neb + mark + lyte, in font units, baseline y = 0, y up.
  let x = 0; const parts = [];
  for (const ch of "neb") { parts.push([ch, x]); x += g[ch].adv; }
  const markLeft = x - rsb("b") + (rsb("b") + lsb("o")) * 1.05;   // round-to-round, a touch tight
  const markRight = markLeft + MARK_INK_W * MS;
  x = markRight + rsb("o") * 0.6;                                // origin of "l"
  for (const ch of "lyte") { parts.push([ch, x]); x += g[ch].adv; }
  const W = x, ASC = 710, DESC = 150, PAD = 60;
  const glyphs = parts.map(([ch, gx]) => `<path d="${g[ch].d}" transform="translate(${f(gx)} 0)"/>`).join("");
  // Mark placement: its ink box (21, 8.3)-(219, 103.7) maps to (markLeft, O_BOT)-(markRight, O_TOP), unflipped.
  const inkL = VIEW.cx - 92 - STROKE / 2, inkT = VIEW.cy - 40.7 - STROKE / 2;
  const mx = (PAD + markLeft) * U - inkL * MS * U, my = (PAD + ASC - O_TOP) * U - inkT * MS * U;
  const inner =
    `<g transform="translate(${PAD * U} ${(PAD + ASC) * U}) scale(${U} ${-U})" fill="${letters}">${glyphs}</g>` +
    `<g transform="translate(${f(mx)} ${f(my)}) scale(${f(MS * U * 1000) / 1000})">${mark({ ...markOpts, id })}</g>`;
  return { w: (W + PAD * 2) * U, h: (ASC + DESC + PAD * 2) * U, inner };
}

function stacked({ letters, markOpts, id }) {
  // Mark above, full word below (real letters), tracked out slightly.
  const TR = 28; let x = 0; const parts = [];
  for (const ch of "neboolyte") { parts.push([ch, x]); x += g[ch].adv + TR; }
  const W = x - TR, PAD = 80, ASC = 710, DESC = 150;
  const markW = W * 0.46, ms = markW / MARK_INK_W, markH = MARK_INK_H * ms, GAP = 300;
  const inkL = VIEW.cx - 92 - STROKE / 2, inkT = VIEW.cy - 40.7 - STROKE / 2;
  const mx = (PAD + (W - markW) / 2) * U - inkL * ms * U, my = PAD * U - inkT * ms * U;
  const base = PAD + markH + GAP + ASC;
  const glyphs = parts.map(([ch, gx]) => `<path d="${g[ch].d}" transform="translate(${f(gx)} 0)"/>`).join("");
  const inner =
    `<g transform="translate(${f(mx)} ${f(my)}) scale(${f(ms * U * 1000) / 1000})">${mark({ ...markOpts, id })}</g>` +
    `<g transform="translate(${PAD * U} ${f(base * U)}) scale(${U} ${-U})" fill="${letters}">${glyphs}</g>`;
  return { w: (W + PAD * 2) * U, h: (base + DESC + PAD) * U, inner };
}

// ---------- Icons ----------
function icon(size, simple, id) {
  const S = 512, r = 114;
  const sw = simple ? 26 : STROKE, inkW = 184 + sw, inkH = 81.4 + sw;
  const target = simple ? S * 0.8 : S * 0.7, k = target / inkW;
  const tx = (S - inkW * k) / 2 - (VIEW.cx - 92 - sw / 2) * k, ty = (S - inkH * k) / 2 - (VIEW.cy - 40.7 - sw / 2) * k;
  const m = simple ? mark({ variant: "s", paint: C.lemon, light: false, id }) : mark({ variant: "b", paint: "chrome", light: true, id });
  return svg(S, S, `<rect width="${S}" height="${S}" rx="${r}" fill="${C.ground}"/><g transform="translate(${f(tx)} ${f(ty)}) scale(${f(k * 1000) / 1000})">${m}</g>`, `width="${size}" height="${size}"`);
}

// ---------- Write files ----------
const files = {};
const put = (name, s) => { files[name] = s; fs.mkdirSync(path.dirname(path.join(OUT, name)), { recursive: true }); fs.writeFileSync(path.join(OUT, name), s); };

put("candidates/mark-a-plain.svg", markSvg({ variant: "a", id: "ca" }));
put("candidates/mark-b-woven.svg", markSvg({ variant: "b", id: "cb" }));
put("candidates/mark-c-thin.svg", markSvg({ variant: "c", id: "cc" }));

put("mark/neboolyte-mark-colour.svg", markSvg({ variant: "b", id: "mc" }));
put("mark/neboolyte-mark-light.svg", markSvg({ variant: "b", paint: C.text, light: false, id: "ml" }));
put("mark/neboolyte-mark-dark.svg", markSvg({ variant: "b", paint: C.ground, light: false, id: "md" }));
put("mark/neboolyte-mark-lemon.svg", markSvg({ variant: "b", paint: C.lemon, light: false, id: "my" }));
put("mark/neboolyte-mark-small.svg", markSvg({ variant: "s", paint: C.text, light: false, id: "ms" }));

const wm = (o, id) => { const r = wordmark({ ...o, id }); return svg(r.w, r.h, r.inner, `role="img" aria-label="neboolyte"`); };
const st = (o, id) => { const r = stacked({ ...o, id }); return svg(r.w, r.h, r.inner, `role="img" aria-label="neboolyte"`); };
const onDark = { letters: C.text, markOpts: { variant: "b", paint: "chrome", light: true } };
const onLight = { letters: C.ground, markOpts: { variant: "b", paint: C.ground, light: true } };
put("wordmark/neboolyte-wordmark-on-dark.svg", wm(onDark, "wd"));
put("wordmark/neboolyte-wordmark-on-light.svg", wm(onLight, "wl"));
put("wordmark/neboolyte-stacked-on-dark.svg", st(onDark, "sd"));
put("wordmark/neboolyte-stacked-on-light.svg", st(onLight, "sl"));

put("icon/icon-512.svg", icon(512, false, "i512"));
put("icon/icon-180.svg", icon(180, false, "i180"));
put("icon/icon-32.svg", icon(32, true, "i32"));
put("icon/icon-16.svg", icon(16, true, "i16"));

const png = async (name, size) => sharp(Buffer.from(files[name]), { density: 600 }).resize(size, size).png().toFile(path.join(OUT, name.replace(".svg", ".png")));
await png("icon/icon-512.svg", 512); await png("icon/icon-180.svg", 180); await png("icon/icon-32.svg", 32); await png("icon/icon-16.svg", 16);

// ---------- Proof images for checking (not deliverables) ----------
const proof = async (name, inner, w, h, scale = 1) => sharp(Buffer.from(svg(w, h, inner, `width="${w * scale}" height="${h * scale}"`)), { density: 144 }).png().toFile(path.join(here, name));
const strip = (s) => s.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
await proof("proof-candidates.png",
  `<rect width="760" height="140" fill="${C.ground}"/>` +
  ["candidates/mark-a-plain.svg", "candidates/mark-b-woven.svg", "candidates/mark-c-thin.svg"].map((n, i) => `<g transform="translate(${10 + i * 250} 14)">${strip(files[n])}</g>`).join(""), 760, 140, 2);
const WD = wordmark({ ...onDark, id: "pwd" }), WL = wordmark({ ...onLight, id: "pwl" });
await proof("proof-wordmarks.png",
  `<rect width="${WD.w}" height="${WD.h}" fill="${C.ground}"/>${WD.inner}<g transform="translate(0 ${WD.h})"><rect width="${WL.w}" height="${WL.h}" fill="#F4F5F7"/>${WL.inner}</g>`, WD.w, WD.h * 2, 2);
const SD = stacked({ ...onDark, id: "psd" }), SL = stacked({ ...onLight, id: "psl" });
await proof("proof-stacked.png",
  `<rect width="${SD.w}" height="${SD.h}" fill="${C.ground}"/>${SD.inner}<g transform="translate(${SD.w} 0)"><rect width="${SL.w}" height="${SL.h}" fill="#F4F5F7"/>${SL.inner}</g>`, SD.w * 2, SD.h, 1);
await proof("proof-mono.png",
  `<rect width="250" height="130" fill="${C.ground}"/><g transform="translate(5 9)">${strip(files["mark/neboolyte-mark-light.svg"])}</g>` +
  `<rect x="250" width="250" height="130" fill="#F4F5F7"/><g transform="translate(255 9)">${strip(files["mark/neboolyte-mark-dark.svg"])}</g>` +
  `<rect x="500" width="250" height="130" fill="${C.ground}"/><g transform="translate(505 9)">${strip(files["mark/neboolyte-mark-lemon.svg"])}</g>`, 750, 130, 2);
// Small icons enlarged with nearest-neighbour so the real pixels can be judged.
for (const s of [16, 32]) await sharp(path.join(OUT, `icon/icon-${s}.png`)).resize(s * 10, s * 10, { kernel: "nearest" }).toFile(path.join(here, `proof-icon-${s}.png`));

// ---------- Logo sheet ----------
const inl = (name, style = "") => files[name].replace("<svg ", `<svg style="${style}" `);
const sheet = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Neboolyte logo sheet</title>
<style>
:root{--ground:${C.ground};--surface:${C.surface};--line:#223041;--chrome:${C.chrome};--dim:${C.dim};--text:${C.text};--lemon:${C.lemon};color-scheme:dark}
*{box-sizing:border-box}body{margin:0;background:var(--ground);color:var(--text);font:16px/1.55 "Geist","Helvetica Neue",Arial,system-ui,sans-serif}
.wrap{max-width:1120px;margin:0 auto;padding:56px max(20px,4vw) 80px;display:grid;gap:64px}
h1{font-size:clamp(1.8rem,4vw,2.6rem);font-weight:520;letter-spacing:-.03em;margin:0;line-height:1.1}
h2{font-size:1.25rem;font-weight:520;letter-spacing:-.02em;margin:0}
p{margin:0;color:var(--chrome);max-width:64ch}
.label{font:500 .74rem ui-monospace,Menlo,monospace;letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}
.head{display:grid;gap:10px;margin-bottom:22px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px}
.tile{border-radius:14px;border:1px solid var(--line);background:var(--surface);padding:26px;display:grid;gap:16px;align-content:space-between;min-width:0}
.tile.pick{border-color:var(--lemon)}
.tile.light{background:#F4F5F7;border-color:#F4F5F7;color:${C.ground}}
.tile.ground{background:var(--ground)}
.tile svg{width:100%;height:auto;display:block}
.cap{font:500 .74rem ui-monospace,Menlo,monospace;letter-spacing:.06em;color:var(--dim)}
.tile.light .cap{color:#566070}
.tile p{font-size:.92rem}
.pill{justify-self:start;font:600 .7rem ui-monospace,Menlo,monospace;letter-spacing:.08em;background:var(--lemon);color:var(--ground);padding:3px 10px;border-radius:999px}
.icons{display:flex;gap:28px;align-items:flex-end;flex-wrap:wrap}
.icons figure{margin:0;display:grid;gap:8px;justify-items:start}
.icons svg{width:auto}
.space{position:relative;padding:12%;border:1px dashed var(--dim);border-radius:10px}
.space::after{content:"clear space = half the mark's height on every side";position:absolute;left:10px;top:6px;font:500 .68rem ui-monospace,Menlo,monospace;color:var(--dim)}
ul{margin:0;padding-left:1.1em;color:var(--chrome);display:grid;gap:6px;font-size:.95rem}
.sw{display:flex;flex-wrap:wrap;border-radius:12px;overflow:hidden;border:1px solid var(--line)}
.sw i{flex:1 1 120px;height:64px;display:grid;align-content:end;padding:6px 8px;font:500 .68rem ui-monospace,Menlo,monospace;font-style:normal}
</style></head><body><div class="wrap">
<header class="head"><span class="label">Neboolyte · logo system · v2 · December 2026</span><h1>One loop, one light.</h1>
<p>Two rings, the client and the studio, become one continuous loop. A single neon-lemon light runs through it. Every file here is drawn from the same geometry the website animates.</p></header>

<section><div class="head"><span class="label">Choose one</span><h2>Three treatments of the mark</h2></div>
<div class="grid">
<div class="tile ground">${inl("candidates/mark-a-plain.svg")}<div><span class="cap">A · PLAIN LOOP</span><p>The simplest form. The crossing reads as a flat join.</p></div></div>
<div class="tile ground pick">${inl("candidates/mark-b-woven.svg")}<div style="display:grid;gap:8px"><span class="pill">RECOMMENDED</span><span class="cap">B · WOVEN</span><p>A small gap at the crossing makes it one ribbon passing over itself, so it reads as a made object and as "one continuous loop".</p></div></div>
<div class="tile ground">${inl("candidates/mark-c-thin.svg")}<div><span class="cap">C · THIN LINE</span><p>Lighter and more technical. Elegant large, weak below about 48 px.</p></div></div>
</div></section>

<section><div class="head"><span class="label">Recommended mark</span><h2>Four versions</h2></div>
<div class="grid">
<div class="tile ground">${inl("mark/neboolyte-mark-colour.svg")}<span class="cap">FULL COLOUR · ON DARK</span></div>
<div class="tile ground">${inl("mark/neboolyte-mark-light.svg")}<span class="cap">ONE COLOUR · LIGHT</span></div>
<div class="tile light">${inl("mark/neboolyte-mark-dark.svg")}<span class="cap">ONE COLOUR · DARK</span></div>
<div class="tile ground">${inl("mark/neboolyte-mark-lemon.svg")}<span class="cap">SOLID LEMON · SPARINGLY</span></div>
</div></section>

<section><div class="head"><span class="label">Wordmark</span><h2>The double "o" is the loop</h2><p>Letters are Geist at weight 380, converted to outlines. The loop is drawn at the letters' own stroke weight and x-height.</p></div>
<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(340px,1fr))">
<div class="tile ground">${inl("wordmark/neboolyte-wordmark-on-dark.svg")}<span class="cap">HORIZONTAL · ON DARK · PRIMARY</span></div>
<div class="tile light">${inl("wordmark/neboolyte-wordmark-on-light.svg")}<span class="cap">HORIZONTAL · ON LIGHT</span></div>
<div class="tile ground">${inl("wordmark/neboolyte-stacked-on-dark.svg", "max-width:300px;margin:0 auto")}<span class="cap">STACKED · ON DARK</span></div>
<div class="tile light">${inl("wordmark/neboolyte-stacked-on-light.svg", "max-width:300px;margin:0 auto")}<span class="cap">STACKED · ON LIGHT</span></div>
</div></section>

<section><div class="head"><span class="label">Icon</span><h2>App icon and favicon at real size</h2><p>At 32 px and below the loop is redrawn thicker, solid lemon, with no weave and no light, so it survives a browser tab.</p></div>
<div class="tile"><div class="icons">
<figure>${inl("icon/icon-512.svg").replace('width="512" height="512"', 'width="160" height="160"')}<span class="cap">512 (shown at 160)</span></figure>
<figure>${inl("icon/icon-180.svg").replace('width="180" height="180"', 'width="90" height="90"')}<span class="cap">180 (shown at 90)</span></figure>
<figure>${files["icon/icon-32.svg"]}<span class="cap">32</span></figure>
<figure>${files["icon/icon-16.svg"]}<span class="cap">16</span></figure>
</div></div></section>

<section><div class="head"><span class="label">Rules</span><h2>Clear space, minimum size, misuse</h2></div>
<div class="grid">
<div class="tile ground"><div class="space">${inl("mark/neboolyte-mark-colour.svg")}</div><span class="cap">CLEAR SPACE</span></div>
<div class="tile"><span class="cap">MINIMUM SIZE</span><ul><li>Wordmark: 120 px wide on screen, 30 mm in print.</li><li>Woven mark: 48 px wide.</li><li>Below 48 px: the small solid mark (mark/neboolyte-mark-small.svg).</li><li>Favicon: icon-32 and icon-16 only.</li></ul></div>
<div class="tile"><span class="cap">DON'T</span><ul><li>Recolour the loop outside chrome, light, dark or lemon.</li><li>Add a second light, or move the light off the upper right lobe.</li><li>Put the full-colour mark on a light or busy background; use the dark one-colour version.</li><li>Stretch, outline, shadow or rotate it.</li></ul></div>
</div></section>

<section><div class="head"><span class="label">Colour</span><h2>Palette used</h2></div>
<div class="sw"><i style="background:${C.ground};color:#8894A3">Ground<br>${C.ground}</i><i style="background:${C.surface};color:#8894A3">Surface<br>${C.surface}</i><i style="background:${C.dim};color:#0A0F16">Chrome dim<br>${C.dim}</i><i style="background:${C.chrome};color:#0A0F16">Chrome<br>${C.chrome}</i><i style="background:${C.text};color:#0A0F16">Text<br>${C.text}</i><i style="background:${C.lemon};color:#0A0F16">Neon lemon<br>${C.lemon}</i></div></section>
</div></body></html>`;
fs.writeFileSync(path.join(OUT, "logo-sheet.html"), sheet);
console.log("built", Object.keys(files).length, "svgs; mark scale in wordmark", f(MS), "wordmark", f(WD.w), "x", f(WD.h));
