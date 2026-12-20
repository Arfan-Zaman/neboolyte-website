// Every big block on every page tips up out of the floor and zooms in as it arrives,
// then sinks back and zooms out as it leaves. Scrubbed to the scroll, so it moves with the reader.
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export function reveal3d(selector: string) {
  const root = document.documentElement;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || root.classList.contains("calm")) return;
  const els = gsap.utils.toArray<HTMLElement>(selector);
  els.forEach((el) => {
    el.classList.add("r3d");
    gsap.fromTo(el,
      { rotationX: 16, scale: 0.86, y: 90, autoAlpha: 0.35, transformPerspective: 1600, transformOrigin: "50% 0%" },
      { rotationX: 0, scale: 1, y: 0, autoAlpha: 1, ease: "power2.out",
        scrollTrigger: { trigger: el, start: "top 100%", end: "top 45%", scrub: 0.6 } });
    // Zoom out as it leaves the top of the screen.
    gsap.to(el.querySelector(":scope > .r3d-inner") ?? el, {
      "--sink": 1, ease: "none",
      scrollTrigger: { trigger: el, start: "bottom 70%", end: "bottom 0%", scrub: 0.6 },
    });
  });
}
