"""Build the shareable catalogue from explicitly allowed source claims.

This module never reads the merged films, ratings, private recovery overlay
or review archive. Integer IDs are the project's stable cross-edition keys.
"""
from collections import defaultdict
import gzip
import json
from pathlib import Path
import re
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "open" / "films.jsonl.gz"
SOURCES = {"wd": "www.wikidata.org", "wp": "ru.wikipedia.org", "early": "ru.wikipedia.org"}
SCALAR = ("original series production release_year finish duration duration_seconds published "
          "soviet_dates locations settings countries qid ruwiki enwiki technique awards works "
          "sound creation footage parts preservation episodes adaptation release_note").split()
PEOPLE = ("directors actors voices writers composers camera producers artists animators editors "
          "sound_crew production_managers distributors").split()
ALLOWED = set(SCALAR + PEOPLE) | set((
    "id title year scope kind animated short tv serial genres languages color aliases studios regions "
    "videos synopsis intro synopsis_source intro_source sources source_count verified_endings"
).split())
GENRES = {"драматический фильм": "драма", "комедийный фильм": "комедия", "приключенческий фильм": "приключения",
          "детективный фильм": "детектив", "исторический фильм": "исторический", "военный фильм": "военный",
          "романтический фильм": "мелодрама", "фильм-сказка": "сказка", "семейный фильм": "семейный",
          "биографический фильм": "биография", "детский фильм": "детский", "научно-фантастический фильм": "фантастика"}
REGIONS = {
    "РСФСР": r"мосфильм|ленфильм|со[ю]з(мульт|дет)фильм|горького|свердловск|межрабпом|^экран$",
    "Украинская ССР": r"довженко|киев|одесск|укртеле|вуфку|украинфильм",
    "Белорусская ССР": r"беларусьфильм|минская киностудия", "Грузинская ССР": r"грузия.?фильм|тбилис",
    "Казахская ССР": r"казахфильм|алма-атинск", "Литовская ССР": r"литовская киностудия|вильнюс",
    "Киргизская ССР": r"киргизфильм|фрунзенск", "Армянская ССР": r"арменфильм|ереван",
    "Узбекская ССР": r"узбекфильм|ташкент", "Таджикская ССР": r"таджикфильм|душанб",
    "Туркменская ССР": r"туркменфильм|ашхабад", "Азербайджанская ССР": r"азербайджанфильм|бакинск",
    "Латвийская ССР": r"рижская киностудия", "Эстонская ССР": r"таллинфильм|таллинская",
    "Молдавская ССР": r"молдова.?фильм|кишин[её]в",
}


def unique(items):
    return list(dict.fromkeys(v for v in items if v))


def studio(name):
    name = name.strip(' ."«»').replace(" им. ", " имени ")
    cleaned = re.sub(r'^(?:Киностудия|ТО|Творческое объединение) [«"]', '', name)
    return cleaned if cleaned in {"Мосфильм", "Ленфильм", "Союзмультфильм", "Экран", "Грузия-фильм"} else name


def check(row):
    if row.keys() - ALLOWED:
        raise ValueError(f"Field outside public allowlist for film {row['id']}")
    if not row["sources"] or row["scope"] not in ("main", "early") or not 1918 <= row["year"] <= 1991:
        raise ValueError("Unexpected public record")
    for src in row["sources"]:
        parsed = urlparse(src["url"])
        if (src.keys() - {"s", "url", "title", "year", "duration", "directors"} or
                src["s"] not in SOURCES or parsed.scheme != "https" or parsed.netloc != SOURCES[src["s"]]):
            raise ValueError(f"Unexpected source {src}")
        if src["s"] == "wp" and not re.fullmatch(r"oldid=\d+", parsed.query):
            raise ValueError("Wikipedia attribution requires the saved revision")
    for key in ("intro", "synopsis"):
        if row.get(key) and (row.get(key + "_source") != "wp" or not any(s["s"] == "wp" for s in row["sources"])):
            raise ValueError("Unattributed plot")
    if any(k not in {"synopsis", "intro"} or not row.get(k) for k in row.get("verified_endings", [])):
        raise ValueError("Unknown verified ending")
    for video in row.get("videos", []):
        if set(video) != {"id", "origin"} or video["origin"] != "wd" or not re.fullmatch(r"[\w-]{11}", video["id"]):
            raise ValueError("Unexpected video metadata")
    for key in ("enwiki", "ruwiki"):
        if row.get(key) and urlparse(row[key]).netloc not in ("ru.wikipedia.org", "en.wikipedia.org"):
            raise ValueError("Unexpected secondary link")
    return row


