"""Publish a separate bibliographic index, keeping the open snapshot unchanged.

Only generation reads the local research inputs. Site builds read and validate
the two checked-in snapshots, without access to the archive or a user library.
"""
from collections import Counter, defaultdict
import gzip
import json
from pathlib import Path
from urllib.parse import urlsplit
import re

from public_catalog import read_public

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "extended" / "additions.jsonl.gz"
HOSTS = {
    "wd": {"www.wikidata.org"}, "wp": {"ru.wikipedia.org"}, "early": {"ru.wikipedia.org"},
    "gf": {"gosfilmofond.ru"}, "kp": {"www.kinopoisk.ru"}, "edge": {"www.kinopoisk.ru"},
    "tm": {"www.themoviedb.org"}, "kino": {"kino-cccp.net"}, "es": {"cinesovietico.com"},
    "an": {"www.animator.ru", "mults.info", "www.animatsiya.net", "api.ziyonet.uz"},
    "book": {"ru.djvu.online", "djvu.online"}, "sov": {"www.soviet-movies.ru"},
    "kg": {"kinoglaz.fr"}, "aud": {"psyfactor.org"}, "mos": {"www.mosfilm.ru"},
}
QUERIES = {
    "www.animator.ru": r"p=show_film&fid=\d+", "mults.info": r"id=\d+",
    "www.animatsiya.net": r"filmid=\d+", "ru.wikipedia.org": r"oldid=\d+",
}
LISTS = ("directors actors writers composers camera voices artists animators "
         "studios genres regions countries languages").split()
FLAGS = ("animated", "short", "tv", "serial")
KINDS = {"Игровой фильм", "Мультфильм", "Короткометражный", "Фильм-спектакль",
         "Телефильм", "Сериал", "Мультсериал", "Фильм"}
FIELDS = set(LISTS) | set(FLAGS) | {
    "id", "title", "kind", "scope", "year", "release_year", "duration", "production",
    "color", "sources", "source_count", "aliases", "index_card", "reason",
}
# Express the editorial uncertainty using a finite vocabulary, never a freeform note.
REASONS = {
    "до образования СССР": "Постановка до образования СССР. Требуется уточнить принадлежность.",
    "страна производства": "Нужно уточнить страну производства.",
    "смешанн": "Возможно, выпуск киножурнала с сюжетами разных видов.",
    "единственный источник": "Единственный источник. Вид фильма требует проверки.",
    "источники расходятся": "Источники по-разному определяют вид фильма.",
    "пограничный": "Нужно проверить год, вид фильма или страну производства.",
}
UNKNOWN = "Недостаточно сведений для подтверждения вида фильма."


def require(ok, message):
    if not ok:
        raise ValueError(message)


def short_text(value, limit=160):
    return (type(value) is str and value.strip() and len(value) <= limit
            and not re.search(r"[\x00-\x1f]|https?://", value))


def validate(row):
    """Reject unrecognized fields, including nested fields and non-catalogue URLs."""
    require(type(row) is dict and not row.keys() - FIELDS, "Unexpected index field")
    require(type(row.get("id")) is int and 0 < row["id"] < 2**53 and row.get("index_card") is True,
            "Invalid index ID or marker")
    require(short_text(row.get("title")) and row.get("kind") in KINDS, "Invalid title or type")
    require(type(row.get("year")) is int and 1918 <= row["year"] <= 1991, "Invalid catalogue year")
    if row.get("scope") == "review":
        require(row.get("reason") in (*REASONS.values(), UNKNOWN), "Missing candidate status")
    else:
        require(row.get("scope") == ("main" if row["year"] >= 1922 else "early") and "reason" not in row,
                "Invalid index section")
    for k in ["production", "release_year"]:
        if k in row:
            require(type(row[k]) is int and 1880 <= row[k] <= 2100, "Bad film date")
    if "duration" in row:
        require(type(row["duration"]) in (int, float) and 0 < row["duration"] < 100000, "Bad duration")
    if "color" in row:
        require(row["color"] in {"ч/б", "цветной", "смешанный"}, "Bad colour format")
    for k in FLAGS:
        require(k not in row or type(row[k]) is bool, "Invalid flag")
    for k in [*LISTS, "aliases"]:
        if k in row:
            require(type(row[k]) is list and all(short_text(v) for v in row[k]), f"Invalid list {k}")
    sources = row.get("sources")
    require(type(sources) is list and sources, "Missing film links")
    for s in sources:
        require(type(s) is dict and not s.keys() - {"s", "url", "title", "year"}, "Unexpected link field")
        require(type(s.get("url")) is str and short_text(s.get("title")), "Missing link or title")
        url = urlsplit(s["url"])
        require(url.scheme == "https" and url.netloc in HOSTS.get(s.get("s"), set()) and
                re.fullmatch(QUERIES.get(url.netloc, ""), url.query) and
                not re.search(r"[\x00-\x20\\]", s["url"]), "Invalid catalogue URL")
        require("year" not in s or type(s["year"]) is int, "Invalid source date")
    require(type(row.get("source_count")) is int and row["source_count"] == len({s["s"] for s in sources}),
            "Incorrect number of sources")
    require(any(s.get("year") == row["year"] for s in sources), "Unattributed year")
    titles = {s["title"] for s in sources}
    require(row["title"] in titles and set(row.get("aliases", [])) <= titles, "Unattributed title")
    return row


