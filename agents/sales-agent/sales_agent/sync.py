"""Two-way sync with the Neboolyte admin (neboolyte.com/admin, Sales agent section).

1. pull: fetch what Arfan decided in the admin (approve, edit, skip, sent, stage changes, manual leads,
   one-off hunts, run now, redraft) and apply it here, exactly as if he had pressed it on this Mac.
2. push: send the whole current state (leads, drafts, events, runs, spend per day) so the admin mirrors it.

Requests are signed: HMAC-SHA256 over "<microsecond timestamp>\n<body>" with SALES_SYNC_KEY from .env,
which must match sales_sync_key in the server's neboolyte-config.php. The server refuses stale or replayed
requests. Nothing in a sync sends a message to anyone.
"""
from __future__ import annotations

import hashlib
import tomllib
import hmac
import json
import os
import subprocess
import time
import urllib.error
import urllib.request

from . import api, db, draft, web
from .llm import BudgetExceeded, Claude
from .sources import foursquare


class SyncError(RuntimeError):
    pass


def _call(cfg: dict, payload: dict) -> dict:
    """One signed request. If another sync from this Mac landed a moment earlier, the server sees this one as
    out of order ("replayed"); a fresh timestamp fixes that, so it is retried a couple of times."""
    for attempt in range(3):
        try:
            return _call_once(cfg, payload)
        except SyncError as e:
            if "replayed request" not in str(e) or attempt == 2:
                raise
            time.sleep(0.4 * (attempt + 1))
    return {}


