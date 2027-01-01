# Кино СССР · build and deployment

[Use the catalogue](https://l3g5.github.io/soviet_movies/) · [Film map](https://l3g5.github.io/soviet_movies/#map) · [User guide in Russian](../../README.md) · [Architecture](HANDOFF.md) · [Open data](open/NOTICE.md) · [Supplementary index](extended/NOTICE.md)

Run these commands from `kino-sssr-project/kino-sssr`. Python 3.10+ with its standard library builds every edition. A current browser runs the UI. Node 20+ is useful for tests. No package manager, OAuth key, backend, or external network request is needed to build and browse.

## Published catalogues

The hosted app combines two separately maintained snapshots. Use **Каталог** next to the logo to choose the open set of 8,734 records, the default expanded set of 16,723, or all 22,880 including 6,157 candidates. The library uses the same numeric IDs across choices. The local choice persists between visits. Saved searches and search links carry the chosen public set.

```sh
python3 tools/build.py --expanded --site build/public --output build/expanded.html
python3 tools/verify.py --expanded --site build/public --html build/expanded.html
python3 -m http.server 8000 --bind 127.0.0.1 --directory build/public
```

Visit [localhost](http://localhost:8000/) or [a film card](http://localhost:8000/#film-1876). To work from one file, open `build/expanded.html` directly. `make check` builds both published sets, runs Python and Node tests and verifies the output. `python3 tools/site_zip.py` creates an open-only archive. Add `--expanded` to include the supplementary index.

The expanded site uses [a separate index](extended/NOTICE.md) with titles, dates, available credits and references for the extra cards. It excludes the personal archive and plot text from third-party film guides. To restrict a standalone file to the open film records, run `make open` or these commands.

```sh
python3 tools/build.py --public --output build/open.html
python3 tools/verify.py --public --html build/open.html
```

The open build reads `open/films.jsonl.gz`. All text, credits, links and the identifier conventions are described in the [data notice](open/NOTICE.md). The map and gallery use the separate [illustration snapshot](atlas/NOTICE.md), restricted to the included film IDs. Each film can appear in several sources. Regions and type labels are estimates. Review source links when dates or titles disagree.

### Illustrated map

All builds include the [map](https://l3g5.github.io/soviet_movies/#map). It covers the 16,723 films with assigned coordinates in the expanded and personal editions, or the 8,734 records in the open edition. Review candidates appear in the table. Use a deep link such as [a section](https://l3g5.github.io/soviet_movies/#map/light) or [a film in the map reader](https://l3g5.github.io/soviet_movies/#map-747). The tabs remember open IDs for the current browser session. Use **Все в папку** to save them to your library.

The hosted build emits same-origin WebP thumbnails under `pictures/`. Only the artwork and a small selection are precached along with the app and text. Other pictures are cached as you browse. The single-file build includes all thumbnails for that edition. The current expanded HTML is about 110 MB. Keep generated builds out of Git.

### GitHub Pages

Set the repository's Pages source to **GitHub Actions**. The [workflow](../../.github/workflows/pages.yml) tests changes and uploads only the verified `build/public` directory from `main`. Pull requests run tests without deployment. The worker, links, icons, manifest and data paths are relative to the project subdirectory. Forks should set their own repository URL, public site URL and OAuth client in `src/config.json`.

The installable site downloads its own static catalogue files for offline use. Check the offline status in **Библиотека** before travelling. For an update, close all open tabs of the app, then reopen while online. Browser storage can be evicted, so keep an occasional JSON backup.

### Optional Google Drive sync

The app remains usable with no account. Click the cloud button to see where data is stored. Browser profiles, origins, ports and local files can have different local storage. To move a library between them, export a backup JSON in the old profile and import it in the new one. Imports merge the records. The app also accepts an earlier array of film IDs or exported film cards. A CSV table export contains the displayed fields and can include personal text. A library backup includes all personal data.

To sync, use the cloud button on each device. Choose **Подключить Google Drive**, sign in, confirm the account, and select **Объединить с Google Drive**. For subsequent changes click **Синхронизировать сейчас** or opt into sync on changes and tab return. The app keeps a local copy. Wait for completion before leaving a device. A sleeping or closed browser does no background work. The [Google web token flow](https://developers.google.com/identity/oauth2/web/guides/use-token-model) uses a short-lived access token held only in memory. Sign in again after expiry or reopening the app. No refresh token or client secret is stored.

For a new deployment or fork, the maintainer can configure a Google Cloud project as follows.

1. Enable the Google Drive API and configure the Google Auth Platform branding and audience. The site has a static [privacy page](https://l3g5.github.io/soviet_movies/privacy.html). Use your own URLs in a fork.
2. Under Data Access select only [`https://www.googleapis.com/auth/drive.appdata`](https://developers.google.com/workspace/drive/api/guides/appdata). The app uses a hidden application folder. It doesn't need access to the user's ordinary Drive files.
3. Create a [Web application OAuth client](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid). Under Authorized JavaScript origins add the exact origins, for example `https://l3g5.github.io` and `http://localhost:8000`. An origin contains scheme, host and nondefault port. Omit project paths, fragments and trailing slashes. The popup login uses no redirect page.
4. Put only the public client ID ending in `.apps.googleusercontent.com` in `src/config.json` or use the **Свой клиент OAuth** override in that browser. Use the same Google Cloud project and Google account across devices. A downloaded single HTML file can be used locally, and the served web edition handles Google sign-in.
5. While an external app is in Testing, add the intended accounts in [Audience → Test users](https://support.google.com/cloud/answer/15549945). When ready for general access, review the branding, privacy information and Google publication requirements for that project.

If a session expires or a network write fails, the local library remains available. The app labels conflicting edits and displays their times. You can choose a source per field or enter a combined review or note. Cancel to leave both copies intact. To remove the Drive data, disable auto-sync on other devices and use **Удалить мою копию с Диска**. **Отключить** ends this connection. Revoke permission under [Google connections](https://myaccount.google.com/connections) if desired.

## Personal edition

This edition uses separately held `data/kino-sssr.jsonl` and `data/review.jsonl`. The private research files, old SQLite database, cached responses and derived personal builds stay out of the public repository and deployment. All editions use the same interface, library keys and sync format.

```sh
python3 tools/build.py --site build/personal-site --output dist/index.html --pack build/personal.kino
python3 tools/verify.py --site build/personal-site --html dist/index.html
python3 -m http.server 8000 --bind 127.0.0.1 --directory build/personal-site
```

* Open `dist/index.html` for an all-in-one copy. Keep its location and browser profile stable to reuse existing bookmarks.
* To access the personal catalogue from the hosted app on another device, privately transfer `build/personal.kino`. Choose the cloud button, **Загрузить файл .kino**, and confirm the count. The pack is kept in that browser's IndexedDB. Repeat for each device. The **Каталог** button switches back to a built-in catalogue while keeping the file. **Удалить файл .kino** in library settings removes it and keeps the library.
* A personal catalogue and an open catalogue can share a library. A missing card keeps its entry and ID. Use the same dataset lineage so each film ID continues to mean the same film. Drive sync never uploads the catalogue pack.
* An optional `data/restorations.jsonl` overlay supplies recovered descriptions. An edited JSONL value always wins over a stale patch. The [maintenance guide](HANDOFF.md) explains generation and limits.
* With `data/evidence.jsonl` available, run `python3 tools/rebuild_db.py`, then `python3 tools/verify.py --db build/kino-sssr.sqlite` to check the derived FTS5 database. Use `python3 tools/search.py Люб --limit 5` for a local lookup or `python3 tools/export_sources.py --split` for coverage tables.

Only publish files whose rights you can verify. Keep personal inputs and caches outside the public checkout. The [project licence](../../LICENSE) covers the application code. [Vendor terms](src/vendor/LICENSES.txt), [open data terms](open/NOTICE.md), [supplementary index notices](extended/NOTICE.md) and [illustration terms](atlas/NOTICE.md) apply separately.
