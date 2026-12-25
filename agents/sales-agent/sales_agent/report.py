"""The daily digest page and the weekly pipeline summary."""
from __future__ import annotations

import html
import json
import re
from datetime import date, timedelta
from urllib.parse import quote

from . import db

DIGESTS = db.ROOT / "digests"
REPORTS = db.ROOT / "reports"
DIM_LABEL = {"fit": "Fit", "urgency": "Urgency", "ability_to_pay": "Can pay", "untapped": "Untapped"}
CH_LABEL = {"whatsapp": "WhatsApp", "email": "Email", "forum_reply": "Public reply", "tender_form": "Tender",
            "linkedin_manual": "LinkedIn (by hand)", "phone": "Phone call",
            "listing": "Through their listing"}
STAGE_LABEL = {"new": "New", "contacted": "Contacted", "replied": "Replied", "call_booked": "Call booked",
               "won": "Won", "lost": "Lost"}

CSS = """
:root{--bg:#0C0D11;--s1:#121318;--s2:#1A1B22;--line:#22242D;--tx:#EEF2F6;--tx2:#C9CFD8;--mut:#8A8F9C;
--ind:#4650F5;--ind2:#6E76FF;--lem:#DFFF3C;--warn:#FF8A6B}
q{quotes:none}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:15px/1.5 Inter,-apple-system,system-ui,sans-serif}
.wrap{max-width:980px;margin:0 auto;padding:28px 20px 80px}
h1{font-size:22px;margin:0;font-weight:600;letter-spacing:-.01em}h2{font-size:15px;font-weight:600;margin:40px 0 12px;color:var(--tx2)}
.mono{font-family:"Geist Mono",ui-monospace,Menlo,monospace;font-size:12.5px;color:var(--mut)}
.top{display:flex;justify-content:space-between;align-items:baseline;gap:16px;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:14px}
.stats span{margin-left:14px}.stats b{color:var(--tx);font-weight:500}
.card{background:var(--s1);border:1px solid var(--line);border-radius:12px;padding:18px;margin:12px 0}
.head{display:flex;justify-content:space-between;gap:12px;align-items:baseline}
.biz{font-weight:600;font-size:16px}.sub{color:var(--mut);font-size:13px}
.tier{font-size:12px;padding:2px 9px;border-radius:99px;border:1px solid var(--line);color:var(--tx2);white-space:nowrap}
.tier.hot{color:#0C0D11;background:var(--lem);border-color:var(--lem)}
.dims{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}
.dim{background:var(--s2);border-radius:8px;padding:8px 10px;font-size:12.5px}.dim b{display:block;font-size:12px;color:var(--mut);font-weight:500}
.dim .v{font-size:15px;color:var(--tx)}.dim q{color:var(--tx2);display:block;margin-top:2px}
.found{font-size:13px;color:var(--tx2);border-left:2px solid var(--line);padding-left:10px;margin:10px 0}
a{color:var(--ind2)}textarea,input[type=text]{width:100%;background:var(--bg);color:var(--tx);border:1px solid var(--line);border-radius:8px;padding:10px;font:14px/1.5 inherit}
textarea{min-height:120px;resize:vertical}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center}
button,.btn{background:var(--s2);color:var(--tx);border:1px solid var(--line);border-radius:8px;padding:7px 13px;font:13px inherit;cursor:pointer;text-decoration:none}
button.go,.btn.go{background:var(--ind);border-color:var(--ind);color:#fff}button.skip{color:var(--mut)}
.guard{font-size:12px;color:var(--warn);margin-top:6px;white-space:pre-wrap}
.why{font-size:12.5px;color:var(--mut);margin-top:6px}
table{width:100%;border-collapse:collapse;font-size:13px}td,th{padding:7px 8px;border-bottom:1px solid var(--line);text-align:left}th{color:var(--mut);font-weight:500}
.pipe{display:flex;gap:10px;flex-wrap:wrap}.pipe div{background:var(--s1);border:1px solid var(--line);border-radius:10px;padding:10px 14px;min-width:110px}
.pipe b{display:block;font-size:20px}.pipe span{font-size:12px;color:var(--mut)}
.note{background:var(--s1);border:1px solid var(--line);border-left:3px solid var(--warn);border-radius:8px;padding:10px 14px;font-size:13.5px;margin-top:14px}
select{background:var(--bg);color:var(--tx);border:1px solid var(--line);border-radius:6px;padding:4px}
details summary{cursor:pointer;color:var(--tx2)}
"""


