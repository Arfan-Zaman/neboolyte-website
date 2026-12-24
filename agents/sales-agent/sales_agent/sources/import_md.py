"""Import leads from Arfan's own research tables (markdown), e.g.
Clients/_prospects-uae/untapped-uae-businesses-2026-12-24.md

Expected columns: | # | Business[, phone] | Sector / Area | Website | Reviews | Biggest gap | Opener |
Those files have no per-row source URL, so each lead's source is the file
itself and the digest marks it "re-check the listing before sending".
"""
from __future__ import annotations

import re
from pathlib import Path

PHONE = re.compile(r"(\+?\d[\d\s-]{7,}\d)")


def run(path: str) -> list[dict]:
    p = Path(path).expanduser()
    out = []
    for line in p.read_text().splitlines():
        if not re.match(r"^\|\s*\d+\s*\|", line):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 7:
            continue
        _, biz, sector_area, website, reviews, gap, _opener = cells[:7]
        phone = None
        m = PHONE.search(biz)
        if m:
            phone = m.group(1).strip()
            biz = biz[: m.start()].rstrip(", ").strip()
        sector, _, area = sector_area.partition(",")
        city = area.split(",")[-1].strip() if area else None
        rc = re.match(r"([\d,]+)\s*·\s*([\d.]+)", reviews)
        facts = {
            "listing_website": website,
            "reviews": rc.group(1) if rc else reviews,
            "rating": rc.group(2) if rc else None,
            "area": area.strip() or None,
            "gap_noted_by_arfan": gap,
            "checked": "listing read 24 Dec 2026 (Firecrawl Maps / Exa places); re-check before sending",
        }
        out.append({
            "business": biz,
            "sector": sector.strip(),
            "city": city,
            "country": "UAE",
            "market": "UAE",
            "source": "import:" + p.name,
            "source_kind": "maps",
            "source_url": "file://" + str(p),
            "found_text": f"{biz} | {sector_area} | website: {website} | reviews: {reviews} | gap: {gap}",
            "phone": phone,
            "website": None if website.lower().startswith("none") else website,
            "facts": facts,
        })
    return out
