"""Release boundary tests using synthetic claims and the checked-in snapshot."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from build import build_site, load_rows
from public_catalog import assemble, check, read_public
from verify import verify_site


class PublicTest(unittest.TestCase):
    def setUp(self):
        self.wp = {"s": "wp", "url": "https://ru.wikipedia.org/w/index.php?oldid=123",
                   "title": "Тест (фильм, 1960)", "year": 1960, "synopsis": "Невероятная история…"}
        self.wd = {"s": "wd", "url": "https://www.wikidata.org/wiki/Q123", "title": "Тест", "year": 1960}
        self.private = {"s": "kp", "title": "PRIVATE", "url": "https://example.invalid/", "year": 1960,
                        "kp_rating": 10, "synopsis": "PRIVATE", "actors": ["PRIVATE"]}

    def test_only_allowed_sources(self):
        row = assemble(1, [self.private, self.wd, self.wp], {})
        self.assertNotIn("PRIVATE", json.dumps(row))
        self.assertEqual({s["s"] for s in row["sources"]}, {"wd", "wp"})
        self.assertIsNone(assemble(1, [self.private], {}))
        for change in [{"kp": 1}, {"sources": [self.private]}, {"synopsis_source": "tm"},
                       {"sources": [dict(self.wp, url="https://ru.wikipedia.org/wiki/Film")]}]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                check({**row, **change})

    def test_generated_site_is_closed(self):
        row = assemble(1, [self.wp], {})
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            build_site([row], True, out)
            verify_site(out, [row], True)
            (out / "unrelated.txt").write_text("private")
            with self.assertRaises(ValueError):
                verify_site(out, [row], True)
            with self.assertRaises(ValueError):
                build_site([row], True, out)

    def test_manual_changes_win_over_a_recovery(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            base = {"id": 1, "title": "Тест", "kind": "Фильм", "scope": "main",
                    "year": 1960, "sources": [self.wp], "synopsis": "Фрагмент…"}
            patch = {"id": 1, "field": "synopsis", "original": base["synopsis"],
                     "source": "wp", "text": "Фрагмент и продолжение.", "url": self.wp["url"], "method": "revision"}
            (folder / "review.jsonl").touch()
            (folder / "restorations.jsonl").write_text(json.dumps(patch))
            film = folder / "kino-sssr.jsonl"
            film.write_text(json.dumps(base))
            self.assertEqual(load_rows(folder)[0]["synopsis"], patch["text"])
            self.assertEqual(load_rows(folder, original=True)[0]["synopsis"], base["synopsis"])
            base["synopsis"] = "Редакторский текст."
            film.write_text(json.dumps(base))
            self.assertEqual(load_rows(folder)[0]["synopsis"], base["synopsis"])

    def test_golden_record(self):
        rows = {r["id"]: r for r in read_public()}
        self.assertEqual(rows[747]["title"], "О любви")
        self.assertIn("относится к своей профессии.", rows[747]["synopsis"])
        self.assertGreater(len(rows[747]["synopsis"]), 1200)
        self.assertTrue(all(r["scope"] in ("main", "early") for r in rows.values()))


if __name__ == "__main__":
    unittest.main()