def e(s) -> str:
    return html.escape("" if s is None else str(s))


def _wa_number(phone: str | None) -> str | None:
    if not phone:
        return None
    d = re.sub(r"\D", "", phone)
    if d.startswith("00"):
        d = d[2:]
    if d.startswith("0") and len(d) in (9, 10):
        d = "971" + d[1:]
    return d if len(d) >= 10 else None


def _spend(con) -> tuple[float, float]:
    today = date.today().isoformat()
    month = today[:7]
    t = con.execute("SELECT COALESCE(SUM(usd),0) FROM spend WHERE substr(ts,1,10)=?", (today,)).fetchone()[0]
    m = con.execute("SELECT COALESCE(SUM(usd),0) FROM spend WHERE substr(ts,1,7)=?", (month,)).fetchone()[0]
    return float(t), float(m)


def _dims(lead) -> str:
    sig = json.loads(lead["signals"] or "{}").get("dims", {})
    cells = []
    for d, label in DIM_LABEL.items():
        v = sig.get(d) or {}
        s = v.get("score")
        val = "unknown" if s is None else f"{s}/3"
        ev = f"<q>“{e(v.get('evidence', '').strip(chr(34)+chr(39)+'“”'))}”</q>" if v.get("evidence") else "<q>no evidence in source</q>"
        cells.append(f"<div class=dim><b>{label}</b><span class=v>{val}</span>{ev}</div>")
    return f"<div class=dims>{''.join(cells)}</div>"


def _lead_head(lead) -> str:
    where = " · ".join(x for x in (lead["sector"], lead["city"], lead["country"]) if x)
    tier = lead["tier"] or "new"
    src = lead["source_url"]
    src_link = (f"<a href='{e(src)}' target=_blank rel=noopener>source</a>" if src.startswith("http")
                else f"<span title='{e(src)}'>from Arfan's research file, re-check the listing first</span>")
    return (f"<div class=head><div><div class=biz>{e(lead['business'])}</div><div class=sub>{e(where)} · "
            f"found via {e(lead['source'])} · {src_link}</div></div>"
            f"<div><span class='tier {e(tier)}'>{e(tier)} · {e(lead['score'])}</span></div></div>"
            f"<div class=found>{e(lead['found_text'])}</div>"
            f"<div class=mono>{e(lead['tier_reason'] or '')}"
            f"{' · tel ' + e(lead['phone']) if lead['phone'] else ''}{' · ' + e(lead['email']) if lead['email'] else ''}"
            f"{' · site ' + e(lead['website']) if lead['website'] else ''}</div>")


def _send_links(lead, d) -> str:
    links = []
    text = d["body"]
    if d["channel"] == "whatsapp" and (n := _wa_number(lead["phone"])):
        links.append(f"<a class='btn go' target=_blank href='https://wa.me/{n}?text={quote(text)}'>Open in WhatsApp</a>")
    if d["channel"] == "email" and lead["email"]:
        links.append(f"<a class='btn go' href='mailto:{e(lead['email'])}?subject={quote(d['subject'] or '')}&body={quote(text)}'>Open in Mail</a>")
    if d["channel"] in ("forum_reply", "tender_form", "listing") and lead["contact_url"]:
        links.append(f"<a class='btn go' target=_blank href='{e(lead['contact_url'])}'>Open the page</a>")
    if d["channel"] == "phone" and lead["phone"]:
        links.append(f"<a class=btn href='tel:{e(lead['phone'])}'>Call {e(lead['phone'])}</a>")
    links.append(f"<button type=button onclick=\"navigator.clipboard.writeText(document.getElementById('b{d['id']}').value)\">Copy text</button>")
    return "".join(links)


