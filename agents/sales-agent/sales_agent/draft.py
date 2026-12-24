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
- If the lead data has a site_check, those are measured facts about their own website (checked on that date):
  you may use one of them as the hook, worded as what the check found ("when I opened your site on my phone...").
  Never claim more than the check shows, and do not list several faults. The check read only their HOME PAGE:
  say "on the home page", never "anywhere on your site". Do not call a business new, small, growing or busy
  unless the lead data says so.
- If the lead data has an audit, it is the analysis of their public presence: build the message on its best_gap,
  mention the evidence the way the audit states it ("your listing on <site> shows ..."), open with their strength
  if there is one, and offer what the audit's offer says. One gap only.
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
- bid: a proposal Arfan posts on the job site in answer to their job post. Under 120 words: show he read their
  post (name the business type and what they asked for), say how he would do it in two or three plain steps, ask one
  question that matters for the job, and offer a short call. No price unless their post shows a budget (then say
  whether the job fits it). No links.
- listing: Arfan will use whatever contact the listing page shows (its message form or number). 2-4 short
  sentences, same style as whatsapp.
- phone: a call script, not a text. Three short lines he can say: who he is, the one thing he noticed, and the
  question that opens the conversation. Then two likely answers with what he says next.
- linkedin_manual: under 280 characters, no link, no price.

