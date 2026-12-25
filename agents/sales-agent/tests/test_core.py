"""Offline checks: python -m unittest discover tests"""
import sqlite3, unittest
from sales_agent import guard, db, qualify

LEAD = "Example Barber | Barber, Test Area, Dubai | website: none listed | reviews: 1,526 · 4.9"

class Guard(unittest.TestCase):
    def test_numbers_must_come_from_lead(self):
        body, removed = guard.clean("Your listing shows 1,526 reviews at 4.9. We can get you 300 more bookings a month. Arfan, Neboolyte", LEAD)
        self.assertIn("1,526", body)
        self.assertNotIn("300", body)
        self.assertTrue(any("300" in r for r in removed))
    def test_claims_and_slop(self):
        body, removed = guard.clean("I hope this message finds you well. We guarantee results. Shall we talk for 15 minutes?", LEAD)
        self.assertEqual(body, "Shall we talk for 15 minutes?")
        self.assertEqual(len(removed), 2)
    def test_em_dash(self):
        self.assertNotIn("—", guard.clean("Quick idea — a booking page.", LEAD)[0])

class PlaceClaim(unittest.TestCase):
    def test_no_based_in_uae(self):
        body, removed = guard.clean("Hi, this is Arfan from Neboolyte, a small digital agency here in the UAE. Shall we talk?", LEAD)
        self.assertEqual(body, "Hi, this is Arfan from Neboolyte, a small digital agency. Shall we talk?")
        self.assertEqual(len(removed), 1)

class Phones(unittest.TestCase):
    def test_uae_mobile_vs_landline(self):
        self.assertTrue(db.uae_mobile("050 000 1234")); self.assertTrue(db.uae_mobile("+971 55 000 1234"))
        self.assertFalse(db.uae_mobile("+971 6 000 1234")); self.assertIsNone(db.uae_mobile("+44 20 7946 0000"))

class Dedupe(unittest.TestCase):
    def setUp(self):
        db.DB_PATH = __import__("pathlib").Path("/tmp/does-not-matter")
        self.con = sqlite3.connect(":memory:"); self.con.row_factory = sqlite3.Row; self.con.executescript(db.SCHEMA)
    def lead(self, **kw):
        base = dict(business="Sample Motors LLC", city="Sharjah", source="t", source_kind="maps", source_url="https://x/1")
        base.update(kw); return base
    def test_phone_forms_match(self):
        a, new_a = db.upsert_lead(self.con, self.lead(phone="050 000 1234"))
        b, new_b = db.upsert_lead(self.con, self.lead(business="Sample Motors for Used Cars", phone="+971 50 000 1234"))
        self.assertTrue(new_a); self.assertFalse(new_b); self.assertEqual(a, b)
    def test_suppressed_never_drafted_again(self):
        a, _ = db.upsert_lead(self.con, self.lead(phone="050 000 1234"))
        row = self.con.execute("SELECT * FROM leads WHERE id=?", (a,)).fetchone()
        db.suppress(self.con, row, "they said no")
        other = {"phone": "+971 50 000 1234", "email": None, "website": None}
        self.assertTrue(db.is_suppressed(self.con, other))
        self.assertEqual(self.con.execute("SELECT stage FROM leads WHERE id=?", (a,)).fetchone()[0], "lost")
    def test_name_city_match(self):
        a, _ = db.upsert_lead(self.con, self.lead())
        b, new = db.upsert_lead(self.con, self.lead(business="SAMPLE MOTORS"))
        self.assertFalse(new)

