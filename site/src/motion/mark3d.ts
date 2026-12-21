// The Neboolyte mark as a real 3D object: a chrome band with a neon light channel,
// and the lemon piece that completes the loop. Used by the home hero and the lab page.
import * as THREE from "three";
import { VIEW, GAP, LIGHT, markPointAt } from "./mark-f.js";

export interface Mark3DOptions {
  intro?: boolean;            // two rings travel together and become the loop
  still?: boolean;            // no motion at all (reduced motion, clean renders)
  view?: "hero" | "front";
  background?: number | null; // null = transparent, so the page shows through
  onReady?: () => void;
  // "ai": the Neboolyte AI edition. The loop is closed, the lemon light turns violet, and the violet piece
  // travels around the whole loop as a glowing sleeve, over and under at the crossing.
  variant?: "main" | "ai";
  lap?: number;               // seconds per lap of the travelling piece (ai)
}

const S = 1 / 40;       // viewBox units to world units
const R = 0.185;        // band half-width
const DEPTH = 0.36;     // strand separation at the crossing
const FLAT = 0.52;      // band thickness relative to its width
const TAU = Math.PI * 2;
const LINE_R = R * 0.085, LINE_Z = R * 1.86, LEMON_R = R * 0.86;
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

export function createMark3D(canvas: HTMLCanvasElement, opts: Mark3DOptions = {}) {
  const { intro = false, still = false, view = "hero", background = null, variant = "main", lap = 5 } = opts;
  const AI = variant === "ai";
  const ACC = AI ? 0x8b7cff : 0xdfff3c, ACC_HOT = AI ? 0xe4deff : 0xf6ffc4, ACC_RGB = AI ? "139,124,255" : "223,255,60";
  const PIECE_L = LIGHT[1] - LIGHT[0];

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: still });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  if (background !== null) scene.background = new THREE.Color(background);

  // A dark studio: chrome only looks like chrome with darkness and a few soft lights to reflect.
  const studio = new THREE.Scene();
  studio.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: 0x18212c, side: THREE.BackSide })));
  const panel = (w: number, h: number, pos: [number, number, number], color: number, power: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); studio.add(m);
  };
  panel(16, 6, [0, 12, 6], 0xffffff, 3.6);
  panel(3, 14, [-13, 1, 5], 0xbcd0ea, 2.2);
  panel(2.5, 10, [13, -2, 3], 0xe8edf3, 1.4);
  panel(10, 2, [0, -11, 6], 0x8fa2ba, 0.9);
  panel(18, 9, [0, 1, 15], 0xdde3ea, 0.9);
  panel(4, 3, [9, 8, 7], ACC, 1.6);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio, 0.04).texture;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);

  const chromeMat = new THREE.MeshPhysicalMaterial({ color: 0xd3d9e1, metalness: 1, roughness: 0.17, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.5 });
  const darkMat = new THREE.MeshPhysicalMaterial({ color: 0x2a3442, metalness: 1, roughness: 0.32, envMapIntensity: 0.8 });
  const lemonMat = new THREE.MeshPhysicalMaterial({ color: 0x000000, emissive: ACC, emissiveIntensity: AI ? 1.25 : 1, roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.55, toneMapped: false });
  const lineMat = new THREE.MeshBasicMaterial({ color: ACC, toneMapped: false });

  const P = (u: number, p: number) => {
    const [x, y] = markPointAt(u, p);
    // Depth arrives only at the very end: the rings stay whole and flat while they travel,
    // then the strands lift over and under each other as the crossing forms.
    const k = Math.min(1, Math.max(0, (p - 0.86) / 0.14)), pz = k * k * (3 - 2 * k);
    return new THREE.Vector3((x - VIEW.cx) * S, -(y - VIEW.cy) * S, ((Math.sin(u * TAU) * DEPTH) / FLAT) * pz);
  };

  const mark = new THREE.Group();
  mark.scale.z = FLAT;   // flatten the round sweep into a band
  const rig = new THREE.Group();
  rig.add(mark);
  scene.add(rig);

  // The band is swept in three pieces that meet at the crossing, so it can start life as two separate rings.
  const E = 0.022;
  const X = 1e-4;   // stay just inside each lobe at the crossing, so a piece never straddles both rings
  const sweeps = (AI ? [] : [
    { u0: GAP[1], u1: 1.25 - X, r: R, mat: chromeMat, z: 0 },
    { u0: 1.25 + X, u1: 1.75 - X, r: R, mat: chromeMat, z: 0 },
    { u0: 1.75 + X, u1: GAP[0] + 1, r: R, mat: chromeMat, z: 0 },
    { u0: GAP[1] + E, u1: 1.25 - X, r: LINE_R, mat: lineMat, z: LINE_Z },
    { u0: 1.25 + X, u1: 1.75 - X, r: LINE_R, mat: lineMat, z: LINE_Z },
    { u0: 1.75 + X, u1: GAP[0] + 1 - E, r: LINE_R, mat: lineMat, z: LINE_Z },
    { u0: LIGHT[0], u1: LIGHT[1], r: LEMON_R, mat: lemonMat, z: 0 },
  ]).map((s) => { const mesh = new THREE.Mesh(new THREE.BufferGeometry(), s.mat); mesh.position.z = s.z; mark.add(mesh); return { ...s, mesh }; });

  const ball = (r: number, mat: THREE.Material) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), mat); mark.add(m); return m; };
  const caps = AI ? [] : [
    { m: ball(R, chromeMat), u: GAP[1], z: 0 }, { m: ball(R, chromeMat), u: GAP[0] + 1, z: 0 },
    { m: ball(LEMON_R, lemonMat), u: LIGHT[0], z: 0 }, { m: ball(LEMON_R, lemonMat), u: LIGHT[1], z: 0 },
    { m: ball(LINE_R, lineMat), u: GAP[1] + E, z: LINE_Z }, { m: ball(LINE_R, lineMat), u: GAP[0] + 1 - E, z: LINE_Z },
  ];
  const collars = ([[GAP[1], 0.004], [GAP[0] + 1, -0.004]] as const).map(([u, du]) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(R * 1.03, R * 0.13, 20, 60), darkMat); mark.add(m); return { m, u, du };
  });

  // Soft halo around the lemon piece, and the light it throws on the chrome.
  const gc = document.createElement("canvas"); gc.width = gc.height = 256;
  const g2 = gc.getContext("2d")!; const grad = g2.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, `rgba(${ACC_RGB},0.30)`); grad.addColorStop(0.4, `rgba(${ACC_RGB},0.09)`); grad.addColorStop(1, `rgba(${ACC_RGB},0)`);
  g2.fillStyle = grad; g2.fillRect(0, 0, 256, 256);
  const haloTex = new THREE.CanvasTexture(gc);
  const haloMat = new THREE.SpriteMaterial({ map: haloTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const halos = Array.from({ length: AI ? 26 : 11 }, () => { const sp = new THREE.Sprite(haloMat); sp.scale.setScalar(AI ? 0.95 : 1.15); rig.add(sp); return sp; });
  if (AI) haloMat.color.setScalar(0.5);   // more, softer halos, so the glow stays even when the joint is seen edge-on
  const glow = new THREE.PointLight(ACC, AI ? 9 : 7, 3.4, 2); rig.add(glow);
  const pulse = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: ACC_HOT, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  pulse.scale.setScalar(0.62); rig.add(pulse);
  const key = new THREE.DirectionalLight(0xffffff, 0.9); key.position.set(-3, 4, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fb4d0, 0.7); rim.position.set(4, -2, -4); scene.add(rim);

  // The travelling joint (ai). The band, its light line and the lemon-shaped piece are each built once as a tube two
  // laps long; every frame only a window of each is drawn, so the gap in the steel, its collars and the glowing piece
  // inside it all move together round the loop, exactly as the joint looks on the main logo.
  const LAP = 420, RAD = 36;
  const lapTube = (r: number, mat: THREE.Material, z: number) => {
    const pts = Array.from({ length: LAP * 2 + 1 }, (_, i) => P(i / LAP, 1));
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "centripetal"), LAP * 2, r, RAD, false), mat);
    m.position.z = z; mark.add(m); return m;
  };
  const show = (m: THREE.Mesh | null, u0: number, len: number) => { if (!m) return; const a = Math.round((((u0 % 1) + 1) % 1) * LAP); m.geometry.setDrawRange(a * RAD * 6, Math.max(0, Math.round(len * LAP)) * RAD * 6); };
  const bandAI = AI ? lapTube(R, chromeMat, 0) : null, lineAI = AI ? lapTube(LINE_R, lineMat, LINE_Z) : null, pieceAI = AI ? lapTube(LEMON_R, lemonMat, 0) : null;
  const jointCaps = AI ? [ball(R, chromeMat), ball(R, chromeMat), ball(LEMON_R, lemonMat), ball(LEMON_R, lemonMat), ball(LINE_R, lineMat), ball(LINE_R, lineMat)] : [];
  const lead = LIGHT[0] - GAP[0], tail = GAP[1] - LIGHT[1], gapLen = GAP[1] - GAP[0];
  function placePiece(u: number) {
    if (!AI) return;
    const g0 = u - lead, g1 = g0 + gapLen;                    // the open part of the steel around the piece
    show(bandAI, g1, 1 - gapLen); show(lineAI, g1 + E, 1 - gapLen - 2 * E); show(pieceAI, u, PIECE_L);
    const at = (k: number) => P(k, 1);
    [g1, g0 + 1, u, u + PIECE_L, g1 + E, g0 + 1 - E].forEach((k, i) => { const q = at(k); jointCaps[i].position.set(q.x, q.y, q.z + (i >= 4 ? LINE_Z : 0)); });
    collars[0].m.position.copy(at(g1 + 0.004)); collars[0].m.lookAt(mark.localToWorld(at(g1 + 0.008)));
    collars[1].m.position.copy(at(g0 + 1 - 0.004)); collars[1].m.lookAt(mark.localToWorld(at(g0 + 1 - 0.008)));
    halos.forEach((sp, i) => { const q = at(u + (PIECE_L * i) / (halos.length - 1)); sp.position.set(q.x, q.y, q.z * FLAT); });
    const mid = at(u + PIECE_L / 2); glow.position.set(mid.x, mid.y, mid.z * FLAT + 0.5);
  }
  let pieceU = LIGHT[0];

  // Build (or rebuild) every piece at intro progress p.
  function build(p: number, fine: boolean) {
    for (const s of sweeps) {
      const n = Math.max(12, Math.round((s.u1 - s.u0) * (fine ? 420 : 200)));
      const pts = Array.from({ length: n + 1 }, (_, i) => P(s.u0 + ((s.u1 - s.u0) * i) / n, p));
      s.mesh.geometry.dispose();
      s.mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "centripetal"), n * (fine ? 2 : 1), s.r, fine ? 40 : 20, false);
    }
    for (const c of caps) { const q = P(c.u, p); c.m.position.set(q.x, q.y, q.z + c.z); }
    for (const c of collars) { c.m.position.copy(P(c.u + c.du, p)); c.m.lookAt(mark.localToWorld(P(c.u + c.du * 2, p))); }
    if (AI) { placePiece(pieceU); return; }
    halos.forEach((sp, i) => { const q = P(LIGHT[0] + ((LIGHT[1] - LIGHT[0]) * i) / (halos.length - 1), p); sp.position.set(q.x, q.y, q.z * FLAT); });
    const mid = P((LIGHT[0] + LIGHT[1]) / 2, p); glow.position.set(mid.x, mid.y, 0.5);
  }

  const C0 = AI ? 0 : GAP[1] + 0.03, C1 = AI ? 1 : GAP[0] + 1 - 0.03;
  const placePulse = (k: number) => { const q = P(C0 + (C1 - C0) * k, 1); pulse.position.set(q.x, q.y, (q.z + R * 1.9) * FLAT); };

  const base = view === "front" ? { x: 0, y: 0, z: 0 } : { x: -0.42, y: 0.34, z: -0.04 };
  rig.rotation.set(base.x, base.y, base.z);
  rig.updateMatrixWorld(true);

  function size() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.set(0, 0, Math.max(6.6, 11.9 / camera.aspect));   // keep the whole mark in frame at any shape
    camera.updateProjectionMatrix();
  }

  // ---- State and loop ----
  let p = intro && !still && !AI ? 0 : 1;
  let introStart = -1, pulseK = 0.36, pulseSpeed = 0.16, boostUntil = 0, last = 0;
  let visible = true, running = false, destroyed = false;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  build(p, p === 1);
  pulse.visible = p === 1;
  placePulse(pulseK);
  size();

  function frame(now: number) {
    running = false;
    if (destroyed) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
    const t = now / 1000;
    if (p < 1) {
      if (introStart < 0) introStart = now + 250;
      const k = Math.min(1, Math.max(0, (now - introStart) / 1700));
      p = k >= 1 ? 1 : easeInOut(k);
      build(p, p === 1);
      if (p === 1) pulse.visible = true;
    }
    if (!still) {
      pointer.x += (pointer.tx - pointer.x) * 0.06; pointer.y += (pointer.ty - pointer.y) * 0.06;
      rig.rotation.y = base.y + Math.sin(t * 0.35) * 0.16 + pointer.x * 0.28;
      rig.rotation.x = base.x + Math.sin(t * 0.27) * 0.05 + pointer.y * 0.16;
      haloMat.opacity = 0.85 + Math.sin(t * 1.6) * 0.15;
      pulseK = (pulseK + dt * (now < boostUntil ? 0.9 : pulseSpeed)) % 1;
      placePulse(pulseK);
      if (AI) { pieceU = (pieceU + dt * (now < boostUntil ? 3 : 1) / lap) % 1; placePiece(pieceU); }
    }
    renderer.render(scene, camera);
    if (!still && visible && !document.hidden) schedule();
  }
  function schedule() { if (!running && !destroyed) { running = true; requestAnimationFrame(frame); } }

  const ro = new ResizeObserver(() => { size(); renderer.render(scene, camera); });
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) schedule(); });
  io.observe(canvas);
  const onVis = () => { if (!document.hidden) { last = 0; schedule(); } };
  document.addEventListener("visibilitychange", onVis);
  const onMove = (e: PointerEvent) => { pointer.tx = (e.clientX / innerWidth) * 2 - 1; pointer.ty = (e.clientY / innerHeight) * 2 - 1; };
  if (!still) addEventListener("pointermove", onMove, { passive: true });

  renderer.render(scene, camera);
  opts.onReady?.();
  schedule();

  return {
    // The light answers an action: one fast lap of the pulse.
    boost() { boostUntil = performance.now() + 1100; },
    destroy() {
      destroyed = true; ro.disconnect(); io.disconnect();
      document.removeEventListener("visibilitychange", onVis); removeEventListener("pointermove", onMove);
      renderer.dispose();
    },
  };
}
