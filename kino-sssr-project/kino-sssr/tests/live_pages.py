"""Check a deployment in a fresh Chromium profile. Never enter account details."""
from pathlib import Path
from time import monotonic
from urllib.parse import urlsplit
import argparse
import json
import shutil

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def consent_entry(page):
    """Stop before account selection. This does not exercise an authenticated API."""
    page.locator("#syncBtn").click()
    page.locator("#prepareGoogle").click()
    expect(page.locator("#login")).to_be_visible(timeout=25000)
    with page.expect_popup(timeout=15000) as popup:
        page.locator("#login").click()
    google = popup.value
    try:
        google.wait_for_url("https://accounts.google.com/**", timeout=20000)
        google.wait_for_load_state("domcontentloaded")
        # Allow the GIS redirect and account form to settle.
        google.wait_for_timeout(2500)
        host = urlsplit(google.url).hostname
        body = google.locator("body").inner_text().lower()
        assert host == "accounts.google.com"
        for problem in ["origin_mismatch", "redirect_uri_mismatch", "invalid_client", "deleted_client",
                        "access blocked", "oauth client was not found", "invalid_request"]:
            if problem in body:
                raise RuntimeError("Google authorization rejected the client or origin (" + problem + ")")
        if google.locator('input[type="email"]').count():
            print("Google displayed the account sign-in form. Stopped before entering credentials.")
        else:
            print("Reached the Google popup. Confirm consent with a real test account.")
    finally:
        if not google.is_closed():
            google.close()


def check(browser, url, auth):
    ctx = browser.new_context(locale="en-US", viewport={"width": 1440, "height": 940})
    page = ctx.new_page()
    errors, external = [], set()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda req: external.add(urlsplit(req.url).hostname)
            if req.url.startswith(("http:", "https:")) and not req.url.startswith(url) else None)
    page.set_default_timeout(30000)
    started = monotonic()
    response = page.goto(url + "#film-747", wait_until="domcontentloaded", timeout=60000)
    assert response.ok, response.status
    expect(page.locator("#detailTitle")).to_have_text("О любви", timeout=45000)
    page.wait_for_function("extraReady || indexError", timeout=60000)
    assert page.evaluate("CONFIG.public && combined() && extraReady && db.length===22880 && rows.length===16723")
    print(f"Live search ready in {monotonic()-started:.1f} s", page.locator("#edition").inner_text())
    page.locator(".longplot summary").first.click()
    assert len(page.locator(".synopsis").first.inner_text()) > 1200
    page.keyboard.press("Escape")
    for key, count in [("open", 8734), ("all", 22880), ("expanded", 16723)]:
        page.locator("#catalogueBtn").click()
        page.locator(f'[data-catalogue="{key}"]').click()
        assert page.evaluate("rows.length") == count
    print("PASS  Public catalogue switch, 8734 / 22880 / 16723")
    page.locator("#openAtlas").click()
    page.wait_for_function("atlasMap.visible.length===16723 && atlasMap.names.length===18")
    page.locator('.map-name[data-group="0"]').hover()
    page.wait_for_function("document.querySelector('#mapHint img')?.naturalWidth > 0")
    page.locator('#mapStrip [data-open="747"]').click(modifiers=["Shift"])
    page.locator('#mapStrip [data-open="1876"]').click(modifiers=["Shift"])
    expect(page.locator("#tabCount")).to_have_text("2")
    expect(page.locator("#atlasWindow")).to_be_hidden()
    page.locator("#showTabs").click()
    expect(page.locator("#detailTitle")).to_have_text("О любви")
    expect(page.locator("#sheet .photo-thumb")).to_have_count(7)
    page.wait_for_function("document.querySelector('#sheet .photo-frame img')?.naturalWidth > 0")
    page.locator("#maximizeTabs").click()
    assert page.evaluate("$('atlasWindow').offsetWidth === innerWidth")
    page.keyboard.press("ArrowRight")
    expect(page.locator("#detailTitle")).to_have_text("Солярис")
    page.locator('[data-atlas="minimize"]').click()
    page.locator('[data-atlas="exit"]').click()
    print("PASS  Live map, 16723 positions, 18 groups, section art, film thumbnails and fullscreen tabs")
    page.locator("#q").fill("Люб")
    page.wait_for_function("query.full==='люб' && rows.length>300")
    print("Search by fragment", page.locator("#count").inner_text())
    page.locator("#where").select_option("title")
    assert page.evaluate("rows.some(r=>r.id===747)")
    page.locator("#q").fill("О любви")
    expect(page.locator("#films .nm").first).to_have_text("О любви")
    page.locator(".nm").first.click()
    expect(page.locator("#detailTitle")).to_have_text("О любви")
    page.keyboard.press("b")
    page.keyboard.press("w")
    page.locator('[data-scroll="profile"]').click()
    page.locator("#my-review").fill("Локальная тестовая запись")
    page.locator("[data-write]").click()
    page.locator("[data-close-film]").click()
    page.set_viewport_size(dict(width=390, height=844))
    page.locator("#viewSaved").click()
    expect(page.locator("#films tr")).to_have_count(1)
    page.locator(".nm").first.click()
    expect(page.locator("#detailTitle")).to_have_text("О любви")
    assert page.evaluate("view==='full' && document.documentElement.scrollWidth<=innerWidth")
    page.wait_for_function("navigator.serviceWorker.controller!==null", timeout=120000)
    ctx.set_offline(True)
    page.reload()
    expect(page.locator("#detailTitle")).to_have_text("О любви")
    page.wait_for_function("extraReady", timeout=30000)
    expect(page.locator("#my-review")).to_have_value("Локальная тестовая запись")
    page.keyboard.press("Escape")
    page.goto(url + "#film-1876")
    expect(page.locator("#detailTitle")).to_have_text("Солярис")
    page.goto(url + "#film-34")
    expect(page.locator("#detailTitle")).to_have_text("Без надежды надеюсь")
    page.goto(url + "#film-60")
    expect(page.locator("#sheet .warn").first).to_contain_text("Требует проверки")
    page.goto(url + "#map-747")
    expect(page.locator("#detailTitle")).to_have_text("О любви")
    page.wait_for_function("atlasOpen && document.querySelector('#sheet .photo-frame img')?.naturalWidth > 0")
    expect(page.locator("#my-review")).to_have_value("Локальная тестовая запись")
    print("PASS  Mobile offline map, gallery and diary from a direct link")
    ctx.set_offline(False)
    page.goto(url + "privacy.html")
    expect(page.locator("h1")).to_have_text("Конфиденциальность")
    assert not errors, errors
    assert not external, external
    print("PASS  Live film, search, diary, mobile layout, offline reload and local-only default")
    if auth:
        page.goto(url)
        page.wait_for_function("extraReady")
        consent_entry(page)
    ctx.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    config = json.loads((ROOT / "src" / "config.json").read_text())
    parser.add_argument("url", nargs="?", default=config["siteUrl"])
    parser.add_argument("--check-login", action="store_true")
    args = parser.parse_args()
    with sync_playwright() as pw:
        chromium = pw.chromium.launch(executable_path=shutil.which("google-chrome"))
        try:
            check(chromium, args.url.rstrip("/") + "/", args.check_login)
        finally:
            chromium.close()
