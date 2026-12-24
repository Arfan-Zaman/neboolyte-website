"""Email autopilot (Arfan chose this on 25 Dec 2026): the agent sends some emails without his approval.

What it sends by itself, by email only (widened to ALL email drafts at Arfan's instruction, 25 Dec 2026):
  * the first message to any qualified lead (hot or maybe), and its day-3 and day-7 follow-ups when due,
  * only to an address whose domain can receive mail, never to a do-not-contact business,
  * only in the lead's working hours, within today's limit (starts small and grows: warm-up).
What it never sends by itself: WhatsApp or any other channel, and answers to replies. Those wait in Today.

Before sending it reads the hello@ inbox (through the server): a reply stops the follow-ups and
gets an answer drafted for him; a bounce closes the address. The server holds the mailbox, the
off switch and its own daily limit, so switching autopilot off in the admin stops it at once.
"""
from __future__ import annotations

import json
import subprocess
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from . import db, draft, web

TZ = {"uae": "Asia/Dubai", "united arab emirates": "Asia/Dubai", "australia": "Australia/Sydney", "uk": "Europe/London",
      "united kingdom": "Europe/London", "england": "Europe/London", "usa": "America/New_York",
      "united states": "America/New_York", "us": "America/New_York", "canada": "America/Toronto", "india": "Asia/Kolkata",
      "saudi arabia": "Asia/Riyadh", "qatar": "Asia/Qatar", "ireland": "Europe/Dublin", "new zealand": "Pacific/Auckland"}


def fair_hour(country: str | None, tz: str | None = None) -> bool:
    """Their weekday working hours. A lead's own time zone (from its area) beats the country guess:
    Perth is three hours behind Sydney."""
    tz = tz or TZ.get((country or "").strip().lower())
    now = datetime.now(ZoneInfo(tz)) if tz else datetime.now(ZoneInfo("UTC"))
    if tz is None:                      # unknown place: only a window that is daytime for most of the world's offices
        return now.weekday() < 5 and 8 <= now.hour < 15
    return now.weekday() != 6 and 9 <= now.hour < 17


def can_receive_mail(email: str) -> bool:
    dom = email.rsplit("@", 1)[-1]
    try:
        out = subprocess.run(["host", "-t", "mx", dom], capture_output=True, text=True, timeout=8).stdout
        # "handled by 0 ." is a null MX: the domain says it accepts no mail
        return any("mail is handled by" in l and not l.rstrip().endswith(" .") for l in out.splitlines())
    except Exception:
        return False


def todays_limit(con, ap: dict) -> int:
    days = con.execute("SELECT COUNT(DISTINCT substr(ts,1,10)) FROM events WHERE what LIKE 'sent automatically%' "
                       "AND substr(ts,1,10) < ?", (date.today().isoformat(),)).fetchone()[0]
    return min(ap.get("max_per_day", 30), ap.get("start_per_day", 5) + ap.get("grow_per_day", 2) * days)


def sent_today(con) -> int:
    return con.execute("SELECT COUNT(*) FROM events WHERE what LIKE 'sent automatically%' AND substr(ts,1,10)=?",
                       (date.today().isoformat(),)).fetchone()[0]


def _newer_than_thread(con, lead_id: int, mail_date: str | None) -> bool:
    """True when an email is dated after the last message either side has on record for this lead."""
    from email.utils import parsedate_to_datetime
    try:
        when = parsedate_to_datetime(mail_date or "")
        if when.tzinfo is None:
            return False
    except (TypeError, ValueError):
        return False        # no readable date: never guess that it is new
    last = con.execute(
        "SELECT MAX(t) FROM (SELECT MAX(decided) t FROM drafts WHERE lead_id=? AND status='sent' UNION ALL "
        "SELECT MAX(ts) FROM events WHERE lead_id=? AND (what LIKE 'they replied: %' OR what LIKE 'they wrote to us: %'))",
        (lead_id, lead_id)).fetchone()[0]
    return not last or when > datetime.fromisoformat(last).astimezone()


def read_inbox(con, cfg, call, brain, log) -> None:
    rows = con.execute(
        "SELECT l.*, MIN(d.decided) first_sent FROM leads l JOIN drafts d ON d.lead_id=l.id "
        "WHERE d.channel='email' AND d.status='sent' AND l.email IS NOT NULL "
        "AND l.stage IN ('contacted','replied','call_booked') GROUP BY l.id").fetchall()   # a conversation has more than one reply
    if not rows:
        return
    since = min(r["first_sent"] for r in rows)[:10]
    res = call(cfg, {"op": "inbox", "addresses": [r["email"] for r in rows], "since": since})
    if res.get("error"):
        log(f"autopilot: inbox not read ({res['error']})")
        return
    by = {r["email"].lower(): r for r in rows}
    for rep in res.get("replies", []):
        lead = by.get(rep["from"].lower())
        if not lead:
            continue
        if rep.get("bounced"):
            con.execute("UPDATE drafts SET status='skipped', decided=? WHERE lead_id=? AND status IN ('pending','waiting')", (db.now(), lead["id"]))
            con.execute("UPDATE leads SET notes=?, next_follow_up=NULL, email=NULL WHERE id=?",
                        (f"Email to {lead['email']} bounced; address removed", lead["id"]))
            db.log_event(con, lead["id"], f"email bounced: {lead['email']}")
            log(f"autopilot: bounce from {lead['business']}")
            continue
        text = (rep.get("text") or "").strip() or f"(they replied by email, subject: {rep.get('subject', '')}; open the inbox to read it)"
        if con.execute("SELECT 1 FROM events WHERE lead_id=? AND what=?", (lead["id"], "they replied: " + text[:2000])).fetchone():
            continue
        if lead["stage"] != "contacted" and not _newer_than_thread(con, lead["id"], rep.get("date")):
            continue     # already in conversation: only a message that came after the last thing said is a new reply
        if lead["stage"] == "contacted":
            web.handle_stage(con, {"lead_id": lead["id"], "stage": "replied"})
        try:
            result = draft.reply(brain(), cfg, con, lead["id"], text)   # the answer waits for Arfan; never auto-sent
        except Exception as e:
            db.log_event(con, lead["id"], "they replied: " + text[:2000])
            result = f"reply saved; answer not drafted ({e})"
        log(f"autopilot: reply from {lead['business']}: {result}")
    con.commit()