def _draft_card(con, d, token: str | None, approved: bool) -> str:
    lead = con.execute("SELECT * FROM leads WHERE id=?", (d["lead_id"],)).fetchone()
    ro = token is None
    dis = " disabled" if ro else ""
    kind = {"first": "First message", "day3": "Follow-up, day 3", "day7": "Follow-up, day 7"}[d["kind"]]
    subj = (f"<input type=text name=subject value='{e(d['subject'])}'{dis}>" if d["channel"] == "email" else "")
    guard = f"<div class=guard>Fact guard removed:\n{e(d['guard_notes'])}</div>" if d["guard_notes"] else ""
    if ro:
        actions = "<div class=mono>Open the live digest to approve, edit or skip.</div>"
    elif approved:
        actions = (f"<div class=row>{_send_links(lead, d)}"
                   f"<button name=action value=sent class=go>I sent it</button>"
                   f"<button name=action value=unapprove class=skip>Back to drafts</button></div>")
    else:
        actions = ("<div class=row><button name=action value=approve class=go>Approve</button>"
                   "<button name=action value=save>Save edit</button>"
                   "<button name=action value=skip class=skip>Skip</button>"
                   "<button name=action value=lost class=skip>Not a fit, close lead</button></div>")
    return (f"<form class=card method=post action=/act>{_lead_head(lead)}{_dims(lead) if d['kind']=='first' else ''}"
            f"<div class=sub style='margin:10px 0 6px'>{kind} · {CH_LABEL.get(d['channel'], d['channel'])}</div>"
            f"{subj}<textarea id=b{d['id']} name=body{dis}>{e(d['body'])}</textarea>"
            f"<div class=why>Built from: {e(d['why'])}</div>{guard}"
            f"<input type=hidden name=draft_id value={d['id']}><input type=hidden name=token value='{e(token or '')}'>"
            f"{actions}</form>")


