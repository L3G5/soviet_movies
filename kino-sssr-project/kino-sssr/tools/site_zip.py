#!/usr/bin/env python3
"""Export a published catalogue from checked-in files only."""
import argparse
from zipfile import ZipFile, ZIP_DEFLATED

from build import ROOT, read_public, read_expanded, site_files

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expanded", action="store_true", help="Include the supplementary index")
    args = parser.parse_args()
    rows = read_expanded() if args.expanded else read_public()
    files = site_files(rows, public=True)
    dest = ROOT / "build" / ("expanded-site.zip" if args.expanded else "site.zip")
    dest.parent.mkdir(exist_ok=True)
    with ZipFile(dest, "w", compression=ZIP_DEFLATED) as z:
        for name, content in files.items():
            z.writestr(name, content)
    with ZipFile(dest) as z:
        if set(z.namelist()) != set(files) or any(z.read(k) != data for k, data in files.items()):
            raise SystemExit("Site ZIP verification failed")
    print(f"{dest} contains {len(files)} files and {len(rows):,} catalogue records.")
