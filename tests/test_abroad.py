"""Offline tests for jobbot/abroad.py:  .venv/bin/python -m unittest discover tests"""

import sys
import unittest
from datetime import datetime, timezone
from email.utils import format_datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from jobbot.abroad import NOT_FOR_APPLYING, UNCLEAR, apply_emails, only_abroad, parse_post, plain_emails, region  # noqa: E402
from jobbot.abroad import site_region  # noqa: E402
from jobbot.abroad_sites import parse_himalayas, parse_wwr  # noqa: E402
from jobbot.startups import best_email, board_jobs  # noqa: E402

NOW = datetime(2026, 12, 1, tzinfo=timezone.utc)


def post(text: str):
    return parse_post(1, text, NOW)


class Region(unittest.TestCase):
    def check(self, want: str, *heads: str, body: str = ""):
        for h in heads:
            with self.subTest(h, body=body):
                self.assertEqual(region(h, body), want)

    def test_open(self):
        self.check("open", "REMOTE (India)", "REMOTE (US or India)", "REMOTE worldwide", "REMOTE (US or anywhere)",
                   "REMOTE, ALMOST ANYWHERE", "Remote (Global)", "ONSITE Bengaluru or REMOTE")
        self.check("open", "REMOTE", body="We hire anywhere in the world.")

    def test_closed(self):
        self.check("closed", "REMOTE (US)", "REMOTE US", "Remote (US/Canada)", "REMOTE(UK / EU)", "US, REMOTE or hybrid",
                   "Remote, US only", "REMOTE (Europe)", "Remote - Germany", "REMOTE (anywhere in the US)")
        self.check("closed", "REMOTE", body="You must be based in the United States.")
        self.check("closed", "REMOTE", body="Must be authorized to work in the US.")
        self.check("closed", "REMOTE worldwide", body="US citizens only.")

    def test_unclear(self):
        self.check("unclear", "REMOTE", "San Francisco / Singapore / REMOTE", "Remote (EU time zone)", "NYC OR REMOTE")
        self.check("unclear", "REMOTE", body="Join us. Over 7,500 institutions worldwide use our tools.")

    def test_location_of_a_job_site(self):
        for loc in ("Remote (US)", "Remote - Germany", "United States"):
            self.assertTrue(only_abroad(loc), loc)
        for loc in ("Remote", "Remote - India", "Remote, worldwide", "Delhi, India", "", "Remote (US or India)"):
            self.assertFalse(only_abroad(loc), loc)


class Emails(unittest.TestCase):
    def test_hidden_addresses(self):
        for text in ("jobs@acme.com", "jobs [at] acme [dot] com", "jobs(at)acme.com", "jobs at acme dot com", "jobs @ acme.com"):
            self.assertIn("jobs@acme.com", plain_emails(f"Write to {text} today"), text)

    def test_prose_is_not_an_address(self):
        for text in ("Work as an engineer at acme.com today", "Look at us at acme dot com", "Meet the team at acme.com"):
            self.assertNotIn("@", plain_emails(text), text)

    def test_asks_for_applications(self):
        self.assertEqual(apply_emails("Send your resume to sam@acme.com"), (["sam@acme.com"], True))
        self.assertEqual(apply_emails("Please do not email sam@acme.com"), (["sam@acme.com"], False))


class Posts(unittest.TestCase):
    def test_a_post(self):
        a, b = post("Acme (https://acme.com) | Backend Engineers, React Developer (Web, iOS) | REMOTE (worldwide) | Full-time | $60k-$80k"
                    "<p>Apply: jobs [at] acme.com")
        self.assertEqual((a.company, a.title, b.title), ("Acme", "Backend Engineer", "React Developer (Web, iOS)"))
        self.assertEqual((a.abroad, a.emails, a.salary, a.job_type, a.warnings), ("open", ["jobs@acme.com"], "$60k-$80k", "fulltime", []))
        self.assertNotEqual(a.url, b.url)
        j, = post("Acme (YC S18) | Backend Engineer | REMOTE (India)")
        self.assertEqual(j.company, "Acme (YC S18)")

    def test_warnings(self):
        j, = post("Acme | Backend Engineer | REMOTE<p>Our founder is sam@acme.com and he likes trains.")
        self.assertEqual(j.warnings, [UNCLEAR, NOT_FOR_APPLYING])

    def test_left_out(self):
        for text in ("Acme | Backend Engineer | ONSITE NYC", "Acme | Backend Engineer | ONSITE (hybrid: remote on Fridays)",
                     "Acme | Backend Engineer | London | no remote", "Acme | Sales Engineer (commission only) | REMOTE",
                     "SEEKING WORK | Backend Engineer | Remote", "Location: Delhi<p>Remote: Yes<p>Willing to relocate: Yes",
                     "APPLICATIONS CLOSED Acme | Backend Engineer | REMOTE", "Acme | Accountant | REMOTE"):
            self.assertEqual(post(text), [], text)


