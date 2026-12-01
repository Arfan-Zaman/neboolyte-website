// The Neboolyte line: one real 3D chrome line behind the whole site.
// It starts as the logo's loop. As the page scrolls it uncoils and redraws itself, in a single stroke,
// into whatever the section is about (a web page, a search, a system, a chart...). The lemon piece from the
// logo becomes a light that runs along the line. The line turns toward the pointer, and a click sends a pulse down it.
// Sections choose their drawing in the markup:
//   data-shape="mark"                one drawing for the section
//   data-shapes="websites,search"    several, spread along a tall pinned section
//   data-side="l|r|c"  data-dim="0.5"  data-y="0.4"  data-scale="1.1"
// Pages that name no drawing get a slow chrome wave.
import * as THREE from "three";
import { markPoint, VIEW, GAP, LIGHT } from "./mark-f.js";

type Shape = { pos: Float32Array; park: Float32Array | null; spin: number; tilt: number; rad: number };
type Stop = { y: number; shape: Shape; cx: number; cy: number; dim: number; scale: number; top: number; h: number; follow: boolean };

// ---------- single-stroke drawings (unit space: x right, y down, about -1..1) ----------
let path: number[] = [];
const L = (x: number, y: number, z = 0) => { path.push(x, y, z); };
const A = (cx: number, cy: number, r: number, a0: number, a1: number, z = 0) => { const n = Math.ceil((Math.abs(a1 - a0) * r) / 0.03) + 2; for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; L(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z); } };
const TAU = Math.PI * 2;
// Visit round nodes in order, looping once around each, so the stroke never has to lift.
const chain = (nodes: number[][], r: number, close: boolean) => {
  const n = nodes.length;
  for (let i = 0; i < (close ? n + 1 : n); i++) {
    const [x, y, z] = nodes[i % n], prev = nodes[(i - 1 + n) % n], next = nodes[(i + 1) % n];
    const aIn = Math.atan2(prev[1] - y, prev[0] - x); let aOut = Math.atan2(next[1] - y, next[0] - x); while (aOut <= aIn) aOut += TAU;
    if (i === n) { L(x + Math.cos(aIn) * r, y + Math.sin(aIn) * r, z); break; }
    A(x, y, r, aIn, aOut + TAU, z);
  }
};
const cube = (h: number) => { const v = (x: number, y: number, z: number) => L(x * h, y * h, z * h);
  v(-1, 1, -1); v(1, 1, -1); v(1, 1, 1); v(-1, 1, 1); v(-1, 1, -1); v(-1, -1, -1); v(1, -1, -1); v(1, 1, -1); v(1, -1, -1); v(1, -1, 1); v(1, 1, 1); v(1, -1, 1); v(-1, -1, 1); v(-1, 1, 1); v(-1, -1, 1); v(-1, -1, -1); };

