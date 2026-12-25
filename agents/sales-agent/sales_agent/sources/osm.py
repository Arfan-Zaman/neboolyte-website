"""OpenStreetMap via the public Overpass API.

OSM data is open (ODbL): it may be stored and reused with attribution
("© OpenStreetMap contributors"). We look for named businesses whose map entry
has no website tag. That is a hint, not proof: the opener says "your map
listing shows no website", never "you have no website".
Overpass usage policy: light, occasional queries only; this runs a few per day.
"""
from __future__ import annotations

import json
from datetime import date

import urllib.parse
import urllib.request

OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"]


def query(area: str, tag: str, limit: int) -> list[dict]:
    k, v = tag.split("=", 1)
    q = f"""
[out:json][timeout:60];
area["name:en"="{area}"]["boundary"="administrative"]->.a;
nwr["{k}"="{v}"]["name"][!"website"][!"contact:website"][!"brand"](area.a);
out center {limit};
"""
    last = None
    for server in OVERPASS:  # public servers are sometimes busy; try the next one
        req = urllib.request.Request(server, data=urllib.parse.urlencode({"data": q}).encode(),
                                     headers={"User-Agent": "small-business-lead-research/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.loads(r.read()).get("elements", [])
        except Exception as e:
            last = e
    raise last


def run(area: str, cat: dict, limit: int) -> list[dict]:
    today = date.today().isoformat()
    out = []
    for el in query(area, cat["tag"], limit):
        t = el.get("tags", {})
        name = t.get("name:en") or t.get("name")
        if not name:
            continue
        url = f"https://www.openstreetmap.org/{el['type']}/{el['id']}"
        phone = t.get("phone") or t.get("contact:phone") or t.get("mobile")
        street = ", ".join(x for x in (t.get("addr:street"), t.get("addr:suburb") or t.get("addr:city")) if x)
        shown = {k: t[k] for k in ("phone", "contact:phone", "opening_hours", "addr:street", "addr:city",
                                   "contact:instagram", "contact:facebook") if k in t}
        out.append({
            "business": name,
            "sector": cat["sector"],
            "city": t.get("addr:city") or area,
            "country": "UAE",
            "market": "UAE",
            "source": "osm",
            "source_kind": "maps",
            "source_url": url,
            "found_text": f"OpenStreetMap entry '{name}' ({cat['tag']}) in {area} has no website tag. "
                          f"Tags shown: {json.dumps(shown, ensure_ascii=False)}",
            "phone": phone,
            "email": t.get("email") or t.get("contact:email"),
            "facts": {"map_listing_website": "none listed (OpenStreetMap, checked " + today + ")",
                      "address": street or None,
                      "instagram": t.get("contact:instagram"),
                      "opening_hours": t.get("opening_hours")},
        })
    return out
