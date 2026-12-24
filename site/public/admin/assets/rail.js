// Neboolyte admin: collapsible sidebar (icon rail). Loaded in <head> so the saved state applies before first paint.
(() => {
  const root = document.documentElement;
  try { if (localStorage.getItem("nb-admin-rail") === "1") root.classList.add("rail"); } catch {}
  addEventListener("DOMContentLoaded", () => {
    const btn = document.getElementById("rail-btn"), side = document.getElementById("side");
    if (!btn || !side) return;
    const sync = () => { const on = root.classList.contains("rail"); btn.setAttribute("aria-pressed", String(on)); btn.setAttribute("aria-label", on ? "Expand sidebar" : "Collapse sidebar"); };
    sync();
    btn.addEventListener("click", () => { const on = root.classList.toggle("rail"); try { localStorage.setItem("nb-admin-rail", on ? "1" : "0"); } catch {} sync(); });
    // Tooltips for the rail live outside the sidebar, which clips its children.
    const tip = document.createElement("div"); tip.className = "rail-tip"; tip.setAttribute("role", "tooltip"); document.body.appendChild(tip);
    side.addEventListener("mouseover", (e) => {
      const el = e.target.closest("[data-label]");
      if (!el || !root.classList.contains("rail")) { tip.classList.remove("show"); return; }
      const r = el.getBoundingClientRect(), s = side.getBoundingClientRect();
      tip.textContent = el.dataset.label; tip.style.left = s.right + 10 + "px"; tip.style.top = r.top + r.height / 2 - 13 + "px"; tip.classList.add("show");
    });
    side.addEventListener("mouseleave", () => tip.classList.remove("show"));
  });
})();
