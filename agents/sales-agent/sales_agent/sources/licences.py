"""Newly licensed businesses from public government registers (free, no key, no account).

The paid tools sell "intent signals": a sign that a business needs help now. A licence issued in the last few weeks is
a real one, and it is public. A new business has to be found by customers, and usually has no website yet.

New York City publishes every licence its Department of Consumer and Worker Protection issues, with the business's
contact phone, as open data. The city's Open Data Law says its public data sets are available "without any
registration requirement, license requirement or restrictions on their use". Other registers on the same system
(Socrata) can be added as another entry in FEEDS, as long as their terms allow business use and they carry a way to
reach the business.

Only business premises licences are read. Licences held by an individual person are left out.
"""
from __future__ import annotations

import json
import urllib.parse
import urllib.request
from datetime import date, timedelta

from .. import phones

FEEDS = {
    "nyc": {
        "label": "New York City",
        "register": "NYC Department of Consumer and Worker Protection, Issued Licenses (NYC Open Data)",
        "api": "https://data.cityofnewyork.us/resource/w7w3-xahh.json",
        "country": "USA", "market": "USA: New York", "tz": "America/New_York",
        "sectors": {"Home Improvement Contractor": "Trades / home improvement", "Secondhand Dealer - Auto": "Used cars",
                    "Hotel": "Hotel", "Employment Agency": "Recruitment agency", "Electronics Store": "Electronics shop",
                    "Electronics": "Electronics shop", "Secondhand Dealer - General": "Secondhand shop",
                    "Laundries": "Laundry", "Car Wash": "Car wash", "Tow Truck Company": "Towing"},
    },
}


def _get(url: str) -> list[dict]:
    req = urllib.request.Request(url, headers={"User-Agent": "small-business-lead-research/1.0", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.loads(r.read())


def _phone(raw: str | None) -> str | None:
    """The register's number in international form, or None when it is not a real US number."""
    info = phones.check(raw, "USA")
    if info:
        return info["e164"] if info["valid"] else None
    d = "".join(ch for ch in raw or "" if ch.isdigit())
    return "+1" + d if len(d) == 10 else None


def run(con, key: str, limit: int, days: int, log, sectors_off=(), fetch=_get) -> list[dict]:
    feed = FEEDS[key]
    since = (date.today() - timedelta(days=days)).isoformat() + "T00:00:00"
    cats = ", ".join("'" + c.replace("'", "''") + "'" for c in feed["sectors"])
    where = (f"license_type='Premises' AND license_status='Active' AND contact_phone IS NOT NULL "
             f"AND license_creation_date > '{since}' AND business_category in ({cats})")
    rows = fetch(feed["api"] + "?" + urllib.parse.urlencode(
        {"$where": where, "$order": "license_creation_date DESC", "$limit": 300}))
    have = {r[0] for r in con.execute("SELECT source_url FROM leads WHERE source=?", ("licences-" + key,))}
    today, out, by = date.today().isoformat(), [], {}
    for r in rows:                                   # newest first; spread the picks across the sectors
        sector = feed["sectors"].get(r.get("business_category"))
        nbr, name = r.get("license_nbr"), (r.get("dba_trade_name") or r.get("business_name") or "").strip()
        url = feed["api"] + "?" + urllib.parse.urlencode({"license_nbr": nbr or ""})
        phone = _phone(r.get("contact_phone"))
        if not sector or sector in sectors_off or not nbr or not name or not phone or url in have:
            continue
        by.setdefault(sector, []).append((r, sector, name, url, phone))
    picked = []
    while len(picked) < limit and any(by.values()):
        for sector in list(by):
            if by[sector] and len(picked) < limit:
                picked.append(by[sector].pop(0))
    for r, sector, name, url, phone in picked:
        issued = (r.get("license_creation_date") or "")[:10]
        addr = " ".join(x for x in (r.get("address_building"), r.get("address_street_name")) if x)
        place = ", ".join(x for x in (addr, (r.get("address_city") or "").title(), r.get("address_state"), r.get("address_zip")) if x)
        place = " ".join(place.split())
        out.append({
            "business": name[:120], "sector": sector,
            "city": (r.get("address_city") or r.get("address_borough") or feed["label"]).title(),
            "country": feed["country"], "market": feed["market"], "source": "licences-" + key, "source_kind": "opening",
            "source_url": url,
            "found_text": f"{feed['register']}: licence {r['license_nbr']} ({r['business_category']}) issued {issued} to "
                          f"{r.get('business_name')}"
                          + (f", trading as {r['dba_trade_name']}" if r.get("dba_trade_name") else "")
                          + f" | {place or 'no address shown'} | contact phone in the register: {r.get('contact_phone')}",
            "phone": phone,
            "facts": {"licence_issued": issued, "licence_category": r.get("business_category"), "licence_number": r.get("license_nbr"),
                      "licence_expires": (r.get("lic_expir_dd") or "")[:10] or None, "address": place or None,
                      "register": feed["register"] + ", read " + today,
                      "tz": feed["tz"], "region": feed["market"]},
        })
    log(f"licences {key}: {len(rows)} new licences in {days} days, {sum(len(v) for v in by.values()) + len(picked)} usable and unseen, took {len(out)}")
    return out
