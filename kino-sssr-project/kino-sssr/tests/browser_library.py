"""Playwright integration tests on a temporary Pages-style subpath.

All profiles are temporary. Google endpoints are replaced with in-memory responses.
No account, consent or external connection is needed.
"""
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import parse_qs, urlsplit
from email.parser import BytesParser
from email.policy import default
import argparse
import json
import re
import time

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "build" / "public"
SAMPLE = "#film-747"
LIBRARY = "filmoteka-sssr-2026-v3"
SCOPE = "https://www.googleapis.com/auth/drive.appdata"
NAME = "kino-sssr-library-v3.bin"


@contextmanager
def served(site):
    with TemporaryDirectory() as folder:
        (Path(folder) / "soviet_movies").symlink_to(site.resolve(), target_is_directory=True)

        class Handler(SimpleHTTPRequestHandler):
            def __init__(self, *args, **kwargs):
                super().__init__(*args, directory=folder, **kwargs)

            def log_message(self, *args):
                pass

        with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
            worker = Thread(target=server.serve_forever, daemon=True)
            worker.start()
            try:
                yield f"http://127.0.0.1:{server.server_port}/soviet_movies/"
            finally:
                server.shutdown()
                worker.join()


def launch(browser, url, mobile=False, drive=None, offline=False, legacy=False):
    ctx = browser.new_context(
        viewport={"width": 390, "height": 844} if mobile else {"width": 1440, "height": 920},
        has_touch=mobile, service_workers="allow" if offline else "block", locale="ru-RU",
        accept_downloads=True,
    )
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    if legacy:
        page.add_init_script("""if(!localStorage.getItem('filmoteka-sssr-2026-v3'))
            localStorage.setItem('filmoteka-sssr-2026-v1','[747]');""")

    def handle(route):
        path = route.request.url
        if path.startswith(url):
            route.continue_()
        elif drive and path.startswith(("https://accounts.google.com/", "https://www.googleapis.com/")):
            drive.respond(route)
        else:
            errors.append("External request " + path)
            route.abort()

    # A route for every request disables some browser caches. The offline
    # test closes its server entirely instead.
    if offline:
        ctx.route(re.compile(r"^https?://(?!127\.0\.0\.1:)"), handle)
    else:
        ctx.route(re.compile("^https?://"), handle)
    page.set_default_timeout(6500)
    page.goto(url)
    ready(page)
    return page, errors


def ready(page):
    expect(page.locator("#app")).to_be_visible(timeout=20000)
    page.wait_for_function("extraReady", timeout=40000)
    assert not page.evaluate("storageProblem||indexError")


def movie(page):
    return page.evaluate("movie(747)")


def open_film(p):
    p.locator("#q").fill("О любви")
    expect(p.locator("#films .nm").first).to_have_text("О любви")
    p.locator('#films [data-open="747"]').click()
    expect(p.locator("#detailTitle")).to_have_text("О любви")


def settings(p):
    p.locator("#syncBtn").click()
    expect(p.locator("#dialogTitle")).to_contain_text("Библиотека")


def close(p):
    p.keyboard.press("Escape")


