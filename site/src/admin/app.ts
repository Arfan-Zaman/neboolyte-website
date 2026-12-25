// Neboolyte admin app. Plain TypeScript, no framework: views are rendered from one store and re-rendered on change.
// Honesty rule (Arfan, 21 Dec 2026): every number here is computed from records the owner entered or from the
// repo's own data (offer, blog, LinkedIn plan). Nothing is seeded, sampled or estimated.

type Stage = "new" | "contacted" | "call" | "proposal" | "won" | "lost";
type Lead = { id: string; name: string; business: string; email?: string; phone?: string; country?: string; source?: string; interest?: string; value?: number; valueType?: "month" | "once"; stage: Stage; created: string; moved: string; nextDate?: string; nextText?: string; notes?: string };
type Client = { id: string; business: string; contact?: string; email?: string; country?: string; pkg: string; fee: number; start: string; status: "active" | "paused" | "ended"; ended?: string; notes?: string; deliverables: { t: string; done: boolean }[] };
type Invoice = { id: string; no: string; clientId: string; amount: number; issued: string; due: string; paid?: string; note?: string };
type Task = { id: string; title: string; owner?: string; due?: string; clientId?: string; done: boolean; created: string };
type Member = { id: string; name: string; role?: string; email?: string };
type Store = { v: 1; leads: Lead[]; clients: Client[]; invoices: Invoice[]; tasks: Task[]; team: Member[]; content: Record<string, string>; log: { at: string; msg: string }[]; settings: { aiEndpoint?: string; owner?: string };
  seo: { at?: string; pages: any[]; files?: { robots: boolean; sitemap: boolean }; psi: Record<string, any> }; keywords: { id: string; kw: string; page?: string; pos?: number; checked?: string; notes?: string }[] };

const seed = JSON.parse(document.getElementById("seed")!.textContent || "{}");
const KEY = "nb-admin-v1";
const STAGES: { id: Stage; name: string }[] = [
  { id: "new", name: "New" }, { id: "contacted", name: "Contacted" }, { id: "call", name: "Call booked" },
  { id: "proposal", name: "Proposal" }, { id: "won", name: "Won" }, { id: "lost", name: "Lost" },
];
const VIEWS = [
  { id: "today", name: "Today", key: "t" }, { id: "inbox", name: "Inbox", key: "i" }, { id: "pipeline", name: "Pipeline", key: "p" },
  { id: "clients", name: "Clients", key: "c" }, { id: "billing", name: "Billing", key: "b" }, { id: "content", name: "Content", key: "o" },
  { id: "seo", name: "SEO", key: "e" }, { id: "website", name: "Website", key: "w" }, { id: "tasks", name: "Tasks", key: "k" },
  { id: "settings", name: "Settings", key: "s" },
];
const COUNTRIES = ["United Arab Emirates", "Australia", "Bangladesh", "Saudi Arabia", "United Kingdom", "United States", "Germany", "Other"];
const SOURCES = ["Website /quote", "Neboolyte AI", "LinkedIn", "Referral", "Outreach", "Book a call", "Other"];
const PKGS = ["Starter", "Business", "Enterprise", "Custom"];

// 16px line icons, 1.5 stroke (drawn for this admin).
const ICONS: Record<string, string> = {
  today: '<rect x="2" y="2" width="5" height="5" rx="1.5"/><rect x="9" y="2" width="5" height="5" rx="1.5"/><rect x="2" y="9" width="5" height="5" rx="1.5"/><rect x="9" y="9" width="5" height="5" rx="1.5"/>',
  inbox: '<path d="M2 9.5 3.6 3.6A1.5 1.5 0 0 1 5 2.5h6a1.5 1.5 0 0 1 1.4 1.1L14 9.5V12a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 12Z"/><path d="M2 9.5h3.5l1 1.5h3l1-1.5H14"/>',
  pipeline: '<path d="M8 8c-1.6-2-2.8-3-4.2-3a3 3 0 0 0 0 6C5.2 11 6.4 10 8 8s2.8-3 4.2-3a3 3 0 0 1 0 6C10.8 11 9.6 10 8 8Z"/>',
  clients: '<circle cx="6" cy="5.5" r="2.5"/><path d="M1.8 13.5a4.2 4.2 0 0 1 8.4 0"/><path d="M10.5 3.2a2.5 2.5 0 0 1 0 4.6M12 9.6a4 4 0 0 1 2.2 3.9"/>',
  billing: '<rect x="1.8" y="3.5" width="12.4" height="9" rx="1.6"/><path d="M1.8 6.5h12.4M4.5 10h2.5"/>',
  content: '<rect x="2" y="2.5" width="12" height="11" rx="1.6"/><path d="M2 6h12M5.5 1.5v2M10.5 1.5v2M5 9h2M9 9h2M5 11.2h2"/>',
  seo: '<path d="M2 13.5h12"/><path d="M3.5 11 6.5 7.5 9 9.5 13 4.5"/><path d="M10.5 4.5H13V7"/>',
  website: '<circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2c1.7 1.8 2.5 3.8 2.5 6S9.7 12.2 8 14C6.3 12.2 5.5 10.2 5.5 8S6.3 3.8 8 2Z"/>',
  tasks: '<path d="M6.5 4h7M6.5 8h7M6.5 12h7"/><path d="m2 4 1 1 1.6-2M2 8l1 1 1.6-2M2 12l1 1 1.6-2"/>',
  settings: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v1.8M8 12.7v1.8M14.5 8h-1.8M3.3 8H1.5M12.6 3.4l-1.3 1.3M4.7 11.3l-1.3 1.3M12.6 12.6l-1.3-1.3M4.7 4.7 3.4 3.4"/>',
};

// ---------- store ----------
const empty = (): Store => ({ v: 1, leads: [], clients: [], invoices: [], tasks: [], team: [], content: {}, log: [], settings: {}, seo: { pages: [], psi: {} }, keywords: [] });
let S: Store = load();
function load(): Store { try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); return s && s.v === 1 ? { ...empty(), ...s, seo: { pages: [], psi: {}, ...(s.seo || {}) } } : empty(); } catch { return empty(); } }
function save(msg?: string) { if (msg) S.log.unshift({ at: new Date().toISOString(), msg }); S.log = S.log.slice(0, 200); localStorage.setItem(KEY, JSON.stringify(S)); render(); }
const uid = () => Math.random().toString(36).slice(2, 10);

// ---------- helpers ----------
const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
const $$ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll(s)) as T[];
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; // local date, not UTC
const today = () => iso(new Date());
const usd = (n?: number, compact = false) => n == null || isNaN(n) ? "—" : "US$" + (compact && Math.abs(n) >= 10000 ? (n / 1000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, "") + "k" : Math.round(n).toLocaleString("en-US"));
const day = (d?: string | null, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) => d ? new Date(d + "T00:00:00").toLocaleDateString("en-AU", opts) : "—";
const daysBetween = (a: string, b: string) => Math.round((new Date(b + "T00:00:00").getTime() - new Date(a + "T00:00:00").getTime()) / 86400000);
const hoursSince = (iso: string) => (Date.now() - new Date(iso).getTime()) / 3600000;
const addMonths = (d: string, m: number) => { const x = new Date(d + "T00:00:00"); x.setMonth(x.getMonth() + m); return iso(x); };
const clientName = (id?: string) => S.clients.find((c) => c.id === id)?.business ?? "—";
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

// ---------- derived numbers (all from records) ----------
const openLeads = () => S.leads.filter((l) => l.stage !== "won" && l.stage !== "lost");
const monthly = (l: Lead) => (l.valueType === "once" ? 0 : l.value || 0);
const mrr = () => S.clients.filter((c) => c.status === "active").reduce((a, c) => a + (c.fee || 0), 0);
const invStatus = (i: Invoice) => (i.paid ? "paid" : i.due < today() ? "overdue" : "due");
const outstanding = () => S.invoices.filter((i) => !i.paid).reduce((a, i) => a + i.amount, 0);
const overdue = () => S.invoices.filter((i) => invStatus(i) === "overdue");
const isStale = (l: Lead) => (l.stage === "new" && hoursSince(l.moved) > 48) || (!!l.nextDate && l.nextDate < today() && l.stage !== "won" && l.stage !== "lost");
const progress = (c: Client) => (c.deliverables.length ? c.deliverables.filter((d) => d.done).length / c.deliverables.length : null);
const schedule: any[] = seed.schedule || [];
const postStatus = (id: string) => S.content[id] || "planned";
const nextPost = () => schedule.filter((p) => p.date && p.date >= today() && postStatus(p.id) !== "published").sort((a, b) => (a.date < b.date ? -1 : 1))[0];

type Need = { sev: "hot" | "warn" | "info"; t: string; s: string; act: string; label: string; area: string };
function needs(): Need[] {
  const out: Need[] = [];
  for (const l of S.leads) {
    if (l.stage === "new" && hoursSince(l.moved) > 48) out.push({ sev: "hot", t: `Reply to ${l.name}`, s: `${l.business} · waiting ${Math.floor(hoursSince(l.moved) / 24)} days`, act: `lead:${l.id}`, label: "Open", area: "pipeline" });
    else if (l.nextDate && l.nextDate < today() && l.stage !== "won" && l.stage !== "lost") out.push({ sev: "warn", t: `Follow up ${l.name}`, s: `${l.nextText || "Next step"} · due ${day(l.nextDate)}`, act: `lead:${l.id}`, label: "Open", area: "pipeline" });
  }
  for (const i of overdue()) out.push({ sev: "warn", t: `Chase ${clientName(i.clientId)}`, s: `${i.no} · ${usd(i.amount)} · ${daysBetween(i.due, today())} days late`, act: `invoice:${i.id}`, label: "Chase", area: "billing" });
  for (const t of S.tasks) if (!t.done && t.due && t.due < today()) out.push({ sev: "warn", t: t.title, s: `Task · due ${day(t.due)}${t.owner ? " · " + t.owner : ""}`, act: `task:${t.id}`, label: "Open", area: "tasks" });
  for (const c of S.clients) {
    if (c.status !== "active") continue;
    const end = addMonths(c.start, 3);
    const left = daysBetween(today(), end);
    if (left >= 0 && left <= 14) out.push({ sev: "info", t: `Renewal talk · ${c.business}`, s: `Minimum term ends ${day(end)}`, act: `client:${c.id}`, label: "Open", area: "clients" });
  }
  const np = nextPost();
  if (np && daysBetween(today(), np.date) <= 7 && postStatus(np.id) === "planned") out.push({ sev: "info", t: `Schedule ${np.id} · ${np.title}`, s: `Field Notes No. ${np.no} · ${day(np.date, { weekday: "short", day: "numeric", month: "short" })}`, act: `post:${np.id}`, label: "Mark scheduled", area: "content" });
  if (inbox.unread > 0) out.push({ sev: "warn", t: `${plural(inbox.unread, "unread message")} in ${srv?.mailbox || "hello@neboolyte.com"}`, s: inbox.unreadLinkedIn ? `${inbox.unreadLinkedIn} from LinkedIn` : "Email and website forms", act: "view:inbox", label: "Open inbox", area: "inbox" });
  const rank = { hot: 0, warn: 1, info: 2 };
  out.sort((a, b) => rank[a.sev] - rank[b.sev]);
  // Lemon marks only the single most urgent item (Pierre's one accent you notice).
  out.forEach((n, i) => { if (i > 0 && n.sev === "hot") n.sev = "warn"; });
  return out;
}

// ---------- rendering ----------
const view = $("#view");
let route = "today";
let pipeFilter = "all";
let pipeQuery = "";
let taskFilter = "open";

function render() {
  const n = needs();
  // Counts beside each section, all from records; the single most urgent section gets the lemon dot.
  const counts: Record<string, number> = {
    inbox: inbox.unread, pipeline: S.leads.filter(isStale).length, billing: overdue().length,
    tasks: S.tasks.filter((t) => !t.done && t.due && t.due < today()).length,
    seo: S.seo.pages.filter((p: any) => p.score < 50).length,
  };
  const hotArea = n[0] && n[0].sev !== "info" ? n[0].area : "";
  const item = (v: (typeof VIEWS)[number]) => `<a href="#${v.id}" data-label="${v.name}" ${v.id === route ? 'aria-current="page"' : ""}><svg viewBox="0 0 16 16" aria-hidden="true">${ICONS[v.id]}</svg><span class="lbl">${v.name}</span>${counts[v.id] ? `<span class="badge${v.id === hotArea ? " hot" : ""}">${counts[v.id]}</span>` : ""}${v.id === hotArea ? '<i class="ping" aria-label="needs attention"></i>' : ""}</a>`;
  const groups: [string, string[]][] = [["Main", ["today", "inbox", "pipeline", "clients", "billing"]], ["Growth", ["content", "seo", "website", "tasks"]], ["System", ["settings"]]];
  $("#nav").innerHTML = groups.map(([g, ids]) => `<p class="side-label">${g}</p>${ids.map((id) => item(VIEWS.find((v) => v.id === id)!)).join("")}`).join("");
  const sub = document.getElementById("me-sub"); if (sub) sub.textContent = srv?.auth ? "Signed in · server" : "Owner";
  const fn: Record<string, () => string> = { today: vToday, inbox: vInbox, pipeline: vPipeline, clients: vClients, billing: vBilling, content: vContent, seo: vSeo, website: vWebsite, tasks: vTasks, settings: vSettings };
  view.innerHTML = (fn[route] || vToday)();
  after();
}

function headline(crumb: string, title: string, stats: string, chip = "") {
  return `<section class="headline"><div><p class="meta crumb">${crumb}</p><h1>${title}${chip}</h1></div><div class="stats">${stats}</div></section>`;
}
const stat = (label: string, value: string, sub = "", hot = false, tip = "") => `<div class="stat${hot ? " hot" : ""}" ${tip ? `data-tip="${esc(tip)}"` : ""}><span class="meta">${label}</span><strong>${value}</strong>${sub ? `<small>${sub}</small>` : ""}</div>`;
const emptyState = (big: string, p: string, btn: string) => `<div class="empty"><div class="big">${big}</div><p>${p}</p>${btn}</div>`;