class Scoring(unittest.TestCase):
    def row(self):
        return {"business": "Test Pharmacy", "sector": "Pharmacy", "city": "Ajman", "country": "UAE", "source_kind": "maps",
                "found_text": "Test Pharmacy | website: none listed | reviews: 28 · 4.6", "website": None,
                "facts": "{}", "source_url": "https://www.openstreetmap.org/node/1"}
    def test_fake_evidence_becomes_unknown(self):
        q = qualify.score_lead(self.row(), {"is_buyer": True, "fit": {"score": 3, "evidence": "they asked for a website"},
             "urgency": {"score": None, "evidence": ""}, "ability_to_pay": {"score": 2, "evidence": "28 · 4.6"},
             "untapped": {"score": 3, "evidence": "website: none listed"}, "angle": ""})
        self.assertEqual(q["dims"]["fit"]["evidence"], "sector: Pharmacy")   # code fact replaces the made-up quote
        self.assertEqual(q["dims"]["untapped"]["score"], 3)
    def test_unknowns_keep_lead_as_maybe(self):
        empty = {"score": None, "evidence": ""}
        q = qualify.score_lead(self.row() | {"sector": "Other", "source_kind": "forum", "website": "x.com"},
                               {"is_buyer": True, "fit": empty, "urgency": empty, "ability_to_pay": empty, "untapped": empty})
        self.assertEqual(q["tier"], "maybe")
    def test_seller_excluded_not_deleted(self):
        empty = {"score": None, "evidence": ""}
        q = qualify.score_lead(self.row(), {"is_buyer": False, "not_buyer_reason": "agency selling SEO", "fit": empty,
                               "urgency": empty, "ability_to_pay": empty, "untapped": empty})
        self.assertEqual(q["tier"], "excluded")

if __name__ == "__main__":
    unittest.main()


class ColdEmailOff(unittest.TestCase):
    """With cold email off, a first email is never chosen; email is only for people who wrote to us."""
    def lead(self, **kw):
        base = {"source_kind": "maps", "email": None, "phone": None, "country": "UAE", "market": "UAE", "facts": "{}", "contact_url": None}
        base.update(kw); return base
    def test_channels(self):
        from sales_agent import draft
        draft.COLD_EMAIL = False
        self.assertEqual(draft.channel_for(self.lead(email="a@b.ae", phone="+971 50 000 1234")), "whatsapp")
        self.assertEqual(draft.channel_for(self.lead(email="a@b.ae")), "none")
        self.assertEqual(draft.channel_for(self.lead(email="a@b.com.au", phone="+61 8 8000 0000", country="Australia")), "phone")
        self.assertEqual(draft.channel_for(self.lead(email="a@b.ae", source_kind="inbound")), "email")
        self.assertEqual(draft.channel_for(self.lead(source_kind="request", email="a@b.com")), "bid")
        draft.COLD_EMAIL = True
        self.assertEqual(draft.channel_for(self.lead(email="a@b.ae", phone="+971 50 000 1234")), "email")
        draft.COLD_EMAIL = False


class Backups(unittest.TestCase):
    """A snapshot is checked before it is kept, and a restore brings back exactly what was saved."""
    def test_make_and_restore(self):
        import tempfile
        from pathlib import Path
        from sales_agent import backup, db
        old = (db.DB_PATH, backup.DIR, db.LOCK)
        with tempfile.TemporaryDirectory() as tmp:
            try:
                db.DB_PATH, backup.DIR, db.LOCK = Path(tmp) / "leads.sqlite", Path(tmp) / "backups", Path(tmp) / "run.lock"
                con = db.connect()
                con.execute("INSERT INTO leads (business, dedupe_key, source, source_url, first_seen, last_seen, updated) "
                            "VALUES ('Made-up Cafe', 'k1', 'test', 'test:1', '2026-01-01', '2026-01-01', '2026-01-01')")
                con.commit(); con.close()
                info = backup.make()
                self.assertEqual(info["leads"], 1)
                snap = backup.DIR / info["name"]
                self.assertTrue(snap.exists())
                self.assertIsNone(backup.make_if_due())          # fresh: not made again
                con = db.connect(); con.execute("DELETE FROM leads"); con.commit(); con.close()
                out = backup.restore(snap)
                self.assertEqual(out["leads"], 1)
                self.assertTrue(Path(out["replaced_store_kept_as"]).exists())
                con = db.connect()
                self.assertEqual(con.execute("SELECT business FROM leads").fetchone()[0], "Made-up Cafe")
                con.close()
                bad = Path(tmp) / "bad.sqlite.gz"; bad.write_bytes(b"not a store")
                with self.assertRaises(Exception):
                    backup.restore(bad)
                self.assertEqual(db.connect().execute("SELECT COUNT(*) FROM leads").fetchone()[0], 1)   # untouched
            finally:
                db.DB_PATH, backup.DIR, db.LOCK = old