Follow-ups (day3, day7): one or two sentences each, a gentle nudge that adds one new useful point, never guilt.
The day7 message says it is the last note unless they want to talk.
Write in English."""

# The hook a first message leads with. Tagged so reply rates can be compared honestly later.
ANGLES = ["no_website", "site_problem", "reviews", "missed_calls", "online_booking", "whatsapp_orders", "content",
          "ads", "ai_search", "tender", "hiring", "their_question", "other"]

SCHEMA = {
    "type": "object",
    "properties": {
        "subject": {"type": "string", "description": "email only; else empty"},
        "first": {"type": "string"},
        "day3": {"type": "string"},
        "day7": {"type": "string"},
        "why": {"type": "string", "description": "one line: which real detail from the lead the message uses"},
        "angle": {"type": "string", "enum": ANGLES, "description": "the one main hook of the first message"},
        "first_arabic": {"type": "string", "description": "Arabic version of the first message, only when asked for; else empty"},
    },
    "required": ["subject", "first", "day3", "day7", "why", "angle", "first_arabic"],
    "additionalProperties": False,
}


# Set from the config at the start of every run and sync. False = never write a first email to someone who has
# not written to us (see [outreach] in config.toml).
COLD_EMAIL = False


def channel_for(r) -> str:
    """How this lead is first contacted. "none" means there is no allowed route yet (for example only an email
    address while cold email is off): the lead waits until a phone number or other route is found."""
    kind = r["source_kind"]
    if kind == "forum":
        return "forum_reply"
    if kind == "request":
        return "bid"
    if kind == "tender":
        return "tender_form"
    if r["email"] and (COLD_EMAIL or kind == "inbound"):
        return "email"
    from . import phones
    phone, info = r["phone"], phones.check(r["phone"], r["country"])
    if info and not info["valid"]:
        phone = None            # not a real number for its country: it must never reach his call list
    mob = db.uae_mobile(phone)
    if phone and (mob is False or (info and info["kind"] == "landline")):
        return "phone"          # a landline cannot receive WhatsApp: the draft becomes his call script
    if phone and (mob or (r["country"] or "").strip().lower() in GULF or phone.replace(" ", "").startswith("+971")):
        return "whatsapp"      # WhatsApp is the normal business channel in the Gulf; elsewhere a call script
    if phone:
        return "phone"
    if json.loads(r["facts"] or "{}").get("linkedin"):
        return "linkedin_manual"   # only when a real LinkedIn page is on record; Arfan sends it by hand
    if (r["contact_url"] or "").startswith("http") and kind in ("directory", "opening", "job"):
        return "listing"
    return "none" if r["email"] else "listing"


def lead_facts(r) -> str:
    sig = json.loads(r["signals"] or "{}")
    data = {
        "business": r["business"], "person": r["person"], "sector": r["sector"], "city": r["city"],
        "country": r["country"], "found_via": r["source_kind"], "source_url": r["source_url"],
        "what_the_source_says": r["found_text"], "website_shown": r["website"] or "none shown",
        "facts": json.loads(r["facts"] or "{}"), "best_angle": sig.get("angle", ""),
    }
    return json.dumps(data, ensure_ascii=False, indent=1)


GULF = {"uae", "united arab emirates", "saudi arabia", "qatar", "kuwait", "bahrain", "oman"}


def wants_arabic(r, ch: str) -> bool:
    """An Arabic version is offered beside the English one for Gulf leads on channels Arfan sends by hand.
    Autopilot emails stay in English: nobody on the team can yet check Arabic before it goes out."""
    return (r["country"] or "").strip().lower() in GULF and ch in ("whatsapp", "phone", "listing")


def _params(cfg: dict, r, con=None) -> tuple[str, str, dict]:
    ch = channel_for(r)
    facts = lead_facts(r)
    ask_ar = ("\nAlso give first_arabic: the same first message in natural Gulf business Arabic (not a word-for-word "
              "translation), same facts, Western digits, the business name as written, signed \"عرفان، Neboolyte\"."
              if wants_arabic(r, ch) else "\nLeave first_arabic empty.")
    return ch, facts, dict(
        model=cfg["models"]["draft"], max_tokens=6000,
        system=[{"type": "text", "text": VOICE + (voice_examples(con, ch) if con is not None else ""),
                 "cache_control": {"type": "ephemeral"}}],
        messages=[{"role": "user", "content": f"Channel: {ch}\nLead data:\n{facts}{ask_ar}"}],
        output_config={"effort": cfg["models"]["draft_effort"], "format": {"type": "json_schema", "schema": SCHEMA}})


def _store(con, r, ch: str, facts: str, d: dict) -> int:
    today = date.today()
    n = 0
    for kind, due in (("first", today), ("day3", None), ("day7", None)):
        if ch == "bid" and kind != "first":
            continue        # a bid cannot be chased on the job site: only the bid itself is kept
        body, removed = guard.clean(d[kind], facts)
        if not body:
            continue
        subj = guard.clean(d["subject"], facts)[0] if ch == "email" and kind == "first" else None
        con.execute(
            "INSERT INTO drafts (lead_id, kind, channel, subject, body, why, guard_notes, status, due, created, angle)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (r["id"], kind, ch, subj, body, d["why"], "\n".join(removed) or None,
             "pending" if kind == "first" else "waiting", due.isoformat() if due else None, db.now(), d.get("angle")))
        if kind == "first" and (d.get("first_arabic") or "").strip():
            # numbers in the Arabic text are checked against the lead data like any other draft
            ar, _ = guard.clean(d["first_arabic"], facts)
            con.execute("UPDATE drafts SET alt_body=? WHERE id=last_insert_rowid()", (ar,))
        n += 1
    db.log_event(con, r["id"], f"drafted {n} messages for {ch}")
    con.commit()
    return n


def draft_for(claude, cfg: dict, con, r) -> int:
    """One lead, straight away, at the normal price (used when the half-price batch is slow or off)."""
    ch, facts, params = _params(cfg, r, con)
    oc = params.pop("output_config")
    effort = oc.pop("effort")
    resp = claude.create(step="draft", effort=effort, est_input=2500, fallback=True, output_config=oc, **params)
    if resp.stop_reason not in ("end_turn", "stop_sequence"):
        db.log_event(con, r["id"], f"draft not written: {resp.stop_reason}")
        return 0
    return _store(con, r, ch, facts, first_json(resp))


# ---------- half-price drafting through the Message Batches API ----------

BATCH_FILE = db.ROOT / "data" / "draft-batch.json"


def submit_batch(claude, cfg: dict, con, rows, log) -> bool:
    """Send all of today's drafts as one batch: the same model and prompt at 50% of the price.
    Results usually arrive within minutes; collect_batch() stores them."""
    from anthropic.types.message_create_params import MessageCreateParamsNonStreaming
    from anthropic.types.messages.batch_create_params import Request
    if not rows:
        return False
    model = cfg["models"]["draft"]
    p = claude.prices[model]
    worst = len(rows) * (2500 * p["input"] + 6000 * p["output"]) / 1e6 * 0.5
    run, month = claude.run_spent(), claude.month_spent()
    if run + worst > claude.caps["per_run_usd"] or month + worst > claude.caps["per_month_usd"]:
        from .llm import BudgetExceeded
        raise BudgetExceeded(f"drafts would cross a cap (up to US${worst:.2f} for {len(rows)} leads)")
    reqs = [Request(custom_id=f"lead-{r['id']}", params=MessageCreateParamsNonStreaming(**_params(cfg, r, con)[2])) for r in rows]
    batch = claude.client.messages.batches.create(requests=reqs)
    BATCH_FILE.write_text(json.dumps({"id": batch.id, "run_id": claude.run_id, "model": model,
                                      "leads": [r["id"] for r in rows], "created": db.now()}))
    log(f"drafts for {len(rows)} leads sent as a half-price batch ({batch.id})")
    return True


def collect_batch(client, cfg: dict, con, log, prices: dict) -> int | None:
    """Store a finished batch's drafts. Returns leads drafted, or None while it is still processing."""
    if not BATCH_FILE.exists():
        return 0
    meta = json.loads(BATCH_FILE.read_text())
    batch = client.messages.batches.retrieve(meta["id"])
    if batch.processing_status != "ended":
        return None
    p = prices[meta["model"]]
    done = 0
    for res in client.messages.batches.results(meta["id"]):
        lead_id = int(res.custom_id.split("-")[1])
        r = con.execute("SELECT * FROM leads WHERE id=?", (lead_id,)).fetchone()
        if res.result.type != "succeeded" or not r:
            if r:
                db.log_event(con, lead_id, f"batch draft {res.result.type}; it is retried in the next run")
            continue
        msg = res.result.message
        u = msg.usage
        usd = (u.input_tokens * p["input"] + (getattr(u, "cache_creation_input_tokens", 0) or 0) * p["input"] * 1.25
               + (getattr(u, "cache_read_input_tokens", 0) or 0) * p["cache_read"] + u.output_tokens * p["output"]) / 1e6 * 0.5
        con.execute("INSERT INTO spend (run_id, ts, step, model, input_tokens, output_tokens, cache_read_tokens, web_searches, usd)"
                    " VALUES (?,?,?,?,?,?,?,?,?)", (meta["run_id"], db.now(), "draft (batch, half price)", meta["model"],
                                                    u.input_tokens, u.output_tokens, getattr(u, "cache_read_input_tokens", 0) or 0, 0, usd))
        if msg.stop_reason not in ("end_turn", "stop_sequence"):
            db.log_event(con, lead_id, f"draft not written: {msg.stop_reason}")
            continue
        if con.execute("SELECT 1 FROM drafts WHERE lead_id=?", (lead_id,)).fetchone():
            continue
        ch = channel_for(r)
        done += 1 if _store(con, r, ch, lead_facts(r), first_json(msg)) else 0
    con.execute("UPDATE runs SET cost_usd=(SELECT COALESCE(SUM(usd),0) FROM spend WHERE run_id=?) WHERE id=?",
                (meta["run_id"], meta["run_id"]))
    con.commit()
    BATCH_FILE.unlink(missing_ok=True)
    log(f"batch drafts collected: {done} leads")
    return done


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


