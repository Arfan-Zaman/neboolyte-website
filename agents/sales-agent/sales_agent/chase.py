"""Chase: make sure every hot lead has a way to be reached.

A hot lead whose only route is a landline, a listing page or a tender portal sits unanswered. This looks for a
public email address (or a mobile number) for each such lead, and when it finds an email it turns the lead's
drafts into emails, rewritten for that channel, so autopilot can send them. Everything found carries the page it
came from. Leads where nothing is found are listed so Arfan knows which ones need a phone call or a formal bid.
"""
from __future__ import annotations

import json

from . import db, draft
from .sources import web_hunt

EMAIL_FOCUS = ("\nThis time the goal is a public EMAIL address (or failing that a mobile number) to write to: the "
               "business's own site or contact page, a directory, a booking page. For a tender or RFP, find the "
               "procurement contact's email shown on the tender notice or the organisation's procurement page.")


def chase(claude, cfg: dict, con, log, limit: int = 12) -> dict:
    rows = con.execute(
        "SELECT * FROM leads WHERE tier='hot' AND stage='new' AND email IS NULL "
        "AND COALESCE(json_extract(facts,'$.chased'),'') = '' ORDER BY score DESC LIMIT ?", (limit,)).fetchall()
    out = {"looked": 0, "email_found": [], "mobile_found": [], "nothing": []}
    base = web_hunt.ENRICH_SYSTEM
    web_hunt.ENRICH_SYSTEM = base + EMAIL_FOCUS
    try:
        for r in rows:
            if db.is_suppressed(con, r):
                continue
            out["looked"] += 1
            try:
                c = web_hunt.enrich(claude, cfg, r)
            except Exception as e:
                log(f"  lookup failed for {r['business']}: {e}")
                c = None
            facts = json.loads(r["facts"] or "{}")
            facts["chased"] = db.now()[:10]
            email = (c or {}).get("email", "").strip()
            phone = (c or {}).get("phone", "").strip()
            if c and "@" in email and not draft.COLD_EMAIL and not (len("".join(ch for ch in phone if ch.isdigit())) >= 9 and db.uae_mobile(phone)):
                # an address was found, but cold email is off: keep it on record for when they write to us
                facts["contact_source"] = c["source_url"]
                con.execute("UPDATE leads SET email=?, facts=? WHERE id=?", (email, json.dumps(facts, ensure_ascii=False), r["id"]))
                db.log_event(con, r["id"], f"email {email} found on {c['source_url']} (kept on record; cold email is off)")
                out["nothing"].append(r["business"] + " (email only)")
                con.commit()
                continue
            if c and "@" in email and draft.COLD_EMAIL:
                facts["contact_source"] = c["source_url"]
                con.execute("UPDATE leads SET email=?, website=COALESCE(website, NULLIF(?,'')), facts=?, found_text=found_text || ? WHERE id=?",
                            (email, c["own_website"] if "." in c["own_website"] and " " not in c["own_website"] else "",
                             json.dumps(facts, ensure_ascii=False), f" | Contact lookup ({c['source_url']}): {c['found_text']}", r["id"]))
                db.log_event(con, r["id"], f"email {email} found on {c['source_url']}")
                # the drafts become emails; the first one is rewritten for email and goes back to pending
                con.execute("UPDATE drafts SET channel='email' WHERE lead_id=? AND status IN ('pending','approved','waiting')", (r["id"],))
                d = con.execute("SELECT id FROM drafts WHERE lead_id=? AND kind='first' AND status IN ('pending','approved')", (r["id"],)).fetchone()
                if d:
                    con.execute("UPDATE drafts SET status='pending', decided=NULL, alt_body=NULL WHERE id=?", (d["id"],))
                    con.commit()
                    try:
                        draft.redraft(claude, cfg, con, d["id"],
                                      "This now goes by email to the address found on a public page. Rewrite it as an email "
                                      "with a subject, keeping the same true point. Do not mention how the address was found.")
                    except Exception as e:
                        log(f"  rewrite failed for {r['business']}: {e}")
                out["email_found"].append(r["business"])
                log(f"  {r['business']}: email found, draft is now an email")
            elif c and len("".join(ch for ch in phone if ch.isdigit())) >= 9 and db.uae_mobile(phone):
                facts["landline"] = r["phone"]
                facts["mobile_from"] = c["source_url"]
                con.execute("UPDATE leads SET phone=?, facts=? WHERE id=?", (phone, json.dumps(facts, ensure_ascii=False), r["id"]))
                con.execute("UPDATE drafts SET channel='whatsapp', guard_notes=? WHERE lead_id=? AND status IN ('pending','approved','waiting')",
                            (f"Mobile number found on {c['source_url']}; check the WhatsApp profile is the business before sending.", r["id"]))
                db.log_event(con, r["id"], f"mobile {phone} found on {c['source_url']}; channel set to WhatsApp")
                out["mobile_found"].append(r["business"])
                log(f"  {r['business']}: mobile found, draft is now WhatsApp")
            else:
                con.execute("UPDATE leads SET facts=? WHERE id=?", (json.dumps(facts, ensure_ascii=False), r["id"]))
                out["nothing"].append(r["business"])
                log(f"  {r['business']}: no email or mobile found")
            con.commit()
    finally:
        web_hunt.ENRICH_SYSTEM = base
    return out
