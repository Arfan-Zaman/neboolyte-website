"""Outreach drafts in Arfan's voice, built only from the lead's real details.

One Claude call per lead writes the first message plus the day-3 and day-7
follow-ups. The code then picks the channel, runs the fact guard on every
message, and stores them as pending drafts for Arfan to approve, edit or skip.
Nothing is ever sent from here.
"""
from __future__ import annotations

import json
from datetime import date, timedelta

from . import db, guard
from .llm import first_json

VOICE = """You write first-contact messages for Arfan, who runs Neboolyte, a small digital growth and AI agency
(websites, Google Business Profile and local SEO, AI-search visibility, Google and Meta ads, social content, AI agents
that answer calls and WhatsApp and book customers). Website: neboolyte.com. The free AI Growth Check is at neboolyte.com/quote.

How Arfan writes:
- Plain, honest, short. Like a real person typing, not a marketing email. Friendly, never pushy.
- Opens with the one real, specific thing he noticed about them (from the lead data only), in his own words.
- Gives one concrete idea of what could help, then one easy next step: a 15-minute call, or the free Growth Check.
- No prices. No guarantees, no results promises, no client counts, no "we've helped", no rankings.
- Never invent a fact. If a detail is not in the lead data, do not mention it. Don't pretend to have visited them.
  For map or directory data, say "your listing shows ...", never "you have no website".
- No flattery, no buzzwords, no em dashes, no exclamation marks, no emojis, no "I hope this finds you well",
  no "I came across", no "I wanted to reach out".
- Never say where Neboolyte or Arfan is based, and never call Neboolyte "local". It works with clients in many countries.
- Sign off as "Arfan, Neboolyte" and nothing else.

Channels:
- whatsapp: 2-4 short sentences. Say who he is in the first line.
- email: subject under 7 words, body under 110 words, last line: "If this isn't useful, just reply 'no' and I won't write again."
- forum_reply: a genuinely helpful public answer to their question first (3-6 sentences of real advice), then at most
  one sentence saying he does this work and they can message him. No link unless it directly helps.
- tender_form: a short expression of interest naming the tender, what Neboolyte would deliver, and asking for the
  full documents or a clarification call.
- listing: Arfan will use whatever contact the listing page shows (its message form or number). 2-4 short
  sentences, same style as whatsapp.
- linkedin_manual: under 280 characters, no link, no price.

Follow-ups (day3, day7): one or two sentences each, a gentle nudge that adds one new useful point, never guilt.
The day7 message says it is the last note unless they want to talk.
Write in English."""

SCHEMA = {
    "type": "object",
    "properties": {
        "subject": {"type": "string", "description": "email only; else empty"},
        "first": {"type": "string"},
        "day3": {"type": "string"},
        "day7": {"type": "string"},
        "why": {"type": "string", "description": "one line: which real detail from the lead the message uses"},
    },
    "required": ["subject", "first", "day3", "day7", "why"],
    "additionalProperties": False,
}


def channel_for(r) -> str:
    kind = r["source_kind"]
    if kind == "forum":
        return "forum_reply"
    if kind == "tender":
        return "tender_form"
    if r["email"]:
        return "email"
    if r["phone"] and (r["market"] == "UAE" or (r["phone"] or "").startswith("+971")):
        return "whatsapp"
    if r["phone"]:
        return "phone"
    if json.loads(r["facts"] or "{}").get("linkedin"):
        return "linkedin_manual"   # only when a real LinkedIn page is on record; Arfan sends it by hand
    return "listing"


def lead_facts(r) -> str:
    sig = json.loads(r["signals"] or "{}")
    data = {
        "business": r["business"], "person": r["person"], "sector": r["sector"], "city": r["city"],
        "country": r["country"], "found_via": r["source_kind"], "source_url": r["source_url"],
        "what_the_source_says": r["found_text"], "website_shown": r["website"] or "none shown",
        "facts": json.loads(r["facts"] or "{}"), "best_angle": sig.get("angle", ""),
    }
    return json.dumps(data, ensure_ascii=False, indent=1)


