#!/usr/bin/env python3
"""Optional, new cache of present-day catalogue HTML, one film per invocation.

This does not recover historical responses. Dry runs never contact any host.
Use --fetch only where the site's current terms allow personal, automated access.
Never deploy cache/ with dist/. Keep source material and attribution together.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import gzip
from hashlib import sha256
from http.client import HTTPException
import json
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from urllib.robotparser import RobotFileParser

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "cache"
AGENT = "KinoSSSRResearch"
UA = AGENT + "/1.0 (personal film catalogue research)"
MAX_BYTES = 4 * 1024 * 1024
MAX_PAGES = 6
TIMEOUT = 12
DELAY = 3.0
# Only film-specific public routes. No arbitrary URLs, media files or redirects.
ROUTES = {
    "gf": r"https://gosfilmofond\.ru/films/[A-Za-z0-9_%-]+/",
    "mos": r"https://www\.mosfilm\.ru/cinema/films/[A-Za-z0-9_-]+/",
    "an": (r"https://(?:www\.animator\.ru/db/\?p=show_film&fid=[0-9]+|"
           r"mults\.info/mults/\?id=[0-9]+|www\.animatsiya\.net/film\.php\?filmid=[0-9]+)"),
    "kino": r"https://kino-cccp\.net/load/[0-9-]+",
    "sov": r"https://www\.soviet-movies\.ru/Reviews/[A-Za-z0-9_-]+\.html",
    "kg": r"https://kinoglaz\.fr/film_ru_[0-9]+\.html",
}


def film_record(film_id):
    for name in ("kino-sssr.jsonl", "review.jsonl"):
        with (ROOT / "data" / name).open(encoding="utf-8-sig") as stream:
            for line in stream:
                if line.strip():
                    item = json.loads(line)
                    if item["id"] == film_id:
                        return item
    raise ValueError(f"No film with ID {film_id}")


def links(record, source=None):
    found = set()
    for entry in record.get("sources", []):
        code, url = entry.get("s"), entry.get("url") or ""
        if source and code != source:
            continue
        if (code in ROUTES and re.fullmatch(ROUTES[code], url) and url not in found
                and not re.search(r"%(?:2f|2e|5c|25)", url, re.I)):
            found.add(url)
            yield code, url


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def get(url, limit, types):
    request = Request(url, headers={"User-Agent": UA, "Accept-Encoding": "identity"})
    with build_opener(NoRedirects()).open(request, timeout=TIMEOUT) as response:
        if response.status != 200 or response.geturl() != url:
            raise ValueError("Unexpected status or URL")
        if response.headers.get_content_type() not in types:
            raise ValueError("Unexpected content type")
        if response.headers.get("Content-Encoding", "identity").lower() != "identity":
            raise ValueError("Unexpected content encoding")
        raw = response.read(limit + 1)
        if len(raw) > limit:
            raise ValueError(f"Response exceeds {limit} bytes")
        headers = {k: response.headers.get(k) for k in ("Content-Type", "Last-Modified", "ETag")}
        return raw, headers


def permission(url):
    robots_url = "https://" + urlsplit(url).netloc + "/robots.txt"
    try:
        body, _ = get(robots_url, 512 * 1024, {"text/plain"})
    except HTTPError as exc:
        if exc.code == 404:
            return DELAY
        raise
    parser = RobotFileParser(robots_url)
    lines = body.decode("utf-8-sig").splitlines()
    # The stdlib parser does not consistently implement * and $ in rules.
    # Fail closed if a wildcard or end-anchored prohibition could apply.
    for line in lines:
        key, _, value = line.partition(":")
        path = value.partition("#")[0].strip()
        if key.strip().lower() == "disallow" and ("*" in path or "$" in path):
            prefix = path.split("*")[0].split("$")[0]
            if url.split(urlsplit(url).netloc, 1)[1].startswith(prefix):
                raise ValueError("Potential robots.txt pattern restriction")
    parser.parse(lines)
    if not parser.can_fetch(AGENT, url):
        raise ValueError("Disallowed by robots.txt")
    rate = parser.request_rate(AGENT)
    delay = max(DELAY, parser.crawl_delay(AGENT) or 0,
                rate.seconds / rate.requests if rate and rate.requests else 0)
    if delay > 60:
        raise ValueError("Site requires a delay over 60 seconds, skipping")
    return delay


def cache_page(film_id, code, url, fetch, next_allowed=None):
    folder = CACHE / str(film_id)
    stem = code + "-" + sha256(url.encode()).hexdigest()[:20]
    body = folder / (stem + ".html.gz")
    info = folder / (stem + ".json")
    if info.exists() and body.exists():
        meta = json.loads(info.read_text(encoding="utf-8"))
        with gzip.open(body, "rb") as compressed:
            raw = compressed.read(MAX_BYTES + 1)
        if (meta["url"] != url or meta["film_id"] != film_id or meta["source"] != code
                or len(raw) > MAX_BYTES or sha256(raw).hexdigest() != meta["sha256"]):
            raise ValueError("Corrupt cache entry, inspect the local files")
        return "cached"
    if not fetch:
        return "dry-run"
    host = urlsplit(url).netloc
    if next_allowed is not None:
        wait = next_allowed.get(host, 0) - time.monotonic()
        if wait > 0:
            time.sleep(wait)
    delay = permission(url)
    time.sleep(delay)
    raw, headers = get(url, MAX_BYTES, {"text/html", "application/xhtml+xml"})
    if next_allowed is not None:
        finished = time.monotonic()
        next_allowed[host] = finished + delay
    if not raw.strip():
        raise ValueError("Empty page")
    metadata = {
        "film_id": film_id, "source": code, "url": url,
        "fetched_utc": datetime.now(timezone.utc).isoformat(), "status": 200,
        "headers": headers, "bytes": len(raw), "sha256": sha256(raw).hexdigest(),
        "body": body.name, "user_agent": UA,
    }
    folder.mkdir(parents=True, exist_ok=True)
    body.write_bytes(gzip.compress(raw, mtime=0))
    info.write_text(json.dumps(metadata, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return "saved"


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--film", type=int, required=True, help="One catalogue id")
    parser.add_argument("--source", choices=sorted(ROUTES), help="Limit to one archive")
    parser.add_argument("--fetch", action="store_true",
                        help="Fetch new pages where terms permit, reusing the local cache")
    args = parser.parse_args(argv)
    try:
        record = film_record(args.film)
    except ValueError as exc:
        parser.error(str(exc))
    items = list(links(record, args.source))
    print(record["id"], record["title"], record["year"])
    if not items:
        print("No eligible page links for this selection.")
        return 0
    if len(items) > MAX_PAGES:
        print(f"Showing the first {MAX_PAGES} pages. Use --source to narrow the list.")
    failed = False
    blocked = set()
    next_allowed = {}
    for code, url in items[:MAX_PAGES]:
        host = urlsplit(url).netloc
        if host in blocked:
            print("skipped", code, url, "(earlier error at this host)")
            continue
        try:
            result = cache_page(args.film, code, url, args.fetch, next_allowed)
            print(result, code, url)
        except (OSError, ValueError, EOFError, KeyError, HTTPException) as exc:
            failed = True
            blocked.add(host)
            print("skipped", code, url, str(exc), file=sys.stderr)
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