# ---------- the salesman's second half: answering replies, call prep, learning Arfan's edits ----------

SELL = """What Arfan may say about Neboolyte when answering (nothing beyond this):
- Services: websites, Google Business Profile and local SEO, AI-search visibility, Google and Meta ads, social
  content (the client's staff can film on a phone with our shot list), AI agents that answer calls and WhatsApp and
  book customers, custom systems. Packages are named Starter, Business and Enterprise.
- Prices are never written in a message. If asked, say the price depends on what they need and he will give a clear
  figure on a 15-minute call. Never say "free" about paid work; the AI Growth Check at neboolyte.com/quote is free.
- How he works: one-to-one sessions with the owner first, targets agreed from the client's real numbers, an honest
  review at 3 to 6 months, and he says so himself if it is not paying off. No guaranteed results, rankings or leads.
- He does not name clients or quote results in messages. If asked for examples, offer to show work on the call or
  point to neboolyte.com.
How to answer a reply like a good salesman:
- Answer exactly what they asked first, briefly and honestly. If he cannot do something, say so.
- To book a call they can pick a time at neboolyte.com/book.
- Interested: thank them in a few words and offer two concrete call times to pick from ("tomorrow or Thursday, morning
  or afternoon your time?") or ask the one question needed to prepare.
- "How much?": the price line above, plus what he needs to know to quote properly.
- "Not now" or "we have someone": accept it kindly, leave one useful thought, ask if he may check back in a few
  months. Never argue.
- "Who are you / is this spam?": say plainly who he is and why he wrote, and offer to stop.
- Clear no or "stop": one polite line confirming he will not write again. Nothing else.
- Match their length and tone. No pressure, no fake urgency, no flattery."""

