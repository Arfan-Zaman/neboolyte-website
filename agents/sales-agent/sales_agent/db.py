"""The one lead store: a SQLite file in data/ (git-ignored, stays on this Mac)."""
from __future__ import annotations

import json
import re
import sqlite3
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = ROOT / "data" / "leads.sqlite"

STAGES = ["new", "contacted", "replied", "call_booked", "won", "lost"]
TIERS = ["hot", "maybe", "park", "excluded"]

SCHEMA = """
CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY,
  dedupe_key TEXT UNIQUE NOT NULL,
  business TEXT NOT NULL,
  person TEXT,
  sector TEXT,
  market TEXT,
  city TEXT,
  country TEXT,
  source TEXT NOT NULL,          -- hunt id, osm, import:...
  source_kind TEXT,              -- forum | opening | tender | job | directory | maps
  source_url TEXT NOT NULL,
  found_text TEXT,               -- what the source actually says, verbatim
  website TEXT,
  phone TEXT,
  email TEXT,
  contact_url TEXT,              -- where a reply can be made (thread, form)
  facts TEXT NOT NULL DEFAULT '{}',     -- JSON: checked facts only
  signals TEXT NOT NULL DEFAULT '{}',   -- JSON: qualifier output with evidence
  fit INTEGER, urgency INTEGER, ability_to_pay INTEGER, untapped INTEGER,
  score INTEGER,
  tier TEXT,
  tier_reason TEXT,
  stage TEXT NOT NULL DEFAULT 'new',
  next_follow_up TEXT,
  notes TEXT,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  updated TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS drafts (
  id INTEGER PRIMARY KEY,
  lead_id INTEGER NOT NULL REFERENCES leads(id),
  kind TEXT NOT NULL,            -- first | day3 | day7
  channel TEXT NOT NULL,         -- email | whatsapp | forum_reply | linkedin_manual | tender_form | phone
  subject TEXT,
  body TEXT NOT NULL,
  why TEXT,                      -- one line: which real detail the draft uses
  guard_notes TEXT,              -- what the fact guard removed, if anything
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | approved | skipped | sent
  due TEXT,                      -- for follow-ups: the day it should go
  created TEXT NOT NULL,
  decided TEXT
);
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY,
  started TEXT NOT NULL,
  ended TEXT,
  status TEXT,
  cost_usd REAL DEFAULT 0,
  summary TEXT
);
CREATE TABLE IF NOT EXISTS spend (
  id INTEGER PRIMARY KEY,
  run_id INTEGER,
  ts TEXT NOT NULL,
  step TEXT,
  model TEXT,
  input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
  web_searches INTEGER,
  usd REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS voice_examples (id INTEGER PRIMARY KEY, channel TEXT NOT NULL, kind TEXT, original TEXT, final TEXT NOT NULL, ts TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS suppressed (id INTEGER PRIMARY KEY, phone TEXT, email TEXT, domain TEXT, business TEXT, reason TEXT, ts TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS hunt_log (id INTEGER PRIMARY KEY, hunt TEXT NOT NULL, area TEXT, ts TEXT NOT NULL, found INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS custom_hunts (
  id INTEGER PRIMARY KEY,
  brief TEXT NOT NULL,
  kind TEXT NOT NULL,
  market TEXT,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | done
  created TEXT NOT NULL,
  found INTEGER
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,
  lead_id INTEGER,
  what TEXT NOT NULL
);
"""


LOCK = ROOT / "data" / "run.lock"


def run_locked() -> bool:
    """True while another run is going (its process is still alive)."""
    import os
    if not LOCK.exists():
        return False
    try:
        os.kill(int(LOCK.read_text().strip() or 0), 0)
        return True
    except (ValueError, ProcessLookupError, PermissionError):
        LOCK.unlink(missing_ok=True)
        return False


def now() -> str:
    return datetime.now().isoformat(timespec="seconds")


def connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    con.executescript(SCHEMA)
    lc = {c[1] for c in con.execute("PRAGMA table_info(leads)")}
    for col, typ in (("brief", "TEXT"), ("deal_value", "REAL"), ("close_reason", "TEXT")):
        if col not in lc:
            con.execute(f"ALTER TABLE leads ADD COLUMN {col} {typ}")
    dc = {c[1] for c in con.execute("PRAGMA table_info(drafts)")}
    for col in ("angle", "alt_body"):
        if col not in dc:
            con.execute(f"ALTER TABLE drafts ADD COLUMN {col} TEXT")
    return con


# ---------- dedupe ----------

def _norm_phone(p: str | None) -> str | None:
    if not p:
        return None
    digits = re.sub(r"\D", "", p)
    if len(digits) < 7:
        return None
    if digits.startswith("00"):
        digits = digits[2:]
    if digits.startswith("0") and len(digits) in (9, 10):   # UAE local -> +971
        digits = "971" + digits[1:]
    return digits[-9:]  # last 9 digits match local and international forms


def _norm_domain(url: str | None) -> str | None:
    if not url:
        return None
    if "://" not in url:
        url = "https://" + url
    host = urlparse(url).netloc.lower().removeprefix("www.")
    social = ("facebook.com", "instagram.com", "linkedin.com", "wa.me", "google.com",
              "goo.gl", "tiktok.com", "x.com", "twitter.com", "linktr.ee")
    if not host or any(host.endswith(s) for s in social):
        return None
    return host


def _norm_name(name: str, city: str | None) -> str:
    n = re.sub(r"\b(llc|l\.l\.c|fze|fzco|trading|est|establishment|co|company)\b", "", name.lower())
    n = re.sub(r"[^a-z0-9]+", "", n)
    return f"{n}|{(city or '').lower().strip()}"


