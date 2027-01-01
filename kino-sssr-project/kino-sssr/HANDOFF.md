# Maintenance guide

The site is a static application. Python assembles browser-ready assets and has no role in requests at runtime. Run commands from this directory. The [build guide](README.md) covers setup and OAuth origins.

## Browser code

| File under `src/` | Responsibility |
|---|---|
| `index.html`, `style.css`, `fonts.css` | Russian controls, responsive table, split and reading views, themes, local fonts |
| `catalogues.js` | Public catalogue selection, candidate visibility and local pack activation |
| `app.js` | Bootstrap, core and extended indexes, lazy card decoding, local persistence |
| `search.js`, `filters.js` | Matching, ranking, normalized selectors, date bounds and year histogram |
| `results.js`, `details.js` | Table layouts, selection, film view, writing, corrections, comparison, filmography |
| `collection.js` | Folders, presets, diary, URL fragments, downloads and backup import |
| `library.js`, `drive.js`, `settings.js` | Record format, merge rules, Drive API, account consent and resolution UI |
| `illustrations.js` | Shared image keys, credit links, film galleries and related films |
| `atlas.js`, `atlas_canvas.js`, `atlas.css` | Map routes, catalogue integration, projected points, timeline, previews and gestures |
| `atlas_window.js` | Movable reader, session tabs, scroll restoration and bulk folder actions |
| `events.js` | Input, keyboard, drag and resize handling, startup |
| `worker.js`, `privacy.html` | Cache of this build's static assets and the standalone privacy notice |

`tools/build.py` controls the script order. Templates use double-at placeholders filled exactly once. Keep data out of executable markup. All editions use the same code. A lightweight compressed index starts the first search, a second index adds roles, books and descriptions, and full records are decoded in groups of 200. The single-file build embeds everything. The served version fetches hashed chunks and caches the required same-origin files inside the worker scope. Optional thumbnails with content-addressed filenames are cached on demand.

## Film map

[Map format and credits](atlas/NOTICE.md) describe the checked-in snapshot. `tools/atlas_data.py` validates and narrows it to the edition being built. To refresh from source material you have permission to publish, run `python3 tools/import_atlas.py /path/to/Illustrated.html /path/to/Afterlight-Study.zip`. This is optional and independent of the regular build. Keep archive files and other source material outside the release.

`#map`, `#map/light` and `#map-747` open the overview, a section and a mapped film. The reader and the ordinary card share one `#sheet` and one set of edit controls. Tab changes flush unsaved text before a new card loads. Only tab IDs and the last selected ID go into session storage. The table and map share their query, index and library. A focused section affects the map alone unless the user requests it in the table.

## Library and sync

The local key is `filmoteka-sssr-2026-v3`. Original numeric bookmarks in `filmoteka-sssr-2026-v1` are copied on first run. Each origin and browser profile has its own storage. If localStorage fills, the app uses IndexedDB. Export the library for a portable backup. A personal catalogue loaded from a file uses a separate IndexedDB record.

A movie has independent keys for its last watched date, score, review, note and individual corrections. A null watched date means unwatched. Each folder has an ID separate from its label. Each link between a folder and a film has its own key. Presets and table layouts also have stable IDs. Deleted entries retain a null marker so they stay deleted when an older replica returns.

Every tab generates a random writer ID. A commit increments that writer's counter once, even for a large selection. A replica records the highest observed counter for every writer. During a merge, later edits that observed earlier ones supersede them. Identical independent values coalesce, retaining each concurrent edit ID until a new edit has observed them all. Different concurrent edits to the same field require explicit resolution. A folder deletion racing with an addition is surfaced as a choice. Times appear in the dialog for context. The chosen result becomes an edit that has observed all incoming versions.

The app lists its own named snapshots in `appDataFolder`. A write creates a new snapshot, downloads and compares it, then removes only the previously observed files. If two devices write in parallel, the next exchange merges the remaining snapshots. A failed read or incomplete listing aborts the exchange. Large files use gzip where supported. The implementation limits the raw library to 24 MiB and each upload payload to 4,800,000 bytes. Use JSON backup for larger libraries. The local catalogue is excluded from sync. The access token stays in memory. Auto-sync requires explicit opt-in and an active connection.

## Updating the data

