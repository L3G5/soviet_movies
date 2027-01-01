#!/usr/bin/env python3
"""Assemble the self-contained Russian-language explorer, using the standard library."""
from __future__ import annotations

import argparse
import base64
import collections
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
import html
import struct
import zlib
from public_catalog import read_public
from expanded_catalog import read_expanded
from atlas_data import prepare as prepare_atlas

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
DATA = ROOT / "data"
OUTPUT = ROOT / "dist" / "index.html"
BLOCK_SIZE = 200  # A record knows its block and its offset in src/app.js.

COVERAGE = {
    "directors": "Режиссура", "actors": "Актёрский состав",
    "roles": "Имена персонажей", "writers": "Сценарий или авторский кредит",
    "producers": "Продюсеры", "production_managers": "Дирекция фильма",
    "studios": "Киностудия", "composers": "Музыка", "camera": "Операторы",
    "genres": "Жанр", "synopsis": "Краткий сюжет по-русски", "announcement": "Анонс",
    "duration": "Хронометраж", "color": "Цвет", "sound": "Звуковой формат",
    "production": "Производство", "finish": "Явная дата завершения",
    "release_year": "Год выхода", "distribution_year": "Год проката в СССР",
    "adapt": "Сведения о первоисточнике", "authors": "Имена авторов основы",
    "videos": "Видео YouTube", "preservation": "Сохранность",
    "audience_millions": "Посещаемость", "watch": "Просмотр на «Мосфильме»",
}


