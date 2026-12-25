# Neboolyte sales agent

A daily agent that finds potential Neboolyte clients on the open web, qualifies them honestly, keeps them in one
lead store, drafts outreach in Arfan's voice, and puts everything on one page for him to approve, edit or skip.

**It sends nothing.** Every message goes out only when Arfan presses the button on the digest and sends it himself.
LinkedIn is never automated: the agent only prepares the text.

## What a run does

```
find ──► store (dedupe) ──► look up contact ──► qualify ──► draft ──► digest
```

1. **Find** (sources, all public and terms-compliant)
   - **Open-web hunts** with Claude's web search tool: forum and Q&A threads where owners ask for help (Reddit,
     Quora, expat forums), new business openings, open tenders and RFPs, job posts that show a marketing need, and
     public directory pages of local businesses. Ten hunts are in `config.toml`; all run each day (a hunt that found nothing new twice in a row rests for three days); one-off hunts can be queued from the admin.
   - **OpenStreetMap** (Overpass API, open ODbL data): named pharmacies, car dealers, salons, cafes and estate
     agents whose map entry has no website. Free; two area/category pairs a day.
   - **Imports** of Arfan's own research tables: `./agent run --import path/to/table.md`.
   - LinkedIn, Facebook and Instagram are blocked as sources, and nothing behind a login is read.
2. **Store**: one SQLite file, `data/leads.sqlite`. A lead is the same lead if its phone (any format), website
   domain, thread URL, or name + city match. Seeing a lead again only refreshes it; it never resets its stage.
3. **Look up contact**: map leads with no phone or email get one or two web searches to find their public listing.
   If that shows they already have a website, the lead says so and scores lower.
4. **Qualify**: Claude rates fit, urgency, ability to pay and how untapped the lead is (0–3 each) and has to quote
   the evidence. The code then checks every quote is really in the source text; a quote that isn't becomes
   "unknown", never a guess. The code computes the score and tier:
   - **hot** (65+ with evidence on most signals), **maybe** (borderline, or not enough evidence yet),
     **park** (weak, kept for later), **excluded** (clear non-buyers: agencies, job seekers, closed).
   - Missing information never sinks a lead: unknowns count at the midpoint and push a lead to *maybe*.
   - Nothing is deleted. Excluded leads stay visible with the reason, so a wrong call can be spotted.
5. **Draft**: for the best ten new leads that have a real contact route, Claude writes the first message plus
   day-3 and day-7 follow-ups, for the right channel (WhatsApp, email, public forum reply, tender expression of
   interest, LinkedIn by hand, or phone). A **fact guard in code** then removes any sentence with a number that is
   not in the lead's data, any claim Neboolyte can't back (guarantees, client counts, rankings) and stock AI
   phrases, and shows what it removed beside the draft.
6. **Digest**: `digests/YYYY-MM-DD.html` (read-only snapshot) and the live page (`./agent serve`).

## Every day for Arfan

```bash
./agent serve
```

Opens http://127.0.0.1:8765 (only on this Mac). For each draft: **Approve**, **Save edit**, **Skip**, or
**Not a fit**. Approved messages get a button that opens WhatsApp, Mail or the thread with the text filled in;
he sends it himself and presses **I sent it**. That moves the lead to *Contacted* and schedules the day-3 and
day-7 follow-ups, which reappear in the queue on their day unless he marks the lead *Replied*, *Call booked*,
*Won* or *Lost* in the Pipeline table.

## Set up (once)

```bash
cd agents/sales-agent
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env      # then paste the Claude API key into .env yourself
./agent run               # one run now
./agent serve             # approve the drafts
```

