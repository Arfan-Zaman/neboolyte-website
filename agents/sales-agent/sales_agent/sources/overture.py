"""Overture Maps places: a free, open database of businesses worldwide.

Tens of millions of places (names, categories, phones, websites, emails, social pages), published by the
Overture Maps Foundation from Meta, Microsoft and Foursquare data under open licences (CDLA-Permissive-2.0 /
Apache-2.0), so the records may be stored and used. Attribution: "© Overture Maps Foundation".

Each area in config.toml is a small box on the map. Its places are downloaded once and kept for 30 days
(data/overture/, git-ignored). Each run takes the best unseen ones: independent businesses in the sectors
Neboolyte sells to, with a phone number, preferring those whose record shows no website.
The records can be a year or more old, so drafts say "a public listing shows", and a contact lookup or
website check confirms details where it can.
"""
from __future__ import annotations

import json
import time
from pathlib import Path

from .. import db

CACHE = db.ROOT / "data" / "overture"
SECTORS = {
    "pharmacy_and_drug_store": "Pharmacy", "auto_dealer": "Used cars", "personal_or_beauty_service": "Salon / barber",
    "cafe": "Cafe", "coffee_shop": "Cafe", "real_estate_service": "Real estate", "dental_clinic": "Dental clinic",
    "primary_care_or_general_clinic": "Clinic", "outpatient_care_facility": "Clinic", "restaurant": "Restaurant",
    "casual_eatery": "Restaurant", "gym": "Gym", "wellness_service": "Spa / wellness", "vision_or_eye_care_clinic": "Optician",
}
COUNTRY = {"AE": "UAE", "AU": "Australia", "GB": "UK", "US": "USA", "SA": "Saudi Arabia", "QA": "Qatar", "IN": "India",
           "CA": "Canada", "NZ": "New Zealand", "IE": "Ireland", "SG": "Singapore", "ZA": "South Africa", "KW": "Kuwait",
           "BH": "Bahrain", "OM": "Oman"}


def _download(bbox: str, out: Path) -> int:
    """Fetch the places inside one box straight from Overture's public files and write them as JSON lines.
    Done with the library's Python API rather than its command, so slow name lookups get time (some hosts need
    more than the command's three seconds) and the security certificates are given explicitly."""
    import os
    os.environ.setdefault("OMP_NUM_THREADS", "1")
    import certifi
    import pyarrow as pa
    import pyarrow.fs as pafs
    from overturemaps import core
    # Shared hosting counts threads against the account's process limit, and this library would otherwise start
    # one per CPU core (48 on the server). A handful is plenty for one small box of data.
    pa.set_cpu_count(2)
    pa.set_io_thread_count(4)

    def filesystem(connect_timeout=None, request_timeout=None):
        return pafs.S3FileSystem(anonymous=True, region="us-west-2", connect_timeout=connect_timeout or 30,
                                 request_timeout=request_timeout or 180, tls_ca_file_path=certifi.where())

    core._s3_filesystem = filesystem
    w, so, e, n = (float(x) for x in bbox.split(","))
    reader = core.record_batch_reader("place", bbox=(w, so, e, n), connect_timeout=30, request_timeout=180)
    keep = ("names", "basic_category", "brand", "confidence", "phones", "emails", "websites", "socials", "addresses",
            "sources", "operating_status")
    count = 0
    tmp = out.with_suffix(".part")
    with tmp.open("w") as f:
        for batch in reader:
            for row in batch.to_pylist():
                bb = row.get("bbox") or {}
                if bb.get("xmin") is None:
                    continue
                feat = {"id": row.get("id"),
                        "geometry": {"coordinates": [(bb["xmin"] + bb["xmax"]) / 2, (bb["ymin"] + bb["ymax"]) / 2]},
                        "properties": {k: row.get(k) for k in keep}}
                f.write(json.dumps(feat, ensure_ascii=False, default=str) + "\n")
                count += 1
    tmp.replace(out)
    return count


