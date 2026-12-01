// The scroll story engine. Each .scene is taller than the screen with a pinned stage; scrolling through it
// scrubs that scene's film and moves its content in and out. One thread down the page tracks all five.

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export function startStory() {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scenes = [...document.querySelectorAll<HTMLElement>(".scene")].map((el) => ({
    el,
    video: el.querySelector<HTMLVideoElement>("video")!,
    parts: [...el.querySelectorAll<HTMLElement>("[data-in]")].map((p) => {
      const [a, b] = p.dataset.in!.split(",").map(Number);
      return { p, a, b: Number.isFinite(b) ? b : 2 };
    }),
    steps: [...el.querySelectorAll<HTMLElement>("[data-at]")].map((p) => ({ p, at: Number(p.dataset.at) })),
    time: 0, progress: 0,
  }));
  const nodes = [...document.querySelectorAll<HTMLElement>(".thread [data-node]")];
  const fill = document.querySelector<HTMLElement>(".thread .fill");
  const bead = document.querySelector<HTMLElement>(".thread .bead");
  if (still) { document.documentElement.classList.add("still"); return; }
  document.documentElement.classList.add("story");

  // Some browsers will not seek a video that has never played; a muted play-then-pause unlocks it.
  for (const s of scenes) {
    s.video.pause();
    s.video.addEventListener("loadedmetadata", () => { s.video.currentTime = 0.001; }, { once: true });
  }

  let ticking = false;
  function measure() {
    const vh = innerHeight;
    let active = 0, journey = 0;
    scenes.forEach((s, i) => {
      const r = s.el.getBoundingClientRect();
      const total = Math.max(1, r.height - vh);
      s.progress = clamp(-r.top / total);
      if (r.top <= vh * 0.5) active = i;
      s.el.style.setProperty("--p", s.progress.toFixed(4));
      for (const { p, a, b } of s.parts) {
        const edge = 0.05;
        const vis = clamp((s.progress - a) / edge + (a <= 0 ? 1 : 0)) * clamp((b - s.progress) / edge);
        p.style.opacity = vis.toFixed(3);
        p.style.transform = `translateY(${((1 - vis) * (s.progress < a + edge ? 22 : -22)).toFixed(1)}px)`;
        p.style.pointerEvents = vis > 0.6 ? "" : "none";
        p.toggleAttribute("inert", vis < 0.05);
      }
      for (const { p, at } of s.steps) p.classList.toggle("on", s.progress >= at);
      // Only load and decode films near the screen.
      if (r.top < vh * 2 && r.bottom > -vh && s.video.preload !== "auto") s.video.preload = "auto";
    });
    journey = (active + scenes[active].progress) / scenes.length;
    nodes.forEach((n, i) => n.classList.toggle("on", i <= active));
    if (fill) fill.style.transform = `scaleY(${journey.toFixed(4)})`;
    if (bead) bead.style.top = `${(journey * 100).toFixed(2)}%`;
  }

  function frame() {
    ticking = false;
    let moving = false;
    for (const s of scenes) {
      const d = s.video.duration;
      if (!d || s.video.readyState < 2) continue;
      const target = s.progress * (d - 0.06);
      s.time += (target - s.time) * 0.16;          // ease toward the scroll position so scrubbing feels smooth
      if (Math.abs(target - s.time) > 0.004) moving = true;
      // Never interrupt a seek that is still decoding, or a heavy film never catches up.
      if (s.video.seeking) { moving = true; continue; }
      if (Math.abs(s.video.currentTime - s.time) > 0.012) s.video.currentTime = s.time;
    }
    if (moving) schedule();
  }
  function schedule() { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
  function onScroll() { measure(); schedule(); }

  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", onScroll);
  for (const s of scenes) s.video.addEventListener("loadeddata", onScroll);
  onScroll();
}
