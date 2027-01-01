"""Exercise the real map, tabbed reader and galleries on a Pages-style URL."""
from pathlib import Path
import argparse
import math

from playwright.sync_api import expect, sync_playwright
from browser_library import PUBLIC, served, launch


def mapped(p):
    p.wait_for_function("appReady && extraReady && atlasOpen && !atlasMap.frame && atlasMap.visible.length",
                        timeout=60000)


def visible_photo(p, selector="#sheet .photo-frame img"):
    p.wait_for_function("sel => document.querySelector(sel)?.naturalWidth > 0", arg=selector)


def point(p, illustrated=True):
    """Find a visible film dot outside the labels, with or without a picture."""
    return p.evaluate("""illustrated => {
      const r = $('mapCanvas').getBoundingClientRect();
      const v = atlasMap.visible.find(({d,sx:x,sy:y}) =>
        !!d.mapPoint[6]===illustrated && d.hasPlot && x>150 && x<r.width*.57 && y>80 && y<r.height-90 &&
        document.elementFromPoint(r.x+x,r.y+y)===$('mapCanvas') &&
        nearestMapPoint(Math.floor(x+r.x)-r.x,Math.floor(y+r.y)-r.y,9)?.d.id===d.id);
      return [v.sx+r.x, v.sy+r.y, v.d.id, v.d.title];
    }""", illustrated)


def plot_lines(p):
    """Measure visible lines, including clipping by the edge of the map."""
    expect(p.locator("#hintPlot")).to_be_visible()
    assert p.evaluate("""() => {
        const hint=$('mapHint'), rect=hint.getBoundingClientRect(), stage=$('mapStage').getBoundingClientRect();
        return hint.scrollHeight<=hint.clientHeight+1 && rect.top>=stage.top && rect.bottom<=stage.bottom;
    }""")
    # WebKit rounds fractional line heights when painting. Measure a real line.
    return p.locator("#hintPlot").evaluate("""plot => {
        const sample = document.createElement('p');
        sample.textContent = 'А';
        plot.after(sample);
        const line = sample.getBoundingClientRect().height;
        sample.remove();
        return Math.round(plot.getBoundingClientRect().height / line);
    }""")


