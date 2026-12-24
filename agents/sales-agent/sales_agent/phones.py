"""Phone numbers checked against each country's numbering plan (Google's libphonenumber, free, runs offline).

Paid tools sell "verified numbers". This does the part that can be done honestly without calling anyone: is the
number a real one for that country, and is it a mobile or a landline. A landline cannot receive WhatsApp, and a
number that is not valid should never reach Arfan's call list. It does not tell whether a number is in service or
on WhatsApp: no free, allowed way to learn that exists.
"""
from __future__ import annotations

import json
import re

from . import db

try:
    import phonenumbers
    from phonenumbers import PhoneNumberType as T
except ImportError:          # the agent still runs without the library; numbers are then simply not checked
    phonenumbers = None

REGION = {"uae": "AE", "united arab emirates": "AE", "saudi arabia": "SA", "qatar": "QA", "kuwait": "KW", "bahrain": "BH",
          "oman": "OM", "australia": "AU", "new zealand": "NZ", "uk": "GB", "united kingdom": "GB", "england": "GB",
          "scotland": "GB", "wales": "GB", "ireland": "IE", "usa": "US", "us": "US", "united states": "US", "canada": "CA",
          "singapore": "SG", "south africa": "ZA", "india": "IN", "malaysia": "MY", "germany": "DE", "france": "FR",
          "netherlands": "NL", "spain": "ES", "italy": "IT"}


def check(phone: str | None, country: str | None = None) -> dict | None:
    """{"valid", "kind": mobile | landline | either | other, "e164"} for the best number in the field, or None when it
    cannot be judged. A field often holds two numbers or a note beside the number, so every real number in it is
    found first, and a mobile is preferred. "Not valid" is said only of a single number that is the wrong length for
    its country: anything merely unusual is left alone, so a real business is never dropped on a guess."""
    if not phonenumbers or not phone:
        return None
    region = REGION.get((country or "").strip().lower())
    raw = phone.strip()
    found = [m.number for m in phonenumbers.PhoneNumberMatcher(raw, region)]
    if found:
        kinds = [{T.MOBILE: "mobile", T.FIXED_LINE: "landline", T.FIXED_LINE_OR_MOBILE: "either"}.get(
            phonenumbers.number_type(n), "other") for n in found]
        i = kinds.index("mobile") if "mobile" in kinds else 0
        return {"valid": True, "kind": kinds[i], "e164": phonenumbers.format_number(found[i], phonenumbers.PhoneNumberFormat.E164)}
    if raw.startswith("00"):
        raw = "+" + raw[2:]
    if (not raw.startswith("+") and not region) or re.search(r"[A-Za-z]{3}", raw):
        return None             # no country to read it by, or a note in the field: not for a machine to judge
    try:
        n = phonenumbers.parse(raw, None if raw.startswith("+") else region)
    except phonenumbers.NumberParseException:
        return None
    if phonenumbers.is_possible_number(n) or phonenumbers.is_possible_number_for_type(n, T.FIXED_LINE):
        return None             # a local number without its area code, or a new range: unclear, so left alone
    return {"valid": False, "kind": "other", "e164": None}


def audit(con, log) -> dict:
    """Record what each lead's number is, and take back unsent first messages that could never be delivered:
    any to a number that is not valid, and a WhatsApp written for a landline. Those leads go back in the pool, to be
    written to again by a route that works."""
    out = {"checked": 0, "invalid": 0, "landline_whatsapp": 0}
    if not phonenumbers:
        return out
    for r in con.execute("SELECT id, phone, country, facts FROM leads WHERE phone IS NOT NULL AND phone != '' "
                         "AND stage='new' AND COALESCE(tier,'') != 'excluded'").fetchall():
        info = check(r["phone"], r["country"])
        if not info:
            continue
        out["checked"] += 1
        f = json.loads(r["facts"] or "{}")
        note = ("not a valid number for its country" if not info["valid"] else
                {"mobile": "mobile", "landline": "landline, so no WhatsApp", "either": "mobile or landline"}.get(info["kind"], "other kind of line"))
        if f.get("phone_checked") != note:
            f["phone_checked"] = note
            con.execute("UPDATE leads SET facts=? WHERE id=?", (json.dumps(f, ensure_ascii=False), r["id"]))
        bad = "1=1" if not info["valid"] else ("channel='whatsapp'" if info["kind"] == "landline" else None)
        if not bad:
            continue
        gone = con.execute(f"DELETE FROM drafts WHERE lead_id=? AND kind!='reply' AND channel IN ('whatsapp','phone') "
                           f"AND status IN ('pending','waiting','approved') AND {bad}", (r["id"],)).rowcount
        if gone:
            out["invalid" if not info["valid"] else "landline_whatsapp"] += 1
            db.log_event(con, r["id"], "number checked: " + note + "; the unsent message was withdrawn")
    con.commit()
    if out["invalid"] or out["landline_whatsapp"]:
        log(f"numbers: {out['invalid']} messages withdrawn for numbers that are not valid, "
            f"{out['landline_whatsapp']} WhatsApp messages withdrawn for landlines")
    return out
