"""Optional private recovery inputs. Run once with the retained research data.

Read locally obtained source releases (--kp and --tm) as streams. Discard
everything except the descriptions for affected catalogue records. --pages
is opt-in and uses the same URL and robots policy as cache_pages.py.
"""
import argparse
import csv
import gzip
import io
import json
from pathlib import Path
import sys
import zipfile

from build import DATA, ROOT, compact
from cache_pages import cache_page, links
from wiki_revisions import shortened, FIELDS

EXTRACTS = ROOT / "cache" / "extracts"


def targets():
    for filename in ("kino-sssr.jsonl", "review.jsonl"):
        for row in map(json.loads, (DATA / filename).open(encoding="utf-8")):
            if any(shortened(row.get(k)) for k in FIELDS):
                yield row


def store(name, result):
    EXTRACTS.mkdir(exist_ok=True, parents=True)
    (EXTRACTS / name).write_text(compact(result), encoding="utf-8")
    print(name, len(result), "source records")


def extract_kp(file):
    wanted = {str(r["kp"]) for r in targets() if r.get("kp")}
    result = {}
    with gzip.open(file) as f:
        for line in f:
            row = json.loads(line)
            key = str(row["id"])
            if key in wanted:
                result[key] = {k: row.get(k) for k in ("name", "year", "description", "shortDescription")}
    store("kp.json", result)


def extract_tm(file):
    wanted = {str(r["tmdb"]) for r in targets() if r.get("tmdb") and r.get("tmdb_type") != "tv"}
    result = {}
    csv.field_size_limit(10**7)
    with zipfile.ZipFile(file) as z:
        name = next(n for n in z.namelist() if n.endswith(".csv"))
        with io.TextIOWrapper(z.open(name), encoding="utf-8-sig") as f:
            for row in csv.DictReader(f):
                if row["id"] in wanted:
                    result[row["id"]] = {k: row.get(k) for k in ("title", "overview", "release_date")}
    store("tm.json", result)


def pages(source):
    rows = {r["id"]: r for r in targets()}
    wanted = {i for i, r in rows.items() if r.get("synopsis_source") == source}
    if source == "sov":
        for i, src in map(json.loads, (DATA / "evidence.jsonl").open(encoding="utf-8")):
            if src["s"] == "sov" and i in rows and rows[i].get("synopsis_source") != "wp":
                excerpt = rows[i].get("synopsis", "")
                if shortened(excerpt) and src.get("synopsis", "").startswith(excerpt[:40]):
                    wanted.add(i)
    print(f"{len(wanted)} candidates")
    misses = 0
    for i in sorted(wanted):
        for code, url in links(rows[i], source):
            if source == "an" and not url.startswith("https://www.animator.ru/"):
                continue
            try:
                print(i, code, cache_page(i, code, url, True))
                misses = 0
            except (ValueError, OSError) as e:
                print("Skipped", i, e, file=sys.stderr)
                misses += 1
                if misses > 3 or getattr(e, "code", 0) in (403, 429) or "robots" in str(e):
                    return


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--pages", choices=["an", "sov", "kg", "gf"])
    p.add_argument("--kp", type=Path, help="opex792/kinopoisk consolidated JSONL.gz")
    p.add_argument("--tm", type=Path, help="asaniczka TMDB movies CSV.zip")
    args = p.parse_args()
    if args.pages:
        pages(args.pages)
    if args.kp:
        extract_kp(args.kp)
    if args.tm:
        extract_tm(args.tm)
