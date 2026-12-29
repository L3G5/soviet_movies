#!/usr/bin/env python3
"""Export only the open edition. Never walk a local dist, cache or data folder."""
from zipfile import ZipFile, ZIP_DEFLATED

from build import ROOT, read_public, site_files

if __name__ == "__main__":
    files = site_files(read_public(), public=True)
    dest = ROOT / "build" / "site.zip"
    dest.parent.mkdir(exist_ok=True)
    with ZipFile(dest, "w", compression=ZIP_DEFLATED) as z:
        for name, content in files.items():
            z.writestr(name, content)
    with ZipFile(dest) as z:
        if set(z.namelist()) != set(files) or z.testzip():
            raise SystemExit("Site ZIP verification failed")
    print(f"{dest} contains {len(files)} files from the open snapshot.")