// ----- Today -----
function vToday() {
  const n = needs();
  const open = openLeads();
  const np = nextPost();
  const now = new Date();
  const crumb = `${now.toLocaleDateString("en-AU", { weekday: "long" })} · ${now.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })} · <b>Neboolyte HQ</b>`;
  const urgent = n.filter((x) => x.sev !== "info");
  const chip = urgent.length ? `<span class="chip"><i style="background:${n[0].sev === "hot" ? "var(--lemon)" : "var(--warn)"}"></i>${plural(urgent.length, "thing")} need${urgent.length === 1 ? "s" : ""} you</span>` : `<span class="chip"><i></i>All clear</span>`;
  const stats = [
    stat("Pipeline", open.length ? usd(open.reduce((a, l) => a + monthly(l), 0), true) : "—", open.length ? "/mo open" : "", false, "Monthly value of open leads, from what you entered"),
    stat("MRR", S.clients.some((c) => c.status === "active") ? usd(mrr(), true) : "—", "", false, "Active clients × monthly fee"),
    stat("Outstanding", S.invoices.length ? usd(outstanding(), true) : "—", overdue().length ? `${overdue().length} late` : "", false),
    stat("Next post", np ? day(np.date) : "—", np ? np.id : "", false, np ? `${np.title} (content/plan.md)` : "No upcoming post in content/plan.md"),
  ].join("");

  const list = n.length
    ? `<ul class="needs">${n.slice(0, 8).map((x) => `<li><span class="sev ${x.sev}"></span><div style="min-width:0"><div class="t">${esc(x.t)}</div><div class="s">${esc(x.s)}</div></div><button class="btn sm ${x.sev === "hot" ? "primary" : ""}" data-act="${x.act}">${x.label}</button></li>`).join("")}</ul>`
    : emptyState("Nothing needs you", "Stale leads, late invoices, overdue tasks, renewals and posts to schedule show up here with their action.", `<button class="btn primary" data-new="lead">New lead</button>`);

  const upcoming = schedule.filter((p) => p.date && p.date >= today()).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 4);
  const delivery = S.clients.filter((c) => c.status === "active");

  return `<section class="cover"><div><p class="meta crumb">${crumb}</p><h1>Today${chip}</h1></div><div class="stats">${stats}</div></section>
  <div class="grid g-hero">
    <section class="panel loop-panel">
      <div class="panel-head"><h2>Growth loop</h2></div>
      ${loopSVG()}
    </section>
    <section class="panel"><div class="panel-head"><h2>Needs you</h2><span class="meta">${n.length ? plural(n.length, "item") : "0 items"}</span></div>${list}</section>
  </div>
  <div class="grid g-2 gap-top">
    <section class="panel"><div class="panel-head"><h2>Up next · LinkedIn</h2><a class="btn sm ghost" href="#content">All posts →</a></div>
      ${upcoming.length ? `<div class="timeline">${upcoming.map((p) => postRow(p, np && p.id === np.id)).join("")}</div>` : `<p class="muted">No dated posts ahead in content/plan.md.</p>`}
    </section>
    <section class="panel"><div class="panel-head"><h2>Delivery</h2><a class="btn sm ghost" href="#clients">Clients →</a></div>
      ${delivery.length ? `<div class="table-wrap"><table><tbody>${delivery.map((c) => { const p = progress(c); return `<tr data-open="client:${c.id}"><td><div>${esc(c.business)}</div><div class="share"><i style="width:${Math.round((p ?? 0) * 100)}%"></i></div></td><td class="muted">${esc(c.pkg)}</td><td class="n num">${p == null ? "—" : Math.round(p * 100) + "%"}</td></tr>`; }).join("")}</tbody></table></div>`
        : emptyState("No clients yet", "Add a client, or win a lead and convert it. Their package inclusions become a delivery checklist.", `<button class="btn indigo" data-new="client">New client</button>`)}
    </section>
  </div>
  <section class="panel gap-top"><div class="panel-head"><h2>Activity</h2><span class="meta">This browser</span></div>
    ${S.log.length ? `<div class="table-wrap"><table><tbody>${S.log.slice(0, 6).map((l) => `<tr style="cursor:default"><td class="muted num" style="width:140px">${new Date(l.at).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td><td>${esc(l.msg)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">Changes you make appear here.</p>`}
  </section>`;
}

// The hero object: the Neboolyte infinity loop, with pipeline stages as segments around it.
// Leads enter at the crossing, travel the loop, and come back to the crossing as Won.
function loopSVG() {
  const W = 800, H = 330, cx = 400, cy = 165, a = 360;
  const pt = (t: number) => { const s = Math.sin(t), c = Math.cos(t), d = 1 + s * s; return [cx + (a * c) / d, cy + (a * s * c) / d]; };
  const path = (t1: number, t2: number) => { const n = Math.max(12, Math.round((t2 - t1) * 60)); let d = ""; for (let i = 0; i <= n; i++) { const [x, y] = pt(t1 + ((t2 - t1) * i) / n); d += (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1); } return d; };
  // Four travelling stages, two per lobe, so no segment ever sits on the crossing. Won closes the loop at the centre.
  const stages = STAGES.filter((s) => s.id !== "lost" && s.id !== "won");
  const counts = stages.map((s) => S.leads.filter((l) => l.stage === s.id).length);
  const stale = stages.map((s) => S.leads.filter((l) => l.stage === s.id && isStale(l)).length);
  const weights = counts.map((c) => 1 + c);
  const gap = 0.09, edge = 0.16;
  const maxC = Math.max(1, ...counts);
  const litIdx = stale.some((x) => x > 0) ? stale.indexOf(Math.max(...stale)) : -1;
  const spans: [number, number][] = [];
  for (const [lo, i0] of [[Math.PI / 2, 0], [(3 * Math.PI) / 2, 2]] as [number, number][]) {
    const w0 = weights[i0], w1 = weights[i0 + 1];
    const usable = Math.PI - 2 * edge - gap;
    const a0 = lo + edge, m = a0 + (usable * w0) / (w0 + w1);
    spans[i0] = [a0, m]; spans[i0 + 1] = [m + gap, lo + Math.PI - edge];
  }
  const segs = stages.map((s, i) => {
    const [t1, t2] = spans[i];
    const [mx, my] = pt((t1 + t2) / 2);
    const lobe = mx > cx ? cx + a * 0.52 : cx - a * 0.52;
    let vx = mx - lobe, vy = my - cy; const m = Math.hypot(vx, vy) || 1; vx /= m; vy /= m;
    const lx = mx + vx * 40, ly = my + vy * 40;
    const shade = counts[i] === 0 ? "#252C78" : `color-mix(in srgb, #4650F5 ${Math.round(45 + (55 * counts[i]) / maxC)}%, #151B2C)`;
    const lit = i === litIdx;
    const value = S.leads.filter((l) => l.stage === s.id).reduce((a, l) => a + monthly(l), 0);
    const tip = `${s.name}|${counts[i]}|${value ? usd(value) + "/mo" : ""}${stale[i] ? ` · ${stale[i]} waiting` : ""}`;
    return `<path class="seg draw${lit ? " lit" : ""}" d="${path(t1, t2)}" stroke="${lit ? "var(--lemon)" : shade}" style="animation-delay:${i * 0.12}s" data-stage="${s.id}" data-tip-loop="${esc(tip)}" tabindex="0" role="button" aria-label="${s.name}: ${counts[i]}"></path>
      <text class="cnt${lit ? " lit" : ""}" x="${lx}" y="${ly + 2}" text-anchor="middle">${counts[i]}</text>
      <text class="tick" x="${lx}" y="${ly + 18}" text-anchor="middle">${s.name}</text>`;
  }).join("");
  const full = path(0, 2 * Math.PI);
  const won = S.leads.filter((l) => l.stage === "won").length, lost = S.leads.filter((l) => l.stage === "lost").length;
  const winBase = won + lost;
  const winRate = winBase >= 5 ? Math.round((won / winBase) * 100) + "%" : winBase ? `${won} of ${winBase}` : "—";
  return `<div class="loop-wrap"><svg class="loop" viewBox="0 -20 ${W} ${H + 40}" aria-label="Pipeline loop">
      <path class="rail" d="${full}"></path>${segs}
    </svg>
    <div class="loop-center" data-tip="Won|${won}|Leads close the loop here"><span class="meta">Won</span><strong class="num">${won}</strong></div></div>
    <div class="loop-legend"><span class="meta">Open <b>${openLeads().length}</b></span><span class="meta">Win rate <b>${winRate}</b></span><span class="meta">Lost <b>${lost}</b></span><span class="meta">Source <b>Your entries</b></span></div>`;
}

// ----- Pipeline -----
function vPipeline() {
  const open = openLeads();
  const q = pipeQuery.toLowerCase();
  const show = (l: Lead) => (pipeFilter === "all" || (l.interest || "").toLowerCase().includes(pipeFilter)) && (!q || `${l.name} ${l.business} ${l.country} ${l.source} ${l.interest}`.toLowerCase().includes(q));
  const stats = [
    stat("Open", String(open.length)),
    stat("Value", open.length ? usd(open.reduce((a, l) => a + monthly(l), 0), true) : "—", open.length ? "/mo" : ""),
    stat("Waiting", String(S.leads.filter(isStale).length), "", S.leads.some(isStale)),
  ].join("");
  const filters = ["all", "starter", "business", "enterprise"].map((f) => `<button data-pf="${f}" aria-pressed="${pipeFilter === f}">${f[0].toUpperCase() + f.slice(1)}</button>`).join("");
  const cols = STAGES.map((s) => {
    const items = S.leads.filter((l) => l.stage === s.id && show(l)).sort((a, b) => (a.moved < b.moved ? 1 : -1));
    const val = items.reduce((a, l) => a + monthly(l), 0);
    return `<div class="col" data-drop="${s.id}"><div class="col-head"><h3>${s.name}</h3><span class="meta">${items.length}${val ? " · " + usd(val, true) : ""}</span></div>
      ${items.length ? items.map(leadCard).join("") : `<div class="col-empty">${s.id === "new" && !S.leads.length ? "Add your first lead" : "Drop here"}</div>`}</div>`;
  }).join("");
  return `${headline("Sales · <b>Pipeline</b>", "Pipeline", stats)}
  <div class="row" style="margin-bottom:14px"><input class="input" style="max-width:280px" placeholder="Search leads" value="${esc(pipeQuery)}" data-q="pipe" /><div class="seg">${filters}</div><span class="spacer"></span><button class="btn indigo" data-new="lead">New lead</button></div>
  <div class="board">${cols}</div>`;
}
function leadCard(l: Lead) {
  const top = needs()[0];
  const hot = !!top && top.sev === "hot" && top.act === `lead:${l.id}`;
  const age = Math.floor(hoursSince(l.moved) / 24);
  return `<article class="card${hot ? " hot" : isStale(l) ? " stale" : ""}" draggable="true" data-drag="${l.id}" data-open="lead:${l.id}" tabindex="0">
    <h4>${esc(l.name)}</h4><div class="muted" style="font-size:12.5px">${esc(l.business)}${l.country ? " · " + esc(l.country) : ""}</div>
    <div class="row"><span class="meta">${l.interest ? esc(l.interest) : "—"}</span><span class="num" style="font-weight:600">${l.value ? usd(l.value, true) + (l.valueType === "once" ? "" : "/mo") : "—"}</span></div>
    <div class="row" style="margin-top:6px"><span class="meta">${age ? age + "d in stage" : "today"}</span>${l.nextDate ? `<span class="meta" style="color:${l.nextDate < today() ? "var(--warn)" : "var(--dim)"}">Next ${day(l.nextDate)}</span>` : ""}</div></article>`;
}

// ----- Clients -----
function vClients() {
  const act = S.clients.filter((c) => c.status === "active");
  const stats = [stat("Active", String(act.length)), stat("MRR", act.length ? usd(mrr(), true) : "—"), stat("Avg fee", act.length ? usd(mrr() / act.length, true) : "—")].join("");
  const body = S.clients.length ? `<div class="table-wrap"><table><thead><tr><th>Client</th><th>Package</th><th class="n">Fee / mo</th><th>Since</th><th>Min. term</th><th style="width:22%">Delivery</th><th>Status</th></tr></thead><tbody>
    ${S.clients.map((c) => { const p = progress(c); const end = addMonths(c.start, 3); return `<tr data-open="client:${c.id}"><td><div style="font-weight:500">${esc(c.business)}</div><div class="muted" style="font-size:12.5px">${esc(c.contact || "")}${c.country ? " · " + esc(c.country) : ""}</div></td><td>${esc(c.pkg)}</td><td class="n num">${usd(c.fee)}</td><td class="num">${day(c.start, { day: "numeric", month: "short", year: "2-digit" })}</td><td class="num muted">${end < today() ? "Done" : "to " + day(end)}</td><td><span class="meta">${p == null ? "—" : Math.round(p * 100) + "%"}</span><div class="share"><i style="width:${Math.round((p ?? 0) * 100)}%"></i></div></td><td>${statusDot(c.status)}</td></tr>`; }).join("")}
    </tbody></table></div>`
    : emptyState("No clients yet", "Each client gets their package inclusions as a delivery checklist, a minimum-term date and their invoices.", `<button class="btn primary" data-new="client">New client</button>`);
  return `${headline("Delivery · <b>Clients</b>", "Clients", stats)}<div class="row" style="margin-bottom:14px"><span class="spacer"></span>${S.clients.length ? `<button class="btn indigo" data-new="client">New client</button>` : ""}</div><section class="panel">${body}</section>`;
}
const statusDot = (s: string) => ({ active: `<span class="status ok"><i></i>Active</span>`, paused: `<span class="status"><i></i>Paused</span>`, ended: `<span class="status"><i></i>Ended</span>`, paid: `<span class="status ok"><i></i>Paid</span>`, due: `<span class="status in"><i></i>Due</span>`, overdue: `<span class="status warn"><i></i>Overdue</span>` } as Record<string, string>)[s] || esc(s);

