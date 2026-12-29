"""Batch downloader for the specific CC BY-SA revisions behind shortened plots.

No network access until --fetch is supplied. Fetch plain wikitext, cache by
revision ID, never substitute a current article for a missing revision.
"""
import argparse
from collections import defaultdict
import gzip
import json
from pathlib import Path
import re
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from build import DATA, ROOT

CACHE = ROOT / "cache" / "revisions"
URL = re.compile(r"https://ru\.wikipedia\.org/w/index\.php\?oldid=(\d+)$")
FIELDS = ("synopsis", "intro", "announcement", "synopsis_en")


def shortened(value):
    return (value or "").rstrip().endswith(("…", "..."))


def targets(all_plots=False):
    ids = defaultdict(set)
    for filename in ("kino-sssr.jsonl", "review.jsonl"):
        for row in map(json.loads, (DATA / filename).open(encoding="utf-8")):
            if not any(shortened(row.get(k)) for k in FIELDS):
                continue
            for src in row["sources"]:
                match = URL.fullmatch(src["url"])
                if src["s"] == "wp" and match:
                    ids[int(match[1])].add(row["id"])
    # The public edition uses its own independently sourced summaries.
    for i, src in map(json.loads, (DATA / "evidence.jsonl").open(encoding="utf-8")):
        if src["s"] == "wp" and (all_plots or any(shortened(src.get(k)) for k in FIELDS)):
            match = URL.fullmatch(src["url"])
            if match:
                ids[int(match[1])].add(i)
    return ids


def retrieve(ids, contact):
    query = urlencode(dict(action="query", prop="revisions", revids="|".join(map(str, ids)),
                           rvprop="ids|content", rvslots="main", formatversion=2, format="json", maxlag=5))
    req = Request("https://ru.wikipedia.org/w/api.php?" + query, headers={
        "User-Agent": f"KinoSSSRResearch/2.0 ({contact}) Python-urllib", "Accept-Encoding": "gzip"})
    for attempt in range(4):
        delay = 6 * (2**attempt)
        try:
            with urlopen(req, timeout=60) as res:
                data = res.read()
                if res.headers.get("Content-Encoding") == "gzip":
                    data = gzip.decompress(data)
                payload = json.loads(data)
                if "query" in payload:
                    return payload["query"].get("pages", [])
                if payload.get("error", {}).get("code") != "maxlag":
                    raise ValueError(payload.get("error", "No results"))
                print("Server lag, backing off")
        except HTTPError as err:
            if err.code not in (429, 500, 502, 503, 504):
                raise
            wait = err.headers.get("Retry-After", "0")
            delay = max(delay, int(wait) if wait.isnumeric() else 60)
        except OSError as err:
            print(err)
        time.sleep(delay)
    raise RuntimeError("Could not fetch this batch after retries")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--fetch", action="store_true")
    ap.add_argument("--contact", help="Public contact URL or email for the Wikimedia user agent")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--all-plots", action="store_true", help="Include short, sentence-ending summaries")
    args = ap.parse_args()
    todo = targets(args.all_plots)
    missing = [n for n in todo if not (CACHE / f"{n}.json.gz").is_file()]
    print(f"{len(todo)} specific revisions. {len(missing)} missing.")
    if not args.fetch:
        return
    if not args.contact:
        ap.error("Supply --contact to follow Wikimedia's user-agent policy.")
    CACHE.mkdir(parents=True, exist_ok=True)
    missing = missing[:args.limit]
    for start in range(0, len(missing), 30):
        batch = missing[start:start + 30]
        pages = retrieve(batch, args.contact)
        saved = set()
        for page in pages:
            if page.get("ns") != 0:
                continue
            for rev in page.get("revisions", []):
                rid = rev["revid"]
                content = rev["slots"]["main"].get("content")
                if not content or rid not in batch:
                    continue
                obj = {"id": rid, "title": page["title"], "content": content}
                path = CACHE / f"{rid}.json.gz"
                tmp = path.with_suffix(".part")
                tmp.write_bytes(gzip.compress(json.dumps(obj, ensure_ascii=False).encode(), mtime=0))
                tmp.replace(path)
                saved.add(rid)
        print(f"{start+len(batch)}/{len(missing)}. Saved {len(saved)}. Missing {sorted(set(batch)-saved)}")
        time.sleep(1.5)


if __name__ == "__main__":
    main()
