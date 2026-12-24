"""Claude API calls with a hard spend cap.

Every call is priced from the usage the API returns and written to the
spend table. Before each call the guard checks what is already spent this run
and this calendar month against the caps in config.toml, plus a worst-case
estimate for the call about to be made. If a cap would be crossed, the call is
not made and BudgetExceeded is raised.
"""
from __future__ import annotations

import json
from datetime import date

import anthropic

from . import db


class BudgetExceeded(RuntimeError):
    pass


class Claude:
    def __init__(self, cfg: dict, con, run_id: int):
        self.cfg = cfg
        self.con = con
        self.run_id = run_id
        self.client = anthropic.Anthropic(max_retries=2, timeout=300.0)
        self.prices = cfg["prices"]
        self.caps = cfg["budget"]

    # ---------- money ----------

    def run_spent(self) -> float:
        r = self.con.execute("SELECT COALESCE(SUM(usd),0) FROM spend WHERE run_id=?", (self.run_id,)).fetchone()
        return float(r[0])

    def month_spent(self) -> float:
        month = date.today().strftime("%Y-%m")
        r = self.con.execute("SELECT COALESCE(SUM(usd),0) FROM spend WHERE substr(ts,1,7)=?", (month,)).fetchone()
        return float(r[0])

    def price(self, model: str, usage) -> tuple[float, int]:
        p = self.prices[model]
        searches = 0
        stu = getattr(usage, "server_tool_use", None)
        if stu is not None:
            searches = getattr(stu, "web_search_requests", 0) or 0
        cache_read = getattr(usage, "cache_read_input_tokens", 0) or 0
        cache_write = getattr(usage, "cache_creation_input_tokens", 0) or 0
        usd = (usage.input_tokens * p["input"] + cache_write * p["input"] * 1.25
               + cache_read * p["cache_read"] + usage.output_tokens * p["output"]) / 1e6
        usd += searches * self.prices["web_search"]["per_search"]
        return usd, searches

    def guard(self, model: str, max_tokens: int, est_input: int, searches: int = 0) -> None:
        p = self.prices[model]
        worst = (est_input * p["input"] + max_tokens * p["output"]) / 1e6 + searches * self.prices["web_search"]["per_search"]
        run, month = self.run_spent(), self.month_spent()
        if run + worst > self.caps["per_run_usd"]:
            raise BudgetExceeded(f"run cap US${self.caps['per_run_usd']:.2f}: spent {run:.3f}, next call up to {worst:.3f}")
        if month + worst > self.caps["per_month_usd"]:
            raise BudgetExceeded(f"month cap US${self.caps['per_month_usd']:.2f}: spent {month:.3f}, next call up to {worst:.3f}")

    def record(self, step: str, model: str, usage) -> float:
        usd, searches = self.price(model, usage)
        self.con.execute(
            "INSERT INTO spend (run_id, ts, step, model, input_tokens, output_tokens, cache_read_tokens, web_searches, usd)"
            " VALUES (?,?,?,?,?,?,?,?,?)",
            (self.run_id, db.now(), step, model, usage.input_tokens, usage.output_tokens,
             getattr(usage, "cache_read_input_tokens", 0) or 0, searches, usd))
        self.con.commit()
        return usd

    # ---------- calls ----------

    def create(self, *, step: str, model: str, effort: str, max_tokens: int, est_input: int,
               searches: int = 0, fallback: bool = False, **kw):
        """One Messages API request, guarded and recorded."""
        self.guard(model, max_tokens, est_input, searches)
        params = dict(model=model, max_tokens=max_tokens, output_config={"effort": effort, **kw.pop("output_config", {})}, **kw)
        if fallback:
            # Opus 5.5: if a safety classifier declines, the API reruns the request
            # on a suitable model inside the same call (server-side fallback, beta).
            resp = self.client.beta.messages.create(betas=["server-side-fallback-2026-07-01"],
                                                    fallbacks="default", **params)
        else:
            resp = self.client.messages.create(**params)
        self.record(step, model, resp.usage)
        return resp


def first_json(resp) -> dict:
    """Text of a structured-output response, parsed."""
    text = next(b.text for b in resp.content if b.type == "text")
    return json.loads(text)