class Store(unittest.TestCase):
    """An empty lead store in a temporary folder."""

    def setUp(self):
        import tempfile
        from pathlib import Path
        from sales_agent import db
        self.tmp = tempfile.TemporaryDirectory()
        self.old = (db.DB_PATH, db.LOCK)
        db.DB_PATH, db.LOCK = Path(self.tmp.name) / "leads.sqlite", Path(self.tmp.name) / "run.lock"
        self.con = db.connect()

    def tearDown(self):
        from sales_agent import db
        self.con.close()
        db.DB_PATH, db.LOCK = self.old
        self.tmp.cleanup()


class Bids(unittest.TestCase):
    """Made-up job posts only."""

    def setUp(self):
        import tempfile
        from pathlib import Path
        from sales_agent import db
        self.tmp = tempfile.TemporaryDirectory()
        self.old = (db.DB_PATH, db.LOCK)
        db.DB_PATH, db.LOCK = Path(self.tmp.name) / "leads.sqlite", Path(self.tmp.name) / "run.lock"
        self.con = db.connect()

    def tearDown(self):
        from sales_agent import db
        self.con.close()
        db.DB_PATH, db.LOCK = self.old
        self.tmp.cleanup()

    def post(self, n, url, found_days_ago=0):
        from datetime import datetime, timedelta
        from sales_agent import db
        lid, _ = db.upsert_lead(self.con, {"business": f"Made-up owner {n}", "source": "requests-websites", "source_kind": "request",
                                           "source_url": url, "contact_url": url, "facts": {"need": "a site; budget $300-500 USD"}})
        seen = (datetime.now() - timedelta(days=found_days_ago)).isoformat(timespec="seconds")
        self.con.execute("UPDATE leads SET first_seen=?, tier='hot' WHERE id=?", (seen, lid))
        for kind, status in (("first", "pending"), ("day3", "waiting"), ("day7", "waiting")):
            self.con.execute("INSERT INTO drafts (lead_id, kind, channel, body, status, created) VALUES (?,?,?,?,?,?)",
                             (lid, kind, "bid", "a bid", status, db.now()))
        return lid

    def test_site_names(self):
        from sales_agent import bids
        self.assertEqual(bids.platform("https://www.br.freelancer.com/projects/x"), ("freelancer", "Freelancer"))
        self.assertEqual(bids.platform("https://www.upwork.com/freelance-jobs/apply/x"), ("upwork", "Upwork"))
        self.assertEqual(bids.platform("https://jobs.madeup.example/1"), ("jobs.madeup.example", "jobs.madeup.example"))

    def test_expired_posts_and_unusable_followups_leave(self):
        from sales_agent import bids
        fresh = self.post(1, "https://www.freelancer.com/projects/madeup-1")
        old = self.post(2, "https://www.upwork.com/freelance-jobs/apply/madeup-2", found_days_ago=8)
        out = bids.tidy(self.con, {"bids": {"stale_days": 7}}, lambda *_: None)
        self.assertEqual((out["expired"], out["followups"]), (1, 4))
        self.assertEqual(self.con.execute("SELECT stage, close_reason FROM leads WHERE id=?", (old,)).fetchone()[:],
                         ("lost", "job post expired: no bid placed within 7 days of finding it"))
        self.assertEqual(self.con.execute("SELECT stage FROM leads WHERE id=?", (fresh,)).fetchone()[0], "new")
        self.assertEqual([r[0] for r in self.con.execute("SELECT status FROM drafts WHERE lead_id=?", (fresh,))], ["pending"])
        self.assertEqual(bids.tidy(self.con, {"bids": {}}, lambda *_: None), {"followups": 0, "expired": 0, "unanswered": 0})

    def test_placing_a_bid_and_a_month_of_silence(self):
        from datetime import datetime, timedelta
        from sales_agent import bids, web
        lid = self.post(1, "https://www.freelancer.com/projects/madeup-1")
        did = self.con.execute("SELECT id FROM drafts WHERE lead_id=? AND kind='first'", (lid,)).fetchone()[0]
        web.handle_act(self.con, {"draft_id": did, "action": "sent"})
        bids.placed(self.con, did, "US$450  fixed")
        r = self.con.execute("SELECT stage, facts FROM leads WHERE id=?", (lid,)).fetchone()
        self.assertEqual(r["stage"], "contacted")
        self.assertIn('"bid_quoted": "US$450 fixed"', r["facts"])
        self.assertEqual(bids.tidy(self.con, {"bids": {}}, lambda *_: None)["unanswered"], 0)
        self.con.execute("UPDATE drafts SET decided=? WHERE id=?", ((datetime.now() - timedelta(days=31)).isoformat(timespec="seconds"), did))
        self.assertEqual(bids.tidy(self.con, {"bids": {}}, lambda *_: None)["unanswered"], 1)
        self.assertEqual(self.con.execute("SELECT close_reason FROM leads WHERE id=?", (lid,)).fetchone()[0], "no answer to the bid in 30 days")

    def test_no_account_blocks_only_that_site(self):
        from sales_agent import bids
        a = self.con.execute("SELECT * FROM leads WHERE id=?", (self.post(1, "https://www.vn.freelancer.com/projects/madeup-1"),)).fetchone()
        b = self.con.execute("SELECT * FROM leads WHERE id=?", (self.post(2, "https://www.upwork.com/freelance-jobs/apply/madeup-2"),)).fetchone()
        cfg = {"bids": {"no_account": ["upwork"]}}
        self.assertEqual((bids.blocked(cfg, a), bids.blocked(cfg, b), bids.blocked({}, b)), (False, True, False))


