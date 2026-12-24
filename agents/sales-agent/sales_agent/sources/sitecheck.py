"""A small, honest check of a lead's own public website. No AI, no cost.

Fetches the home page once (like any visitor) and records only what can be measured:
whether it loads, uses https, is built for phones, shows a phone or WhatsApp link, offers
booking, and how heavy and slow the page was from here. The results are stored as checked
facts with the date, so drafts can say "your site has no WhatsApp button" and the fact
guard knows the claim is real. Nothing is guessed; what could not be measured is left out.
"""
from __future__ import annotations

import ipaddress
import re
import socket
import time
import urllib.error
import urllib.request
from datetime import date
from urllib.parse import urlparse

MAX_BYTES = 800_000
UA = "Mozilla/5.0 (compatible; site-check/1.0; one-page visit)"


def _public(host: str) -> bool:
    try:
        for info in socket.getaddrinfo(host, None):
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                return False
        return True
    except OSError:
        return False


def check(url: str, email: str | None = None) -> dict | None:
    if not url:
        return None
    if "://" not in url:
        url = "https://" + url
    u = urlparse(url)
    if u.scheme not in ("http", "https") or not u.hostname or not _public(u.hostname):
        return None
    out = {"url": url, "checked": date.today().isoformat()}
    t0 = time.time()
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html"})
        with urllib.request.urlopen(req, timeout=12) as r:
            raw = r.read(MAX_BYTES)
            final = r.geturl()
            out["status"] = r.status
    except urllib.error.HTTPError as e:
        return out | {"loads": f"no (error {e.code})"}
    except Exception as e:
        return out | {"loads": f"no ({type(e).__name__})"}
    secs = round(time.time() - t0, 1)
    html = raw.decode("utf-8", "ignore")
    low = html.lower()
    out["loads"] = "yes"
    out["https"] = "yes" if final.startswith("https://") else "no"
    out["seconds_to_load_from_our_check"] = secs
    out["page_size_kb"] = round(len(raw) / 1024)
    m = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
    out["title"] = re.sub(r"\s+", " ", m.group(1)).strip()[:120] if m else "none"
    out["built_for_phones"] = "yes" if 'name="viewport"' in low or "name='viewport'" in low else "no viewport tag"
    out["phone_link"] = "yes" if "href=\"tel:" in low or "href='tel:" in low else "none found"
    out["whatsapp_link"] = "yes" if "wa.me/" in low or "api.whatsapp.com" in low or "whatsapp://" in low else "none found"
    out["online_booking"] = "yes" if re.search(r"book (now|online|an appointment)|booking|calendly|fresha|booksy|reserve", low) else "none found"
    out["meta_description"] = "yes" if re.search(r'<meta[^>]+name=["\']description["\']', low) else "none"
    out["business_schema"] = "yes" if "application/ld+json" in low else "none"
    if email:
        out["listing_email_shown_on_site"] = "yes" if email.lower() in low else "not on the home page"
    y = re.findall(r"(?:©|&copy;|copyright)\s*(?:\d{4}\s*[-–]\s*)?(20\d{2})", html, re.I)
    if y:
        out["copyright_year_shown"] = max(y)
    return out


def run(con, log, limit: int = 20) -> int:
    import json
    rows = con.execute(
        "SELECT id, business, website, email, facts FROM leads WHERE website IS NOT NULL AND website != '' "
        "AND json_extract(facts,'$.site_check') IS NULL AND stage='new' ORDER BY COALESCE(score,0) DESC LIMIT ?", (limit,)).fetchall()
    n = 0
    for r in rows:
        res = check(r["website"], r["email"])
        facts = json.loads(r["facts"] or "{}")
        if res and res.get("listing_email_shown_on_site") == "yes":
            facts["email_published_at"] = res["url"]
        facts["site_check"] = res or {"checked": date.today().isoformat(), "loads": "not checked (address not usable)"}
        con.execute("UPDATE leads SET facts=? WHERE id=?", (json.dumps(facts, ensure_ascii=False), r["id"]))
        n += 1
    con.commit()
    if rows:
        log(f"website checks: {n}")
    return n
