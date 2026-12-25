"""Foursquare Open Source Places: a second free, open database of businesses worldwide.

About 100 million places with names, categories, addresses, phones, websites, emails and social pages, published
monthly by Foursquare under the Apache 2.0 licence, so the records may be stored and used.
Attribution: "Contains data from Foursquare Open Source Places, © Foursquare Labs, Inc."

Foursquare gives the files to anyone, free, but only to a signed-in account: on Hugging Face the dataset is
"gated". The list of files is public; reading one needs a free Hugging Face token whose owner has pressed
"Agree and access repository" on https://huggingface.co/datasets/foursquare/fsq-os-places. The owner puts that
token in .env as HF_TOKEN. Without it this source does nothing and says so.

How a run reads it without downloading 11 GB:
  1. Once per monthly release it reads only the small index at the end of each of the 100 files (which stretch
     of the map each block of rows covers) and keeps that in data/foursquare/.
  2. For one area from config.toml it fetches only the blocks that can hold places inside that box, keeps the
     rows inside it, and stores them for 30 days.
  3. If the blocks for one area add up to more than max_download_mb, the files are not ordered by place well
     enough for a small host, so it stops, downloads nothing, and reports that instead.
The records can be a year old, so drafts say "a public listing shows", and the website check confirms what it can.
"""
from __future__ import annotations

import json
import os
import re
import time
from datetime import date, timedelta
from pathlib import Path

from .. import db, phones
from .overture import COUNTRY

REPO = "datasets/foursquare/fsq-os-places"
PAGE = "https://huggingface.co/datasets/foursquare/fsq-os-places"
CACHE = db.ROOT / "data" / "foursquare"
NEEDED = ("fsq_place_id", "name", "latitude", "longitude")
KEEP = NEEDED + ("address", "locality", "region", "postcode", "country", "date_created", "date_refreshed", "date_closed",
                 "tel", "website", "email", "facebook_id", "instagram", "fsq_category_labels", "placemaker_url",
                 "unresolved_flags")
# Foursquare's category labels read "Health and Medicine > Dentist". Each rule is tried on the last part of the
# label, or on the whole label where the sector is a branch with many kinds under it. First match wins.
RULES = [
    (r"\bused car|\bcar dealer|\bauto dealer", "leaf", "Used cars"),
    (r"\bpharmac|\bdrug ?store|\bchemist", "leaf", "Pharmacy"),
    (r"\breal estate", "path", "Real estate"),
    (r"\bhair salon|\bbarber|\bnail salon|\bbeauty salon|\bhairdresser", "leaf", "Salon / barber"),
    (r"\bdentist|\bdental", "leaf", "Dental clinic"),
    (r"\boptometrist|\boptician|\beye ?care|\boptical", "leaf", "Optician"),
    (r"\bgym\b|\bfitness (cent|studio|club)", "leaf", "Gym"),
    (r"\bspa\b|\bmassage", "leaf", "Spa / wellness"),
    (r"\bcaf[eé]\b|\bcoffee shop", "leaf", "Cafe"),
    (r"\brestaurant\b", "path", "Restaurant"),
    (r"\bdoctor|\bphysician|\bmedical (cent|clinic)|\bclinic\b|\burgent care", "leaf", "Clinic"),
]
ORDER = ["Used cars", "Pharmacy", "Real estate", "Salon / barber", "Cafe", "Dental clinic", "Clinic", "Gym",
         "Spa / wellness", "Optician", "Restaurant"]


class NoToken(Exception):
    pass


class TooBroad(Exception):
    pass


def token() -> str | None:
    return (os.environ.get("HF_TOKEN") or "").strip() or None


class Hub:
    """The dataset's files on Hugging Face, read with the owner's own token."""

    def __init__(self, tok: str):
        from huggingface_hub import HfFileSystem
        self.fs = HfFileSystem(token=tok)

    def releases(self) -> list[str]:
        return sorted(n.rsplit("/", 1)[-1] for n in self.fs.ls(f"{REPO}/release", detail=False) if "/dt=" in n)

    def files(self, release: str) -> list[str]:
        return sorted(n for n in self.fs.ls(f"{REPO}/release/{release}/places/parquet", detail=False) if n.endswith(".parquet"))

    def open(self, path: str):
        return self.fs.open(path, "rb")