// name: [spin (turns slowly by itself), tilt, line thickness, drawing]
const draw: Record<string, [number, number, number, () => void]> = {
  mark: [0, 0, 0.056, () => { for (let i = 0; i <= 500; i++) { const u = GAP[1] + ((GAP[0] + 1 - GAP[1]) * i) / 500, [x, y] = markPoint(u); L((x - VIEW.cx) / 104, (y - VIEW.cy) / 104, Math.sin(u * TAU * 2) * 0.13); } }],
  websites: [0, 0, 0.017, () => {
    L(-0.95, -0.45); L(-0.95, -0.65); L(0.95, -0.65); L(0.95, 0.65); L(-0.95, 0.65); L(-0.95, -0.45); L(0.95, -0.45);
    const z = 0.2; L(0.8, -0.27, z); L(0.14, -0.27, z); L(0.14, -0.12, z); L(0.7, -0.12, z); L(0.7, 0.03, z); L(0.14, 0.03, z);
    L(0.14, 0.2, z); L(0.54, 0.2, z); L(0.54, 0.36, z); L(0.14, 0.36, z); L(0.14, 0.2, z);
    L(-0.02, 0.2, z); L(-0.02, -0.3, z); L(-0.8, -0.3, z); L(-0.8, 0.34, z); L(-0.56, 0.02, z); L(-0.42, 0.17, z); L(-0.22, -0.1, z); L(-0.02, 0.34, z); L(-0.8, 0.34, z);
  }],
  search: [0, 0, 0.018, () => {
    const z = 0.22; L(-0.15, 0.12, z); A(-0.15, -0.2, 0.17, 2.09, 7.33, z); L(-0.15, 0.12, z);
    L(0.2, 0.25); A(-0.15, -0.1, 0.5, Math.PI / 4, Math.PI / 4 + TAU); L(0.7, 0.75); L(0.78, 0.67); L(0.3, 0.19);
  }],
  social: [0, 0, 0.017, () => {
    L(-0.36, -0.78); L(0.36, -0.78); L(0.36, 0.78); L(-0.36, 0.78); L(-0.36, -0.78);
    const z = 0.22; for (let i = 0; i <= 60; i++) { const a = (i / 60) * TAU, s = Math.sin(a); L(s * s * s * 0.224, -0.22 - (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * 0.014, z); }
    L(-0.22, 0.28, z); L(0.22, 0.28, z); L(0.22, 0.44, z); L(-0.22, 0.44, z);
    L(0.52, -0.12, 0.42); A(0.76, -0.42, 0.2, 2.5, 2.5 + TAU, 0.42);
  }],
  ads: [0, 0, 0.018, () => {
    for (let i = 0; i <= 260; i++) { const a = (i / 260) * TAU * 3, r = 0.8 * (1 - i / 262); L(Math.cos(a) * r, 0.05 + Math.sin(a) * r); }
    const z = 0.38; L(0.84, -0.78, z); L(0.62, -0.8, z); L(0.84, -0.78, z); L(0.86, -0.56, z);
  }],
  automation: [0.1, 0, 0.018, () => chain([[-0.74, 0, -0.2], [0, -0.56, 0.2], [0.74, 0, -0.2], [0, 0.56, 0.2]], 0.2, true)],
  "ai-agents": [0.45, 0.35, 0.016, () => {
    const R = 0.74; for (const f of [0, 1.047, 2.094]) for (let i = 0; i <= 120; i++) { const a = (i / 120) * TAU; L(Math.cos(f) * R * Math.sin(a), -R * Math.cos(a), Math.sin(f) * R * Math.sin(a)); }
    L(0, -0.16); A(0, 0, 0.16, -Math.PI / 2, Math.PI * 1.5);
  }],
  "custom-systems": [0.3, 0.42, 0.018, () => { cube(0.55); L(-0.22, -0.22, -0.22); cube(0.22); }],
  reporting: [0, 0, 0.018, () => {
    L(-0.9, -0.72); L(-0.9, 0.72); L(0.92, 0.72);
    const hs = [0.26, 0.42, 0.38, 0.66, 0.84, 1.12]; for (let i = 5; i >= 0; i--) { const x = -0.76 + i * 0.27; L(x + 0.19, 0.72); L(x + 0.19, 0.72 - hs[i]); L(x, 0.72 - hs[i]); L(x, 0.72); }
    const z = 0.32; hs.forEach((h, i) => L(-0.665 + i * 0.27, 0.56 - h, z)); L(0.88, -0.74, z); L(0.68, -0.74, z); L(0.88, -0.74, z); L(0.88, -0.54, z);
  }],
  network: [0.14, 0.2, 0.016, () => {
    A(0, 0, 0.13, 0, TAU);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + 0.3, r = i % 2 ? 0.6 : 0.82, x = Math.cos(a) * r, y = Math.sin(a) * r, z = i % 2 ? 0.3 : -0.3; L(Math.cos(a) * 0.13, Math.sin(a) * 0.13); A(x, y, 0.1, a + Math.PI, a + Math.PI * 3, z); L(Math.cos(a) * 0.13, Math.sin(a) * 0.13); }
  }],
  globe: [0.3, 0.3, 0.014, () => { for (let i = 0; i <= 620; i++) { const a = (i / 620) * Math.PI, th = a * 18; L(Math.sin(a) * Math.cos(th) * 0.86, -Math.cos(a) * 0.86, Math.sin(a) * Math.sin(th) * 0.86); } }],
  wave: [0, 0, 0.011, () => { for (let i = 0; i <= 300; i++) { const x = -2.8 + (i / 300) * 5.6; L(x, 0.2 * Math.sin(x * 1.7), 0.4 * Math.cos(x * 1.3)); } }],
};

