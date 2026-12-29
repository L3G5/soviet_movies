"""Fully offline. Run python3 -B tests/test_cache_pages.py from the project root."""
import gzip
import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import cache_pages as pages

URL = "https://gosfilmofond.ru/films/147306/"


class ArchiveTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.folder = Path(temporary.name) / "cache"
        for target, kwargs in [
            ("CACHE", {"new": self.folder}),
            ("build_opener", {"side_effect": AssertionError("Network is disabled")}),
        ]:
            obj = patch.object(pages, target, **kwargs)
            obj.start()
            self.addCleanup(obj.stop)

    def test_allowlist(self):
        links = [URL, URL, URL.replace("https:", "http:"), URL + "?test", URL + "../",
                 URL.replace(".ru/", ".ru.other/"), URL.replace("147306", "%2e%2e")]
        record = {"sources": [{"s": "gf", "url": u} for u in links]}
        self.assertEqual(list(pages.links(record)), [("gf", URL)])
        self.assertEqual(list(pages.links(record, "mos")), [])

    def test_preview(self):
        self.assertEqual(pages.cache_page(3988, "gf", URL, False), "dry-run")
        self.assertFalse(self.folder.exists())

    def test_blocked(self):
        for directive in ["/films/", "/films/*", "/"]:
            rule = ("User-agent: *\nDisallow: " + directive + "\n").encode()
            with patch.object(pages, "get", return_value=(rule, {})) as request:
                with self.assertRaises(ValueError):
                    pages.cache_page(3988, "gf", URL, True)
                self.assertEqual(request.call_count, 1)
        self.assertFalse(self.folder.exists())

    def test_snapshot_and_reuse(self):
        rule = b"User-agent: *\nAllow: /\nCrawl-delay: 7\n"
        body = "<html>Советское кино</html>".encode("cp1251")
        with patch.object(pages, "get", side_effect=[(rule, {}), (body, {})]) as request:
            with patch.object(pages.time, "sleep") as sleep:
                self.assertEqual(pages.cache_page(3988, "gf", URL, True), "saved")
                sleep.assert_called_once_with(7)
            self.assertEqual(pages.cache_page(3988, "gf", URL, True), "cached")
            self.assertEqual(request.call_count, 2)
        sidecar = next(self.folder.glob("3988/*.json"))
        metadata = json.loads(sidecar.read_text(encoding="utf-8"))
        saved = sidecar.parent / metadata["body"]
        self.assertEqual(metadata["url"], URL)
        self.assertEqual(metadata["sha256"], hashlib.sha256(body).hexdigest())
        self.assertEqual(gzip.decompress(saved.read_bytes()), body)
        saved.write_bytes(gzip.compress(b"edited"))
        with self.assertRaises(ValueError):
            pages.cache_page(3988, "gf", URL, True)


if __name__ == "__main__":
    unittest.main()