REPLY_SCHEMA = {
    "type": "object",
    "properties": {
        "reading": {"type": "string", "description": "one line: what they are really saying or asking"},
        "intent": {"type": "string", "enum": ["interested", "question", "price", "not_now", "has_provider", "who_are_you", "no", "other"]},
        "subject": {"type": "string"},
        "body": {"type": "string"},
    },
    "required": ["reading", "intent", "subject", "body"],
    "additionalProperties": False,
}

BRIEF_SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "what_we_know": {"type": "array", "items": {"type": "string"}},
        "to_check_on_the_call": {"type": "array", "items": {"type": "string"}},
        "questions_to_ask": {"type": "array", "items": {"type": "string"}},
        "what_to_offer": {"type": "string"},
        "watch_outs": {"type": "array", "items": {"type": "string"}},
        "opening_line": {"type": "string"},
    },
    "required": ["summary", "what_we_know", "to_check_on_the_call", "questions_to_ask", "what_to_offer", "watch_outs", "opening_line"],
    "additionalProperties": False,
}


def thread(con, lead_id: int) -> str:
    """Everything said so far with this lead, oldest first."""
    items = []
    for d in con.execute("SELECT kind, channel, body, decided FROM drafts WHERE lead_id=? AND status='sent' ORDER BY decided", (lead_id,)):
        items.append((d["decided"] or "", f"ARFAN ({d['channel']}): {d['body']}"))
    for e in con.execute("SELECT ts, what FROM events WHERE lead_id=? AND what LIKE 'they replied: %' ORDER BY id", (lead_id,)):
        items.append((e["ts"], "THEM: " + e["what"][len("they replied: "):]))
    for e in con.execute("SELECT ts, what FROM events WHERE lead_id=? AND what LIKE 'they wrote to us: %' ORDER BY id", (lead_id,)):
        items.append((e["ts"], "THEM (through the form on neboolyte.com): " + e["what"][len("they wrote to us: "):]))
    return "\n\n".join(t for _, t in sorted(items))


def voice_examples(con, channel: str, n: int = 4) -> str:
    """Messages Arfan rewrote before approving: the best guide to how he actually writes."""
    rows = con.execute("SELECT final FROM voice_examples WHERE channel=? ORDER BY id DESC LIMIT ?", (channel, n)).fetchall()
    if not rows:
        return ""
    return ("\n\nMessages Arfan edited himself and approved recently. Match their length, rhythm and wording "
            "(the facts in them belong to other leads; do not reuse those):\n" + "\n---\n".join(r["final"] for r in rows))


ENQUIRY_ASK = (
    "They wrote to us first, through the form on neboolyte.com, and nobody has answered them yet. Write Arfan's first "
    "answer: thank them in a few words, answer what they asked, and make the next step easy (two call times to pick "
    "from, or neboolyte.com/book). If they left no message, ask the one question he needs in order to help. Say nothing "
    "about their business beyond what they wrote themselves. They asked to hear from him, so leave out any line about "
    "stopping or not writing again. If the lead data has from_the_form_or_growth_check with a "
    "growth score or diagnosis, that is the result our own Growth Check tool gave them: he may refer to it as 'your "
    "Growth Check', never as something he has checked himself. subject is only for email: short and plain, such as "
    "'Your enquiry to Neboolyte'; else empty.")