def search_and_library(browser, url):
    page, errors = launch(browser, url, legacy=True)
    L = page.locator
    press = page.keyboard.press
    expect(L("#numSaved")).to_have_text("1")
    # A preset containing a film type or source flag from a different
    # edition must not silently turn into an unrestricted search.
    page.evaluate("applyQuery({kind:['Missing film type']})")
    expect(L("#films tr")).to_have_count(0)
    page.evaluate("applyQuery({has:['att']})")
    expect(L("#films tr")).to_have_count(0)
    page.evaluate("reset()")
    press("/")
    expect(L("#q")).to_be_focused()
    L("#q").fill("Люб")
    page.wait_for_function("query.full==='люб' && rows.length>100")
    assert all("люб" in title.lower() for title in L("#films .nm").all_inner_texts()[:5])
    L("#where").select_option("title")
    page.wait_for_function("rows.some(d=>d.id===747)")
    L("#q").fill("")
    page.wait_for_function("query.full===''")
    L("#studio").fill("филь")
    expect(L('[data-facet-value="Мосфильм"]')).to_be_visible()
    L('[data-facet-value="Мосфильм"]').click()
    L("#studio").fill("ленф")
    L('[data-facet-value="Ленфильм"]').click()
    expect(L('[data-clear="studio"]')).to_have_count(2)
    together = page.evaluate("rows.length")
    assert together > 250 and page.evaluate("rows.every(d=>d.studios.some(t=>['Мосфильм','Ленфильм'].includes(t)))")
    L("[data-facet-mode]").click()
    assert page.evaluate("rows.length") < together
    L("[data-facet-mode]").click()
    L("[data-pick-close]").click()
    L("#genre").fill("драм")
    L('[data-exclude="драма"]').click()
    assert page.evaluate("!rows.some(d=>d.genres?.includes('драма'))")
    L("[data-pick-close]").click()
    L("#sort").select_option("desc")
    L("#saveSearch").click()
    L("#newName").fill("Студии без драм")
    press("Enter")
    initial = page.evaluate("captureQuery()")
    L("#reset").click()
    L("#presetsBtn").click()
    L("[data-preset]").click()
    assert page.evaluate("captureQuery()") == initial
    L("[data-pick]").first.check()
    L("[data-pick]").nth(3).click(modifiers=["Shift"])
    assert page.evaluate("selected.size") == 4
    L("[data-compare]").click()
    expect(L(".compare thead [data-open]")).to_have_count(4)
    close(page)
    L("[data-all-results]").click()
    total = page.evaluate("rows.length")
    assert total > 36 and page.evaluate("selected.size") == total
    L("[data-bulk-folder]").click()
    L("#assignNew").fill("Выборка")
    L("#assignForm .dark").click()
    assert page.evaluate("selected.size") == 0
    L("#foldersBtn").click()
    L("[data-folder-open]").filter(has_text="Выборка").click()
    assert page.evaluate("rows.length") == total
    L("#reset").click()
    L("#foldersBtn").click()
    L("#newFolderName").fill("Ещё посмотреть")
    L("#folderForm .dark").click()
    expect(L("[data-folder-open]")).to_have_count(3)
    close(page)
    open_film(page)
    assert page.evaluate("view==='split'&&!document.body.classList.contains('lock')")
    expect(L(".longplot summary").first).to_be_visible()
    L(".longplot summary").first.click()
    assert "к своей профессии" in L(".synopsis").all_inner_texts()[0]
    assert len(L(".synopsis").all_inner_texts()[0]) > 1200
    press("b")
    expect(L("#numSaved")).to_have_text("0")
    press("Shift+B")
    L(".folder-check").filter(has_text="Ещё посмотреть").locator("input").check()
    L("#assignForm .dark").click()
    expect(L("#movieFolders")).to_contain_text("Ещё посмотреть")
    press("w")
    expect(L("#watchedDate")).to_be_visible()
    L("#watchedDate").fill("2022-04-03")
    L("#rating").select_option("9")
    L('[data-scroll="profile"]').click()
    L("#my-review").fill("Отличный фильм")
    L("#my-note").fill("Проверить выставку")
    L("[data-write]").click()
    assert movie(page) == {"review": "Отличный фильм", "note": "Проверить выставку",
                           "rating": 9, "watched": "2022-04-03"}
    L("[data-correct]").click()
    L('[data-fix="title"]').fill("О любви · правка")
    L("#fixForm .dark").click()
    expect(L("#detailTitle")).to_have_text("О любви · правка")
    L(".intro [data-look]").first.click()
    expect(L("#dialogBody")).to_contain_text("Фильмография")
    close(page)
    L("#separator").focus()
    press("ArrowLeft")
    expect(L("#separator")).to_have_attribute("aria-valuenow", "46")
    press("f")
    expect(L("#results")).to_be_hidden()
    press("f")
    expect(L("#results")).to_be_visible()
    press("ArrowRight")
    page.wait_for_function("active.id!==747")
    press("ArrowLeft")
    expect(L("#detailTitle")).to_have_text("О любви · правка")
    L("#my-note").fill("Поменял перед выходом")
    L("[data-close-film]").click()
    assert movie(page)["note"] == "Поменял перед выходом"
    L("#diaryBtn").click()
    expect(L(".diary-day")).to_contain_text("03.04.2022")
    L('[data-month="04"]').click()
    L("[data-view-diary]").click()
    expect(L("#films tr")).to_have_count(1)
    L("#columnsBtn").click()
    L('[data-col="rating"]').check()
    L('[data-col="studios"]').uncheck()
    L('[data-width="year"]').fill("82")
    L('[data-col-row="rating"] [data-col-move="-1"]').click()
    L("[data-layout-save]").click()
    L("#newName").fill("Оценки")
    press("Enter")
    expect(L("#columnsHead")).to_contain_text("Оценка")
    expect(L("#columnsHead")).not_to_contain_text("Студия")
    expect(L("#films")).to_contain_text("9/10")
    assert page.evaluate("columns().find(c=>c.key==='year').width") == 82
    L("#export").click()
    with page.expect_download() as backup:
        L("#backupBtn").click()
    payload = backup.value.path().read_bytes()
    assert json.loads(payload)["format"] == "kino-sssr-library"
    L("#themeBtn").click()
    L("#themeBtn").click()
    page.reload()
    ready(page)
    assert page.evaluate("lib.layouts.size===1&&lib.folders.size===3&&lib.presets.size===1")
    expect(L("html")).to_have_attribute("data-theme", "dark")
    assert movie(page)["rating"] == 9
    page.goto(url+SAMPLE)
    expect(L("#my-note")).to_have_value("Поменял перед выходом")
    press("w")
    assert "watched" not in movie(page) and movie(page)["rating"] == 9
    press("b")
    assert page.evaluate("saved(747)")
    close(page)
    assert not errors, errors
    page.context.close()

    mobile, errors = launch(browser, url, mobile=True)
    M = mobile.locator
    M("#export").click()
    M("#import").set_input_files(dict(name="backup.json", mimeType="application/json", buffer=payload))
    M("[data-accept]").click()
    mobile.wait_for_function("movie(747).rating===9")
    assert mobile.evaluate("lib.folders.size===3&&lib.layouts.size===1&&lib.presets.size===1")
    M("#presetsBtn").tap()
    M("[data-preset]").tap()
    assert mobile.evaluate("captureQuery()") == initial
    M("#filtersBtn").tap()
    M("#reset").tap()
    M("#showResults").tap()
    mobile.goto(url+SAMPLE)
    expect(M("#detailTitle")).to_have_text("О любви · правка")
    assert mobile.evaluate("view==='full' && document.documentElement.scrollWidth<=innerWidth")
    M("[data-close-film]").tap()
    expect(M("#results")).to_be_visible()
    assert not errors, errors
    mobile.context.close()
    print("PASS  Multi-select faceting, presets, selection, folders, diary, keyboard, columns, backups and touch", flush=True)



