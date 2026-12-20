// Neboolyte admin: small enhancements. Every screen also works without this file.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // Two-step set-up: draw the QR code in the browser, so the secret never goes to an outside service.
  const qr = $("#qr");
  if (qr) {
    const s = document.createElement("script");
    s.src = "/admin/assets/qrcode.js";
    s.onload = () => {
      const q = window.qrcode(0, "M"); q.addData(qr.dataset.uri); q.make();
      const img = new Image(); img.src = q.createDataURL(6, 2); img.alt = ""; img.width = img.height = 220; qr.append(img);
    };
    document.head.append(s);
  }

  // Selects that save on change (the button stays for keyboard and no-JS use).
  $$("select[data-autosubmit]").forEach((sel) => {
    sel.addEventListener("change", () => sel.form.requestSubmit());
    const b = sel.form.querySelector("button"); if (b) b.classList.add("sr");
  });

  // Ask before anything destructive.
  $$("form[data-confirm]").forEach((f) => f.addEventListener("submit", (e) => { if (!confirm(f.dataset.confirm)) e.preventDefault(); }));

  // Copy-ready invite links.
  $$("input.copy").forEach((i) => i.addEventListener("focus", () => i.select()));

  // Command palette (Ctrl/Cmd K or /) and shortcuts (g then d/e/p/c, ? for the list).
  const pal = $("#palette"), keys = $("#keys"), pq = $("#palette-q");
  const open = () => { if (!pal) return; pal.showModal(); pq.value = ""; filter(); pq.focus(); };
  const filter = () => { const v = pq.value.toLowerCase(); $$("#palette-list li").forEach((li) => { li.hidden = v !== "" && !li.textContent.toLowerCase().includes(v); }); };
  pq?.addEventListener("input", filter);
  $("#palette-open")?.addEventListener("click", open);
  pal?.addEventListener("click", (e) => { if (e.target === pal) pal.close(); });
  let g = 0;
  addEventListener("keydown", (e) => {
    const t = e.target, typing = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); open(); return; }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "/") { e.preventDefault(); open(); }
    else if (e.key === "?") { keys?.showModal(); }
    else if (e.key === "g") { g = Date.now(); }
    else if (Date.now() - g < 1200) {
      const to = { d: "", e: "inbox", p: "pipeline", c: "chats" }[e.key];
      if (to !== undefined) location.href = "/admin/" + to;
      g = 0;
    }
  });
})();
