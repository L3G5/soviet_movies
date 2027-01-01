"""Extract the supplied Afterlight map and credited WebP thumbnails only.

Run on the source owner's machine. No source JS is run and no web request is
made. Normal builds only read the resulting atlas/ snapshot.
"""
import argparse
import base64
from collections import Counter
import gzip
import json
from pathlib import Path
import re
import struct
import zipfile

from atlas_data import ATLAS, photo_key, validate
from expanded_catalog import read_expanded


# A descriptive Russian label for each map group, followed by its original
# chapter title in Russian. These keys are independent of translated labels.
LABELS = {
    "light": ("Лирическое кино", "Оставшийся свет"),
    "cut": ("Монтаж и революция", "Собирается толпа"),
    "work": ("Труд и изобретения", "Рабочий день"),
    "history": ("История в лицах", "Биография и власть"),
    "music": ("Музыка и танец", "Поют все"),
    "war": ("Война и её эхо", "Пустой стул"),
    "earth": ("Земля и память", "Пригоршня земли"),
    "young": ("У школьных ворот", "Дети и взрослые"),
    "comic": ("Комедия и сатира", "Маленькая неполадка"),
    "home": ("Любовь и быт", "Комната на двоих"),
    "clue": ("Детектив", "Под наблюдением"),
    "quest": ("Приключения", "За последней остановкой"),
    "stage": ("Театр и экран", "За огнями рампы"),
    "beyond": ("Фантастика", "Иные миры"),
    "tale": ("Сказки и притчи", "В тридевятом лесу"),
    "toy": ("Куклы и объекты", "Жизнь вещей"),
    "line": ("Рисованное кино", "Непокорная линия"),
    "fault": ("Время перемен", "Тонкие трещины"),
}
CREDITS = {
    "1978 in the catalogue and 1986 in the article. The director and title agree.":
        "В каталоге указан 1978 год, в статье 1986. Режиссёр и название совпадают.",
    "A montage of stills from the 1974 anthology Ömrün səhifələri, which includes this short.":
        "Кадры из киноальманаха «Ömrün səhifələri» (1974), в который входит эта короткометражка.",
    "A still from Part II, with Ivan seating Vladimir on the throne.":
        "Кадр из второй части. Иван сажает Владимира на трон.",
    "Artwork for the 1975 anthology Любовь, велика сила твоя, which includes this short.":
        "Оформление киноальманаха «Любовь, велика сила твоя» (1975), в который входит этот фильм.",
    "Cover of DVD volume 4, which includes this episode.": "Обложка четвёртого DVD с этой серией.",
    "Cover of the 2009 Krupny Plan DVD.": "Обложка DVD «Крупный план», 2009.",
    "DVD cover for the 1982 recording of the Theatre of Satire production.":
        "Обложка DVD с записью спектакля Театра сатиры 1982 года.",
    "DVD cover.": "Обложка DVD.",
    "Export poster by Yu. M. Raksha, 1977": "Экспортный плакат. Ю. М. Ракша, 1977.",
    "Export poster for July Rain.": "Экспортный плакат «Июльского дождя».",
    "From the Armenian Museum of Moscow’s film programme, 22 July 2017.":
        "Из кинопрограммы Армянского музея Москвы, 22 июля 2017 года.",
    "Home video cover.": "Обложка видеоиздания.",
    "Polish poster for Sixteenth Spring.": "Польская афиша «Шестнадцатой весны».",
    "Poster by A. M. Zelensky, 1936": "Плакат. А. М. Зеленский, 1936.",
    "Poster by A. N. Yevseyev and P. D. Zolotarevsky, Reklamfilm, 1974":
        "Плакат. А. Н. Евсеев и П. Д. Золотаревский, «Рекламфильм», 1974.",
    "Poster by Alexander Brusilov, Reklamfilm, 1977": "Плакат. Александр Брусилов, «Рекламфильм», 1977.",
    "Poster by Alexander Makhov": "Плакат. Александр Махов.",
    "Poster by B. A. Zelensky": "Плакат. Б. А. Зеленский.",
    "Poster by B. A. Zelensky, 1947": "Плакат. Б. А. Зеленский, 1947.",
    "Poster by Naum Lisogorsky": "Плакат. Наум Лисогорский.",
    "Poster by O. A. Vasilyev, 1987": "Плакат. О. А. Васильев, 1987.",
    "Poster by O. Vasilyev": "Плакат. О. Васильев.",
    "Poster by S. Ivashchuk, 1989": "Плакат. С. Иващук, 1989.",
    "Poster by Vasily Ostrovsky, Reklamfilm, 1965": "Плакат. Василий Островский, «Рекламфильм», 1965.",
    "Poster by Yu. I. Pimenov, 1935": "Плакат. Ю. И. Пименов, 1935.",
    "Poster for Sisters, the first film of the 1957–59 trilogy.":
        "Плакат фильма «Сёстры», первой части трилогии 1957–1959 годов.",
    "Poster for the 1961 anthology of comedy shorts.": "Плакат сборника коротких комедий 1961 года.",
    "Title card from the anthology Боевой киносборник № 3, which includes this short.":
        "Заставка альманаха «Боевой киносборник № 3», в который входит этот фильм.",
    "Videocassette cover.": "Обложка видеокассеты.",
    "The source lists the film under its release title, I Am Twenty.":
        "В источнике указано прокатное название «Мне двадцать лет».",
    "": "",
}