def tab_test(browser, url):
    first, errors = launch(browser, url)
    second = first.context.new_page()
    second.on("pageerror", lambda error: errors.append(str(error)))
    second.goto(url)
    ready(second)
    first.evaluate("edit({'movie:747:rating':6})")
    second.wait_for_function("movie(747).rating===6")
    second.evaluate("edit({'movie:747:watched':'2017-07-25'})")
    first.wait_for_function("movie(747).watched==='2017-07-25'")
    # A focused form postpones receipt of an update from another tab.
    for p in (first, second):
        p.locator("#q").focus()
    first.evaluate("edit({'movie:747:note':'Первая'})")
    second.evaluate("edit({'movie:747:note':'Вторая'})")
    first.locator("#q").blur()
    first.wait_for_function('dialogType==="merge"')
    first.locator('#custom-0').fill("Общий текст")
    first.locator('#mergeForm .dark').click()
    second.locator("#q").blur()
    second.wait_for_function("movie(747).note==='Общий текст'")
    assert movie(first) == movie(second) == {"rating": 6, "watched": "2017-07-25", "note": "Общий текст"}
    assert not errors, errors
    first.context.close()
    print("PASS  Cross-tab propagation and conflict resolution", flush=True)


class FakeDrive:
    """Only appDataFolder operations and the in-memory token for the test."""
    def __init__(self):
        self.counter = 0
        self.files = {}
        self.requests = []
        self.fail_upload = False
        self.fail_verify = False
        self.next_bad_read = ""
        self.fail_authorization = False
        self.fail_read = False

    def respond(self, route):
        request = route.request
        url = urlsplit(request.url)
        query = parse_qs(url.query)
        self.requests.append((url.path, request.method))
        if url.netloc == "accounts.google.com":
            assert url.path == "/gsi/client"
            route.fulfill(content_type="text/javascript", body="""
              window.google={accounts:{oauth2:{initTokenClient(settings){
                if(settings.scope!=='https://www.googleapis.com/auth/drive.appdata'||settings.include_granted_scopes)
                  throw Error('Unexpected scope');
                if(!settings.client_id.endsWith('.apps.googleusercontent.com'))throw Error('Missing client ID');
                return {requestAccessToken:()=>settings.callback({access_token:'mock-for-browser-tests',
                  scope:settings.scope,expires_in:3600})};
              }}}};
            """)
            return
        assert url.netloc == "www.googleapis.com"
        if request.method == "OPTIONS":
            route.fulfill(status=204, headers={"Access-Control-Allow-Origin": "*",
                          "Access-Control-Allow-Methods": "GET,POST,DELETE",
                          "Access-Control-Allow-Headers": "authorization,content-type"})
            return
        assert request.headers["authorization"] == "Bearer mock-for-browser-tests"
        headers = {"Access-Control-Allow-Origin": "*"}
        if self.fail_authorization:
            route.fulfill(status=401, headers=headers)
            return
        if url.path == "/drive/v3/about":
            route.fulfill(json={"user": {"permissionId": "local-test", "displayName": "Тестовый аккаунт"}}, headers=headers)
        elif url.path == "/drive/v3/files":
            assert query["spaces"] == ["appDataFolder"]
            assert NAME in query["q"][0]
            route.fulfill(json={"files": [{"id": key, "size": str(len(blob)), "name": NAME}
                                           for key, blob in self.files.items()]}, headers=headers)
        elif url.path == "/upload/drive/v3/files":
            assert query["uploadType"] == ["multipart"] and request.method == "POST"
            message = BytesParser(policy=default).parsebytes(b"Content-type: " +
                    request.headers["content-type"].encode() + b"\r\n\r\n" + request.post_data_buffer)
            metadata, data = [p.get_payload(decode=True) for p in message.iter_parts()]
            assert json.loads(metadata) == dict(name=NAME, mimeType="application/json", parents=["appDataFolder"])
            parsed = json.loads(data)
            assert parsed["format"] == "kino-sssr-library"
            assert "mock-for-browser-tests" not in str(parsed)
            assert "synopsis_source" not in str(parsed)
            if self.fail_upload:
                route.fulfill(status=503, headers=headers)
                return
            self.counter += 1
            key = str(self.counter)
            self.files[key] = data
            if self.fail_verify:
                self.next_bad_read = key
            route.fulfill(json={"id": key, "size": str(len(data)), "name": NAME}, headers=headers)
        else:
            key = url.path.split("/")[-1]
            assert url.path == "/drive/v3/files/"+key
            if request.method == "GET":
                assert query["alt"] == ["media"]
                if self.fail_read:
                    route.fulfill(status=404, headers=headers)
                    return
                assert key in self.files
                data = self.files[key] if key != self.next_bad_read else b"incomplete"
                self.next_bad_read = ""
                route.fulfill(body=data, content_type="application/octet-stream", headers=headers)
            elif request.method == "DELETE":
                self.files.pop(key)
                route.fulfill(status=204, headers=headers)
            else:
                raise ValueError("Unexpected Drive operation")