def send_due(con, cfg, call, log) -> int:
    ap = cfg.get("autopilot", {})
    room = todays_limit(con, ap) - sent_today(con)
    if room <= 0:
        return 0
    rows = con.execute(
        "SELECT d.*, l.email, l.country, l.tier, l.stage, l.business, l.phone, l.website, l.facts, l.source_kind FROM drafts d JOIN leads l ON l.id=d.lead_id "
        "WHERE d.channel='email' AND d.status='pending' AND d.kind IN ('first','day3','day7') AND length(d.body) > 80 "
        "AND l.email IS NOT NULL AND l.tier IN ('hot','maybe') AND (l.tier='hot' OR :all) AND ((d.kind='first' AND l.stage='new') OR (d.kind!='first' AND l.stage='contacted')) "
        "ORDER BY d.kind!='first', l.score DESC", {"all": 1 if "maybe" in ap.get("tiers", ["hot", "maybe"]) else 0}).fetchall()
    n = 0
    for d in rows:
        if n >= room:
            break
        f = json.loads(d["facts"] or "{}")
        if d["source_kind"] == "tender":
            continue    # a tender is a formal process with a named contact: Arfan approves each one himself
        if db.is_suppressed(con, d) or not fair_hour(d["country"], f.get("tz")):
            continue
        if ap.get("only_addresses_seen_on_their_site") and not (
                f.get("email_published_at") or f.get("contact_source") or d["source_kind"] in ("job", "tender", "forum", "manual")):
            continue    # stricter mode: an address that only a database lists waits for Arfan
        if not can_receive_mail(d["email"]):
            con.execute("UPDATE drafts SET guard_notes=? WHERE id=?", ("This address's domain does not accept mail; not sent automatically.", d["id"]))
            continue
        res = call(cfg, {"op": "send", "draft_id": d["id"], "to": d["email"], "subject": d["subject"] or "", "body": d["body"]})
        if not res.get("ok"):
            log(f"autopilot: not sent ({res.get('error') or res.get('message')})")
            if res.get("error") or "limit" in (res.get("message") or ""):
                break               # switched off in the admin, or the server's own limit: stop for now
            continue
        web.handle_act(con, {"draft_id": d["id"], "action": "sent"})
        db.log_event(con, d["lead_id"], f"sent automatically by the agent ({d['kind']}) to {d['email']}")
        log(f"autopilot: sent {d['kind']} to {d['business']}")
        n += 1
    con.commit()
    return n


def send_approved(con, cfg, call, log) -> int:
    """Arfan's rule: an email he approved is sent, not left for him to send by hand. This catches any approved
    email the admin did not send at the moment of approval (approved in the local app, or a mailbox hiccup)."""
    n = 0
    for d in con.execute("SELECT d.*, l.email, l.business FROM drafts d JOIN leads l ON l.id=d.lead_id "
                         "WHERE d.channel='email' AND d.status='approved' AND l.email IS NOT NULL AND (d.kind='reply' OR :cold)",
                         {"cold": 1 if cfg.get("outreach", {}).get("cold_email", False) else 0}).fetchall():
        res = call(cfg, {"op": "send", "draft_id": d["id"], "to": d["email"], "subject": d["subject"] or "", "body": d["body"]})
        if not res.get("ok"):
            log(f"approved email not sent ({res.get('error') or res.get('message')})")
            break
        web.handle_act(con, {"draft_id": d["id"], "action": "sent"})
        db.log_event(con, d["lead_id"], f"sent on Arfan's approval to {d['email']}")
        n += 1
    con.commit()
    return n


def step(con, cfg, call, brain, log) -> None:
    draft.release_due_followups(con)
    con.commit()
    try:
        send_approved(con, cfg, call, log)
    except Exception as e:
        log(f"approved emails not sent: {e}")
    try:
        read_inbox(con, cfg, call, brain, log)      # replies are always read: that is how a lead becomes a conversation
    except Exception as e:
        log(f"inbox not read: {e}")
    if not cfg.get("autopilot", {}).get("enabled") or not cfg.get("outreach", {}).get("cold_email", False):
        return                                       # no first emails to people who have not written to us
    try:
        send_due(con, cfg, call, log)
    except Exception as e:
        log(f"autopilot step failed: {e}")