def reply(claude, cfg: dict, con, lead_id: int, their_text: str, *, channel: str | None = None, enquiry: bool = False) -> str:
    """Draft Arfan's answer to what they last said. With enquiry=True their words came through the website form and
    are already in the history, so they are not logged again."""
    r = con.execute("SELECT * FROM leads WHERE id=?", (lead_id,)).fetchone()
    if not r:
        return "lead not found"
    if not enquiry:
        db.log_event(con, lead_id, "they replied: " + their_text.strip()[:2000])
    last = con.execute("SELECT channel FROM drafts WHERE lead_id=? AND status='sent' ORDER BY decided DESC LIMIT 1", (lead_id,)).fetchone()
    ch = channel or (last["channel"] if last else channel_for(r))
    facts, convo = lead_facts(r), thread(con, lead_id)
    ask = (f"Today is {date.today():%A %d %B %Y}.\nChannel: {ch}\nLead data:\n{facts}\n\nConversation so far:\n{convo}\n\n" + (ENQUIRY_ASK if enquiry else
           "Write Arfan's answer to their latest message. subject is only for email (keep the thread's subject or 'Re: ...'); else empty."
           + (" This answer goes in the job site's own chat, under the bid he already placed: it is a short chat message, not a "
              "new proposal, and it must not ask them to move to email, phone or WhatsApp, because job sites forbid taking "
              "contact off the site before a contract." if ch == "bid" else "")))
    resp = claude.create(step="reply", model=cfg["models"]["draft"], effort=cfg["models"]["draft_effort"],
                         max_tokens=4000, est_input=3500, fallback=True,
                         system=[{"type": "text", "text": VOICE + "\n\n" + SELL + voice_examples(con, ch),
                                  "cache_control": {"type": "ephemeral"}}],
                         messages=[{"role": "user", "content": ask}],
                         output_config={"format": {"type": "json_schema", "schema": REPLY_SCHEMA}})
    if resp.stop_reason not in ("end_turn", "stop_sequence"):
        return f"reply not drafted ({resp.stop_reason})"
    out = first_json(resp)
    body, removed = guard.clean(out["body"], facts + "\n" + convo)
    con.execute("UPDATE drafts SET status='skipped', decided=? WHERE lead_id=? AND kind='reply' AND status='pending'", (db.now(), lead_id))
    con.execute(
        "INSERT INTO drafts (lead_id, kind, channel, subject, body, why, guard_notes, status, due, created) VALUES (?,?,?,?,?,?,?,?,?,?)",
        (lead_id, "reply", ch, (out["subject"] or None) if ch == "email" else None, body, f"Their message reads as: {out['reading']} ({out['intent']})",
         "\n".join(removed) or None, "pending", date.today().isoformat(), db.now()))
    db.log_event(con, lead_id, f"answer drafted ({out['intent']})")
    # A good salesman acts on the answer, not only words it.
    if out["intent"] == "no":
        db.suppress(con, r, "they said no")
    elif out["intent"] in ("not_now", "has_provider"):
        later = (date.today() + timedelta(days=60)).isoformat()
        con.execute("UPDATE leads SET next_follow_up=?, notes=? WHERE id=?",
                    (later, f"They said {out['intent'].replace('_', ' ')}; check back on {later}", lead_id))
        db.log_event(con, lead_id, f"snoozed to {later}")
    return f"answer drafted ({out['intent']})"