Get the key in the Claude Console (platform.claude.com) under API keys. Best practice: make a workspace just for
this agent and set a monthly spend limit on that workspace too, so there are two caps (the Console's and the
agent's own).

## Cost and the hard cap

Models (in `config.toml`): **Claude Haiku 5.5** for hunting, contact lookups and qualifying (it reads a lot of
search text and is cheap: US$0.10 / US$0.50 per million tokens), and **Claude Opus 5.5** at medium effort for the
drafts prospects read (US$4 / US$20). Web search costs US$0.01 per search.

Estimated per daily run, before measurement:

| Step | Calls | Estimate |
|---|---|---|
| 6 hunts × up to 4 searches | Haiku 5.5 | ~US$0.30 |
| up to 8 contact lookups × 2 searches | Haiku 5.5 | ~US$0.20 |
| Qualify ~50 leads | Haiku 5.5 | ~US$0.01 |
| 10 leads × 3 messages | Opus 5.5 | ~US$0.40 |
| **Total** | | **~US$0.90 a run, ~US$27 a month** |

The measured cost of the first real run is in the run table on the digest and in `./agent status`.

**Hard caps** (`[budget]` in `config.toml`): **US$2 per run** and **US$30 per calendar month** (both changeable in the admin's Settings tab). Before every
Claude call the agent adds up what this run and this month have already cost (from the usage the API returns) plus
a worst-case figure for the next call. If that would cross a cap it makes no more calls, keeps everything found so
far, and says so at the top of the digest. With about US$100 of credit this lasts over three months; lower
`hunts_per_run`, `enrich_per_run` or `drafts_per_run`, or set `draft_effort = "low"`, to stretch it.

**Efficiency without losing reach:** drafts go through the Message Batches API (same model and prompt at half
price, a few minutes slower); no new drafts are written while a full batch still waits for approval; hunts that
keep finding nothing rest for three days.

Direct (non-batch) drafting and rewrites use the server-side refusal fallback (beta `server-side-fallback-2026-07-01`): if a safety classifier
declines a draft, the API retries it on a suitable model in the same call.

## Where it runs

Since 25 Dec 2026 the agent runs on the Hostinger account that hosts neboolyte.com, so it works whether or not
Arfan's Mac is on.

- **Folder:** `domains/neboolyte.com/sales-agent` (outside `public_html`): code, `.venv` (Python 3.12 installed
  with `uv` into the account, because the server's own Python is 3.9), `data/leads.sqlite`, logs and `.env`.
- **Timers (hPanel cron, UTC):** `0 20 * * *` runs `agent run --scheduled` (6:30 am Adelaide in summer) and
  `*/10 * * * *` runs `agent sync`.
- **`.env` on the server** also has `SALES_BATCH_WAIT=45`: the run does not wait long for the half-price draft
  batch; the next sync collects it.
- **Update the server after a code change:** push the branch, then on the server
  `cd ~/nb-src && git pull -q && cp -R agents/sales-agent/. ~/domains/neboolyte.com/sales-agent/`
  (`~/nb-src` is a sparse checkout of this folder only). New libraries:
  `~/.local/bin/uv pip install --python .venv/bin/python -r requirements.txt`.
- **The Mac copy** (`~/neboolyte-sales-agent`) is kept as a fallback with its timers off. Never run both: two
  agents would write to different lead stores. To go back, copy `data/leads.sqlite` from the server first, delete
  the two cron jobs, then `scripts/schedule.sh on`.

## In the admin (neboolyte.com/admin → Sales agent)

The agent mirrors itself into the live admin so it can be used from any device: **Today** (approve, edit, skip,
ask for a rewrite, mark sent), **Leads** (every lead with tier, evidence and source; CSV export), **Pipeline**
(stages on the loop), **Agent** (Run now, "Find leads for…" one-off hunts, add a lead by hand) and
**Spend & runs**. `./agent sync` pulls what was decided there and pushes the current state; it runs after every
daily run and every 10 minutes (second launchd job, no Claude calls unless a rewrite was requested).
Requests are HMAC-signed with `SALES_SYNC_KEY` (in `.env`; the same key sits in `neboolyte-sales.php` next to
`public_html` on the server) and the server refuses stale or replayed ones. The admin side is
`site/public/admin/lib/sales.php` plus `assets/sales.css` and `assets/sales.js` (branch `claude/sales-admin-section`).
The local page (`./agent serve`) still works offline.

## Schedule

```bash
./scripts/schedule.sh on     # every day at 06:30 Mac time (launchd); runs on wake if the Mac was asleep
./scripts/schedule.sh off
./scripts/schedule.sh        # shows ON or OFF
```

Logs: `logs/YYYY-MM-DD.log`. Weekly pipeline summary (new leads by source and tier, drafts approved, skipped
and sent, stage moves, spend): `./agent weekly` writes `reports/weekly-YYYY-Www.md`.

## Free stand-ins for the paid sales tools

Paid sales agents are built on paid data (Apollo, ZoomInfo, Sales Navigator, Clay, Hunter, Lusha, Google Maps
scrapers, Instantly). This agent uses free, open sources that allow business use, and leaves out anything whose
terms forbid it (LinkedIn automation, building a list from Google Maps, cold email through a shared host).

| The paid tool sells | What this agent uses instead |
|---|---|
| A business database | Overture Maps and OpenStreetMap (open licences), Foursquare Open Source Places once its free token is added, and the hunts on public pages |
| "Intent signals" | Newly issued business licences from public registers (`sources/licences.py`), job posts asking for help, businesses with no website |
| Verified phone numbers | Google's libphonenumber, offline (`phones.py`): real number for its country, mobile or landline |
| An enrichment "waterfall" | The agent's own steps: the business's site, its public pages, then the gap analysis |
| Automatic cold sending | Not replaced. Messages go out by hand in the Send run; cold email stays off |

**Newly licensed businesses.** `[licences]` in `config.toml` reads New York City's public register of issued licences
(business premises only, never a person's licence), which carries the phone number the business gave the city. Up to
`per_run` new ones a day become leads with a call script. Switch it off in the admin under Settings. Another register
on the same system can be added to `FEEDS` if its terms allow business use and it carries a way to reach the business.

**Phone numbers.** Before anyone is written to, each number is read against its country's numbering plan. A WhatsApp
message written for a landline is withdrawn so the lead gets a call script instead, and a number that cannot exist is
kept off the call list. A field with two numbers or a note is handled, and anything unclear is left alone. This does
not tell whether a number is in service or on WhatsApp: no free, allowed way to learn that exists.

**Foursquare Open Source Places** (`sources/foursquare.py`). About 100 million places with phones, websites, emails
and social pages, published monthly under the Apache 2.0 licence. Foursquare gives it free, but only to a signed-in
account, so this source does nothing until the owner adds a token. It is his account to make, about five minutes:

1. Sign up at huggingface.co (free).
2. Open https://huggingface.co/datasets/foursquare/fsq-os-places and press "Agree and access repository". This
   shares the account's username and email with Foursquare.
3. In Settings, Access Tokens, create a token of type "Read".
4. On the server, add one line to `sales-agent/.env`: `HF_TOKEN=` followed by the token. Never put it in chat or git.
5. Run `./agent foursquare-check`. It reads the newest release's index, says how many of the areas in
   `config.toml` can be read, reads the smallest one, and prints how many usable businesses it holds. It costs
   nothing and adds no leads.

After that each run takes `leads_per_area` businesses from `areas_per_run` of the Overture areas: open, confirmed
by Foursquare within `fresh_days`, with a phone number, not a chain (three or more places of one name in the area),
and not already in the store from another source. The admin's Agent page shows whether the source is working.
Two limits to know. The files are 11.6 GB in 100 parts, and the agent reads only the blocks that cover one area;
if a release is not ordered by place closely enough, one area would cost more than `max_download_mb`, so the
agent downloads nothing and says so. And the link kept as evidence is Foursquare's own page for the place, which
may ask for a Foursquare sign-in to view.
Attribution: contains data from Foursquare Open Source Places, © Foursquare Labs, Inc., Apache 2.0.

## Job-post bids

Owners who post a paid job on Freelancer, Upwork, PeoplePerHour or Airtasker are found by the `request` hunts. The
agent writes one bid for each; Arfan places it himself, from his own account on that site. The agent never visits or
logs in to a job site. `sales_agent/bids.py` keeps the lists true:

- **No follow-ups.** A bid cannot be chased on the job site, so only the bid itself is kept.
- **Posts expire.** A post nobody bid on within `[bids] stale_days` (7) of being found is closed as expired.
- **Silence ends.** A placed bid with no answer after `unanswered_days` (30) is closed as unanswered.
- **Accounts.** In the admin, Sales > Bids, Arfan says which sites he has an account on. For a site marked
  "Not yet" nothing is drafted, so no credit is spent on bids that cannot be placed.
- **Outcomes.** Placing a bid records the day and, if he gives it, what he quoted. When they answer he pastes their
  words and the agent drafts a reply for the site's own chat; it never asks them to move off the site, which job
  sites forbid before a contract. The Bids page counts found, placed, answered and won for each site from stored
  leads.

## Website enquiries

People who write to us through neboolyte.com (the quote form, a call request, the Growth Check) join the same
pipeline as the leads the agent finds. At each sync the admin hands over the enquiries the agent has not taken
yet, and `sales_agent/enquiries.py` does the rest:

- **One lead per person.** An enquiry becomes a lead marked "wrote to us" (source kind `inbound`, tier hot, stage
  Replied). It joins an existing lead only on the same email address, phone number or own domain, never on a
  name alone. A first message that was never sent to that lead is withdrawn.
- **Their words are kept as written**, and nothing about them is looked up or guessed. The lead is not scored.
- **An answer is drafted** for each fresh, unanswered enquiry (at most five a sync) and waits in Today. Nothing is
  sent without approval. Email is allowed here even with cold email off, because they wrote first. No answer is
  drafted when the enquiry was already answered, is over 30 days old, or has no email or phone; the lead's history
  says which.
- **The two pages stay in step.** Sending the answer, or setting Call booked, Won or Lost in Sales, shows on the
  enquiry in the admin; a stage set on the enquiry is followed in Sales.
- **Deleting an enquiry erases it here**, including for a privacy request: the whole lead when the enquiry created
  it, otherwise everything the enquiry added. Backups age out within 14 days.
- **The team's own tests stay out.** A form sent from an admin user's email address is not handed over.

Switch it off in the admin: Sales, Settings, "Website enquiries".

## Backups

The lead store is one SQLite file, so a lost server would otherwise mean lost leads. Three parts protect it:

1. **Snapshot where the agent runs.** After every run, and every few hours on the 10-minute sync, the agent writes
   a consistent copy to `data/backups/leads-YYYY-MM-DD.sqlite.gz` (one per day, 14 days kept). A snapshot is only
   kept if it opens and passes SQLite's integrity check.
2. **Copy on another computer.** `./agent backup-pull` downloads the newest snapshot through the admin's signed
   sync endpoint (same key as the sync, nothing public), compares its checksum, opens it to prove it is healthy,
   and keeps 14 days in `data/server-backups/` (the same as the server, so a deleted enquiry is gone everywhere within two weeks). Beside each one it saves `admin-YYYY-MM-DD.json`: the admin's own
   records (email send log, settings, decisions not yet applied). On a Mac, run it every morning with:

   ```bash
   ./scripts/backup-schedule.sh on     # 07:35 daily and at start-up (launchd)
   ./scripts/backup-schedule.sh        # ON or OFF, and the last result
   ```

   The admin's Agent tab shows when the last copy left the server, and every Sales page warns when it is more
   than three days old.
3. **Restore.** `./agent restore data/server-backups/leads-YYYY-MM-DD.sqlite.gz` checks the file, keeps the store
   it replaces as `data/leads.before-restore-<time>.sqlite`, and puts the snapshot in place. Run it between two
   syncs (they are ten minutes apart), then `./agent sync` to mirror it to the admin.

Everything above stays under `data/`, which git ignores.

## Commands

| Command | What it does |
|---|---|
| `./agent backup` | make a checked snapshot now |
| `./agent backup-pull` | on another computer: fetch and check the newest snapshot |
| `./agent restore FILE` | put a snapshot back as the live store |
| `./agent run` | the daily run |
| `./agent run --import FILE` | also import a research table |
| `./agent run --no-hunts` | only qualify and draft what is already stored |
| `./agent serve` | the live digest |
| `./agent status` | counts, spend, last run |
| `./agent weekly` | this week's summary |
| `./agent stage ID STAGE` | move a lead (new, contacted, replied, call_booked, won, lost) |
| `./agent foursquare-check` | prove the Foursquare data token works (free, adds no leads) |
| `.venv/bin/python -m unittest discover tests` | offline checks of the fact guard, dedupe and scoring |

## Rules this agent keeps

- No invented facts: contact details only from the page that shows them; evidence quotes checked in code; numbers
  in drafts checked in code. Map data is worded as "your listing shows no website", never "you have no website".
- Only public pages. No logins, no LinkedIn or Facebook harvesting, no automated sending.
  The one token-gated source is Foursquare's open dataset: a licensed download the publisher gives to any
  signed-in account under Apache 2.0, read with the owner's own token. That is not reading a site behind a login.
- Messages are one to one, from Arfan, with an easy way to say no. WhatsApp's terms forbid bulk or automated
  messages, so WhatsApp texts open in his own app for him to send one by one.
- Everything personal stays on this Mac: `data/`, `logs/`, `digests/`, `reports/` and `.env` are git-ignored
  (this repository is public).

## Files

```
agent                     launcher
config.toml               models, caps, hunts, map categories
sales_agent/run.py        the daily pipeline
sales_agent/sources/      web_hunt.py (Claude web search + contact lookup), osm.py, import_md.py
sales_agent/qualify.py    ratings with evidence, scoring and tiers in code
sales_agent/draft.py      Arfan's voice, channels, follow-ups
sales_agent/guard.py      fact and voice guard
sales_agent/llm.py        Claude API calls with the spend cap
sales_agent/db.py         SQLite store, dedupe, stages
sales_agent/report.py     digest page and weekly summary
sales_agent/web.py        local approval server
scripts/schedule.sh       turn the daily launchd job on or off
```

Built on the Claude API (Messages API with a code-controlled loop) rather than a hosted agent, so the spend cap,
the fact checks and the approval step are all enforced in this code.
