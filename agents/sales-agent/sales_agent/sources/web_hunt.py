"""Open-web hunts: Claude with the Anthropic web search tool.

Claude searches, then calls record_lead once per real prospect. The code
checks every lead before it is saved:
  * source_url must be one of the URLs the search actually returned,
  * no LinkedIn or login-walled sources,
  * found_text (the quote) is required, and contact details are only kept
    if Claude says the page shows them.
"""
from __future__ import annotations

from datetime import date
from urllib.parse import urlparse

from ..llm import BudgetExceeded

BLOCKED = ["linkedin.com", "lnkd.in", "facebook.com", "instagram.com"]  # login-walled or against terms to harvest

SYSTEM = """You find potential clients for Neboolyte, a small digital growth and AI agency run by Arfan.
Neboolyte builds websites, fixes Google Business Profiles and local SEO, AI-search visibility, runs Google and Meta ads,
makes social content, and sets up AI agents that answer calls and WhatsApp and book customers.

Your job: search the public web for the brief you are given, then call record_lead once for each real prospect.

A prospect is a small business or its owner who could BUY these services: an owner asking for help, a new business
with no website, a small firm hiring for marketing, an independent business with a weak online presence. Do not record
tenders, RFPs, government bodies or large companies. For a forum thread or a job post, record the owner who is asking (their public
username if shown), what kind of business they run, exactly what they asked for, and any budget or date shown.
For a job post put the budget in need, e.g. "new salon website, budget $250-750". NOT a prospect: agencies, freelancers,
marketers or "SEO experts" offering services, people looking for jobs, course sellers, list articles about agencies.

Rules you must follow:
- Only use what the page you found actually says. Never guess a phone number, email, website, date or size.
  Leave a field empty when the page does not show it.
- found_text is a short verbatim quote (under 300 characters) from the search result that shows why this is a lead.
- source_url must be the exact URL of a search result you received.
- Never use LinkedIn, Facebook or Instagram pages, or anything behind a login.
- Prefer recent items. If the page shows a date, put it in posted.
- Skip anything closed, expired, or older than the brief allows.
- Record at most 8 leads. Quality over quantity; recording zero is fine.
When you have recorded everything worth recording, reply with one short line saying how many you recorded."""

RECORD_LEAD = {
    "name": "record_lead",
    "description": "Save one potential client found in the search results. Call once per prospect.",
    "strict": True,
    "input_schema": {
        "type": "object",
        "properties": {
            "business": {"type": "string", "description": "Business or organisation name; for a forum poster with no business name, a short description like 'Dubai cafe owner (u/name)'"},
            "person": {"type": "string", "description": "Name or public username of the person, if shown; else empty"},
            "sector": {"type": "string"},
            "city": {"type": "string", "description": "City or area if shown; else empty"},
            "country": {"type": "string", "description": "Country if shown or clear; else empty"},
            "source_url": {"type": "string"},
            "found_text": {"type": "string"},
            "need": {"type": "string", "description": "What they need, in a few plain words, only from the page"},
            "posted": {"type": "string", "description": "Date shown on the page (YYYY-MM-DD or as written); else empty"},
            "deadline": {"type": "string", "description": "Tender or application closing date if shown; else empty"},
            "website": {"type": "string", "description": "Their own website only if the page shows it; else empty"},
            "phone": {"type": "string", "description": "Public business phone only if the page shows it; else empty"},
            "email": {"type": "string", "description": "Public business email only if the page shows it; else empty"},
            "contact_url": {"type": "string", "description": "Where a reply can be made (the thread, a tender portal page, a contact form); else empty"},
        },
        "required": ["business", "person", "sector", "city", "country", "source_url", "found_text", "need",
                     "posted", "deadline", "website", "phone", "email", "contact_url"],
        "additionalProperties": False,
    },
}


def _host(url: str) -> str:
    return urlparse(url).netloc.lower().removeprefix("www.")


