"""Website enquiries: people who wrote to us through neboolyte.com join the same pipeline as the leads the agent finds.

The admin hands each new enquiry over at sync. It becomes a lead (or joins the lead it belongs to), their words are
kept exactly as written, and an answer is drafted for Arfan to approve. Nothing is sent from here.

Three rules:
  * Only what they typed is stored as fact. Nothing about them is looked up or guessed.
  * Two people with the same name are two leads: an enquiry joins an existing lead only on the same email address,
    phone number or own domain.
  * When an enquiry is deleted in the admin (the owner's delete, or a privacy request), it is erased here too.
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timedelta, timezone

from . import db, draft, web
from .llm import BudgetExceeded

WROTE = "they wrote to us: "
NO_ANSWER = "no answer drafted: "
# The admin's enquiry stages on the left, this pipeline's on the right.
STAGE_IN = {"new": "replied", "contacted": "replied", "quote_sent": "replied", "call_booked": "call_booked",
            "won": "won", "lost": "lost"}
FREE_MAIL = {"gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "hotmail.com", "outlook.com", "live.com",
             "msn.com", "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "mail.com",
             "yandex.com", "zoho.com", "bigpond.com", "optusnet.com.au"}
MAX_AGE_DAYS = 30        # an older enquiry is taken in, but no answer is drafted unasked
DRAFTS_PER_SYNC = 5
TRIES = 2


def _s(v, n: int) -> str:
    return re.sub(r"[ \t]+", " ", str(v or "")).strip()[:n]


def _ids(r) -> list[int]:
    try:
        return [int(x) for x in json.loads(r["facts"] or "{}").get("enquiry_ids", [])]
    except (ValueError, TypeError):
        return []


def lead_of(con, enquiry_id: int):
    for r in con.execute("SELECT * FROM leads WHERE facts LIKE '%\"enquiry_ids\"%'"):
        if enquiry_id in _ids(r):
            return r
    return None


def _match(con, email: str, phone: str):
    """The lead this person already is, if any: same address, same number, or a lead whose website is their own domain."""
    if email:
        r = con.execute("SELECT * FROM leads WHERE lower(email)=?", (email.lower(),)).fetchone()
        if r:
            return r
    probe = {"business": "\x00", "phone": phone or None, "website": None}
    dom = email.split("@")[-1].lower() if email else ""
    if dom and dom not in FREE_MAIL:
        probe["website"] = dom
    keys = [k for k in db.dedupe_keys(probe) if not k.startswith("name:")]
    for k in keys:
        kind, val = k.split(":", 1)
        col, norm = ("phone", db._norm_phone) if kind == "tel" else ("website", db._norm_domain)
        for r in con.execute(f"SELECT * FROM leads WHERE {col} IS NOT NULL"):
            if norm(r[col]) == val:
                return r
    return None


def _words(e: dict) -> str:
    msg = str(e.get("message") or "").strip()
    subject = _s(e.get("subject"), 200)
    if msg:
        return msg[:4000]
    said = e.get("data", {}).get("in_their_words") if isinstance(e.get("data"), dict) else None
    if isinstance(said, str) and len(said.strip()) >= 15:      # the Growth Check keeps what they said about their business
        return said.strip()[:4000] + (f"\n(Said in the form \"{subject}\".)" if subject else "")
    return f"(They wrote no message. They sent the form \"{subject}\".)" if subject else "(They sent the form without a message.)"


def _facts(e: dict, eid: int) -> dict:
    form = {}
    for k, v in (e.get("data") or {}).items() if isinstance(e.get("data"), dict) else []:
        if isinstance(v, (str, int, float)) and str(v).strip() and len(form) < 16:
            form[_s(k, 40)] = _s(v, 600)
    f = {
        "enquiry_ids": [eid],
        "enquiry_received": _s(e.get("created_at"), 19) + " UTC",
        "enquiry_form": _s(e.get("subject"), 200) or None,
        "enquiry_page": _s(e.get("page"), 200) or None,
        "came_from": _s(e.get("source"), 120) or None,
        # the form's own fields; for a Growth Check these include what our tool worked out, which is not something they said
        "from_the_form_or_growth_check": form or None,
        "asked_the_site_advisor_first": [_s(m, 300) for m in (e.get("chat") or [])[:5] if _s(m, 300)] or None,
        "other_contact_they_gave": _s(e.get("contact"), 190) or None,
        "contact_source": "given by them on the neboolyte.com form",
    }
    return {k: v for k, v in f.items() if v}


def take(con, items: list[dict], log) -> list[dict]:
    """Store each enquiry the admin hands over. Returns what the admin records: which lead each one became."""
    out = []
    for e in items:
        try:
            eid = int(e["id"])
        except (KeyError, TypeError, ValueError):
            continue
        r = lead_of(con, eid)
        if r is None:
            lid = _store(con, e, eid, log)
        else:
            lid = r["id"]            # handed over before; the admin did not hear back, so tell it again
        out.append({"enquiry_id": eid, "lead_id": lid})
    con.commit()
    return out


def _store(con, e: dict, eid: int, log) -> int:
    name, business = _s(e.get("name"), 190), _s(e.get("business"), 190)
    email = _s(e.get("email"), 190)
    email = email if re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) else ""
    phone = _s(e.get("phone"), 60)
    received = _s(e.get("created_at"), 10)
    facts, words = _facts(e, eid), _words(e)
    data = e.get("data") if isinstance(e.get("data"), dict) else {}
    page = _s(e.get("page"), 200)
    url = "https://neboolyte.com" + (page if page.startswith("/") else "/")
    reason = f"Wrote to us through neboolyte.com on {received}"
    target = STAGE_IN.get(str(e.get("stage") or "new"), "replied")
    r = _match(con, email, phone)
    if r is not None:
        lid = r["id"]
        merged = json.loads(r["facts"] or "{}")
        added = [f for f, v in (("email", email), ("phone", phone), ("person", name)) if v and not r[f]]
        facts["enquiry_ids"] = sorted(set(_ids(r) + [eid]))
        if added:
            facts["added_from_their_enquiry"] = sorted(set(merged.get("added_from_their_enquiry", []) + added))
        merged.update(facts)
        con.execute("UPDATE leads SET facts=?, email=COALESCE(email, ?), phone=COALESCE(phone, ?), person=COALESCE(person, ?), "
                    "last_seen=?, updated=? WHERE id=?",
                    (json.dumps(merged, ensure_ascii=False), email or None, phone or None, name or None, db.now(), db.now(), lid))
        if r["tier"] not in ("hot",):
            con.execute("UPDATE leads SET tier='hot', tier_reason=? WHERE id=?", (reason, lid))
        # a first message that was never sent is out of date the moment they write to us
        con.execute("UPDATE drafts SET status='skipped', decided=? WHERE lead_id=? AND kind!='reply' AND status IN ('pending','waiting','approved')",
                    (db.now(), lid))
        db.log_event(con, lid, f"website enquiry {eid} is from this lead ({reason.lower()})")
        if r["stage"] in ("new", "contacted", "lost") or target in ("call_booked", "won"):
            if r["stage"] != target:
                db.set_stage(con, lid, target, "website enquiry")
        log(f"enquiry {eid}: joined lead {lid} ({r['business']})")
    else:
        lid = db.insert_lead(con, {
            "business": business or name or f"Website enquiry {eid}", "person": name or None,
            # how they described themselves in the form, in their words
            "sector": _s(data.get("what_they_sell"), 120) or None, "city": _s(data.get("where"), 120) or None,
            "email": email or None, "phone": phone or None,
            "source": "neboolyte.com", "source_kind": "inbound", "source_url": url,
            "found_text": words, "facts": facts,
        }, f"enq:{eid}")
        con.execute("UPDATE leads SET tier='hot', tier_reason=?, stage=? WHERE id=?", (reason, target, lid))
        if target in ("won",) and str(e.get("value") or "").isdigit():
            con.execute("UPDATE leads SET deal_value=? WHERE id=?", (float(e["value"]), lid))
        log(f"enquiry {eid}: new lead {lid}")
    db.log_event(con, lid, WROTE + words[:2000])
    # Does it still need an answer? Only a fresh, unanswered enquiry with a way to reach them gets one drafted.
    why = None
    if str(e.get("stage") or "new") != "new" or e.get("first_reply_at"):
        why = "it was already answered or moved on before Sales took it in"
    elif not (email or phone):
        why = "they left no email address or phone number"
    else:
        try:
            if datetime.fromisoformat(_s(e.get("created_at"), 19)) < datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=MAX_AGE_DAYS):
                why = f"it arrived on {received}, more than {MAX_AGE_DAYS} days before Sales took it in"
        except ValueError:
            pass
    if why:
        db.log_event(con, lid, NO_ANSWER + why)
    return lid


def waiting(con) -> list:
    """Leads whose latest words through the form have no answer drafted yet (and were not ruled out)."""
    out = []
    for r in con.execute("SELECT * FROM leads WHERE stage='replied' AND facts LIKE '%\"enquiry_ids\"%'"):
        last = con.execute("SELECT id, ts, what FROM events WHERE lead_id=? AND what LIKE ? ORDER BY id DESC LIMIT 1",
                           (r["id"], WROTE + "%")).fetchone()
        if not last:
            continue
        after = [x["what"] for x in con.execute("SELECT what FROM events WHERE lead_id=? AND id>?", (r["id"], last["id"]))]
        if any(w.startswith(NO_ANSWER) for w in after) or sum(w.startswith("answer not drafted") for w in after) >= TRIES:
            continue
        if con.execute("SELECT 1 FROM drafts WHERE lead_id=? AND kind='reply' AND created>=?", (r["id"], last["ts"])).fetchone():
            continue
        out.append((r, last["what"][len(WROTE):]))
    return out


def draft_missing(con, cfg: dict, brain, log) -> int:
    n = 0
    for r, words in waiting(con)[:DRAFTS_PER_SYNC]:
        ch = "email" if r["email"] else draft.channel_for(r)
        try:
            res = draft.reply(brain(), cfg, con, r["id"], words, channel=ch, enquiry=True)
        except BudgetExceeded as e:
            log(f"enquiry answers wait: {e}")
            break
        except Exception as e:      # one failure never blocks the rest, and is not retried for ever
            res = f"answer not drafted ({e})"[:200]
        if not res.startswith("answer drafted"):
            db.log_event(con, r["id"], "answer not drafted: " + res)
        else:
            n += 1
        con.commit()
        log(f"enquiry from {r['business']}: {res}")
    return n


def stages(con, items: list[dict], log) -> None:
    """A stage Arfan set on the enquiry itself, in the admin's Enquiries page, is followed here."""
    for it in items:
        target = {"call_booked": "call_booked", "won": "won", "lost": "lost"}.get(str(it.get("stage")))
        r = lead_of(con, int(it.get("id") or 0)) if target else None
        if r is not None and r["stage"] != target:
            web.handle_stage(con, {"lead_id": r["id"], "stage": target})
            db.log_event(con, r["id"], f"stage followed from the enquiry in the admin: {target}")
            log(f"enquiry {it.get('id')}: lead {r['id']} -> {target}")
    con.commit()