class Folder:
    """The same layout in a folder on this computer (release/dt=…/places/parquet/*.parquet). Used by the tests."""

    def __init__(self, root):
        self.root = Path(root)

    def releases(self) -> list[str]:
        return sorted(p.name for p in (self.root / "release").iterdir() if p.name.startswith("dt="))

    def files(self, release: str) -> list[str]:
        return sorted(str(p) for p in (self.root / "release" / release / "places" / "parquet").glob("*.parquet"))

    def open(self, path: str):
        return open(path, "rb")


def _threads() -> None:
    # Shared hosting counts threads against the account's process limit; see overture.py.
    os.environ.setdefault("OMP_NUM_THREADS", "1")
    import pyarrow as pa
    pa.set_cpu_count(2)
    pa.set_io_thread_count(4)


def _note(state: str, note: str, release: str | None = None) -> dict:
    """Keep the outcome of the latest attempt, so the admin can show whether this source is working."""
    CACHE.mkdir(parents=True, exist_ok=True)
    s = {"state": state, "note": note[:300], "release": release, "checked": db.now()}
    (CACHE / "status.json").write_text(json.dumps(s))
    return s


def status() -> dict:
    """What the admin shows: no_token | ready | refused | too_broad | error, with a plain note."""
    if not token():
        return {"state": "no_token", "note": "No Hugging Face token in .env yet.", "release": None, "checked": None}
    try:
        return json.loads((CACHE / "status.json").read_text())
    except (OSError, ValueError):
        return {"state": "untested", "note": "Token found; not read yet.", "release": None, "checked": None}


def explain(e: Exception) -> tuple[str, str]:
    """Turn a failure into a state and a sentence the owner can act on."""
    if isinstance(e, TooBroad):
        return "too_broad", str(e)
    text = f"{type(e).__name__} {e}"
    if "Gated" in text or "401" in text or "403" in text:
        return "refused", ("Hugging Face refused the token. Open the dataset page while signed in, press "
                           "\"Agree and access repository\", and check the token in .env is a current read token.")
    return "error", f"Could not read the Foursquare files: {text[:180]}"


def index(hub, release: str, log=lambda m: None) -> list[dict]:
    """Which stretch of the map each block of rows covers, for every file of one release.
    Read from the short index at the end of each file, once per release, and kept on disk."""
    CACHE.mkdir(parents=True, exist_ok=True)
    f = CACHE / f"index-{release}.json"
    if f.exists():
        return json.loads(f.read_text())
    import pyarrow.parquet as pq
    _threads()
    out = []
    for path in hub.files(release):
        with hub.open(path) as fh:
            md = pq.ParquetFile(fh).metadata
        if md.num_row_groups == 0:
            continue
        col = {md.row_group(0).column(j).path_in_schema: j for j in range(md.num_columns)}
        miss = [c for c in NEEDED if c not in col]
        if miss:
            raise RuntimeError(f"the dataset's columns have changed: no {', '.join(miss)} in {path.rsplit('/', 1)[-1]}")
        groups = []
        for i in range(md.num_row_groups):
            rg = md.row_group(i)

            def span(name):
                st = rg.column(col[name]).statistics
                return [float(st.min), float(st.max)] if st is not None and st.has_min_max else None
            size = sum(rg.column(j).total_compressed_size for c, j in col.items() if c.split(".")[0] in KEEP)
            groups.append({"i": i, "rows": rg.num_rows, "bytes": size, "lat": span("latitude"), "lon": span("longitude")})
        out.append({"path": path, "groups": groups})
    for old in CACHE.glob("index-*.json"):
        old.unlink()
    f.write_text(json.dumps(out))
    log(f"foursquare {release}: read the index of {len(out)} files")
    return out


def plan(idx: list[dict], bbox: str) -> tuple[list[tuple[str, list[int]]], int, int]:
    """The blocks that can hold places inside the box: (file, block numbers), their size in bytes, their rows."""
    w, s, e, n = (float(x) for x in bbox.split(","))
    todo, size, rows = [], 0, 0
    for f in idx:
        hit = []
        for g in f["groups"]:
            lat, lon = g["lat"], g["lon"]
            if (lat is None or (lat[0] <= n and lat[1] >= s)) and (lon is None or (lon[0] <= e and lon[1] >= w)):
                hit.append(g["i"])
                size += g["bytes"]
                rows += g["rows"]
        if hit:
            todo.append((f["path"], hit))
    return todo, size, rows


