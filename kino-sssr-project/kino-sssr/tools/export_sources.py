#!/usr/bin/env python3
"""Build URL and coverage indexes. Optionally split retained claims by source."""
import argparse
from collections import Counter, defaultdict
from contextlib import ExitStack
import csv
import json
from pathlib import Path
import re

from build import ROOT, DATA, compact, load_rows

COLUMNS = ("films animated tv short serial directors studios actors writers composers "
           "producers production_managers duration color sound production finish release_year "
           "synopsis announcement adaptation_or_work authors videos preservation "
           "audience_millions multiple_sources").split()


def export(folder, split=False):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    if split:
        (folder / "sources").mkdir(exist_ok=True)
    by_year = defaultdict(Counter)
    refs = defaultdict(set)
    active = {}
    for r in load_rows():
        for link in r["sources"]:
            if link.get("url"):
                refs[link["url"]].add((link["s"], r["scope"], r["id"]))
        if r["scope"] == "review":
            continue
        active[r["id"]] = r["scope"]
        counts = by_year[r["year"]]
        counts["films"] += 1
        counts["multiple_sources"] += int(r["source_count"] >= 2)
        counts["adaptation_or_work"] += int(bool(r.get("adaptation") or r.get("works")))
        counts.update(field for field in COLUMNS if r.get(field))
    if split:
        handles = {}
        with ExitStack() as stack, (DATA / "evidence.jsonl").open(encoding="utf-8") as source:
            for line in source:
                if not line.strip():
                    continue
                film_id, claim = json.loads(line)
                if film_id not in active:
                    continue
                key = claim["s"]
                if not re.fullmatch(r"[a-zA-Z0-9_-]+", key):
                    raise ValueError(f"Unsupported source code {key!r}")
                if key not in handles:
                    path = folder / "sources" / (key + ".jsonl")
                    handles[key] = stack.enter_context(path.open("w", encoding="utf-8"))
                handles[key].write(compact({"film_id": film_id, "fields": claim}) + "\n")
        print(f"Wrote field-level records for {len(handles)} sources")
    # One row per exact reference URL. Fragments can identify individual film or book entries.
    with (folder / "source-links.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["url", "source_codes", "main_ids", "early_ids", "review_ids"])
        for url in sorted(refs):
            group = refs[url]
            codes = sorted({code for code, _, _ in group})
            def ids(scope):
                return " ".join(str(i) for i in sorted({i for _, s, i in group if s == scope}))
            writer.writerow([url, " ".join(codes), ids("main"), ids("early"), ids("review")])
    with (folder / "coverage-by-year.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["year"] + COLUMNS)
        for year in range(1918, 1992):
            writer.writerow([year] + [by_year[year][name] for name in COLUMNS])
    print(f"Indexed {len(refs):,} distinct URLs across all scopes in {folder}")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output-dir", type=Path, default=ROOT / "build")
    p.add_argument("--split", action="store_true", help="Also write sources/<code>.jsonl per source")
    args = p.parse_args()
    export(args.output_dir, args.split)