def _call_once(cfg: dict, payload: dict) -> dict:
    key = os.environ.get("SALES_SYNC_KEY", "")
    url = cfg.get("sync", {}).get("url", "")
    if not key or not url:
        raise SyncError("sync not configured (SALES_SYNC_KEY in .env and [sync] url in config.toml)")
    body = json.dumps(payload, ensure_ascii=False, default=str).encode()
    ts = str(int(time.time() * 1_000_000))
    sig = hmac.new(key.encode(), ts.encode() + b"\n" + body, hashlib.sha256).hexdigest()
    req = urllib.request.Request(url, data=body, method="POST", headers={
        "Content-Type": "application/json", "X-NB-Time": ts, "X-NB-Sign": sig,
        "User-Agent": "neboolyte-sales-agent/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        raise SyncError(f"server said {e.code}: {e.read()[:200].decode(errors='ignore')}") from None
    except urllib.error.URLError as e:
        raise SyncError(f"could not reach the admin: {e.reason}") from None


def _latest_backup():
    from . import backup
    return backup.latest()


def _dt(v):
    return v.replace("T", " ")[:19] if isinstance(v, str) and len(v) >= 19 and v[4] == "-" else v


def _rows(con, sql: str, args=()) -> list[dict]:
    return [{k: _dt(r[k]) for k in r.keys()} for r in con.execute(sql, args)]


class Brain:
    """Claude, created only if a sync actually needs it (rewrite, answer, brief), with its own small run row."""
    def __init__(self, con, cfg):
        self.con, self.cfg, self.claude, self.notes = con, cfg, None, []

    def __call__(self):
        if self.claude is None:
            run_id = self.con.execute("INSERT INTO runs (started, ended, status) VALUES (?, ?, 'assist')", (db.now(), db.now())).lastrowid
            self.claude = Claude(self.cfg, self.con, run_id)
        return self.claude

    def close(self):
        if self.claude is not None:
            self.con.execute("UPDATE runs SET cost_usd=?, summary=? WHERE id=?",
                             (self.claude.run_spent(), json.dumps({"assist": self.notes}), self.claude.run_id))
            self.con.commit()


def apply_actions(con, cfg: dict, actions: list[dict], log, brain=None) -> list[dict]:
    acks = []
    own = brain is None
    brain = brain or Brain(con, cfg)

    for a in actions:
        p = a.get("payload") or {}
        result = "ok"
        try:
            kind, act = a["kind"], a.get("action")
            if kind == "draft":
                if act == "redraft":
                    result = draft.redraft(brain(), cfg, con, int(a["target_id"]), p.get("instruction", ""))
                else:
                    f = {"draft_id": a["target_id"], "action": act}
                    if "body" in p:
                        f["body"] = p["body"]
                    if "subject" in p:
                        f["subject"] = p["subject"]
                    if "alt_body" in p:
                        f["alt_body"] = p["alt_body"]
                    web.handle_act(con, f)
                    if act == "sent":
                        from . import bids
                        bids.placed(con, int(a["target_id"]), p.get("quote"))
            elif kind == "stage":
                web.handle_stage(con, {"lead_id": a["target_id"], "stage": p.get("stage"), "value": p.get("value"),
                                       "reason": p.get("note")})
                if p.get("note"):
                    db.log_event(con, int(a["target_id"]), f"note: {p['note']}")
                if p.get("stage") == "call_booked":
                    result = draft.call_brief(brain(), cfg, con, int(a["target_id"]))
            elif kind == "reply":
                lid = int(a["target_id"])
                st = con.execute("SELECT stage FROM leads WHERE id=?", (lid,)).fetchone()
                if st and st["stage"] in ("new", "contacted"):
                    web.handle_stage(con, {"lead_id": lid, "stage": "replied"})
                result = draft.reply(brain(), cfg, con, lid, p.get("text", ""))
            elif kind == "prioritise":
                lid = int(a["target_id"])
                row = con.execute("SELECT facts FROM leads WHERE id=?", (lid,)).fetchone()
                if row:
                    f2 = json.loads(row["facts"] or "{}")
                    f2["write_next"] = db.now()[:10]
                    con.execute("UPDATE leads SET facts=? WHERE id=?", (json.dumps(f2, ensure_ascii=False), lid))
                    db.log_event(con, lid, "moved to the front by Arfan: write to this one next")
                    result = "at the front of the next run"
            elif kind == "edit_lead":
                lid = int(a["target_id"])
                for f in ("phone", "email", "website", "person"):
                    if p.get(f):
                        con.execute(f"UPDATE leads SET {f}=?, updated=? WHERE id=?", (p[f], db.now(), lid))
                if p.get("next_follow_up"):
                    con.execute("UPDATE leads SET next_follow_up=? WHERE id=?", (p["next_follow_up"], lid))
                if p.get("email"):      # an address Arfan typed himself is one he vouches for
                    row = con.execute("SELECT facts FROM leads WHERE id=?", (lid,)).fetchone()
                    f2 = json.loads(row["facts"] or "{}"); f2["contact_source"] = "entered by Arfan"
                    con.execute("UPDATE leads SET facts=? WHERE id=?", (json.dumps(f2, ensure_ascii=False), lid))
                db.log_event(con, lid, "details edited in the admin" + (f"; note: {p['note']}" if p.get("note") else ""))
                result = "saved"
            elif kind == "attempt":      # a call or message Arfan tried by hand that did not get through
                db.log_event(con, int(a["target_id"]), "tried by hand: " + str(p.get("what") or "no answer")[:120])
                result = "noted"
            elif kind == "suppress":
                lead = con.execute("SELECT * FROM leads WHERE id=?", (int(a["target_id"]),)).fetchone()
                if lead:
                    db.suppress(con, lead, p.get("reason") or "marked in the admin")
                    result = "on the do-not-contact list"
            elif kind == "brief":
                result = draft.call_brief(brain(), cfg, con, int(a["target_id"]))
            elif kind == "add_lead":
                lead = {
                    "business": p.get("business") or "Unnamed lead", "sector": p.get("sector") or None,
                    "city": p.get("city") or None, "country": p.get("country") or None,
                    "phone": p.get("phone") or None, "email": p.get("email") or None, "website": p.get("website") or None,
                    "source": "manual", "source_kind": "manual",
                    "source_url": p.get("source_url") or "manual:added in admin",
                    "contact_url": p.get("source_url") or None,
                    "found_text": "Added by Arfan: " + (p.get("note") or "no notes"),
                    "facts": {"added_by": "Arfan, in the admin"},
                }
                lid, new = db.upsert_lead(con, lead)
                result = f"added as lead {lid}" if new else f"already in store as lead {lid}"
            elif kind == "hunt":
                con.execute("INSERT INTO custom_hunts (brief, kind, market, status, created) VALUES (?,?,?,?,?)",
                            (p.get("brief", ""), act or "directory", p.get("market") or "Global", "pending", db.now()))
                result = "queued for the next run"
            elif kind == "run_now":
                result = start_background_run()
            con.commit()
        except BudgetExceeded as e:
            result = f"not done: {e}"
        except Exception as e:  # one bad action never blocks the rest
            result = f"failed: {e}"[:250]
            log(f"  action {a.get('id')} failed: {e}")
        acks.append({"id": a["id"], "result": result})
        log(f"  action {a['id']} {a['kind']} {a.get('action') or ''}: {result}")
    brain.notes += [x["result"] for x in acks]
    if own:
        brain.close()
    return acks


def start_background_run() -> str:
    if db.run_locked():
        return "a run is already going"
    subprocess.Popen([str(db.ROOT / "agent"), "run"], cwd=db.ROOT, stdout=subprocess.DEVNULL,
                     stderr=subprocess.DEVNULL, start_new_session=True)
    return "run started"


def state(con, cfg) -> dict:
    runs = []
    for r in api.runs(con)["runs"]:
        runs.append({"id": r["id"], "started": _dt(r["started"]), "ended": _dt(r["ended"]), "status": r["status"],
                     "cost_usd": r["cost_usd"] or 0, "summary": r["summary"], "steps": r["steps"]})
    return {
        "leads": _rows(con, "SELECT * FROM leads"),
        "drafts": _rows(con, "SELECT * FROM drafts"),
        "events": _rows(con, "SELECT * FROM events ORDER BY id DESC LIMIT 5000"),
        "runs": runs,
        "spend_days": _rows(con, "SELECT substr(ts,1,10) day, ROUND(SUM(usd),4) usd, SUM(web_searches) searches "
                                 "FROM spend GROUP BY day ORDER BY day DESC LIMIT 400"),
        "agent": {"schedule": "06:30 daily", "backup": _latest_backup(), "cap_run": cfg["budget"]["per_run_usd"],
                  "cap_month": cfg["budget"]["per_month_usd"], "drafts_per_run": cfg["budget"]["drafts_per_run"],
                  "hunts_per_run": cfg["budget"]["hunts_per_run"],
                  "foursquare": foursquare.status(),
                  "areas": [a["name"] for a in tomllib.loads((db.ROOT / "config.toml").read_text()).get("overture", {}).get("areas", [])]},
    }


def sync(con, cfg: dict, log) -> dict:
    if draft.BATCH_FILE.exists():  # half-price drafts from the last run that were still processing
        try:
            import anthropic
            draft.collect_batch(anthropic.Anthropic(), cfg, con, log, cfg["prices"])
        except Exception as e:
            log(f"batch drafts not collected yet: {e}")
    from . import autopilot
    from .run import apply_env
    apply_env(cfg)                # also sets whether cold email is allowed
    brain = Brain(con, cfg)
    res0 = _call(cfg, {"op": "pull"})
    pulled = res0.get("actions", [])
    if isinstance(res0.get("config"), dict):      # the admin's Settings tab; used from the next load of the config
        from .run import OVERRIDES
        OVERRIDES.parent.mkdir(parents=True, exist_ok=True)
        OVERRIDES.write_text(json.dumps(res0["config"], ensure_ascii=False, indent=1))
    acks = apply_actions(con, cfg, pulled, log, brain) if pulled else []
    try:                           # job posts expire fast: keep the bid lists true between runs as well
        from . import bids
        bids.tidy(con, cfg, log)
    except Exception as e:
        log(f"bids not tidied: {e}")
    # People who wrote to us through the website join the same pipeline; an answer is drafted for each new one.
    taken, erased = [], []
    try:
        from . import enquiries
        erased = enquiries.erase(con, res0.get("enquiries_gone") or [], log)
        taken = enquiries.take(con, res0.get("enquiries") or [], log)
        enquiries.stages(con, res0.get("enquiry_stages") or [], log)
        enquiries.draft_missing(con, cfg, brain, log)
    except Exception as e:
        log(f"website enquiries not taken in: {e}")
    autopilot.step(con, cfg, _call, brain, log)
    brain.close()
    try:                           # a fresh snapshot of the store every few hours, for the off-server backup
        from . import backup
        backup.make_if_due()
    except Exception as e:
        log(f"backup snapshot not made: {e}")
    st = state(con, cfg)
    # the admin's columns have fixed widths: trim to fit, so one long value can never block the whole sync
    widths = {"business": 190, "person": 190, "sector": 120, "city": 120, "country": 80, "market": 40, "source": 120,
              "source_kind": 20, "website": 255, "phone": 60, "email": 190, "tier_reason": 255}
    for row in st["leads"]:
        row.pop("dedupe_key", None)
        for k, w in widths.items():
            if isinstance(row.get(k), str) and len(row[k]) > w:
                row[k] = row[k][:w]
    for row in st["drafts"]:
        if isinstance(row.get("subject"), str):
            row["subject"] = row["subject"][:255]
    # Big stores go up in parts so no single request gets too large; each part is an upsert.
    CH = 250
    first = {"op": "push", "ack": acks, "runs": st["runs"], "spend_days": st["spend_days"], "agent": st["agent"],
             "leads": st["leads"][:CH], "drafts": st["drafts"][:CH * 3], "events": st["events"][:CH * 4],
             # every draft that exists: the admin drops any it still shows that the agent has withdrawn
             "draft_ids": [d["id"] for d in con.execute("SELECT id FROM drafts")],
             "enquiries": taken, "enquiries_erased": erased, "enquiry_seen": res0.get("enquiry_seen")}
    res = _call(cfg, first)
    pushed = res.get("leads", 0)
    i = 1
    while i * CH < len(st["leads"]) or i * CH * 3 < len(st["drafts"]) or i * CH * 4 < len(st["events"]):
        part = {"op": "push", "leads": st["leads"][i * CH:(i + 1) * CH], "drafts": st["drafts"][i * CH * 3:(i + 1) * CH * 3],
                "events": st["events"][i * CH * 4:(i + 1) * CH * 4]}
        pushed += _call(cfg, part).get("leads", 0)
        i += 1
    res = {"leads": pushed}
    log(f"sync: {len(pulled)} decisions applied, {res.get('leads', 0)} leads mirrored")
    return {"pulled": len(pulled), "pushed": res.get("leads", 0)}