def connect(p, backend):
    settings(p)
    before = len(backend.requests)
    p.locator("#prepareGoogle").click()
    p.locator("#login").click()
    expect(p.locator("#dialogBody")).to_contain_text("Тестовый аккаунт")
    assert [item[0] for item in backend.requests[before:]] == ["/gsi/client", "/drive/v3/about"]


def synchronize(p, connected=True):
    if not p.locator("#dialog").is_visible():
        settings(p)
    p.locator("#syncNow").click()
    if connected:
        expect(p.locator("#driveStatus")).to_have_text("Синхронизация завершена.", timeout=12000)
        close(p)


def drive_test(browser, url):
    drive = FakeDrive()
    a, ea = launch(browser, url, drive=drive)
    b, eb = launch(browser, url, mobile=True, drive=drive)
    assert not drive.requests
    open_film(a)
    a.locator('[data-scroll="profile"]').click()
    a.locator("#my-review").fill("Отзыв с компьютера")
    a.locator("#my-note").fill("Моя запись")
    a.locator("[data-write]").click()
    a.keyboard.press("w")
    a.keyboard.press("b")
    day = movie(a)["watched"]
    close(a)
    assert not drive.requests
    connect(a, drive)
    synchronize(a)
    assert len(drive.files) == 1
    connect(b, drive)
    synchronize(b)
    assert movie(b)["watched"] == day and movie(b)["note"] == "Моя запись"
    assert b.evaluate("saved(747)")
    assert drive.counter == 1, "An unchanged library should not re-upload"
    # Simulate independent edits before either device observes the other.
    open_film(b)
    b.locator("#my-review").fill("Телефон")
    b.locator("#rating").select_option("8")
    b.locator("[data-close-film]").tap()
    open_film(a)
    a.locator("#my-review").fill("Компьютер")
    a.locator("#my-note").fill("Новая заметка")
    a.locator("[data-close-film]").click()
    synchronize(a)
    previous = drive.files.copy()
    synchronize(b, False)
    expect(b.locator(".conflict")).to_have_count(1)
    expect(b.locator(".conflict")).to_contain_text("Телефон")
    expect(b.locator(".conflict")).to_contain_text("Компьютер")
    close(b)
    expect(b.locator("#driveStatus")).to_contain_text("отменён")
    assert drive.files == previous and movie(b)["review"] == "Телефон"
    synchronize(b, False)
    b.locator("#custom-0").fill("Телефон и компьютер")
    b.locator("#mergeForm .dark").click()
    b.wait_for_function("!syncBusy")
    assert movie(b)["note"] == "Новая заметка"
    assert movie(b)["review"] == "Телефон и компьютер"
    assert len(drive.files) == 1
    synchronize(a)
    assert movie(a) == movie(b) and movie(a)["rating"] == 8
    assert a.evaluate("!JSON.stringify([localStorage,sessionStorage]).includes('mock-for-browser-tests')")
    # Fail one upload and verify old cloud and latest local values survive.
    before = drive.files.copy()
    a.evaluate("edit({'movie:747:rating':9})")
    drive.fail_upload = True
    synchronize(a, False)
    expect(a.locator("#driveStatus")).to_contain_text("503")
    assert drive.files == before and movie(a)["rating"] == 9
    drive.fail_upload = False
    drive.fail_verify = True
    synchronize(a, False)
    expect(a.locator("#driveStatus")).to_contain_text("не подтвердил")
    assert len(drive.files) == 2
    drive.fail_verify = False
    synchronize(a)
    assert len(drive.files) == 1
    synchronize(b)
    assert movie(b)["rating"] == 9
    # Automatic sync requires explicit opt-in. Connection expiry is recoverable.
    settings(a)
    a.locator("#autoSync").check()
    close(a)
    a.evaluate("edit({'movie:747:note':'Сохранено автоматически'})")
    a.wait_for_function("!hasEdits()&&!syncBusy", timeout=10000)
    synchronize(b)
    assert movie(b)["note"] == "Сохранено автоматически"
    drive.fail_authorization = True
    synchronize(a, False)
    expect(a.locator("#login")).to_be_visible()
    assert not a.evaluate("drive.ready()")
    assert movie(a)["note"] == "Сохранено автоматически"
    drive.fail_authorization = False
    settings(b)
    b.locator("#eraseCloud").click()
    b.locator("[data-accept]").click()
    expect(b.locator("#login")).to_be_visible()
    assert not drive.files and movie(b)["note"] == "Сохранено автоматически"
    assert not ea+eb, ea+eb
    a.context.close()
    b.context.close()
    print("PASS  Mock Drive auth, separate devices, conflict cancellation, custom resolution, errors, opt-in sync and delete", flush=True)