def run_hunt(claude, cfg: dict, hunt: dict, area: str, log) -> list[dict]:
    model, effort = cfg["models"]["hunt"], cfg["models"]["hunt_effort"]
    max_uses = cfg["budget"]["searches_per_hunt"]
    brief = hunt["query"].replace("{area}", area)
    search = {"type": "web_search_20260318", "name": "web_search", "max_uses": max_uses, "allowed_callers": ["direct"]}
    if hunt.get("domains"):
        search["allowed_domains"] = hunt["domains"]      # only these sites (never together with a block list)
    else:
        search["blocked_domains"] = BLOCKED
    tools = [search, RECORD_LEAD]
    messages = [{"role": "user", "content": f"Today is {date.today().isoformat()}.\nBrief: {brief}"}]
    seen_urls: set[str] = set()
    leads: list[dict] = []
    searches_left = max_uses

    for _ in range(8):  # hard stop on loop length
        resp = claude.create(step=f"hunt:{hunt['id']}", model=model, effort=effort, max_tokens=8000,
                             est_input=40000, searches=searches_left, system=SYSTEM, tools=tools,
                             messages=messages, cache_control={"type": "ephemeral"})
        stu = getattr(resp.usage, "server_tool_use", None)
        searches_left = max(0, searches_left - ((getattr(stu, "web_search_requests", 0) or 0) if stu else 0))
        for b in resp.content:
            if b.type == "web_search_tool_result" and isinstance(b.content, list):
                for r in b.content:
                    if getattr(r, "url", None):
                        seen_urls.add(r.url.rstrip("/"))
        messages.append({"role": "assistant", "content": resp.content})
        if resp.stop_reason == "pause_turn":
            continue
        if resp.stop_reason != "tool_use":
            break
        results = []
        for b in resp.content:
            if b.type != "tool_use" or b.name != "record_lead":
                continue
            lead, why = _check(b.input, seen_urls)
            if lead:
                lead.update(source=hunt["id"], source_kind=hunt["kind"], market=hunt["market"])
                leads.append(lead)
                results.append({"type": "tool_result", "tool_use_id": b.id, "content": "saved"})
            else:
                log(f"  rejected '{b.input.get('business')}': {why}")
                results.append({"type": "tool_result", "tool_use_id": b.id, "is_error": True,
                                "content": f"not saved: {why}"})
        messages.append({"role": "user", "content": results})
    return leads


def _check(inp: dict, seen_urls: set[str]) -> tuple[dict | None, str]:
    url = (inp.get("source_url") or "").strip()
    if not url:
        return None, "no source_url"
    if any(_host(url).endswith(d) for d in BLOCKED):
        return None, "blocked source (LinkedIn/Facebook/Instagram)"
    if url.rstrip("/") not in seen_urls:
        return None, "source_url was not one of your search results"
    quote = (inp.get("found_text") or "").strip()
    if len(quote) < 15:
        return None, "found_text missing"
    clean = {k: (v.strip() if isinstance(v, str) else v) for k, v in inp.items()}
    facts = {k: clean[k] for k in ("need", "posted", "deadline") if clean.get(k)}
    return {
        "business": clean["business"][:120],
        "person": clean.get("person") or None,
        "sector": clean.get("sector") or None,
        "city": clean.get("city") or None,
        "country": clean.get("country") or None,
        "source_url": url,
        "found_text": quote[:400],
        "website": clean.get("website") or None,
        "phone": clean.get("phone") or None,
        "email": clean.get("email") or None,
        "contact_url": clean.get("contact_url") or url,
        "facts": facts,
    }, ""


__all__ = ["run_hunt", "BudgetExceeded"]


# ---------- enrichment: find the public contact route for a map lead ----------

ENRICH_SYSTEM = """You look up the public contact details of one local business so its owner can be contacted.
Search once or twice, then call record_contact exactly once. Only use what a search result actually shows.
Use the business's own website, a directory listing, or a maps listing; never LinkedIn, Facebook or Instagram.
If you find nothing reliable, call record_contact with empty fields and found=false."""

RECORD_CONTACT = {
    "name": "record_contact",
    "description": "Save what the search results show about this business's contact route.",
    "strict": True,
    "input_schema": {
        "type": "object",
        "properties": {
            "found": {"type": "boolean"},
            "source_url": {"type": "string"},
            "found_text": {"type": "string", "description": "short verbatim quote that shows the details"},
            "own_website": {"type": "string", "description": "the business's own website if shown; else empty"},
            "phone": {"type": "string"},
            "email": {"type": "string"},
            "reviews": {"type": "string", "description": "review count and rating if shown, as written; else empty"},
        },
        "required": ["found", "source_url", "found_text", "own_website", "phone", "email", "reviews"],
        "additionalProperties": False,
    },
}


def enrich(claude, cfg: dict, lead) -> dict | None:
    model, effort = cfg["models"]["hunt"], cfg["models"]["hunt_effort"]
    tools = [{"type": "web_search_20260318", "name": "web_search", "max_uses": 2,
              "allowed_callers": ["direct"], "blocked_domains": BLOCKED}, RECORD_CONTACT]
    messages = [{"role": "user", "content": f"Business: {lead['business']}\nType: {lead['sector']}\n"
                                            f"Area: {lead['city']}, {lead['country']}"}]
    seen: set[str] = set()
    for _ in range(3):
        resp = claude.create(step="enrich", model=model, effort=effort, max_tokens=3000, est_input=20000,
                             searches=2, system=ENRICH_SYSTEM, tools=tools, messages=messages)
        for b in resp.content:
            if b.type == "web_search_tool_result" and isinstance(b.content, list):
                seen |= {r.url.rstrip("/") for r in b.content if getattr(r, "url", None)}
        calls = [b for b in resp.content if b.type == "tool_use" and b.name == "record_contact"]
        if calls:
            c = calls[0].input
            if not c["found"] or c["source_url"].rstrip("/") not in seen or len(c["found_text"]) < 10:
                return None
            if any(_host(c["source_url"]).endswith(d) for d in BLOCKED):
                return None
            return c
        if resp.stop_reason not in ("pause_turn", "tool_use"):
            return None
        messages.append({"role": "assistant", "content": resp.content})
    return None