class Enquiries(unittest.TestCase):
    """Made-up people only: nothing here is a real enquiry."""

    def setUp(self):
        import tempfile
        from pathlib import Path
        from sales_agent import db
        self.tmp = tempfile.TemporaryDirectory()
        self.old = (db.DB_PATH, db.LOCK)
        db.DB_PATH, db.LOCK = Path(self.tmp.name) / "leads.sqlite", Path(self.tmp.name) / "run.lock"
        self.con = db.connect()
        self.log = lambda *_: None

    def tearDown(self):
        from sales_agent import db
        self.con.close()
        db.DB_PATH, db.LOCK = self.old
        self.tmp.cleanup()

    def enquiry(self, **kw):
        from datetime import datetime, timezone
        e = {"id": 7, "created_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"), "kind": "quote",
             "subject": "Quote request", "name": "Test Person", "business": "Made-up Bakery", "email": "owner@madeup-bakery.example",
             "phone": "", "contact": "", "message": "Can you build us a site with online orders?", "page": "/quote",
             "source": "", "stage": "new", "first_reply_at": None, "data": {"budget": "not sure"}, "chat": ["do you do bakeries"]}
        e.update(kw)
        return e

    def test_becomes_an_inbound_lead_waiting_for_an_answer(self):
        from sales_agent import draft, enquiries
        got = enquiries.take(self.con, [self.enquiry()], self.log)
        self.assertEqual(got, [{"enquiry_id": 7, "lead_id": 1}])
        r = self.con.execute("SELECT * FROM leads").fetchone()
        self.assertEqual((r["source_kind"], r["stage"], r["tier"], r["score"]), ("inbound", "replied", "hot", None))
        self.assertEqual(r["found_text"], "Can you build us a site with online orders?")       # their words, unchanged
        self.assertEqual(draft.channel_for(r), "email")                                         # they wrote first: email is allowed
        self.assertIn("THEM (through the form on neboolyte.com): Can you build", draft.thread(self.con, 1))
        self.assertEqual(len(enquiries.waiting(self.con)), 1)
        # handed over twice (the admin never heard back): still one lead, one copy of their words
        self.assertEqual(enquiries.take(self.con, [self.enquiry()], self.log), got)
        self.assertEqual(self.con.execute("SELECT COUNT(*) FROM leads").fetchone()[0], 1)
        self.assertEqual(self.con.execute("SELECT COUNT(*) FROM events WHERE what LIKE 'they wrote to us: %'").fetchone()[0], 1)

    def test_no_answer_is_drafted_when_it_should_not_be(self):
        from sales_agent import enquiries
        enquiries.take(self.con, [self.enquiry(id=1, stage="contacted"),
                                  self.enquiry(id=2, email="", name="Someone Else", business=""),
                                  self.enquiry(id=3, email="old@madeup.example", created_at="2026-01-05 10:00:00"),
                                  self.enquiry(id=4, email="won@madeup.example", stage="won", value="900")], self.log)
        self.assertEqual(enquiries.waiting(self.con), [])
        self.assertEqual(self.con.execute("SELECT COUNT(*) FROM events WHERE what LIKE 'no answer drafted: %'").fetchone()[0], 4)
        self.assertEqual(self.con.execute("SELECT stage, deal_value FROM leads WHERE email='won@madeup.example'").fetchone()[:], ("won", 900.0))

    def test_joins_the_lead_it_belongs_to_but_never_on_a_name_alone(self):
        from sales_agent import db, enquiries
        lid, _ = db.upsert_lead(self.con, {"business": "Made-up Bakery", "city": "Perth", "source": "test", "source_kind": "directory",
                                           "source_url": "test:1", "website": "https://www.madeup-bakery.example", "phone": "+61 8 5550 0000"})
        self.con.execute("INSERT INTO drafts (lead_id, kind, channel, body, status, created) VALUES (?, 'first', 'phone', 'call script', 'pending', ?)", (lid, db.now()))
        got = enquiries.take(self.con, [self.enquiry()], self.log)               # same domain as the lead's website
        self.assertEqual(got[0]["lead_id"], lid)
        r = self.con.execute("SELECT * FROM leads WHERE id=?", (lid,)).fetchone()
        self.assertEqual((r["stage"], r["tier"], r["email"], r["source_kind"]), ("replied", "hot", "owner@madeup-bakery.example", "directory"))
        self.assertEqual(self.con.execute("SELECT status FROM drafts WHERE lead_id=?", (lid,)).fetchone()[0], "skipped")
        # a different person with the same business name and a free-mail address is a new lead
        enquiries.FREE_MAIL.add("freemail.example")
        try:
            other = enquiries.take(self.con, [self.enquiry(id=8, email="someone@freemail.example")], self.log)
        finally:
            enquiries.FREE_MAIL.discard("freemail.example")
        self.assertNotEqual(other[0]["lead_id"], lid)

    def test_deleting_the_enquiry_erases_it_here(self):
        from sales_agent import db, enquiries
        enquiries.take(self.con, [self.enquiry()], self.log)
        self.assertEqual(enquiries.erase(self.con, [{"id": 7, "lead_id": 1}], self.log), [{"enquiry_id": 7, "lead_id": 1, "removed": True}])
        for t in ("leads", "events", "drafts"):
            self.assertEqual(self.con.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0], 0)
        # joined to a lead found elsewhere: only what came from the enquiry goes
        lid, _ = db.upsert_lead(self.con, {"business": "Made-up Bakery", "source": "test", "source_kind": "directory",
                                           "source_url": "test:1", "website": "madeup-bakery.example"})
        enquiries.take(self.con, [self.enquiry(id=9)], self.log)
        self.assertEqual(enquiries.erase(self.con, [{"id": 9, "lead_id": lid}], self.log)[0]["removed"], False)
        r = self.con.execute("SELECT * FROM leads WHERE id=?", (lid,)).fetchone()
        self.assertIsNone(r["email"])
        self.assertNotIn("enquiry", r["facts"])
        self.assertEqual(self.con.execute("SELECT COUNT(*) FROM events WHERE what LIKE '%online orders%'").fetchone()[0], 0)

    def test_a_stage_set_on_the_enquiry_is_followed(self):
        from sales_agent import enquiries
        enquiries.take(self.con, [self.enquiry()], self.log)
        enquiries.stages(self.con, [{"id": 7, "stage": "contacted"}, {"id": 7, "stage": "call_booked"}], self.log)
        self.assertEqual(self.con.execute("SELECT stage FROM leads").fetchone()[0], "call_booked")