def render(con, cfg: dict, token: str | None = None) -> str:
    today = date.today()
    pending = con.execute("SELECT d.* FROM drafts d JOIN leads l ON l.id=d.lead_id WHERE d.status='pending' "
                          "ORDER BY d.kind!='first', l.tier='hot' DESC, l.score DESC").fetchall()
    approved = con.execute("SELECT * FROM drafts WHERE status='approved' ORDER BY decided").fetchall()
    t_spend, m_spend = _spend(con)
    new_today = con.execute("SELECT COUNT(*) FROM leads WHERE substr(first_seen,1,10)=?", (today.isoformat(),)).fetchone()[0]
    last = con.execute("SELECT * FROM runs ORDER BY id DESC LIMIT 1").fetchone()
    stages = {s: 0 for s in db.STAGES}
    for r in con.execute("SELECT stage, COUNT(*) n FROM leads WHERE tier!='excluded' OR tier IS NULL GROUP BY stage"):
        stages[r["stage"]] = r["n"]

    notes = []
    if last and last["status"] == "capped":
        s = json.loads(last["summary"] or "{}")
        notes.append(f"Last run stopped at the spend cap: {e(s.get('stopped'))}. Everything found before that is saved.")
    if last and last["status"] == "no_key":
        notes.append("No Claude API key yet, so leads were found and saved but not qualified or drafted. "
                     "Add the key to agents/sales-agent/.env and run again.")
    if last and last["status"] == "failed":
        notes.append("The last run failed. See the log in agents/sales-agent/logs/.")

    parts = [f"<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
             f"<meta name=robots content=noindex><title>Sales digest · {today:%d %b}</title><style>{CSS}</style></head><body><div class=wrap>",
             f"<div class=top><h1>Today's outreach, {today:%A %d %B}</h1><div class='mono stats'>"
             f"<span><b>{sum(1 for d in pending if d['kind']=='first')}</b> new drafts</span>"
             f"<span><b>{sum(1 for d in pending if d['kind']!='first')}</b> follow-ups due</span>"
             f"<span><b>{new_today}</b> leads found today</span>"
             f"<span>spend <b>US${t_spend:.2f}</b> today · <b>US${m_spend:.2f}</b> of US${cfg['budget']['per_month_usd']:.0f} this month</span></div></div>"]
    parts += [f"<div class=note>{n}</div>" for n in notes]
    if token is None:
        parts.append(f"<div class=note>This is a read-only snapshot. To approve, edit or skip, run "
                     f"<span class=mono>./agent serve</span> and open http://{cfg['agent']['digest_host']}:{cfg['agent']['digest_port']}</div>")

    parts.append("<h2>To approve</h2>")
    parts += [_draft_card(con, d, token, False) for d in pending] or ["<div class=sub>Nothing waiting.</div>"]
    parts.append("<h2>Approved, ready for you to send</h2><div class=sub>Nothing is sent automatically. "
                 "Use the button to open the message, send it yourself, then press “I sent it” so follow-ups are scheduled.</div>")
    parts += [_draft_card(con, d, token, True) for d in approved] or ["<div class=sub>None.</div>"]

    parts.append("<h2>Pipeline</h2><div class=pipe>" + "".join(
        f"<div><b>{stages[s]}</b><span>{STAGE_LABEL[s]}</span></div>" for s in db.STAGES) + "</div>")
    active = con.execute("SELECT * FROM leads WHERE stage NOT IN ('new','lost','won') ORDER BY next_follow_up").fetchall()
    if active:
        rows = []
        for l in active:
            sel = ("".join(f"<option value={s}{' selected' if s==l['stage'] else ''}>{STAGE_LABEL[s]}</option>" for s in db.STAGES))
            ctl = (f"<form method=post action=/stage style='display:flex;gap:6px'><input type=hidden name=token value='{e(token)}'>"
                   f"<input type=hidden name=lead_id value={l['id']}><select name=stage>{sel}</select><button>Save</button></form>"
                   if token else e(STAGE_LABEL[l["stage"]]))
            rows.append(f"<tr><td>{e(l['business'])}</td><td>{e(l['city'])}</td><td>{e(l['next_follow_up'] or '')}</td><td>{ctl}</td></tr>")
        parts.append("<table><tr><th>Lead</th><th>Where</th><th>Next follow-up</th><th>Stage</th></tr>" + "".join(rows) + "</table>")

    waiting = con.execute("SELECT * FROM leads WHERE tier IN ('hot','maybe','park') AND stage='new' "
                          "AND id NOT IN (SELECT lead_id FROM drafts) ORDER BY score DESC LIMIT 60").fetchall()
    if waiting:
        parts.append(f"<h2>Kept for later ({len(waiting)})</h2><details><summary>Qualified leads without drafts yet "
                     "(drafts are written for the best few each day)</summary><table><tr><th>Lead</th><th>Tier</th><th>Score</th><th>Why</th><th>Source</th></tr>")
        parts += [f"<tr><td>{e(l['business'])}<div class=sub>{e(l['sector'])} · {e(l['city'])}</div></td><td>{e(l['tier'])}</td>"
                  f"<td>{e(l['score'])}</td><td>{e(l['tier_reason'])}</td><td><a href='{e(l['source_url'])}' target=_blank>link</a></td></tr>" for l in waiting]
        parts.append("</table></details>")
    excl = con.execute("SELECT * FROM leads WHERE tier='excluded' ORDER BY updated DESC LIMIT 40").fetchall()
    if excl:
        parts.append(f"<h2>Excluded ({len(excl)})</h2><details><summary>Not buyers, with the reason (check these are right)</summary><table>")
        parts += [f"<tr><td>{e(l['business'])}</td><td>{e(l['tier_reason'])}</td><td><a href='{e(l['source_url'])}' target=_blank>link</a></td></tr>" for l in excl]
        parts.append("</table></details>")

    runs = con.execute("SELECT * FROM runs ORDER BY id DESC LIMIT 7").fetchall()
    parts.append("<h2>Recent runs</h2><table><tr><th>Started</th><th>Status</th><th>Cost</th><th>What happened</th></tr>")
    for r in runs:
        s = json.loads(r["summary"] or "{}")
        what = (f"{s.get('new_leads',0)} new, {s.get('seen_again',0)} seen again, {s.get('qualified',0)} qualified, "
                f"{s.get('drafted',0)} drafted" + (f", {len(s.get('errors', []))} errors" if s.get("errors") else ""))
        parts.append(f"<tr><td class=mono>{e(r['started'])}</td><td>{e(r['status'])}</td><td>US${(r['cost_usd'] or 0):.3f}</td><td>{e(what)}</td></tr>")
    parts.append("</table><p class=mono>Map data © OpenStreetMap contributors (ODbL). Web results via Claude web search.</p></div></body></html>")
    return "".join(parts)


