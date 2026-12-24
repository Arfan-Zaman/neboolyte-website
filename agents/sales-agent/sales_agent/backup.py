"""Backups of the lead store, so losing the server never means losing the leads.

  make()     where the agent runs: a consistent, checked, gzipped snapshot in data/backups/ (one per day, 14 days kept).
  pull()     on another computer: fetches the newest snapshot through the admin's signed endpoint, proves it opens as a
             healthy store, and keeps 14 days in data/server-backups/. The admin is told, so it can warn when copies
             stop arriving.
  restore()  puts a snapshot back as the live store; the store it replaces is kept beside it.

Everything here stays under data/, which git ignores: lead data never goes in the (public) repository.
"""
from __future__ import annotations

import base64
import gzip
import hashlib
import json
import os
import platform
import re
import shutil
import sqlite3
import tempfile
import time
from pathlib import Path

from . import db

DIR = db.ROOT / "data" / "backups"              # snapshots made where the agent runs
PULLED = db.ROOT / "data" / "server-backups"    # copies fetched from the server onto another computer
NAME = re.compile(r"leads-\d{4}-\d{2}-\d{2}\.sqlite\.gz")


def check(path: Path) -> dict:
    """Open a store read-only and prove it is healthy. Returns what it holds."""
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        verdict = con.execute("PRAGMA integrity_check").fetchone()[0]
        if verdict != "ok":
            raise ValueError(f"the store failed its integrity check: {verdict}")
        n = lambda t: con.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
        return {"leads": n("leads"), "drafts": n("drafts"), "events": n("events"), "do_not_contact": n("suppressed")}
    finally:
        con.close()


def _copy_store(dest: Path) -> None:
    """A consistent copy of the live store, safe while the agent is writing to it."""
    src, dst = sqlite3.connect(db.DB_PATH), sqlite3.connect(dest)
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()


def make(keep: int = 14) -> dict:
    if not db.DB_PATH.exists():
        raise FileNotFoundError("there is no lead store here to back up")
    DIR.mkdir(parents=True, exist_ok=True)
    out = DIR / f"leads-{time.strftime('%Y-%m-%d', time.gmtime())}.sqlite.gz"
    with tempfile.TemporaryDirectory(dir=DIR) as tmp:
        raw, gz = Path(tmp) / "snap.sqlite", Path(tmp) / "snap.gz"
        _copy_store(raw)
        counts = check(raw)                      # a snapshot that does not open is never kept
        with open(raw, "rb") as f, gzip.open(gz, "wb", compresslevel=6) as g:
            shutil.copyfileobj(f, g)
        os.chmod(gz, 0o600)
        os.replace(gz, out)
    for old in sorted(p for p in DIR.glob("leads-*.sqlite.gz") if NAME.fullmatch(p.name))[:-keep]:
        old.unlink()
    info = {"name": out.name, "bytes": out.stat().st_size, "at": time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime()), **counts}   # UTC
    (DIR / "latest.json").write_text(json.dumps(info))
    return info


def latest() -> dict | None:
    try:
        return json.loads((DIR / "latest.json").read_text())
    except (OSError, ValueError):
        return None


def make_if_due(hours: float = 3) -> dict | None:
    """Called on every sync: refreshes today's snapshot when it is more than a few hours old."""
    files = sorted(p for p in DIR.glob("leads-*.sqlite.gz") if NAME.fullmatch(p.name)) if DIR.exists() else []
    today = f"leads-{time.strftime('%Y-%m-%d', time.gmtime())}.sqlite.gz"
    if files and files[-1].name == today and time.time() - files[-1].stat().st_mtime < hours * 3600:
        return None
    return make()


def _download(cfg: dict) -> tuple[str, bytes, dict]:
    from .sync import _call
    first = _call(cfg, {"op": "backup", "offset": 0})
    if not first.get("ok"):
        raise RuntimeError(first.get("message") or first.get("error") or "the server has no snapshot yet")
    name, total, sha = str(first.get("name", "")), int(first.get("bytes", 0)), str(first.get("sha256", ""))
    if not NAME.fullmatch(name):
        raise RuntimeError("the server sent an unexpected file name")
    buf, part = bytearray(base64.b64decode(first.get("data", ""))), first
    while not part.get("done"):
        part = _call(cfg, {"op": "backup", "name": name, "offset": len(buf)})
        chunk = base64.b64decode(part.get("data", "")) if part.get("ok") else b""
        if not chunk:
            raise RuntimeError(part.get("message") or "the download stopped part-way")
        buf += chunk
    if len(buf) != total or hashlib.sha256(buf).hexdigest() != sha:
        raise RuntimeError("the download does not match the server's file")
    return name, bytes(buf), part.get("extra") or {}


def pull(cfg: dict, keep: int = 14) -> dict:
    from .sync import _call
    PULLED.mkdir(parents=True, exist_ok=True)
    try:
        name, data, extra = _download(cfg)
    except RuntimeError as e:
        if "does not match" not in str(e):
            raise
        time.sleep(2)                            # the server refreshed the file mid-download: once more
        name, data, extra = _download(cfg)
    with tempfile.TemporaryDirectory() as tmp:   # prove the copy opens before keeping it
        raw = Path(tmp) / "check.sqlite"
        raw.write_bytes(gzip.decompress(data))
        counts = check(raw)
    out, part = PULLED / name, PULLED / (name + ".part")
    part.write_bytes(data)
    os.chmod(part, 0o600)
    os.replace(part, out)
    side = PULLED / name.replace("leads-", "admin-").replace(".sqlite.gz", ".json")
    side.write_text(json.dumps(extra, ensure_ascii=False, indent=1))   # the admin's own records: send log, settings
    os.chmod(side, 0o600)
    for pattern in ("leads-*.sqlite.gz", "admin-*.json"):
        for old in sorted(PULLED.glob(pattern))[:-keep]:
            old.unlink()
    kept = len(list(PULLED.glob("leads-*.sqlite.gz")))
    info = {"name": name, "bytes": len(data), "kept": kept, **counts,
            "where": {"Darwin": "Mac", "Windows": "Windows PC"}.get(platform.system(), "computer")}
    try:
        _call(cfg, {"op": "backup_done", **info})
    except Exception:                            # the copy is safe either way; the admin just shows it later
        pass
    return {**info, "path": str(out)}


def restore(src: Path) -> dict:
    """Replace the live store with a snapshot. Checks the snapshot first and keeps the store it replaces."""
    if db.run_locked():
        raise RuntimeError("a run is in progress; try again when it has finished")
    data = src.read_bytes()
    db.DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=db.DB_PATH.parent) as tmp:
        raw = Path(tmp) / "restore.sqlite"
        raw.write_bytes(gzip.decompress(data) if data[:2] == b"\x1f\x8b" else data)
        counts = check(raw)
        kept = None
        if db.DB_PATH.exists():
            kept = db.DB_PATH.with_name(f"leads.before-restore-{time.strftime('%Y%m%d-%H%M%S')}.sqlite")
            _copy_store(kept)
            for ext in ("-wal", "-shm"):
                Path(str(db.DB_PATH) + ext).unlink(missing_ok=True)
        os.replace(raw, db.DB_PATH)
    os.chmod(db.DB_PATH, 0o600)
    return {**counts, "replaced_store_kept_as": str(kept) if kept else None}