class Phones(Store):
    """Made-up numbers only (ranges kept for examples and tests where they exist)."""

    def test_two_numbers_in_one_field_and_notes(self):
        from sales_agent import phones
        i = phones.check("08 7010 0123 (office); 0491 570 156 (mobile)", "Australia")
        self.assertEqual((i["valid"], i["kind"], i["e164"]), (True, "mobile", "+61491570156"))
        self.assertEqual(phones.check("+966 11 234 5678", "Saudi Arabia")["kind"], "landline")
        self.assertIsNone(phones.check("050 724 41… (cut off in the listing)", "UAE"))   # unclear is left alone
        self.assertIsNone(phones.check("7220606", "UAE"))                                # local number, no area code
        self.assertIsNone(phones.check("0491 570 156", None))                            # no country to read it by
        self.assertFalse(phones.check("+1 212 555 0100 9999", "USA")["valid"])           # too long to be a number

    def test_landline_gets_a_call_script_not_whatsapp(self):
        from sales_agent import db, draft, phones
        lid, _ = db.upsert_lead(self.con, {"business": "Made-up clinic", "country": "Saudi Arabia", "phone": "+966 11 234 5678",
                                           "source": "overture", "source_kind": "maps", "source_url": "https://example.com/1"})
        mid, _ = db.upsert_lead(self.con, {"business": "Made-up salon", "country": "Saudi Arabia", "phone": "+966 50 123 4567",
                                           "source": "overture", "source_kind": "maps", "source_url": "https://example.com/2"})
        row = lambda i: self.con.execute("SELECT * FROM leads WHERE id=?", (i,)).fetchone()
        self.assertEqual((draft.channel_for(row(lid)), draft.channel_for(row(mid))), ("phone", "whatsapp"))
        for i in (lid, mid):
            self.con.execute("INSERT INTO drafts (lead_id, kind, channel, body, status, created) VALUES (?,'first','whatsapp','x','pending','2026-01-01')", (i,))
        out = phones.audit(self.con, lambda m: None)
        self.assertEqual(out["landline_whatsapp"], 1)
        self.assertEqual([r[0] for r in self.con.execute("SELECT lead_id FROM drafts")], [mid])
        self.assertIn("landline", row(lid)["facts"])


