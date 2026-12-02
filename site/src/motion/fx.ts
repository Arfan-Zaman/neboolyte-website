// Electricity for the whole site, drawn on one canvas above the page.
//  - The cursor is a black arrow that is always live: thin lemon arcs crackle off it, and a bolt trails it when it moves fast.
//  - Any button the visitor touches is electrified: branching arcs crawl along its edge and jump off it.
//    Pressing it discharges: a bright flash, long bolts outward and a spray of hot sparks that fall away.
//  - Panels lean toward the pointer and carry a light where it is.
// Arcs are real lightning shapes (midpoint-displaced, branching, re-struck many times a second), not decorations.
// Nothing runs for visitors who ask for reduced motion (system setting or the footer switch); they keep the normal cursor.

type Spark = { x: number; y: number; vx: number; vy: number; life: number; max: number };
type Arc = { pts: number[]; w: number; a: number };
type Live = { on: boolean; power: number; flash: number };

const HOT = "button, .btn, a.more, .chip, .opt, .pick a, [role='button']";
const TEXT = "input:not([type='radio']):not([type='checkbox']):not([type='range']), textarea";
const ARROW = [0, 0, 0, 17.5, 4.7, 13.4, 7.7, 20.4, 10.4, 19.2, 7.4, 12.5, 13.2, 12.5];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

// A lightning path from A to B: split each segment at its middle and knock the middle sideways, several times over.
function strike(x1: number, y1: number, x2: number, y2: number, rough: number, depth: number): number[] {
  let pts = [x1, y1, x2, y2];
  let amp = Math.hypot(x2 - x1, y2 - y1) * rough;
  for (let d = 0; d < depth; d++) {
    const next: number[] = [];
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const ax = pts[i], ay = pts[i + 1], bx = pts[i + 2], by = pts[i + 3], len = Math.hypot(bx - ax, by - ay) || 1, off = (Math.random() - 0.5) * amp;
      next.push(ax, ay, (ax + bx) / 2 - ((by - ay) / len) * off, (ay + by) / 2 + ((bx - ax) / len) * off);
    }
    next.push(pts[pts.length - 2], pts[pts.length - 1]); pts = next; amp *= 0.55;
  }
  return pts;
}

