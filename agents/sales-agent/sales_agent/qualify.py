"""Qualification: Claude reads, code decides.

Claude rates four things for each lead, 0 to 3, and must quote the evidence.
The code then:
  * drops any evidence quote that is not actually in the lead's own text
    (that rating becomes "unknown" instead of a guess),
  * computes the score and tier itself,
  * never throws a lead away for missing information: unknowns push a lead
    into "maybe", not "park". Only clear non-buyers (agencies, job seekers,
    closed businesses) are "excluded", and they stay in the store with the reason.
"""
from __future__ import annotations

import json
import re

from . import db
from .llm import first_json

DIMS = ["fit", "urgency", "ability_to_pay", "untapped"]
WEIGHTS = {"fit": 30, "urgency": 25, "ability_to_pay": 20, "untapped": 25}

TARGET_SECTORS = ["car", "pharmac", "real estate", "propert", "salon", "barber", "beauty", "cafe", "coffee",
                  "restaurant", "clinic", "dental", "school", "gym", "spa", "retail", "shop"]

SYSTEM = """You qualify sales leads for Neboolyte, a small digital growth and AI agency (websites, Google Business
Profile and local SEO, AI-search visibility, Google and Meta ads, social content, AI agents that answer calls and
WhatsApp and book customers). Clients: small businesses in the UAE and worldwide, including very small owners with
little digital presence. Those are welcome: being far behind online is an opportunity, not a reason to drop them.

For each lead, rate 0-3 and quote the evidence:
- fit: how well the need matches what Neboolyte sells (3 = asks for exactly this; 0 = unrelated).
- urgency: signs they need it now (3 = asking today, opening soon, tender closing, hiring now; 0 = no sign).
- ability_to_pay: signs they can pay a small agency (3 = established business, many reviews, budget stated,
  tender with budget; 1 = tiny or unclear; 0 = says no budget / wants free).
- untapped: how little marketing help they have now (3 = no website and few reviews, or asking where to start;
  0 = clearly already has an agency or a strong site).

Rules:
- evidence must be copied word for word from the lead text you are given (a few words is enough).
- If the text gives no evidence for a dimension, set score to null and evidence to "". Do not guess.
- is_buyer is false only for clear non-buyers: agencies, freelancers or marketers selling services, job seekers,
  closed businesses, spam. When unsure, is_buyer is true.
- angle: one sentence on the most useful, specific thing Neboolyte could help with, based only on the text."""

DIM_SCHEMA = {
    "type": "object",
    "properties": {"score": {"type": ["integer", "null"]}, "evidence": {"type": "string"}},
    "required": ["score", "evidence"],
    "additionalProperties": False,
}
SCHEMA = {
    "type": "object",
    "properties": {
        "leads": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "integer"},
                    "is_buyer": {"type": "boolean"},
                    "not_buyer_reason": {"type": "string"},
                    **{d: DIM_SCHEMA for d in DIMS},
                    "angle": {"type": "string"},
                },
                "required": ["id", "is_buyer", "not_buyer_reason", *DIMS, "angle"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["leads"],
    "additionalProperties": False,
}


def _lead_text(r) -> str:
    parts = [f"business: {r['business']}", f"sector: {r['sector'] or ''}", f"city: {r['city'] or ''}",
             f"country: {r['country'] or ''}", f"found via: {r['source_kind']}", f"quote: {r['found_text']}",
             f"website: {r['website'] or 'none shown'}", f"facts: {r['facts']}"]
    return "\n".join(parts)


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s.lower()).strip(" .,'\"")


def score_lead(r, rating: dict) -> dict:
    text = _norm(_lead_text(r))
    dims = {}
    for d in DIMS:
        v = rating.get(d) or {}
        s, ev = v.get("score"), (v.get("evidence") or "").strip()
        if s is not None and (not ev or _norm(ev) not in text):
            s, ev = None, ""            # unverifiable evidence -> unknown, never a guess
        if s is not None:
            s = max(0, min(3, int(s)))
        dims[d] = {"score": s, "evidence": ev, "source_url": r["source_url"]}

    # Code-side facts the model cannot override.
    if (r["sector"] or "") and any(t in (r["sector"] or "").lower() for t in TARGET_SECTORS) and dims["fit"]["score"] is None:
        dims["fit"] = {"score": 2, "evidence": f"sector: {r['sector']}", "source_url": r["source_url"]}
    if not r["website"] and dims["untapped"]["score"] is None and r["source_kind"] in ("maps", "directory", "opening"):
        dims["untapped"] = {"score": 2, "evidence": "website: none shown", "source_url": r["source_url"]}

    known = [d for d in DIMS if dims[d]["score"] is not None]
    pts = sum(dims[d]["score"] / 3 * WEIGHTS[d] for d in known)
    # Unknowns are scored at the midpoint, so missing data never sinks a lead.
    pts += sum(1.5 / 3 * WEIGHTS[d] for d in DIMS if d not in known)
    score = round(pts)

    if not rating.get("is_buyer", True):
        tier, reason = "excluded", rating.get("not_buyer_reason") or "not a buyer"
    elif score >= 65 and len(known) >= 3:
        tier, reason = "hot", "strong on most signals, with evidence"
    elif score >= 40 or len(known) <= 2:
        tier, reason = "maybe", ("borderline score" if len(known) > 2 else "not enough evidence yet to judge; kept, not dropped")
    else:
        tier, reason = "park", "weak signals; kept for later"
    return {"dims": dims, "score": score, "tier": tier, "reason": reason, "angle": rating.get("angle", "")}


def qualify_new(claude, cfg: dict, con, log, batch: int = 12) -> int:
    rows = con.execute("SELECT * FROM leads WHERE tier IS NULL ORDER BY id").fetchall()
    done = 0
    for i in range(0, len(rows), batch):
        chunk = rows[i:i + batch]
        body = "\n\n".join(f"### lead id {r['id']}\n{_lead_text(r)}" for r in chunk)
        resp = claude.create(step="qualify", model=cfg["models"]["qualify"], effort=cfg["models"]["qualify_effort"],
                             max_tokens=8000, est_input=len(body) // 3 + 2000, system=SYSTEM,
                             messages=[{"role": "user", "content": body}],
                             output_config={"format": {"type": "json_schema", "schema": SCHEMA}})
        if resp.stop_reason not in ("end_turn", "stop_sequence"):
            log(f"  qualify batch stopped: {resp.stop_reason}; leads stay unqualified for the next run")
            continue
        ratings = {x["id"]: x for x in first_json(resp)["leads"]}
        for r in chunk:
            if r["id"] not in ratings:
                continue
            q = score_lead(r, ratings[r["id"]])
            con.execute(
                "UPDATE leads SET signals=?, fit=?, urgency=?, ability_to_pay=?, untapped=?, score=?, tier=?, "
                "tier_reason=?, updated=? WHERE id=?",
                (json.dumps({"dims": q["dims"], "angle": q["angle"]}, ensure_ascii=False),
                 *[q["dims"][d]["score"] for d in DIMS], q["score"], q["tier"], q["reason"], db.now(), r["id"]))
            db.log_event(con, r["id"], f"qualified: {q['tier']} ({q['score']})")
            done += 1
        con.commit()
    return done
