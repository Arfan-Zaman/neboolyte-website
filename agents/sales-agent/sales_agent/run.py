"""The daily run: find -> store -> qualify -> draft -> digest. Sends nothing."""
from __future__ import annotations

import json
import tomllib
import traceback
from datetime import date, datetime, timedelta
from pathlib import Path

from . import bids, db, draft, qualify, report
from .llm import BudgetExceeded, Claude
from .sources import foursquare, import_md, licences, osm, outside, overture, sitecheck, web_hunt

import anthropic

ROOT = db.ROOT
LOGS = ROOT / "logs"


class NoKey(Exception):
    pass


OVERRIDES = ROOT / "data" / "admin-settings.json"


def load_config() -> dict:
    """config.toml, then whatever Arfan set on the admin's Settings tab (saved here at each sync)."""
    cfg = tomllib.loads((ROOT / "config.toml").read_text())
    cfg.setdefault("bids", {})
    try:
        o = json.loads(OVERRIDES.read_text())
    except (OSError, ValueError):
        return cfg
    b, ap, ov = cfg["budget"], cfg.setdefault("autopilot", {}), cfg.setdefault("overture", {})
    for k in ("drafts_per_run", "enrich_per_run", "per_run_usd", "per_month_usd"):
        if isinstance(o.get(k), (int, float)) and o[k] > 0:
            b[k] = o[k]
    if isinstance(o.get("max_per_day"), int):
        ap["max_per_day"] = o["max_per_day"]
    ap["tiers"] = ["hot"] if o.get("autopilot_tiers") == "hot" else ["hot", "maybe"]
    ap["only_addresses_seen_on_their_site"] = bool(o.get("strict_email"))
    ov["sectors_off"] = list(o.get("sectors_off") or [])
    if "licences_on" in o:
        cfg.setdefault("licences", {})["enabled"] = bool(o["licences_on"])
    if "foursquare_on" in o:
        cfg.setdefault("foursquare", {})["enabled"] = bool(o["foursquare_on"])
    off = set(o.get("areas_off") or [])
    ov["areas"] = [a for a in ov.get("areas", []) + list(o.get("extra_areas") or []) if a.get("name") not in off]
    cfg["summary_email"] = o.get("summary_email") or ""
    if "cold_email" in o:
        cfg.setdefault("outreach", {})["cold_email"] = bool(o["cold_email"])
    if isinstance(o.get("bid_accounts"), dict):       # job sites where he said he has no account: nothing is drafted
        cfg["bids"]["no_account"] = sorted(k for k, v in o["bid_accounts"].items() if v == "no")
    if isinstance(o.get("bid_stale_days"), int) and 2 <= o["bid_stale_days"] <= 30:
        cfg["bids"]["stale_days"] = o["bid_stale_days"]
    return cfg


def apply_env(cfg: dict) -> dict:
    """Machine-specific settings from .env (a server with short job limits waits less for the draft batch;
    the 10-minute sync collects it instead)."""
    import os
    if os.environ.get("SALES_BATCH_WAIT", "").isdigit():
        cfg["budget"]["batch_wait_seconds"] = int(os.environ["SALES_BATCH_WAIT"])
    draft.COLD_EMAIL = bool(cfg.get("outreach", {}).get("cold_email", False))
    return cfg


def load_env() -> None:
    """Read .env (KEY=value lines) into the environment without printing anything."""
    import os
    p = ROOT / ".env"
    if not p.exists():
        return
    for line in p.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


class Log:
    def __init__(self):
        LOGS.mkdir(exist_ok=True)
        self.path = LOGS / f"{date.today().isoformat()}.log"
        self.f = self.path.open("a")

    def __call__(self, msg: str) -> None:
        line = f"{datetime.now().strftime('%H:%M:%S')} {msg}"
        print(line, flush=True)
        self.f.write(line + "\n")
        self.f.flush()


def _rotate(items: list, n: int, salt: int = 0) -> list:
    if not items:
        return []
    start = (date.today().toordinal() * n + salt) % len(items)
    return [items[(start + i) % len(items)] for i in range(min(n, len(items)))]