export function startFx() {
  const root = document.documentElement;
  const quiet = () => matchMedia("(prefers-reduced-motion: reduce)").matches || root.classList.contains("calm");
  const fine = matchMedia("(pointer: fine)").matches;

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:90;pointer-events:none";
  document.body.append(canvas);
  const ctx = canvas.getContext("2d")!;
  let W = 0, H = 0, dpr = 1;
  const size = () => { dpr = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; canvas.width = W * dpr; canvas.height = H * dpr; };
  size(); addEventListener("resize", size);

  const sparks: Spark[] = [], live = new Map<HTMLElement, Live>(), trail: number[] = [];
  let arcs: Arc[] = [], mx = -100, my = -100, seen = false, over: "hot" | "text" | "" = "", raf = 0, last = 0, nextStrike = 0, speed = 0;

  // A strike with one or two side branches, added to this instant's set of arcs.
  const add = (x1: number, y1: number, x2: number, y2: number, w: number, a: number, rough = 0.34, forks = 1) => {
    const pts = strike(x1, y1, x2, y2, rough, 4); arcs.push({ pts, w, a });
    for (let f = 0; f < forks; f++) {
      if (Math.random() < 0.3) continue;
      const i = 2 * Math.floor(rnd(2, pts.length / 2 - 2)), ang = Math.atan2(y2 - y1, x2 - x1) + rnd(0.4, 1) * (Math.random() < 0.5 ? -1 : 1), len = Math.hypot(x2 - x1, y2 - y1) * rnd(0.25, 0.5);
      arcs.push({ pts: strike(pts[i], pts[i + 1], pts[i] + Math.cos(ang) * len, pts[i + 1] + Math.sin(ang) * len, 0.4, 3), w: w * 0.6, a: a * 0.7 });
    }
  };

  const shower = (x: number, y: number, n: number, power: number) => {
    for (let i = 0; i < n && sparks.length < 160; i++) {
      const ang = rnd(0, Math.PI * 2), v = power * rnd(0.25, 1), max = rnd(260, 700);
      sparks.push({ x, y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v - power * 0.35, life: max, max });
    }
  };

  // The edge of a control as a closed list of points with outward normals. Follows the cut corners when the element has them.
  const edge = (el: HTMLElement) => {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el), cut = cs.clipPath !== "none" ? parseFloat(cs.getPropertyValue("--cut")) || 0 : 0;
    const x0 = r.left, y0 = r.top, x1 = r.right, y1 = r.bottom, c = Math.min(cut, r.width / 2, r.height / 2);
    let v: number[];
    if (c > 0) v = [x0 + c, y0, x1, y0, x1, y1 - c, x1 - c, y1, x0, y1, x0, y0 + c];
    else {
      const rad = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.width / 2, r.height / 2); v = [];
      for (const [cx, cy, a0] of [[x1 - rad, y0 + rad, -Math.PI / 2], [x1 - rad, y1 - rad, 0], [x0 + rad, y1 - rad, Math.PI / 2], [x0 + rad, y0 + rad, Math.PI]])
        for (let k = 0; k <= (rad > 1 ? 6 : 0); k++) { const a = a0 + (k / 6) * (Math.PI / 2); v.push(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); }
    }
    const out: number[] = [], step = 7;
    for (let i = 0; i < v.length; i += 2) {
      const ax = v[i], ay = v[i + 1], bx = v[(i + 2) % v.length], by = v[(i + 3) % v.length], len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(len / step));
      for (let k = 0; k < n; k++) out.push(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, (by - ay) / len, -(bx - ax) / len);
    }
    return { pts: out, n: out.length / 4, r };
  };

  // Re-strike everything. Runs about eighteen times a second, so arcs flicker the way real ones do.
  const restrike = () => {
    arcs = [];
    for (const [el, s] of live) {
      const strength = Math.min(1, s.power + s.flash); if (strength < 0.04) continue;
      const { pts, n, r } = edge(el); if (r.width < 2 || r.bottom < 0 || r.top > H) continue;
      // arcs that crawl along the edge
      for (let b = 0; b < 2 + Math.round(s.flash * 3); b++) {
        const from = Math.floor(Math.random() * n), len = Math.round(n * rnd(0.12, 0.3 + s.flash * 0.4)), path: number[] = []; let drift = 0;
        for (let k = 0; k <= len; k++) { const i = ((from + k) % n) * 4, ends = Math.min(1, k / 2, (len - k) / 2); drift = drift * 0.5 + rnd(-1, 1) * (3 + s.flash * 4); path.push(pts[i] + pts[i + 2] * (2 + drift * ends), pts[i + 1] + pts[i + 3] * (2 + drift * ends)); }
        arcs.push({ pts: path, w: 1, a: strength });
      }
      // arcs that jump off it
      for (let j = 0; j < 1 + Math.round(s.flash * 5); j++) {
        if (Math.random() > 0.45 + s.flash) continue;
        const i = Math.floor(Math.random() * n) * 4, reach = rnd(10, 22) + s.flash * rnd(20, 60), sway = rnd(-0.7, 0.7);
        const nx = pts[i + 2] * Math.cos(sway) - pts[i + 3] * Math.sin(sway), ny = pts[i + 2] * Math.sin(sway) + pts[i + 3] * Math.cos(sway);
        add(pts[i], pts[i + 1], pts[i] + nx * reach, pts[i + 1] + ny * reach, 0.9, strength * 0.9, 0.42, 1);
        if (Math.random() < 0.25) sparks.push({ x: pts[i] + nx * reach, y: pts[i + 1] + ny * reach, vx: nx * 0.12, vy: ny * 0.12, life: 240, max: 240 });
      }
    }
    if (fine && seen) {
      // the cursor is always live: short arcs off the arrow, sometimes a longer one
      const tx = mx + 3, ty = my + 6, count = over === "hot" ? 3 : 2;
      for (let j = 0; j < count; j++) {
        if (Math.random() < 0.3) continue;
        const ang = rnd(0, Math.PI * 2), reach = Math.random() < 0.14 ? rnd(34, 58) : rnd(11, 24);
        add(tx + Math.cos(ang) * 5, ty + Math.sin(ang) * 7, tx + Math.cos(ang) * reach, ty + Math.sin(ang) * reach, 0.85, 0.95, 0.5, 1);
      }
      // moving fast drags a bolt behind it
      if (speed > 0.5 && trail.length >= 6) {
        const path: number[] = [];
        for (let i = 0; i + 3 < trail.length; i += 2) { const seg = strike(trail[i], trail[i + 1], trail[i + 2], trail[i + 3], 0.3, 2); path.push(...seg.slice(i ? 2 : 0)); }
        arcs.push({ pts: path, w: 1, a: Math.min(1, speed) });
      }
    }
  };

  const frame = (now: number) => {
    raf = 0;
    const dt = Math.min(40, now - last || 16); last = now;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    if (quiet()) { sparks.length = 0; live.clear(); arcs = []; return; }

    for (const [el, s] of live) { s.power += ((s.on ? 1 : 0) - s.power) * (s.on ? 0.3 : 0.14); s.flash *= 0.88; if (!s.on && s.power < 0.03 && s.flash < 0.03) live.delete(el); }
    speed *= 0.9; if (trail.length > 2 && speed < 0.2) trail.splice(0, 2);
    if (now >= nextStrike) { restrike(); nextStrike = now + rnd(40, 75); }

    // Arcs: a wide faint halo, a tighter glow, then a hot near-white core. Added together like light.
    ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const [width, alpha, color] of [[7, 0.07, "#DFFF3C"], [3, 0.22, "#DFFF3C"], [1.15, 1, "#F6FFC4"]] as const) {
      ctx.strokeStyle = color;
      for (const arc of arcs) {
        ctx.globalAlpha = alpha * arc.a; ctx.lineWidth = width * arc.w; ctx.beginPath(); ctx.moveTo(arc.pts[0], arc.pts[1]);
        for (let i = 2; i < arc.pts.length; i += 2) ctx.lineTo(arc.pts[i], arc.pts[i + 1]);
        ctx.stroke();
      }
    }
    // Sparks: hot streaks that fly out, fall and die.
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i]; p.life -= dt; if (p.life <= 0) { sparks.splice(i, 1); continue; }
      p.vy += 0.0016 * dt; p.vx *= 0.99; p.x += p.vx * dt; p.y += p.vy * dt;
      const k = p.life / p.max; ctx.globalAlpha = Math.min(1, k * 2); ctx.strokeStyle = k > 0.55 ? "#F6FFC4" : "#DFFF3C"; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 26, p.y - p.vy * 26); ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;

    // The cursor: black, with a hairline lemon edge so it reads on the dark page.
    if (fine && seen) {
      ctx.fillStyle = "#05080C"; ctx.strokeStyle = "#DFFF3C"; ctx.lineWidth = 1.25; ctx.lineJoin = "miter";
      ctx.beginPath();
      if (over === "text") ctx.rect(mx - 1.5, my - 10, 3, 20);
      else { ctx.moveTo(mx + ARROW[0], my + ARROW[1]); for (let i = 2; i < ARROW.length; i += 2) ctx.lineTo(mx + ARROW[i], my + ARROW[i + 1]); ctx.closePath(); }
      ctx.fill(); ctx.stroke();
    }
    if ((fine && seen) || sparks.length || live.size) go();
  };
  const go = () => { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); };

  const sync = () => root.classList.toggle("fx-cursor", fine && !quiet());
  sync(); new MutationObserver(() => { sync(); go(); }).observe(root, { attributes: true, attributeFilter: ["class"] });
  document.addEventListener("visibilitychange", go);
  root.classList.add("fx");

  const hot = (t: EventTarget | null) => (t instanceof Element ? (t.closest(HOT) as HTMLElement | null) : null);
  const charge = (el: HTMLElement, on: boolean, flash = 0) => {
    let s = live.get(el); if (!s) { if (!on && !flash) return; s = { on: false, power: 0, flash: 0 }; live.set(el, s); }
    s.on = on; s.flash = Math.max(s.flash, flash); nextStrike = 0;
  };
  let lastHot: HTMLElement | null = null, lastMove = 0;

  addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch" || quiet()) return;
    const now = performance.now(), d = seen ? Math.hypot(e.clientX - mx, e.clientY - my) : 0;
    speed = Math.min(2, speed + d / Math.max(8, now - lastMove) / 6); lastMove = now;
    mx = e.clientX; my = e.clientY; seen = true;
    trail.push(mx + 3, my + 6); if (trail.length > 12) trail.splice(0, 2);
    const h = hot(e.target); over = h ? "hot" : e.target instanceof Element && e.target.closest(TEXT) ? "text" : "";
    if (h !== lastHot) { if (lastHot) charge(lastHot, false); if (h) charge(h, true, 0.4); lastHot = h; }
    go();
  }, { passive: true });
  document.addEventListener("pointerleave", () => { seen = false; trail.length = 0; if (lastHot) charge(lastHot, false); lastHot = null; go(); });
  addEventListener("pointerdown", (e) => {
    if (quiet()) return;
    const h = hot(e.target);
    if (h) { charge(h, e.pointerType !== "touch" && h === lastHot, 1); shower(e.clientX, e.clientY, 22, 0.75); }
    else { shower(e.clientX, e.clientY, 8, 0.45); for (let j = 0; j < 3; j++) { const a = rnd(0, 6.283), r = rnd(26, 60); add(e.clientX, e.clientY, e.clientX + Math.cos(a) * r, e.clientY + Math.sin(a) * r, 1, 1, 0.45, 2); } nextStrike = performance.now() + 70; }
    go();
  }, { passive: true });

  // Panels lean toward the pointer and carry a light where it is.
  if (fine) document.querySelectorAll<HTMLElement>(".panel").forEach((p) => {
    p.addEventListener("pointermove", (e) => {
      const r = p.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      p.style.setProperty("--mx", `${e.clientX - r.left}px`); p.style.setProperty("--my", `${e.clientY - r.top}px`);
      p.style.setProperty("--rx", `${(-y * 5).toFixed(2)}deg`); p.style.setProperty("--ry", `${(x * 6).toFixed(2)}deg`);
    });
    p.addEventListener("pointerleave", () => { p.style.setProperty("--rx", "0deg"); p.style.setProperty("--ry", "0deg"); });
  });
}