def choose(page, mode):
    page.locator("#catalogueBtn").click()
    page.locator(f'[data-catalogue="{mode}"]').click()


def catalogue_test(browser, url):
    p, errors = launch(browser, url)
    L = p.locator
    assert p.evaluate("combined() && rows.length===16723 && db.length===22880")
    expect(L("#reset")).to_be_disabled()
    L("#where").select_option("title")
    L("#q").fill("Без надежды надеюсь")
    expect(L('#films [data-open="34"]')).to_be_visible()
    L('#films [data-open="34"]').click()
    expect(L("#detailTitle")).to_have_text("Без надежды надеюсь")
    expect(L("#sheet")).to_contain_text("Дополнительная карточка")
    p.keyboard.press("b")
    p.keyboard.press("w")
    close(p)
    L("#saveSearch").click()
    L("#newName").fill("Фильм из указателя")
    p.keyboard.press("Enter")
    expect(L("#dialog")).not_to_be_visible()
    link = p.evaluate("encodeSearch(captureQuery())")
    choose(p, "open")
    expect(L("#q")).to_have_value("Без надежды надеюсь")
    expect(L("#none")).to_be_visible()
    expect(L("#widenSearch")).to_be_visible()
    L("#widenSearch").click()
    expect(L('#films [data-open="34"]')).to_be_visible()
    assert p.evaluate("V('scope')==='all'")
    choose(p, "open")
    L("#viewSaved").click()
    expect(L('#films [data-open="34"]')).to_be_visible()
    assert p.evaluate("saved(34) && !!movie(34).watched")
    L("#viewSaved").click()
    assert p.evaluate("catalogueMode==='open'")
    L("#reset").click()
    assert p.evaluate("rows.length===8734 && !rows.some(d=>d.index_card)")
    L("#presetsBtn").click()
    L("[data-preset]").click()
    expect(L('#films [data-open="34"]')).to_be_visible()
    assert p.evaluate("catalogueMode==='expanded' && V('scope')==='normal'")
    p.reload()
    ready(p)
    assert p.evaluate("rows.length===8734 && !metadata.review && saved(34)")
    p.goto(url + link)
    expect(L('#films [data-open="34"]')).to_be_visible()
    assert p.url.endswith(link)
    p.set_viewport_size({"width": 320, "height": 700})
    for key, count in [("open", 8734), ("expanded", 16723), ("all", 22880)]:
        choose(p, key)
        if p.evaluate("!$('reset').disabled"):
            p.evaluate("reset()")
        assert p.evaluate("rows.length") == count
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    p.reload()
    ready(p)
    assert p.evaluate("rows.length===22880 && saved(34)")
    choose(p, "open")
    p.goto(url+"#film-60")
    expect(L("#sheet .warn").first).to_contain_text("Требует проверки")
    assert p.evaluate("catalogueMode==='expanded' && active.scope==='review' && rows.includes(active)")
    close(p)
    assert not errors, errors
    p.context.close()
    print("PASS  Catalogues, wider search, folder and preset across editions, mobile, deep links", flush=True)


