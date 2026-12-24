"""Outreach done outside this agent (other sessions, by hand) must never be drafted again.

Reads the outreach logs listed in config.toml ([agent] outside_logs, glob patterns),
pulls every phone number and email in them, and marks matching leads in the store
as contacted elsewhere, so the digest skips them and no drafts are written.
"""
from __future__ import annotations

import glob
import re
from pathlib import Path

from .. import db

PHONE = re.compile(r"\+?\d[\d\s-]{7,}\d")
EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")


def collect(patterns: list[str]) -> tuple[set[str], set[str], list[str]]:
    phones, emails, files = set(), set(), []
    for pat in patterns:
        for f in sorted(glob.glob(str(Path(pat).expanduser()))):
            text = Path(f).read_text(errors="ignore")
            files.append(f)
            phones |= {p for m in PHONE.findall(text) if (p := db._norm_phone(m))}
            emails |= {m.lower() for m in EMAIL.findall(text)}
    return phones, emails, files


def apply(con, patterns: list[str], log) -> int:
    phones, emails, files = collect(patterns)
    if not files:
        return 0
    n = 0
    for r in con.execute("SELECT * FROM leads WHERE stage='new'").fetchall():
        hit = (db._norm_phone(r["phone"]) in phones) or ((r["email"] or "").lower() in emails)
        if not hit:
            continue
        note = "outreach handled outside the agent (see outreach logs); no drafts here"
        con.execute("UPDATE leads SET stage='contacted', notes=?, updated=? WHERE id=?", (note, db.now(), r["id"]))
        con.execute("UPDATE drafts SET status='skipped', decided=? WHERE lead_id=? AND status IN ('pending','waiting','approved')",
                    (db.now(), r["id"]))
        db.log_event(con, r["id"], "marked contacted: found in an outside outreach log")
        n += 1
    con.commit()
    log(f"outside outreach logs: {len(files)} files, {n} leads marked as already contacted")
    return n
