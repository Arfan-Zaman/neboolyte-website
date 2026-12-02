// Touch response for the whole site, drawn on one light canvas above the page.
//  - The cursor is a small lemon point that leaves fine sparks as it moves.
//  - Any button the visitor touches is electrified: thin lemon arcs run around its edge while the pointer is on it,
//    and pressing it throws a brighter flash and a few sparks.
//  - Panels lean toward the pointer and carry a soft light where it is.
// Nothing runs for visitors who ask for reduced motion (system setting or the footer switch); they keep the normal cursor.

type Spark = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; spin: number };
type Live = { el: HTMLElement; on: boolean; power: number; flash: number; seed: number };

const HOT = "button, .btn, a.more, .chip, .opt, .pick a, [role='button']";
const TEXT = "input:not([type='radio']):not([type='checkbox']):not([type='range']), textarea";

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

  const sparks: Spark[] = [], live = new Map<HTMLElement, Live>();
  let mx = -100, my = -100, px = -100, py = -100, seen = false, over: "hot" | "text" | "" = "", ringR = 0, raf = 0, last = 0;

  const emit = (x: number, y: number, n: number, speed: number) => {
    for (let i = 0; i < n && sparks.length < 140; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7), max = 380 + Math.random() * 520;
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.25, life: max, max, size: 2.2 + Math.random() * 4.2, spin: Math.random() * Math.PI });
    }
  };

  // Points around a button's rounded edge, a little outside it.
  const outline = (r: DOMRect, radius: number, n: number) => {
    const g = 2, x = r.left - g, y = r.top - g, w = r.width + g * 2, h = r.height + g * 2, rad = Math.min(radius + g, w / 2, h / 2);
    const straightW = w - 2 * rad, straightH = h - 2 * rad, arc = (Math.PI / 2) * rad, total = 2 * (straightW + straightH) + 4 * arc, pts: number[] = [];
    for (let i = 0; i < n; i++) {
      let d = (i / n) * total, qx = 0, qy = 0, nx = 0, ny = 0;
      const corner = (cx: number, cy: number, a0: number) => { const a = a0 + d / rad; nx = Math.cos(a); ny = Math.sin(a); qx = cx + nx * rad; qy = cy + ny * rad; };
      if (d < straightW) { qx = x + rad + d; qy = y; ny = -1; }
      else if ((d -= straightW) < arc) corner(x + w - rad, y + rad, -Math.PI / 2);
      else if ((d -= arc) < straightH) { qx = x + w; qy = y + rad + d; nx = 1; }
      else if ((d -= straightH) < arc) corner(x + w - rad, y + h - rad, 0);
      else if ((d -= arc) < straightW) { qx = x + w - rad - d; qy = y + h; ny = 1; }
      else if ((d -= straightW) < arc) corner(x + rad, y + h - rad, Math.PI / 2);
      else if ((d -= arc) < straightH) { qx = x; qy = y + h - rad - d; nx = -1; }
      else { d -= straightH; corner(x + rad, y + rad, Math.PI); }
      pts.push(qx, qy, nx, ny);
    }
    return pts;
  };

  const bolt = (pts: number[], n: number, from: number, len: number, amp: number, width: number, alpha: number, color: string) => {
    ctx.beginPath();
    for (let k = 0; k <= len; k++) {
      const i = ((from + k) % n) * 4, edge = Math.min(1, k / 3, (len - k) / 3), j = (Math.random() - 0.5) * 2 * amp * edge;
      const X = pts[i] + pts[i + 2] * j, Y = pts[i + 1] + pts[i + 3] * j;
      k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
    }
    ctx.lineWidth = width; ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.stroke();
  };

  const frame = (now: number) => {
    raf = 0;
    const dt = Math.min(40, now - last || 16); last = now;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    if (quiet()) { sparks.length = 0; live.clear(); return; }
    ctx.lineCap = "round"; ctx.lineJoin = "round";

    // Electrified buttons.
    for (const [el, s] of live) {
      s.power += ((s.on ? 1 : 0) - s.power) * (s.on ? 0.3 : 0.16); s.flash *= 0.86;
      if (!s.on && s.power < 0.03 && s.flash < 0.03) { live.delete(el); continue; }
      const r = el.getBoundingClientRect(); if (r.width < 2 || r.bottom < 0 || r.top > H) continue;
      const n = Math.max(40, Math.min(160, Math.round((r.width + r.height) / 3))), pts = outline(r, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, n);
      const t = now / 1000 + s.seed, strength = Math.min(1, s.power + s.flash);
      for (let b = 0; b < 3; b++) {
        const from = Math.floor(((t * (0.22 + b * 0.09) + b / 3) % 1) * n), len = Math.round(n * (0.2 + 0.12 * Math.sin(t * 3 + b * 2) + s.flash * 0.5));
        bolt(pts, n, from, len, 2.6 + s.flash * 4, 4.5, 0.16 * strength, "#DFFF3C");   // soft glow underneath
        bolt(pts, n, from, len, 2.6 + s.flash * 4, 1.1, 0.95 * strength, "#F6FFC4");   // the bright core
      }
      if (Math.random() < 0.1 * s.power + s.flash * 0.5) { const i = Math.floor(Math.random() * n) * 4; emit(pts[i], pts[i + 1], 1, 0.09); }
    }

    // Sparks: fine four-point glints that drift, twinkle and fade.
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i]; p.life -= dt; if (p.life <= 0) { sparks.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 0.00016 * dt; p.vx *= 0.985;
      const k = p.life / p.max, tw = 0.6 + 0.4 * Math.sin(now * 0.02 + p.spin * 9), r = p.size * (0.4 + 0.6 * k) * tw;
      ctx.globalAlpha = Math.min(1, k * 1.6); ctx.strokeStyle = k > 0.5 ? "#F6FFC4" : "#DFFF3C"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(p.x - r, p.y); ctx.lineTo(p.x + r, p.y); ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x, p.y + r); ctx.stroke();
    }

    // The cursor itself.
    if (fine && seen) {
      px += (mx - px) * 0.28; py += (my - py) * 0.28; ringR += ((over === "hot" ? 17 : 0) - ringR) * 0.2;
      if (over !== "hot") { ctx.globalAlpha = 0.14; ctx.fillStyle = "#DFFF3C"; ctx.beginPath(); ctx.arc(mx, my, 13, 0, 6.283); ctx.fill(); }
      ctx.globalAlpha = 1; ctx.fillStyle = "#DFFF3C";
      if (over === "text") ctx.fillRect(mx - 1, my - 10, 2, 20);
      else if (over === "hot") { ctx.fillStyle = "#0A0F16"; ctx.beginPath(); ctx.arc(mx, my, 3, 0, 6.283); ctx.fill(); }   // a dark point, so it shows on a lemon button without hiding its label
      else { ctx.beginPath(); ctx.arc(mx, my, 4, 0, 6.283); ctx.fill(); ctx.fillStyle = "#F6FFC4"; ctx.beginPath(); ctx.arc(mx - 1, my - 1, 1.5, 0, 6.283); ctx.fill(); }
      if (ringR > 0.5) { ctx.globalAlpha = 0.8; ctx.strokeStyle = "#DFFF3C"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(px, py, ringR, 0, 6.283); ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
    if (sparks.length || live.size || Math.abs(mx - px) + Math.abs(my - py) > 0.3 || Math.abs((over === "hot" ? 17 : 0) - ringR) > 0.4) go();
  };
  const go = () => { if (!raf) raf = requestAnimationFrame(frame); };

  const sync = () => root.classList.toggle("fx-cursor", fine && !quiet());
  sync(); new MutationObserver(() => { sync(); go(); }).observe(root, { attributes: true, attributeFilter: ["class"] });
  root.classList.add("fx");

  const hot = (t: EventTarget | null) => (t instanceof Element ? (t.closest(HOT) as HTMLElement | null) : null);
  const charge = (el: HTMLElement, on: boolean, flash = 0) => {
    let s = live.get(el); if (!s) { if (!on && !flash) return; s = { el, on: false, power: 0, flash: 0, seed: Math.random() * 10 }; live.set(el, s); }
    s.on = on; s.flash = Math.max(s.flash, flash);
  };
  let lastHot: HTMLElement | null = null, travelled = 0;

  addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch" || quiet()) return;
    const d = seen ? Math.hypot(e.clientX - mx, e.clientY - my) : 0;
    mx = e.clientX; my = e.clientY; if (!seen) { px = mx; py = my; seen = true; }
    travelled += d; while (travelled > 16) { travelled -= 16; emit(mx + (Math.random() - 0.5) * 8, my + (Math.random() - 0.5) * 8, 1, 0.045); }
    const h = hot(e.target); over = h ? "hot" : e.target instanceof Element && e.target.closest(TEXT) ? "text" : "";
    if (h !== lastHot) { if (lastHot) charge(lastHot, false); if (h) charge(h, true, 0.35); lastHot = h; }
    go();
  }, { passive: true });
  document.addEventListener("pointerleave", () => { seen = false; if (lastHot) charge(lastHot, false); lastHot = null; go(); });
  addEventListener("pointerdown", (e) => {
    if (quiet()) return;
    const h = hot(e.target);
    if (h) { charge(h, e.pointerType !== "touch" && h === lastHot, 1); emit(e.clientX, e.clientY, 12, 0.3); }
    else emit(e.clientX, e.clientY, 6, 0.16);
    go();
  }, { passive: true });
  addEventListener("scroll", () => { if (live.size) go(); }, { passive: true });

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