def _download(hub, release: str, area: dict, out: Path, max_mb: int, log) -> int:
    import pyarrow.compute as pc
    import pyarrow.parquet as pq
    _threads()
    todo, size, _ = plan(index(hub, release, log), area["bbox"])
    if size > max_mb * 1_000_000:
        raise TooBroad(f"Reading {area['name']} would mean downloading about {size // 1_000_000} MB "
                       f"(limit {max_mb} MB): this release's files are not ordered by place closely enough "
                       f"for this server. Nothing was downloaded.")
    w, s, e, n = (float(x) for x in area["bbox"].split(","))
    count = 0
    tmp = out.with_suffix(".part")
    with tmp.open("w") as o:
        for path, groups in todo:
            with hub.open(path) as fh:
                pf = pq.ParquetFile(fh)
                cols = [c for c in KEEP if c in pf.schema_arrow.names]
                for g in groups:            # one block at a time, so memory stays small on a shared host
                    t = pf.read_row_group(g, columns=cols)
                    lat, lon = t["latitude"], t["longitude"]
                    inside = pc.and_(pc.and_(pc.greater_equal(lat, s), pc.less_equal(lat, n)),
                                     pc.and_(pc.greater_equal(lon, w), pc.less_equal(lon, e)))
                    for row in t.filter(inside).to_pylist():
                        row["release"] = release[3:]
                        o.write(json.dumps(row, ensure_ascii=False, default=str) + "\n")
                        count += 1
    tmp.replace(out)
    log(f"foursquare {area['name']}: downloaded about {size // 1_000_000} MB, kept {count} places inside the area")
    return count


def _file(area: dict, hub, max_mb: int, log) -> Path:
    CACHE.mkdir(parents=True, exist_ok=True)
    name = re.sub(r"[^a-z0-9]+", "-", area["name"].lower()).strip("-")
    f = CACHE / f"{name}.jsonl"
    if not f.exists() or time.time() - f.stat().st_mtime > 30 * 86400:
        _download(hub, hub.releases()[-1], area, f, max_mb, log)
    return f


def sector_for(labels) -> str | None:
    for label in labels or []:
        low = str(label).lower()
        leaf = low.rsplit(">", 1)[-1].strip()
        for pattern, where, sector in RULES:
            if re.search(pattern, leaf if where == "leaf" else low):
                return sector
    return None


