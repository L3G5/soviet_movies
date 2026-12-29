#!/usr/bin/env python3
"""Rebuild an optional SQLite copy using the editable catalogue and its evidence.

Run from the project root with Python 3.10+ and SQLite FTS5:
    python3 tools/rebuild_db.py
    python3 tools/rebuild_db.py --output build/changed.sqlite

The standalone HTML build does not require SQLite. The SQL projection is fixed
by schema.sql; add new scalar columns there when extending the JSONL format.
Evidence is its own snapshot: editing a summary does not edit historical claims.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import sqlite3
from tempfile import NamedTemporaryFile
from collections import Counter

from build import catalog_metadata, compact as encode, load_rows

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
DATA = ROOT / "data"
JOBS = (
    "directors writers producers production_managers actors voices dub composers "
    "camera sound_crew artists editors animators stunts vocals authors"
).split()
CAST = {"actors", "voices", "dub"}
FACETS = ["aliases", "genres", "studios", "regions", "languages", "countries"]
SEARCH_FIELDS = [
    ["title", "aliases", "original", "series"],
    JOBS + ["roles", "works"],
    ["synopsis", "announcement", "synopsis_en", "intro", "adaptation", "slogan", "work_hint"],
    "genres regions studios countries languages tags tags_en locations settings "
    "kp qid imdb year release_year kind technique preservation".split(),
]
VIDEO_ID = re.compile(r"[A-Za-z0-9_-]{11}")


def scalar(value):
    return encode(value) if isinstance(value, (list, dict)) else value


def flatten(value):
    if not value:
        return ""
    if isinstance(value, list):
        return " ".join(map(flatten, value))
    if isinstance(value, dict):
        return " ".join(flatten(k) + " " + flatten(v) for k, v in value.items())
    return str(value)


def read_lines(name):
    with (DATA / name).open(encoding="utf-8-sig") as stream:
        for number, line in enumerate(stream, 1):
            if not line.strip():
                continue
            try:
                yield json.loads(line)
            except ValueError as exc:
                raise ValueError(f"{name}, line {number}: {exc}") from exc


def literary_rows(record):
    key = record["id"]
    note = record.get("adaptation")
    for work in record.get("works", []):
        for author in work.get("authors") or [None]:
            yield key, work.get("title"), author, work.get("qid"), "wikidata", note
    if not record.get("works") and note:
        title = record.get("work_hint")
        for author in record.get("authors") or [None]:
            yield key, title, author, None, "inferred" if author or title else "note", note


def video_rows(record):
    trailers = ({"id": key, "type": "трейлер или фрагмент", "origin": "kp"}
                for key in record.get("trailers", []))
    for is_trailer, entries in enumerate((record.get("videos", []), trailers)):
        for video in entries:
            key = video["id"]
            if not VIDEO_ID.fullmatch(key):
                if is_trailer:
                    continue  # unrecognized legacy trailer, preserved in films.trailers
                raise ValueError(f"Invalid video id {key!r} for film {record['id']}")
            yield (record["id"], key, "https://www.youtube.com/watch?v=" + key,
                   video.get("title"), video.get("channel"), video.get("duration"),
                   video.get("type"), video.get("origin"), is_trailer)


def populate(db, rows):
    expected = Counter()
    meta = catalog_metadata(rows)
    q = db.execute
    db.executemany("INSERT INTO sources VALUES (?,?,?,?)",
                   ((key, meta["names"][key], url, desc) for key, url, desc in meta["refs"]))
    db.executemany("INSERT INTO metadata VALUES (?,?)",
                   ((k, encode(v)) for k, v in meta.items() if k not in ("names", "refs")))
    expected["sources"] = len(meta["refs"])
    expected["metadata"] = len(set(meta) - {"names", "refs"})
    columns = [(row[1], 0 if row[4] == "0" else None)
               for row in q("PRAGMA table_info(films)")]
    film_sql = "INSERT INTO films VALUES (" + ",".join("?" for _ in columns) + ")"
    included = set()
    known_fields = {k for k, _ in columns} | set(JOBS + FACETS) | {
        "sources", "roles", "videos", "works"
    }
    extra_fields = set()

    def insert_many(table, arity, values):
        sql = f"INSERT INTO {table} VALUES (" + ",".join("?" for _ in range(arity)) + ")"
        entries = list(values)
        if entries:
            db.executemany(sql, entries)
        expected[table] += len(entries)

    for row in rows:
        key = row["id"]
        if row["scope"] == "review":
            q("INSERT INTO review VALUES (?,?,?,?,?)",
              (key, row["title"], row.get("year"), row.get("reason"), encode(row)))
            expected["review"] += 1
            continue
        included.add(key)
        extra_fields.update(row.keys() - known_fields)
        q(film_sql, tuple(scalar(row.get(k, default)) for k, default in columns))
        expected["films"] += 1
        for field in FACETS:
            insert_many("film_" + field, 2, ((key, scalar(s)) for s in row.get(field, [])))
        roles = row.get("roles", {})
        insert_many("characters", 3, ((key, name, scalar(role)) for name, role in roles.items()))
        insert_many("credits", 5, (
            (key, job, position, name, scalar(roles.get(name)) if job in CAST else None)
            for job in JOBS for position, name in enumerate(row.get(job, []), 1)
        ))
        insert_many("literary_works", 6, literary_rows(row))
        insert_many("videos", 9, video_rows(row))
        text = [flatten([row.get(k) for k in fields]).lower().replace("ё", "е")
                for fields in SEARCH_FIELDS]
        q("INSERT INTO search(rowid,title,people,text,other) VALUES(?,?,?,?,?)", (key, *text))
        expected["search"] += 1

    if extra_fields:
        print("Unmapped film fields kept in JSONL only:", ", ".join(sorted(extra_fields)))
    # Preserve the original source-level records even when summaries are corrected.
    # Skip obsolete evidence if a film was deleted or moved to the review file.
    covered = set()
    for key, source in read_lines("evidence.jsonl"):
        if key not in included:
            continue
        q("INSERT INTO evidence VALUES(?,?,?,?,?,?,?)", (
            key, source["s"], source.get("url"), source.get("title"), source.get("year"),
            scalar(source.get("_match")), encode(source)
        ))
        covered.add(key)
        expected["evidence"] += 1
    if included - covered:
        print(f"Warning: {len(included - covered)} film(s) lack source-level evidence.")
    return expected


def check(db, expected):
    for table, count in expected.items():
        actual = db.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
        if actual != count:
            raise RuntimeError(f"{table}: {actual} rows, expected {count}")
    db.execute("INSERT INTO search(search) VALUES('integrity-check')")
    if db.execute("PRAGMA foreign_key_check").fetchone() is not None:
        raise RuntimeError("Foreign key check failed")
    result = db.execute("PRAGMA integrity_check").fetchall()
    if result != [("ok",)]:
        raise RuntimeError(f"Integrity check failed: {result[:5]}")


def build(output):
    if output == DATA or DATA in output.parents:
        raise ValueError("Choose an output outside data/ to preserve the source snapshot")
    if output.exists() and output.suffix.lower() not in {".sqlite", ".db", ".sqlite3"}:
        raise ValueError("Refusing to replace a non-database file")
    output.parent.mkdir(parents=True, exist_ok=True)
    schema, indexes = (HERE / "schema.sql").read_text(encoding="utf-8").split("-- INDEXES")
    rows = load_rows()
    with NamedTemporaryFile(dir=output.parent, prefix=".kino-", suffix=".sqlite", delete=False) as f:
        temporary = Path(f.name)
    try:
        db = sqlite3.connect(temporary)
        try:
            db.execute("PRAGMA foreign_keys=ON")
            db.executescript(schema)
            with db:
                expected = populate(db, rows)
            del rows
            db.executescript(indexes)
            db.execute("INSERT INTO search(search) VALUES('optimize')")
            check(db, expected)
            db.commit()
        finally:
            db.close()
        os.replace(temporary, output)
    finally:
        temporary.unlink(missing_ok=True)
    print("Verified", output)
    print("  ".join(f"{name}={count}" for name, count in sorted(expected.items())))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "build" / "kino-sssr.sqlite",
                        help="SQLite destination, overwritten on success")
    build(parser.parse_args().output.expanduser().resolve())