def _file(area: dict) -> Path:
    CACHE.mkdir(parents=True, exist_ok=True)
    f = CACHE / (area["name"].lower().replace(" ", "-").replace("/", "-").replace(",", "").replace("(", "").replace(")", "") + ".geojsonl")
    if not f.exists() or time.time() - f.stat().st_mtime > 30 * 86400:
        _download(area["bbox"], f)
    return f


def run(con, area: dict, limit: int, min_conf: float, log, sectors_off=()) -> list[dict]:
    f = _file(area)
    have_ids = {r[0] for r in con.execute("SELECT json_extract(facts,'$.overture_id') FROM leads WHERE source='overture'")}
    cands = []
    for line in f.open():
        try:
            feat = json.loads(line)
        except ValueError:
            continue
        p = feat["properties"]
        sector = SECTORS.get(p.get("basic_category"))
        name = (p.get("names") or {}).get("primary")
        if not sector or sector in sectors_off or not name or feat.get("id") in have_ids:
            continue
        if p.get("brand") or (p.get("confidence") or 0) < min_conf or not (p.get("phones") or p.get("emails")):
            continue        # chains, shaky records and places with no way to reach them are left out
        if (p.get("operating_status") or "open") not in ("open", None):
            continue
        cands.append((0 if not p.get("websites") else 1, -(p.get("confidence") or 0), feat))
    cands.sort(key=lambda x: x[:2])
    # A fair mix: take turns across sectors, Neboolyte's main ones first, so restaurants do not crowd the rest out.
    order = ["Used cars", "Pharmacy", "Real estate", "Salon / barber", "Cafe", "Dental clinic", "Clinic", "Gym",
             "Spa / wellness", "Optician", "Restaurant"]
    by: dict[str, list] = {}
    for c in cands:
        by.setdefault(SECTORS[c[2]["properties"]["basic_category"]], []).append(c)
    picked = []
    while len(picked) < limit and any(by.values()):
        for sec in order:
            if by.get(sec) and len(picked) < limit:
                picked.append(by[sec].pop(0))
    out = []
    for _, _, feat in picked:
        p = feat["properties"]
        lon, lat = feat["geometry"]["coordinates"][:2]
        addr = (p.get("addresses") or [{}])[0]
        srcs = sorted({s.get("dataset") for s in p.get("sources") or [] if s.get("dataset") and s.get("dataset") != "Overture"})
        updated = max((s.get("update_time") or "")[:10] for s in p.get("sources") or [{}])
        site = (p.get("websites") or [None])[0]
        socials = p.get("socials") or []
        out.append({
            "business": p["names"]["primary"][:120], "sector": SECTORS[p["basic_category"]],
            "city": area["name"], "country": COUNTRY.get(addr.get("country"), addr.get("country")),
            "market": area.get("region") or area.get("market") or "Global", "source": "overture", "source_kind": "maps",
            "source_url": f"https://explore.overturemaps.org/#16/{lat:.5f}/{lon:.5f}",
            "found_text": f"Overture Maps record: {p['names']['primary']} | {p['basic_category'].replace('_', ' ')} | "
                          f"{addr.get('freeform') or area['name']} | website: {site or 'none listed'} | "
                          f"phone: {(p.get('phones') or ['none'])[0]} | data from {', '.join(srcs) or 'Overture'}, record dated {updated}",
            "phone": (p.get("phones") or [None])[0], "email": (p.get("emails") or [None])[0], "website": site,
            "facts": {"overture_id": feat.get("id"), "listing_website": site or "none listed",
                      "address": addr.get("freeform"), "record_dated": updated, "record_confidence": round(p.get("confidence") or 0, 2),
                      "data_from": ", ".join(srcs), "social_page": socials[0] if socials else None,
                      "tz": area.get("tz"), "region": area.get("region"),
                      "email_from": "the public listing (not yet seen on their own site)" if p.get("emails") else None},
        })
    log(f"overture {area['name']}: {len(cands)} unseen candidates, took {len(out)}")
    return out
