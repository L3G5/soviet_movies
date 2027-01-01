"""Validate and package the film map from the project snapshot."""
from functools import lru_cache
from hashlib import sha256
import base64
import gzip
import json
import math
from pathlib import Path
import re
import struct
from urllib.parse import urlsplit

ATLAS = Path(__file__).resolve().parents[1] / "atlas"
PAGE_SIZE = 32


def require(value, error):
    if not value:
        raise ValueError(error)


def photo_key(data):
    require(len(data) > 20 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
            and int.from_bytes(data[4:8], "little")+8 == len(data), "Invalid WebP thumbnail")
    return sha256(data).hexdigest()[:24]


def validate(meta, images):
    require(meta.keys() == {"groups", "points", "photos", "connections"}, "Unexpected atlas fields")
    groups, points, photos = (meta[k] for k in ("groups", "points", "photos"))
    keys = {g["key"] for g in groups}
    used = set()
    require(len(keys) == len(groups) == 18, "Missing group")
    for n, g in enumerate(groups):
        require(g.keys() == {"key", "name", "title", "x", "y", "angle", "color", "featured", "related", "art"}
                and re.fullmatch(r"[a-z]+", g["key"]) and re.fullmatch("#[a-f0-9]{6}", g["color"])
                and 0 < g["x"] < 1 and 0 < g["y"] < 1 and math.isfinite(g["angle"])
                and set(g["related"]) <= keys, "Invalid map group")
        require(all(points.get(str(i), [-1])[0] == n for i in g["featured"]), "Unexpected featured film")
        used.add(g["art"])
    require(photos.keys() <= points.keys(), "Unmapped illustration")
    require(meta["connections"].keys() == points.keys(), "Incomplete map links")
    for key, (group, x, y, near, also, secondary, total, frames) in points.items():
        require(str(int(key)) == key and 0 < int(key) < 2**53 and group in range(18)
                and math.hypot(x, y) <= 1.01 and set(secondary) <= set(range(18)), f"Invalid position {key}")
        require(len(set(near)) == len(near) == 3
                and all(str(i) != key and points.get(str(i), [-1])[0] == group for i in near),
                f"Invalid neighbours {key}")
        require(all(str(i) in points and str(i) != key for i in also), f"Invalid related ID {key}")
        targets = {str(i) for i in also} | {groups[i]["key"] for i in [group, *secondary]}
        for target, facts in meta["connections"][key].items():
            require(target in targets and isinstance(facts, list) and 0 < len(facts) <= 12 and
                    all(isinstance(s, str) and len(s) < 120 and " · " in s and
                        not any(c in s for c in ("\n", "<", ">", "://")) for s in facts),
                    f"Invalid map connection {key} to {target}")
        require(0 <= frames <= total == len(photos.get(key, [])), f"Gallery size mismatch {key}")
        for digest, name, page, link, credit, note in photos.get(key, []):
            require(name and page and link and all(isinstance(t, str) for t in (name, page, link, credit, note)),
                    "Incomplete thumbnail attribution")
            for url in filter(None, [page, link, credit]):
                parts = urlsplit(url)
                require(parts.scheme == "https" and parts.hostname and not parts.username
                        and not parts.password, f"Unexpected image reference at {key}")
            used.add(digest)
    require(used == images.keys(), "Missing or unused atlas file")
    for key, data in images.items():
        require(key == photo_key(data), "Incorrect image content")


@lru_cache(maxsize=1)
def snapshot():
    meta = json.loads(gzip.decompress((ATLAS / "map.json.gz").read_bytes()))
    images = {}
    for part in sorted(ATLAS.glob("pictures-*.pack")):
        with part.open("rb") as f:
            while size := f.read(4):
                length, = struct.unpack(">I", size)
                require(0 < length < 1024 * 1024, "Thumbnail size out of range")
                data = f.read(length)
                key = photo_key(data)
                require(key not in images, "Duplicate image in atlas")
                images[key] = data
    validate(meta, images)
    return meta, images


def prepare(rows, hosted):
    """Keep IDs within the chosen edition, preserving the stored coordinates."""
    atlas, pictures = snapshot()
    ids = {str(r["id"]) for r in rows if r["scope"] != "review"}
    visible = ids & atlas["points"].keys()
    files, preload, indices = {}, set(), {}

    def media(key, warm=False):
        if hosted:
            path = f"pictures/{key}.webp"
            files[path] = pictures[key]
            if warm:
                preload.add(path)
            return key
        return indices.setdefault(key, len(indices))

    groups, highlights = [], {3116}
    for group in atlas["groups"]:
        featured = [i for i in group["featured"] if str(i) in visible]
        highlights.update(featured)
        groups.append(dict(group, featured=featured, art=media(group["art"], True)))
    points, photos, connections = {}, {}, {}
    for i, values in atlas["points"].items():
        if i not in visible:
            continue
        g, x, y, near, also, others, total, frames = values
        points[i] = [g, x, y, [n for n in near if str(n) in visible],
                     [n for n in also if str(n) in visible], others, total, frames]
        connections[i] = {k: v for k, v in atlas["connections"][i].items()
                          if not k.isdigit() or k in visible}
        if total:
            photos[i] = [[media(key, int(i) in highlights and j == 0), *fields]
                         for j, (key, *fields) in enumerate(atlas["photos"][i])]
    # Small, inert script elements keep 90 MB of base64 out of the JS parser.
    blobs = []
    if not hosted:
        keys = list(indices)
        for n in range(0, len(keys), PAGE_SIZE):
            block = ",".join(base64.b64encode(pictures[k]).decode("ascii") for k in keys[n:n+PAGE_SIZE])
            blobs.append(f'<script type="application/octet-stream" id="thumb-{n//PAGE_SIZE}">{block}</script>')
    meta = dict(groups=groups, points=points, photos=photos, connections=connections, pageSize=PAGE_SIZE)
    return meta, "\n".join(blobs), files, preload
