#!/usr/bin/env python3
"""Optional end-to-end test of the built catalogue.

Run from the project root. Install the optional dependencies once.

    python3 -m pip install playwright
    python3 -m playwright install chromium
    python3 tests/browser_smoke.py
    python3 tests/browser_smoke.py --http

An existing Chromium binary can be selected with --chromium PATH instead of
installing Playwright's Chromium. No requests to remote services are allowed.
The fixtures assume that both Solaris adaptations and Mimino remain in the
catalogue. Update these examples if you reuse the code for another collection.
"""
import argparse
import json
import re
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from time import monotonic

from playwright.sync_api import expect, sync_playwright

DEFAULT_INDEX = Path(__file__).resolve().parents[1] / "dist" / "index.html"


@contextmanager
def target(path, use_http):
    if not use_http:
        yield path.as_uri()
        return

    # Expose just one file on loopback at a simulated hosting subpath.
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path != "/cinema/":
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(path.stat().st_size))
            self.end_headers()
            self.wfile.write(path.read_bytes())

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/cinema/"
        finally:
            server.shutdown()
            worker.join()


def check(page, url):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route(
        re.compile(r"^https?://"),
        lambda route: route.continue_() if route.request.url == url else route.abort(),
    )
    start = monotonic()
    page.goto(url, timeout=90000)
    page.locator("#app").wait_for(state="visible", timeout=90000)
    page.wait_for_function("extraReady", timeout=30000)
    print(f"Ready in {monotonic() - start:.1f} s, {page.locator('#count').inner_text()}")
    page.locator("#where").select_option("title")
    page.locator("#q").fill("Солярис")
    rows = page.locator("#films tr")
    expect(rows.filter(has_text="1968").locator(".nm").first).to_have_text("Солярис")
    solaris = rows.filter(has_text="1972").locator(".nm").first
    expect(solaris).to_have_text("Солярис")
    solaris.click()
    expect(page.locator("#detailTitle")).to_have_text("Солярис")
    expect(page.locator("#sheet")).to_contain_text("Тарковский")
    expect(page.locator("#sheet")).to_contain_text("Станислав Лем")
    expect(page).to_have_url(re.compile(r"#film-\d+$"))
    page.locator("#sheet [data-save]").click()
    page.keyboard.press("Escape")
    page.locator("#viewSaved").click()
    expect(rows).to_have_count(1)
    page.locator("#export").click()
    with page.expect_download() as download:
        page.locator("[data-dl=json]").click()
    data = json.loads(download.value.path().read_text(encoding="utf-8"))
    assert len(data) == 1 and (data[0]["title"], data[0]["year"]) == ("Солярис", 1972)
    page.locator("#reset").click()

    page.locator("#has").locator("..").locator("summary").click()
    for flag in ("anim", "lit", "yt"):
        page.locator(f'#has input[value="{flag}"]').check()
    expect(rows.first).to_be_visible()
    expect(rows.first.locator(".yt")).to_be_visible()
    rows.first.locator(".nm").click()
    expect(page.locator("#sheet")).to_contain_text("Первоисточник")
    expect(page.locator("#video")).to_be_visible()
    page.keyboard.press("Escape")
    page.locator("#reset").click()

    page.set_viewport_size({"width": 390, "height": 844})
    page.locator("#filtersBtn").click()
    page.locator("#region").fill("рсф")
    page.locator('[data-facet-value="РСФСР"]').click()
    page.locator('[data-pick-close]').click()
    page.locator("#showResults").click()
    page.locator("#q").fill("Мимино")
    mobile_film = rows.filter(has_text="1977").locator(".nm").first
    expect(mobile_film).to_have_text("Мимино")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    mobile_film.click()
    expect(page.locator("#detailTitle")).to_have_text("Мимино")
    expect(page.locator("#sheet")).to_contain_text("Данелия")
    assert page.locator("#sheet").evaluate("el => el.scrollWidth <= el.clientWidth")
    page.keyboard.press("Escape")
    expect(page.locator("#sheet")).to_be_hidden()
    assert not errors, errors
    print("PASS  Search, film details, bookmarks, JSON export, combined filters and mobile layout")


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("index", type=Path, nargs="?", default=DEFAULT_INDEX)
    parser.add_argument("--chromium", help="Path to an installed Chromium binary")
    parser.add_argument("--http", action="store_true", help="Run against a temporary localhost web server")
    args = parser.parse_args()
    if not args.index.is_file():
        parser.error(f"Build the catalogue first. Missing file {args.index}")
    with target(args.index.resolve(), args.http) as address, sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, executable_path=args.chromium)
        try:
            page = browser.new_page(viewport={"width": 1366, "height": 900}, accept_downloads=True)
            check(page, address)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