class Licences(Store):
    """A made-up register, shaped like New York City's."""

    ROWS = [
        {"license_nbr": "1-TEST", "business_name": "MADE-UP BUILDERS LLC", "business_category": "Home Improvement Contractor",
         "license_creation_date": "2026-11-20T00:00:00.000", "contact_phone": "2125550123", "address_city": "MASPETH",
         "address_state": "NY", "address_zip": "11378", "address_building": "1", "address_street_name": "EXAMPLE ST"},
        {"license_nbr": "2-TEST", "business_name": "MADE-UP MOTORS INC", "dba_trade_name": "Made-up Motors",
         "business_category": "Secondhand Dealer - Auto", "license_creation_date": "2026-11-19T00:00:00.000", "contact_phone": "7185550188"},
        {"license_nbr": "3-TEST", "business_name": "NO REAL NUMBER LLC", "business_category": "Hotel", "contact_phone": "12345"},
        {"license_nbr": "4-TEST", "business_name": "NOT A SECTOR WE SERVE", "business_category": "Process Serving Agency", "contact_phone": "2125550199"},
    ]

    def test_new_licences_become_leads_once(self):
        from sales_agent import db
        from sales_agent.sources import licences
        asked = []
        fetch = lambda url: asked.append(url) or self.ROWS
        got = licences.run(self.con, "nyc", 5, 45, lambda m: None, fetch=fetch)
        self.assertIn("license_type%3D%27Premises%27", asked[0])        # business premises only, never a person's licence
        self.assertEqual([g["business"] for g in got], ["MADE-UP BUILDERS LLC", "Made-up Motors"])
        self.assertEqual((got[0]["phone"], got[0]["source_kind"], got[1]["sector"]), ("+12125550123", "opening", "Used cars"))
        self.assertIn("issued 2026-11-20", got[0]["found_text"])
        for g in got:
            db.upsert_lead(self.con, g)
        self.assertEqual(licences.run(self.con, "nyc", 5, 45, lambda m: None, fetch=fetch), [])      # already in the store
        self.assertEqual(len(licences.run(self.con, "nyc", 5, 45, lambda m: None, {"Used cars"}, fetch=lambda u: self.ROWS[1:2])), 0)


