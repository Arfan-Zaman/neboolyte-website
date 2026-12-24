"""JSON for the app. Every value comes straight from the lead store; nothing is made up."""
from __future__ import annotations

import json
from datetime import date

from . import db

LEAD_COLS = ("id, business, person, sector, city, country, market, source, source_kind, source_url, website, phone, "
             "email, contact_url, tier, tier_reason, score, fit, urgency, ability_to_pay, untapped, stage, "
             "next_follow_up, first_seen, last_seen, notes")


def _row(r) -> dict:
    return {k: r[k] for k in r.keys()}


def state(con, cfg) -> dict:
    today = date.today().isoformat()
    one = lambda sql, *a: con.execute(sql, a).fetchone()[0]
    last = con.execute("SELECT * FROM runs ORDER BY id DESC LIMIT 1").fetchone()
    return {
        "today": today,
        "leads": one("SELECT COUNT(*) FROM leads"),
        "tiers": {r[0] or "unqualified": r[1] for r in con.execute("SELECT tier, COUNT(*) FROM leads GROUP BY tier")},
        "stages": {s: one("SELECT COUNT(*) FROM leads WHERE stage=? AND COALESCE(tier,'')!='excluded'", s) for s in db.STAGES},
        "found_today": one("SELECT COUNT(*) FROM leads WHERE substr(first_seen,1,10)=?", today),
        "drafts_pending": one("SELECT COUNT(*) FROM drafts WHERE status='pending' AND kind='first'"),
        "followups_due": one("SELECT COUNT(*) FROM drafts WHERE status='pending' AND kind!='first'"),
        "approved": one("SELECT COUNT(*) FROM drafts WHERE status='approved'"),
        "spend_today": round(one("SELECT COALESCE(SUM(usd),0) FROM spend WHERE substr(ts,1,10)=?", today), 4),
        "spend_month": round(one("SELECT COALESCE(SUM(usd),0) FROM spend WHERE substr(ts,1,7)=?", today[:7]), 4),
        "cap_month": cfg["budget"]["per_month_usd"],
        "cap_run": cfg["budget"]["per_run_usd"],
        "last_run": _row(last) | {"summary": json.loads(last["summary"] or "{}")} if last else None,
    }


def leads(con) -> list[dict]:
    out = []
    next_draft = {r["lead_id"]: r for r in con.execute(
        "SELECT lead_id, status, kind, MIN(id) FROM drafts WHERE status IN ('pending','approved') GROUP BY lead_id")}
    for r in con.execute(f"SELECT {LEAD_COLS} FROM leads ORDER BY COALESCE(score,-1) DESC, id DESC"):
        d = _row(r)
        nd = next_draft.get(r["id"])
        d["draft"] = {"status": nd["status"], "kind": nd["kind"]} if nd else None
        out.append(d)
    return out


def lead(con, lead_id: int) -> dict | None:
    r = con.execute("SELECT * FROM leads WHERE id=?", (lead_id,)).fetchone()
    if not r:
        return None
    d = _row(r)
    d["facts"] = json.loads(r["facts"] or "{}")
    d["signals"] = json.loads(r["signals"] or "{}")
    d.pop("dedupe_key", None)
    d["events"] = [_row(e) for e in con.execute("SELECT ts, what FROM events WHERE lead_id=? ORDER BY id", (lead_id,))]
    d["drafts"] = [_row(x) for x in con.execute(
        "SELECT id, kind, channel, subject, body, why, guard_notes, status, due FROM drafts WHERE lead_id=? ORDER BY id", (lead_id,))]
    return d


def drafts(con, status: str) -> list[dict]:
    rows = con.execute(
        f"SELECT d.*, {', '.join('l.' + c.strip() + ' AS lead_' + c.strip() for c in LEAD_COLS.split(','))}, "
        "l.found_text AS lead_found_text, l.signals AS lead_signals "
        "FROM drafts d JOIN leads l ON l.id=d.lead_id WHERE d.status=? "
        "ORDER BY d.kind!='first', l.tier='hot' DESC, l.score DESC", (status,)).fetchall()
    out = []
    for r in rows:
        d = _row(r)
        d["lead_signals"] = json.loads(d["lead_signals"] or "{}")
        out.append(d)
    return out


def runs(con) -> dict:
    rs = []
    for r in con.execute("SELECT * FROM runs ORDER BY id DESC LIMIT 30"):
        x = _row(r)
        x["summary"] = json.loads(r["summary"] or "{}")
        x["steps"] = [_row(s) for s in con.execute(
            "SELECT step, model, COUNT(*) calls, SUM(input_tokens) input_tokens, SUM(output_tokens) output_tokens, "
            "SUM(cache_read_tokens) cache_read, SUM(web_searches) searches, ROUND(SUM(usd),4) usd "
            "FROM spend WHERE run_id=? GROUP BY step, model ORDER BY usd DESC", (r["id"],))]
        rs.append(x)
    days = [_row(d) for d in con.execute(
        "SELECT substr(ts,1,10) day, ROUND(SUM(usd),4) usd, SUM(web_searches) searches FROM spend "
        "GROUP BY day ORDER BY day DESC LIMIT 31")]
    return {"runs": rs, "days": days}
