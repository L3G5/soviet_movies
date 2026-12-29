"""Recover archived excerpts without altering source evidence.

Optional dependencies for this offline editorial step:
uv run --no-project --with mwparserfromhell --with beautifulsoup4 python tools/recover.py
The normal HTML build needs only the standard library.
"""
from collections import Counter, defaultdict
from difflib import SequenceMatcher
import gzip
from html import unescape
import json
from pathlib import Path
import re

from bs4 import BeautifulSoup
import mwparserfromhell as wiki

from build import DATA, ROOT, compact
from wiki_revisions import CACHE, URL, FIELDS, shortened
from recovery_sources import EXTRACTS, targets

BUILD = ROOT / "build"
CITATION = re.compile(r"<(ref|gallery|references|math|score|poem|timeline|source|syntaxhighlight)\b[^>]*?/>"
                      r"|<(ref|gallery|references|math|score|poem|timeline|source|syntaxhighlight)\b[^>]*>.*?</\2\s*>"
                      r"|<!--.*?-->", re.I | re.S)
HEADING = re.compile(r"^==([^=].*?[^=])==[ \t]*$", re.M)
PLOT = re.compile(r"сюжет|содержани[ея]|аннотаци[яи]|описание фильма|фабула|синопсис", re.I)


def clean(s):
    s = unescape(s).replace("\u00ad", "").replace("\u200b", "")
    return re.sub(r"\s+([,.!?;:])", r"\1", " ".join(s.split())).strip()


def normal(s):
    return re.sub(r"[\W_]", "", (s or "").casefold().replace("ё", "е"))


def from_wiki(raw):
    """Extract prose only. Never evaluate links, templates or scraped HTML."""
    raw = CITATION.sub("", raw)
    raw = re.sub(r"(?ms)^\s*\{\|.*?^\s*\|\}.*?$", "", raw)
    raw = re.sub(r"(?m)^=+(.*?)=+\s*$", r"\n\1\n", raw)
    raw = re.sub(r"(?i)<br\s*?/?>", "\n", raw)
    doc = wiki.parse(raw)
    for link in doc.filter_wikilinks(recursive=False):
        if re.match(r"^\s*(?:файл|категория|изображение|file|image|category):", str(link.title), re.I):
            doc.remove(link)
    for template in doc.filter_templates(recursive=False):
        name = str(template.name).strip().lower()
        replacement = ""
        if name.startswith("lang-") or name in {"nobr", "nowrap", "в кино", "год в кино", "год в театре",
                                                 "опечатка", "комментарий", "comment", "s", "цитата",
                                                 "нп", "нп3", "iw", "число", "выделение"}:
            if template.has(1):
                replacement = str(template.get(1).value)
        elif name in {"lang", "язык"} and template.has(2):
            replacement = str(template.get(2).value)
        elif name in {"nbsp", "·", "sp"}:
            replacement = " "
        doc.replace(template, replacement)
    text = doc.strip_code(normalize=True, collapse=True, keep_template_params=False)
    lines = []
    for line in text.splitlines():
        line = clean(line).lstrip("*#;: ")
        if not line or re.match(r"^(Категория:|Файл:|https?://|thumb\||[a-z]{2}:)", line, re.I):
            continue
        if re.search(r"(\[\[|\{\{|</?(?:ref|table|div|span|gallery)\b|[^\s]\|(?:мини|thumb|upright))", line, re.I):
            continue
        if line:
            lines.append(line)
    return "\n\n".join(lines)


def revision(url):
    match = URL.fullmatch(url)
    if not match:
        return {}
    path = CACHE / (match[1] + ".json.gz")
    if not path.exists():
        return {}
    with gzip.open(path, "rt", encoding="utf-8") as f:
        obj = json.load(f)
    if obj["id"] != int(match[1]):
        raise ValueError("Revision cache mismatch")
    # Comments may span what looks like a complete section heading.
    raw = re.sub(r"<!--.*?-->", "", obj["content"], flags=re.S)
    parts = HEADING.split(raw)
    result = {"intro": from_wiki(parts[0])}
    for title, content in zip(parts[1::2], parts[2::2]):
        if PLOT.search(title) and not re.search("съём|различ|отлич|анализ|критик|сравнен", title, re.I):
            plot = from_wiki(content)
            if plot:
                result["synopsis"] = plot
                break
    if not result.get("synopsis") or any("=== Сюжет ===" in s for s in parts):
        stories = re.findall(r"(?ms)^===\s*Сюжет\s*===\s*$(.*?)(?=^==|\Z)", raw)
        if stories:
            result["synopsis"] = "\n\n".join(from_wiki(story) for story in stories)
    return result


