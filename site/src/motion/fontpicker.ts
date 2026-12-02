// A try-it-on panel for fonts, shown only while developing (never in the built site).
// Click a name and the whole site switches to that font straight away, so the choice is made on real pages.
import "@fontsource-variable/sora"; import "@fontsource-variable/inter"; import "@fontsource-variable/plus-jakarta-sans"; import "@fontsource-variable/urbanist";
import "@fontsource-variable/dm-sans"; import "@fontsource-variable/figtree"; import "@fontsource-variable/onest"; import "@fontsource-variable/lexend";
import "@fontsource-variable/manrope"; import "@fontsource-variable/outfit"; import "@fontsource-variable/red-hat-display"; import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/space-grotesk"; import "@fontsource-variable/geist"; import "@fontsource-variable/archivo/wdth.css"; import "@fontsource-variable/syne";
import "@fontsource-variable/unbounded"; import "@fontsource-variable/oxanium"; import "@fontsource-variable/exo-2"; import "@fontsource-variable/big-shoulders-display";

// [name shown, heading font, reading font, heading weight, letter spacing]
const FONTS: [string, string, string, number, string][] = [
  ["Sora", "Sora Variable", "Inter Variable", 650, "-0.045em"],
  ["Plus Jakarta Sans", "Plus Jakarta Sans Variable", "Plus Jakarta Sans Variable", 700, "-0.04em"],
  ["Manrope", "Manrope Variable", "Manrope Variable", 750, "-0.045em"],
  ["Urbanist", "Urbanist Variable", "Inter Variable", 750, "-0.03em"],
  ["DM Sans", "DM Sans Variable", "DM Sans Variable", 700, "-0.045em"],
  ["Figtree", "Figtree Variable", "Figtree Variable", 750, "-0.035em"],
  ["Onest", "Onest Variable", "Onest Variable", 700, "-0.04em"],
  ["Lexend", "Lexend Variable", "Inter Variable", 650, "-0.05em"],
  ["Outfit", "Outfit Variable", "Outfit Variable", 650, "-0.03em"],
  ["Red Hat Display", "Red Hat Display Variable", "Inter Variable", 800, "-0.035em"],
  ["Bricolage Grotesque", "Bricolage Grotesque Variable", "Inter Variable", 700, "-0.04em"],
  ["Geist", "Geist Variable", "Geist Variable", 650, "-0.045em"],
  ["Inter", "Inter Variable", "Inter Variable", 750, "-0.05em"],
  ["Space Grotesk", "Space Grotesk Variable", "Inter Variable", 650, "-0.04em"],
  ["Archivo", "Archivo Variable", "Inter Variable", 800, "-0.035em"],
  ["Syne", "Syne Variable", "Inter Variable", 750, "-0.04em"],
  ["Unbounded", "Unbounded Variable", "Inter Variable", 700, "-0.05em"],
  ["Oxanium", "Oxanium Variable", "Inter Variable", 700, "-0.02em"],
  ["Exo 2", "Exo 2 Variable", "Inter Variable", 750, "-0.02em"],
  ["Big Shoulders", "Big Shoulders Display Variable", "Inter Variable", 800, "0"],
];

export function startFontPicker() {
  const root = document.documentElement, style = document.createElement("style"); document.head.append(style);
  const apply = (i: number) => { const [, head, body, w, track] = FONTS[i];
    root.style.setProperty("--f-display", `"${head}", sans-serif`); root.style.setProperty("--f-giant", `"${head}", sans-serif`); root.style.setProperty("--f-sans", `"${body}", sans-serif`);
    style.textContent = `h1,h2,h3,.display{font-weight:${w}!important;letter-spacing:${track}!important}.giant{letter-spacing:${track}!important}`;
    try { localStorage.setItem("nb-font", String(i)); } catch {}
    box.querySelectorAll("button[data-i]").forEach((b) => b.setAttribute("aria-pressed", String(Number((b as HTMLElement).dataset.i) === i))); label.textContent = FONTS[i][0]; };
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;left:14px;bottom:14px;z-index:95;width:214px;max-height:70vh;display:grid;grid-template-rows:auto 1fr;border-radius:14px;overflow:hidden;background:rgba(10,15,22,.94);box-shadow:0 0 0 1px rgba(255,255,255,.2),0 20px 50px rgba(0,0,0,.6);font:500 13px/1.2 system-ui,sans-serif;color:#EEF2F6";
  box.innerHTML = `<button type="button" id="nbf-top" style="all:unset;cursor:pointer;display:flex;justify-content:space-between;gap:10px;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.14)"><span>Try a font</span><b id="nbf-now" style="color:#DFFF3C;font-weight:600"></b></button><div id="nbf-list" style="overflow:auto;display:grid;padding:6px">${FONTS.map(([n, h], i) => `<button type="button" data-i="${i}" style="all:unset;cursor:pointer;padding:8px 8px;border-radius:8px;font:600 16px '${h}',sans-serif">${n}</button>`).join("")}</div>`;
  document.body.append(box);
  const label = box.querySelector("#nbf-now") as HTMLElement, list = box.querySelector("#nbf-list") as HTMLElement;
  const css = document.createElement("style"); css.textContent = "#nbf-list button[aria-pressed='true']{background:#DFFF3C;color:#0A0F16}#nbf-list button:hover{background:rgba(255,255,255,.1)}#nbf-list button[aria-pressed='true']:hover{background:#DFFF3C}"; document.head.append(css);
  box.querySelector("#nbf-top")!.addEventListener("click", () => { list.style.display = list.style.display === "none" ? "grid" : "none"; });
  list.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest("button[data-i]") as HTMLElement | null; if (b) apply(Number(b.dataset.i)); });
  let start = 0; try { start = Number(localStorage.getItem("nb-font") || 0); } catch {} apply(FONTS[start] ? start : 0);
}