// ----- Billing -----
function vBilling() {
  // Mercury-style: one calm figure on top, then the ledger with exact amounts. Late money is coral where it sits.
  const od = overdue();
  const thisMonth = today().slice(0, 7);
  const lastMonth = (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return iso(d).slice(0, 7); })();
  const collectedIn = (m: string) => S.invoices.filter((i) => i.paid && i.paid.slice(0, 7) === m).reduce((a, i) => a + i.amount, 0);
  const collected = collectedIn(thisMonth), collectedLast = collectedIn(lastMonth);
  const delta = collected - collectedLast;
  const hasInv = S.invoices.length > 0;
  const top = `<section class="ledger-top panel">
    <div><p class="meta">Collected in ${new Date().toLocaleDateString("en-AU", { month: "long" })}</p>
      <div class="big-num num">${hasInv ? usd2(collected) : "—"}</div>
      <p class="meta">${hasInv ? (collectedLast ? `${delta >= 0 ? "+" : "−"}${usd2(Math.abs(delta))} vs ${new Date(lastMonth + "-01T00:00:00").toLocaleDateString("en-AU", { month: "long" })}` : "Nothing collected last month") : "Invoices you mark paid add up here"}</p></div>
    <div class="ledger-side">
      ${stat("Outstanding", hasInv ? usd2(outstanding()) : "—")}
      ${stat("Late", od.length ? usd2(od.reduce((a, i) => a + i.amount, 0)) : "—", od.length ? plural(od.length, "invoice") : "")}
      ${stat("MRR", S.clients.some((c) => c.status === "active") ? usd2(mrr()) : "—")}
    </div></section>`;
  // MRR by month for the last 12 months, from client start/end dates. Months holding late invoices are shaded coral.
  const months: string[] = []; const d0 = new Date(); d0.setDate(1);
  for (let i = 11; i >= 0; i--) { const d = new Date(d0); d.setMonth(d0.getMonth() - i); months.push(iso(d).slice(0, 7)); }
  const val = (m: string) => S.clients.filter((c) => c.start.slice(0, 7) <= m && (c.status !== "ended" || (c.ended || "9999").slice(0, 7) >= m) && c.status !== "paused").reduce((a, c) => a + c.fee, 0);
  const lateIn = (m: string) => od.filter((i) => i.due.slice(0, 7) === m);
  const vals = months.map(val); const max = Math.max(1, ...vals);
  const bars = `<div class="bars">${months.map((m, i) => { const late = lateIn(m); const name = new Date(m + "-01T00:00:00").toLocaleDateString("en-AU", { month: "long", year: "numeric" });
    return `<div class="bar${i === 11 ? " now" : ""}${vals[i] ? "" : " zero"}${late.length ? " late" : ""}" data-tip="${esc(name + "|" + (vals[i] ? usd(vals[i]) : "No active clients") + (late.length ? "|" + plural(late.length, "invoice") + " late · " + usd2(late.reduce((a, x) => a + x.amount, 0)) : ""))}">${late.length ? `<em>${late.length} late</em>` : ""}<i style="height:${Math.max(1, (vals[i] / max) * 100)}%;animation-delay:${i * 0.03}s"></i><span>${new Date(m + "-01T00:00:00").toLocaleDateString("en-AU", { month: "short" })}</span></div>`; }).join("")}</div>`;
  const inv = hasInv ? `<div class="table-wrap"><table class="ledger"><thead><tr><th>No.</th><th>Client</th><th>Issued</th><th>Due</th><th>Status</th><th class="n">Amount</th></tr></thead><tbody>
    ${[...S.invoices].sort((a, b) => (a.issued < b.issued ? 1 : -1)).map((i) => { const st = invStatus(i); return `<tr data-open="invoice:${i.id}" class="${st}"><td><span class="id">${esc(i.no)}</span></td><td>${esc(clientName(i.clientId))}</td><td class="num muted">${day(i.issued)}</td><td class="num muted">${day(i.due)}</td><td>${statusDot(st)}${st === "overdue" ? ` <span class="muted num">${daysBetween(i.due, today())}d</span>` : st === "paid" && i.paid ? ` <span class="muted num">${day(i.paid)}</span>` : ""}</td><td class="n amt">${usd2(i.amount)}</td></tr>`; }).join("")}</tbody></table></div>`
    : emptyState("No invoices yet", S.clients.length ? "Raise the first invoice for a client. Late ones show on Today with a reminder you can copy." : "Add a client first, then raise their invoices here.", `<button class="btn indigo" data-new="${S.clients.length ? "invoice" : "client"}">${S.clients.length ? "New invoice" : "New client"}</button>`);
  return `${headline("Money · <b>Billing</b>", "Billing", "")}${top}
  <section class="panel gap-top"><div class="panel-head"><h2>Invoices</h2>${hasInv ? `<button class="btn indigo sm" data-new="invoice">New invoice</button>` : ""}</div>${inv}</section>
  <section class="panel gap-top"><p class="meta corner">USD, last 12 months · coral = months with late invoices</p><div class="panel-head"><h2>Monthly recurring revenue</h2></div>${S.clients.length ? bars : `<p class="muted">The chart draws itself from client fees and start dates once you add a client.</p>`}</section>`;
}
const usd2 = (n?: number) => n == null || isNaN(n) ? "—" : "US$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ----- Content -----
function postRow(p: any, isNext = false) {
  const st = postStatus(p.id);
  const d = p.date ? new Date(p.date + "T00:00:00") : null;
  return `<div class="post${isNext ? " next" : ""}"><div class="d">${d ? d.toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : "—"}<small>${d ? d.toLocaleDateString("en-AU", { weekday: "short" }) : esc(p.when)}</small></div>
    <span class="pid">${esc(p.id)}</span><div style="min-width:0"><div class="t">${esc(p.title)}</div><div class="s">No. ${p.no} · ${esc(p.format)} · ${esc(p.service)}</div></div>
    <div class="seg" role="group" aria-label="Status of ${esc(p.id)}">${["planned", "scheduled", "published"].map((s) => `<button data-post="${p.id}" data-st="${s}" aria-pressed="${st === s}">${s[0].toUpperCase() + s.slice(1)}</button>`).join("")}</div><span></span></div>`;
}
function vContent() {
  const np = nextPost();
  const pub = schedule.filter((p) => postStatus(p.id) === "published").length;
  const sch = schedule.filter((p) => postStatus(p.id) === "scheduled").length;
  const stats = [stat("Next", np ? day(np.date) : "—", np?.id || "", !!np && postStatus(np.id) === "planned"), stat("Scheduled", String(sch)), stat("Published", `${pub}/${schedule.length}`), stat("Blog", String((seed.blog || []).length), "posts")].join("");
  // Group by ISO week start (Monday).
  const groups = new Map<string, any[]>();
  for (const p of [...schedule].sort((a, b) => ((a.date || "0") < (b.date || "0") ? -1 : 1))) {
    let k = "On approval";
    if (p.date) { const d = new Date(p.date + "T00:00:00"); const m = new Date(d); m.setDate(d.getDate() - ((d.getDay() + 6) % 7)); k = "Week of " + m.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }); }
    if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(p);
  }
  const tl = schedule.length ? [...groups].map(([k, ps]) => `<p class="meta week">${k}</p>${ps.map((p) => postRow(p, !!np && p.id === np.id)).join("")}`).join("") : `<p class="muted">No rows found in content/plan.md.</p>`;
  const blog = (seed.blog || []).map((b: any) => `<tr onclick="window.open('/blog/${esc(b.slug)}/','_blank')"><td><div style="font-weight:500">${esc(b.title)}</div><div class="muted" style="font-size:12.5px">${esc(b.topic)}</div></td><td class="num">${day(b.date, { day: "numeric", month: "short", year: "numeric" })}</td><td class="n num">${(b.words || 0).toLocaleString()}</td><td>${b.date > today() ? `<span class="status in"><i></i>Queued</span>` : `<span class="status ok"><i></i>Live</span>`}</td></tr>`).join("");
  return `${headline("Marketing · <b>Content</b>", "Content", stats, `<span class="chip">Field Notes</span>`)}
  <div class="grid g-hero"><section class="panel"><p class="meta corner">From content/plan.md</p><div class="panel-head"><h2>LinkedIn schedule · 9:30 am ACDT</h2></div><div class="timeline">${tl}</div></section>
  <section class="panel"><p class="meta corner">From the site blog</p><div class="panel-head"><h2>Blog</h2></div>${blog ? `<div class="table-wrap"><table><thead><tr><th>Post</th><th>Date</th><th class="n">Words</th><th></th></tr></thead><tbody>${blog}</tbody></table></div>` : `<p class="muted">No posts in src/content/blog.</p>`}</section></div>`;
}

