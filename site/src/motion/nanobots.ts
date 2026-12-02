// Nanobots: thousands of tiny machined metal bots that swarm together and assemble a detailed 3D object for each service.
// Real-time 3D (three.js): every bot is a lit, reflective solid; a share of them are lemon and glow.
// One swarm serves many scenes: ask it to show another service and the bots leave the old object and build the new one.
// Nothing here uses a picture: every frame, and every still shown on a waiting card, is drawn live from the 3D.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

type Shape = { chrome: Float32Array; tone: Uint8Array; hot: Float32Array; nc: number; nh: number };
const TAU = Math.PI * 2, G = 0.03;   // G = spacing between bots on a surface

// ---------- building objects out of points (unit space, y up, about -1..1) ----------
// hot: 0 = polished chrome detail, 1 = lit lemon, 2 = dark graphite body
let C: number[] = [], T: number[] = [], H: number[] = [];
const put = (x: number, y: number, z: number, hot = 0) => { if (hot === 1) H.push(x, y, z); else { C.push(x, y, z); T.push(hot); } };
// The shell of a box, as a regular grid of bots.
const slab = (cx: number, cy: number, cz: number, w: number, h: number, d: number, hot = 0) => {
  const nx = Math.max(1, Math.round(w / G)), ny = Math.max(1, Math.round(h / G)), nz = Math.max(1, Math.round(d / G));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) for (let k = 0; k <= nz; k++)
    if (i === 0 || i === nx || j === 0 || j === ny || k === 0 || k === nz) put(cx - w / 2 + (w * i) / nx, cy - h / 2 + (h * j) / ny, cz - d / 2 + (d * k) / nz, hot);
};
const ball = (cx: number, cy: number, cz: number, r: number, hot = 0) => { const n = Math.max(12, Math.round((4 * Math.PI * r * r) / (G * G))); for (let i = 0; i < n; i++) { const y = 1 - (2 * (i + 0.5)) / n, q = Math.sqrt(1 - y * y), a = i * 2.39996; put(cx + Math.cos(a) * q * r, cy + y * r, cz + Math.sin(a) * q * r, hot); } };
// A tube from A to B.
const rod = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, hot = 0) => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz) || 1, tx = dx / len, ty = dy / len, tz = dz / len;
  let ux = -ty, uy = tx, uz = 0; if (Math.hypot(ux, uy) < 0.01) { ux = 1; uy = 0; } const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul;
  const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux, n = Math.max(1, Math.round(len / G)), m = Math.max(5, Math.round((TAU * r) / G));
  for (let i = 0; i <= n; i++) for (let j = 0; j < m; j++) { const a = (j / m) * TAU, c = Math.cos(a) * r, s = Math.sin(a) * r; put(ax + dx * (i / n) + ux * c + vx * s, ay + dy * (i / n) + uy * c + vy * s, az + dz * (i / n) + uz * c + vz * s, hot); }
};
// A ring (torus), tilted by rx then ry.
const ring = (cx: number, cy: number, cz: number, R: number, r: number, rx = 0, ry = 0, hot = 0, a0 = 0, a1 = TAU) => {
  const n = Math.round(((a1 - a0) * R) / G), m = Math.max(5, Math.round((TAU * r) / G)), cxr = Math.cos(rx), sxr = Math.sin(rx), cyr = Math.cos(ry), syr = Math.sin(ry);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = a0 + (i / n) * (a1 - a0), b = (j / m) * TAU, q = R + Math.cos(b) * r; let x = Math.cos(a) * q, y = Math.sin(a) * q, z = Math.sin(b) * r;
    const y2 = y * cxr - z * sxr, z2 = y * sxr + z * cxr; y = y2; z = z2; const x2 = x * cyr + z * syr, z3 = -x * syr + z * cyr; put(cx + x2, cy + y, cz + z3, hot); }
};
const gear = (cx: number, cy: number, R: number, teeth: number, hot = 0) => { ring(cx, cy, 0, R, 0.05); ring(cx, cy, 0, R * 0.45, 0.04, 0, 0, hot); ball(cx, cy, 0, 0.07, hot);
  for (let i = 0; i < teeth; i++) { const a = (i / teeth) * TAU; rod(cx + Math.cos(a) * (R + 0.03), cy + Math.sin(a) * (R + 0.03), 0, cx + Math.cos(a) * (R + 0.14), cy + Math.sin(a) * (R + 0.14), 0, 0.045); if (i % 2 === 0) rod(cx + Math.cos(a) * R * 0.5, cy + Math.sin(a) * R * 0.5, 0, cx + Math.cos(a) * R * 0.92, cy + Math.sin(a) * R * 0.92, 0, 0.022); } };

