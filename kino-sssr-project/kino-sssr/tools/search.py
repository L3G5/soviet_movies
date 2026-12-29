#!/usr/bin/env python3
"""Read-only, local film lookup example for a bot or a command line. Prints UTF-8 JSON."""
import argparse
import json
from pathlib import Path
import re
import sqlite3
from contextlib import closing

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / "build" / "kino-sssr.sqlite"
if not DEFAULT_DB.exists():
    DEFAULT_DB = ROOT / "data" / "kino-sssr.sqlite"


def lookup(query="", *, film_id=None, database=DEFAULT_DB, limit=10):
    """Return the main and early catalogue only. No network, accounts or external API."""
    if not 1 <= limit <= 100:
        raise ValueError("Expected 1–100 results")
    db_uri = Path(database).resolve().as_uri() + "?mode=ro"
    with closing(sqlite3.connect(db_uri, uri=True)) as db:
        db.row_factory = sqlite3.Row
        fields = ("f.id,f.title,f.year,f.kind,f.release_year,f.duration,f.synopsis,"
                  "f.announcement,f.color,f.sound")
        if film_id is not None:
            result = db.execute(f"SELECT {fields} FROM films f WHERE f.id=?", (film_id,))
        else:
            terms = re.findall(r"[^\W_]+", query.lower().replace("ё", "е"))
            if not terms:
                return []
            # Treat the input as words, even when the user includes search operators.
            match = " AND ".join('"' + t + '"' + ('*' if len(t) > 1 else '') for t in terms)
            result = db.execute(
                f"SELECT {fields} FROM search JOIN films f ON f.id=search.rowid "
                "WHERE search MATCH ? "
                "ORDER BY bm25(search,8,3,1,1),f.year,f.id LIMIT ?", (match, limit))
        rows = [dict(item) for item in result]
        for row in rows:
            fid = (row["id"],)
            row["directors"] = [x[0] for x in db.execute(
                "SELECT person FROM credits WHERE film_id=? AND job='directors' ORDER BY credit_order", fid)]
            row["youtube"] = [x[0] for x in db.execute(
                "SELECT url FROM videos WHERE film_id=? AND is_trailer=0 ORDER BY rowid", fid)]
            row["fragment"] = f"#film-{row['id']}"
        return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("query", nargs="*", help="All words, including names and alternative titles")
    parser.add_argument("--id", type=int, dest="film_id")
    parser.add_argument("--database", type=Path, default=DEFAULT_DB)
    parser.add_argument("--limit", type=int, default=10, choices=range(1, 101), metavar="1..100")
    args = parser.parse_args()
    if not args.query and args.film_id is None:
        parser.error("Supply a query or --id")
    data = lookup(" ".join(args.query), film_id=args.film_id, database=args.database, limit=args.limit)
    print(json.dumps(data, ensure_ascii=False, indent=2))
