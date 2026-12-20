// Page motion, in the reference's spirit: each block tips up out of the floor and zooms in as it arrives.
// Where one card is followed by another card, the first one holds still, sinks back and dims while the next
// slides over it, like a stack of pages being dealt. Everything is scrubbed to the scroll.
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
  // Stack: a card that is followed directly by another card holds and sinks as the next one covers it.
  if (innerWidth < 760) return;
  els.forEach((el) => {
    const next = el.nextElementSibling as HTMLElement | null;
    if (!next || !next.matches("section.card") || !el.matches("section.card") || el.hasAttribute("data-nostack")) return;
    const tall = () => el.offsetHeight > innerHeight;
    gsap.to(el, {
      "--sink": 1, ease: "none",
      scrollTrigger: { trigger: el, start: () => (tall() ? "bottom bottom" : "top top+=70"), endTrigger: next, end: "top top+=70", scrub: true, pin: true, pinSpacing: false, invalidateOnRefresh: true },
    });
  });
}
