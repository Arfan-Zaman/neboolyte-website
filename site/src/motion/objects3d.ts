// Service objects in real-time 3D, in the same material language as the logo: polished chrome, dark graphite,
// glass and one lemon light, in a dark studio with soft shadows and a gentle glow.
// Each object is modelled from smooth parts. It assembles from an exploded view, then keeps moving in a way
// that fits the service (gears turn, bars grow, sound arcs pulse). One stage serves every scene.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

type V3 = [number, number, number];
type Part = { o: THREE.Object3D; home: THREE.Vector3; off: THREE.Vector3; rot: THREE.Euler; delay: number; grow?: boolean; draw?: number };
type Built = { group: THREE.Group; parts: Part[]; tick?: (t: number, k: number) => void };
export const NANO_SCENES = ["websites", "search", "social", "ads", "automation", "ai-agents", "custom-systems", "reporting"];

export function createStage(canvas: HTMLCanvasElement, opts: { small?: boolean } = {}) {
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" }); } catch { return null; }
  const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("calm");
  const lite = opts.small ?? innerWidth < 760;
  renderer.setPixelRatio(Math.min(devicePixelRatio, lite ? 1.5 : 2)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.55;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // The studio: darkness and a few soft light panels for the chrome and glass to reflect (the logo's recipe).
  const scene = new THREE.Scene(), studio = new THREE.Scene();
  scene.background = new THREE.Color(0x0e1620); scene.fog = new THREE.Fog(0x0e1620, 7, 13);
  studio.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: 0x2c3948, side: THREE.BackSide })));
  const panel = (w: number, h: number, pos: V3, color: number, power: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); studio.add(m); };
  panel(16, 6, [0, 12, 6], 0xffffff, 3.6); panel(3, 14, [-13, 1, 5], 0xbcd0ea, 2.2); panel(2.5, 10, [13, -2, 3], 0xe8edf3, 1.4); panel(10, 2, [0, -11, 6], 0x8fa2ba, 0.9); panel(18, 9, [0, 1, 15], 0xdde3ea, 0.9); panel(4, 3, [9, 8, 7], 0xdfff3c, 1.4);
  const pmrem = new THREE.PMREMGenerator(renderer); scene.environment = pmrem.fromScene(studio, 0.04).texture; pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(28, 1.6, 0.1, 50); camera.position.set(0, 0.45, 5.2); camera.lookAt(0, -0.05, 0);
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-3, 5, 4); key.castShadow = true; key.shadow.mapSize.set(lite ? 1024 : 2048, lite ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 1, far: 14 }); key.shadow.bias = -0.0006; key.shadow.radius = 6; scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fb4d0, 1.6); rim.position.set(4, 1, -4); scene.add(rim);
  scene.add(new THREE.HemisphereLight(0xe6eef6, 0x1c2632, 1.3)); const fill = new THREE.DirectionalLight(0xcfe0f2, 0.9); fill.position.set(3, 2, 5); scene.add(fill);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(5, 64), new THREE.MeshStandardMaterial({ color: 0x17202b, metalness: 0.8, roughness: 0.4, envMapIntensity: 0.8 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -1.12; floor.receiveShadow = true; scene.add(floor);
  // The stage: a thin lit ring and a chrome ring set into the floor around the object.
  const ringLit = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.006, 8, 160), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xdfff3c).multiplyScalar(1.3) })); ringLit.rotation.x = Math.PI / 2; ringLit.position.y = -1.112; scene.add(ringLit);
  const ringRim = new THREE.Mesh(new THREE.TorusGeometry(1.82, 0.012, 10, 160), new THREE.MeshStandardMaterial({ color: 0xd3d9e1, metalness: 1, roughness: 0.2 })); ringRim.rotation.x = Math.PI / 2; ringRim.position.y = -1.112; scene.add(ringRim);
  for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, tk = new THREE.Mesh(new THREE.BoxGeometry(i % 4 ? 0.03 : 0.07, 0.004, 0.006), ringRim.material); tk.position.set(Math.cos(a) * 1.72, -1.115, Math.sin(a) * 1.72); tk.rotation.y = -a; scene.add(tk); }

  const M = {
    chrome: new THREE.MeshPhysicalMaterial({ color: 0xd3d9e1, metalness: 1, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.5 }),
    graphite: new THREE.MeshPhysicalMaterial({ color: 0x46525f, metalness: 0.85, roughness: 0.32, clearcoat: 0.4, clearcoatRoughness: 0.3, envMapIntensity: 1 }),
    screen: new THREE.MeshPhysicalMaterial({ color: 0x121a24, metalness: 0.5, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.1 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xeaf2fa, metalness: 0, roughness: 0.05, transmission: 0.86, thickness: 0.25, ior: 1.45, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.3 }),
    lemon: new THREE.MeshStandardMaterial({ color: 0x15180a, emissive: 0xdfff3c, emissiveIntensity: 1.5, roughness: 0.3, metalness: 0.2 }),
  };
  const rb = (w: number, h: number, d: number, r = 0.02) => new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2, h / 2, d / 2));
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = m !== M.glass; return o; };
  const kid = (parent: THREE.Object3D, o: THREE.Object3D, x: number, y: number, z: number) => { o.position.set(x, y, z); parent.add(o); return o; };
  const screwG = new THREE.CylinderGeometry(0.014, 0.014, 0.012, 12), ledG = new THREE.SphereGeometry(0.014, 12, 8);
  const screws = (parent: THREE.Object3D, w: number, h: number, z: number) => { for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const sc = mesh(screwG, M.chrome); sc.rotation.x = Math.PI / 2; kid(parent, sc, sx * (w / 2 - 0.045), sy * (h / 2 - 0.045), z); } };
  const lines = (parent: THREE.Object3D, n: number, w: number, x: number, y: number, z: number, gap = 0.045, m: THREE.Material = M.chrome) => { for (let i = 0; i < n; i++) { const last = i === n - 1; kid(parent, mesh(rb(w * (last ? 0.6 : 1), 0.014, 0.008, 0.004), m), x - (last ? w * 0.2 : 0), y - i * gap, z); } };
  const leds = (parent: THREE.Object3D, n: number, x: number, y: number, z: number, dx = 0.045) => { for (let i = 0; i < n; i++) kid(parent, mesh(ledG, i === 0 ? M.lemon : M.chrome), x + i * dx, y, z); };
  const gearGeo = (R: number, teeth: number, depth: number) => { const s = new THREE.Shape(), n = teeth * 4;
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, r = i % 4 < 2 ? R * 1.14 : R * 0.9; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const hole = new THREE.Path(); hole.absarc(0, 0, R * 0.3, 0, Math.PI * 2, true); s.holes.push(hole);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, h = new THREE.Path(); h.absarc(Math.cos(a) * R * 0.6, Math.sin(a) * R * 0.6, R * 0.14, 0, Math.PI * 2, true); s.holes.push(h); }
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 24 }); g.translate(0, 0, -depth / 2); return g; };
  const heartGeo = () => { const s = new THREE.Shape(); s.moveTo(0, -0.16); s.bezierCurveTo(-0.28, 0.02, -0.16, 0.24, 0, 0.1); s.bezierCurveTo(0.16, 0.24, 0.28, 0.02, 0, -0.16);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 4, curveSegments: 24 }); g.translate(0, 0, -0.03); return g; };

  // ---------- the eight objects ----------
  const make = (slug: string): Built => {
    const group = new THREE.Group(), parts: Part[] = []; let tick: Built["tick"];
    const add = (o: THREE.Object3D, at: V3, off: V3 = [0, 0, 0], delay = 0, rot: V3 = [0, 0, 0], extra: Partial<Part> = {}) => { o.position.set(...at); group.add(o); const p = { o, home: new THREE.Vector3(...at), off: new THREE.Vector3(...off), rot: new THREE.Euler(...rot), delay, ...extra }; parts.push(p); return o; };
    const phone = (x: number) => { const bd = add(mesh(rb(0.74, 1.5, 0.08, 0.09), M.graphite), [x, 0, 0], [-0.8, 0, 0], 0, [0, -0.9, 0]); kid(bd, mesh(rb(0.014, 0.18, 0.03, 0.006), M.chrome), 0.374, 0.3, 0); kid(bd, mesh(rb(0.014, 0.09, 0.03, 0.006), M.chrome), -0.374, 0.4, 0); kid(bd, mesh(rb(0.014, 0.09, 0.03, 0.006), M.chrome), -0.374, 0.26, 0); kid(bd, mesh(rb(0.22, 0.012, 0.012, 0.005), M.chrome), 0, -0.68, 0.056); kid(bd, mesh(rb(0.12, 0.012, 0.03, 0.005), M.screen), 0, -0.752, 0); add(mesh(rb(0.66, 1.4, 0.02, 0.06), M.screen), [x, 0, 0.04], [-0.8, 0, 0.3], 0.08, [0, -0.9, 0]); add(mesh(rb(0.2, 0.03, 0.02, 0.01), M.graphite), [x, 0.64, 0.052], [0, 0.4, 0.2], 0.2); };

    if (slug === "websites") {
      const base = add(mesh(rb(1.76, 0.07, 1.14, 0.035), M.graphite), [0, -0.56, 0.3], [0, -0.7, 0.2], 0);
      for (const sx of [-1, 1]) { for (const sz of [-1, 1]) kid(base, mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 16), M.screen), sx * 0.74, -0.04, sz * 0.44); kid(base, mesh(rb(0.012, 0.022, 0.1, 0.004), M.screen), sx * 0.878, 0, -0.25); kid(base, mesh(rb(0.012, 0.022, 0.05, 0.004), M.screen), sx * 0.878, 0, -0.08); }
      kid(base, mesh(rb(1.5, 0.006, 0.006, 0.002), M.chrome), 0, 0.036, 0.52); leds(base, 3, 0.66, 0.036, 0.5);
      const hinge = mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 24), M.chrome); hinge.rotation.z = Math.PI / 2; add(hinge, [0, -0.515, -0.25], [0, 0.4, -0.6], 0.06);
      const keys = new THREE.InstancedMesh(rb(0.105, 0.022, 0.08, 0.01), M.chrome, 52), d = new THREE.Object3D(); keys.castShadow = true;
      for (let r = 0; r < 4; r++) for (let c = 0; c < 13; c++) { d.position.set(-0.75 + c * 0.125, 0, -0.16 + r * 0.105); d.updateMatrix(); keys.setMatrixAt(r * 13 + c, d.matrix); }
      add(keys, [0, -0.512, 0.2], [0, 0.6, 0], 0.25); add(mesh(rb(0.52, 0.012, 0.3, 0.02), M.screen), [0, -0.52, 0.66], [0, 0.4, 0.3], 0.3);
      { const lid = add(mesh(rb(1.76, 1.14, 0.05, 0.035), M.graphite), [0, 0.05, -0.27], [0, 0.5, -0.9], 0.08, [-0.9, 0, 0]); kid(lid, mesh(rb(1.76, 0.014, 0.056, 0.006), M.chrome), 0, 0.565, 0); kid(lid, mesh(new THREE.SphereGeometry(0.012, 12, 8), M.chrome), 0, 0.535, 0.03); } add(mesh(rb(1.62, 1.0, 0.02, 0.02), M.screen), [0, 0.05, -0.24], [0, 0.5, -0.5], 0.14, [-0.9, 0, 0]);
      { const bar = add(mesh(rb(1.46, 0.07, 0.02, 0.012), M.chrome), [0, 0.46, -0.215], [0, 0.2, 1.3], 0.34); for (let i = 0; i < 3; i++) kid(bar, mesh(ledG, i ? M.screen : M.lemon), -0.68 + i * 0.045, 0, 0.012); for (let i = 0; i < 3; i++) kid(bar, mesh(rb(0.12, 0.016, 0.008, 0.004), M.screen), 0.3 + i * 0.16, 0, 0.012);
        const pic = add(mesh(rb(0.78, 0.5, 0.03, 0.02), M.glass), [-0.34, 0.11, -0.2], [-0.7, 0.1, 1.5], 0.42, [0, 0.6, 0]); kid(pic, mesh(new THREE.TorusGeometry(0.05, 0.012, 10, 28), M.chrome), -0.24, 0.13, 0.02);
        for (const [hx, hy, hr] of [[0.08, -0.13, 0.2], [-0.14, -0.17, 0.14]]) { const hill = mesh(new THREE.ConeGeometry(hr, hr * 1.1, 4), M.chrome); hill.scale.z = 0.08; kid(pic, hill, hx, hy, 0.02); } }
      add(mesh(rb(0.5, 0.05, 0.02, 0.01), M.chrome), [0.44, 0.3, -0.215], [0.6, 0.2, 1.2], 0.5); add(mesh(rb(0.38, 0.05, 0.02, 0.01), M.chrome), [0.38, 0.2, -0.215], [0.6, 0.1, 1.3], 0.54);
      const btn = add(mesh(rb(0.44, 0.14, 0.05, 0.03), M.lemon), [0.41, 0.0, -0.195], [0.5, 0, 1.9], 0.72);
      for (let i = 0; i < 3; i++) { const tl = add(mesh(rb(0.44, 0.2, 0.02, 0.015), M.glass), [-0.5 + i * 0.5, -0.3, -0.21], [(i - 1) * 0.5, -0.3, 1.2 + i * 0.2], 0.56 + i * 0.05); lines(tl, 3, 0.3, 0, 0.045, 0.014); }
      { const cur = mesh(new THREE.ConeGeometry(0.04, 0.11, 3), M.chrome); cur.rotation.set(0, 0, 0.6); add(cur, [0.6, -0.1, -0.13], [0.9, -0.6, 1.4], 0.92); }
      tick = (t, k) => { btn.scale.setScalar(k * (1 + Math.sin(t * 2.4) * 0.04)); };
    } else if (slug === "search") {
      for (let i = 0; i < 4; i++) { const row = add(mesh(rb(1.6, 0.2, 0.05, 0.03), i === 0 ? M.glass : M.graphite), [0.12, 0.62 - i * 0.32, -0.5], [1.4, 0, -0.4], 0.05 + i * 0.07); kid(row, mesh(new THREE.SphereGeometry(0.05, 16, 12), i === 0 ? M.lemon : M.chrome), -0.64, 0, 0.03); lines(row, 2, 0.66, -0.16, 0.03, 0.03, 0.06); for (let j = 0; j < 5; j++) kid(row, mesh(ledG, i === 0 ? M.lemon : M.chrome), 0.48 + j * 0.05, 0, 0.03); if (i === 0) add(mesh(rb(0.04, 0.2, 0.07, 0.015), M.lemon), [-0.68, 0.62, -0.5], [1.4, 0, -0.4], 0.12); }
      { const rimO = add(mesh(new THREE.TorusGeometry(0.58, 0.07, 28, 96), M.chrome), [-0.15, 0.14, 0.15], [-0.6, 0.5, 1.4], 0.3, [0.8, 0.8, 0]); kid(rimO, mesh(new THREE.TorusGeometry(0.5, 0.012, 10, 96), M.graphite), 0, 0, 0.05); kid(rimO, mesh(new THREE.TorusGeometry(0.66, 0.008, 8, 96), M.graphite), 0, 0, 0); }
      const lens = mesh(new THREE.CylinderGeometry(0.53, 0.53, 0.035, 72), M.glass); lens.rotation.x = Math.PI / 2; add(lens, [-0.15, 0.14, 0.15], [-0.6, 0.5, 1.8], 0.38);
      const handle = new THREE.Group(), grip = mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.72, 40), M.graphite); grip.position.y = -0.36; handle.add(grip);
      for (let i = 0; i < 5; i++) { const r = mesh(new THREE.TorusGeometry(0.086, 0.012, 10, 40), M.chrome); r.rotation.x = Math.PI / 2; r.position.y = -0.16 - i * 0.1; handle.add(r); } { const cap = mesh(new THREE.SphereGeometry(0.092, 24, 16), M.chrome); cap.position.y = -0.74; handle.add(cap); const collar = mesh(new THREE.CylinderGeometry(0.1, 0.082, 0.1, 32), M.chrome); collar.position.y = -0.04; handle.add(collar); } handle.rotation.z = 0.75;
      add(handle, [0.28, -0.29, 0.15], [0.8, -0.8, 0.6], 0.46);
      const pin = new THREE.Group(), head = mesh(new THREE.SphereGeometry(0.17, 40, 28), M.lemon), tip = mesh(new THREE.ConeGeometry(0.135, 0.3, 40), M.lemon); tip.rotation.x = Math.PI; tip.position.y = -0.22; pin.add(head, tip);
      const dot = mesh(new THREE.SphereGeometry(0.06, 24, 16), M.screen); dot.position.z = 0.14; pin.add(dot); add(pin, [-0.15, 0.3, 0.16], [0, 1.6, 0], 0.72);
      tick = (t, k) => { pin.position.y += Math.abs(Math.sin(t * 1.6)) * 0.035 * k; };
    } else if (slug === "social") {
      phone(-0.62); { const post = add(mesh(rb(0.56, 0.56, 0.02, 0.03), M.glass), [-0.62, 0.22, 0.062], [-0.4, 0, 1.2], 0.28); kid(post, mesh(new THREE.TorusGeometry(0.06, 0.012, 10, 28), M.chrome), -0.15, 0.13, 0.014); for (const [hx, hy, hr] of [[0.06, -0.12, 0.17], [-0.12, -0.15, 0.12]]) { const hill = mesh(new THREE.ConeGeometry(hr, hr * 1.1, 4), M.chrome); hill.scale.z = 0.08; kid(post, hill, hx, hy, 0.014); } } add(mesh(rb(0.5, 0.045, 0.015, 0.01), M.chrome), [-0.65, -0.22, 0.058], [0, -0.3, 0.8], 0.34); add(mesh(rb(0.36, 0.045, 0.015, 0.01), M.chrome), [-0.72, -0.32, 0.058], [0, -0.3, 0.9], 0.38);
      const tiles: THREE.Object3D[] = []; for (let i = 0; i < 5; i++) { const a = i / 4, x = -0.05 + a * 1.05, y = -0.35 + Math.sin(a * Math.PI) * 0.75 - a * 0.1, z = 0.25 + Math.sin(a * 3) * 0.2; tiles.push(add(mesh(rb(0.34, 0.34, 0.045, 0.04), i === 4 ? M.lemon : M.glass), [x, y, z], [-0.6 - a, 0, 0], 0.4 + i * 0.09, [0, 0, 1.2])); tiles[i].rotation.set(0.1, -0.35 + a * 0.3, 0.12 - a * 0.2); const tm = i === 4 ? M.screen : M.chrome; kid(tiles[i], mesh(rb(0.24, 0.13, 0.01, 0.01), tm), 0, 0.06, 0.026); lines(tiles[i], 2, 0.22, 0, -0.06, 0.026, 0.04, tm); kid(tiles[i], mesh(ledG, i === 4 ? M.screen : M.lemon), 0.12, 0.135, 0.026); }
      const heart = add(mesh(heartGeo(), M.lemon), [0.98, 0.78, 0.35], [0.4, 0.8, 0.4], 0.86);
      tick = (t, k) => { tiles.forEach((o, i) => { o.position.y += Math.sin(t * 1.3 + i) * 0.025 * k; }); heart.scale.setScalar(k * (1 + Math.max(0, Math.sin(t * 3.2)) * 0.14)); };
    } else if (slug === "ads") {
      const disc = mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.05, 96), M.graphite); disc.rotation.x = Math.PI / 2; for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, tk = mesh(rb(i % 4 ? 0.04 : 0.08, 0.012, 0.012, 0.004), M.chrome); tk.rotation.y = -a; kid(disc, tk, Math.cos(a) * 0.9, 0.03, Math.sin(a) * 0.9); } add(disc, [0, 0.12, -0.06], [0, 0, -1.2], 0);
      [0.84, 0.57, 0.3].forEach((r, i) => add(mesh(new THREE.TorusGeometry(r, 0.05, 24, 96), M.chrome), [0, 0.12, 0], [0, 0, 1.2 + i * 0.5], 0.14 + i * 0.1, [0, 0, 1.5 * (i % 2 ? 1 : -1)]));
      const bull = add(mesh(new THREE.SphereGeometry(0.12, 40, 28), M.lemon), [0, 0.12, 0.02], [0, 0, 1.6], 0.46);
      add(mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.3, 32), M.graphite), [0, -0.96, -0.1], [0, -0.5, 0], 0.05); add(mesh(rb(0.8, 0.06, 0.46, 0.03), M.graphite), [0, -1.08, -0.1], [0, -0.5, 0], 0.02);
      const arrow = new THREE.Group(), shaft = mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.15, 20), M.chrome); shaft.position.y = 0.6; arrow.add(shaft);
      const head = mesh(new THREE.ConeGeometry(0.055, 0.2, 28), M.lemon); head.rotation.x = Math.PI; head.position.y = 0.08; arrow.add(head);
      for (let i = 0; i < 3; i++) { const f = mesh(rb(0.012, 0.26, 0.12, 0.005), M.lemon); f.position.y = 1.08; f.rotation.y = (i / 3) * Math.PI * 2; f.position.x = Math.sin(f.rotation.y) * 0.05; f.position.z = Math.cos(f.rotation.y) * 0.05; arrow.add(f); }
      arrow.rotation.set(1.0, 0, -0.55); add(arrow, [0, 0.12, 0.1], [1.7, 1.3, 3.2], 0.74);
      tick = (t, k) => { bull.scale.setScalar(k * (1 + Math.sin(t * 2.6) * 0.06)); arrow.rotation.z = -0.55 + Math.sin(t * 9) * 0.006 * k; };
    } else if (slug === "automation") {
      { const gb = add(mesh(rb(2.0, 0.07, 0.6, 0.03), M.graphite), [0, -1.02, 0], [0, -0.5, 0], 0); leds(gb, 5, -0.9, 0.04, 0.26, 0.06); kid(gb, mesh(rb(1.9, 0.008, 0.008, 0.003), M.chrome), 0, 0.038, 0.2); kid(gb, mesh(rb(1.9, 0.008, 0.008, 0.003), M.chrome), 0, 0.038, -0.2); screws(gb, 2.0, 0.6, 0); }
      const spec: [number, number, number, number, number][] = [[-0.56, -0.12, 0.46, 14, 0], [0.24, 0.37, 0.3, 9, 0.18], [0.73, -0.22, 0.25, 8, 0.36]], gears: THREE.Object3D[] = [];
      spec.forEach(([x, y, R, teeth, delay], i) => { add(mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.9 + y, 24), M.graphite), [x, (y - 1) / 2 - 0.05, -0.14], [0, -0.8, 0], 0.06 + delay);
        gears.push(add(mesh(gearGeo(R, teeth, 0.13), M.chrome), [x, y, 0], [0, 0.2, 1.6 + i * 0.4], 0.2 + delay, [0, 0, 2.5])); for (let j = 0; j < 6; j++) { const a = (j / 6) * Math.PI * 2, bt = mesh(new THREE.CylinderGeometry(R * 0.035, R * 0.035, 0.16, 10), M.graphite); bt.rotation.x = Math.PI / 2; kid(gears[i], bt, Math.cos(a) * R * 0.4, Math.sin(a) * R * 0.4, 0); } kid(gears[i], mesh(new THREE.TorusGeometry(R * 0.82, 0.008, 8, 64), M.graphite), 0, 0, 0.07);
        const hub = mesh(new THREE.CylinderGeometry(R * 0.24, R * 0.24, 0.17, 40), i === 0 ? M.lemon : M.graphite); hub.rotation.x = Math.PI / 2; add(hub, [x, y, 0.01], [0, 0, 2.2], 0.44 + delay); });
      tick = (t, k) => { const w = t * 0.7 * k; gears[0].rotation.z = w; gears[1].rotation.z = -w * (14 / 9) + 0.2; gears[2].rotation.z = w * (14 / 8) + 0.05; };
    } else if (slug === "ai-agents") {
      phone(-0.72); const ringer = add(mesh(new THREE.TorusGeometry(0.1, 0.024, 16, 48), M.lemon), [-0.72, -0.46, 0.06], [0, -0.4, 0.8], 0.3); add(mesh(rb(0.5, 0.05, 0.015, 0.01), M.chrome), [-0.72, 0.3, 0.058], [0, 0.3, 0.8], 0.26); add(mesh(rb(0.36, 0.05, 0.015, 0.01), M.chrome), [-0.72, 0.2, 0.058], [0, 0.3, 0.9], 0.3);
      const arcs: THREE.Object3D[] = []; for (let i = 0; i < 3; i++) { const a = mesh(new THREE.TorusGeometry(0.3 + i * 0.22, 0.03, 16, 64, 1.7), M.chrome); a.rotation.z = -0.85; arcs.push(add(a, [-0.36, 0.05, 0.08], [-0.5, 0, 0], 0.4 + i * 0.1)); }
      const bubble = new THREE.Group(), body = mesh(rb(0.66, 0.44, 0.12, 0.12), M.lemon), tail = mesh(new THREE.ConeGeometry(0.09, 0.2, 4), M.lemon); tail.position.set(-0.2, -0.28, 0); tail.rotation.z = 2.6; bubble.add(body, tail);
      for (let i = 0; i < 3; i++) { const d = mesh(new THREE.SphereGeometry(0.045, 20, 14), M.screen); d.position.set(-0.17 + i * 0.17, 0, 0.07); bubble.add(d); } add(bubble, [0.7, 0.44, 0.12], [0.8, 0.6, 0.6], 0.66);
      { const cal = add(mesh(rb(0.62, 0.54, 0.05, 0.04), M.glass), [0.74, -0.36, 0.06], [0.9, -0.5, 0.4], 0.72); kid(cal, mesh(rb(0.62, 0.07, 0.06, 0.02), M.chrome), 0, 0.235, 0); for (const sx of [-1, 1]) kid(cal, mesh(new THREE.TorusGeometry(0.03, 0.008, 8, 20), M.graphite), sx * 0.18, 0.28, 0); }
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) add(mesh(rb(0.14, 0.11, 0.03, 0.02), r === 1 && c === 2 ? M.lemon : M.chrome), [0.56 + c * 0.18, -0.22 - r * 0.14, 0.1], [0.9, -0.5, 0.9], 0.78 + (r * 3 + c) * 0.012);
      tick = (t, k) => { arcs.forEach((o, i) => { const s = 1 + Math.max(0, Math.sin(t * 3 - i * 0.9)) * 0.07; o.scale.setScalar(k * s); }); ringer.scale.setScalar(k * (1 + Math.sin(t * 6) * 0.08)); bubble.position.y += Math.sin(t * 1.4) * 0.02 * k; };
    } else if (slug === "custom-systems") {
      { const cb = add(mesh(rb(2.1, 0.07, 0.9, 0.03), M.graphite), [0, -0.72, 0], [0, -0.5, 0], 0); leds(cb, 6, -0.95, 0.04, 0.4, 0.06); kid(cb, mesh(rb(2.0, 0.008, 0.008, 0.003), M.chrome), 0, 0.038, 0.34); for (const sx of [-1, 1]) kid(cb, mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 16), M.screen), sx * 0.9, -0.05, 0); }
      const mats = [M.chrome, M.graphite, M.glass, M.graphite, M.chrome, M.graphite];
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) { const k = r * 3 + c, x = -0.6 + c * 0.6, y = 0.32 - r * 0.6, dir: V3 = [(c - 1) * 1.1, r ? -0.3 : 0.9, 0.5 + (k % 2) * 0.6], dl = 0.1 + k * 0.08;
        { const md = add(mesh(rb(0.54, 0.54, 0.54, 0.07), mats[k]), [x, y, 0], dir, dl, [0.8 * (k % 2 ? 1 : -1), 1.2, 0]); if (mats[k] !== M.glass) { screws(md, 0.54, 0.54, 0.272); leds(md, 2, -0.19, 0.215, 0.272); } kid(md, mesh(rb(0.5, 0.008, 0.008, 0.003), M.chrome), 0, -0.22, 0.272); }
        const face = (o: THREE.Object3D, dx = 0, dy = 0) => add(o, [x + dx, y + dy, 0.28], [dir[0], dir[1], dir[2] + 0.9], dl + 0.22);
        if (k === 0) face(mesh(new THREE.TorusGeometry(0.14, 0.028, 16, 48), M.graphite)); else if (k === 1) face(mesh(rb(0.32, 0.32, 0.03, 0.04), M.lemon));
        else if (k === 3) for (let i = 0; i < 3; i++) face(mesh(rb(0.07, 0.24, 0.04, 0.02), M.chrome), -0.13 + i * 0.13); else if (k === 4) { const l = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 48), M.screen); l.rotation.x = Math.PI / 2; face(l); }
        else if (k === 5) for (let i = 0; i < 3; i++) face(mesh(rb(0.32, 0.045, 0.04, 0.015), M.chrome), 0, 0.12 - i * 0.12);
        if (c < 2) { const j = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.07, 20), M.lemon); j.rotation.z = Math.PI / 2; add(j, [x + 0.3, y, 0], [0, 0, 1.4], 0.86); } }
      for (const x of [-0.6, 0, 0.6]) add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.07, 20), M.lemon), [x, 0.02, 0], [0, 0, 1.4], 0.9);
    } else {
      { const rbs = add(mesh(rb(2.1, 0.07, 0.8, 0.03), M.graphite), [0, -0.78, 0], [0, -0.5, 0], 0); for (let i = 0; i < 6; i++) kid(rbs, mesh(rb(0.16, 0.008, 0.012, 0.003), M.chrome), -0.78 + i * 0.31, 0.038, 0.3); leds(rbs, 4, 0.78, 0.04, 0.32, 0.06); kid(rbs, mesh(rb(2.0, 0.008, 0.008, 0.003), M.chrome), 0, 0.038, -0.3); }
      const hs = [0.34, 0.5, 0.44, 0.72, 0.94, 1.24], pts: THREE.Vector3[] = [];
      hs.forEach((h, i) => { const x = -0.78 + i * 0.31, g = rb(0.23, h, 0.23, 0.035); g.translate(0, h / 2, 0); add(mesh(g, M.glass), [x, -0.745, 0], [0, 0, 0], 0.12 + i * 0.09, [0, 0, 0], { grow: true });
        add(mesh(rb(0.25, 0.03, 0.25, 0.012), M.chrome), [x, -0.745 + h + 0.015, 0], [0, 0.9, 0], 0.3 + i * 0.09); pts.push(new THREE.Vector3(x, -0.745 + h + 0.16, 0.12)); });
      pts.push(new THREE.Vector3(1.0, 0.86, 0.12)); const curve = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.2), tube = mesh(new THREE.TubeGeometry(curve, 160, 0.024, 14), M.lemon);
      add(tube, [0, 0, 0], [0, 0, 0], 0.5, [0, 0, 0], { draw: tube.geometry.index!.count }); pts.slice(0, 6).forEach((p, i) => add(mesh(new THREE.SphereGeometry(0.05, 24, 16), M.lemon), [p.x, p.y, p.z], [0, 0.5, 0.5], 0.52 + i * 0.07));
      const tipDir = curve.getTangent(1), tip = mesh(new THREE.ConeGeometry(0.07, 0.18, 24), M.lemon); tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tipDir); add(tip, [1.02, 0.88, 0.12], [0.5, 0.5, 0], 0.94);
      for (let i = 0; i < 4; i++) add(mesh(rb(2.0, 0.006, 0.006, 0.002), M.graphite), [0, -0.5 + i * 0.4, -0.3], [0, 0, -0.8], 0.04 + i * 0.04);
    }
    return { group, parts, tick };
  };

  const rig = new THREE.Group(); scene.add(rig);
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: lite ? 2 : 4 });
  const composer = new EffectComposer(renderer, target), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.24, 0.4, 0.96);
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());

  const cache = new Map<string, Built>();
  const get = (slug: string) => { const k = NANO_SCENES.includes(slug) ? slug : "websites"; let b = cache.get(k); if (!b) { b = make(k); b.group.visible = false; rig.add(b.group); cache.set(k, b); } return b; };
  const pose = (b: Built, k: number, t: number) => {
    for (const p of b.parts) {
      const e0 = Math.min(1, Math.max(0, (k - p.delay * 0.62) / 0.38)), e = 1 - Math.pow(1 - e0, 3), back = e0 < 1 ? Math.sin(e0 * Math.PI) * 0.06 : 0;
      if (p.grow) { p.o.scale.set(1, Math.max(0.001, e), 1); p.o.position.copy(p.home); }
      else if (p.draw) (p.o as THREE.Mesh).geometry.setDrawRange(0, Math.floor((p.draw * e) / 3) * 3);
      else { p.o.position.copy(p.home).addScaledVector(p.off, 1 - e - back); if (p.rot.x || p.rot.y || p.rot.z) p.o.rotation.set(p.o.userData.rx + p.rot.x * (1 - e), p.o.userData.ry + p.rot.y * (1 - e), p.o.userData.rz + p.rot.z * (1 - e)); p.o.scale.setScalar(0.001 + e0 ** 0.5 * 0.999); }
    }
    b.tick?.(t, k);
  };
  const prime = (b: Built) => { for (const p of b.parts) if (p.o.userData.rx === undefined) { p.o.userData.rx = p.o.rotation.x; p.o.userData.ry = p.o.rotation.y; p.o.userData.rz = p.o.rotation.z; } };

  let cur: Built | null = null, next: Built | null = null, k = 0, spin = 0.5, speed = 1, last = 0, raf = 0, seen = true, tx = 0, ty = 0, lx = 0, ly = 0, current = "";
  const draw = (now: number) => {
    const still = quiet(), t = still ? 0 : now / 1000, dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    if (next) { k = Math.max(0, k - (dt * speed) / 0.5); if (k <= 0 || !cur) { if (cur) cur.group.visible = false; cur = next; next = null; cur.group.visible = true; k = 0; } }   // the old object comes apart
    else if (cur && k < 1) k = Math.min(1, k + (dt * speed) / 2.6);                                                                                                   // the new one assembles
    if (!still) spin += dt * 0.2 * speed; lx += (tx - lx) * 0.06; ly += (ty - ly) * 0.06;
    rig.rotation.set(still ? 0.04 : 0.04 + ly * 0.22, still ? 0.42 : Math.sin(spin) * 0.38 + 0.26 + lx * 0.5, 0);
    if (cur) pose(cur, still ? 1 : k, t);
    composer.render();
  };
  const frame = (now: number) => { raf = 0; draw(now); if (seen && !quiet() && !document.hidden) raf = requestAnimationFrame(frame); };
  const go = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const size = () => { const w = canvas.clientWidth || 640, h = canvas.clientHeight || 400; renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h; camera.position.z = w / h < 1.3 ? 6.4 : 5.2; camera.updateProjectionMatrix(); go(); };
  const ro = new ResizeObserver(size); ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) go(); }); io.observe(canvas);
  const onMove = (e: PointerEvent) => { if (e.pointerType === "touch") return; const r = canvas.getBoundingClientRect(); tx = (e.clientX - r.left) / r.width - 0.5; ty = (e.clientY - r.top) / r.height - 0.5; };
  addEventListener("pointermove", onMove, { passive: true }); document.addEventListener("visibilitychange", go);
  size();

  return {
    /** The current object comes apart and the one for this service assembles. */
    show(slug: string, instant = false) { if (slug === current) return; current = slug; const b = get(slug); prime(b); if (instant || quiet() || !cur) { if (cur) cur.group.visible = false; cur = b; next = null; cur.group.visible = true; k = instant || quiet() ? 1 : 0; } else next = b; go(); },
    /** Runs faster for a moment, for example while the page is being scrolled. */
    setSpeed(v: number) { speed = v; },
    /** A still of a finished object, drawn now from the 3D (for cards that are waiting their turn). */
    still(slug: string) { const b = get(slug); prime(b); const keep = cur, k0 = k, s0 = spin; if (keep) keep.group.visible = false; b.group.visible = true; cur = b; k = 1; spin = 0.3; pose(b, 1, 1.2); rig.rotation.set(0.04, 0.42, 0); composer.render(); const url = canvas.toDataURL("image/jpeg", 0.9); b.group.visible = false; cur = keep; if (keep) keep.group.visible = true; k = k0; spin = s0; return url; },
    /** Set how far the current assembly has got, 0 to 1 (used for checking). */
    progress(v: number) { k = v; next = null; draw(performance.now()); },
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); removeEventListener("pointermove", onMove); renderer.dispose(); },
  };
}