def desktop(browser, url):
    p, errors = launch(browser, url)
    loc, press = p.locator, p.keyboard.press
    loc("#openAtlas").click()
    mapped(p)
    assert p.evaluate("atlasMap.visible.length===16723 && atlasMap.names.length===18")
    assert p.url.endswith("#map")
    loc('.map-name[data-group="0"]').hover()
    expect(loc("#mapHint")).to_contain_text("Оставшийся свет")
    visible_photo(p, "#mapHint img")
    loc('.map-name[data-group="0"]').click()
    expect(loc("#mapCount")).to_contain_text("208")
    loc('[data-atlas="artwork"]').click()
    visible_photo(p, "#dialog .section-figure img")
    expect(loc("#dialogTitle")).to_have_text("Лирическое кино")
    press("Escape")
    press("l")
    expect(loc("#mapMarkers")).to_be_hidden()
    press("l")
    expect(loc("#mapMarkers .map-marker").first).to_be_visible()
    x, y, film_id, name = point(p)
    p.mouse.move(x, y)
    expect(loc("#mapHint strong")).to_have_text(name)
    size = loc("#mapPlotLines")
    expect(size).to_have_value("4")
    assert plot_lines(p) == 4
    visible_photo(p, "#mapHint img")
    # A previous preview must leave no picture, credit or blank image area.
    tx, ty, _, text_title = point(p, illustrated=False)
    p.mouse.move(tx, ty)
    expect(loc("#mapHint strong")).to_have_text(text_title)
    expect(loc("#mapHint .hint-facts")).to_be_visible()
    expect(loc("#mapHint img, #mapHint .hint-photo")).to_have_count(0)
    assert plot_lines(p) == 4
    for value in ["0", "1", "2", "8", "12", "max"]:
        size.hover()
        size.select_option(value)
        p.mouse.move(tx, ty)
        expect(loc("#mapHint .hint-facts")).to_be_visible()
        expect(loc("#mapHint img, #mapHint .hint-photo")).to_have_count(0)
        if value == "0":
            expect(loc("#hintPlot")).to_have_count(0)
        elif value == "max":
            assert plot_lines(p) >= 12
            assert len(loc("#hintPlot").text_content()) > 220
        else:
            assert plot_lines(p) == int(value)
    p.mouse.move(x, y)
    expect(loc("#mapHint strong")).to_have_text(name)
    visible_photo(p, "#mapHint img")
    assert plot_lines(p) > 4
    px, py = p.evaluate("id => {const p=atlasMap.index.get(id);return [p.sx,p.sy]}", film_id)
    p.mouse.wheel(0, -300)
    p.wait_for_function("atlasMap.zoom>1.4 && !atlasMap.frame")
    ax, ay = p.evaluate("id => {const p=atlasMap.index.get(id);return [p.sx,p.sy]}", film_id)
    assert math.hypot(px-ax, py-ay) < 4, (px, py, ax, ay)
    x0 = p.evaluate("atlasMap.x")
    p.mouse.down()
    p.mouse.move(x-80, y-20, steps=6)
    p.mouse.up()
    assert p.evaluate("atlasMap.x") > x0
    assert p.evaluate("!active && !atlasTabs.ids.length")
    p.mouse.wheel(0, 900)
    p.wait_for_function("atlasMap.zoom===1 && !atlasMap.frame")
    expect(loc("#mapMarkers .map-marker").first).to_be_visible()
    x, y, film_id, name = point(p)
    p.mouse.click(x, y)
    expect(loc("#detailTitle")).to_have_text(name)
    expect(loc("#atlasWindow")).to_be_visible()
    p.locator('[data-atlas="minimize"]').click()
    loc('[data-atlas="overview"]').last.click()
    mapped(p)
    for movie_id, modifiers in [(747, ["Shift"]), (1876, ["Control"]), (747, ["Shift"])]:
        loc(f'#mapStrip [data-open="{movie_id}"]').click(modifiers=modifiers)
    loc('#mapStrip [data-open="3116"]').click(button="middle")
    expect(loc("#atlasWindow")).to_be_hidden()
    assert p.evaluate("atlasTabs.ids.slice(-3).join(',')==='747,1876,3116'"), p.evaluate("atlasTabs.ids")
    expect(loc("#tabCount")).to_have_text("4")
    loc('#mapStrip [data-open="747"]').click()
    expect(loc("#detailTitle")).to_have_text("О любви")
    expect(loc("#sheet .photo-thumb")).to_have_count(7)
    expect(loc("#sheet .near-film[data-open='1950']")).to_contain_text("скульптор, профессия")
    visible_photo(p)
    loc('#sheet [data-photo-step="1"]').click()
    visible_photo(p)
    loc('#sheet [data-enlarge]').click()
    expect(loc("#dialog .gallery")).to_have_attribute("data-index", "1")
    press("ArrowRight")
    expect(loc("#dialog .gallery")).to_have_attribute("data-index", "2")
    assert loc("#dialog figcaption a").first.get_attribute("href").startswith("https://")
    visible_photo(p, "#dialog .photo-frame img")
    press("Escape")
    expect(loc("#dialog")).to_be_hidden()
    press("b")
    press("w")
    assert p.evaluate("!!(saved(747)&&movie(747).watched)")
    loc('#sheet [data-scroll="profile"]').click()
    loc('#sheet #rating').select_option('8')
    loc("#my-review").fill("Сохранить перед сменой вкладки")
    old_scroll = p.evaluate("$('sheet').scrollTop")
    loc("#mapTab-1876").click()
    expect(loc("#detailTitle")).to_have_text("Солярис")
    assert p.evaluate("movie(747).review==='Сохранить перед сменой вкладки' && movie(747).rating===8")
    press("ArrowLeft")
    expect(loc("#detailTitle")).to_have_text("О любви")
    expect(loc("#my-review")).to_have_value("Сохранить перед сменой вкладки")
    expect(loc("#sheet .gallery")).to_have_attribute("data-index", "2")
    assert abs(p.evaluate("$('sheet').scrollTop")-old_scroll) < 12
    win = loc("#atlasWindow")
    rect = win.bounding_box()
    bar = loc("#dragWindow").bounding_box()
    p.mouse.move(bar["x"]+45, bar["y"]+15)
    p.mouse.down()
    p.mouse.move(bar["x"]-75, bar["y"]+30, steps=4)
    p.mouse.up()
    assert win.bounding_box()["x"] < rect["x"]-80
    grip = loc("#resizeWindow").bounding_box()
    p.mouse.move(grip["x"]+15, grip["y"]+15)
    p.mouse.down()
    p.mouse.move(grip["x"]+84, grip["y"]-20, steps=3)
    p.mouse.up()
    assert win.bounding_box()["width"] > rect["width"]+40
    press("f")
    p.wait_for_function("$('atlasWindow').clientWidth===innerWidth && $('atlasWindow').clientHeight===innerHeight")
    press("]")
    expect(loc("#detailTitle")).to_have_text("Солярис")
    press("Escape")
    expect(win).to_be_visible()
    loc('[data-atlas="tab-list"]').click()
    loc('[data-atlas="tab-folder"]').click()
    loc("#assignNew").fill("С карты")
    loc("#assignForm .dark").click()
    assert p.evaluate("atlasTabs.ids.every(id=>allFolders(id).some(f=>f.name==='С карты'))")
    loc('#windowBar [data-atlas="close"]').click()
    expect(loc("#detailTitle")).to_have_text("Зеркало")
    press("Escape")
    expect(win).to_be_hidden()
    expect(loc("#tabCount")).to_have_text("3")
    loc("#showTabs").click()
    expect(loc("#detailTitle")).to_have_text("Зеркало")
    p.reload()
    mapped(p)
    expect(size).to_have_value("max")
    expect(loc("#detailTitle")).to_have_text("Зеркало")
    expect(loc("#tabCount")).to_have_text("3")
    loc('[data-atlas="tab-list"]').click()
    loc('[data-atlas="clear-tabs"]').click()
    expect(win).to_be_hidden()
    expect(loc("#tabCount")).to_have_text("0")
    loc('[data-atlas="overview"]').last.click()
    loc('[data-atlas="time"]').click()
    assert p.evaluate("atlasMap.time && atlasMap.items.length===16723")
    loc("#mapYears").select_option("5")
    loc("#mapPics").click()
    assert p.evaluate("atlasMap.items.length>100 && atlasMap.items.every(d=>d.year>=1960 && d.year<1970 && filmPhotos(d.id).length)")
    loc("#mapReset").click()
    loc('[data-atlas="clouds"]').click()
    loc("#mapFilters").click()
    expect(loc("#filters")).to_be_visible()
    loc("#status").select_option("seen")
    loc("#showResults").click()
    p.wait_for_function("atlasMap.items.length===1 && atlasMap.items[0].id===747")
    loc("#mapReset").click()
    press("/")
    loc("#q").fill("Люб")
    expect(loc("#mapMatches .match-film").first).to_be_visible()
    assert p.evaluate("atlasMap.items.length>300")
    loc("#where").select_option("title")
    loc("#q").fill("О любви")
    expect(loc("#mapMatches .match-film b").first).to_have_text("О любви")
    press("Enter")
    expect(loc("#detailTitle")).to_have_text("О любви")
    expect(loc("#my-review")).to_have_value("Сохранить перед сменой вкладки")
    loc('#sheet .sheetbar [data-atlas="locate"]').click()
    assert p.evaluate("atlasMap.pin===747 && atlasMap.zoom>1 && !active")
    press("m")
    expect(loc("#atlas")).to_be_hidden()
    expect(loc("#finder #q")).to_have_value("О любви")
    loc('#films [data-open="747"]').click()
    expect(loc("#detailTitle")).to_have_text("О любви")
    expect(loc("#my-review")).to_have_value("Сохранить перед сменой вкладки")
    loc('#sheet .intro [data-atlas="locate"]').click()
    mapped(p)
    assert p.evaluate("atlasMap.pin===747 && !active && atlasMap.group===0")
    loc("#mapReset").click()
    loc('#mapGroup').select_option("13")
    loc('[data-atlas="table-group"]').click()
    assert p.evaluate("!atlasOpen && rows.length>0 && rows.every(d=>d.mapPoint[0]===13)")
    loc("#reset").click()
    loc("#openAtlas").click()
    loc("#mapCatalogue").click()
    loc('[data-catalogue="open"]').click()
    assert p.evaluate("atlasMap.items.length===8734 && atlasMap.items.every(withinCatalogue)")
    loc("#mapCatalogue").click()
    loc('[data-catalogue="all"]').click()
    assert p.evaluate("atlasMap.items.length===16723 && rows.length===22880")
    loc("#mapFilters").click()
    loc("#scope").select_option("review")
    loc("#showResults").click()
    expect(loc("#mapEmpty")).to_contain_text("нет координат")
    assert p.evaluate("!atlasMap.items.length && rows.length===6157")
    assert not errors, errors
    p.context.close()
    print("PASS  Film hover, mouse zoom, panning, galleries, window, tabs, diary, filters and catalogues", flush=True)