def _by_region(areas: list[dict], n: int, always: list[str] | None = None) -> list[dict]:
    """One area from each region in turn, moving on every day, so no region is favoured.
    A region with more areas does not get more turns; its areas just take turns among themselves."""
    regions: dict[str, list[dict]] = {}
    for a in areas:
        regions.setdefault(a.get("region") or a.get("market") or "Other", []).append(a)
    day = date.today().toordinal()
    out = []
    for name in always or []:          # home markets: one area from each, every run
        if name in regions and len(out) < n:
            group = regions.pop(name)
            out.append(group[day % len(group)])
    names = list(regions)
    if not names:
        return out
    n = n - len(out)
    for i in range(min(n, sum(len(v) for v in regions.values()))):
        k = day * n + i
        group = regions[names[k % len(names)]]
        pick = group[(k // len(names)) % len(group)]
        if pick not in out:
            out.append(pick)
    return out


def run(only: str | None = None, import_files: list[str] | None = None, no_hunts: bool = False,
        scheduled: bool = False) -> int:
    load_env()
    cfg = apply_env(load_config())
    log = Log()
    con = db.connect()
    if scheduled:
        done = con.execute("SELECT started FROM runs WHERE status='ok' AND summary LIKE '%new_leads%' "
                           "AND started >= datetime('now','localtime','-12 hours') ORDER BY id DESC LIMIT 1").fetchone()
        if done:
            log(f"scheduled run skipped: a full run already finished at {done['started'][11:16]}")
            return 0
    if db.run_locked():
        log("another run is already going; not starting a second one")
        return 0
    import os
    db.LOCK.write_text(str(os.getpid()))
    try:
        return _run(cfg, log, con, only, import_files, no_hunts)
    finally:
        db.LOCK.unlink(missing_ok=True)


def _run(cfg, log, con, only, import_files, no_hunts) -> int:
    run_id = con.execute("INSERT INTO runs (started, status) VALUES (?, 'running')", (db.now(),)).lastrowid
    con.commit()
    log(f"run {run_id} started")
    summary = {"new_leads": 0, "seen_again": 0, "qualified": 0, "drafted": 0, "followups_due": 0,
               "stopped": None, "errors": []}
    claude = None
    try:
        summary["followups_due"] = draft.release_due_followups(con)
        con.commit()

        found: list[dict] = []
        for path in import_files or []:
            rows = import_md.run(path)
            log(f"import {path}: {len(rows)} rows")
            found += rows

        if not no_hunts and cfg["osm"]["enabled"] and only in (None, "osm"):
            pairs = [(a, c) for a in cfg["discovery"]["areas"] for c in cfg["osm"]["categories"]]
            for area, cat in _rotate(pairs, cfg["osm"]["per_run"], salt=3):
                try:
                    rows = osm.run(area, cat, cfg["osm"]["max_results"])
                    log(f"osm {cat['tag']} in {area}: {len(rows)} without a website tag")
                    found += rows
                except Exception as e:  # network or Overpass busy: skip, try another day
                    summary["errors"].append(f"osm {area} {cat['tag']}: {e}")
                    log(f"osm {area} {cat['tag']} failed: {e}")

        ov = cfg.get("overture", {})
        if not no_hunts and ov.get("enabled") and only in (None, "osm"):
            for area in _by_region(ov["areas"], ov.get("areas_per_run", 5), ov.get("always_regions")):
                try:
                    found += overture.run(con, area, ov.get("leads_per_area", 15), ov.get("min_confidence", 0.7), log,
                                          set(ov.get("sectors_off", [])))
                except Exception as e:
                    summary["errors"].append(f"overture {area['name']}: {e}")
                    log(f"overture {area['name']} failed: {e}")

        lic = cfg.get("licences", {})
        if not no_hunts and lic.get("enabled") and only in (None, "osm"):
            for key in lic.get("feeds", []):
                try:
                    found += licences.run(con, key, lic.get("per_run", 4), lic.get("days", 45), log,
                                          set(ov.get("sectors_off", [])))
                except Exception as e:  # the register is down or changed: skip, try another day
                    summary["errors"].append(f"licences {key}: {e}")
                    log(f"licences {key} failed: {e}")

        fsq = cfg.get("foursquare", {})
        if not no_hunts and fsq.get("enabled") and only in (None, "osm"):
            if not foursquare.token():
                log("foursquare: no HF_TOKEN in .env, skipped")
            else:
                release = None
                for area in _by_region(ov.get("areas", []), fsq.get("areas_per_run", 4), ov.get("always_regions")):
                    try:
                        rows = foursquare.run(con, area, fsq.get("leads_per_area", 3), log, set(ov.get("sectors_off", [])),
                                              fsq.get("fresh_days", 365), fsq.get("max_download_mb", 300))
                        found += rows
                        release = (rows[0]["facts"]["data_from"].rsplit(" ", 1)[-1] if rows else release)
                        foursquare._note("ready", f"Last read {area['name']}: took {len(rows)}.", release)
                    except Exception as e:  # refused token, files too broad, network: say why, try another day
                        state, note = foursquare.explain(e)
                        foursquare._note(state, note)
                        summary["errors"].append(f"foursquare {area['name']}: {note}")
                        log(f"foursquare {area['name']} failed: {note}")
                        if state in ("refused", "too_broad"):
                            break       # the next area would fail the same way

        def save(rows):
            for lead in rows:
                _, new = db.upsert_lead(con, lead)
                summary["new_leads" if new else "seen_again"] += 1
            con.commit()

        save(found)
        outside.apply(con, cfg["agent"].get("outside_logs", []), log)

        import os
        if not os.environ.get("ANTHROPIC_API_KEY"):
            raise NoKey()
        claude = Claude(cfg, con, run_id)
        for ch in con.execute("SELECT * FROM custom_hunts WHERE status='pending' ORDER BY id").fetchall():
            hunt = {"id": f"custom-{ch['id']}", "kind": ch["kind"], "market": ch["market"] or "Global", "query": ch["brief"]}
            log(f"custom hunt {ch['id']}: {ch['brief'][:80]}")
            try:
                rows = web_hunt.run_hunt(claude, cfg, hunt, "", log)
                save(rows)
                con.execute("UPDATE custom_hunts SET status='done', found=? WHERE id=?", (len(rows), ch["id"]))
                con.commit()
                log(f"  {len(rows)} leads recorded")
            except BudgetExceeded:
                raise
            except Exception as e:
                summary["errors"].append(f"custom hunt {ch['id']}: {e}")
        if not no_hunts and only in (None, "web"):
            hunts = cfg["hunts"]
            areas = cfg["discovery"]["areas"]
            for i, hunt in enumerate(_rotate(hunts, cfg["budget"]["hunts_per_run"])):
                area = _rotate(areas, 1, salt=i)[0]
                # Efficiency: a hunt that found nothing new on its last two tries rests for three days.
                last = con.execute("SELECT found, ts FROM hunt_log WHERE hunt=? ORDER BY id DESC LIMIT 2", (hunt["id"],)).fetchall()
                if len(last) == 2 and all(x["found"] == 0 for x in last) and last[0]["ts"][:10] > (date.today() - timedelta(days=3)).isoformat():
                    log(f"hunt {hunt['id']} resting (nothing new on its last two tries)")
                    continue
                log(f"hunt {hunt['id']} ({area})")
                before = summary["new_leads"]
                try:
                    rows = web_hunt.run_hunt(claude, cfg, hunt, area, log)
                    log(f"  {len(rows)} leads recorded")
                    save(rows)
                    con.execute("INSERT INTO hunt_log (hunt, area, ts, found) VALUES (?,?,?,?)",
                                (hunt["id"], area, db.now(), summary["new_leads"] - before))
                    con.commit()
                except BudgetExceeded:
                    raise
                except Exception as e:
                    summary["errors"].append(f"hunt {hunt['id']}: {e}")
                    log(f"  hunt failed: {e}")

        # Map leads with no phone or email: look up the public contact route (cheap, capped).
        need = con.execute(
            "SELECT * FROM leads WHERE (tier IS NULL OR (:no_cold AND tier IN ('hot','maybe') AND stage='new')) "
            "AND source_kind IN ('maps','directory','opening','job') "
            "AND phone IS NULL AND (email IS NULL OR :no_cold) "
            "AND json_extract(facts,'$.enriched') IS NULL ORDER BY id DESC LIMIT :n",
            {"n": cfg["budget"]["enrich_per_run"], "no_cold": 0 if draft.COLD_EMAIL else 1}).fetchall()
        for r in need:
            try:
                c = web_hunt.enrich(claude, cfg, r)
            except BudgetExceeded:
                raise
            except Exception as e:
                summary["errors"].append(f"enrich {r['business']}: {e}")
                continue
            facts = json.loads(r["facts"] or "{}")
            facts["enriched"] = date.today().isoformat()
            if c:
                if c["own_website"]:
                    facts["own_website_found"] = c["own_website"]
                if c["reviews"]:
                    facts["reviews_shown"] = c["reviews"]
                facts["contact_source"] = c["source_url"]
                con.execute("UPDATE leads SET phone=COALESCE(phone, NULLIF(?,'')), email=COALESCE(email, NULLIF(?,'')), "
                            "website=COALESCE(website, NULLIF(?,'')), found_text=found_text || ? WHERE id=?",
                            (c["phone"], c["email"], c["own_website"],
                             f" | Contact lookup ({c['source_url']}): {c['found_text']}", r["id"]))
                db.log_event(con, r["id"], f"contact found via {c['source_url']}")
            con.execute("UPDATE leads SET facts=? WHERE id=?", (json.dumps(facts, ensure_ascii=False), r["id"]))
            con.commit()
        log(f"contact lookups: {len(need)}")

        sitecheck.run(con, log)   # free: measured facts about their own website, used as the opening hook
        summary["qualified"] = qualify.qualify_new(claude, cfg, con, log)
        log(f"qualified {summary['qualified']}")

        if not cfg["discovery"].get("tenders", False):
            # Tenders are off: park the ones not yet answered, and drop their unsent drafts and follow-ups.
            parked = con.execute("UPDATE leads SET tier='park', tier_reason='tenders are switched off', updated=? "
                                 "WHERE source_kind='tender' AND stage IN ('new','contacted') AND COALESCE(tier,'')!='park'", (db.now(),)).rowcount
            con.execute("UPDATE drafts SET status='skipped', decided=? WHERE status IN ('pending','approved','waiting') AND kind!='reply' "
                        "AND lead_id IN (SELECT id FROM leads WHERE source_kind='tender')", (db.now(),))
            if parked:
                log(f"tenders are off: {parked} tender leads parked")
            con.commit()

        if not draft.COLD_EMAIL:
            # Cold email is off. Unsent first emails to people who never wrote to us are withdrawn, and so are the
            # email follow-ups to cold emails already sent. Leads that were never contacted go back in the pool and
            # are written to again through a channel that is allowed.
            gone = con.execute(
                "DELETE FROM drafts WHERE channel='email' AND kind!='reply' AND status IN ('pending','waiting','approved') "
                "AND lead_id IN (SELECT id FROM leads WHERE stage='new' AND COALESCE(source_kind,'')!='inbound')").rowcount
            stopped = con.execute(
                "UPDATE drafts SET status='skipped', decided=? WHERE channel='email' AND kind IN ('day3','day7') "
                "AND status IN ('pending','waiting') AND lead_id IN (SELECT id FROM leads WHERE stage='contacted')", (db.now(),)).rowcount
            con.execute("UPDATE leads SET next_follow_up=NULL WHERE stage='contacted' AND id IN "
                        "(SELECT lead_id FROM drafts WHERE channel='email' AND kind='first' AND status='sent') "
                        "AND id NOT IN (SELECT lead_id FROM drafts WHERE status IN ('pending','waiting'))")
            if gone or stopped:
                log(f"cold email is off: {gone} unsent cold emails withdrawn, {stopped} email follow-ups stopped")
            con.commit()

        from . import phones
        phones.audit(con, log)        # dead numbers and landline WhatsApps never reach his lists
        bids.tidy(con, cfg, log)       # expired job posts and unanswered bids leave the lists before anything is written

        # Who to write to today. Emails go out by themselves, so they are limited by what autopilot may send in the
        # next two days. Messages Arfan sends by hand are limited by how many already wait for him. Each group takes
        # its own best leads, so a pile of tenders or phone-only leads can never crowd out the emailable ones.
        from . import autopilot
        ready = [r for r in con.execute(
            "SELECT * FROM leads WHERE (tier IN ('hot','maybe') OR (json_extract(facts,'$.write_next') IS NOT NULL "
            "AND COALESCE(tier,'') != 'excluded')) AND stage='new' "
            "AND id NOT IN (SELECT lead_id FROM drafts) "
            "AND (phone IS NOT NULL OR email IS NOT NULL OR contact_url LIKE 'http%') "
            "AND (source_kind != 'tender' OR :tenders) "
            "ORDER BY json_extract(facts,'$.write_next') IS NOT NULL DESC, source_kind IN ('forum','request') DESC, tier='hot' DESC, score DESC LIMIT 400",
            {"tenders": 1 if cfg["discovery"].get("tenders", False) else 0}).fetchall()
            if not db.is_suppressed(con, r) and draft.channel_for(r) != "none"]
        no_account = [r for r in ready if bids.blocked(cfg, r)]
        if no_account:
            ready = [r for r in ready if not bids.blocked(cfg, r)]
            log(f"{len(no_account)} job posts wait: no account on " + ", ".join(sorted({bids.platform(r['source_url'])[1] for r in no_account})))
        waiting = con.execute("SELECT COUNT(*) FROM drafts WHERE status='pending' AND kind='first' AND channel!='email'").fetchone()[0]
        queued = con.execute("SELECT COUNT(*) FROM drafts WHERE status='pending' AND kind='first' AND channel='email'").fetchone()[0]
        per_run = cfg["budget"]["drafts_per_run"]
        email_room = min(per_run, max(0, 2 * autopilot.todays_limit(con, cfg.get("autopilot", {})) - queued))
        manual_room = min(per_run - min(email_room, sum(1 for r in ready if draft.channel_for(r) == "email")),
                          max(0, per_run - waiting))
        todo, n_email, n_manual, n_tender, n_forum = [], 0, 0, 0, 0
        for r in ready:
            ch = draft.channel_for(r)
            if r["source_kind"] in ("forum", "request"):
                # an owner asking for help is the warmest lead there is: up to five a day, whatever else is waiting
                if n_forum < 5:
                    todo.append(r); n_forum += 1
                continue
            if ch == "email":
                if n_email < email_room:
                    todo.append(r); n_email += 1
            elif n_manual < manual_room:
                if ch == "tender_form":
                    if n_tender >= 2:       # tenders need a formal bid: a couple a day is plenty
                        continue
                    n_tender += 1
                todo.append(r); n_manual += 1
        log(f"writing to {len(todo)} leads: {n_forum} owners asking for help, {n_email} by email (autopilot), {n_manual} for Arfan to send "
            f"({waiting} hand-sent drafts and {queued} emails already wait)")

        # Before writing to a business, look at it: its public presence, the gaps the evidence shows, and the one
        # gap worth writing about. The message is then built on that.
        analysed = 0
        for r in todo:
            facts = json.loads(r["facts"] or "{}")
            if facts.get("audit") or r["source_kind"] in ("forum", "tender", "request"):
                continue
            try:
                a = web_hunt.analyze(claude, cfg, r)
            except BudgetExceeded:
                raise
            except Exception as e:
                summary["errors"].append(f"analyse {r['business']}: {e}")
                continue
            facts["audit"] = a or {"found": False, "checked": date.today().isoformat()}
            if a:
                import re as _re
                a["email"] = a["email"] if _re.fullmatch(r"[^@\s]+@[^@\s]+\.[a-z]{2,}", a["email"].strip(), _re.I) else ""
                a["phone"] = a["phone"] if len(_re.sub(r"\D", "", a["phone"])) >= 7 else ""
                a["own_website"] = a["own_website"] if _re.match(r"(https?://)?[\w-]+(\.[\w-]+)+", a["own_website"].strip()) and " " not in a["own_website"].strip() else ""
                facts["audit"]["checked"] = date.today().isoformat()
                con.execute("UPDATE leads SET email=COALESCE(email, NULLIF(?,'')), phone=COALESCE(phone, NULLIF(?,'')), "
                            "website=COALESCE(website, NULLIF(?,'')) WHERE id=?", (a["email"], a["phone"], a["own_website"], r["id"]))
                if a["email"] and not r["email"]:
                    facts["contact_source"] = a["gaps"][0]["source_url"]
                analysed += 1
            con.execute("UPDATE leads SET facts=? WHERE id=?", (json.dumps(facts, ensure_ascii=False), r["id"]))
            con.commit()
        if todo:
            log(f"analysed {analysed} of {len(todo)} businesses before drafting")
            sitecheck.run(con, log)       # sites the analysis just found
            todo = [con.execute("SELECT * FROM leads WHERE id=?", (r["id"],)).fetchone() for r in todo]
        if cfg["budget"].get("batch_drafts", True) and todo:
            import time
            draft.submit_batch(claude, cfg, con, todo, log)
            waited = 0
            while waited < cfg["budget"].get("batch_wait_seconds", 900):
                time.sleep(20); waited += 20
                got = draft.collect_batch(claude.client, cfg, con, log, cfg["prices"])
                if got is not None:
                    summary["drafted"] = got
                    break
            else:
                log("batch still processing; the 10-minute sync collects the drafts when they are ready")
                summary["drafts_pending_batch"] = len(todo)
        else:
            for r in todo:
                try:
                    summary["drafted"] += 1 if draft.draft_for(claude, cfg, con, r) else 0
                except BudgetExceeded:
                    raise
                except Exception as e:
                    summary["errors"].append(f"draft {r['business']}: {e}")
                    log(f"  draft failed for {r['business']}: {e}")
        log(f"drafted {summary['drafted']} leads")
        status = "ok"
    except NoKey:
        summary["stopped"] = "no ANTHROPIC_API_KEY in .env"
        log("No Claude API key: leads saved; qualifying and drafting wait for the key.")
        status = "no_key"
    except anthropic.AuthenticationError as e:
        summary["stopped"] = f"Claude API key rejected: {e.status_code}"
        log("Claude API key was rejected; check agents/sales-agent/.env")
        status = "no_key"
    except anthropic.BadRequestError as e:
        if "credit balance" in str(e).lower():
            summary["stopped"] = "Claude API credit balance too low"
            log("STOPPED: the Claude Console organisation has no credit left.")
            status = "capped"
        else:
            summary["errors"].append(repr(e))
            log("run failed:\n" + traceback.format_exc())
            status = "failed"
    except BudgetExceeded as e:
        summary["stopped"] = str(e)
        log(f"STOPPED by spend cap: {e}")
        status = "capped"
    except Exception as e:
        summary["errors"].append(repr(e))
        log("run failed:\n" + traceback.format_exc())
        status = "failed"

    cost = claude.run_spent() if claude else 0.0
    con.execute("UPDATE runs SET ended=?, status=?, cost_usd=?, summary=? WHERE id=?",
                (db.now(), status, cost, json.dumps(summary), run_id))
    con.commit()
    out = report.write_snapshot(con, cfg)
    try:                           # the day's work is in the snapshot the off-server backup collects
        from . import backup
        b = backup.make()
        log(f"backup snapshot {b['name']}: {b['leads']} leads, checked")
    except Exception as e:
        log(f"backup snapshot not made: {e}")
    if cfg.get("sync", {}).get("enabled"):
        from . import sync
        try:
            sync.sync(con, cfg, log)
            if status != "no_key":
                q = lambda sql: con.execute(sql).fetchone()[0]
                manual = q("SELECT COUNT(*) FROM drafts WHERE status='pending' AND channel!='email' AND kind!='reply'")
                answers = q("SELECT COUNT(*) FROM drafts WHERE status='pending' AND kind='reply'")
                queued = q("SELECT COUNT(*) FROM drafts WHERE status='pending' AND channel='email' AND kind!='reply'")
                st = {k: q(f"SELECT COUNT(*) FROM leads WHERE stage='{k}'") for k in ("contacted", "replied", "call_booked", "won")}
                lines = [
                    f"Today's run: {summary['new_leads']} new leads, {summary['qualified']} qualified, {summary['drafted']} written to. Cost US${cost:.2f}.",
                    "",
                    f"Waiting for you: {manual} messages to approve (WhatsApp, calls, forms) and {answers} replies to answer.",
                    f"Emails queued for autopilot: {queued}.",
                    f"Pipeline: {st['contacted']} contacted, {st['replied']} replied, {st['call_booked']} calls booked, {st['won']} won.",
                ]
                if summary.get("stopped"):
                    lines += ["", f"Stopped early: {summary['stopped']}"]
                if summary.get("errors"):
                    lines += ["", f"{len(summary['errors'])} problems, see Spend & runs."]
                lines += ["", "Open: https://neboolyte.com/admin/sales"]
                body = "\n".join(lines)
                sync._call(cfg, {"op": "notify", "subject": f"Sales agent: {summary['new_leads']} new leads, {summary['drafted']} written to", "body": body})
        except Exception as e:
            log(f"sync to the admin failed: {e}")
    log(f"run {run_id} {status}: US${cost:.3f}; {json.dumps(summary)}")
    log(f"digest snapshot: {out}")
    return 0 if status != "failed" else 1
