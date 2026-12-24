"""The live digest: a tiny local web page where Arfan approves, edits or skips.

Binds to 127.0.0.1 only. Every form carries a random token made at start-up,
and requests from another origin are refused, so no other web page can press
the buttons for him.
"""
from __future__ import annotations

import secrets
import webbrowser
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from . import db, draft, report

TOKEN = secrets.token_urlsafe(24)


def handle_act(con, f: dict) -> None:
    did = int(f["draft_id"])
    action = f["action"]
    d = con.execute("SELECT * FROM drafts WHERE id=?", (did,)).fetchone()
    if not d:
        return
    body = f.get("body", d["body"]).replace("\r\n", "\n").strip()
    subject = f.get("subject", d["subject"])
    t = db.now()
    if action in ("save", "approve") and body != d["body"]:
        db.log_event(con, d["lead_id"], f"draft {did} edited by Arfan")
    if action == "save":
        con.execute("UPDATE drafts SET body=?, subject=? WHERE id=?", (body, subject, did))
    elif action == "approve":
        con.execute("UPDATE drafts SET body=?, subject=?, status='approved', decided=? WHERE id=?", (body, subject, t, did))
        db.log_event(con, d["lead_id"], f"draft {did} approved")
    elif action == "unapprove":
        con.execute("UPDATE drafts SET status='pending', decided=NULL WHERE id=?", (did,))
    elif action == "skip":
        con.execute("UPDATE drafts SET status='skipped', decided=? WHERE id=?", (t, did))
        db.log_event(con, d["lead_id"], f"draft {did} skipped")
    elif action == "lost":
        con.execute("UPDATE drafts SET status='skipped', decided=? WHERE lead_id=? AND status IN ('pending','waiting')", (t, d["lead_id"]))
        db.set_stage(con, d["lead_id"], "lost", "closed from digest")
    elif action == "sent":
        con.execute("UPDATE drafts SET status='sent', decided=? WHERE id=?", (t, did))
        db.log_event(con, d["lead_id"], f"draft {did} ({d['kind']}, {d['channel']}) sent by Arfan")
        lead = con.execute("SELECT stage FROM leads WHERE id=?", (d["lead_id"],)).fetchone()
        if d["kind"] == "first":
            db.set_stage(con, d["lead_id"], "contacted", d["channel"])
            draft.schedule_followups(con, d["lead_id"], date.today())
        elif d["kind"] == "day3" and lead["stage"] == "contacted":
            con.execute("UPDATE leads SET next_follow_up=(SELECT due FROM drafts WHERE lead_id=? AND kind='day7') WHERE id=?",
                        (d["lead_id"], d["lead_id"]))
    con.commit()


def handle_stage(con, f: dict) -> None:
    lead_id, stage = int(f["lead_id"]), f["stage"]
    db.set_stage(con, lead_id, stage, "set in digest")
    if stage != "contacted":  # replied/booked/won/lost: stop pending follow-ups
        con.execute("UPDATE drafts SET status='skipped', decided=? WHERE lead_id=? AND status IN ('waiting','pending') "
                    "AND kind!='first'", (db.now(), lead_id))
    con.commit()


def make_handler(cfg):
    host, port = cfg["agent"]["digest_host"], cfg["agent"]["digest_port"]
    allowed_origins = {f"http://{host}:{port}", f"http://localhost:{port}"}

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _send(self, code: int, body: str, ctype="text/html; charset=utf-8"):
            b = body.encode()
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(b)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Frame-Options", "DENY")
            self.end_headers()
            self.wfile.write(b)

        def do_GET(self):
            if urlparse(self.path).path != "/":
                return self._send(404, "not found", "text/plain")
            con = db.connect()
            self._send(200, report.render(con, cfg, token=TOKEN))

        def do_POST(self):
            origin = self.headers.get("Origin")
            if origin and origin not in allowed_origins:
                return self._send(403, "forbidden", "text/plain")
            n = int(self.headers.get("Content-Length", 0))
            f = {k: v[0] for k, v in parse_qs(self.rfile.read(n).decode(), keep_blank_values=True).items()}
            if not secrets.compare_digest(f.get("token", ""), TOKEN):
                return self._send(403, "stale page: reload the digest", "text/plain")
            con = db.connect()
            path = urlparse(self.path).path
            if path == "/act":
                handle_act(con, f)
            elif path == "/stage":
                handle_stage(con, f)
            self.send_response(303)
            self.send_header("Location", "/")
            self.end_headers()

    return H


def serve(cfg, open_browser: bool = True) -> None:
    host, port = cfg["agent"]["digest_host"], cfg["agent"]["digest_port"]
    httpd = ThreadingHTTPServer((host, port), make_handler(cfg))
    url = f"http://{host}:{port}/"
    print(f"Digest at {url} (Ctrl+C to stop)")
    if open_browser:
        webbrowser.open(url)
    httpd.serve_forever()