// ----- Tasks -----
function vTasks() {
  const late = S.tasks.filter((t) => !t.done && t.due && t.due < today());
  const stats = [stat("Open", String(S.tasks.filter((t) => !t.done).length)), stat("Late", String(late.length), "", late.length > 0), stat("Done", String(S.tasks.filter((t) => t.done).length))].join("");
  const list = S.tasks.filter((t) => taskFilter === "all" || (taskFilter === "open" ? !t.done : taskFilter === "late" ? !t.done && t.due && t.due < today() : t.done)).sort((a, b) => ((a.due || "9") < (b.due || "9") ? -1 : 1));
  const body = S.tasks.length ? `<div class="table-wrap"><table><thead><tr><th style="width:36px"></th><th>Task</th><th>Owner</th><th>Client</th><th>Due</th></tr></thead><tbody>
    ${list.map((t) => `<tr data-open="task:${t.id}"><td><input type="checkbox" data-done="${t.id}" ${t.done ? "checked" : ""} aria-label="Done" style="accent-color:var(--indigo)"/></td><td style="${t.done ? "color:var(--dim);text-decoration:line-through" : ""}">${esc(t.title)}</td><td class="muted">${esc(t.owner || "—")}</td><td class="muted">${t.clientId ? esc(clientName(t.clientId)) : "—"}</td><td class="num" style="${!t.done && t.due && t.due < today() ? "color:var(--warn)" : ""}">${day(t.due)}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">Nothing in this filter.</td></tr>`}
    </tbody></table></div>` : emptyState("No tasks", "Tasks for you and the team, linked to clients, with due dates that flag on Today when late.", `<button class="btn primary" data-new="task">New task</button>`);
  const f = ["open", "late", "done", "all"].map((x) => `<button data-tf="${x}" aria-pressed="${taskFilter === x}">${x[0].toUpperCase() + x.slice(1)}</button>`).join("");
  return `${headline("Team · <b>Tasks</b>", "Tasks", stats)}<div class="row" style="margin-bottom:14px"><div class="seg">${f}</div><span class="spacer"></span>${S.tasks.length ? `<button class="btn indigo" data-new="task">New task</button>` : ""}</div><section class="panel">${body}</section>`;
}

// ----- Catalogue (read-only, from src/data/offer.ts) -----
function vCatalogue() {
  const plans = (seed.plans || []).map((p: any) => `<section class="panel plan${p.id === "Business" ? " featured" : ""}"><h3>${esc(p.id)}</h3><p class="price">${esc(p.price)} <span class="muted" style="font-size:14px;font-weight:500">${esc(p.unit)}</span></p><p class="muted">${esc(p.who)}</p><p class="meta" style="margin-top:12px">${esc(p.note)}</p><ul>${p.lines.map((l: string) => `<li><span>${esc(l)}</span></li>`).join("")}</ul></section>`).join("");
  const svc = (seed.services || []).map((s: any) => `<tr onclick="window.open('/services/${esc(s.slug)}/','_blank')"><td style="font-weight:500">${esc(s.name)}</td><td class="muted">${esc(s.line)}</td></tr>`).join("");
  const prd = (seed.products || []).map((p: any) => `<section class="panel"><div class="panel-head"><h2>${esc(p.name)}</h2><a class="btn sm ghost" target="_blank" href="/products/${esc(p.slug)}/">Page ↗</a></div><p class="muted">${esc(p.lede)}</p><div class="tags">${p.modules.map((m: string) => `<span class="tag">${esc(m)}</span>`).join("")}</div><p class="meta" style="margin-top:12px">Quote only</p></section>`).join("");
  return `${headline("Offer · <b>Catalogue</b>", "What we sell", [stat("Packages", String((seed.plans || []).length)), stat("Services", String((seed.services || []).length)), stat("Systems", String((seed.products || []).length))].join(""), `<span class="chip">From src/data/offer.ts</span>`)}
  <div class="grid g-3">${plans}</div>
  <div class="grid g-2 gap-top"><section class="panel"><div class="panel-head"><h2>Services</h2></div><div class="table-wrap"><table><tbody>${svc}</tbody></table></div></section><div class="grid" style="align-content:start">${prd}</div></div>`;
}

// ----- Settings -----
function vSettings() {
  const sw = [["Charcoal", "#0C0D11", "#EEF2F6"], ["Navy", "#0D1330", "#EEF2F6"], ["Indigo", "#4650F5", "#FFFFFF"], ["Neon Lemon", "#DFFF3C", "#0C0D11"], ["Off-white", "#EEF2F6", "#0C0D11"], ["Chrome", "#C9CFD8", "#0C0D11"]]
    .map(([n, h, f]) => `<div class="swatch" style="background:${h};color:${f}"><b>${n}</b><span>${h}</span></div>`).join("");
  const team = S.team.length ? `<div class="table-wrap"><table><thead><tr><th>Name</th><th>Role</th><th>Email</th><th class="n">Open tasks</th></tr></thead><tbody>${S.team.map((m) => `<tr data-open="member:${m.id}"><td style="font-weight:500">${esc(m.name)}</td><td class="muted">${esc(m.role || "—")}</td><td class="muted">${esc(m.email || "—")}</td><td class="n num">${S.tasks.filter((t) => !t.done && t.owner === m.name).length}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">Add the people who will own tasks.</p>`;
  const size = new Blob([localStorage.getItem(KEY) || ""]).size;
  return `${headline("System · <b>Settings</b>", "Settings", [stat("Records", String(S.leads.length + S.clients.length + S.invoices.length + S.tasks.length)), stat("Stored", (size / 1024).toFixed(1) + " KB"), stat("Built", seed.builtAt ? day(iso(new Date(seed.builtAt))) : "—")].join(""))}
  <div class="grid g-2">
    <section class="panel"><div class="panel-head"><h2>Team</h2><button class="btn sm" data-new="member">Add person</button></div>${team}</section>
    <section class="panel"><div class="panel-head"><h2>Data</h2><span class="meta">This browser only</span></div>
      <p class="muted" style="margin-bottom:14px">Records are saved in this browser. Export a copy regularly, and import it on another device.</p>
      <div class="row"><button class="btn" data-cmd="export">Export JSON</button><label class="btn" style="cursor:pointer">Import JSON<input type="file" accept="application/json" data-import hidden /></label><span class="spacer"></span><button class="btn danger" data-cmd="reset">Erase all</button></div>
    </section>
    <section class="panel"><div class="panel-head"><h2>Connections</h2></div>
      <div class="field"><label for="ai-ep">Neboolyte AI usage log (JSON URL)</label><input id="ai-ep" class="input" placeholder="https://neboolyte.com/api/…" value="${esc(S.settings.aiEndpoint || "")}" /></div>
      <div class="row" style="margin-top:12px"><span class="status ${S.settings.aiEndpoint ? "in" : ""}"><i></i>${S.settings.aiEndpoint ? "Endpoint saved" : "Not connected"}</span><span class="spacer"></span><button class="btn sm" data-cmd="save-ai">Save</button><button class="btn sm" data-cmd="test-ai">Test</button></div>
      <p class="muted" style="margin-top:12px;font-size:12.5px">Nothing is shown for Neboolyte AI until a real log is connected.</p>
    </section>
    <section class="panel"><div class="panel-head"><h2>Shortcuts</h2></div><div class="table-wrap"><table><tbody>
      ${[["⌘K / Ctrl K / /", "Search and commands"], ["N", "New item in this section"], ["G then T I P C B O E W K S", "Go to a section"], ["Esc", "Close"]].map(([k, v]) => `<tr style="cursor:default"><td><kbd>${k}</kbd></td><td class="muted">${v}</td></tr>`).join("")}</tbody></table></div></section>
    <section class="panel span-2"><p class="meta corner">Confirmed 20 Dec 2026</p><div class="panel-head"><h2>Brand palette</h2></div><div class="swatches">${sw}</div></section>
  </div>`;
}

// ================= Server features: Inbox, SEO, Website (talk to /api/admin-api.php on Hostinger) =================
const API = "/api/admin-api.php";
type Srv = { auth: boolean; configured: { login: boolean; mail: boolean; github: boolean; psi: boolean }; mailbox?: string | null; repo?: string | null; branch?: string | null } | null;
let srv: Srv = null;
let srvDown = false;
async function api(a: string, params: Record<string, string> = {}, body?: any): Promise<any> {
  const qs = new URLSearchParams({ a, ...params }).toString();
  const r = await fetch(`${API}?${qs}`, { method: body ? "POST" : "GET", credentials: "same-origin", headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  let d: any; try { d = await r.json(); } catch { srvDown = true; throw new Error("The admin server is not reachable here. It runs on the Hostinger PHP server."); }
  if (r.status === 401 && a !== "login") { if (srv) srv.auth = false; render(); }
  if (!r.ok) { const e: any = new Error(d.error || `Error ${r.status}`); e.setup = d.setup; throw e; }
  return d;
}
async function loadStatus() {
  try { srv = await api("status"); srvDown = false; } catch { srv = null; srvDown = true; }
  render();
  if (srv?.auth && srv.configured.mail) loadInbox(true);
}

function serverGate(what: string): string | null {
  if (srvDown || !srv) return `<section class="panel"><div class="empty"><div class="big">Server not reachable</div><p>${what} runs on the Hostinger PHP server (<span class="id">/api/admin-api.php</span>). It is not reachable from here, for example in local preview. Everything else in the admin keeps working.</p><button class="btn" data-cmd="retry-srv">Try again</button></div></section>`;
  if (!srv.configured.login) return `<section class="panel"><div class="empty"><div class="big">Set up the server</div><p>Add <span class="id">admin_password_hash</span> to <span class="id">neboolyte-config.php</span> (one level above public_html). Make the hash on any computer with PHP: <span class="id">php -r "echo password_hash('your-password', PASSWORD_DEFAULT);"</span></p>${setupList()}</div></section>`;
  if (!srv.auth) return `<section class="panel login"><p class="meta">Neboolyte admin · server</p><h2>Sign in</h2><p class="muted">Needed for the inbox and website editing. You stay signed in for 8 hours.</p>
    <form data-login class="row" style="margin-top:14px"><input class="input" type="password" name="password" autocomplete="current-password" placeholder="Admin password" required style="max-width:280px" /><button class="btn primary" type="submit">Sign in</button></form><p class="muted" id="login-err" style="color:var(--warn);margin-top:8px"></p></section>`;
  return null;
}
function setupList() {
  const c = srv?.configured;
  const row = (ok: boolean | undefined, t: string, d: string) => `<tr style="cursor:default"><td style="width:28px"><span class="status ${ok ? "ok" : ""}"><i></i></span></td><td style="font-weight:500">${t}</td><td class="muted">${d}</td></tr>`;
  return `<div class="table-wrap" style="width:100%;margin-top:8px"><table><tbody>
    ${row(c?.login, "Admin password", "admin_password_hash")}
    ${row(c?.mail, "hello@neboolyte.com", "mail_user, mail_pass (hPanel > Emails), imap_host, smtp_host")}
    ${row(c?.github, "Website editing", "github_token (fine-grained, this repo only, Contents read and write), github_repo, github_branch")}
    ${row(undefined, "PageSpeed", "psi_key (free Google key; the keyless quota is shared and often used up)")}
  </tbody></table></div>`;
}

// ---------- Inbox ----------
const inbox = { status: "idle" as "idle" | "loading" | "ok" | "error", messages: [] as any[], err: "", setup: "", sel: 0, msg: null as any, msgLoading: false, filter: "all", q: "", unread: 0, unreadLinkedIn: 0, at: "", reply: false };
try { const c = JSON.parse(sessionStorage.getItem("nb-inbox") || "null"); if (c) { inbox.unread = c.unread; inbox.unreadLinkedIn = c.li; } } catch {}
async function loadInbox(quiet = false) {
  if (!quiet) { inbox.status = "loading"; if (route === "inbox") render(); }
  try {
    const d = await api("inbox", { limit: "60" });
    inbox.messages = d.messages; inbox.status = "ok"; inbox.err = ""; inbox.at = new Date().toISOString();
    inbox.unread = d.unread; inbox.unreadLinkedIn = d.messages.filter((m: any) => !m.seen && m.source === "linkedin").length;
    sessionStorage.setItem("nb-inbox", JSON.stringify({ unread: inbox.unread, li: inbox.unreadLinkedIn }));
  } catch (e: any) { inbox.status = "error"; inbox.err = e.message; inbox.setup = e.setup || ""; }
  if (!quiet || route === "inbox" || route === "today") keepRender();
}
// Re-render without losing what the user is typing in a reply.
function keepRender() { if (document.activeElement?.closest("#reply-form, [data-form]")) return; render(); }
async function openMail(uid: number) {
  inbox.sel = uid; inbox.msgLoading = true; inbox.reply = false; inbox.msg = null; render();
  try {
    inbox.msg = await api("message", { uid: String(uid) });
    const m = inbox.messages.find((x) => x.uid === uid);
    if (m && !m.seen) { m.seen = true; inbox.unread = Math.max(0, inbox.unread - 1); if (m.source === "linkedin") inbox.unreadLinkedIn = Math.max(0, inbox.unreadLinkedIn - 1); sessionStorage.setItem("nb-inbox", JSON.stringify({ unread: inbox.unread, li: inbox.unreadLinkedIn })); }
  } catch (e: any) { toast(e.message); }
  inbox.msgLoading = false; render();
}
const SRC: Record<string, string> = { linkedin: "LinkedIn", form: "Website form", email: "Email" };
const ago = (iso?: string | null) => {
  if (!iso) return "—"; const h = hoursSince(iso);
  if (h < 1) return Math.max(1, Math.round(h * 60)) + "m"; if (h < 24) return Math.round(h) + "h";
  return new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
};
function vInbox() {
  const gate = serverGate("The inbox");
  const head = headline(`Messages · <b>${esc(srv?.mailbox || "hello@neboolyte.com")}</b>`, "Inbox",
    [stat("Unread", srv?.auth && inbox.status === "ok" ? String(inbox.unread) : "—", "", false), stat("LinkedIn", srv?.auth && inbox.status === "ok" ? String(inbox.messages.filter((m) => m.source === "linkedin").length) : "—", "in last 60"), stat("Checked", inbox.at ? ago(inbox.at) : "—", inbox.at ? "ago" : "")].join(""),
    `<span class="chip">Email + LinkedIn</span>`);
  if (gate) return head + gate + linkedinHow();
  if (!srv!.configured.mail) return head + `<section class="panel"><div class="empty"><div class="big">Connect hello@neboolyte.com</div><p>Add the mailbox details to <span class="id">neboolyte-config.php</span> (one level above public_html). Mail is read over IMAP and replies go out over SMTP from hello@neboolyte.com; the password never reaches the browser.</p>${setupList()}</div></section>` + linkedinHow();
  if (inbox.status === "error") return head + `<section class="panel"><div class="empty"><div class="big">Can't open the mailbox</div><p>${esc(inbox.err)}</p>${inbox.setup ? setupList() : ""}<button class="btn" data-cmd="inbox-refresh">Try again</button></div></section>` + linkedinHow();
  if (inbox.status === "idle" || (inbox.status === "loading" && !inbox.messages.length)) return head + `<section class="panel"><p class="muted">Opening ${esc(srv?.mailbox || "the mailbox")}…</p></section>`;
  const q = inbox.q.toLowerCase();
  const list = inbox.messages.filter((m) => (inbox.filter === "all" || (inbox.filter === "unread" ? !m.seen : m.source === inbox.filter)) && (!q || `${m.from.name} ${m.from.email} ${m.subject}`.toLowerCase().includes(q)));
  const f = [["all", "All"], ["unread", "Unread"], ["linkedin", "LinkedIn"], ["email", "Email"], ["form", "Forms"]].map(([k, n]) => `<button data-if="${k}" aria-pressed="${inbox.filter === k}">${n}</button>`).join("");
  const items = list.map((m) => `<li class="mail${m.seen ? "" : " unread"}${m.uid === inbox.sel ? " sel" : ""}" data-mail="${m.uid}" tabindex="0">
      <span class="u"></span><div style="min-width:0"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><b class="ell">${esc(m.from.name)}</b><span class="meta">${ago(m.date)}</span></div>
      <div class="ell s">${esc(m.subject)}</div><span class="src ${m.source}">${SRC[m.source]}</span></div></li>`).join("") || `<li class="muted" style="padding:16px">Nothing here.</li>`;
  return `${head}<div class="row" style="margin-bottom:14px"><input class="input" style="max-width:260px" placeholder="Search mail" value="${esc(inbox.q)}" data-q="mail" /><div class="seg">${f}</div><span class="spacer"></span><button class="btn" data-cmd="inbox-refresh">${inbox.status === "loading" ? "Checking…" : "Refresh"}</button><button class="btn indigo" data-cmd="compose">New email</button></div>
  <div class="inbox"><section class="panel mail-list"><ul>${items}</ul></section><section class="panel reader">${readerHTML()}</section></div>${linkedinHow()}`;
}
function readerHTML() {
  if (inbox.reply) return replyHTML();
  if (inbox.msgLoading) return `<p class="muted">Opening…</p>`;
  const m = inbox.msg;
  if (!m) return `<div class="empty"><div class="big">No message selected</div><p>LinkedIn messages arrive as LinkedIn's notification emails, tagged LinkedIn. You can reply to them on LinkedIn, and reply to email here.</p></div>`;
  const when = new Date(m.date || Date.now());
  return `<p class="meta">${SRC[m.source]} · ${isNaN(+when) ? esc(m.date) : when.toLocaleString("en-AU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
    <h2 class="reader-title">${esc(m.subject || "(no subject)")}</h2>
    <p class="muted" style="margin:6px 0 16px">${esc(m.from.name)} &lt;${esc(m.from.email)}&gt;${m.replyTo && m.replyTo.email !== m.from.email ? ` · reply to ${esc(m.replyTo.email)}` : ""}</p>
    <div class="row" style="margin-bottom:16px">${m.source === "linkedin" ? (m.linkedin ? `<a class="btn indigo" href="${esc(m.linkedin)}" target="_blank" rel="noopener">Reply on LinkedIn ↗</a>` : "") : `<button class="btn indigo" data-cmd="reply">Reply</button>`}
      <button class="btn" data-suggest="mail">Suggest next step</button><button class="btn" data-cmd="mail-lead">Make lead</button><button class="btn ghost" data-cmd="mail-unread">Mark unread</button></div>
    <div id="ai-slot" style="margin-bottom:16px"></div><div class="mail-body">${esc(m.body || "(empty message)")}</div>`;
}
function replyHTML() {
  const m = inbox.msg; const to = m ? (m.replyTo?.email || m.from.email) : "";
  const subj = m ? (/^re:/i.test(m.subject) ? m.subject : "Re: " + m.subject) : "";
  const quoted = m ? `\n\n\nOn ${m.date}, ${m.from.name} wrote:\n` + String(m.body || "").split("\n").slice(0, 40).map((l: string) => "> " + l).join("\n") : "";
  return `<p class="meta">${m ? "Reply" : "New email"} · from ${esc(srv?.mailbox || "hello@neboolyte.com")}</p><form id="reply-form" class="form" style="margin-top:12px">
    <div class="field full"><label for="r-to">To</label><input id="r-to" name="to" type="email" required value="${esc(to)}" /></div>
    <div class="field full"><label for="r-sub">Subject</label><input id="r-sub" name="subject" required value="${esc(subj)}" /></div>
    <div class="field full"><label for="r-body">Message</label><textarea id="r-body" name="body" required style="min-height:260px">${esc(quoted)}</textarea></div>
    <div class="row full"><button class="btn primary" type="submit">Send</button><button class="btn ghost" type="button" data-cmd="reply-cancel">Cancel</button><span class="spacer"></span><span class="meta">⌘↵ sends</span></div></form>`;
}
function linkedinHow() {
  return `<section class="panel gap-top"><div class="panel-head"><h2>LinkedIn messages → this inbox</h2></div>
    <div class="grid g-3 how">
      <div><span class="meta">01</span><p><b>LinkedIn → Settings → Communications → Email</b>: switch on email for <i>Messages</i> and <i>Page messages</i> for the Neboolyte Page.</p></div>
      <div><span class="meta">02</span><p>Use hello@neboolyte.com as that account's email, or in Gmail / Outlook add a rule that forwards mail from <span class="id">linkedin.com</span> to hello@neboolyte.com.</p></div>
      <div><span class="meta">03</span><p>They show up here tagged LinkedIn with a <b>Reply on LinkedIn</b> button. LinkedIn does not let outside apps read or send Page messages, so the reply itself happens on LinkedIn.</p></div>
    </div></section>`;
}

// ---------- SEO ----------
type Check = { k: string; ok: boolean; v: string; w: number; tip: string };
function auditDoc(html: string, path: string): { checks: Check[]; title: string; score: number; words: number } {
  const d = new DOMParser().parseFromString(html, "text/html");
  const title = d.title.trim(); const desc = d.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() || "";
  const h1 = d.querySelectorAll("h1").length; const imgs = [...d.querySelectorAll("img")]; const noAlt = imgs.filter((i) => !i.hasAttribute("alt")).length;
  const main = d.querySelector("main") || d.body; const words = (main?.textContent || "").trim().split(/\s+/).filter(Boolean).length;
  const robots = d.querySelector('meta[name="robots"]')?.getAttribute("content") || "";
  const links = [...d.querySelectorAll("a[href]")].filter((a) => { const h = a.getAttribute("href") || ""; return h.startsWith("/") && !h.startsWith("//"); }).length;
  const isPost = path.startsWith("/blog/") && path !== "/blog/";
  const checks: Check[] = [
    { k: "Title", ok: title.length >= 30 && title.length <= 60, v: `${title.length} chars`, w: 3, tip: "30–60 characters shows in full on Google" },
    { k: "Description", ok: desc.length >= 70 && desc.length <= 160, v: desc ? `${desc.length} chars` : "missing", w: 3, tip: "70–160 characters; Google cuts longer ones" },
    { k: "One H1", ok: h1 === 1, v: `${h1} H1`, w: 2, tip: "Exactly one main heading" },
    { k: "Canonical", ok: !!d.querySelector('link[rel="canonical"]'), v: d.querySelector('link[rel="canonical"]') ? "set" : "missing", w: 2, tip: "Tells Google the one address of this page" },
    { k: "Share image", ok: !!d.querySelector('meta[property="og:image"]'), v: d.querySelector('meta[property="og:image"]') ? "set" : "missing", w: 1, tip: "og:image is what LinkedIn and WhatsApp show when the link is shared" },
    { k: "Indexable", ok: !/noindex/i.test(robots), v: /noindex/i.test(robots) ? "noindex" : "yes", w: 3, tip: "noindex hides the page from Google" },
    { k: "Image alt text", ok: noAlt === 0, v: noAlt ? `${noAlt} missing` : `${imgs.length} ok`, w: 1, tip: "Alt text helps Google images and screen readers" },
    { k: "Words", ok: words >= (isPost ? 600 : 250), v: String(words), w: 1, tip: isPost ? "Guides under ~600 words rarely rank" : "Under ~250 words reads as thin" },
    { k: "Internal links", ok: links >= 3, v: String(links), w: 1, tip: "Links to your other pages spread ranking" },
    { k: "Structured data", ok: !!d.querySelector('script[type="application/ld+json"]'), v: d.querySelector('script[type="application/ld+json"]') ? "yes" : "none", w: 1, tip: "JSON-LD helps Google and AI answers understand the page" },
    { k: "Language", ok: !!d.documentElement.getAttribute("lang"), v: d.documentElement.getAttribute("lang") || "missing", w: 1, tip: "html lang attribute" },
  ];
  const tot = checks.reduce((a, c) => a + c.w, 0), got = checks.reduce((a, c) => a + (c.ok ? c.w : 0), 0);
  return { checks, title, score: Math.round((got / tot) * 100), words };
}
let seoRunning = "";
async function runSeo() {
  const pages: any[] = seed.pages || []; const out: any[] = []; let i = 0;
  const one = async (p: any) => {
    try { const r = await fetch(p.path, { cache: "no-store" }); const html = await r.text(); out.push({ ...p, status: r.status, ...auditDoc(html, p.path) }); }
    catch { out.push({ ...p, status: 0, checks: [], score: 0, title: "", words: 0 }); }
    seoRunning = `${++i} / ${pages.length}`; const b = document.querySelector("[data-cmd=seo-run]"); if (b) b.textContent = `Checking ${seoRunning}`;
  };
  seoRunning = `0 / ${pages.length}`; render();
  const queue = [...pages]; await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); }));
  const [robots, sitemap] = await Promise.all(["/robots.txt", "/sitemap-index.xml"].map((u) => fetch(u, { cache: "no-store" }).then((r) => r.ok).catch(() => false)));
  out.sort((a, b) => a.score - b.score);
  S.seo = { ...S.seo, at: new Date().toISOString(), pages: out.map(({ checks, ...r }) => ({ ...r, checks })), files: { robots, sitemap } };
  seoRunning = ""; save(`SEO check: ${out.length} pages`);
}
const scoreCls = (n?: number | null) => n == null ? "" : n >= 90 ? "ok" : n >= 50 ? "in" : "warn";
function vSeo() {
  const P = S.seo.pages; const issues = P.reduce((a, p) => a + p.checks.filter((c: Check) => !c.ok).length, 0);
  const avg = P.length ? Math.round(P.reduce((a, p) => a + p.score, 0) / P.length) : null;
  const stats = [stat("Pages", String((seed.pages || []).length)), stat("Score", avg == null ? "—" : String(avg), avg == null ? "" : "/ 100"), stat("Issues", P.length ? String(issues) : "—"), stat("Checked", S.seo.at ? ago(S.seo.at) : "—", S.seo.at ? "ago" : "")].join("");
  const worst = P[0];
  const table = P.length ? `<div class="table-wrap"><table><thead><tr><th>Page</th><th class="n">Score</th><th>Title</th><th>Description</th><th class="n">Words</th><th>To fix</th></tr></thead><tbody>
    ${P.map((p: any) => { const bad = p.checks.filter((c: Check) => !c.ok); const g = (k: string) => p.checks.find((c: Check) => c.k === k); return `<tr data-seo="${esc(p.path)}"><td><div style="font-weight:500">${esc(p.path)}</div><div class="muted ell" style="font-size:12.5px;max-width:320px">${esc(p.title || (p.status ? "" : "Could not load"))}</div></td>
      <td class="n"><span class="score ${scoreCls(p.score)}${worst && p.path === worst.path && p.score < 90 ? " hot" : ""}">${p.score}</span></td><td class="num ${g("Title")?.ok ? "muted" : "warn-t"}">${esc(g("Title")?.v || "—")}</td><td class="num ${g("Description")?.ok ? "muted" : "warn-t"}">${esc(g("Description")?.v || "—")}</td><td class="n num muted">${p.words}</td>
      <td><div class="tags" style="margin:0">${bad.slice(0, 3).map((c: Check) => `<span class="tag">${esc(c.k)}</span>`).join("")}${bad.length > 3 ? `<span class="tag">+${bad.length - 3}</span>` : ""}${bad.length ? "" : `<span class="status ok"><i></i>Clean</span>`}</div></td></tr>`; }).join("")}
    </tbody></table></div>`
    : emptyState("No site check yet", `Reads all ${(seed.pages || []).length} pages of the site as Google sees them: titles, descriptions, headings, canonical, share images, alt text, words, links and structured data.`, `<button class="btn primary" data-cmd="seo-run">Run site check</button>`);
  const kws = S.keywords.length ? `<div class="table-wrap"><table><thead><tr><th>Keyword</th><th>Page</th><th class="n">Position</th><th>Checked</th></tr></thead><tbody>${S.keywords.map((k) => `<tr data-open="keyword:${k.id}"><td style="font-weight:500">${esc(k.kw)}</td><td class="muted">${esc(k.page || "—")}</td><td class="n num">${k.pos ?? "—"}</td><td class="num muted">${day(k.checked)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">Add the searches you want to win and which page should rank. Log the position you see in Search Console.</p>`;
  const files = S.seo.files;
  const live = (seed.site || "https://neboolyte.com");
  return `${headline("Growth · <b>SEO</b>", "SEO", stats)}
  <div class="row" style="margin-bottom:14px"><span class="spacer"></span>${P.length ? `<button class="btn indigo" data-cmd="seo-run">${seoRunning ? "Checking " + seoRunning : "Run site check"}</button>` : ""}</div>
  <section class="panel"><p class="meta corner">Read from the live pages</p><div class="panel-head"><h2>Page health</h2></div>${table}</section>
  <div class="grid g-3 gap-top">
    <section class="panel"><div class="panel-head"><h2>Keywords</h2><button class="btn sm" data-new="keyword">Add</button></div>${kws}</section>
    <section class="panel"><div class="panel-head"><h2>Site files</h2></div><div class="table-wrap"><table><tbody>
      <tr style="cursor:default"><td>robots.txt</td><td>${files ? (files.robots ? `<span class="status ok"><i></i>Found</span>` : `<span class="status warn"><i></i>Missing</span>`) : "—"}</td></tr>
      <tr style="cursor:default"><td>Sitemap</td><td>${files ? (files.sitemap ? `<span class="status ok"><i></i>Found</span>` : `<span class="status warn"><i></i>Missing here</span>`) : "—"}</td></tr>
      <tr style="cursor:default"><td>PageSpeed</td><td class="muted">Open a page row</td></tr></tbody></table></div>
      ${files && !files.sitemap ? `<p class="muted" style="font-size:12.5px;margin-top:8px">The sitemap is made by the build, so it is missing in local preview; check again on the live site.</p>` : ""}</section>
    <section class="panel"><div class="panel-head"><h2>Tools</h2></div><div class="grid" style="gap:8px">
      <a class="btn" target="_blank" rel="noopener" href="https://search.google.com/search-console">Google Search Console ↗</a>
      <a class="btn" target="_blank" rel="noopener" href="https://www.bing.com/webmasters">Bing Webmaster Tools ↗</a>
      <a class="btn" target="_blank" rel="noopener" href="https://business.google.com/">Google Business Profile ↗</a>
      <a class="btn" target="_blank" rel="noopener" href="https://search.google.com/test/rich-results?url=${encodeURIComponent(live)}">Rich results test ↗</a>
      <a class="btn" target="_blank" href="/ai-search-check/">AI search check ↗</a></div></section>
  </div>`;
}
function openSeo(path: string) {
  const p = S.seo.pages.find((x: any) => x.path === path); if (!p) return;
  const psi = S.seo.psi[path];
  const rows = p.checks.map((c: Check) => `<tr style="cursor:default" data-tip="${esc(c.tip)}"><td><span class="status ${c.ok ? "ok" : "warn"}"><i></i>${esc(c.k)}</span></td><td class="n num ${c.ok ? "muted" : "warn-t"}">${esc(c.v)}</td></tr>`).join("");
  const psiHTML = psi ? `<div class="scores">${(["performance", "seo", "accessibility", "bestPractices"] as const).map((k) => `<div><span class="score big ${scoreCls(psi.scores[k])}">${psi.scores[k] ?? "—"}</span><span class="meta">${({ performance: "Speed", seo: "SEO", accessibility: "Access", bestPractices: "Practice" } as any)[k]}</span></div>`).join("")}</div>
      <p class="meta" style="margin-top:10px">${Object.entries(psi.metrics).map(([k, v]) => `${k} <b>${esc(v ?? "—")}</b>`).join(" · ")}</p>
      ${psi.fix?.length ? `<ul class="fixes">${psi.fix.map((f: string) => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}<p class="muted" style="font-size:12px;margin-top:8px">Google PageSpeed, mobile, ${new Date(psi.at).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>`
    : `<p class="muted">Runs Google Lighthouse on the live page (mobile). Takes about 20 seconds.</p>`;
  openDrawer(`SEO · score ${p.score}`, p.path, `<div class="table-wrap"><table><tbody>${rows}</tbody></table></div>
    <div><div class="panel-head" style="margin:4px 0 10px"><h2 style="font:600 15px var(--f-display)">PageSpeed</h2><button class="btn sm indigo" data-psi="${esc(path)}">${psi ? "Run again" : "Run PageSpeed"}</button></div><div id="psi-out">${psiHTML}</div></div>
    <div class="row"><a class="btn" href="${esc(path)}" target="_blank">Open page ↗</a>${p.file ? `<button class="btn" data-edit="${esc(p.file)}">Edit source</button>` : ""}</div>`);
}
function editKeyword(id?: string) {
  const k = S.keywords.find((x) => x.id === id);
  const F: F[] = [{ k: "kw", label: "Keyword", req: true, full: true }, { k: "page", label: "Target page", type: "select", opts: ["", ...(seed.pages || []).map((p: any) => p.path)] }, { k: "pos", label: "Position on Google", type: "number" }, { k: "checked", label: "Checked on", type: "date" }, { k: "notes", label: "Notes", type: "textarea", full: true }];
  openDrawer("SEO · keyword", k ? k.kw : "Add keyword", formHTML(F, k || { checked: today() }) + `<div class="row"><button class="btn primary" data-save-kw="${k?.id || ""}">${k ? "Save" : "Add keyword"}</button><span class="spacer"></span>${k ? `<button class="btn danger" data-del="keyword:${k.id}">Delete</button>` : ""}</div>`);
}

// ---------- Website editing ----------
let webTab = "pages";
let commits: any = null;
let editorDirty = false;
let editing: { path: string; sha: string | null } | null = null;
async function loadCommits() { try { commits = (await api("gh_commits")).commits; } catch (e: any) { commits = { error: e.message }; } if (route === "website") render(); }
function vWebsite() {
  const tabs = [["pages", "Pages"], ["blog", "Blog"], ["offer", "Offer & prices"], ["changes", "Changes"]].map(([k, n]) => `<button data-wt="${k}" aria-pressed="${webTab === k}">${n}</button>`).join("");
  const conn = srvDown || !srv ? `<span class="status"><i></i>Server offline · read-only</span>` : !srv.auth ? `<span class="status in"><i></i>Sign in to edit</span>` : srv.configured.github ? `<span class="status ok"><i></i>Saves to ${esc(srv.repo || "")} · ${esc(srv.branch || "")}</span>` : `<span class="status warn"><i></i>Add github_token to edit</span>`;
  const head = headline("Site · <b>neboolyte.com</b>", "Website", [stat("Pages", String((seed.pages || []).length)), stat("Posts", String((seed.blog || []).length)), stat("Built", seed.builtAt ? day(iso(new Date(seed.builtAt))) : "—")].join(""));
  const bar = `<div class="row" style="margin-bottom:14px"><div class="seg">${tabs}</div><span class="spacer"></span>${conn}</div>`;
  const gate = srv && !srvDown && !srv.auth ? serverGate("Website editing") : "";
  let body = "";
  if (webTab === "pages") {
    body = `<section class="panel"><p class="meta corner">From src/pages</p><div class="panel-head"><h2>Pages</h2></div><div class="table-wrap"><table><thead><tr><th>Address</th><th>Type</th><th>Words live in</th><th></th></tr></thead><tbody>
      ${(seed.pages || []).map((p: any) => `<tr style="cursor:default"><td style="font-weight:500">${esc(p.path)}</td><td class="muted">${esc(p.kind)}</td><td><span class="id">${esc(p.file.replace("site/", ""))}</span></td><td class="n"><div class="row" style="justify-content:flex-end;flex-wrap:nowrap"><a class="btn sm ghost" href="${esc(p.path)}" target="_blank">View ↗</a><button class="btn sm" data-edit="${esc(p.file)}">Edit</button></div></td></tr>`).join("")}
      </tbody></table></div></section>`;
  } else if (webTab === "blog") {
    body = `<section class="panel"><div class="panel-head"><h2>Blog posts</h2><button class="btn indigo sm" data-new="post-new">New post</button></div><div class="table-wrap"><table><thead><tr><th>Post</th><th>Date</th><th class="n">Words</th><th></th><th></th></tr></thead><tbody>
      ${(seed.blog || []).map((b: any) => `<tr style="cursor:default"><td><div style="font-weight:500">${esc(b.title)}</div><div class="muted" style="font-size:12.5px">${esc(b.topic)}</div></td><td class="num">${day(b.date, { day: "numeric", month: "short", year: "numeric" })}</td><td class="n num">${b.words}</td><td>${b.date > today() ? `<span class="status in"><i></i>Queued</span>` : `<span class="status ok"><i></i>Live</span>`}</td><td class="n"><button class="btn sm" data-edit="site/src/content/blog/${esc(b.slug)}.md">Edit</button></td></tr>`).join("")}
      </tbody></table></div><p class="muted" style="font-size:12.5px;margin-top:12px">A post dated in the future stays hidden until the site is rebuilt on or after that day.</p></section>`;
  } else if (webTab === "offer") {
    body = `<div class="row" style="margin-bottom:14px"><button class="btn" data-edit="site/src/data/offer.ts">Edit packages, prices and the lists</button><button class="btn" data-edit="site/src/data/offer-details.ts">Edit service and system pages</button><button class="btn" data-edit="site/src/data/packages.ts">Edit packages page</button></div>` + vCatalogue().replace(/^[\s\S]*?<\/section>/, "");
  } else {
    if (!commits && srv?.auth) { loadCommits(); }
    body = `<section class="panel"><div class="panel-head"><h2>Recent changes</h2><button class="btn sm" data-cmd="commits">Refresh</button></div>${!srv?.auth ? `<p class="muted">Sign in to see the change history.</p>` : !commits ? `<p class="muted">Loading…</p>` : commits.error ? `<p class="muted">${esc(commits.error)}</p>`
      : `<div class="table-wrap"><table><tbody>${commits.map((c: any) => `<tr onclick="window.open('${esc(c.url)}','_blank')"><td><span class="id">${esc(c.sha)}</span></td><td>${esc(c.message)}</td><td class="muted">${esc(c.author)}</td><td class="num muted">${ago(c.date)}</td></tr>`).join("")}</tbody></table></div>`}
      <p class="muted" style="font-size:12.5px;margin-top:12px">Each save from the admin is one change here. The site updates when the deploy runs after a change to the main branch.</p></section>`;
  }
  return head + bar + (gate || "") + body;
}
async function openEditor(path: string) {
  if (!srv || srvDown) return toast("Editing needs the Hostinger server");
  if (!srv.auth) { location.hash = "website"; return toast("Sign in first"); }
  drawer.classList.add("wide");
  openDrawer("Website · loading", path.replace("site/", ""), `<p class="muted">Opening from GitHub…</p>`);
  try {
    const d = await api("gh_file", { path });
    editing = { path, sha: d.sha };
    $("#drawer-meta").textContent = `Website · ${srv.repo} · ${srv.branch}`;
    $("#drawer-body").innerHTML = `<textarea class="code" id="code" spellcheck="false">${esc(d.content)}</textarea>
      <div class="row"><input class="input" id="commit-msg" placeholder="What changed? e.g. Update Starter price" style="flex:1;min-width:220px" /><button class="btn primary" data-cmd="save-file">Save and publish</button></div>
      <p class="muted" style="font-size:12.5px">${srv.configured.github ? "Saving makes one change on GitHub; the site updates after the deploy runs." : "Read-only: add github_token to neboolyte-config.php to save."} <a href="https://github.com/${esc(srv.repo || "")}/blob/${esc(srv.branch || "")}/${esc(path)}" target="_blank" rel="noopener">Open on GitHub ↗</a></p>`;
    $("#code").addEventListener("input", () => { editorDirty = true; });
    ($("#code") as HTMLTextAreaElement).focus();
  } catch (e: any) { $("#drawer-body").innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
}
async function saveFile() {
  if (!editing) return;
  const content = ($("#code") as HTMLTextAreaElement).value; const message = ($("#commit-msg") as HTMLInputElement).value.trim() || `Admin: update ${editing.path.replace("site/", "")}`;
  const b = document.querySelector("[data-cmd=save-file]") as HTMLButtonElement; b.disabled = true; b.textContent = "Saving…";
  try { const d = await api("gh_save", {}, { path: editing.path, content, sha: editing.sha, message }); editing.sha = d.sha; editorDirty = false; commits = null; S.log.unshift({ at: new Date().toISOString(), msg: `Website: ${message}` }); localStorage.setItem(KEY, JSON.stringify(S)); toast("Saved to GitHub"); }
  catch (e: any) { toast(e.message); }
  b.disabled = false; b.textContent = "Save and publish";
}
function newPost() {
  if (!srv?.auth) { toast(srvDown || !srv ? "Publishing needs the Hostinger server" : "Sign in first"); return; }
  const F: F[] = [{ k: "title", label: "Title", req: true, full: true }, { k: "description", label: "Description (70–160 characters)", full: true, req: true }, { k: "date", label: "Publish date", type: "date", req: true }, { k: "topic", label: "Topic", req: true },
    { k: "cover", label: "Cover image", type: "select", req: true, opts: (seed.covers || []) }, { k: "slug", label: "Address /blog/…", req: true }, { k: "body", label: "Post (Markdown)", type: "textarea", full: true, req: true }];
  drawer.classList.add("wide");
  openDrawer("Blog · new post", "New post", formHTML(F, { date: today() }) + `<div class="row"><button class="btn primary" data-cmd="post-create">Publish post</button><span class="spacer"></span><span class="meta" id="post-count"></span></div>`);
  const t = $<HTMLInputElement>("#f-title"), sl = $<HTMLInputElement>("#f-slug"), de = $<HTMLInputElement>("#f-description"), bo = $<HTMLTextAreaElement>("#f-body");
  bo.style.minHeight = "320px";
  t.addEventListener("input", () => { if (!sl.dataset.touched) sl.value = t.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60); });
  sl.addEventListener("input", () => (sl.dataset.touched = "1"));
  const cnt = () => { $("#post-count").textContent = `${de.value.length} chars description · ${bo.value.trim().split(/\s+/).filter(Boolean).length} words`; editorDirty = true; };
  de.addEventListener("input", cnt); bo.addEventListener("input", cnt);
}
async function createPost() {
  const o = readForm(); if (!o) return;
  if (!/^[a-z0-9-]+$/.test(o.slug)) return toast("Address: lowercase letters, numbers and dashes only");
  if ((seed.blog || []).some((b: any) => b.slug === o.slug)) return toast("A post with that address exists");
  const words = o.body.split(/\s+/).filter(Boolean).length;
  const md = `---\ntitle: ${JSON.stringify(o.title)}\ndescription: ${JSON.stringify(o.description)}\ndate: ${JSON.stringify(o.date)}\ntopic: ${JSON.stringify(o.topic)}\ncover: ${JSON.stringify(o.cover)}\nwords: ${words}\n---\n\n${o.body.trim()}\n`;
  try { await api("gh_save", {}, { path: `site/src/content/blog/${o.slug}.md`, content: md, message: `Blog: ${o.title}` }); editorDirty = false; closeDrawer(); commits = null; save(`Blog post added: ${o.title}`); toast("Post saved to GitHub"); }
  catch (e: any) { toast(e.message); }
}

// ---------- AI next step ----------
let lastDraft = "";
async function suggest(ref: string, btn: HTMLButtonElement) {
  if (!srv || srvDown) return toast("Suggestions run on the Hostinger server");
  if (!srv.auth) return toast("Sign in on the Inbox page first");
  let kind = "lead", record: any = {};
  if (ref === "mail") { const m = inbox.msg; if (!m) return; kind = "mail"; record = { from: `${m.from.name} <${m.from.email}>`, subject: m.subject, date: m.date, channel: SRC[m.source], message: String(m.body || "").slice(0, 6000) }; }
  else { const l = S.leads.find((x) => x.id === ref.split(":")[1]); if (!l) return;
    record = { name: l.name, business: l.business, country: l.country, source: l.source, interested_in: l.interest, stage: STAGES.find((s) => s.id === l.stage)?.name, value_usd: l.value, value_type: l.valueType === "once" ? "one-off" : "per month", added: day(l.created.slice(0, 10), { day: "numeric", month: "short", year: "numeric" }), days_in_stage: Math.floor(hoursSince(l.moved) / 24), next_step: l.nextText, next_step_date: l.nextDate, notes: l.notes }; }
  btn.disabled = true; btn.textContent = "Thinking…";
  const slot = $("#ai-slot");
  try {
    const d = await api("suggest", {}, { kind, record });
    lastDraft = d.draft || "";
    slot.innerHTML = `<div class="suggest"><span class="k">Suggested next step</span><div class="step">${esc(d.step || "No clear next step from this record")}</div>${d.why ? `<div class="why">${esc(d.why)}</div>` : ""}
      ${d.draft ? `<pre>${esc(d.draft)}</pre>` : ""}<div class="row"><span class="meta">From ${esc(d.source || "the record")} · Neboolyte AI drafts, you decide</span><span class="spacer"></span>
      ${kind === "lead" ? `<button class="btn sm" data-use-step="${esc(ref)}">Use as next step</button>` : ""}${d.draft ? `<button class="btn sm indigo" data-use-draft="${kind}">${kind === "mail" ? "Reply with this" : "Copy message"}</button>` : ""}</div></div>`;
    (slot as any).dataset.step = d.step || "";
  } catch (e: any) { btn.disabled = false; btn.textContent = "Suggest next step"; toast(e.message); }
}

// ---------- events for the server features ----------
document.addEventListener("click", (e) => {
  const el = e.target as HTMLElement; const q = (s: string) => el.closest(s) as HTMLElement | null; let x: HTMLElement | null;
  if ((x = q("[data-mail]"))) return void openMail(+x.dataset.mail!);
  if ((x = q("[data-suggest]"))) return void suggest(x.dataset.suggest!, x as HTMLButtonElement);
  if ((x = q("[data-use-step]"))) { const f = $<HTMLInputElement>("#f-nextText"); if (f) { f.value = ($("#ai-slot") as any).dataset.step || ""; f.focus(); toast("Added to Next step. Save to keep it"); } return; }
  if ((x = q("[data-use-draft]"))) {
    if (x.dataset.useDraft === "mail") { inbox.reply = true; render(); setTimeout(() => { const t = $<HTMLTextAreaElement>("#r-body"); if (t) { t.value = lastDraft + t.value; t.focus(); t.setSelectionRange(0, 0); } }, 60); }
    else navigator.clipboard.writeText(lastDraft).then(() => toast("Message copied"));
    return;
  }
  if ((x = q("[data-if]"))) { inbox.filter = x.dataset.if!; render(); return; }
  if ((x = q("[data-wt]"))) { webTab = x.dataset.wt!; render(); return; }
  if ((x = q("[data-seo]"))) return openSeo(x.dataset.seo!);
  if ((x = q("[data-edit]"))) return void openEditor(x.dataset.edit!);
  if ((x = q("[data-save-kw]"))) {
    const o = readForm(); if (!o) return; const pos = o.pos === "" ? undefined : +o.pos; const k = S.keywords.find((v) => v.id === x!.dataset.saveKw);
    if (k) Object.assign(k, o, { pos }); else S.keywords.push({ ...o, pos, id: uid() });
    closeDrawer(); save(`Keyword: ${o.kw}`); return;
  }
  if ((x = q("[data-psi]"))) {
    const path = x.dataset.psi!; (x as HTMLButtonElement).disabled = true; x.textContent = "Running…";
    api("psi", { path }).then((d) => { S.seo.psi[path] = d; localStorage.setItem(KEY, JSON.stringify(S)); openSeo(path); }).catch((err) => { const o = $("#psi-out"); if (o) o.innerHTML = `<p class="warn-t" style="font-size:13px">${esc(err.message)}</p>`; (x as HTMLButtonElement).disabled = false; x!.textContent = "Run PageSpeed"; });
    return;
  }
  if ((x = q("[data-cmd]"))) {
    const c = x.dataset.cmd!;
    if (c === "retry-srv") loadStatus();
    else if (c === "inbox-refresh") loadInbox();
    else if (c === "reply") { inbox.reply = true; render(); setTimeout(() => { const t = $<HTMLTextAreaElement>("#r-body"); t?.focus(); t?.setSelectionRange(0, 0); }, 50); }
    else if (c === "compose") { inbox.msg = null; inbox.sel = 0; inbox.reply = true; render(); setTimeout(() => $("#r-to")?.focus(), 50); }
    else if (c === "reply-cancel") { inbox.reply = false; render(); }
    else if (c === "mail-unread" && inbox.msg) { const uidn = inbox.msg.uid; api("flag", {}, { uid: uidn, seen: false }).then(() => { const m = inbox.messages.find((v) => v.uid === uidn); if (m) m.seen = false; inbox.unread++; inbox.msg = null; inbox.sel = 0; render(); }).catch((err) => toast(err.message)); }
    else if (c === "mail-lead" && inbox.msg) {
      const m = inbox.msg; const li = m.source === "linkedin";
      const name = li ? (String(m.subject).match(/^(.+?)\s+(sent you|just messaged|messaged|has sent|wants to)/i)?.[1] || "") : m.from.name;
      editLead(undefined, { name, email: li ? "" : (m.replyTo?.email || m.from.email), source: li ? "LinkedIn" : m.source === "form" ? "Website /quote" : "Other", notes: `${m.subject}\n\n${String(m.body).slice(0, 600)}` });
    }
    else if (c === "seo-run") { if (!seoRunning) runSeo(); }
    else if (c === "save-file") saveFile();
    else if (c === "post-create") createPost();
    else if (c === "commits") { commits = null; loadCommits(); render(); }
  }
});
document.addEventListener("submit", async (e) => {
  const f = e.target as HTMLFormElement;
  if (f.matches("[data-login]")) {
    e.preventDefault(); const pw = (f.elements.namedItem("password") as HTMLInputElement).value;
    try { await api("login", {}, { password: pw }); await loadStatus(); toast("Signed in"); } catch (err: any) { const n = $("#login-err"); if (n) n.textContent = err.message; }
  } else if (f.id === "reply-form") {
    e.preventDefault(); if (!f.reportValidity()) return;
    const o: any = {}; new FormData(f).forEach((v, k) => (o[k] = String(v)));
    const b = f.querySelector("[type=submit]") as HTMLButtonElement; b.disabled = true; b.textContent = "Sending…";
    try { await api("send", {}, { ...o, inReplyTo: inbox.msg?.messageId || "" }); inbox.reply = false; S.log.unshift({ at: new Date().toISOString(), msg: `Emailed ${o.to}: ${o.subject}` }); localStorage.setItem(KEY, JSON.stringify(S)); render(); toast(`Sent to ${o.to}`); }
    catch (err: any) { toast(err.message); b.disabled = false; b.textContent = "Send"; }
  }
});
document.addEventListener("input", (e) => {
  const el = e.target as HTMLInputElement;
  if (el.dataset.q === "mail") { inbox.q = el.value; const pos = el.selectionStart; render(); const n = $<HTMLInputElement>('[data-q="mail"]'); n.focus(); n.setSelectionRange(pos, pos); }
});
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && (e.target as HTMLElement).closest("#reply-form")) { e.preventDefault(); ($("#reply-form") as HTMLFormElement).requestSubmit(); }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s" && editing && document.getElementById("code")) { e.preventDefault(); saveFile(); }
  if (e.key === "Tab" && (e.target as HTMLElement).id === "code") { e.preventDefault(); const t = e.target as HTMLTextAreaElement; const p = t.selectionStart; t.setRangeText("  ", p, t.selectionEnd, "end"); editorDirty = true; }
});

// ---------- after render: bind things that need the DOM ----------
function after() {
  $$<SVGPathElement>(".loop .seg.draw").forEach((p: any) => p.style.setProperty("--len", String(Math.ceil(p.getTotalLength()))));
  view.focus({ preventScroll: true });
}

// ---------- recently opened records (for ⌘K) ----------
const RKEY = "nb-admin-recent";
function pushRecent(ref: string) { try { const r = JSON.parse(localStorage.getItem(RKEY) || "[]").filter((x: string) => x !== ref); r.unshift(ref); localStorage.setItem(RKEY, JSON.stringify(r.slice(0, 8))); } catch {} }
function recentItems() {
  let r: string[] = []; try { r = JSON.parse(localStorage.getItem(RKEY) || "[]"); } catch {}
  return r.map((ref) => { const [k, id] = ref.split(":");
    if (k === "lead") { const l = S.leads.find((x) => x.id === id); return l && { label: `${l.name} · ${l.business}`, hint: "Lead", run: () => editLead(id) }; }
    if (k === "client") { const c = S.clients.find((x) => x.id === id); return c && { label: c.business, hint: "Client", run: () => editClient(id) }; }
    if (k === "invoice") { const i = S.invoices.find((x) => x.id === id); return i && { label: `${i.no} · ${clientName(i.clientId)}`, hint: "Invoice", run: () => editInvoice(id) }; }
    if (k === "task") { const t = S.tasks.find((x) => x.id === id); return t && { label: t.title, hint: "Task", run: () => editTask(id) }; }
    return null; }).filter(Boolean) as { label: string; hint: string; run: () => void }[];
}

// ---------- forms (drawer) ----------
type F = { k: string; label: string; type?: "text" | "email" | "number" | "date" | "select" | "textarea"; opts?: string[] | [string, string][]; req?: boolean; full?: boolean };
const drawer = $("#drawer");
function openDrawer(meta: string, title: string, html: string) {
  $("#drawer-meta").textContent = meta; $("#drawer-title").textContent = title; $("#drawer-body").innerHTML = html;
  drawer.setAttribute("aria-hidden", "false");
  setTimeout(() => ($("#drawer-body input, #drawer-body select, #drawer-body textarea") as HTMLElement | null)?.focus(), 250);
}
function closeDrawer() {
  if (editorDirty && !confirm("Close without saving your changes?")) return;
  editorDirty = false; drawer.classList.remove("wide"); drawer.setAttribute("aria-hidden", "true");
}
function formHTML(fields: F[], v: any) {
  return `<form class="form" data-form>${fields.map((f) => {
    const val = v[f.k] ?? "";
    let input = "";
    if (f.type === "select") input = `<select name="${f.k}" id="f-${f.k}" ${f.req ? "required" : ""}>${(f.opts || []).map((o: any) => { const [ov, ol] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(ov)}" ${String(val) === String(ov) ? "selected" : ""}>${esc(ol)}</option>`; }).join("")}</select>`;
    else if (f.type === "textarea") input = `<textarea name="${f.k}" id="f-${f.k}">${esc(val)}</textarea>`;
    else input = `<input name="${f.k}" id="f-${f.k}" type="${f.type || "text"}" value="${esc(val)}" ${f.req ? "required" : ""} ${f.type === "number" ? 'min="0" step="1"' : ""}/>`;
    return `<div class="field${f.full ? " full" : ""}"><label for="f-${f.k}">${f.label}${f.req ? " *" : ""}</label>${input}</div>`;
  }).join("")}</form>`;
}
function readForm(): any { const f = $<HTMLFormElement>("[data-form]"); if (!f.reportValidity()) return null; const o: any = {}; new FormData(f).forEach((v, k) => (o[k] = String(v).trim())); return o; }
const interests = () => [...(seed.plans || []).map((p: any) => p.id), ...(seed.services || []).map((s: any) => s.name), ...(seed.products || []).map((p: any) => p.name)];

const LEAD_F = (): F[] => [
  { k: "name", label: "Contact name", req: true }, { k: "business", label: "Business", req: true },
  { k: "email", label: "Email", type: "email" }, { k: "phone", label: "Phone" },
  { k: "country", label: "Country", type: "select", opts: ["", ...COUNTRIES] }, { k: "source", label: "Source", type: "select", opts: ["", ...SOURCES] },
  { k: "interest", label: "Interested in", type: "select", opts: ["", ...interests()] }, { k: "stage", label: "Stage", type: "select", opts: STAGES.map((s) => [s.id, s.name] as [string, string]) },
  { k: "value", label: "Value (US$)", type: "number" }, { k: "valueType", label: "Value is", type: "select", opts: [["month", "Per month"], ["once", "One-off"]] },
  { k: "nextDate", label: "Next step date", type: "date" }, { k: "nextText", label: "Next step" },
  { k: "notes", label: "Notes", type: "textarea", full: true },
];
function editLead(id?: string, pre: any = {}) {
  if (id) pushRecent("lead:" + id);
  const l = S.leads.find((x) => x.id === id);
  const v = l || { stage: "new", valueType: "month", ...pre };
  const actions = `<div class="row"><button class="btn primary" data-save="lead" data-id="${l?.id || ""}">${l ? "Save" : "Add lead"}</button>${l && l.stage === "won" && !S.clients.some((c) => c.business === l.business) ? `<button class="btn indigo" data-convert="${l.id}">Make client</button>` : ""}<span class="spacer"></span>${l ? `<button class="btn danger" data-del="lead:${l.id}">Delete</button>` : ""}</div>`;
  const metaLine = l ? `Lead · added ${day(l.created.slice(0, 10))} · in stage ${Math.floor(hoursSince(l.moved) / 24)}d` : "New lead";
  const ai = l ? `<div id="ai-slot"><div class="row"><button class="btn sm" data-suggest="lead:${l.id}">Suggest next step</button><span class="meta">Neboolyte AI · uses only this lead's details</span></div></div>` : "";
  openDrawer(metaLine, l ? l.name : "New lead", formHTML(LEAD_F(), v) + actions + ai);
}

const CLIENT_F = (): F[] => [
  { k: "business", label: "Business", req: true }, { k: "contact", label: "Contact" },
  { k: "email", label: "Email", type: "email" }, { k: "country", label: "Country", type: "select", opts: ["", ...COUNTRIES] },
  { k: "pkg", label: "Package", type: "select", opts: PKGS, req: true }, { k: "fee", label: "Monthly fee (US$)", type: "number", req: true },
  { k: "start", label: "Start date", type: "date", req: true }, { k: "status", label: "Status", type: "select", opts: [["active", "Active"], ["paused", "Paused"], ["ended", "Ended"]] },
  { k: "notes", label: "Notes", type: "textarea", full: true },
];
function deliverablesFor(pkg: string) {
  const P = (id: string) => (seed.plans || []).find((p: any) => p.id === id)?.lines || [];
  const lines = pkg === "Starter" ? P("Starter") : pkg === "Business" ? [...P("Starter"), ...P("Business")] : pkg === "Enterprise" ? [...P("Starter"), ...P("Business"), ...P("Enterprise")] : [];
  return lines.map((t: string) => ({ t, done: false }));
}
function editClient(id?: string, pre: any = {}) {
  if (id) pushRecent("client:" + id);
  const c = S.clients.find((x) => x.id === id);
  const fee = (pkg: string) => { const p = (seed.plans || []).find((x: any) => x.id === pkg); const n = p ? parseInt(String(p.price).replace(/[^0-9]/g, ""), 10) : NaN; return isNaN(n) ? "" : n; };
  const v = c || { pkg: "Starter", fee: fee("Starter"), start: today(), status: "active", ...pre };
  let extra = "";
  if (c) {
    const p = progress(c);
    extra = `<div><div class="panel-head" style="margin:6px 0 8px"><h2 style="font:600 15px var(--f-display)">Delivery · ${p == null ? "—" : Math.round(p * 100) + "%"}</h2><span class="meta">From the ${esc(c.pkg)} package</span></div>
      <div class="checklist">${c.deliverables.map((d, i) => `<label class="check${d.done ? " done" : ""}"><input type="checkbox" data-deliv="${c.id}:${i}" ${d.done ? "checked" : ""}/><span>${esc(d.t)}</span></label>`).join("") || `<p class="muted">Custom package: add the scope in notes.</p>`}</div></div>
      <div><div class="panel-head" style="margin:6px 0 8px"><h2 style="font:600 15px var(--f-display)">Invoices</h2><button class="btn sm" data-new="invoice" data-client="${c.id}">New invoice</button></div>
      ${S.invoices.filter((i) => i.clientId === c.id).map((i) => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="id">${esc(i.no)}</span><span class="num">${usd(i.amount)}</span><span class="spacer"></span>${statusDot(invStatus(i))}</div>`).join("") || `<p class="muted">None yet.</p>`}</div>`;
  }
  const actions = `<div class="row"><button class="btn primary" data-save="client" data-id="${c?.id || ""}">${c ? "Save" : "Add client"}</button><span class="spacer"></span>${c ? `<button class="btn danger" data-del="client:${c.id}">Delete</button>` : ""}</div>`;
  openDrawer(c ? `Client · ${c.pkg} · since ${day(c.start)}` : "New client", c ? c.business : "New client", formHTML(CLIENT_F(), v) + actions + extra);
  if (!c) $<HTMLSelectElement>("#f-pkg").addEventListener("change", (e) => { const f = fee((e.target as HTMLSelectElement).value); if (f !== "") $<HTMLInputElement>("#f-fee").value = String(f); });
}

function nextInvoiceNo() { const n = S.invoices.reduce((m, i) => Math.max(m, parseInt(i.no.replace(/\D/g, ""), 10) || 0), 0) + 1; return "NB-" + String(n).padStart(4, "0"); }
function editInvoice(id?: string, clientId?: string) {
  if (id) pushRecent("invoice:" + id);
  const i = S.invoices.find((x) => x.id === id);
  if (!S.clients.length) { toast("Add a client first"); return; }
  const c0 = S.clients.find((c) => c.id === (i?.clientId || clientId)) || S.clients[0];
  const v = i || { clientId: c0.id, amount: c0.fee, issued: today(), due: addDays(today(), 7) };
  const F: F[] = [{ k: "clientId", label: "Client", type: "select", req: true, opts: S.clients.map((c) => [c.id, c.business] as [string, string]) }, { k: "amount", label: "Amount (US$)", type: "number", req: true }, { k: "issued", label: "Issued", type: "date", req: true }, { k: "due", label: "Due", type: "date", req: true }, { k: "note", label: "Note", full: true }];
  let extra = "";
  if (i && !i.paid) {
    const c = S.clients.find((x) => x.id === i.clientId);
    const late = daysBetween(i.due, today());
    const msg = `Hi ${c?.contact || c?.business || ""}, a quick reminder that invoice ${i.no} for ${usd(i.amount)}${late > 0 ? `, due ${day(i.due)}, is now ${late} days overdue` : ` is due on ${day(i.due)}`}. Thank you. Neboolyte`;
    extra = `<div class="field"><label>Reminder</label><textarea readonly id="remind">${esc(msg)}</textarea></div><div class="row"><button class="btn" data-cmd="copy-remind">Copy reminder</button></div>`;
  }
  const actions = `<div class="row"><button class="btn primary" data-save="invoice" data-id="${i?.id || ""}">${i ? "Save" : "Create invoice"}</button>${i && !i.paid ? `<button class="btn indigo" data-paid="${i.id}">Mark paid</button>` : ""}<span class="spacer"></span>${i ? `<button class="btn danger" data-del="invoice:${i.id}">Delete</button>` : ""}</div>`;
  openDrawer(i ? `Invoice · ${invStatus(i)}${i.paid ? " " + day(i.paid) : ""}` : "New invoice", i ? i.no : nextInvoiceNo(), formHTML(F, v) + actions + extra);
}
const addDays = (d: string, n: number) => { const x = new Date(d + "T00:00:00"); x.setDate(x.getDate() + n); return iso(x); };

function editTask(id?: string) {
  if (id) pushRecent("task:" + id);
  const t = S.tasks.find((x) => x.id === id);
  const F: F[] = [{ k: "title", label: "Task", req: true, full: true }, { k: "owner", label: "Owner", type: "select", opts: ["", ...S.team.map((m) => m.name)] }, { k: "due", label: "Due", type: "date" }, { k: "clientId", label: "Client", type: "select", opts: [["", "—"], ...S.clients.map((c) => [c.id, c.business] as [string, string])] }];
  const actions = `<div class="row"><button class="btn primary" data-save="task" data-id="${t?.id || ""}">${t ? "Save" : "Add task"}</button><span class="spacer"></span>${t ? `<button class="btn danger" data-del="task:${t.id}">Delete</button>` : ""}</div>`;
  openDrawer(t ? `Task · ${t.done ? "done" : "open"}` : "New task", t ? t.title : "New task", formHTML(F, t || {}) + actions);
}
function editMember(id?: string) {
  const m = S.team.find((x) => x.id === id);
  const F: F[] = [{ k: "name", label: "Name", req: true }, { k: "role", label: "Role" }, { k: "email", label: "Email", type: "email", full: true }];
  const actions = `<div class="row"><button class="btn primary" data-save="member" data-id="${m?.id || ""}">${m ? "Save" : "Add person"}</button><span class="spacer"></span>${m ? `<button class="btn danger" data-del="member:${m.id}">Remove</button>` : ""}</div>`;
  openDrawer("Team", m ? m.name : "Add person", formHTML(F, m || {}) + actions);
}

function saveRecord(kind: string, id: string) {
  const o = readForm(); if (!o) return;
  const now = new Date().toISOString();
  if (kind === "lead") {
    const value = o.value === "" ? undefined : +o.value;
    const l = S.leads.find((x) => x.id === id);
    if (l) { const moved = l.stage !== o.stage ? now : l.moved; Object.assign(l, o, { value, moved }); save(`Updated lead ${l.name}`); }
    else { S.leads.push({ ...o, value, id: uid(), created: now, moved: now }); save(`Added lead ${o.name} (${o.business})`); }
  } else if (kind === "client") {
    const c = S.clients.find((x) => x.id === id);
    if (c) { const pkgChanged = c.pkg !== o.pkg; Object.assign(c, o, { fee: +o.fee, ended: o.status === "ended" ? c.ended || today() : undefined }); if (pkgChanged) c.deliverables = deliverablesFor(o.pkg); save(`Updated client ${c.business}`); }
    else { S.clients.push({ ...o, fee: +o.fee, id: uid(), deliverables: deliverablesFor(o.pkg) }); save(`Added client ${o.business}`); }
  } else if (kind === "invoice") {
    const i = S.invoices.find((x) => x.id === id);
    if (i) { Object.assign(i, o, { amount: +o.amount }); save(`Updated invoice ${i.no}`); }
    else { const no = nextInvoiceNo(); S.invoices.push({ ...o, amount: +o.amount, id: uid(), no }); save(`Created invoice ${no} for ${clientName(o.clientId)}`); }
  } else if (kind === "task") {
    const t = S.tasks.find((x) => x.id === id);
    if (t) { Object.assign(t, o); save(`Updated task`); } else { S.tasks.push({ ...o, id: uid(), done: false, created: now }); save(`Added task: ${o.title}`); }
  } else if (kind === "member") {
    const m = S.team.find((x) => x.id === id);
    if (m) { Object.assign(m, o); save(`Updated ${m.name}`); } else { S.team.push({ ...o, id: uid() }); save(`Added ${o.name} to the team`); }
  }
  closeDrawer();
}

let undoBuf: { kind: string; item: any; idx: number } | null = null;
function del(ref: string) {
  const [kind, id] = ref.split(":");
  const key = ({ lead: "leads", client: "clients", invoice: "invoices", task: "tasks", member: "team", keyword: "keywords" } as any)[kind] as keyof Store;
  const arr = S[key] as any[]; const idx = arr.findIndex((x) => x.id === id); if (idx < 0) return;
  const [item] = arr.splice(idx, 1);
  undoBuf = { kind: key, item, idx };
  save(`Deleted ${kind} ${item.name || item.business || item.no || item.title || ""}`);
  closeDrawer();
  toast(`Deleted`, "Undo");
}

// ---------- toast and tooltip ----------
let toastTimer = 0;
function toast(msg: string, action?: string) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button class="btn sm" data-undo>${action}</button>` : ""}`;
  t.classList.add("show"); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => t.classList.remove("show"), 5000);
}
const tip = $("#tip");
function showTip(e: MouseEvent, raw: string) {
  if (!raw.includes("|")) tip.innerHTML = `<span style="font-size:12.5px;color:var(--chrome)">${esc(raw)}</span>`;
  else { const [a, b, c] = raw.split("|"); tip.innerHTML = `<span class="meta">${esc(a)}</span><strong class="num">${esc(b || "")}</strong>${c ? `<span class="muted" style="font-size:12.5px">${esc(c)}</span>` : ""}`; }
  tip.classList.add("show");
  const r = tip.getBoundingClientRect();
  tip.style.left = Math.min(innerWidth - r.width - 10, e.clientX + 14) + "px"; tip.style.top = Math.max(10, e.clientY - r.height - 12) + "px";
}

// ---------- events ----------
document.addEventListener("click", (e) => {
  const el = e.target as HTMLElement;
  const q = (s: string) => el.closest(s) as HTMLElement | null;
  if (q("[data-close]")) return closeDrawer();
  if (q("[data-pclose]")) return closePalette();
  let x: HTMLElement | null;
  if ((x = q("[data-undo]")) && undoBuf) { (S[undoBuf.kind as keyof Store] as any[]).splice(undoBuf.idx, 0, undoBuf.item); undoBuf = null; save("Undid delete"); $("#toast").classList.remove("show"); return; }
  if ((x = q("[data-new]"))) return newItem(x.dataset.new!, x.dataset.client);
  if ((x = q("[data-save]"))) return saveRecord(x.dataset.save!, x.dataset.id || "");
  if ((x = q("[data-del]"))) return del(x.dataset.del!);
  if ((x = q("[data-paid]"))) { const i = S.invoices.find((v) => v.id === x!.dataset.paid); if (i) { i.paid = today(); save(`Marked ${i.no} paid`); closeDrawer(); toast(`${i.no} marked paid`); } return; }
  if ((x = q("[data-convert]"))) { const l = S.leads.find((v) => v.id === x!.dataset.convert); if (l) { const pkg = PKGS.includes(l.interest || "") ? l.interest! : "Custom"; closeDrawer(); setTimeout(() => editClient(undefined, { business: l.business, contact: l.name, email: l.email, country: l.country, pkg, fee: l.valueType === "once" ? "" : l.value ?? "" }), 300); } return; }
  if ((x = q("[data-act]"))) {
    const [k, id] = x.dataset.act!.split(":");
    if (k === "post") { S.content[id] = "scheduled"; save(`Marked ${id} scheduled`); return; }
    if (k === "view") { location.hash = id; return; }
    return openRef(k, id);
  }
  if ((x = q("[data-post]"))) { e.stopPropagation(); S.content[x.dataset.post!] = x.dataset.st!; save(`${x.dataset.post} → ${x.dataset.st}`); return; }
  if ((x = q("[data-pf]"))) { pipeFilter = x.dataset.pf!; render(); return; }
  if ((x = q("[data-tf]"))) { taskFilter = x.dataset.tf!; render(); return; }
  if ((x = q("[data-done]"))) { e.stopPropagation(); const t = S.tasks.find((v) => v.id === x!.dataset.done); if (t) { t.done = (x as HTMLInputElement).checked; save(`${t.done ? "Done" : "Reopened"}: ${t.title}`); } return; }
  if ((x = q("[data-deliv]"))) { const [cid, i] = x.dataset.deliv!.split(":"); const c = S.clients.find((v) => v.id === cid); if (c) { c.deliverables[+i].done = (x as HTMLInputElement).checked; x.closest(".check")?.classList.toggle("done", c.deliverables[+i].done); localStorage.setItem(KEY, JSON.stringify(S)); render(); } return; }
  if ((x = q("[data-stage]"))) { location.hash = "pipeline"; return; }
  if ((x = q("[data-cmd]"))) return cmd(x.dataset.cmd!);
  if ((x = q("[data-open]"))) { const [k, id] = x.dataset.open!.split(":"); return openRef(k, id); }
  if (q("#open-palette")) return openPalette();
  if (q("#open-menu")) { document.documentElement.classList.toggle("side-open"); return; }
  if (q("#side-scrim") || q("#nav a")) document.documentElement.classList.remove("side-open");
  if (q("#rail-btn")) { const on = document.documentElement.classList.toggle("rail"); localStorage.setItem("nb-admin-rail", on ? "1" : "0"); $("#rail-btn").setAttribute("aria-pressed", String(on)); $("#rail-btn").setAttribute("aria-label", on ? "Expand sidebar" : "Collapse sidebar"); return; }
});
document.addEventListener("input", (e) => {
  const el = e.target as HTMLInputElement;
  if (el.dataset.q === "pipe") { pipeQuery = el.value; const pos = el.selectionStart; render(); const n = $<HTMLInputElement>('[data-q="pipe"]'); n.focus(); n.setSelectionRange(pos, pos); }
});
document.addEventListener("change", (e) => {
  const el = e.target as HTMLInputElement;
  if (el.matches("[data-import]") && el.files?.[0]) {
    el.files[0].text().then((t) => { try { const d = JSON.parse(t); if (d.v !== 1) throw 0; if (!confirm("Replace the data in this browser with the imported file?")) return; S = { ...empty(), ...d }; save("Imported data"); toast("Imported"); } catch { toast("That file is not a Neboolyte admin export"); } });
  }
});
document.addEventListener("mouseover", (e) => {
  const el = (e.target as HTMLElement).closest("[data-tip],[data-tip-loop]") as HTMLElement | null;
  if (el) showTip(e as MouseEvent, el.dataset.tipLoop || el.dataset.tip!);
});
document.addEventListener("mousemove", (e) => { if (tip.classList.contains("show") && (e.target as HTMLElement).closest("[data-tip],[data-tip-loop]")) { const r = tip.getBoundingClientRect(); tip.style.left = Math.min(innerWidth - r.width - 10, e.clientX + 14) + "px"; tip.style.top = Math.max(10, e.clientY - r.height - 12) + "px"; } });
document.addEventListener("mouseout", (e) => { if ((e.target as HTMLElement).closest("[data-tip],[data-tip-loop]")) tip.classList.remove("show"); });

// Drag and drop on the board.
let dragId = "";
document.addEventListener("dragstart", (e) => { const c = (e.target as HTMLElement).closest("[data-drag]") as HTMLElement | null; if (!c) return; dragId = c.dataset.drag!; c.classList.add("dragging"); e.dataTransfer?.setData("text/plain", dragId); });
document.addEventListener("dragend", () => { $$(".dragging").forEach((n) => n.classList.remove("dragging")); $$(".col.over").forEach((n) => n.classList.remove("over")); });
document.addEventListener("dragover", (e) => { const col = (e.target as HTMLElement).closest("[data-drop]") as HTMLElement | null; if (!col) return; e.preventDefault(); $$(".col.over").forEach((n) => n !== col && n.classList.remove("over")); col.classList.add("over"); });
document.addEventListener("drop", (e) => {
  const col = (e.target as HTMLElement).closest("[data-drop]") as HTMLElement | null; if (!col || !dragId) return; e.preventDefault();
  const l = S.leads.find((x) => x.id === dragId); const st = col.dataset.drop as Stage;
  if (l && l.stage !== st) { const from = STAGES.find((s) => s.id === l.stage)!.name; l.stage = st; l.moved = new Date().toISOString(); save(`${l.name}: ${from} → ${STAGES.find((s) => s.id === st)!.name}`); if (st === "won") toast(`${l.name} won`, undefined); }
  dragId = "";
});

function openRef(k: string, id: string) {
  if (k === "keyword") return editKeyword(id);
  if (k === "lead") editLead(id); else if (k === "client") editClient(id); else if (k === "invoice") editInvoice(id); else if (k === "task") editTask(id); else if (k === "member") editMember(id);
  else if (k === "post") location.hash = "content";
}
function newItem(kind: string, clientId?: string) {
  if (kind === "lead") editLead(); else if (kind === "client") editClient(); else if (kind === "invoice") editInvoice(undefined, clientId); else if (kind === "task") editTask(); else if (kind === "member") editMember(); else if (kind === "keyword") editKeyword(); else if (kind === "post-new") newPost();
}
function cmd(c: string) {
  if (c === "export") {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: "application/json" }));
    a.download = `neboolyte-admin-${today()}.json`; a.click(); URL.revokeObjectURL(a.href); toast("Exported");
  } else if (c === "reset") {
    if (confirm("Erase every lead, client, invoice, task and team member in this browser? Export first if you need a copy. This cannot be undone.")) { S = empty(); save(); toast("Erased"); }
  } else if (c === "save-ai") { S.settings.aiEndpoint = $<HTMLInputElement>("#ai-ep").value.trim(); save("Saved Neboolyte AI endpoint"); toast("Saved"); }
  else if (c === "test-ai") {
    const u = $<HTMLInputElement>("#ai-ep").value.trim(); if (!u) return toast("Add the URL first");
    fetch(u, { credentials: "include" }).then((r) => r.json()).then((d) => toast(`Connected · ${Array.isArray(d) ? d.length + " rows" : "JSON received"}`)).catch(() => toast("Could not read JSON from that URL"));
  } else if (c === "copy-remind") { navigator.clipboard.writeText($<HTMLTextAreaElement>("#remind").value).then(() => toast("Reminder copied")); }
}

// ---------- command palette ----------
const pal = $("#palette"), pin = $<HTMLInputElement>("#palette-input"), plist = $("#palette-list");
let pItems: { label: string; hint: string; run: () => void }[] = []; let pSel = 0;
function paletteItems(q: string) {
  const items: typeof pItems = [
    ...VIEWS.map((v) => ({ label: `Go to ${v.name}`, hint: `G ${v.key.toUpperCase()}`, run: () => (location.hash = v.id) })),
    { label: "New lead", hint: "Action", run: () => editLead() }, { label: "New client", hint: "Action", run: () => editClient() },
    { label: "New invoice", hint: "Action", run: () => editInvoice() }, { label: "New task", hint: "Action", run: () => editTask() },
    { label: "Export data", hint: "Action", run: () => cmd("export") },
    ...S.leads.map((l) => ({ label: `${l.name} · ${l.business}`, hint: "Lead", run: () => editLead(l.id) })),
    ...S.clients.map((c) => ({ label: c.business, hint: "Client", run: () => editClient(c.id) })),
    ...S.invoices.map((i) => ({ label: `${i.no} · ${clientName(i.clientId)}`, hint: "Invoice", run: () => editInvoice(i.id) })),
    ...S.tasks.map((t) => ({ label: t.title, hint: "Task", run: () => editTask(t.id) })),
    ...schedule.map((p) => ({ label: `${p.id} · ${p.title}`, hint: "Post", run: () => (location.hash = "content") })),
  ];
  const s = q.toLowerCase().trim();
  if (s) return items.filter((i) => s.split(/\s+/).every((w) => (i.label + " " + i.hint).toLowerCase().includes(w))).slice(0, 40);
  // Empty: what you most likely want, with no typing (Linear's pattern).
  const recent = recentItems().slice(0, 5);
  const suggested = needs().slice(0, 4).map((n) => ({ label: n.t, hint: n.label, run: () => { const [k, id] = n.act.split(":"); if (k === "post") { S.content[id] = "scheduled"; save(`Marked ${id} scheduled`); } else if (k === "view") location.hash = id; else openRef(k, id); } }));
  const grp = (t: string) => ({ label: t, hint: "", run: () => {}, group: true } as any);
  return [...(recent.length ? [grp("Recent"), ...recent] : []), ...(suggested.length ? [grp("Suggested"), ...suggested] : []), grp("Go to"), ...items.slice(0, VIEWS.length), grp("Create"), ...items.slice(VIEWS.length, VIEWS.length + 5)];
}
function drawPalette() {
  pItems = paletteItems(pin.value);
  if ((pItems[pSel] as any)?.group) pSel = pItems.findIndex((x: any) => !x.group);
  pSel = Math.min(Math.max(pSel, 0), Math.max(0, pItems.length - 1));
  plist.innerHTML = pItems.map((it: any, i) => it.group ? `<li class="grp" role="presentation">${esc(it.label)}</li>` : `<li role="option" aria-selected="${i === pSel}" data-pi="${i}"><span>${esc(it.label)}</span><span class="meta">${esc(it.hint)}</span></li>`).join("") || `<li><span class="muted">No match</span></li>`;
}
const stepSel = (dir: number) => { let i = pSel; do { i = Math.min(pItems.length - 1, Math.max(0, i + dir)); } while ((pItems[i] as any)?.group && i > 0 && i < pItems.length - 1); if (!(pItems[i] as any)?.group) pSel = i; drawPalette(); };
function openPalette() { pal.setAttribute("aria-hidden", "false"); pin.value = ""; pSel = 0; drawPalette(); pin.focus(); }
function closePalette() { pal.setAttribute("aria-hidden", "true"); }
pin.addEventListener("input", () => { pSel = 0; drawPalette(); });
plist.addEventListener("click", (e) => { const li = (e.target as HTMLElement).closest("[data-pi]") as HTMLElement | null; if (li) { closePalette(); pItems[+li.dataset.pi!].run(); } });
pin.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") { stepSel(1); e.preventDefault(); }
  else if (e.key === "ArrowUp") { stepSel(-1); e.preventDefault(); }
  else if (e.key === "Enter" && pItems[pSel]) { closePalette(); pItems[pSel].run(); }
});

// ---------- keyboard ----------
let gPending = 0;
document.addEventListener("keydown", (e) => {
  const typing = (e.target as HTMLElement).closest("input, textarea, select");
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); pal.getAttribute("aria-hidden") === "false" ? closePalette() : openPalette(); return; }
  if (e.key === "Escape") { closePalette(); closeDrawer(); document.documentElement.classList.remove("side-open"); return; }
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "/") { e.preventDefault(); openPalette(); return; }
  if (gPending && Date.now() - gPending < 1200) { const v = VIEWS.find((x) => x.key === e.key.toLowerCase()); gPending = 0; if (v) location.hash = v.id; return; }
  if (e.key === "g") { gPending = Date.now(); return; }
  if (e.key === "n") { const m: Record<string, string> = { today: "lead", pipeline: "lead", clients: "client", billing: "invoice", tasks: "task", settings: "member", seo: "keyword" }; if (m[route]) { e.preventDefault(); newItem(m[route]); } }
});

// ---------- routing ----------
function go() {
  const h = location.hash.slice(1); route = VIEWS.some((v) => v.id === h) ? h : h === "catalogue" ? "website" : "today";
  if (h === "catalogue") webTab = "offer";
  editorDirty = false; closeDrawer(); render(); window.scrollTo({ top: 0 });
  if (route === "inbox" && srv?.auth && inbox.status !== "loading") loadInbox();
  if (route === "website" && srv?.auth && webTab === "changes") loadCommits();
}
addEventListener("hashchange", go);
addEventListener("storage", (e) => { if (e.key === KEY) { S = load(); render(); } });
go();
loadStatus();
// Rail tooltips live outside the sidebar (its backdrop-filter would clip fixed children).
{ const rt = document.createElement("div"); rt.className = "rail-tip"; document.body.appendChild(rt);
  document.addEventListener("mouseover", (e) => {
    const el = (e.target as HTMLElement).closest(".side [data-label]") as HTMLElement | null;
    if (!el || !document.documentElement.classList.contains("rail") || innerWidth <= 900) { rt.classList.remove("show"); return; }
    const r = el.getBoundingClientRect(); const side = $("#side").getBoundingClientRect();
    rt.textContent = el.dataset.label!; rt.style.left = side.right + 10 + "px"; rt.style.top = r.top + r.height / 2 - 14 + "px"; rt.classList.add("show");
  }); }
{ const c = document.getElementById("calm") as HTMLInputElement; c.checked = document.documentElement.classList.contains("calm");
  c.addEventListener("change", () => { document.documentElement.classList.toggle("calm", c.checked); localStorage.setItem("nb-calm", c.checked ? "1" : "0"); render(); });
  const rb = $("#rail-btn"); const on = document.documentElement.classList.contains("rail"); rb.setAttribute("aria-pressed", String(on)); rb.setAttribute("aria-label", on ? "Expand sidebar" : "Collapse sidebar"); }
setInterval(() => { if (srv?.auth && srv.configured.mail && document.visibilityState === "visible") loadInbox(true); }, 120000);