def call_brief(claude, cfg: dict, con, lead_id: int) -> str:
    r = con.execute("SELECT * FROM leads WHERE id=?", (lead_id,)).fetchone()
    if not r:
        return "lead not found"
    ask = (f"Lead data:\n{lead_facts(r)}\n\nConversation so far:\n{thread(con, lead_id) or '(nothing sent yet)'}\n\n"
           "Arfan has a 15-minute call with this lead. Write his one-page prep.\n"
           "- what_we_know: only facts from the data above, each with where it came from.\n"
           "- to_check_on_the_call: things we assume but have not confirmed. Never present these as facts.\n"
           "- questions_to_ask: five or six, plain, about their business and numbers (customers a week, where they come "
           "from, what a customer is worth, who answers the phone, what they tried before).\n"
           "- what_to_offer: which Neboolyte package or service fits and why, in two sentences. No prices.\n"
           "- watch_outs: honest risks (tiny budget, already has someone, data that conflicts).\n"
           "- opening_line: how Arfan could start the call, in his voice.")
    resp = claude.create(step="call brief", model=cfg["models"]["draft"], effort=cfg["models"]["draft_effort"],
                         max_tokens=4000, est_input=3500, fallback=True, system=VOICE + "\n\n" + SELL,
                         messages=[{"role": "user", "content": ask}],
                         output_config={"format": {"type": "json_schema", "schema": BRIEF_SCHEMA}})
    if resp.stop_reason not in ("end_turn", "stop_sequence"):
        return f"brief not written ({resp.stop_reason})"
    con.execute("UPDATE leads SET brief=?, updated=? WHERE id=?", (json.dumps(first_json(resp), ensure_ascii=False), db.now(), lead_id))
    db.log_event(con, lead_id, "call brief written")
    return "call brief written"


FOLLOWUP_SCHEMA = {
    "type": "object",
    "properties": {"day3": {"type": "string"}, "day7": {"type": "string"}},
    "required": ["day3", "day7"],
    "additionalProperties": False,
}


def adopt(claude, cfg: dict, con, lead_id: int, sent_on: str, channel: str, text: str) -> str:
    """Take over a lead whose first message was sent outside the agent (another session, or by hand):
    record exactly what was sent, then prepare the day-3 and day-7 follow-ups so the lead is not forgotten."""
    r = con.execute("SELECT * FROM leads WHERE id=?", (lead_id,)).fetchone()
    if not r:
        return "lead not found"
    if con.execute("SELECT 1 FROM drafts WHERE lead_id=? AND kind='first' AND status='sent'", (lead_id,)).fetchone():
        return "already has a sent first message"
    d0 = date.fromisoformat(sent_on)
    con.execute("UPDATE drafts SET status='skipped', decided=? WHERE lead_id=? AND status IN ('pending','approved','waiting')", (db.now(), lead_id))
    con.execute("INSERT INTO drafts (lead_id, kind, channel, subject, body, why, status, due, created, decided) VALUES (?,?,?,?,?,?,?,?,?,?)",
                (lead_id, "first", channel, None, text.strip(), "Sent outside the agent; recorded as sent", "sent", sent_on, db.now(), sent_on + "T12:00:00"))
    ask = (f"Channel: {channel}\nLead data:\n{lead_facts(r)}\n\nConversation so far:\n{thread(con, lead_id)}\n\n"
           "They have not answered. Write the day3 and day7 follow-ups for this conversation, following the rules. "
           "Each must fit what the first message actually said and add one new useful point.")
    resp = claude.create(step="follow-ups", model=cfg["models"]["draft"], effort=cfg["models"]["draft_effort"],
                         max_tokens=3000, est_input=3000, fallback=True, system=VOICE + voice_examples(con, channel),
                         messages=[{"role": "user", "content": ask}],
                         output_config={"format": {"type": "json_schema", "schema": FOLLOWUP_SCHEMA}})
    made = 0
    if resp.stop_reason in ("end_turn", "stop_sequence"):
        out = first_json(resp)
        for kind, days in (("day3", 3), ("day7", 7)):
            body, removed = guard.clean(out[kind], lead_facts(r) + "\n" + text)
            if body:
                con.execute("INSERT INTO drafts (lead_id, kind, channel, body, why, guard_notes, status, due, created) VALUES (?,?,?,?,?,?,?,?,?)",
                            (lead_id, kind, channel, body, "Follows the message sent on " + sent_on, "\n".join(removed) or None,
                             "waiting", (d0 + timedelta(days=days)).isoformat(), db.now()))
                made += 1
    con.execute("UPDATE leads SET stage='contacted', next_follow_up=?, notes=?, updated=? WHERE id=?",
                ((d0 + timedelta(days=3)).isoformat(), f"First message sent {sent_on} outside the agent; follow-ups are here", db.now(), lead_id))
    db.log_event(con, lead_id, f"adopted: first message of {sent_on} recorded, {made} follow-ups prepared")
    con.commit()
    return f"adopted with {made} follow-ups"