Preserve integer IDs across versions and editions. Never reuse a removed ID for another film. The public snapshot is UTF-8 JSON Lines compressed with gzip. Use `tools/public_catalog.py` for allowed fields and source validation. `tools/build.py --public` depends only on the open snapshot, code and bundled assets. Review any added claims and their licences before updating the snapshot. Keep the links to the authors, original items and exact article revisions.

The Pages workflow uses `--expanded`. This includes the open snapshot and [a separate index](extended/NOTICE.md) from `extended/additions.jsonl.gz`. The two sets must have disjoint IDs. The loader validates the allowed fields, title and year references, source URL families, and candidate labels. The switch limits the search, filters and filmographies to the chosen catalogue while retaining stable block offsets. A local .kino file stays in IndexedDB when an embedded catalogue is active. The personal library and the source file are stored separately.

The optional private research workflow uses `data/kino-sssr.jsonl`, `data/review.jsonl` and `data/evidence.jsonl`. The evidence file contains pairs of an ID and the historical source record. Keep the evidence unchanged when editing the summary. The source SQLite database can stay untouched. Rebuild the derived copy in `build/`. Extend `tools/schema.sql` when adding new projected fields.

The description recovery step is independent of normal builds. Only run it with your private inputs and caches present. It writes a new overlay using the available evidence. It can produce fewer matches if a cache is missing.

1. `python3 tools/wiki_revisions.py --all-plots` reports missing revisions. To download those revisions from Wikimedia, add `--fetch --contact` followed by a public contact URL. The tool requests the stored revision IDs.
2. Optional `tools/recovery_sources.py` inputs include `--kp` with the locally held opex792 consolidated JSONL gzip release and `--tm` with the asaniczka TMDB movies CSV ZIP. It retains a filtered private extract. Only use opt-in page retrieval where the source allows it. The cache tools respect robots directives and rate limits. No page or extract is copied into the public snapshot.
3. Run `uv run --no-project --with mwparserfromhell --with beautifulsoup4 python tools/recover.py`. Inspect `build/recovery-report.json` and `build/review-descriptions.jsonl`. The latter includes both unresolved excerpts and separately attributed alternatives. Verified revisions, matched continuations, alternatives, original punctuation and extra plots are tracked separately. Review any questionable matches manually.
4. The personal build applies a patch only while the original value still matches. For a new open snapshot, `python3 tools/public_catalog.py` joins only Wikidata, Russian Wikipedia and early-list claims with the parsed revision texts. Check the resulting gzip file and review the data notice.
5. After an open snapshot or catalogue ID change, run `python3 tools/expanded_catalog.py` with the research inputs available. This builds the supplementary index from the IDs outside the open set. Review the source facts and counts, update the release assertions and notices for any intentional changes, and run `make check`. Normal builds never require the research inputs.

## Testing

```sh
python3 -m unittest discover -s tests
node --test tests/logic.test.js
python3 tools/build.py --expanded --site build/public --output build/expanded.html
python3 tools/verify.py --expanded --site build/public --html build/expanded.html
make open
```

Optional browser tests use Playwright. Supply the installed Chrome executable via `--chromium` in the smoke and card tests or `--executable` in the library test if desired.

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tests/browser_smoke.py build/open.html
python3 tests/browser_smoke.py build/open.html --http
python3 tests/browser_library.py
python3 tests/browser_atlas.py --html build/open.html build/expanded.html
python3 tests/check_cards.py build/open.html build/expanded.html
```

The atlas test exercises real hover and wheel events, touch, tab navigation, window sizing, gallery credits, cross-view edits and offline navigation after server shutdown. Select a browser engine with `--browser` and an optional binary with `--executable`.

The library test runs on a temporary loopback subpath. It covers catalogue selection, candidate links, desktop and touch interaction, mock Google endpoints, and a reload after the HTTP server shuts down. Use `--browser firefox` or `--browser webkit` for other installed engines. The private data owner can add `--pack build/personal.kino` and pass `dist/index.html` to the card checker. The integration tests use temporary browser profiles and no account credentials.

A final read-only Pages job runs `tests/live_pages.py` in a fresh browser. It checks the production URL, app-data requests, mobile layout, offline cache, and that default use makes no third-party requests. Run the Pages workflow manually with `check_login` selected to also open the public Google sign-in form. It stops before credentials. Consent, account permissions, and actual Drive access still require a human test.