def draft_for(claude, cfg: dict, con, r) -> int:
    ch = channel_for(r)
    facts = lead_facts(r)
    resp = claude.create(step="draft", model=cfg["models"]["draft"], effort=cfg["models"]["draft_effort"],
                         max_tokens=6000, est_input=2500, fallback=True,
                         system=[{"type": "text", "text": VOICE, "cache_control": {"type": "ephemeral"}}],
                         messages=[{"role": "user", "content": f"Channel: {ch}\nLead data:\n{facts}"}],
                         output_config={"format": {"type": "json_schema", "schema": SCHEMA}})
    if resp.stop_reason not in ("end_turn", "stop_sequence"):
        db.log_event(con, r["id"], f"draft not written: {resp.stop_reason}")
        return 0
    d = first_json(resp)
    today = date.today()
    n = 0
    for kind, due in (("first", today), ("day3", None), ("day7", None)):
        body, removed = guard.clean(d[kind], facts)
        if not body:
            continue
        subj = guard.clean(d["subject"], facts)[0] if ch == "email" and kind == "first" else None
        con.execute(
            "INSERT INTO drafts (lead_id, kind, channel, subject, body, why, guard_notes, status, due, created)"
            " VALUES (?,?,?,?,?,?,?,?,?,?)",
            (r["id"], kind, ch, subj, body, d["why"], "\n".join(removed) or None,
             "pending" if kind == "first" else "waiting", due.isoformat() if due else None, db.now()))
        n += 1
    db.log_event(con, r["id"], f"drafted {n} messages for {ch}")
    con.commit()
    return n


def schedule_followups(con, lead_id: int, sent_on: date) -> None:
    """Called when Arfan marks the first message sent: day-3 and day-7 drafts become due."""
    for kind, days in (("day3", 3), ("day7", 7)):
        con.execute("UPDATE drafts SET due=? WHERE lead_id=? AND kind=? AND status='waiting'",
                    ((sent_on + timedelta(days=days)).isoformat(), lead_id, kind))


def release_due_followups(con) -> int:
    """Follow-ups whose day has come move into the approval queue, unless the lead replied or closed."""
    today = date.today().isoformat()
    cur = con.execute(
        "UPDATE drafts SET status='pending' WHERE status='waiting' AND due IS NOT NULL AND due<=? "
        "AND lead_id IN (SELECT id FROM leads WHERE stage='contacted')", (today,))
    return cur.rowcount


REDRAFT_SCHEMA = {
    "type": "object",
    "properties": {"subject": {"type": "string"}, "body": {"type": "string"}},
    "required": ["subject", "body"],
    "additionalProperties": False,
}


def redraft(claude, cfg: dict, con, draft_id: int, instruction: str) -> str:
    """Rewrite one draft following Arfan's instruction from the admin. Same voice, same fact guard."""
    d = con.execute("SELECT * FROM drafts WHERE id=?", (draft_id,)).fetchone()
    if not d:
        return "draft not found"
    r = con.execute("SELECT * FROM leads WHERE id=?", (d["lead_id"],)).fetchone()
    facts = lead_facts(r)
    ask = (f"Channel: {d['channel']}\nMessage type: {d['kind']}\nLead data:\n{facts}\n\n"
           f"Current draft:\n{d['body']}\n\nArfan's instruction for the rewrite: {instruction or 'make it better'}\n"
           "Rewrite the message following the instruction and all the rules. Do not add facts that are not in the lead data. "
           "subject is only for email; else empty.")
    resp = claude.create(step="redraft", model=cfg["models"]["draft"], effort=cfg["models"]["draft_effort"],
                         max_tokens=4000, est_input=2500, fallback=True,
                         system=[{"type": "text", "text": VOICE, "cache_control": {"type": "ephemeral"}}],
                         messages=[{"role": "user", "content": ask}],
                         output_config={"format": {"type": "json_schema", "schema": REDRAFT_SCHEMA}})
    if resp.stop_reason not in ("end_turn", "stop_sequence"):
        con.execute("UPDATE drafts SET status='pending' WHERE id=?", (draft_id,))
        return f"not rewritten ({resp.stop_reason})"
    out = first_json(resp)
    body, removed = guard.clean(out["body"], facts)
    subj = guard.clean(out["subject"], facts)[0] if d["channel"] == "email" and out["subject"] else d["subject"]
    con.execute("UPDATE drafts SET body=?, subject=?, guard_notes=?, status=? WHERE id=?",
                (body or d["body"], subj, "\n".join(removed) or None,
                 "pending" if d["status"] in ("pending", "redrafting") else d["status"], draft_id))
    db.log_event(con, d["lead_id"], f"draft {draft_id} rewritten: {instruction[:120]}")
    return "rewritten"
