"""The supplementary bibliography must stay distinct from both the open data and user data."""
from collections import Counter
from pathlib import Path
import gzip
import json
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from expanded_catalog import entry, read_expanded, validate
from public_catalog import read_public
from build import browser_metadata, core_record


class ExpandedTest(unittest.TestCase):
    def setUp(self):
        self.source = {"title": "Название", "year": 1970, "s": "gf",
                       "url": "https://gosfilmofond.ru/film/123/"}
        self.row = {"id": 4, "year": 1970, "title": "Название", "scope": "main",
                    "kind": "Телефильм", "sources": [self.source]}

    def test_index_limits(self):
        row = {**self.row, "poster": "OMIT", "kp_rating": 7, "kp_votes": 1, "review": "OMIT",
               "imdb": "OMIT", "notes": "OMIT", "intro": "OMIT", "synopsis": "OMIT",
               "videos": [{"id": "OMIT"}], "recovery": {"synopsis": {"original": "OMIT"}},
               "sources": [{**self.source, "synopsis": "OMIT", "directors": ["OMIT"]}],
               "genres": ["драма"], "studios": ["Мосфильм"]}
        result = entry(row, [])
        self.assertNotIn("OMIT", json.dumps(result))
        self.assertEqual(result["genres"], ["драма"])
        self.assertEqual(result["studios"], ["Мосфильм"])
        self.assertTrue(core_record(result)["index_card"])
        for extra in [{"synopsis": "Unexpected"}, {"personal_rating": 8}, {"sources": row["sources"]},
                      {"sources": [{**self.source, "url": "https://other.invalid/"}]},
                      {"sources": [{**self.source, "url": self.source["url"]+"?private=1"}]},
                      {"directors": [{"text": "Nested"}]}, {"year": 1960}, {"index_card": False},
                      {"aliases": ["Unattributed"]}, {"scope": "review"}, {"id": True}]:
            with self.subTest(extra=extra), self.assertRaises(ValueError):
                validate({**result, **extra})

    def test_mixed_merge_and_candidates(self):
        restricted = {"s": "im", "title": "OMIT", "url": "https://www.imdb.com/", "directors": ["OMIT"]}
        data = {**self.row, "scope": "review", "title": "OMIT", "reason": "OMIT",
                "sources": [restricted, self.source], "directors": ["OMIT"], "imdb_used": True,
                "genres": ["OMIT"], "actors": ["OMIT"], "aliases": ["OMIT"]}
        claim = {**self.source, "directors": ["Подтверждено"], "synopsis": "OMIT"}
        card = entry(data, [restricted, claim])
        self.assertNotIn("OMIT", json.dumps(card))
        self.assertEqual(card["title"], self.source["title"])
        self.assertEqual(card["directors"], claim["directors"])
        self.assertEqual(card["scope"], "review")
        self.assertTrue(card["reason"])
        with self.assertRaises(ValueError):
            entry({**data, "sources": [restricted]}, [restricted])

    def test_no_id_collisions(self):
        row = entry(self.row, [])
        with tempfile.TemporaryDirectory() as tmp:
            f = Path(tmp) / "added.gz"
            f.write_bytes(gzip.compress(json.dumps(row).encode()))
            with self.assertRaises(ValueError):
                read_expanded(f, [{"id": 4}])
            f.write_bytes(gzip.compress((json.dumps(row)+"\n").encode()*2))
            with self.assertRaises(ValueError):
                read_expanded(f, [])

    def test_snapshots(self):
        base = read_public()
        rows = read_expanded(base=base)
        self.assertEqual(len(rows), 22880)
        self.assertEqual(len({r["id"] for r in rows}), len(rows))
        self.assertEqual([r for r in rows if not r.get("index_card")], base)
        extra = Counter(r["scope"] for r in rows if r.get("index_card"))
        self.assertEqual(extra, {"main": 7989, "review": 6157})
        metadata = browser_metadata(rows, True)
        self.assertEqual(metadata["open"], browser_metadata(base, True))
        self.assertEqual(metadata["main"]+metadata["early"], 16723)
        self.assertNotIn("im", metadata["names"])
        by_id = {r["id"]: r for r in rows}
        self.assertEqual(by_id[34]["title"], "Без надежды надеюсь")
        self.assertEqual(by_id[60]["scope"], "review")
        self.assertGreater(len(by_id[747]["synopsis"]), 1200)


if __name__ == "__main__":
    unittest.main()
