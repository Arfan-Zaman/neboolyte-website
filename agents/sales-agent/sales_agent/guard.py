"""Fact and voice guard for outreach drafts. Runs in code on every draft.

1. Any sentence with a number that is not in the lead's own data is removed.
2. Sentences making claims Neboolyte cannot back (guarantees, client counts,
   results, rankings) are removed.
3. Stock AI phrases are removed; em dashes become commas.
What was removed is recorded and shown to Arfan beside the draft.
"""
from __future__ import annotations

import re

# Numbers Neboolyte may always use: the 15-minute call, day counts in follow-ups.
ALLOWED_NUMBERS = {"15", "3", "7", "24", "90"}

CLAIMS = [r"\banywhere on (?:the|your) (?:web)?site\b", r"\bguarantee", r"\bpromise you\b", r"\bproven\b", r"\b100\s?%", r"\b#1\b", r"\bnumber one\b",
          r"\bwe(?:'ve| have) helped\b", r"\bour clients\b", r"\bclients like\b", r"\bdouble your\b",
          r"\btriple your\b", r"\bfirst page of google\b", r"\brank (?:you )?(?:first|#)"]

SLOP = [r"hope (?:this|you) (?:message |email )?finds you", r"\bi came across\b", r"\bgame[- ]?changer\b",
        r"\belevate\b", r"\bunlock\b", r"\bleverage\b", r"\bsynerg", r"\bcutting[- ]edge\b", r"\bseamless",
        r"in today'?s (?:digital|fast|competitive)", r"\brevolutioni[sz]e", r"\bskyrocket", r"next level",
        r"\bdelve\b", r"\bempower", r"\bharness\b", r"\btake your business\b", r"\bboost your online presence\b",
        r"\bunparalleled\b", r"\bstate[- ]of[- ]the[- ]art\b", r"\bi wanted to reach out\b", r"\bdigital landscape\b",
        r"\bpain points?\b", r"\btailored solutions?\b", r"\bone[- ]stop\b", r"\btestament\b", r"\bjourney\b"]

NUM = re.compile(r"\d[\d,.]*")


def _numbers(text: str) -> set[str]:
    return {n.rstrip(".,").replace(",", "") for n in NUM.findall(text)}


# Neboolyte is not presented as based in any one place (its market is international).
PLACE_CLAIM = re.compile(r"(\b(?:agency|team|company))\s*,?\s+(?:(?:based|located)\s+)?(?:right\s+)?(?:here\s+)?in\s+"
                         r"(?:the\s+)?(?:UAE|Emirates|Dubai|Sharjah|Ajman|Abu Dhabi|Al Ain|your area|your city)\b", re.I)
LOCAL_CLAIM = re.compile(r"\b(?:a\s+)?local\s+(agency|team)\b", re.I)


def clean(body: str, lead_text: str) -> tuple[str, list[str]]:
    allowed = _numbers(lead_text) | ALLOWED_NUMBERS | {"neboolyte.com"}
    body = body.replace(" — ", ", ").replace("—", ", ").replace(" – ", ", ")
    removed: list[str] = []
    for m in PLACE_CLAIM.finditer(body):
        removed.append(f"claim about where Neboolyte is based: “{m.group(0)}”")
    body = PLACE_CLAIM.sub(r"\1", body)
    if LOCAL_CLAIM.search(body):
        removed.append("claim that Neboolyte is local")
        body = LOCAL_CLAIM.sub(r"\1", body)
    out_lines = []
    for line in body.split("\n"):
        # split into sentences but keep URLs and phone numbers intact
        parts = re.split(r"(?<=[.!?])\s+(?=[A-Z])", line)
        kept = []
        for s in parts:
            bad = None
            stray = {n for n in _numbers(s) if n not in allowed and not _in_url(s, n)}
            if stray:
                bad = f"number not in lead data ({', '.join(sorted(stray))})"
            elif any(re.search(p, s, re.I) for p in CLAIMS):
                bad = "claim Neboolyte can't back"
            elif any(re.search(p, s, re.I) for p in SLOP):
                bad = "stock AI phrase"
            if bad:
                removed.append(f"{bad}: “{s.strip()}”")
            else:
                kept.append(s)
        out_lines.append(" ".join(kept))
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(out_lines)).strip()
    return text, removed


def _in_url(sentence: str, n: str) -> bool:
    return any(n in u for u in re.findall(r"https?://\S+|wa\.me/\S+", sentence))