# ---------- gap analysis: look at one business's public presence before writing to it ----------

AUDIT_SYSTEM = """You analyse one small business's public online presence for Neboolyte (websites, Google Business
Profile and local SEO, AI-search visibility, ads, social content, AI agents that answer calls and WhatsApp and book
customers), to find the ONE gap most worth writing to the owner about.

Search at most twice (the business name with its area; then its reviews or social page if useful). Then call
record_audit exactly once. Rules:
- Only state what a search result actually shows, and give the URL it came from. Never estimate or assume.
- A gap is something missing or weak that the evidence shows: no own website, a website with a measured problem
  (the lead data may include a site_check), few or low reviews, unanswered reviews, no way to book or order online,
  no WhatsApp or phone link, an inactive or missing social page, wrong or missing listing details, not appearing
  for its own name. Absence counts only if you looked where it would be ("the listing shows no website").
- strength: one real thing they do well, if the evidence shows one (many good reviews, long-running). Else empty.
- best_gap: the single gap that costs them the most customers, in one plain sentence the owner would recognise.
- offer: what Neboolyte would do about that one gap, in one plain sentence. No prices, no promised results.
- Never use LinkedIn, Facebook or Instagram pages as sources (login walls); listings that mention them are fine."""

RECORD_AUDIT = {
    "name": "record_audit",
    "description": "Save the analysis of this business's public presence.",
    "strict": True,
    "input_schema": {
        "type": "object",
        "properties": {
            "found": {"type": "boolean", "description": "false if the searches showed nothing reliable about this business"},
            "own_website": {"type": "string", "description": "their own site if a result shows it; else empty"},
            "reviews": {"type": "string", "description": "review count and rating as shown, with the site name; else empty"},
            "email": {"type": "string", "description": "public business email if shown; else empty"},
            "phone": {"type": "string", "description": "public business phone if shown; else empty"},
            "strength": {"type": "string"},
            "gaps": {"type": "array", "items": {"type": "object", "properties": {
                "gap": {"type": "string"}, "evidence": {"type": "string", "description": "short verbatim quote or exact observation"},
                "source_url": {"type": "string"}}, "required": ["gap", "evidence", "source_url"], "additionalProperties": False}},
            "best_gap": {"type": "string"},
            "offer": {"type": "string"},
        },
        "required": ["found", "own_website", "reviews", "email", "phone", "strength", "gaps", "best_gap", "offer"],
        "additionalProperties": False,
    },
}


def analyze(claude, cfg: dict, lead) -> dict | None:
    """Returns the audit with every gap tied to a URL the search really returned, or None."""
    model, effort = cfg["models"]["hunt"], cfg["models"]["hunt_effort"]
    tools = [{"type": "web_search_20260318", "name": "web_search", "max_uses": 2,
              "allowed_callers": ["direct"], "blocked_domains": BLOCKED}, RECORD_AUDIT]
    messages = [{"role": "user", "content": f"Business: {lead['business']}\nType: {lead['sector']}\nArea: {lead['city']}, {lead['country']}\n"
                                            f"What we already hold:\n{lead['found_text']}\nChecked facts: {lead['facts']}"}]
    seen: set[str] = set()
    for _ in range(3):
        resp = claude.create(step="analyse", model=model, effort=effort, max_tokens=4000, est_input=25000,
                             searches=2, system=AUDIT_SYSTEM, tools=tools, messages=messages)
        for b in resp.content:
            if b.type == "web_search_tool_result" and isinstance(b.content, list):
                seen |= {r.url.rstrip("/") for r in b.content if getattr(r, "url", None)}
        calls = [b for b in resp.content if b.type == "tool_use" and b.name == "record_audit"]
        if calls:
            a = dict(calls[0].input)
            if not a["found"]:
                return None
            own = (lead["source_url"] or "").rstrip("/")
            # keep only gaps whose source is a page the search returned, or the lead's own source / measured site check
            a["gaps"] = [g for g in a["gaps"] if g["source_url"].rstrip("/") in seen or g["source_url"].rstrip("/") == own
                         or "site_check" in g["source_url"] or g["source_url"].rstrip("/") == (lead["website"] or "").rstrip("/")]
            if not a["gaps"]:
                return None
            return a
        if resp.stop_reason not in ("pause_turn", "tool_use"):
            return None
        messages.append({"role": "assistant", "content": resp.content})
    return None