def extracts(name):
    path = EXTRACTS / name
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def cached(i):
    for info in sorted((ROOT / "cache" / str(i)).glob("*.json")):
        meta = json.loads(info.read_text(encoding="utf-8"))
        s = meta["source"]
        if s not in {"sov", "kg", "an", "gf"}:
            continue
        raw = gzip.decompress((info.parent / meta["body"]).read_bytes())
        text = raw.decode("cp1251" if b"windows-1251" in raw[:1000].lower() else "utf-8", "replace")
        soup = BeautifulSoup(text, "html.parser")
        selector = {"sov": "div.columns1 p", "kg": ".centre h6", "an": ".FilmComments", "gf": "p"}[s]
        for node in soup.select(selector):
            for br in node.select("br"):
                br.replace_with(" ")
            value = clean(node.get_text(" ", strip=True))
            if len(value) > 24:
                yield s, meta["url"], value, meta["fetched_utc"][:10]


def continues(original, text):
    a = normal(original)
    b = normal(text)
    if len(b) <= len(a) or len(a) < 14:
        return False
    if b.startswith(a) or (len(a) > 40 and a in b[:len(a) + 130]):
        return True
    # Normalized text may lose an inline link or an inflected name.
    return (len(a) >= 70 and b.startswith(a[:16]) and
            SequenceMatcher(None, a, b[:len(a)], autojunk=False).ratio() > .95)


def examined_revisions():
    wp = {}
    for path in sorted(CACHE.glob("*.json.gz")):
        rid = path.name.split(".")[0]
        url = f"https://ru.wikipedia.org/w/index.php?oldid={rid}"
        wp[url] = revision(url)
    return wp


