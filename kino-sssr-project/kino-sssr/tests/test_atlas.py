"""The map is joined to a stable movie ID, never a title-only match."""
import base64
import copy
from pathlib import Path
import re
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from atlas_data import photo_key, prepare, snapshot, validate
from expanded_catalog import read_expanded


class AtlasTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.meta, cls.pictures = snapshot()

    def test_coverage_and_neighbours(self):
        records = read_expanded()
        eligible = {str(r["id"]) for r in records if r["scope"] != "review"}
        self.assertEqual(eligible, self.meta["points"].keys())
        self.assertEqual(len(eligible), 16723)
        self.assertEqual(len(self.meta["photos"]), 6326)
        self.assertEqual(sum(p[6] - p[7] for p in self.meta["points"].values()), 7609)
        self.assertEqual(sum(p[7] for p in self.meta["points"].values()), 1226)
        self.assertEqual(len(self.pictures), 8848)
        group, _, _, near, _, _, total, frames = self.meta["points"]["747"]
        self.assertEqual(self.meta["groups"][group]["key"], "light")
        self.assertEqual(near, [2291, 21614, 4210])
        self.assertEqual((total, frames), (7, 6))
        reasons = self.meta["connections"]["747"]
        self.assertIn("Режиссёр · Михаил Богин", reasons["light"])
        self.assertIn("Общие слова в описаниях · скульптор, профессия", reasons["1950"])
        self.assertTrue(all(set(g) == {"key", "name", "title", "color", "x", "y", "angle",
                                        "featured", "related", "art"} for g in self.meta["groups"]))

    def test_edition_limits_and_thumbnail_formats(self):
        sample = [{"id": 747, "scope": "main"}, {"id": 2291, "scope": "review"},
                  {"id": 4210, "scope": "main"}]
        web, empty, files, warm = prepare(sample, True)
        self.assertEqual(web["points"].keys(), {"747", "4210"})
        self.assertEqual(web["points"]["747"][3], [4210])
        self.assertEqual(web["connections"]["747"].keys(), {"home", "light"})
        self.assertFalse(empty)
        self.assertTrue(warm <= files.keys())
        self.assertIn("pictures/" + web["photos"]["747"][0][0] + ".webp", warm)
        portable, html, none, unused = prepare(sample, False)
        self.assertEqual(portable["groups"][0]["art"], 0)
        self.assertFalse(none or unused)
        images = [base64.b64decode(s, validate=True)
                  for page in re.findall(r'>([^<]+)</script>', html) for s in page.split(",")]
        for portable_shot, web_shot in zip(portable["photos"]["747"], web["photos"]["747"], strict=True):
            key = photo_key(images[portable_shot[0]])
            self.assertEqual(web_shot, [key, *portable_shot[1:]])
            self.assertEqual(files[f"pictures/{key}.webp"], images[portable_shot[0]])

    def test_bad_assets_are_rejected(self):
        with self.assertRaises(ValueError):
            photo_key(b"not an image")
        meta = copy.deepcopy(self.meta)
        meta["photos"]["747"][0][2] = "file:///tmp/picture"
        with self.assertRaisesRegex(ValueError, "image reference"):
            validate(meta, self.pictures)
        meta["groups"][0]["essay"] = "unwanted"
        with self.assertRaisesRegex(ValueError, "map group"):
            validate(meta, self.pictures)


if __name__ == "__main__":
    unittest.main()