def dedupe_keys(lead: dict) -> list[str]:
    keys = []
    if d := _norm_domain(lead.get("website")):
        keys.append("web:" + d)
    if p := _norm_phone(lead.get("phone")):
        keys.append("tel:" + p)
    if lead.get("source_kind") in ("forum", "tender", "job", "request") and lead.get("source_url"):
        keys.append("url:" + lead["source_url"].split("#")[0].rstrip("/").lower())
    keys.append("name:" + _norm_name(lead["business"], lead.get("city")))
    return keys


def find_existing(con, lead: dict) -> sqlite3.Row | None:
    """A lead matches if any of its keys equals another lead's primary key,
    or its phone/domain appears on another lead."""
    keys = dedupe_keys(lead)
    q = "SELECT * FROM leads WHERE dedupe_key IN (%s)" % ",".join("?" * len(keys))
    row = con.execute(q, keys).fetchone()
    if row:
        return row
    for k in keys:
        kind, val = k.split(":", 1)
        if kind == "tel":
            for r in con.execute("SELECT * FROM leads WHERE phone IS NOT NULL"):
                if _norm_phone(r["phone"]) == val:
                    return r
        if kind == "web":
            for r in con.execute("SELECT * FROM leads WHERE website IS NOT NULL"):
                if _norm_domain(r["website"]) == val:
                    return r
    return None


def upsert_lead(con, lead: dict) -> tuple[int, bool]:
    """Insert a new lead or refresh last_seen on an existing one.
    Returns (lead_id, is_new). Existing stage and decisions are never overwritten."""
    existing = find_existing(con, lead)
    t = now()
    if existing:
        merged = json.loads(existing["facts"] or "{}")
        merged.update({k: v for k, v in (lead.get("facts") or {}).items() if v not in (None, "")})
        con.execute(
            "UPDATE leads SET last_seen=?, updated=?, facts=?, "
            "phone=COALESCE(phone, ?), email=COALESCE(email, ?), website=COALESCE(website, ?) WHERE id=?",
            (t, t, json.dumps(merged, ensure_ascii=False), lead.get("phone"), lead.get("email"),
             lead.get("website"), existing["id"]),
        )
        return existing["id"], False
    return insert_lead(con, lead, dedupe_keys(lead)[0]), True


def insert_lead(con, lead: dict, key: str) -> int:
    """Store a lead that is known to be new, under the given unique key."""
    t = now()
    cols = ["dedupe_key", "business", "person", "sector", "market", "city", "country", "source",
            "source_kind", "source_url", "found_text", "website", "phone", "email", "contact_url",
            "facts", "first_seen", "last_seen", "updated"]
    vals = [key, lead["business"], lead.get("person"), lead.get("sector"),
            lead.get("market"), lead.get("city"), lead.get("country"), lead["source"],
            lead.get("source_kind"), lead["source_url"], lead.get("found_text"), lead.get("website"),
            lead.get("phone"), lead.get("email"), lead.get("contact_url"),
            json.dumps(lead.get("facts") or {}, ensure_ascii=False), t, t, t]
    cur = con.execute(f"INSERT INTO leads ({','.join(cols)}) VALUES ({','.join('?' * len(cols))})", vals)
    log_event(con, cur.lastrowid, f"found via {lead['source']}: {lead['source_url']}")
    return cur.lastrowid


def suppress(con, lead, reason: str) -> None:
    """Do-not-contact: this business is never drafted for again, even if a later hunt finds it under another name."""
    con.execute("INSERT INTO suppressed (phone, email, domain, business, reason, ts) VALUES (?,?,?,?,?,?)",
                (_norm_phone(lead["phone"]), (lead["email"] or "").lower() or None, _norm_domain(lead["website"]),
                 lead["business"], reason, now()))
    con.execute("UPDATE drafts SET status='skipped', decided=? WHERE lead_id=? AND status IN ('pending','waiting','approved') AND kind!='reply'",
                (now(), lead["id"]))
    con.execute("UPDATE leads SET stage='lost', next_follow_up=NULL, notes=?, updated=? WHERE id=?",
                (f"Do not contact: {reason}", now(), lead["id"]))
    log_event(con, lead["id"], f"do not contact: {reason}")


def is_suppressed(con, lead) -> bool:
    p, e, d = _norm_phone(lead["phone"]), (lead["email"] or "").lower(), _norm_domain(lead["website"])
    for s in con.execute("SELECT phone, email, domain FROM suppressed"):
        if (p and s["phone"] == p) or (e and s["email"] == e) or (d and s["domain"] == d):
            return True
    return False


def uae_mobile(phone: str | None) -> bool | None:
    """True for a UAE mobile (05x / +9715x), False for a UAE landline, None when it is not a UAE number."""
    if not phone:
        return None
    d = re.sub(r"\D", "", phone)
    if d.startswith("00"):
        d = d[2:]
    if d.startswith("971"):
        d = "0" + d[3:]
    if not (d.startswith("0") and len(d) in (9, 10)):
        return None
    return d.startswith("05")


def log_event(con, lead_id: int | None, what: str) -> None:
    con.execute("INSERT INTO events (ts, lead_id, what) VALUES (?,?,?)", (now(), lead_id, what))


def set_stage(con, lead_id: int, stage: str, note: str | None = None) -> None:
    if stage not in STAGES:
        raise ValueError(f"stage must be one of {STAGES}")
    follow = None
    if stage == "contacted":
        follow = (date.today() + timedelta(days=3)).isoformat()
    con.execute("UPDATE leads SET stage=?, next_follow_up=?, updated=? WHERE id=?",
                (stage, follow, now(), lead_id))
    log_event(con, lead_id, f"stage -> {stage}" + (f" ({note})" if note else ""))