def many_tabs(browser, url):
    """Open 100 distinct visible points with actual clicks and navigate to both ends."""
    p, errors = launch(browser, url)
    p.locator("#openAtlas").click()
    p.locator("#collectTabs").click()
    mapped(p)
    points=p.evaluate("""() => {
        const r=$('mapCanvas').getBoundingClientRect(), taken=new Set(), result=[];
        for (const pt of atlasMap.visible) {
            const x=Math.floor(pt.sx+r.x), y=Math.floor(pt.sy+r.y);
            if (document.elementFromPoint(x,y)!==$('mapCanvas')) continue;
            const near=nearestMapPoint(x-r.x,y-r.y,9);
            if (near && !taken.has(near.d.id)) {
                taken.add(near.d.id);
                result.push([x,y,near.d.id]);
                if (result.length===100) return result;
            }
        }
    }""")
    for x, y, _ in points:
        p.mouse.click(x, y)
    assert p.evaluate("atlasTabs.ids") == [i for x, y, i in points]
    p.locator("#showTabs").click()
    p.locator("#maximizeTabs").click()
    p.locator(f"#mapTab-{points[0][2]}").focus()
    p.keyboard.press("End")
    expect(p.locator("#detailTitle")).to_have_text(p.evaluate("byId.get(atlasTabs.ids.at(-1)).title"))
    assert p.evaluate("""() => {
        const tab=document.querySelector('.atlas-tab.current').getBoundingClientRect();
        return tab.left>=0 && tab.right<=innerWidth;
    }""")
    p.locator('[data-atlas="tab-list"]').click()
    expect(p.locator("#dialog .tab-list-item")).to_have_count(100)
    p.locator("#dialog .tab-list-item").first.locator(".btn").click()
    p.wait_for_function("active.id===atlasTabs.ids[0]")
    assert not errors, errors
    p.context.close()
    print("PASS  100 films opened in order, last and first tabs accessible", flush=True)