def _name_key(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", name.lower())


def candidates(f: Path, sectors_off=(), fresh_days: int = 365, today: date | None = None) -> list[tuple]:
    """Independent, open, recently confirmed businesses with a phone number, best first:
    those whose record shows no website, then the most recently refreshed."""
    cut = ((today or date.today()) - timedelta(days=fresh_days)).isoformat()
    rows, names = [], {}
    for line in f.open():
        try:
            p = json.loads(line)
        except ValueError:
            continue
        if not p.get("name"):
            continue
        names[_name_key(p["name"])] = names.get(_name_key(p["name"]), 0) + 1
        rows.append(p)
    out = []
    for p in rows:
        sector = sector_for(p.get("fsq_category_labels"))
        if not sector or sector in sectors_off or not p.get("tel"):
            continue
        if p.get("date_closed") or p.get("unresolved_flags"):
            continue        # closed, or flagged by Foursquare as doubtful, duplicate or private
        if (p.get("date_refreshed") or "")[:10] < cut:
            continue        # nobody has confirmed it within the window
        if names[_name_key(p["name"])] >= 3:
            continue        # three or more places of one name inside one small area: a chain
        out.append((0 if not p.get("website") else 1, _neg_date(p.get("date_refreshed")), sector, p))
    out.sort(key=lambda x: x[:2])
    return out


def _neg_date(d) -> int:
    try:
        return -date.fromisoformat(str(d)[:10]).toordinal()
    except ValueError:
        return 0


def _lead(p: dict, sector: str, area: dict) -> dict:
    country = COUNTRY.get(p.get("country"), p.get("country"))
    addr = ", ".join(str(x) for x in (p.get("address"), p.get("locality"), p.get("region"), p.get("postcode")) if x)
    site = p.get("website") or None
    cat = str((p.get("fsq_category_labels") or [""])[0])
    social = (f"https://www.facebook.com/{p['facebook_id']}" if p.get("facebook_id") else
              f"https://www.instagram.com/{p['instagram']}" if p.get("instagram") else None)
    refreshed, release = str(p.get("date_refreshed") or "")[:10], p.get("release") or ""
    return {
        "business": p["name"][:120], "sector": sector, "city": area["name"], "country": country,
        "market": area.get("region") or area.get("market") or "Global", "source": "foursquare", "source_kind": "maps",
        "source_url": p.get("placemaker_url") or f"https://foursquare.com/placemakers/review-place/{p['fsq_place_id']}",
        "found_text": f"Foursquare Open Source Places record: {p['name']} | {cat} | {addr or area['name']} | "
                      f"website: {site or 'none listed'} | phone: {p['tel']} | record last refreshed {refreshed}, "
                      f"release {release}",
        "phone": p["tel"], "email": p.get("email") or None, "website": site,
        "facts": {"fsq_place_id": p["fsq_place_id"], "listing_website": site or "none listed", "address": addr or None,
                  "record_dated": refreshed, "record_created": str(p.get("date_created") or "")[:10] or None,
                  "data_from": f"Foursquare Open Source Places, release {release}", "social_page": social,
                  "tz": area.get("tz"), "region": area.get("region"),
                  "email_from": "the public listing (not yet seen on their own site)" if p.get("email") else None},
    }


def run(con, area: dict, limit: int, log, sectors_off=(), fresh_days: int = 365, max_mb: int = 300, hub=None) -> list[dict]:
    """New leads from one area. Raises NoToken, TooBroad, or whatever the download raised; the caller records it."""
    if hub is None:
        tok = token()
        if not tok:
            raise NoToken("no HF_TOKEN in .env")
        hub = Hub(tok)
    f = _file(area, hub, max_mb, log)
    have = {r[0] for r in con.execute("SELECT json_extract(facts,'$.fsq_place_id') FROM leads WHERE source='foursquare'")}
    by: dict[str, list] = {}
    unseen = 0
    for _, _, sector, p in candidates(f, sectors_off, fresh_days):
        if p["fsq_place_id"] not in have:
            by.setdefault(sector, []).append(p)
            unseen += 1
    out = []
    # A fair mix, as in overture.py: take turns across sectors, Neboolyte's main ones first.
    while len(out) < limit and any(by.values()):
        for sector in ORDER:
            if not by.get(sector) or len(out) >= limit:
                continue
            p = by[sector].pop(0)
            lead = _lead(p, sector, area)
            ok = phones.check(lead["phone"], lead["country"])
            if ok is not None and not ok["valid"]:
                continue    # a number that cannot exist in that country: nothing to reach them on
            if db.find_existing(con, lead) is not None:
                continue    # already in the store from another source (Overture often has the same shop)
            out.append(lead)
    log(f"foursquare {area['name']}: {unseen} unseen candidates, took {len(out)}")
    return out


def check(areas: list[dict], max_mb: int, log=print) -> dict:
    """`agent foursquare-check`: prove the token works and show what one area would give. Costs nothing,
    asks the model nothing, and adds nothing to the lead store."""
    tok = token()
    if not tok:
        log("No HF_TOKEN in .env. Nothing to check.")
        return status()
    try:
        hub = Hub(tok)
        release = hub.releases()[-1]
        idx = index(hub, release, log)
        log(f"Newest release {release[3:]}: {len(idx)} files, {sum(g['rows'] for f in idx for g in f['groups']):,} places.")
        sizes = []
        for a in areas:
            _, size, _ = plan(idx, a["bbox"])
            sizes.append((size, a))
        fits = [x for x in sizes if x[0] <= max_mb * 1_000_000]
        log(f"{len(fits)} of {len(sizes)} areas fit under the {max_mb} MB limit "
            f"(smallest {min(sizes, key=lambda x: x[0])[0] // 1_000_000} MB, largest {max(sizes, key=lambda x: x[0])[0] // 1_000_000} MB).")
        if not fits:
            raise TooBroad(f"No area can be read under {max_mb} MB: this release's files are not ordered by place.")
        area = min(fits, key=lambda x: x[0])[1]
        f = _file(area, hub, max_mb, log)
        found = candidates(f)
        mix: dict[str, int] = {}
        for _, _, sector, _ in found:
            mix[sector] = mix.get(sector, 0) + 1
        log(f"{area['name']}: {sum(1 for _ in f.open())} places inside the area, {len(found)} usable as leads "
            f"({', '.join(f'{k} {v}' for k, v in sorted(mix.items())) or 'none'}).")
        return _note("ready", f"Read {area['name']}: {len(found)} usable businesses. {len(fits)} of {len(sizes)} areas fit.", release[3:])
    except Exception as e:
        state, note = explain(e)
        log(note)
        return _note(state, note)