const build: Record<string, () => void> = {
  // A laptop with a page on its screen: header, picture, text and one lit button.
  websites: () => { slab(0, -0.52, 0.3, 1.6, 0.06, 1.02, 2); for (let r = 0; r < 4; r++) slab(0, -0.48, 0.02 + r * 0.14, 1.3, 0.02, 0.08); slab(0, -0.48, 0.66, 0.5, 0.02, 0.2);
    slab(0, 0.08, -0.22, 1.6, 1.08, 0.05, 2); slab(0, 0.5, -0.17, 1.4, 0.08, 0.03); slab(-0.32, 0.12, -0.17, 0.72, 0.5, 0.03); slab(0.42, 0.28, -0.17, 0.5, 0.06, 0.03); slab(0.36, 0.16, -0.17, 0.38, 0.06, 0.03);
    slab(0.42, -0.02, -0.15, 0.44, 0.14, 0.06, 1); for (let i = 0; i < 3; i++) slab(-0.48 + i * 0.48, -0.3, -0.17, 0.4, 0.18, 0.03); },
  // A magnifying lens over a ranked list, with a map pin lit inside the lens.
  search: () => { ring(-0.15, 0.18, 0.1, 0.56, 0.065); ring(-0.15, 0.18, 0.1, 0.47, 0.03); rod(0.27, -0.24, 0.1, 0.78, -0.78, 0.1, 0.075); ball(0.8, -0.8, 0.1, 0.1);
    ball(-0.15, 0.3, 0.1, 0.17, 1); for (let i = 1; i <= 5; i++) ring(-0.15, 0.3 - i * 0.07, 0.1, 0.17 * (1 - i / 6), 0.02, Math.PI / 2, 0, 1);
    for (let i = 0; i < 4; i++) slab(0.1, 0.62 - i * 0.3, -0.42, 1.5, 0.16, 0.04, i === 0 ? 1 : 2); },
  // A phone sending out a run of posts, the newest one lit.
  social: () => { slab(-0.5, 0, 0, 0.72, 1.46, 0.08, 2); slab(-0.5, 0.2, 0.06, 0.58, 0.58, 0.02); slab(-0.5, -0.26, 0.06, 0.58, 0.07, 0.02); slab(-0.56, -0.4, 0.06, 0.44, 0.07, 0.02); slab(-0.5, 0.64, 0.06, 0.22, 0.04, 0.02);
    for (let i = 0; i < 5; i++) { const a = -0.5 + i * 0.36; slab(0.05 + i * 0.26, 0.55 - Math.abs(a) * 0.5 - i * 0.16, 0.2 + Math.sin(i) * 0.25, 0.3, 0.3, 0.04, i === 4 ? 1 : 0); }
    for (let i = 0; i < 80; i++) { const a = (i / 80) * TAU, s = Math.sin(a); for (let k = 0; k < 2; k++) put(0.92 + s * s * s * 0.15, 0.55 + (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * 0.0094, 0.3 + k * 0.05, 1); } },
  // A target on a stand with an arrow in the centre.
  ads: () => { ring(0, 0.1, 0, 0.86, 0.055); ring(0, 0.1, 0, 0.58, 0.05); ring(0, 0.1, 0, 0.3, 0.045); ball(0, 0.1, 0, 0.11, 1); ring(0, 0.1, -0.06, 1.0, 0.04, 0, 0, 2); rod(0, -0.9, -0.1, 0, -1.05, -0.1, 0.06, 2); slab(0, -1.08, -0.1, 0.7, 0.05, 0.4, 2);
    rod(0, 0.1, 0.08, 0.62, 0.52, 0.95, 0.03, 1); ball(0, 0.1, 0.08, 0.05, 1); for (let i = 0; i < 3; i++) slab(0.6 + i * 0.03, 0.5 + i * 0.03, 0.92 + i * 0.05, 0.02, 0.22, 0.1, 1); },
  // Three meshing gears: work passing from one to the next by itself.
  automation: () => { gear(-0.55, -0.2, 0.42, 12, 1); gear(0.22, 0.3, 0.3, 9); gear(0.72, -0.28, 0.24, 8); slab(0, -0.92, 0, 1.9, 0.05, 0.5, 2); rod(-0.55, -0.2, -0.08, -0.55, -0.9, -0.08, 0.05, 2); rod(0.22, 0.3, -0.08, 0.22, -0.9, -0.08, 0.05, 2); rod(0.72, -0.28, -0.08, 0.72, -0.9, -0.08, 0.05, 2); },
  // A call being answered: a phone, sound waves leaving it, and the reply as a lit speech bubble.
  "ai-agents": () => { slab(-0.62, 0, 0, 0.66, 1.4, 0.08, 2); slab(-0.62, 0.1, 0.06, 0.52, 0.9, 0.02); ring(-0.62, -0.5, 0.06, 0.09, 0.025, 0, 0, 1); slab(-0.62, 0.62, 0.06, 0.2, 0.035, 0.02);
    for (let i = 0; i < 3; i++) ring(-0.3, 0.05, 0.05, 0.3 + i * 0.24, 0.03, 0, 0, 0, -0.85, 0.85);
    slab(0.68, 0.42, 0.1, 0.62, 0.42, 0.1, 1); rod(0.45, 0.2, 0.1, 0.36, 0.04, 0.1, 0.035, 1); for (let i = 0; i < 3; i++) ball(0.5 + i * 0.18, 0.42, 0.17, 0.04);
    slab(0.72, -0.3, 0.05, 0.56, 0.5, 0.04, 2); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) slab(0.55 + c * 0.17, -0.16 - r * 0.14, 0.09, 0.12, 0.09, 0.03, r === 1 && c === 2 ? 1 : 0); },
  // Six different modules locking into one console.
  "custom-systems": () => { for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) { const x = -0.62 + c * 0.62, y = 0.34 - r * 0.62, hot = r === 0 && c === 1 ? 1 : (r + c) % 2 ? 2 : 0; slab(x, y, 0, 0.5, 0.5, 0.5, hot);
      const k = r * 3 + c; if (k === 0) ring(x, y, 0.28, 0.15, 0.03); else if (k === 2) for (let i = 0; i < 3; i++) slab(x - 0.14 + i * 0.14, y, 0.29, 0.07, 0.3, 0.04); else if (k === 3) for (let i = 0; i < 3; i++) slab(x, y + 0.14 - i * 0.14, 0.29, 0.34, 0.05, 0.04); else if (k === 4) { ball(x, y, 0.3, 0.1, 1); ring(x, y, 0.28, 0.18, 0.025); } else if (k === 5) slab(x, y, 0.29, 0.3, 0.1, 0.05);
      if (c < 2) rod(x + 0.27, y, 0, x + 0.35, y, 0, 0.04, 1); } rod(-0.62, 0.07, 0, -0.62, -0.01, 0, 0.04, 1); rod(0.62, 0.07, 0, 0.62, -0.01, 0, 0.04, 1); slab(0, -0.62, 0, 2.0, 0.05, 0.8, 2); },
  // A chart: six bars rising, a lit trend line across their tops.
  reporting: () => { slab(0, -0.72, 0, 1.9, 0.06, 0.7, 2); const hs = [0.3, 0.46, 0.4, 0.68, 0.9, 1.2]; hs.forEach((h, i) => slab(-0.75 + i * 0.3, -0.69 + h / 2, 0, 0.2, h, 0.2));
    hs.forEach((h, i) => { const x = -0.75 + i * 0.3, y = -0.55 + h; ball(x, y, 0.2, 0.055, 1); if (i < 5) rod(x, y, 0.2, x + 0.3, -0.55 + hs[i + 1], 0.2, 0.026, 1); }); rod(0.75, 0.65, 0.2, 0.92, 0.85, 0.2, 0.026, 1); slab(-0.98, -0.1, -0.3, 0.03, 1.3, 0.03, 2); for (let i = 0; i < 4; i++) slab(0, -0.4 + i * 0.36, -0.3, 1.9, 0.012, 0.012, 2); },
};
export const NANO_SCENES = Object.keys(build);