def mobile(browser, url):
    p, errors = launch(browser, url, mobile=True)
    loc = p.locator
    loc("#syncBtn").tap()
    loc("#dialog [data-map-lines]").select_option("2")
    p.keyboard.press("Escape")
    loc("#openAtlas").tap()
    mapped(p)
    expect(loc("#mapPlotLines")).to_have_value("2")
    for w,h in [(320,568), (360,690), (844,390), (768,1024), (390,844)]:
        p.set_viewport_size({"width": w, "height": h})
        p.wait_for_function("!atlasMap.frame && atlasMap.w===innerWidth")
        assert p.evaluate("""() => {
          const rects = $$('#mapNames span').map(b=>b.getBoundingClientRect());
          return rects.length===18 && rects.every((r,i)=>r.left>=0 && r.right<=innerWidth &&
            rects.slice(i+1).every(q=>q.left>=r.right || q.right<=r.left || q.bottom<=r.top || q.top>=r.bottom)) &&
            ['.map-bar','.map-filters','.map-status','.map-zoom'].every(sel=>{
              const el=document.querySelector(sel);
              return el.scrollWidth<=el.clientWidth+1;
            });
        }"""), (w,h)
    loc('.map-name[data-group="0"]').tap()
    expect(loc("#mapGroup")).to_have_value("0")
    if browser.browser_type.name == "chromium":
        cdp=p.context.new_cdp_session(p)
        def touch(kind, pts):
            cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [
                {"x": x, "y": y, "id": i} for i,(x,y) in enumerate(pts)]})
        touch("touchStart", [(130,360),(221,360)])
        for step in range(1,6):
            touch("touchMove", [(130-step*12,360),(221+step*12,360)])
        touch("touchEnd", [])
        p.wait_for_function("atlasMap.zoom>1.7 && !active && !atlasTabs.ids.length")
        loc("#mapScale").tap()
    loc("#mapGroupBack").tap()
    loc("#collectTabs").tap()
    for i in [747,1876,3116,747]:
        loc(f'#mapStrip [data-open="{i}"]').tap()
    expect(loc("#tabCount")).to_have_text("3")
    expect(loc("#atlasWindow")).to_be_hidden()
    loc("#showTabs").tap()
    expect(loc("#detailTitle")).to_have_text("О любви")
    loc("#maximizeTabs").tap()
    assert p.evaluate("$('atlasWindow').offsetWidth===innerWidth && $('sheet').scrollWidth===$('sheet').clientWidth")
    loc('#sheet [data-step="1"]').tap()
    expect(loc("#detailTitle")).to_have_text("Солярис")
    loc('#sheet [data-save]').tap()
    assert p.evaluate("saved(1876)")
    loc('#sheet [data-watched]').first.tap()
    assert p.evaluate("!!movie(1876).watched")
    loc('[data-atlas="minimize"]').tap()
    loc('[data-atlas="exit"]').tap()
    assert p.evaluate("!atlasOpen && !active && document.documentElement.scrollWidth<=innerWidth")
    loc("#viewSaved").tap()
    expect(loc("#films tr")).to_have_count(1)
    loc('#films [data-open="1876"]').tap()
    expect(loc("#detailTitle")).to_have_text("Солярис")
    visible_photo(p)
    assert not errors, errors
    p.context.close()
    print("PASS  Responsive labels, touch, background tabs, full screen and library", flush=True)