export function startLine(canvas: HTMLCanvasElement) {
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch { canvas.remove(); return; }
  const root = document.documentElement, small = innerWidth < 760;
  const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches || root.classList.contains("calm");
  const M = small ? 380 : 620, RAD = small ? 8 : 12, K = 28;
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  // A dark studio for the chrome to reflect (same recipe as the logo render).
  const scene = new THREE.Scene(), studio = new THREE.Scene();
  studio.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: 0x18212c, side: THREE.BackSide })));
  const panel = (w: number, h: number, pos: [number, number, number], color: number, power: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); studio.add(m); };
  panel(16, 6, [0, 12, 6], 0xffffff, 3.6); panel(3, 14, [-13, 1, 5], 0xbcd0ea, 2.2); panel(2.5, 10, [13, -2, 3], 0xe8edf3, 1.4); panel(10, 2, [0, -11, 6], 0x8fa2ba, 0.9); panel(18, 9, [0, 1, 15], 0xdde3ea, 0.9); panel(4, 3, [9, 8, 7], 0xdfff3c, 1.6);
  const pmrem = new THREE.PMREMGenerator(renderer); scene.environment = pmrem.fromScene(studio, 0.04).texture; pmrem.dispose();
  const DIST = 10, VH = 2 * DIST * Math.tan((13 * Math.PI) / 180);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100); camera.position.z = DIST;
  const key = new THREE.DirectionalLight(0xffffff, 0.9); key.position.set(-3, 4, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fb4d0, 0.7); rim.position.set(4, -2, -4); scene.add(rim);

  const tube = (n: number, mat: THREE.Material) => {
    const g = new THREE.BufferGeometry(), idx: number[] = [];
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * RAD * 3), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * RAD * 3), 3));
    for (let i = 0; i < n - 1; i++) for (let r = 0; r < RAD; r++) { const a = i * RAD + r, b = i * RAD + ((r + 1) % RAD), c = a + RAD, d = b + RAD; idx.push(a, c, b, b, c, d); }
    g.setIndex(idx); const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; return mesh;
  };
  const chrome = tube(M, new THREE.MeshPhysicalMaterial({ color: 0xd3d9e1, metalness: 1, roughness: 0.17, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.5 }));
  const lemon = tube(K, new THREE.MeshBasicMaterial({ color: 0xdfff3c, toneMapped: false }));
  const gc = document.createElement("canvas"); gc.width = gc.height = 256; const g2 = gc.getContext("2d")!, grad = g2.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, "rgba(223,255,60,0.42)"); grad.addColorStop(0.4, "rgba(223,255,60,0.1)"); grad.addColorStop(1, "rgba(223,255,60,0)"); g2.fillStyle = grad; g2.fillRect(0, 0, 256, 256);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(gc), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  const glow = new THREE.PointLight(0xdfff3c, 5, 2.6, 2);
  const rig = new THREE.Group(); rig.add(chrome, lemon, halo, glow); scene.add(rig);

  // Sweep a round tube along a row of points, writing straight into the mesh.
  const sweep = (mesh: THREE.Mesh, p: Float32Array, n: number, rad: (i: number) => number) => {
    const pos = (mesh.geometry.getAttribute("position") as THREE.BufferAttribute).array as Float32Array, nor = (mesh.geometry.getAttribute("normal") as THREE.BufferAttribute).array as Float32Array;
    let nx = 0, ny = 0, nz = 1;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, k = i * 3;
      let tx = p[b] - p[a], ty = p[b + 1] - p[a + 1], tz = p[b + 2] - p[a + 2]; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const d = nx * tx + ny * ty + nz * tz; nx -= tx * d; ny -= ty * d; nz -= tz * d; let nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-4) { nx = -ty; ny = tx; nz = 0; nl = Math.hypot(nx, ny) || 1; } nx /= nl; ny /= nl; nz /= nl;
      const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx, r = rad(i);
      for (let s = 0; s < RAD; s++) { const ang = (s / RAD) * TAU, c = Math.cos(ang), q = Math.sin(ang), o = (i * RAD + s) * 3, ux = nx * c + bx * q, uy = ny * c + by * q, uz = nz * c + bz * q;
        pos[o] = p[k] + ux * r; pos[o + 1] = p[k + 1] + uy * r; pos[o + 2] = p[k + 2] + uz * r; nor[o] = ux; nor[o + 1] = uy; nor[o + 2] = uz; }
    }
    mesh.geometry.getAttribute("position").needsUpdate = true; mesh.geometry.getAttribute("normal").needsUpdate = true;
  };

  const cache = new Map<string, Shape>();
  const shape = (name: string): Shape => {
    const key = draw[name] ? name : "wave"; let s = cache.get(key); if (s) return s;
    path = []; draw[key][3]();
    const n = path.length / 3, len = new Float32Array(n); for (let i = 1; i < n; i++) len[i] = len[i - 1] + Math.hypot(path[i * 3] - path[i * 3 - 3], path[i * 3 + 1] - path[i * 3 - 2], path[i * 3 + 2] - path[i * 3 - 1]);
    let pos = new Float32Array(M * 3);
    for (let i = 0, j = 0; i < M; i++) { const d = (len[n - 1] * i) / (M - 1); while (j < n - 2 && len[j + 1] < d) j++; const f = (d - len[j]) / (len[j + 1] - len[j] || 1); for (let c = 0; c < 3; c++) pos[i * 3 + c] = path[j * 3 + c] + (path[j * 3 + 3 + c] - path[j * 3 + c]) * f; }
    for (let pass = 0; pass < 3; pass++) { const q = pos.slice(); for (let i = 1; i < M - 1; i++) for (let c = 0; c < 3; c++) q[i * 3 + c] = (pos[i * 3 - 3 + c] + pos[i * 3 + c] * 2 + pos[i * 3 + 3 + c]) / 4; pos = q; }
    for (let i = 0; i < M; i++) pos[i * 3 + 1] *= -1;   // drawings are y-down, the 3D scene is y-up
    let park: Float32Array | null = null;
    if (key === "mark") { park = new Float32Array(K * 3); for (let k = 0; k < K; k++) { const u = LIGHT[0] + ((LIGHT[1] - LIGHT[0]) * k) / (K - 1), [x, y] = markPoint(u); park[k * 3] = (x - VIEW.cx) / 104; park[k * 3 + 1] = -(y - VIEW.cy) / 104; park[k * 3 + 2] = Math.sin(u * TAU * 2) * 0.13; } }
    s = { pos, park, spin: draw[key][0], tilt: draw[key][1], rad: draw[key][2] }; cache.set(key, s); return s;
  };

  let W = 0, H = 0, stops: Stop[] = [];
  const measure = () => {
    W = innerWidth; H = innerHeight; renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
    const narrow = W < 860, list: Stop[] = [];
    document.querySelectorAll<HTMLElement>("[data-shape], [data-shapes]").forEach((el) => {
      const r = el.getBoundingClientRect(), top = r.top + scrollY, d = el.dataset, side = narrow ? "c" : d.side || "r";
      const base = { cx: side === "l" ? 0.27 : side === "c" ? 0.5 : 0.73, cy: Number(narrow ? d.ySmall || d.y || 0.5 : d.y || 0.5), dim: Number(d.dim || 1) * (narrow ? Number(d.dimSmall || 0.4) : 1), scale: Number(d.scale || 1), top, h: r.height, follow: d.follow !== undefined };
      if (d.shapes) { const names = d.shapes.split(","), run = Math.max(1, r.height - H); names.forEach((nm, i) => list.push({ ...base, y: top + H / 2 + (run * (i + 0.5)) / names.length, shape: shape(nm) })); }
      else list.push({ ...base, y: top + Math.min(r.height, H * 1.2) / 2, shape: shape(d.shape!) });
    });
    if (!list.length) list.push({ y: 0, shape: shape("wave"), cx: 0.5, cy: 0.62, dim: 0.5, scale: 1.5, top: 0, h: 0, follow: false });
    stops = list.sort((a, b) => a.y - b.y);
  };

  const cur = new Float32Array(M * 3), run = new Float32Array(K * 3);
  let tx = 0, ty = 0, lx = 0, ly = 0, raf = 0, lastY = scrollY, vel = 0, pulse = 2, travel = 0, lastT = 0, kick = 0;
  addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") { tx = e.clientX / W - 0.5; ty = e.clientY / H - 0.5; } }, { passive: true });
  addEventListener("pointerdown", () => { pulse = 0; kick = 1; }, { passive: true });

  const frame = (now: number) => {
    raf = 0;
    const still = quiet(), t0 = still ? 0 : now / 1000, dt = Math.min(0.05, (now - lastT) / 1000 || 0.016); lastT = now;
    const c = scrollY + H / 2; vel += ((scrollY - lastY) - vel) * 0.2; lastY = scrollY;
    let i = 0; while (i < stops.length - 1 && stops[i + 1].y <= c) i++;
    const P = stops[i], Q = stops[Math.min(i + 1, stops.length - 1)], raw = Q === P ? 0 : Math.min(1, Math.max(0, (c - P.y) / (Q.y - P.y)));
    const t = Math.min(1, Math.max(0, (raw - 0.3) / 0.4)), te = t * t * (3 - 2 * t), mix = (a: number, b: number) => a + (b - a) * te;
    const cyOf = (s: Stop) => (s.follow ? (s.top - scrollY + s.h * s.cy) / H : s.cy);
    const unit = (Math.min(W * (W < 860 ? 0.4 : 0.215), H * 0.36) * mix(P.scale, Q.scale) * VH) / H;
    rig.scale.setScalar(unit * (1 + kick * 0.05)); rig.position.set(((mix(P.cx, Q.cx) - 0.5) * W * VH) / H, -(mix(cyOf(P), cyOf(Q)) - 0.5) * VH, 0);
    lx += (tx - lx) * 0.06; ly += (ty - ly) * 0.06; kick *= 0.9;
    rig.rotation.set(still ? 0 : ly * 0.5, still ? 0 : lx * 0.8, still ? 0 : Math.max(-0.25, Math.min(0.25, vel * 0.0012)));
    canvas.style.opacity = String(mix(P.dim, Q.dim));

    const turn = (s: Shape) => { const a = t0 * s.spin; return [Math.cos(a), Math.sin(a), Math.cos(s.tilt), Math.sin(s.tilt)]; };
    const [ca, sa, cta, sta] = turn(P.shape), [cb, sb, ctb, stb] = turn(Q.shape), pa = P.shape.pos, pb = Q.shape.pos;
    const place = (src: Float32Array, k: number, cs: number, sn: number, ct: number, st: number, out: number[]) => { const x = src[k] * cs + src[k + 2] * sn, z = -src[k] * sn + src[k + 2] * cs, y = src[k + 1]; out[0] = x; out[1] = y * ct - z * st; out[2] = y * st + z * ct; };
    const a3 = [0, 0, 0], b3 = [0, 0, 0];
    for (let j = 0; j < M; j++) {
      const s = j / (M - 1), k = j * 3, tj = Math.min(1, Math.max(0, (t - s * 0.3) / 0.7)), e = tj * tj * (3 - 2 * tj), coil = still ? 0 : Math.sin(e * Math.PI) * 0.17, br = still ? 0 : 0.012;
      place(pa, k, ca, sa, cta, sta, a3); place(pb, k, cb, sb, ctb, stb, b3);
      cur[k] = a3[0] + (b3[0] - a3[0]) * e + Math.sin(s * 26 + t0 * 2.2) * coil + Math.sin(s * 9 + t0 * 0.9) * br;
      cur[k + 1] = a3[1] + (b3[1] - a3[1]) * e + Math.cos(s * 26 + t0 * 2.2) * coil + Math.cos(s * 7 + t0 * 0.8) * br;
      cur[k + 2] = a3[2] + (b3[2] - a3[2]) * e + Math.sin(s * 21 + t0) * coil * 0.6;
    }
    const rad = mix(P.shape.rad, Q.shape.rad) * (1 + Math.sin(te * Math.PI) * 0.25);
    pulse += dt * 0.9;
    sweep(chrome, cur, M, (j) => { const s = j / (M - 1), end = Math.min(1, Math.min(j, M - 1 - j) / 3), w = (s - pulse) / 0.035; return rad * (0.25 + 0.75 * end) * (1 + 1.5 * Math.exp(-w * w)); });

    // The lemon piece: parked in the logo's gap, or running along the line everywhere else.
    travel = (travel + dt * (0.055 + Math.min(0.5, Math.abs(vel) * 0.004) + (pulse < 1 ? 0.5 : 0))) % 1;
    const parked = (P.shape.park ? 1 - te : 0) + (Q.shape.park ? te : 0), parkSrc = P.shape.park || Q.shape.park, head = still ? 0.5 : travel;
    for (let k = 0; k < K; k++) {
      const f = ((head + (k / (K - 1)) * 0.045) % 1) * (M - 1), j0 = Math.floor(f), j1 = Math.min(M - 1, j0 + 1), fr = f - j0;
      for (let c2 = 0; c2 < 3; c2++) { let v = cur[j0 * 3 + c2] + (cur[j1 * 3 + c2] - cur[j0 * 3 + c2]) * fr; if (parkSrc && parked > 0) v += (parkSrc[k * 3 + c2] - v) * parked; run[k * 3 + c2] = v; }
    }
    const lr = rad * (parked > 0.5 ? 0.86 : 1.7);
    sweep(lemon, run, K, (k) => lr * (0.3 + 0.7 * Math.min(1, Math.min(k, K - 1 - k) / 4)));
    const m = Math.floor(K / 2) * 3; halo.position.set(run[m], run[m + 1], run[m + 2] + 0.05); halo.scale.setScalar(parked > 0.5 ? 0.75 : 0.5); glow.position.copy(halo.position);

    renderer.render(scene, camera);
    if (!still && !document.hidden) raf = requestAnimationFrame(frame);
  };
  const go = () => { if (!raf) raf = requestAnimationFrame(frame); };

  measure(); go();
  let rt = 0; const remeasure = () => { clearTimeout(rt); rt = window.setTimeout(() => { measure(); go(); }, 120); };
  addEventListener("resize", remeasure); new ResizeObserver(remeasure).observe(document.body);
  addEventListener("scroll", go, { passive: true }); document.addEventListener("visibilitychange", go);
  new MutationObserver(go).observe(root, { attributes: true, attributeFilter: ["class"] });
  document.fonts?.ready.then(remeasure);
}