class Sites(unittest.TestCase):
    today = datetime.now(timezone.utc)

    def test_label_checked_against_the_text(self):
        for want, title, body in (("open", "React Developer", "Work with React."), ("closed", "Sales Engineer - UK", ""),
                                  ("unclear", "React Developer", "Benefits: 401(k) match."),
                                  ("closed", "React Developer", "Must be located in the US."),
                                  ("open", "React Developer", "We hire anywhere in the world. US staff get a 401(k).")):
            self.assertEqual(site_region(title, "Remote (Anywhere in the World)", body), want, (title, body))

    def wwr(self, title, region):
        return (f"<rss><channel><item><title>{title}</title><region>{region}</region><description>React work</description>"
                f"<pubDate>{format_datetime(self.today)}</pubDate><guid>https://x.test/1</guid></item></channel></rss>").encode()

    def test_we_work_remotely(self):
        j, = parse_wwr(self.wwr("Acme: React Developer", "Anywhere in the World"))
        self.assertEqual((j.company, j.title, j.abroad, j.url), ("Acme", "React Developer", "open", "https://x.test/1"))
        self.assertEqual(len(parse_wwr(self.wwr("Acme: React Developer", "Asia Only"))), 1)
        for place in ("USA Only", "Oceania Only", "California", "Latin America Only"):
            self.assertEqual(parse_wwr(self.wwr("Acme: React Developer", place)), [], place)

    def test_himalayas(self):
        base = {"title": "React Developer", "companyName": "Acme", "description": "x", "applicationLink": "https://h.test/1?utm_source=api",
                "guid": "g", "pubDate": self.today.timestamp(), "employmentType": "Contractor", "locationRestrictions": [],
                "minSalary": 35, "maxSalary": 50, "currency": "USD", "salaryPeriod": "hourly"}
        j = parse_himalayas(base)
        self.assertEqual((j.abroad, j.url, j.salary, j.job_type), ("open", base["applicationLink"], "USD 35 - 50 /hourly", "contract"))
        self.assertIsNone(parse_himalayas({**base, "locationRestrictions": ["United States"]}))
        self.assertIsNone(parse_himalayas({**base, "locationRestrictions": ["India"], "companyName": "Acme Pvt Ltd"}))
        self.assertIsNotNone(parse_himalayas({**base, "locationRestrictions": ["India"]}))


class Startups(unittest.TestCase):
    def test_best_email(self):
        page = "Write to hello@acme.com, careers@acme.com, support@acme.com or sam@gmail.com"
        self.assertEqual(best_email([("u", page)], "acme.com"), ("careers@acme.com", "u"))
        self.assertEqual(best_email([("u", page), ("v", "founders@acme.com")], "acme.com"), ("founders@acme.com", "v"))
        self.assertEqual(best_email([("u", "<b>Sam, co-founder</b> sam@acme.com")], "acme.com")[0], "sam@acme.com")
        self.assertEqual(best_email([("u", "As Sam says: sam@acme.com support@acme.com x@notacme.com")], "acme.com"), ("", ""))

    def test_board_jobs(self):
        def job(place, remote=True, title="React Engineer"):
            return {"title": title, "url": "u", "html": "", "place": place, "remote": remote, "type": "FullTime", "posted": NOW}
        s = {"name": "Acme"}
        self.assertEqual([j.abroad for j in board_jobs(s, [job("Remote - India"), job("Remote"), job("Remote, worldwide")])],
                         ["open", "unclear", "open"])
        self.assertEqual(board_jobs(s, [job("San Francisco"), job("Remote (US)"), job("Bengaluru", False), job("Remote", title="Chef")]), [])


if __name__ == "__main__":
    unittest.main()