def offline_test(browser, site, pack=None):
    with served(site) as url:
        p, errors = launch(browser, url, offline=True)
        p.wait_for_function("navigator.serviceWorker.controller!==null", timeout=40000)
    # The server is now shut down. A fresh navigation, extra index and
    # previously unopened detail chunk must all load without the network.
    p.reload()
    ready(p)
    open_film(p)
    assert p.evaluate("active.id===747")
    p.keyboard.press("w")
    day = movie(p)["watched"]
    close(p)
    if pack:
        settings(p)
        p.locator("#packInput").set_input_files(pack)
        p.locator("[data-accept]").click()
        p.wait_for_function("appReady&&privateRows!==null", timeout=50000)
        ready(p)
        assert p.evaluate("metadata.review>0 && db.length>20000")
        assert movie(p)["watched"] == day
        if p.evaluate("!!META.open"):
            expect(p.locator("#q")).to_have_value("О любви")
            p.locator("#where").select_option("title")
            p.locator("#q").fill("Без надежды надеюсь")
            p.locator('#films [data-open="34"]').click()
            expect(p.locator("#detailTitle")).to_have_text("Без надежды надеюсь")
            choose(p, "open")
            p.wait_for_function("appReady && !privateRows && catalogueMode==='open'", timeout=50000)
            ready(p)
            expect(p.locator("#q")).to_have_value("Без надежды надеюсь")
            assert p.evaluate("!active && !location.hash && rows.length===0")
            assert movie(p)["watched"] == day
            choose(p, "personal")
            p.wait_for_function("appReady && privateRows!==null", timeout=50000)
            ready(p)
            expect(p.locator('#films [data-open="34"]')).to_be_visible()
            assert movie(p)["watched"] == day
        settings(p)
        p.locator("#removePack").click()
        p.locator("[data-accept]").click()
        p.wait_for_function("appReady&&privateRows===null", timeout=50000)
        ready(p)
        assert movie(p)["watched"] == day
    assert not errors, errors
    p.context.close()
    print("PASS  Offline reload on a subpath" + (", private catalogue import/removal" if pack else ""), flush=True)


def main():
    arg = argparse.ArgumentParser(description=__doc__)
    arg.add_argument("--site", type=Path, default=PUBLIC)
    arg.add_argument("--pack", type=Path)
    arg.add_argument("--browser", choices=["chromium", "webkit", "firefox"], default="chromium")
    arg.add_argument("--executable")
    arg.add_argument("--only", choices=["library", "sync", "offline", "tabs", "catalogues"])
    args = arg.parse_args()
    with sync_playwright() as p, served(args.site) as url:
        browser = getattr(p, args.browser).launch(executable_path=args.executable)
        try:
            if args.only == "catalogues" or (not args.only and args.site == PUBLIC):
                catalogue_test(browser, url)
            if not args.only or args.only == "library":
                search_and_library(browser, url)
            if not args.only or args.only == "tabs":
                tab_test(browser, url)
            if not args.only or args.only == "sync":
                drive_test(browser, url)
            if not args.only or args.only == "offline":
                offline_test(browser, args.site, args.pack)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
