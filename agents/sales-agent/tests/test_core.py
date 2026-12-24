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
