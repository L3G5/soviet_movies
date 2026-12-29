"""Render all cards, including any private records, with the actual browser code."""
import argparse
from pathlib import Path
from playwright.sync_api import sync_playwright


def cards(browser, file):
    with browser.new_page() as page:
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(file.resolve().as_uri(), timeout=90000)
        page.wait_for_function("extraReady || indexError", timeout=60000)
        assert page.evaluate("extraReady")
        count = page.evaluate("db.length")
        missing = page.evaluate("""async () => {
            const failed=[];
            for(const d of db){
              try {
                const r=await full(d);
                const html=detailBody(corrected(r),d);
                if (!html.includes('id="detailTitle"') || !html.includes('id="writing"')) throw Error('Incomplete');
                for(const key of Object.keys(columnDefs))columnValue(d,key);
              }catch(e){failed.push([d.id,String(e)])}
            }
            return failed;
        }""")
        assert not errors, errors[:5]
        assert not missing, (len(missing), missing[:10])
        print(f"Rendered {count:,} cards and their table cells from {file.name}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", type=Path, nargs="+")
    parser.add_argument("--chromium")
    args = parser.parse_args()
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=args.chromium)
        try:
            for file in args.files:
                cards(browser, file)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