def recover():
    BUILD.mkdir(exist_ok=True)
    wp = examined_revisions()
    (BUILD / "wiki-text.json").write_text(compact(wp), encoding="utf-8")
    kp = extracts("kp.json")
    tm = extracts("tm.json")
    data = {r["id"]: r for r in targets()}
    claims = defaultdict(list)
    for i, src in map(json.loads, (DATA / "evidence.jsonl").open(encoding="utf-8")):
        if i in data and src.get("synopsis"):
            claims[i].append((src["s"], src["url"], src["synopsis"], ""))
    stats, details, output, leftovers = Counter(), defaultdict(Counter), [], []
    for i, r in data.items():
        src = {a["s"]: a["url"] for a in r["sources"]}
        proof = list(cached(i))
        kpdata = kp.get(str(r.get("kp")), {})
        tmdata = tm.get(str(r.get("tmdb")), {})
        for key in FIELDS:
            excerpt = r.get(key)
            if not shortened(excerpt):
                continue
            source = r[key + "_source"]
            page = src.get(source)
            candidates = []
            if key == "synopsis":
                candidates += proof
                candidates += claims[i]
            if key in ("synopsis", "intro") and src.get("wp"):
                text = wp.get(src["wp"], {}).get(key)
                if text:
                    candidates.insert(0, ("wp", src["wp"], text, ""))
            if key in ("synopsis", "announcement") and kpdata:
                s = "edge" if "edge" in src and "kp" not in src else "kp"
                description = kpdata.get("description" if key == "synopsis" else "shortDescription")
                if description and src.get(s):
                    candidates.insert(0, (s, src[s], clean(description), ""))
            if key == "synopsis_en" and tmdata.get("overview") and src.get("tm") and r.get("tmdb_type") != "tv":
                candidates.append(("tm", src["tm"], clean(tmdata["overview"]), ""))
            choices = []
            for s, url, text, captured in candidates:
                if not text or not url or len(text) > 65000 or "�" in text:
                    continue
                same = s == source and page == url
                is_revision = s == "wp" and wp.get(url, {}).get(key) == text
                complete = not shortened(text)
                # A different source is a labelled alternative only. Match
                # the stored identifier plus the title and year independently.
                known = (s, url, text, captured) in claims[i]
                kp_match = (s in {"kp", "edge"} and url == src.get(s)
                            and kpdata.get("name") == r["title"] and kpdata.get("year") == r["year"]
                            and text == clean(kpdata.get("description") or ""))
                # Only the same recorded revision, a verified prefix or an
                # explicitly labelled separate summary can enter the overlay.
                if continues(excerpt, text) and (complete or is_revision or captured):
                    kind = "revision" if same and is_revision else "continuation"
                    rank = 10 if same else 8
                elif same and is_revision and len(text) > len(excerpt) and len(normal(text)) > 80:
                    a, b = normal(excerpt), normal(text)
                    if a[:32] not in b and SequenceMatcher(None, a, b[:len(a)+50], autojunk=False).ratio() < .65:
                        continue
                    kind, rank = "revision", 9
                elif same and (is_revision or captured or s in {"kp", "tm"}) and normal(text) == normal(excerpt):
                    kind, rank = "as_published", 7
                elif (key == "synopsis" and complete and s != source and len(text) > 35
                      and text.rstrip('»")').endswith((".", "!", "?")) and not captured
                      and text != r.get("announcement") and len(text) <= 12000
                      and (known or is_revision or kp_match)):
                    # Independent evidence already associated with the same film.
                    kind, rank = "alternative", 3 if len(text) >= 100 else 2
                else:
                    continue
                update = dict(id=i, field=key, source=s, url=url, method=kind, original=excerpt, text=text)
                if captured:
                    update["captured"] = captured
                choices.append((rank, complete, len(text), update))
            chosen = max(choices, key=lambda x: x[:3])[-1] if choices else None
            how = chosen["method"] if chosen else "excerpt"
            stats[how] += 1
            details[f"{key}/{source}"][how] += 1
            if chosen:
                output.append(chosen)
            if how in ("alternative", "excerpt"):
                leftovers.append(dict(id=i, title=r["title"], field=key, status=how, source=source, url=page))
    longer = added = 0
    for filename in ("kino-sssr.jsonl", "review.jsonl"):
        with (DATA / filename).open(encoding="utf-8") as source:
            for r in map(json.loads, source):
                urls = {a["s"]: a["url"] for a in r["sources"]}
                page = urls.get("wp")
                text = wp.get(page, {}).get("synopsis", "")
                excerpt = r.get("synopsis", "")
                if not excerpt and 80 <= len(text) <= 65000:
                    output.append(dict(id=r["id"], field="synopsis", source="wp", url=page,
                                       method="additional_plot", original=r.get("synopsis"), text=text))
                    added += 1
                    continue
                if not excerpt or shortened(excerpt) or len(text) < len(excerpt) + 50:
                    continue
                if r.get("synopsis_source") == "wp" and continues(excerpt, text):
                    output.append(dict(id=r["id"], field="synopsis", source="wp", url=page,
                                       method="full_plot", original=excerpt, text=text))
                    longer += 1
    print("Additional plots from exact revisions", added)
    print("Longer versions for sentence-ending summaries", longer)
    dst = DATA / "restorations.jsonl"
    tmp = dst.with_suffix(".tmp")
    tmp.write_text("".join(compact(r) + "\n" for r in output), encoding="utf-8")
    tmp.replace(dst)
    (BUILD / "review-descriptions.jsonl").write_text("".join(compact(r) + "\n" for r in leftovers), encoding="utf-8")
    report = dict(total=sum(stats.values()), status=stats, by_field=details, longer=longer, added=added)
    (BUILD / "recovery-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(stats)
    for k, v in sorted(details.items()):
        print(k, v)


if __name__ == "__main__":
    recover()