def entry(record, evidence):
    """Keep identifiers and editorial classification. Only copy listed facts."""
    links = [{k: s[k] for k in ("s", "url", "title", "year") if s.get(k)}
             for s in record["sources"] if s["s"] in HOSTS and s.get("title")]
    if not links:
        raise ValueError(f"No independent reference for {record['id']}")
    titles = list(dict.fromkeys(s["title"] for s in links))
    title = record["title"] if record["title"] in titles else titles[0]
    card = dict(id=record["id"], title=title, scope=record["scope"], year=record["year"],
                kind=record["kind"], index_card=True, sources=links,
                source_count=len({s["s"] for s in links}))
    if len(titles) > 1:
        card["aliases"] = [v for v in titles if v != title]
    if card["scope"] == "review":
        reason = record.get("reason", "").lower()
        card["reason"] = next((text for phrase, text in REASONS.items() if phrase in reason), UNKNOWN)
    # Where IMDb supplemented the original merge we cannot distinguish its
    # credits from other ones. Select facts afresh from the individual sources.
    if record.get("imdb_used"):
        urls = {(s["s"], s["url"]) for s in links}
        claims = [r for r in evidence if (r.get("s"), r.get("url")) in urls] + [
            s for s in record["sources"] if (s.get("s"), s.get("url")) in urls]
        for k in [*LISTS, "duration", "release_year", "production"]:
            value = next((s[k] for s in claims if s.get(k)), None)
            if value:
                card[k] = value
        if card["kind"] in {"Мультфильм", "Мультсериал"}:
            card["animated"] = True
        if card["kind"] in {"Телефильм", "Сериал", "Мультсериал"}:
            card["tv"] = True
        if card["kind"] in {"Сериал", "Мультсериал"}:
            card["serial"] = True
        if card["kind"] == "Короткометражный" or card.get("duration", 999) < 40:
            card["short"] = True
    else:
        for k in [*LISTS, *FLAGS, "duration", "release_year", "production", "color"]:
            if record.get(k):
                card[k] = record[k]
    return validate(card)


def read_expanded(path=OUTPUT, base=None):
    rows = read_public() if base is None else list(base)
    ids = {r["id"] for r in rows}
    initial = len(ids)
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for r in map(json.loads, f):
            validate(r)
            require(r["id"] not in ids, "Duplicate catalogue ID")
            ids.add(r["id"])
            rows.append(r)
    require(len(ids) > initial, "Empty supplementary index")
    return sorted(rows, key=lambda r: r["id"])


def main():
    open_ids = {r["id"] for r in read_public()}
    records = {}
    for file in ("kino-sssr.jsonl", "review.jsonl"):
        with (ROOT / "data" / file).open(encoding="utf-8") as f:
            for r in map(json.loads, f):
                require(r["id"] not in records, "Duplicate input ID")
                records[r["id"]] = r
    require(open_ids <= records.keys(), "Open ID missing from source archive")
    extra_ids = records.keys() - open_ids
    lookup = {i for i in extra_ids if records[i].get("imdb_used")}
    evidence = defaultdict(list)
    with (ROOT / "data" / "evidence.jsonl").open(encoding="utf-8") as f:
        for i, claim in map(json.loads, f):
            if i in lookup and claim["s"] in HOSTS:
                evidence[i].append(claim)
    rows = []
    for i in sorted(extra_ids):
        try:
            rows.append(entry(records[i], evidence[i]))
        except ValueError as exc:
            raise ValueError(f"Film {i}: {exc}") from exc
    text = "".join(json.dumps(row, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n"
                   for row in rows)
    compressed = gzip.compress(text.encode(), compresslevel=8, mtime=0)
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_bytes(compressed[:9] + b"\x03" + compressed[10:])
    verified = read_expanded()
    require({r["id"] for r in verified} == records.keys(), "Missing published index IDs")
    print(f"{len(open_ids):,} open films plus {len(rows):,} index cards. "
          f"{len(verified):,} IDs verified. {Counter(r['scope'] for r in verified)}")


if __name__ == "__main__":
    main()
