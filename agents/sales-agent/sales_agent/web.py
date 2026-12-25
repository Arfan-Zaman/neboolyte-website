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

import json
import mimetypes
from pathlib import Path

from . import api, db, draft, report

STATIC = Path(__file__).resolve().parent / "static"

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
    if action == "approve" and body != d["body"] and len(body) > 40:
        # His own rewrite is the best example of his voice: future drafts for this channel learn from it.
        con.execute("INSERT INTO voice_examples (channel, kind, original, final, ts) VALUES (?,?,?,?,?)",
                    (d["channel"], d["kind"], d["body"], body, t))
    if action == "save":
        con.execute("UPDATE drafts SET body=?, subject=? WHERE id=?", (body, subject, did))
        if "alt_body" in f:
            con.execute("UPDATE drafts SET alt_body=? WHERE id=?", (f["alt_body"], did))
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
    if stage in ("won", "lost"):   # outcomes: what it was worth, or why it was lost
        if f.get("value") not in (None, ""):
            try:
                con.execute("UPDATE leads SET deal_value=? WHERE id=?", (float(f["value"]), lead_id))
            except ValueError:
                pass
        if f.get("reason"):
            con.execute("UPDATE leads SET close_reason=? WHERE id=?", (str(f["reason"])[:300], lead_id))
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

        def _json(self, obj, code=200):
            self._send(code, json.dumps(obj, ensure_ascii=False, default=str), "application/json; charset=utf-8")

        def do_GET(self):
            u = urlparse(self.path)
            path, qs = u.path, parse_qs(u.query)
            con = db.connect()
            if path == "/":
                page = (STATIC / "app.html").read_text().replace("__TOKEN__", TOKEN)
                return self._send(200, page)
            if path == "/digest":
                return self._send(200, report.render(con, cfg, token=TOKEN))
            if path.startswith("/static/"):
                f = (STATIC / path.removeprefix("/static/")).resolve()
                if STATIC not in f.parents or not f.is_file():
                    return self._send(404, "not found", "text/plain")
                b = f.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", mimetypes.guess_type(f.name)[0] or "application/octet-stream")
                self.send_header("Content-Length", str(len(b)))
                self.send_header("Cache-Control", "max-age=86400")
                self.end_headers()
                return self.wfile.write(b)
            if path == "/api/state":
                return self._json(api.state(con, cfg))
            if path == "/api/leads":
                return self._json(api.leads(con))
            if path.startswith("/api/lead/"):
                d = api.lead(con, int(path.rsplit("/", 1)[1]))
                return self._json(d) if d else self._json({"error": "not found"}, 404)
            if path == "/api/drafts":
                return self._json(api.drafts(con, qs.get("status", ["pending"])[0]))
            if path == "/api/runs":
                return self._json(api.runs(con))
            return self._send(404, "not found", "text/plain")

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
            if "application/json" in (self.headers.get("Accept") or ""):
                return self._json({"ok": True})
            self.send_response(303)
            self.send_header("Location", "/digest")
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
