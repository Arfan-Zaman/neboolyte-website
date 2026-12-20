#!/usr/bin/env python3
"""Serve site/dist locally with the same security headers as public/.htaccess, to test the Content-Security-Policy
before it goes to Hostinger. Run from the repo root:  python3 tools/serve-dist-with-headers.py  (port 4399)"""
import http.server, re, pathlib, functools
ROOT = pathlib.Path(__file__).resolve().parent.parent / "site"
ht = (ROOT / "public/.htaccess").read_text()
HEADERS = [(m.group(1), m.group(2)) for m in re.finditer(r'Header always set (\S+) "(.+?)"(?: env=HTTPS)?\s*$', ht, re.M) if m.group(1) != "Strict-Transport-Security"]
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        for k, v in HEADERS: self.send_header(k, v.replace("; upgrade-insecure-requests", ""))
        super().end_headers()
http.server.ThreadingHTTPServer(("127.0.0.1", 4399), functools.partial(H, directory=str(ROOT / "dist"))).serve_forever()
