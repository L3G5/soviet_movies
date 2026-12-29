# Supplementary film index

The [open catalogue](../open/NOTICE.md) contains 8,734 records with dates from Wikidata and Russian Wikipedia. The [index](additions.jsonl.gz) adds 7,989 films and 6,157 candidates. A single ID always denotes the same record. The index omits all IDs in the open snapshot, so combining the two files produces 22,880 distinct cards.

The original catalogue has 7,904 films without a corresponding claim in those two open sources. A further 80 lack a year there and 5 have only out-of-range years. The additional index uses other references to supply catalogue years. Its dates, credits and classifications can disagree with the sources. Candidates may be duplicates, documentary material, newsreels, or works with an uncertain country or production date. They have an explicit review status and a reason.

## Attribution

Each line in the gzip file is one UTF-8 JSON object. The `sources` list links to the references used for that entry. Their labels and project links are in the [source directory](../src/catalog.json) and in the app under **Источники и методика**. The film cards also link directly to the corresponding entries.

Sources include Госфильмофонд, Мосфильм, Кинопоиск, Кино-СССР, Animator.ru and other animation filmographies, Советское кино, Kinoglaz, Cine Soviético, the printed *Советские художественные фильмы* catalogues, А. В. Фёдоров’s film statistics, Wikidata, Russian Wikipedia and TMDB. TMDB references come from a [dataset distributed by asaniczka](https://www.kaggle.com/datasets/asaniczka/tmdb-movies-dataset-2023-930k-movies). This project is independent of TMDB. Wikimedia material is credited under the [open data notice](../open/NOTICE.md).

The index is a bibliographic finding aid. Credits and descriptive categories are selected facts. Catalogue identifiers, review flags, and the mapping of records across sources come from this project. The [exporter](../tools/expanded_catalog.py) limits fields and source links. Where the original merge used supplementary IMDb data, it reselects credits from independent source records. It excludes IMDb records, third-party plots, editorial reviews, ratings, vote counts, images, videos, user records and the underlying research archive. All plot text in the hosted application comes from the open snapshot or from changes made in the user's browser.

The [0BSD licence](../../../LICENSE) covers application code. The open snapshot has [separate terms](../open/NOTICE.md). The supplementary index carries no blanket open-data licence for the referenced sources. Their owners retain their rights. Check the relevant source terms before reusing their material.
