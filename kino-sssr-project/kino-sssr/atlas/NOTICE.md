# Карта и иллюстрации

В основе карты лежат две предоставленные автором проекта подборки. Из **Afterlight · Illustrated** взяты координаты 16 723 фильмов, 18 разделов с рисунками, связи между фильмами и 7 609 иллюстраций. Из **Afterlight Study · Frames** взяты 1 226 кадров. Всего изображения есть у 6 326 фильмов. У нескольких карточек один и тот же файл. Он хранится один раз. Кандидаты остаются в таблице без координат.

Миниатюры опубликованы с разрешения для этой фильмотеки. Права на изображения сохраняются у соответствующих правообладателей. Код проекта распространяется по [0BSD](../../../LICENSE). У изображений собственные условия использования. Для повторной публикации проверьте их у источника. Некоторые афиши и обложки относятся к альманахам или более поздним изданиям.

Под каждой иллюстрацией в карточке указаны источник, ссылка на исходное изображение и, где доступны, сведения о файле, авторе и издании. Среди источников — Википедия, Кино-СССР, Кинопоиск, Soviet Movies, Mults.info, Film.ru, Госфильмофонд, TMDB, Киноглаз, Cine soviético, Мосфильм, Animator.ru, Criterion, FilmAffinity, Filmas.lv и Армянский музей Москвы. Авторы и условия отдельных файлов Википедии указаны на страницах «Сведения о файле». Переход к внешним источникам происходит по действию читателя.

Названия разделов и подписи адаптированы на русский язык. Группы в исходной карте заданы редактором. Расположение точек внутри каждой группы рассчитано отдельно методом t-SNE. Оно учитывает совпадения в титрах, русских описаниях, годах и видах кино, а также связи из исходной подборки. Состав сведений неоднороден. Соседство подсказывает, что посмотреть дальше. Расстояние между разделами условно.

## Snapshot format

The build reads this directory without contacting image providers. The map supplies no movie descriptions. Film text, credits, IDs and source links come from the [open snapshot](../open/NOTICE.md), the [supplementary index](../extended/NOTICE.md) or the local catalogue in use. Section artwork is kept separate from film illustrations.

* `map.json.gz` has the exact group and image references. A point holds a zero-based section index, two coordinates, the nearest IDs, other suggested IDs, secondary sections, total images and frame count, in that order. The three nearest IDs were calculated on the full within-section layout. A narrower edition omits links to missing records.
* `connections` keeps short Russian explanations of the assignments and related films. Each key inside a film's entry is a section code or a related film ID. These are the source map's own terms and credits. The site loads the explanations for one section at a time.
* Each photo entry gives its file key, provider, source page, original image URL, optional file/credit page and optional caption. The frame album comes first in each gallery. Providers are credited separately, even if the same image occurs in multiple records.
* `pictures-*.pack` contains 8,848 distinct original WebP thumbnails, including the 18 section images. Each starts after a four-byte big-endian length. File keys are the first 24 hexadecimal characters of the SHA-256 content digest. The build validates the keys, links, references and file format before emitting any image.
* `tools/import_atlas.py` can recreate the snapshot from the supplied Illustrated HTML and the Frames HTML or Study ZIP. It checks film IDs, years, titles and matching Russian fields against the catalogue. It leaves out essays, video, research files and images available only through online requests.
* The Cyrillic Lora font is distributed under the [SIL Open Font License 1.1](../src/vendor/LORA-LICENSE.txt).
