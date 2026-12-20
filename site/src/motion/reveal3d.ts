// Page motion, in the reference's spirit: each block tips up out of the floor and zooms in as it arrives.
// As it leaves the top of the screen it sinks back and dims, like a page being put down. Everything is scrubbed to the scroll.
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export function reveal3d(selector: string) {
  const root = document.documentElement;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || root.classList.contains("calm")) return;
  const els = gsap.utils.toArray<HTMLElement>(selector);
  els.forEach((el, i) => {
    el.classList.add("r3d");
    el.style.zIndex = String(10 + i);
    gsap.fromTo(el,
      { rotationX: 14, scale: 0.88, y: 80, transformPerspective: 1800, transformOrigin: "50% 0%" },
      { rotationX: 0, scale: 1, y: 0, ease: "power2.out",
        scrollTrigger: { trigger: el, start: "top 100%", end: "top 40%", scrub: 0.5 } });
  });
  // Leave: as a block scrolls off the top it sinks back, shrinks a little and dims, like a page being put down.
  els.forEach((el) => {
    gsap.to(el, { "--sink": 1, ease: "none", scrollTrigger: { trigger: el, start: "bottom 85%", end: "bottom 10%", scrub: true } });
  });
}
