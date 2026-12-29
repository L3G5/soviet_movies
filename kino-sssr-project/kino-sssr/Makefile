PYTHON ?= python3
PORT ?= 8000
.PHONY: public open build verify test check preview personal personal-check personal-preview db sources zip

public:
	$(PYTHON) tools/build.py --expanded --site build/public --output build/expanded.html
open:
	$(PYTHON) tools/build.py --public --output build/open.html
	$(PYTHON) tools/verify.py --public --html build/open.html
verify:
	$(PYTHON) tools/verify.py --expanded --site build/public --html build/expanded.html
test:
	$(PYTHON) -m unittest discover -s tests
	node --test tests/logic.test.js
check: public open test verify
preview: public
	$(PYTHON) -m http.server $(PORT) --bind 127.0.0.1 --directory build/public
zip:
	$(PYTHON) tools/site_zip.py
	$(PYTHON) tools/site_zip.py --expanded

# A personal build requires your own private JSONL inputs.
build: $(if $(wildcard data/kino-sssr.jsonl),personal,public)
personal:
	$(PYTHON) tools/build.py --output dist/index.html --pack build/personal.kino --site build/personal-site
personal-check: personal
	$(PYTHON) tools/verify.py --html dist/index.html --site build/personal-site
personal-preview: personal
	$(PYTHON) -m http.server $(PORT) --bind 127.0.0.1 --directory build/personal-site
db:
	$(PYTHON) tools/rebuild_db.py --output build/kino-sssr.sqlite
sources:
	$(PYTHON) tools/export_sources.py --split
