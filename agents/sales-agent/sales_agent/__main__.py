"""Command line: ./agent <command>

  run                 the daily run (find, qualify, draft, write the digest)
  run --import FILE   also import one of Arfan's research tables
  run --no-hunts      only qualify/draft what is already stored (plus imports)
  serve               open the live digest to approve, edit or skip
  weekly              write this week's pipeline summary to reports/
  status              counts, spend and the last run, in the terminal
  sync                two-way sync with the admin (neboolyte.com/admin, Sales agent)
  chase               find an email or mobile for every hot lead that has no way to be reached
  reply ID TEXT       record what a lead answered and draft Arfan's reply
  adopt FILE          take over leads messaged outside the agent (JSON list: lead_id, sent_on, channel, text)
  stage ID STAGE      move a lead (new, contacted, replied, call_booked, won, lost)
  foursquare-check    prove the Foursquare data token in .env works (free, adds no leads)
"""
from __future__ import annotations

import argparse
import json
import sys

from . import db, report
from .run import load_config, run


def main() -> int:
    ap = argparse.ArgumentParser(prog="agent", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--import", dest="imports", action="append", default=[])
    r.add_argument("--no-hunts", action="store_true")
    r.add_argument("--only", choices=["osm", "web"])
    r.add_argument("--scheduled", action="store_true", help="the daily timer: skips if today's run is already done")
    s = sub.add_parser("serve")
    s.add_argument("--no-browser", action="store_true")
    sub.add_parser("weekly")
    sub.add_parser("status")
    sub.add_parser("sync")
    sub.add_parser("chase")
    ad = sub.add_parser("adopt")
    ad.add_argument("file")
    rp = sub.add_parser("reply")
    rp.add_argument("lead_id", type=int)
    rp.add_argument("text", nargs="+")
    sub.add_parser("backup", help="make a checked snapshot of the lead store now")
    sub.add_parser("backup-pull", help="on another computer: fetch the newest snapshot from the server")
    rs = sub.add_parser("restore", help="put a snapshot back as the live store")
    rs.add_argument("file")
    sub.add_parser("foursquare-check", help="prove the Foursquare data token works; costs nothing, adds no leads")
    st = sub.add_parser("stage")
    st.add_argument("lead_id", type=int)
    st.add_argument("stage", choices=db.STAGES)
    a = ap.parse_args()

    if a.cmd == "run":
        return run(only=a.only, import_files=a.imports, no_hunts=a.no_hunts, scheduled=a.scheduled)
    from .run import load_env, Log
    load_env()
    cfg = load_config()
    if a.cmd in ("backup", "backup-pull", "restore"):
        from pathlib import Path
        from . import backup
        stamp = db.now()[:16].replace("T", " ")
        try:
            if a.cmd == "backup":
                i = backup.make()
                print(f"{stamp} snapshot {i['name']}: {i['leads']} leads, {i['drafts']} drafts, {i['bytes'] // 1024} KB, checked")
            elif a.cmd == "backup-pull":
                i = backup.pull(cfg)
                print(f"{stamp} copied {i['name']} from the server: {i['leads']} leads, {i['drafts']} drafts, "
                      f"{i['bytes'] // 1024} KB, opens cleanly; {i['kept']} day{'' if i['kept'] == 1 else 's'} kept in {Path(i['path']).parent}")
            else:
                i = backup.restore(Path(a.file).expanduser())
                print(f"{stamp} restored: {i['leads']} leads, {i['drafts']} drafts, {i['do_not_contact']} on the do-not-contact list.")
                if i["replaced_store_kept_as"]:
                    print("The store it replaced is kept as", i["replaced_store_kept_as"])
        except Exception as e:
            print(f"{stamp} {a.cmd} failed: {e}")
            return 1
        return 0
    if a.cmd == "foursquare-check":
        from .sources import foursquare
        fsq = cfg.get("foursquare", {})
        s = foursquare.check(cfg.get("overture", {}).get("areas", []), fsq.get("max_download_mb", 300))
        return 0 if s["state"] == "ready" else 1
    con = db.connect()
    if a.cmd == "sync":
        from . import sync
        try:
            sync.sync(con, cfg, Log())
        except sync.SyncError as e:
            print("sync:", e)
            return 1
        return 0
    if a.cmd in ("chase", "reply", "adopt"):
        from . import chase as chase_mod, draft, sync
        from .run import apply_env
        log = Log()
        brain = sync.Brain(con, apply_env(cfg))
        try:
            if a.cmd == "chase":
                res = chase_mod.chase(brain(), cfg, con, log)
                brain.notes.append(f"chase: {len(res['email_found'])} emails, {len(res['mobile_found'])} mobiles, {len(res['nothing'])} nothing")
                log("chase done: " + json.dumps(res, ensure_ascii=False))
            elif a.cmd == "adopt":
                for item in json.loads(open(a.file).read()):
                    res = draft.adopt(brain(), cfg, con, int(item["lead_id"]), item["sent_on"], item["channel"], item["text"])
                    brain.notes.append(f"lead {item['lead_id']}: {res}")
                    log(f"lead {item['lead_id']}: {res}")
            else:
                from . import web
                st = con.execute("SELECT stage FROM leads WHERE id=?", (a.lead_id,)).fetchone()
                if st and st["stage"] in ("new", "contacted"):
                    web.handle_stage(con, {"lead_id": a.lead_id, "stage": "replied"})
                res = draft.reply(brain(), cfg, con, a.lead_id, " ".join(a.text))
                brain.notes.append(res)
                log(res)
            con.commit()
        finally:
            brain.close()
        try:
            sync.sync(con, cfg, log)
        except Exception as e:
            log(f"sync failed: {e}")
        return 0
    if a.cmd == "serve":
        from .web import serve
        serve(cfg, open_browser=not a.no_browser)
    elif a.cmd == "weekly":
        print(report.weekly(con))
    elif a.cmd == "stage":
        db.set_stage(con, a.lead_id, a.stage, "set from command line")
        con.commit()
    elif a.cmd == "status":
        q = lambda sql: con.execute(sql).fetchall()
        print("leads by tier:", {r[0]: r[1] for r in q("SELECT COALESCE(tier,'unqualified'), COUNT(*) FROM leads GROUP BY 1")})
        print("leads by stage:", {r[0]: r[1] for r in q("SELECT stage, COUNT(*) FROM leads GROUP BY 1")})
        print("drafts:", {r[0]: r[1] for r in q("SELECT status, COUNT(*) FROM drafts GROUP BY 1")})
        print("spend this month: US$%.3f" % q("SELECT COALESCE(SUM(usd),0) FROM spend WHERE substr(ts,1,7)=strftime('%Y-%m','now','localtime')")[0][0])
        last = q("SELECT * FROM runs ORDER BY id DESC LIMIT 1")
        if last:
            print("last run:", last[0]["started"], last[0]["status"], "US$%.3f" % (last[0]["cost_usd"] or 0),
                  json.loads(last[0]["summary"] or "{}"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
