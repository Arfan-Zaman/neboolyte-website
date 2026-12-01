// Touch response for the whole site: everything the visitor clicks answers with light and motion.
//  - a lemon shockwave ring wherever they click or tap
//  - panels tilt toward the pointer in 3D, dip when pressed, and a scan of light sweeps across on click
//  - main buttons pull gently toward the pointer and throw sparks when pressed
// All of it is switched off for visitors who ask for reduced motion.

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fine = matchMedia("(pointer: fine)").matches;

function ring(x: number, y: number, big = false) {
  const r = document.createElement("i");
  r.className = "fx-ring" + (big ? " big" : "");
  r.style.left = `${x}px`; r.style.top = `${y}px`;
  document.body.append(r);
  r.addEventListener("animationend", () => r.remove(), { once: true });
}

function sparks(x: number, y: number, n = 10) {
  for (let i = 0; i < n; i++) {
    const s = document.createElement("i");
    s.className = "fx-spark";
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.5, d = 34 + Math.random() * 46;
    s.style.left = `${x}px`; s.style.top = `${y}px`;
    s.style.setProperty("--dx", `${Math.cos(a) * d}px`); s.style.setProperty("--dy", `${Math.sin(a) * d}px`);
    document.body.append(s);
    s.addEventListener("animationend", () => s.remove(), { once: true });
  }
}

export function startFx() {
  if (still) return;
  document.documentElement.classList.add("fx");

  // 1. Shockwave on every press. Bigger on the films, where there is room for it.
  addEventListener("pointerdown", (e) => {
    const t = e.target as HTMLElement;
    const onButton = t.closest(".btn");
    ring(e.clientX, e.clientY, !!t.closest(".scene") && !t.closest(".panel, .btn, .chip, a, button"));
    if (onButton) sparks(e.clientX, e.clientY);
  }, { passive: true });

  // 2. Panels: 3D tilt, pointer light, press dip and a scan of light on click.
  document.querySelectorAll<HTMLElement>(".panel").forEach((p) => {
    if (fine) {
      p.addEventListener("pointermove", (e) => {
        const r = p.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        p.style.setProperty("--mx", `${e.clientX - r.left}px`); p.style.setProperty("--my", `${e.clientY - r.top}px`);
        p.style.setProperty("--rx", `${(-y * 7).toFixed(2)}deg`); p.style.setProperty("--ry", `${(x * 9).toFixed(2)}deg`);
      });
      p.addEventListener("pointerleave", () => { p.style.setProperty("--rx", "0deg"); p.style.setProperty("--ry", "0deg"); });
    }
    p.addEventListener("pointerdown", () => p.classList.add("pressed"));
    for (const ev of ["pointerup", "pointerleave", "pointercancel"]) p.addEventListener(ev, () => p.classList.remove("pressed"));
    p.addEventListener("click", () => { p.classList.remove("scan"); void p.offsetWidth; p.classList.add("scan"); });
  });

  // 3. Main buttons lean toward the pointer.
  if (fine) document.querySelectorAll<HTMLElement>(".btn:not(.ghost)").forEach((b) => {
    b.addEventListener("pointermove", (e) => {
      const r = b.getBoundingClientRect();
      b.style.translate = `${((e.clientX - r.left) / r.width - 0.5) * 8}px ${((e.clientY - r.top) / r.height - 0.5) * 6}px`;
    });
    b.addEventListener("pointerleave", () => { b.style.translate = "0 0"; });
  });
}