# Only short, typed Russian facts and terms used to explain the original
# assignments. Freeform editorial copy is not part of the snapshot.
FACTS = {
    "Director": "Режиссёр", "Writer": "Сценарий", "Camera": "Оператор",
    "Studio": "Студия", "Cast": "В ролях", "Genre": "Жанр", "Composer": "Музыка",
    "Animation": "Анимация", "Voice cast": "Озвучивание", "Art direction": "Художник-постановщик",
    "Title": "Слова в названии", "Titles": "Слова в названиях", "Language": "Язык",
    "Medium": "Техника", "Editing": "Монтаж", "Artist": "Художник",
    "Story": "Слова из описания", "Synopses": "Общие слова в описаниях",
}


def russian_facts(reasons):
    facts = []
    for reason in reasons:
        kind, _, value = reason.partition(" · ")
        if kind in FACTS and re.search("[А-Яа-яЁё]", value):
            facts.append(FACTS[kind] + " · " + value)
    return list(dict.fromkeys(facts))


def load_album(path):
    if path.suffix.lower() == ".zip":
        with zipfile.ZipFile(path) as archive:
            html = archive.read("Afterlight-Study/Afterlight-Frames.html")
    else:
        html = path.read_bytes()
    return json.loads(re.search(rb'<script type="application/json" id="frame-album">([^<]+)</script>', html)[1])


def extract(path, study):
    source = path.read_bytes()
    tags = {name.decode(): data for name, data in re.findall(
        rb'<script type="application/octet-stream" id="([^"]+)">([^<]+)</script>', source)}

    def data(key):
        return json.loads(gzip.decompress(base64.b64decode(tags[key], validate=True)))

    pictures = {}

    def register(encoded):
        image = base64.b64decode(encoded, validate=True)
        key = photo_key(image)
        if pictures.setdefault(key, image) != image:
            raise ValueError("Conflicting picture digest")
        return key

    chapters = data("essays")["chapters"]
    groups = []
    for chapter in chapters:
        k = chapter["k"]
        label, title = LABELS[k]
        groups.append(dict(key=k, name=label, title=title, color=chapter["color"],
                           x=chapter["x"], y=chapter["y"], angle=chapter["angle"],
                           featured=chapter["featured"], related=[link[0] for link in chapter["related"]],
                           art=register(tags["art"+k+"sm"])))
    numbers = {g["key"]: i for i, g in enumerate(groups)}
    output = {"groups": groups, "points": {}, "photos": {}, "connections": {}}
    reference = {r["id"]: r for r in read_expanded()}
    records = data("catalog")
    if {r[0] for r in records} != reference.keys():
        raise ValueError("Unexpected catalogue IDs")
    layout, album = data("photoData"), load_album(study)
    plates = [image for i in range((layout["stats"]["assets"]+31)//32)
              for image in tags[f"plates{i}"].split(b",")]
    for offset in range(0, len(records), 200):
        batch = data(f"d{offset//200}")
        for row, details in zip(records[offset:offset+200], batch, strict=True):
            i, title, year, group = row[:4]
            ref, key = reference[i], str(i)
            if (ref["title"], ref["year"]) != (title, year):
                raise ValueError(f"Unexpected title/year at {i}")
            for field in ("intro", "synopsis", "settings", "locations", "technique", "preservation"):
                if field in details and details[field] != ref.get(field):
                    raise ValueError(f"Check the Russian text for {i} ({field})")
            if ref["scope"] == "review":
                continue
            relations = {group: russian_facts(details.get("why", []))}
            relations.update({name: russian_facts(facts) for name, facts in details.get("secondary", [])})
            relations.update({str(other): russian_facts(facts) for other, _, facts in details["near"][:4]})
            output["connections"][key] = {k: v for k, v in relations.items() if v}
            shots = []
            if key in album:
                item = album[key]
                if (item["id"], item["ru"], item["year"], item["k"]) != (i, title, year, group):
                    raise ValueError(f"Frame album mismatch at {i}")
                for image in item["images"]:
                    shots.append([register(image["img"]), image["provider"], image["ref"], image["url"],
                                  "", CREDITS[image.get("note", "")]])
            frames = len(shots)
            for provider, page, link, credit, n, _, _, note in layout["records"].get(key, []):
                if n >= 0:
                    shots.append([register(plates[n]), provider, page, link, credit, CREDITS[note]])
            if shots:
                output["photos"][key] = shots
            # Coordinates and nearest IDs refer to the original, unfiltered group.
            output["points"][key] = [
                numbers[group], *layout["positions"][key], layout["closest"][key],
                [link[0] for link in details["near"][:4]], [numbers[k] for k in row[16]],
                len(shots), frames,
            ]
    if set(album) - output["points"].keys():
        raise ValueError("Unmatched frame set")
    validate(output, pictures)
    return output, pictures


def write_snapshot(dest, meta, images):
    dest.mkdir(exist_ok=True, parents=True)
    payload = json.dumps(meta, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    compressed = gzip.compress(payload, compresslevel=8, mtime=0)
    (dest / "map.json.gz").write_bytes(compressed[:9]+b"\x03"+compressed[10:])
    # Length-prefixed files keep the repository small. The website serves the
    # original thumbnails independently so a hover fetches just one picture.
    for n in range(0, len(images), 1000):
        with (dest / f"pictures-{n//1000:02}.pack").open("wb") as part:
            for image in list(images.values())[n:n+1000]:
                part.write(struct.pack(">I", len(image)))
                part.write(image)
    print(f"{len(meta['points']):,} points, {len(meta['photos']):,} illustrated films, "
          f"{len(images):,} distinct WebP files including section artwork.")
    print(Counter(p[1] for gallery in meta["photos"].values() for p in gallery))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("illustrated", type=Path)
    parser.add_argument("study", type=Path, help="Afterlight-Frames.html or Afterlight-Study.zip")
    args = parser.parse_args()
    write_snapshot(ATLAS, *extract(args.illustrated, args.study))