def compact(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def inline_json(value):
    # JSON literals in a script element must not be able to close that element.
    return compact(value).replace("<", r"\u003c").replace("\u2028", r"\u2028").replace("\u2029", r"\u2029")


def config():
    return json.loads((SRC / "catalog.json").read_text(encoding="utf-8"))


def load_rows(data_dir=DATA, *, original=False):
    """Read the editable inputs. Film IDs are stable bookmark keys across builds."""
    rows = []
    seen = set()
    for filename, scopes in (("kino-sssr.jsonl", {"main", "early"}), ("review.jsonl", {"review"})):
        with (Path(data_dir) / filename).open(encoding="utf-8-sig") as fp:
            for line_number, line in enumerate(fp, 1):
                if not line.strip():
                    continue
                here = f"{filename}:{line_number}"
                try:
                    r = json.loads(line)
                except ValueError as exc:
                    raise ValueError(f"{here} invalid JSON: {exc}") from exc
                if not isinstance(r, dict) or r.get("scope") not in scopes:
                    raise ValueError(f"{here} expected scope in {sorted(scopes)}")
                i = r.get("id")
                if type(i) is not int or not 0 < i <= 2**53 - 1 or i in seen:
                    raise ValueError(f"{here} duplicate or invalid ID {i!r}")
                seen.add(i)
                for field in ("title", "kind"):
                    if not isinstance(r.get(field), str) or not r[field].strip():
                        raise ValueError(f"{here} missing {field}")
                if type(r.get("year")) is not int or not 1918 <= r["year"] <= 1991:
                    raise ValueError(f"{here} catalogue year must be 1918–1991")
                if not isinstance(r.get("sources"), list) or not r["sources"]:
                    raise ValueError(f"{here} expected nonempty sources")
                for source in r["sources"]:
                    if not isinstance(source, dict) or not source.get("s"):
                        raise ValueError(f"{here} source missing s (source code)")
                for k in ("videos", "works", "directors", "actors", "studios", "aliases", "genres"):
                    if k in r and not isinstance(r[k], list):
                        raise ValueError(f"{here} expected an array for {k}")
                r["source_count"] = len({source["s"] for source in r["sources"]})
                rows.append(r)
    if not any(r["scope"] != "review" for r in rows):
        raise ValueError("Missing main and early catalogue")
    overlay = Path(data_dir) / "restorations.jsonl"
    if not original and overlay.exists():
        records = {r["id"]: r for r in rows}
        with overlay.open(encoding="utf-8") as f:
            for patch in map(json.loads, f):
                key = patch["field"]
                row = records.get(patch["id"])
                if key not in ("synopsis", "synopsis_en", "intro", "announcement"):
                    raise ValueError("Invalid restoration field")
                # A later manual data edit always takes priority over an old recovery.
                if row and row.get(key) == patch["original"]:
                    row.setdefault("recovery", {})[key] = {
                        "original": patch["original"], "method": patch["method"], "url": patch["url"],
                        "original_source": row.get(key + "_source"), "captured": patch.get("captured")
                    }
                    row[key] = patch["text"]
                    row[key + "_source"] = patch["source"]
    return sorted(rows, key=lambda r: r["id"])


def catalog_metadata(rows):
    cfg = config()
    scopes, by_year, sources, coverage = (collections.Counter() for _ in range(4))
    max_release = 1991
    for row in rows:
        scopes[row["scope"]] += 1
        max_release = max(max_release, row.get("release_year") or 0)
        if row["scope"] == "review":
            continue
        by_year[row["year"]] += 1
        sources.update({source["s"] for source in row["sources"]})
        coverage.update(k for k in COVERAGE if k != "adapt" and row.get(k))
        if row.get("works") or row.get("adaptation"):
            coverage["adapt"] += 1

    order = cfg["source_order"] + sorted(set(sources) - set(cfg["source_order"]))
    return {
        "main": scopes["main"], "review": scopes["review"], "early": scopes["early"],
        "names": cfg["names"], "maxy": max_release, "refs": cfg["refs"],
        "totals": {key: sources[key] for key in order if sources[key]},
        "coverage": {label: coverage[key] for key, label in COVERAGE.items()},
        "byyear": dict(by_year),
    }


def render(template, values):
    """Replace each marker once, without treating inserted source as a template."""
    pattern = r"@@([A-Za-z0-9_-]+)@@"
    markers = re.findall(pattern, template)
    if sorted(markers) != sorted(values):
        raise ValueError(f"Template must use each placeholder once: {sorted(values)}. Got {markers}")
    return re.sub(pattern, lambda m: values[m[1]], template)


def encode_block(rows):
    compressed = gzip.compress(compact(rows).encode("utf-8"), compresslevel=5, mtime=0)
    # Keep the OS byte constant across CPython gzip implementations.
    compressed = compressed[:9] + b"\x03" + compressed[10:]
    return base64.b64encode(compressed).decode("ascii")


SCRIPTS = ("library.js", "drive.js", "search.js", "app.js", "catalogues.js", "filters.js", "results.js",
           "details.js", "collection.js", "settings.js", "illustrations.js", "atlas.js", "atlas_canvas.js", "atlas_window.js", "events.js")
EXTRA_KEYS = ("actors voices roles dub writers composers camera producers production_managers artists "
              "editors sound_crew animators stunts vocals adaptation works work_hint authors synopsis "
              "announcement intro synopsis_en slogan tags tags_en settings locations preservation technique "
              "catalogue awards sound").split()
FAST_KEYS = ("aliases original series short tv kp imdb qid countries sound preservation watch long_gap index_card").split()


def core_record(r):
    fields = config_keys() + FAST_KEYS
    row = {k: r[k] for k in fields if k in r}
    row["src"] = list(dict.fromkeys(u["s"] for u in r["sources"]))
    if r.get("videos"):
        row["v"] = r["videos"][0].get("id")
    plots = ("synopsis", "announcement", "intro", "synopsis_en")
    row["hasPlot"] = any(r.get(k) for k in plots)
    if any((r.get(k) or "").strip().endswith(("...", "…")) and k not in r.get("recovery", {})
           and k not in r.get("verified_endings", []) for k in plots):
        row["fragment"] = True
    if any(patch["method"] == "alternative" for patch in r.get("recovery", {}).values()):
        row["alternative"] = True
    if r.get("adaptation") or r.get("works"):
        row["lit"] = True
    return row


def config_keys():
    return KEYS


KEYS = config()["index_keys"]


def browser_metadata(rows, public):
    meta = catalog_metadata(rows)
    if public:
        base = [r for r in rows if not r.get("index_card")]
        if len(base) != len(rows):
            meta["open"] = browser_metadata(base, True)
        sources = {s["s"] for r in rows for s in r["sources"]}
        meta["names"] = {k: v for k, v in meta["names"].items() if k in sources}
        meta["refs"] = [v for v in meta["refs"] if v[0] in meta["names"]]
    return meta


def render_page(rows, blocks, public=False, extra_url="", atlas=None):
    if atlas is None:
        atlas = prepare_atlas(rows, False)
    def read(name):
        return (SRC / name).read_text(encoding="utf-8")

    fonts = {woff.stem: base64.b64encode(woff.read_bytes()).decode("ascii")
             for woff in (SRC / "vendor").glob("*.woff2")}
    app_config = json.loads(read("config.json"))
    app_config.update(public=public, extra=extra_url, blockSize=BLOCK_SIZE)
    return render(read("index.html"), {
        "FONTS": render(read("fonts.css"), fonts),
        "STYLE": read("style.css") + "\n" + read("atlas.css"),
        "ATLAS": encode_block(atlas[0]),
        "PICTURES": atlas[1],
        "FFLATE": read("vendor/fflate.js").removesuffix("\n"),
        "APP": "\n".join(read(name) for name in SCRIPTS),
        "META": inline_json(browser_metadata(rows, public)),
        "BLOCKS": inline_json(blocks),
        "KEYS": inline_json(KEYS),
        "CONFIG": inline_json(app_config),
        "CORE": inline_json(encode_block([core_record(r) for r in rows])),
        "MANIFEST": '<link rel="manifest" href="./manifest.webmanifest"><link rel="icon" href="./icon-192.png">' if extra_url else "",
        "LICENSES": read("vendor/LICENSES.txt") + "\n" + read("vendor/LORA-LICENSE.txt"),
    }).encode("utf-8")


def build_html(rows, public=False):
    blocks = [encode_block(rows[n:n + BLOCK_SIZE]) for n in range(0, len(rows), BLOCK_SIZE)]
    return render_page(rows, blocks, public)


def icon_png(size):
    """Pixel render the existing reel mark for browsers requiring PNG app icons."""
    def chunk(name, b):
        return struct.pack(">I", len(b)) + name + b + struct.pack(">I", zlib.crc32(name + b))
    buf = bytearray()
    holes = ((31, 16), (45, 26), (40, 43), (22, 43), (17, 26))
    for yy in range(size):
        buf.append(0)
        for xx in range(size):
            x, y = (xx + .5) * 72 / size - 3, (yy + .5) * 72 / size - 3
            d = (x - 31) ** 2 + (y - 31) ** 2
            is_reel = d < 25**2 or (31 < x < 61 and 51 <= y < 56)
            if any((x - i)**2 + (y - j)**2 < 5.5**2 for i, j in holes):
                is_reel = False
            buf.extend((192, 56, 39) if d < 4**2 else (32, 35, 33) if is_reel else (248, 246, 240))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">2I5B", size, size, 8, 2, 0, 0, 0)) +
            chunk(b"IDAT", zlib.compress(bytes(buf))) + chunk(b"IEND", b""))


