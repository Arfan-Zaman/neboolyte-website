// Neboolyte admin, Sales agent: grow message boxes, keyboard triage, copy, confirm, send run.
(function () {
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const grow = (t) => { t.style.height = "auto"; t.style.height = (t.scrollHeight + 4) + "px"; };
  const growAll = () => $$("textarea[data-grow]").forEach(grow);
  $$("textarea[data-grow]").forEach((t) => { grow(t); t.addEventListener("input", () => grow(t)); });
  // the text re-wraps once the web font arrives or the screen turns, so measure again then
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(growAll);
  window.addEventListener("load", growAll); window.addEventListener("resize", growAll);
  $$("[data-copy]").forEach((b) => b.addEventListener("click", () => {
    navigator.clipboard.writeText(b.getAttribute("data-copy")).then(() => { b.textContent = "Copied"; });
  }));
  $$("[data-confirm]").forEach((b) => b.addEventListener("click", (e) => { if (!confirm(b.getAttribute("data-confirm"))) e.preventDefault(); }));
  const all = document.getElementById("sa-all");
  if (all) all.addEventListener("change", () => $$('#sa-bulk input[name="ids[]"]').forEach((c) => { c.checked = all.checked; }));
  // Send run: the first tap uses the words as they stand in the box, then the lemon moves to the outcome button.
  const sr = document.getElementById("sa-sr");
  if (sr) $$("[data-go]", sr).forEach((a) => a.addEventListener("click", () => {
    const t = (sr.querySelector('textarea[name="body"]') || {}).value || "";
    const kind = a.getAttribute("data-go");
    if (kind === "wa") a.href = a.getAttribute("data-base") + "?text=" + encodeURIComponent(t);
    if (kind === "copy" && navigator.clipboard) navigator.clipboard.writeText(t).catch(() => {});
    sr.classList.add("went");
  }));
  const form = document.getElementById("sa-focus");
  if (!form) return;
  const items = $$(".sa-qi");
  const cur = items.findIndex((a) => a.getAttribute("aria-current") === "true");
  document.addEventListener("keydown", (e) => {
    const tag = (document.activeElement || {}).tagName;
    if (["TEXTAREA", "INPUT", "SELECT"].includes(tag) || e.metaKey || e.ctrlKey || e.altKey) return;
    const btn = form.querySelector('[data-key="' + e.key + '"]');
    if (btn) { e.preventDefault(); btn.click(); return; }
    if (e.key === "j" && items[cur + 1]) location.href = items[cur + 1].href;
    if (e.key === "k" && cur > 0) location.href = items[cur - 1].href;
  });
})();