export function createNano(canvas: HTMLCanvasElement, opts: { small?: boolean } = {}) {
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" }); } catch { return null; }
  const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("calm");
  const lite = opts.small ?? innerWidth < 760, NC = lite ? 4600 : 11500, NH = lite ? 600 : 1500;
  renderer.setPixelRatio(Math.min(devicePixelRatio, lite ? 1.5 : 2)); renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene(), studio = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1119); scene.fog = new THREE.Fog(0x0b1119, 5.2, 9.5);
  studio.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: 0x141c26, side: THREE.BackSide })));
  const panel = (w: number, h: number, pos: [number, number, number], color: number, power: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); studio.add(m); };
  panel(16, 6, [0, 12, 6], 0xffffff, 3.4); panel(3, 14, [-13, 1, 5], 0xbcd0ea, 2.2); panel(2.5, 10, [13, -2, 3], 0xe8edf3, 1.4); panel(18, 9, [0, 1, 15], 0xdde3ea, 0.8); panel(5, 3, [8, 8, 7], 0xdfff3c, 1.4);
  const pmrem = new THREE.PMREMGenerator(renderer); scene.environment = pmrem.fromScene(studio, 0.04).texture; pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(30, 1.6, 0.1, 50); camera.position.set(0, 0.25, 4.6); camera.lookAt(0, 0, 0);
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-3, 4, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fb4d0, 0.9); rim.position.set(4, -1, -4); scene.add(rim);
  const glow = new THREE.PointLight(0xdfff3c, 0.35, 4, 2);
  scene.add(new THREE.HemisphereLight(0xe3ecf5, 0x18212b, 1.5)); scene.add(glow);

  const rig = new THREE.Group(); scene.add(rig);
  // The floor the object is built on: dark, slightly glossy, so the lemon light pools under it.
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4.2, 64), new THREE.MeshStandardMaterial({ color: 0x0c131c, metalness: 0.9, roughness: 0.42, envMapIntensity: 0.5 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -1.14; scene.add(floor);
  // The build line: a thin sheet of light that rises through the object as the bots lock in, layer by layer.
  const scan = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(2.5, 0.001, 1.6)), new THREE.LineBasicMaterial({ color: new THREE.Color(0xdfff3c).multiplyScalar(1.5), transparent: true, opacity: 0.9 })); scan.visible = false;
  // Each bot is a small machined block with bevelled edges, so every one catches its own highlight.
  const box = new RoundedBoxGeometry(1, 1, 1, 1, 0.14);
  const chrome = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.78, roughness: 0.34, envMapIntensity: 1.5 }), NC);
  const lemon = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0x1a1d08, emissive: 0xdfff3c, emissiveIntensity: 1.5, metalness: 0.4, roughness: 0.35 }), NH);
  chrome.frustumCulled = lemon.frustumCulled = false; rig.add(chrome, lemon, scan);

  // Glow on the lit parts only, drawn at full sharpness (multisampled), then tone-mapped once at the end.
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: lite ? 2 : 4 });
  const composer = new EffectComposer(renderer, target), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.2, 0.32, 0.95);
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());

  // Each bot's own nature: when it sets off, which way it swirls, how it tumbles, where it waits when not needed.
  const N = NC + NH, seed = new Float32Array(N * 4), idle = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { seed[i * 4] = Math.random(); seed[i * 4 + 1] = Math.random() * TAU; seed[i * 4 + 2] = Math.random(); seed[i * 4 + 3] = 0.6 + Math.random() * 0.8;
    const a = Math.random() * TAU, r = 1.5 + Math.random() * 0.9, y = (Math.random() - 0.5) * 1.9; idle[i * 3] = Math.cos(a) * r; idle[i * 3 + 1] = y; idle[i * 3 + 2] = Math.sin(a) * r; }

  const cache = new Map<string, Shape>();
  const shape = (slug: string): Shape => {
    const k = build[slug] ? slug : "websites"; let s = cache.get(k); if (s) return s;
    C = []; T = []; H = []; build[k]();
    const fit = (src: number[], n: number, tones?: number[]) => { const len = src.length / 3, out = new Float32Array(n * 3), tone = new Uint8Array(n), used = Math.min(n, len), order = Array.from({ length: len }, (_, i) => i);
      for (let i = len - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      for (let i = 0; i < used; i++) { const o = order[i] * 3; out[i * 3] = src[o]; out[i * 3 + 1] = src[o + 1]; out[i * 3 + 2] = src[o + 2]; if (tones) tone[i] = tones[order[i]]; } return { out, tone, used }; };
    const c = fit(C, NC, T), h = fit(H, NH); s = { chrome: c.out, tone: c.tone, hot: h.out, nc: c.used, nh: h.used }; cache.set(k, s); return s;
  };

  const none: Shape = { chrome: new Float32Array(0), tone: new Uint8Array(0), hot: new Float32Array(0), nc: 0, nh: 0 };
  // Chrome bots take the finish of the part they are building: polished detail or dark graphite body.
  const bright = new THREE.Color(0xe6ecf2), body = new THREE.Color(0x4a5562);
  const paint = (sh: Shape) => { for (let i = 0; i < NC; i++) chrome.setColorAt(i, i < sh.nc && sh.tone[i] === 2 ? body : bright); if (chrome.instanceColor) chrome.instanceColor.needsUpdate = true; };
  let from = none, to = none, tr = 1, spin = 0.5, speed = 1, last = 0, raf = 0, seen = true, tx = 0, ty = 0, lx = 0, ly = 0, current = "";
  const dummy = new THREE.Object3D(), hc = new THREE.Vector3(), tint = new THREE.Color(), flash = new THREE.Color(0xf2ff9a); let tones: Uint8Array = new Uint8Array(0);
  const place = (mesh: THREE.InstancedMesh, n: number, base: number, a: Float32Array, an: number, b: Float32Array, bn: number, t: number, size: number, still: boolean) => {
    let hx = 0, hy = 0, hz = 0, hn = 0;
    for (let i = 0; i < n; i++) {
      const k = i * 3, g = (base + i) * 4, ph = seed[g + 1];
      // bots report for work from the floor up: the lower a bot's place in the new object, the sooner it sets off
      const level = i < bn ? Math.min(1, Math.max(0, (b[k + 1] + 1.1) / 2.3)) : seed[g], d = level * 0.58 + seed[g] * 0.07, e0 = Math.min(1, Math.max(0, (tr - d) / 0.35)), e = e0 * e0 * (3 - 2 * e0);
      // where it was, and where it is going; bots with no place in an object circle it as a loose swarm
      const orbit = t * 0.25 * seed[g + 3] + ph, ix = idle[(base + i) * 3], iz = idle[(base + i) * 3 + 2], ir = Math.hypot(ix, iz), ia = Math.atan2(iz, ix) + (still ? 0 : orbit), wx = Math.cos(ia) * ir, wy = idle[(base + i) * 3 + 1] + (still ? 0 : Math.sin(t * 0.7 + ph) * 0.12), wz = Math.sin(ia) * ir;
      const inA = i < an, inB = i < bn, ax = inA ? a[k] : wx, ay = inA ? a[k + 1] : wy, az = inA ? a[k + 2] : wz, bx = inB ? b[k] : wx, by = inB ? b[k + 1] : wy, bz = inB ? b[k + 2] : wz;
      const sw = still ? 0 : Math.sin(e * Math.PI) * 0.55, hum = still || !inB ? 0 : 0.004;
      const x = ax + (bx - ax) * e + Math.cos(ph + e * 5) * sw + Math.sin(t * 3 + ph) * hum, y = ay + (by - ay) * e + Math.sin(ph * 2 + e * 4) * sw * 0.7 + Math.cos(t * 2.6 + ph) * hum, z = az + (bz - az) * e + Math.sin(ph + e * 5) * sw;
      dummy.position.set(x, y, z);
      const loose = inB ? 1 - e : 1; dummy.rotation.set(loose * ((still ? 0 : t) * seed[g + 3] + ph), loose * ((still ? 0 : t) * 0.8 + ph * 2), 0);
      // most bots with no place fold away; a few stay out as a loose swarm around the object
      const spare = i % (mesh === lemon ? 48 : 14) === 0 ? 0.5 : 0, sa = inA ? 1 : spare, sb = inB ? 1 : spare;
      dummy.scale.setScalar(size * (sa + (sb - sa) * e) * (0.94 + seed[g + 2] * 0.1) + 1e-5); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
      if (inB && mesh === lemon) { hx += x; hy += y; hz += z; hn++; }
      if (mesh === chrome && tr < 1) { const f = inB && e0 > 0.72 && e0 < 1 ? Math.sin(((e0 - 0.72) / 0.28) * Math.PI) : 0; tint.copy(inB && tones[i] === 2 ? body : bright).lerp(flash, f); mesh.setColorAt(i, tint); }
    }
    mesh.instanceMatrix.needsUpdate = true; if (mesh === chrome && tr < 1 && mesh.instanceColor) mesh.instanceColor.needsUpdate = true; if (hn) hc.set(hx / hn, hy / hn, hz / hn + 1.7);
  };

  const draw = (now: number) => {
    const still = quiet(), t = still ? 0 : now / 1000, dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    if (tr < 1) { tr = Math.min(1, tr + (dt * speed) / 3.4); if (tr >= 1) paint(to); }
    if (!still) spin += dt * 0.22 * speed; lx += (tx - lx) * 0.06; ly += (ty - ly) * 0.06;
    rig.rotation.set(still ? 0.14 : 0.14 + ly * 0.3, still ? 0.42 : Math.sin(spin) * 0.36 + 0.3 + lx * 0.5, 0);
    tones = to.tone; const building = tr > 0 && tr < 1 && !still; scan.visible = building; if (building) { scan.position.y = -1.1 + Math.min(1, tr / 0.93) * 2.3; (scan.material as THREE.LineBasicMaterial).opacity = Math.min(1, (1 - tr) * 6) * 0.85; }
    place(chrome, NC, 0, from.chrome, from.nc, to.chrome, to.nc, t, G * 0.93, still); place(lemon, NH, NC, from.hot, from.nh, to.hot, to.nh, t, G * 0.95, still);
    glow.position.copy(hc).applyEuler(rig.rotation);
    composer.render();
  };
  const frame = (now: number) => { raf = 0; draw(now); if (seen && !quiet() && !document.hidden) raf = requestAnimationFrame(frame); };
  const go = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const size = () => { const w = canvas.clientWidth || 640, h = canvas.clientHeight || 400; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.position.z = w / h < 1.3 ? 5.6 : 4.6; camera.updateProjectionMatrix(); go(); };
  const ro = new ResizeObserver(size); ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) go(); }); io.observe(canvas);
  const onMove = (e: PointerEvent) => { if (e.pointerType === "touch") return; const r = canvas.getBoundingClientRect(); tx = (e.clientX - r.left) / r.width - 0.5; ty = (e.clientY - r.top) / r.height - 0.5; };
  addEventListener("pointermove", onMove, { passive: true }); document.addEventListener("visibilitychange", go);
  size();

  return {
    /** The bots leave the current object and build the one for this service. */
    show(slug: string, instant = false) { if (slug === current && tr >= 1) return; from = to; to = shape(slug); paint(to); current = slug; tr = instant || quiet() ? 1 : 0; go(); },
    /** Runs faster for a moment, for example while the page is being scrolled. */
    setSpeed(v: number) { speed = v; },
    /** A still of a finished object, drawn now from the 3D (for cards that are waiting their turn). */
    still(slug: string) { const f0 = from, t0 = to, r0 = tr, s0 = spin; from = to = shape(slug); paint(to); tr = 1; spin = 0.34; draw(0); const url = canvas.toDataURL("image/png"); from = f0; to = t0; tr = r0; spin = s0; paint(to); return url; },
    /** Set how far the current build has got, 0 to 1 (used for checking and for stills). */
    progress(v: number) { tr = v; if (v >= 1) paint(to); draw(performance.now()); },
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); removeEventListener("pointermove", onMove); renderer.dispose(); },
  };
}
