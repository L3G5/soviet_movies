"""A tiny offline edit → build → unpack test, without touching the real catalogue."""
from base64 import b64decode
from gzip import decompress
import json
from pathlib import Path
import tempfile
import unittest
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from build import build_html, load_rows


class TestEdit(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name)
        for i, (name, scope) in enumerate((("kino-sssr", "main"), ("review", "review")), 1):
            film = dict(id=i, title="Тест", kind="Игровой фильм", scope=scope, year=1966,
                        sources=[dict(s="wd", url="https://www.wikidata.org/")])
            (self.data / (name + ".jsonl")).write_text(json.dumps(film) + "\n", encoding="utf-8")

    def test_data_edit(self):
        path = self.data / "kino-sssr.jsonl"
        film = json.loads(path.read_text(encoding="utf-8"))
        film["title"] = "Другая редакция — тест"
        film["release_year"] = 2001
        path.write_text(json.dumps(film, ensure_ascii=False) + "\n", encoding="utf-8")
        page = build_html(load_rows(self.data)).decode("utf-8")
        blocks, rest = page.split("const BLOCKS=", 1)[1].split(", META=", 1)
        records = json.loads(decompress(b64decode(json.loads(blocks)[0])))
        self.assertEqual(records[0]["title"], film["title"])
        meta = json.loads(rest.split(", KEYS=", 1)[0])
        self.assertEqual(meta["main"], 1)
        self.assertEqual(meta["review"], 1)
        self.assertEqual(meta["maxy"], 2001)

    def test_duplicate(self):
        path = self.data / "kino-sssr.jsonl"
        path.write_bytes(path.read_bytes() * 2)
        with self.assertRaisesRegex(ValueError, "duplicate"):
            load_rows(self.data)


if __name__ == "__main__":
    unittest.main()