def assemble(i, claims, texts):
    by_source = {}
    for src in claims:
        by_source.setdefault(src["s"], src)
    chosen = [by_source[k] for k in ("wd", "wp", "early") if k in by_source]
    year = next((r["year"] for r in chosen if 1918 <= r.get("year", 0) <= 1991), None)
    if not year:
        return None
    # Retain the source's disambiguating label among the aliases.
    title = re.sub(r"\s+\((?:мультфильм|фильм|телефильм|телесериал|сериал|телеспектакль|короткометражный фильм)"
                   r"(?:,\s*\d{4})?\)$", "", chosen[0]["title"], flags=re.I)
    row = {"id": i, "title": title, "year": year, "scope": "early" if year < 1922 else "main"}
    for key in SCALAR + PEOPLE:
        for src in chosen:
            if src.get(key):
                row[key] = src[key]
                break
    types = " ".join(s.get("type", "") for s in chosen)
    row["animated"] = "мульт" in types
    row["serial"] = "сериал" in types
    row["tv"] = "теле" in types or row["serial"]
    row["short"] = "короткометраж" in types or 0 < row.get("duration", 9999) < 40
    row["kind"] = ("Мультфильм" if row["animated"] else "Сериал" if row["serial"] else
                   "Телефильм" if row["tv"] else "Короткометражный" if row["short"] else "Игровой фильм")
    row["aliases"] = unique(v for s in chosen for v in [s["title"], *s.get("aliases", [])] if v != row["title"])
    row["genres"] = unique(GENRES.get(v.lower(), v.lower()) for s in chosen for v in s.get("genres", []))
    row["languages"] = unique(v.lower().removesuffix(" язык") for s in chosen for v in s.get("languages", []))
    row["studios"] = unique(studio(v) for s in chosen for v in s.get("studios", []))
    row["regions"] = [k for k, pat in REGIONS.items() if any(re.search(pat, s, re.I) for s in row["studios"])]
    colors = " ".join(s.get("color", "").lower().replace("ё", "е") for s in chosen)
    color, bw = "цветн" in colors, "черно" in colors or "черно-" in colors or "ч/б" in colors
    if color or bw:
        row["color"] = "смешанный" if color and bw else "цветной" if color else "ч/б"
    wd = by_source.get("wd", {})
    row["videos"] = [{"id": v, "origin": "wd"} for v in wd.get("youtube_ids", [])
                     if re.fullmatch(r"[A-Za-z0-9_-]{11}", v)]
    wp = by_source.get("wp")
    if wp:
        for field in ("synopsis", "intro"):
            excerpt = wp.get(field, "")
            longer = texts.get(wp["url"], {}).get(field, "")
            if not excerpt and (field != "synopsis" or len(longer) < 80):
                continue
            if len(excerpt) < len(longer) < 65000:
                excerpt = longer
            if longer == excerpt and excerpt.rstrip().endswith(("…", "...")):
                row.setdefault("verified_endings", []).append(field)
            row[field] = excerpt
            row[field + "_source"] = "wp"
    row["sources"] = [{k: s[k] for k in ("s", "url", "title", "year", "duration", "directors") if s.get(k)}
                      for s in chosen]
    row["source_count"] = len(chosen)
    return check({k: v for k, v in row.items() if v})


def read_public(path=OUTPUT):
    seen = set()
    rows = []
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for row in map(json.loads, f):
            if type(row["id"]) is not int or row["id"] <= 0 or row["id"] in seen:
                raise ValueError("Invalid public film ID")
            seen.add(row["id"])
            rows.append(check(row))
    if not rows:
        raise ValueError("Empty public snapshot")
    return rows


def main():
    by_film = defaultdict(list)
    with (ROOT / "data" / "evidence.jsonl").open(encoding="utf-8") as f:
        for i, record in map(json.loads, f):
            if record["s"] in SOURCES:
                by_film[i].append(record)
    texts = json.loads((ROOT / "build" / "wiki-text.json").read_text(encoding="utf-8"))
    output = []
    for i, claims in sorted(by_film.items()):
        row = assemble(i, claims, texts)
        if row:
            output.append(json.dumps(row, separators=(",", ":"), ensure_ascii=False, allow_nan=False) + "\n")
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_bytes(gzip.compress("".join(output).encode(), compresslevel=8, mtime=0))
    print(f"Verified {len(read_public()):,} public records, {len(by_film)-len(output)} skipped for year.")


if __name__ == "__main__":
    main()
