"""Job-post bids: owners who posted a paid job on a freelance site, and what became of each bid.

A bid is not like other outreach. It can only be placed on the site, by Arfan, from his own account there. It cannot
be chased with follow-up messages. And a job post closes within days. So:
  * no follow-up messages are kept for a bid,
  * a post that has waited too long without a bid is closed as expired, and leaves his lists,
  * a placed bid with no answer for a month is closed as unanswered,
  * nothing is drafted for a site where Arfan has said he has no account.
Nothing here visits the job sites: it works from what the hunt found and what Arfan records.
"""
from __future__ import annotations

import json
from datetime import date, datetime, timedelta
from urllib.parse import urlparse

from . import db

PLATFORMS = {"freelancer.com": "Freelancer", "upwork.com": "Upwork", "peopleperhour.com": "PeoplePerHour",
             "airtasker.com": "Airtasker"}
EXPIRED = "job post expired: no bid placed within {n} days of finding it"
UNANSWERED = "no answer to the bid in {n} days"


def platform(url: str | None) -> tuple[str, str]:
    """(key, name) of the job site a post is on. Country sites (br.freelancer.com) count as the same site."""
    host = urlparse(url or "").netloc.lower().removeprefix("www.")
    for dom, name in PLATFORMS.items():
        if host == dom or host.endswith("." + dom):
            return dom.split(".")[0], name
    return host, host


def blocked(cfg: dict, r) -> bool:
    """True for a job post on a site where Arfan has no account: a bid there could not be placed."""
    return r["source_kind"] == "request" and platform(r["source_url"])[0] in cfg.get("bids", {}).get("no_account", [])


def _close(con, lead_id: int, reason: str) -> None:
    con.execute("UPDATE drafts SET status='skipped', decided=? WHERE lead_id=? AND status IN ('pending','waiting','approved')",
                (db.now(), lead_id))
    db.set_stage(con, lead_id, "lost", reason)
    con.execute("UPDATE leads SET close_reason=? WHERE id=?", (reason, lead_id))


def tidy(con, cfg: dict, log) -> dict:
    """Keep the bid lists true: drop follow-ups, close expired posts and bids nobody answered."""
    b = cfg.get("bids", {})
    stale, quiet = int(b.get("stale_days", 7)), int(b.get("unanswered_days", 30))
    out = {"followups": con.execute(
        "DELETE FROM drafts WHERE channel='bid' AND kind IN ('day3','day7') AND status IN ('waiting','pending')").rowcount}
    cut = (datetime.now() - timedelta(days=stale)).isoformat(timespec="seconds")
    expired = [r["id"] for r in con.execute(
        "SELECT id FROM leads WHERE source_kind='request' AND stage='new' AND first_seen < ?", (cut,))]
    for lid in expired:
        _close(con, lid, EXPIRED.format(n=stale))
    cut = (datetime.now() - timedelta(days=quiet)).isoformat(timespec="seconds")
    silent = [r["id"] for r in con.execute(
        "SELECT l.id FROM leads l WHERE l.source_kind='request' AND l.stage='contacted' AND "
        "(SELECT MAX(d.decided) FROM drafts d WHERE d.lead_id=l.id AND d.status='sent') < ?", (cut,))]
    for lid in silent:
        _close(con, lid, UNANSWERED.format(n=quiet))
    con.commit()
    out.update(expired=len(expired), unanswered=len(silent))
    if any(out.values()):
        log(f"bids: {out['expired']} job posts expired without a bid, {out['unanswered']} bids closed as unanswered, "
            f"{out['followups']} unusable follow-ups removed")
    return out


def placed(con, draft_id: int, quote: str | None = None) -> None:
    """Arfan placed this bid on the site: keep the day, and what he quoted if he said."""
    d = con.execute("SELECT lead_id, channel FROM drafts WHERE id=?", (draft_id,)).fetchone()
    if not d or d["channel"] != "bid":
        return
    row = con.execute("SELECT facts FROM leads WHERE id=?", (d["lead_id"],)).fetchone()
    f = json.loads(row["facts"] or "{}")
    f.setdefault("bid_placed", date.today().isoformat())
    quote = " ".join(str(quote or "").split())[:80]
    if quote:
        f["bid_quoted"] = quote
        db.log_event(con, d["lead_id"], f"bid placed; quoted {quote}")
    # nothing to chase: the answer, if one comes, arrives on the job site
    con.execute("UPDATE leads SET facts=?, next_follow_up=NULL WHERE id=?", (json.dumps(f, ensure_ascii=False), d["lead_id"]))
