// Behaviour for the service demos. Each function takes its demo element and wires it up.
// Every figure these demos show is sample data.

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, still() ? 0 : ms));

function count(el: HTMLElement, to: number, ms = 900) {
  if (still()) { el.textContent = String(to); return; }
  const from = Number(el.textContent) || 0, t0 = performance.now();
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
    el.textContent = String(Math.round(from + (to - from) * e));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Run a demo's opening move the first time it scrolls into view.
function onSeen(el: HTMLElement, fn: () => void) {
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); fn(); } }, { threshold: 0.35 });
  io.observe(el);
}

const DEMOS: Record<string, (el: HTMLElement) => void> = {
  websites(el) {
    const box = el.querySelector<HTMLElement>(".d-web")!, num = el.querySelector<HTMLElement>("[data-num]")!;
    const play = () => { box.classList.remove("built"); num.textContent = "0"; void box.offsetWidth; box.classList.add("built"); setTimeout(() => count(num, 96, 1100), 300); };
    el.querySelector("[data-act]")!.addEventListener("click", play);
    onSeen(el, play);
  },

  search(el) {
    const list = el.querySelector<HTMLElement>(".results")!, you = list.querySelector<HTMLElement>(".you")!;
    const state = el.querySelector<HTMLElement>("[data-state]")!, boxes = [...el.querySelectorAll<HTMLInputElement>("input")];
    const labels = ["Listing incomplete", "Getting there", "Nearly complete", "Complete listing"];
    function place() {
      const done = boxes.filter((b) => b.checked).length;
      const before = new Map([...list.children].map((c) => [c, c.getBoundingClientRect().top]));
      const others = [...list.children].filter((c) => c !== you);
      list.replaceChildren(...others.slice(0, 3 - done), you, ...others.slice(3 - done));
      state.textContent = labels[done];
      if (!still()) for (const c of list.children) {
        const dy = before.get(c)! - c.getBoundingClientRect().top;
        if (dy) c.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(0.2,0.8,0.2,1)" });
      }
    }
    boxes.forEach((b) => b.addEventListener("change", place));
  },

  social(el) {
    const cells = [...el.querySelectorAll<HTMLElement>(".cal i")], num = el.querySelector<HTMLElement>("[data-num]")!;
    const plan = [0, 2, 4, 5], videos = new Set([4, 12, 18, 26]);       // Mon, Wed, Fri, Sat each week
    let running = false;
    async function play() {
      if (running) return; running = true;
      cells.forEach((c) => (c.className = "")); num.textContent = "0";
      let n = 0;
      for (let w = 0; w < 4; w++) for (const d of plan) {
        const i = w * 7 + d; cells[i].classList.add("post"); if (videos.has(i)) cells[i].classList.add("video");
        num.textContent = String(++n); await wait(70);
      }
      running = false;
    }
    el.querySelector("[data-act]")!.addEventListener("click", play);
    onSeen(el, play);
  },

  ads(el) {
    const range = el.querySelector<HTMLInputElement>("input")!;
    const q = (s: string) => el.querySelector<HTMLElement>(s)!;
    function draw() {
      const b = Number(range.value), a = 100 - b;                       // budget share, per cent
      const ea = Math.round(a * 0.4), eb = Math.round(b * 0.9);        // sample rates: 4 and 9 enquiries per $100
      q("[data-a]").style.width = `${a}%`; q("[data-b]").style.width = `${b}%`;
      q("[data-an]").textContent = `$${a * 10} · ${ea} enquiries`; q("[data-bn]").textContent = `$${b * 10} · ${eb} enquiries`;
      q("[data-total]").textContent = String(ea + eb);
    }
    range.addEventListener("input", draw); draw();
  },

  automation(el) {
    const nodes = [...el.querySelectorAll<HTMLElement>(".node")], wires = [...el.querySelectorAll<HTMLElement>(".wire")];
    const log = el.querySelector<HTMLElement>(".log")!;
    const lines = [["0:00", "Enquiry received from the website"], ["0:04", "Reply sent by text and email"], ["Day 2", "Review request sent after the job"]];
    let running = false;
    async function play() {
      if (running) return; running = true;
      nodes.forEach((n) => n.classList.remove("lit")); wires.forEach((w) => w.classList.remove("go")); log.replaceChildren();
      for (let i = 0; i < nodes.length; i++) {
        nodes[i].classList.add("lit");
        const li = document.createElement("li"), b = document.createElement("b");
        b.textContent = lines[i][0]; li.append(b, lines[i][1]); log.append(li);
        if (wires[i]) { void wires[i].offsetWidth; wires[i].classList.add("go"); await wait(760); }
      }
      running = false;
    }
    el.querySelector("[data-act]")!.addEventListener("click", play);
    onSeen(el, play);
  },

  "ai-agents"(el) {
    const box = el.querySelector<HTMLElement>(".d-agent")!, talk = el.querySelector<HTMLElement>(".talk")!, slot = el.querySelector<HTMLElement>("[data-slot]")!;
    const script: [string, string][] = [
      ["caller", "Hi, any chance of an appointment on Thursday?"],
      ["agent", "Yes. I have 10:30 am or 2:00 pm. Which suits you?"],
      ["caller", "2 pm, please."],
      ["agent", "Booked for Thursday at 2:00 pm. A text is on its way."],
    ];
    let running = false;
    async function play() {
      if (running) return; running = true;
      talk.replaceChildren(); slot.classList.remove("booked"); slot.querySelector("span")!.textContent = "Open";
      for (const [who, text] of script) {
        box.classList.toggle("speaking", who === "agent");
        const li = document.createElement("li"); li.className = who; li.textContent = text; talk.append(li);
        await wait(1250);
      }
      box.classList.remove("speaking"); slot.classList.add("booked"); slot.querySelector("span")!.textContent = "Booked by Yesko";
      running = false;
    }
    el.querySelector("[data-act]")!.addEventListener("click", play);
    onSeen(el, play);
  },

  "custom-systems"(el) {
    const picks = [...el.querySelectorAll<HTMLButtonElement>(".pick")], board = el.querySelector<HTMLElement>(".board")!, num = el.querySelector<HTMLElement>("[data-num]")!;
    function draw(added?: string) {
      const on = picks.filter((p) => p.getAttribute("aria-pressed") === "true").map((p) => p.dataset.mod!);
      for (const t of [...board.children] as HTMLElement[]) if (!on.includes(t.dataset.mod!)) t.remove();
      for (const m of on) if (![...board.children].some((t) => (t as HTMLElement).dataset.mod === m)) {
        const t = document.createElement("div"); t.className = "tile"; t.dataset.mod = m; t.textContent = m; board.append(t);
      }
      num.textContent = String(on.length);
    }
    picks.forEach((p) => p.addEventListener("click", () => { p.setAttribute("aria-pressed", String(p.getAttribute("aria-pressed") !== "true")); draw(); }));
    draw();
  },

  reporting(el) {
    const line = el.querySelector<SVGPathElement>(".line")!, ks = [...el.querySelectorAll<HTMLElement>("[data-k]")], tabs = [...el.querySelectorAll<HTMLButtonElement>("[data-period]")];
    const DATA: Record<string, { k: number[]; pts: number[] }> = {
      fortnight: { k: [42, 17, 6], pts: [88, 80, 84, 70, 66, 72, 58, 50, 54, 40, 36, 30, 34, 22] },
      quarter: { k: [268, 104, 31], pts: [96, 90, 92, 82, 78, 70, 74, 62, 55, 58, 46, 38, 30, 24] },
    };
    function show(period: string) {
      const d = DATA[period];
      tabs.forEach((t) => t.setAttribute("aria-pressed", String(t.dataset.period === period)));
      line.setAttribute("d", d.pts.map((y, i) => `${i ? "L" : "M"}${(i / (d.pts.length - 1)) * 400} ${y}`).join(""));
      line.classList.remove("draw"); void line.getBoundingClientRect(); line.classList.add("draw");
      ks.forEach((k, i) => { k.textContent = "0"; count(k, d.k[i]); });
    }
    tabs.forEach((t) => t.addEventListener("click", () => show(t.dataset.period!)));
    onSeen(el, () => show("fortnight"));
  },
};

export function initDemos() {
  document.querySelectorAll<HTMLElement>("[data-demo]").forEach((el) => {
    if (el.dataset.ready) return;
    el.dataset.ready = "1";
    DEMOS[el.dataset.demo!]?.(el);
  });
}