def erase(con, gone: list[dict], log) -> list[dict]:
    """An enquiry deleted in the admin is deleted here: the whole lead when the enquiry created it, otherwise
    everything that came from the enquiry. Returns what was done, for the admin's own copy."""
    out = []
    for g in gone:
        eid = int(g.get("id") or 0)
        r = lead_of(con, eid)
        if r is None:
            out.append({"enquiry_id": eid, "lead_id": g.get("lead_id"), "removed": True})
            continue
        lid, left = r["id"], [x for x in _ids(r) if x != eid]
        if r["source_kind"] == "inbound" and not left:
            for t in ("drafts", "events"):
                con.execute(f"DELETE FROM {t} WHERE lead_id=?", (lid,))
            con.execute("DELETE FROM leads WHERE id=?", (lid,))
            out.append({"enquiry_id": eid, "lead_id": lid, "removed": True})
            log(f"enquiry {eid} was deleted in the admin: lead {lid} erased")
        else:
            f = json.loads(r["facts"] or "{}")
            sets = []
            if not left:
                for field in f.get("added_from_their_enquiry", []):
                    if field in ("email", "phone", "person"):
                        sets.append(f"{field}=NULL")
                for k in [k for k in f if k.startswith("enquiry_") or k in ("from_the_form_or_growth_check", "asked_the_site_advisor_first",
                          "other_contact_they_gave", "came_from", "added_from_their_enquiry")]:
                    f.pop(k)
                if f.get("contact_source") == "given by them on the neboolyte.com form":
                    f.pop("contact_source")
                first = con.execute("SELECT MIN(ts) FROM events WHERE lead_id=? AND what LIKE ?", (lid, WROTE + "%")).fetchone()[0]
                if first:           # the answers drafted to what they wrote through the form go with it
                    con.execute("DELETE FROM drafts WHERE lead_id=? AND kind='reply' AND created>=?", (lid, first))
                con.execute("DELETE FROM events WHERE lead_id=? AND (what LIKE ? OR what LIKE 'website enquiry %' OR what LIKE ?)",
                            (lid, WROTE + "%", NO_ANSWER + "%"))
            else:
                f["enquiry_ids"] = left
            con.execute(f"UPDATE leads SET facts=?, updated=?{''.join(', ' + s for s in sets)} WHERE id=?",
                        (json.dumps(f, ensure_ascii=False), db.now(), lid))
            out.append({"enquiry_id": eid, "lead_id": lid, "removed": False})
            log(f"enquiry {eid} was deleted in the admin: its details were taken off lead {lid}")
    con.commit()
    return out