def write_snapshot(con, cfg) -> str:
    DIGESTS.mkdir(exist_ok=True)
    p = DIGESTS / f"{date.today().isoformat()}.html"
    p.write_text(render(con, cfg, token=None))
    return str(p)


def weekly(con) -> str:
    end = date.today()
    start = end - timedelta(days=7)
    s = start.isoformat()
    q = lambda sql, *a: con.execute(sql, a).fetchall()
    by_source = q("SELECT source, COUNT(*) n, SUM(tier='hot') hot, SUM(tier='maybe') maybe, SUM(tier='excluded') excl "
                  "FROM leads WHERE first_seen>=? GROUP BY source ORDER BY n DESC", s)
    drafts = {r["status"]: r["n"] for r in q("SELECT status, COUNT(*) n FROM drafts WHERE created>=? GROUP BY status", s)}
    moves = q("SELECT what, COUNT(*) n FROM events WHERE ts>=? AND what LIKE 'stage -> %' GROUP BY what", s)
    stages = q("SELECT stage, COUNT(*) n FROM leads WHERE tier!='excluded' GROUP BY stage")
    spend = con.execute("SELECT COALESCE(SUM(usd),0), COALESCE(SUM(web_searches),0) FROM spend WHERE ts>=?", (s,)).fetchone()
    runs = q("SELECT status, COUNT(*) n FROM runs WHERE started>=? GROUP BY status", s)
    lines = [f"# Sales agent: week to {end:%d %b %Y}", "",
             f"Runs: {', '.join(f'{r['n']} {r['status']}' for r in runs) or 'none'}. "
             f"Spend: US${spend[0]:.2f} ({spend[1]} web searches).", "",
             "## New leads by source", "", "| Source | New | Hot | Maybe | Excluded |", "|---|---|---|---|---|"]
    lines += [f"| {r['source']} | {r['n']} | {r['hot'] or 0} | {r['maybe'] or 0} | {r['excl'] or 0} |" for r in by_source]
    lines += ["", "## Drafts", "", ", ".join(f"{v} {k}" for k, v in drafts.items()) or "none", "",
              "## Pipeline now", "", ", ".join(f"{STAGE_LABEL.get(r['stage'], r['stage'])}: {r['n']}" for r in stages), "",
              "## Stage moves this week", ""]
    lines += [f"- {r['what'].replace('stage -> ', '')}: {r['n']}" for r in moves] or ["- none"]
    lines += ["", "Sources with many leads but no hot ones are candidates to drop or reword in config.toml."]
    REPORTS.mkdir(exist_ok=True)
    p = REPORTS / f"weekly-{end:%G-W%V}.md"
    p.write_text("\n".join(lines) + "\n")
    return str(p)