def offline(browser, site):
    with served(site) as url:
        p, errors = launch(browser, url, offline=True)
        p.wait_for_function("navigator.serviceWorker.controller!==null", timeout=60000)
        p.goto(url+"#map-747")
        mapped(p)
        expect(p.locator("#detailTitle")).to_have_text("О любви")
        visible_photo(p)
        p.locator('#sheet [data-photo="4"]').click()
        visible_photo(p)
        p.wait_for_function("""async () => {
          return !!await caches.match(document.querySelector('#sheet .photo-frame img').src);
        }""")
    # The HTTP listener is gone for every engine. Chromium can additionally
    # simulate offline mode without disabling service worker navigation.
    if browser.browser_type.name == "chromium":
        p.context.set_offline(True)
    p.reload()
    mapped(p)
    expect(p.locator("#detailTitle")).to_have_text("О любви")
    visible_photo(p)
    p.locator('#sheet [data-photo="4"]').click()
    visible_photo(p)
    p.locator('[data-atlas="minimize"]').click()
    p.locator('#mapGroupBack').click()
    p.locator('.map-name[data-group="0"]').hover()
    visible_photo(p, "#mapHint img")
    p.locator('#mapStrip [data-open="1876"]').click()
    expect(p.locator("#detailTitle")).to_have_text("Солярис")
    visible_photo(p)
    assert not errors, errors
    p.context.close()
    print("PASS  Deep link and reload after server shutdown, preloaded and on-demand picture caches", flush=True)


def portable(browser, path):
    with browser.new_page() as p:
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.on("request", lambda req: errors.append(req.url) if req.url.startswith(("https:", "http:")) else None)
        p.goto(path.resolve().as_uri()+"#map", timeout=90000)
        mapped(p)
        p.locator('.map-name[data-group="0"]').hover()
        visible_photo(p, "#mapHint img")
        p.locator('#mapStrip [data-open="747"]').click()
        visible_photo(p)
        for i in range(7):
            p.locator(f'#sheet [data-photo="{i}"]').click()
            visible_photo(p)
            assert p.locator("#sheet .photo-frame img").get_attribute("src").startswith("data:image/webp;base64,")
        assert not errors, errors
        print(f"PASS  Embedded pictures without requests in {path}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=PUBLIC)
    parser.add_argument("--browser", choices=["chromium","firefox","webkit"], default="chromium")
    parser.add_argument("--executable")
    parser.add_argument("--only", choices=["desktop","mobile","offline","portable","many"])
    parser.add_argument("--html", type=Path, nargs="+")
    args=parser.parse_args()
    with sync_playwright() as pw, served(args.site) as url:
        browser=getattr(pw,args.browser).launch(executable_path=args.executable)
        try:
            if args.only in (None, "desktop"):
                desktop(browser,url)
            if args.only == "many" or (not args.only and args.browser == "chromium"):
                many_tabs(browser,url)
            if args.only in (None, "mobile"):
                mobile(browser,url)
            if args.only in (None, "offline"):
                offline(browser,args.site)
            if args.only in (None, "portable"):
                for path in args.html or []:
                    portable(browser,path)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