class Foursquare(Store):
    """The Foursquare source, on a made-up release laid out like the real one (no network, invented businesses)."""

    def setUp(self):
        super().setUp()
        import os
        from pathlib import Path
        import pyarrow as pa
        import pyarrow.parquet as pq
        from sales_agent.sources import foursquare
        self.fsq = foursquare
        self.old_cache, foursquare.CACHE = foursquare.CACHE, Path(self.tmp.name) / "fsq"
        self.old_token = os.environ.pop("HF_TOKEN", None)
        root = Path(self.tmp.name) / "hub" / "release" / "dt=2026-12-17" / "places" / "parquet"
        root.mkdir(parents=True)

        def place(i, name, lat, lon, label, **kw):
            return {"fsq_place_id": f"id{i}", "name": name, "latitude": lat, "longitude": lon, "address": f"{i} Test St",
                    "locality": "Testville", "region": "SA", "postcode": "5000", "country": "AU",
                    "date_created": "2020-01-01", "date_refreshed": "2026-10-01", "date_closed": None,
                    "tel": f"(08) 7000 00{i:02d}", "website": None, "email": None, "facebook_id": None, "instagram": None,
                    "fsq_category_labels": [label], "placemaker_url": None, "unresolved_flags": [], **kw}
        adelaide = [
            place(1, "Example Barber", -34.92, 138.60, "Business and Professional Services > Health and Beauty Service > Barbershop"),
            place(2, "Example Dental", -34.93, 138.61, "Health and Medicine > Dentist", website="https://dental.example"),
            place(3, "Example Thai", -34.91, 138.59, "Dining and Drinking > Restaurant > Asian Restaurant > Thai Restaurant"),
            place(4, "Shut Cafe", -34.92, 138.60, "Dining and Drinking > Cafe, Coffee, and Tea House > Café", date_closed="2026-01-01"),
            place(5, "Stale Gym", -34.92, 138.60, "Sports and Recreation > Gym and Studio > Gym", date_refreshed="2022-01-01"),
            place(6, "No Phone Pharmacy", -34.92, 138.60, "Retail > Pharmacy", tel=None),
            place(7, "Chain Coffee", -34.92, 138.60, "Dining and Drinking > Cafe, Coffee, and Tea House > Coffee Shop"),
            place(8, "Chain Coffee", -34.93, 138.61, "Dining and Drinking > Cafe, Coffee, and Tea House > Coffee Shop"),
            place(9, "Chain Coffee", -34.94, 138.62, "Dining and Drinking > Cafe, Coffee, and Tea House > Coffee Shop"),
            place(10, "A Park", -34.92, 138.60, "Landmarks and Outdoors > Park"),
            place(11, "Spanish Table", -34.92, 138.60, "Retail > Furniture and Home Store"),
        ]
        london = [place(20 + i, f"Far Shop {i}", 51.5, -0.12, "Retail > Pharmacy", country="GB") for i in range(50)]
        pq.write_table(pa.Table.from_pylist(adelaide), root / "places_000000.parquet")
        pq.write_table(pa.Table.from_pylist(london), root / "places_000001.parquet")
        self.hub = foursquare.Folder(Path(self.tmp.name) / "hub")
        self.area = {"name": "Adelaide city and inner suburbs", "region": "Australia: Adelaide", "tz": "Australia/Adelaide",
                     "bbox": "138.56,-34.96,138.64,-34.89"}

    def tearDown(self):
        import os
        self.fsq.CACHE = self.old_cache
        if self.old_token is not None:
            os.environ["HF_TOKEN"] = self.old_token
        super().tearDown()

    def test_only_the_blocks_for_the_area_are_read(self):
        idx = self.fsq.index(self.hub, "dt=2026-12-17")
        todo, size, rows = self.fsq.plan(idx, self.area["bbox"])
        self.assertEqual([p.rsplit("/", 1)[-1] for p, _ in todo], ["places_000000.parquet"])
        self.assertEqual(rows, 11)
        with self.assertRaises(self.fsq.TooBroad):      # a limit of 0 MB: it must stop, and leave nothing behind
            self.fsq.run(self.con, self.area, 5, lambda m: None, hub=self.hub, max_mb=0)
        self.assertEqual(list(self.fsq.CACHE.glob("*.jsonl")), [])

    def test_real_open_independent_businesses_become_leads_once(self):
        from sales_agent import db
        leads = self.fsq.run(self.con, self.area, 10, lambda m: None, hub=self.hub)
        self.assertEqual([l["business"] for l in leads], ["Example Barber", "Example Dental", "Example Thai"])     # sectors take turns
        barber = leads[0]
        self.assertEqual((barber["sector"], barber["country"], barber["source_kind"]), ("Salon / barber", "Australia", "maps"))
        self.assertIn("release 2026-12-17", barber["found_text"])
        self.assertEqual(barber["source_url"], "https://foursquare.com/placemakers/review-place/id1")
        self.assertEqual(barber["facts"]["listing_website"], "none listed")
        for lead in leads:
            db.upsert_lead(self.con, lead)
        self.con.commit()
        self.assertEqual(self.fsq.run(self.con, self.area, 10, lambda m: None, hub=self.hub), [])

    def test_a_business_already_stored_from_another_source_is_not_taken_again(self):
        from sales_agent import db
        db.upsert_lead(self.con, {"business": "Example Barber", "city": self.area["name"], "country": "Australia", "source": "overture",
                                  "source_kind": "maps", "source_url": "https://explore.overturemaps.org/#16/-34.92/138.60",
                                  "phone": "+61 8 7000 0001", "facts": {}})
        self.con.commit()
        names = [l["business"] for l in self.fsq.run(self.con, self.area, 10, lambda m: None, hub=self.hub)]
        self.assertNotIn("Example Barber", names)

    def test_no_token_means_no_reading(self):
        self.assertEqual(self.fsq.status()["state"], "no_token")
        with self.assertRaises(self.fsq.NoToken):
            self.fsq.run(self.con, self.area, 5, lambda m: None)
        self.assertEqual(self.fsq.sector_for(["Dining and Drinking > Restaurant > Spanish Restaurant"]), "Restaurant")
        self.assertIsNone(self.fsq.sector_for(["Travel and Transportation > Parking > Car Park"]))