def site_files(rows, public):
    """Make a closed, reproducible asset set. No direct copies from the archive."""
    files = {}
    def put(payload):
        data = base64.b64decode(encode_block(payload))
        name = "data/" + hashlib.sha256(data).hexdigest()[:24] + ".bin"
        files[name] = data
        return name
    blocks = [put(rows[n:n + BLOCK_SIZE]) for n in range(0, len(rows), BLOCK_SIZE)]
    extra_records = []
    for r in rows:
        item = {k: r[k] for k in EXTRA_KEYS if k in r}
        patch = r.get("recovery", {}).get("synopsis", {})
        if patch.get("method") == "alternative":
            item["originalExcerpt"] = patch["original"]
        extra_records.append(item)
    extra = put(extra_records)
    atlas = prepare_atlas(rows, True)
    # The descriptions of connections are used only by the film reader.
    # Load the appropriate section alongside the record on the first visit.
    groups = [{} for _ in atlas[0]["groups"]]
    for key, facts in atlas[0].pop("connections").items():
        groups[atlas[0]["points"][key][0]][key] = facts
    atlas[0]["connectionFiles"] = [put(group) for group in groups]
    files["index.html"] = render_page(rows, blocks, public, extra, atlas)
    files.update(atlas[2])
    repository = json.loads((SRC / "config.json").read_text(encoding="utf-8"))["repository"]
    files["privacy.html"] = render((SRC / "privacy.html").read_text(encoding="utf-8"),
                                   {"REPOSITORY": html.escape(repository, quote=True)}).encode()
    files[".nojekyll"] = b""
    icons = []
    for size in (192, 512):
        name = f"icon-{size}.png"
        icons.append(dict(src=name, sizes=f"{size}x{size}", type="image/png"))
        files[name] = icon_png(size)
    manifest = dict(name="Кино СССР · Фильмотека", short_name="Кино СССР", lang="ru", start_url="./",
                    scope="./", display="standalone", icons=icons, theme_color="#f8f6f0", background_color="#f8f6f0")
    files["manifest.webmanifest"] = compact(manifest).encode()
    worker = (SRC / "worker.js").read_text(encoding="utf-8")
    digest = hashlib.sha256(worker.encode())
    for content in files.values():
        digest.update(content)
    required = [key for key in files if key not in atlas[2] or key in atlas[3]]
    files["sw.js"] = render(worker, {"VERSION": digest.hexdigest()[:20], "ASSETS": compact(required)}).encode()
    return files


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as fp:
        tmp = Path(fp.name)
        fp.write(data)
    try:
        os.chmod(tmp, 0o644)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def build_site(rows, public, out):
    out = out.resolve()
    if out in (DATA, SRC, ROOT) or any(p in out.parents for p in (DATA, SRC)):
        raise ValueError("Choose a separate output directory.")
    files = site_files(rows, public)
    if out.exists():
        # Do not publish unexpected leftovers or mix editions on incremental builds.
        leftovers = [p for p in out.rglob("*") if p.is_file() and p.relative_to(out).as_posix() not in files]
        stale = [p for p in leftovers if re.fullmatch(r"(?:data/[0-9a-f]{24}\.bin|pictures/[0-9a-f]{24}\.webp)", p.relative_to(out).as_posix())]
        if len(stale) != len(leftovers) or any(p.is_symlink() for p in out.rglob("*")):
            raise ValueError("Unknown files in the output. Use a clean directory.")
        for p in stale:
            p.unlink()
    for name, data in files.items():
        write(out / name, data)
    print(f"{len(rows):,} films, {len(files)} static assets, {sum(map(len, files.values())):,} bytes in {out}")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--output", type=Path, help="Self-contained HTML path")
    p.add_argument("--data-dir", type=Path, default=DATA, help="Personal edition input directory")
    edition = p.add_mutually_exclusive_group()
    edition.add_argument("--public", action="store_true", help="Only the open snapshot")
    edition.add_argument("--expanded", action="store_true", help="Open snapshot plus the supplementary index")
    p.add_argument("--site", type=Path, help="Build an installable site in this directory")
    p.add_argument("--pack", type=Path, help="Optional local catalogue for loading privately on another device")
    args = p.parse_args()
    public = args.public or args.expanded
    if public and args.data_dir != DATA:
        p.error("Published editions only use checked-in snapshots")
    rows = read_expanded() if args.expanded else read_public() if args.public else load_rows(args.data_dir)
    if args.site:
        build_site(rows, public, args.site)
    if args.pack:
        if args.pack.suffix != ".kino":
            p.error("Use a .kino filename")
        write(args.pack, gzip.compress(compact(rows).encode(), compresslevel=5, mtime=0))
    if args.output or not args.site and not args.pack:
        name = "expanded.html" if args.expanded else "open.html"
        out = (args.output or (ROOT / "build" / name if public else OUTPUT)).resolve()
        if out.suffix.lower() not in {".htm", ".html"} or out.is_relative_to(SRC):
            p.error("Use an HTML file outside src/ as the output")
        page = build_html(rows, public)
        write(out, page)
        print(f"{len(rows):,} records. {out} ({len(page):,} bytes)")


if __name__ == "__main__":
    main()
