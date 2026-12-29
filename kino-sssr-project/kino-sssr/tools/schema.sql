-- Relational tables and FTS for the Kino SSSR snapshot.
CREATE TABLE films(
    "id" INTEGER PRIMARY KEY,
    "title" TEXT,
    "year" INTEGER,
    "scope" TEXT,
    "kind" TEXT,
    "original" TEXT,
    "series" TEXT,
    "production" INTEGER,
    "finish" INTEGER,
    "release_year" INTEGER,
    "premiere" TEXT,
    "catalogue_release" TEXT,
    "distribution_year" INTEGER,
    "duration" REAL,
    "color" TEXT,
    "sound" TEXT,
    "synopsis" TEXT,
    "recovery" TEXT,
    "announcement" TEXT,
    "adaptation" TEXT,
    "work_hint" TEXT,
    "audience_millions" REAL,
    "kp_rating" REAL,
    "kp_votes" INTEGER,
    "animated" INTEGER NOT NULL DEFAULT 0,
    "animator_id" INTEGER,
    "announcement_source" TEXT,
    "archive_year" INTEGER,
    "audience_rank" INTEGER,
    "audience_ussr" INTEGER,
    "author_method" TEXT,
    "awards" TEXT,
    "catalogue" TEXT,
    "catalogue_reference" TEXT,
    "color_variants" TEXT,
    "creation" INTEGER,
    "distribution_note" TEXT,
    "distributors" TEXT,
    "duration_seconds" INTEGER,
    "durations" TEXT,
    "enwiki" TEXT,
    "episode_duration" REAL,
    "episodes" TEXT,
    "extra_sources" TEXT,
    "finish_note" TEXT,
    "footage" TEXT,
    "format" TEXT,
    "geocinema" TEXT,
    "imdb" TEXT,
    "imdb_used" INTEGER NOT NULL DEFAULT 0,
    "intro" TEXT,
    "intro_source" TEXT,
    "kino_teatr" TEXT,
    "kp" INTEGER,
    "kp_asof" TEXT,
    "locations" TEXT,
    "long_gap" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "parts" TEXT,
    "poster" TEXT,
    "premiere_unverified" TEXT,
    "preservation" TEXT,
    "production_basis" TEXT,
    "published" TEXT,
    "qid" TEXT,
    "reason" TEXT,
    "release_note" TEXT,
    "restored" TEXT,
    "restored_audio" TEXT,
    "ruwiki" TEXT,
    "serial" INTEGER NOT NULL DEFAULT 0,
    "settings" TEXT,
    "short" INTEGER NOT NULL DEFAULT 0,
    "slogan" TEXT,
    "source_count" INTEGER,
    "soviet_dates" TEXT,
    "subtitles" TEXT,
    "synopsis_en" TEXT,
    "synopsis_en_source" TEXT,
    "synopsis_source" TEXT,
    "tags" TEXT,
    "tags_en" TEXT,
    "technique" TEXT,
    "tmdb" INTEGER,
    "tmdb_release" TEXT,
    "tmdb_type" TEXT,
    "trailers" TEXT,
    "tv" INTEGER NOT NULL DEFAULT 0,
    "vufku" TEXT,
    "watch" INTEGER NOT NULL DEFAULT 0,
    "writer_note" TEXT,
    "year_note" TEXT
);

CREATE TABLE review(id INTEGER PRIMARY KEY,title TEXT,year INTEGER,reason TEXT,record_json TEXT NOT NULL);

CREATE TABLE sources(code TEXT PRIMARY KEY,name TEXT,homepage TEXT,description TEXT);

CREATE TABLE evidence(film_id INTEGER NOT NULL REFERENCES films(id),source TEXT REFERENCES sources(code),url TEXT,source_title TEXT,source_year INTEGER,matched_by TEXT,fields_json TEXT NOT NULL);

CREATE TABLE credits(film_id INTEGER NOT NULL REFERENCES films(id),job TEXT NOT NULL,credit_order INTEGER NOT NULL,person TEXT NOT NULL,character TEXT,PRIMARY KEY(film_id,job,credit_order)) WITHOUT ROWID;

CREATE TABLE characters(film_id INTEGER NOT NULL REFERENCES films(id),person TEXT,character TEXT);

CREATE TABLE literary_works(film_id INTEGER NOT NULL REFERENCES films(id),title TEXT,author TEXT,wikidata TEXT,method TEXT,note TEXT);

CREATE TABLE videos(film_id INTEGER NOT NULL REFERENCES films(id),video_id TEXT,url TEXT,title TEXT,channel TEXT,seconds INTEGER,link_type TEXT,origin TEXT,is_trailer INTEGER);

CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT);

CREATE VIRTUAL TABLE search USING fts5(title, people, text, other, content='', tokenize='unicode61');

CREATE TABLE film_aliases(film_id INTEGER NOT NULL REFERENCES films(id),alias TEXT NOT NULL);

CREATE TABLE film_genres(film_id INTEGER NOT NULL REFERENCES films(id),genre TEXT NOT NULL);

CREATE TABLE film_studios(film_id INTEGER NOT NULL REFERENCES films(id),studio TEXT NOT NULL);

CREATE TABLE film_regions(film_id INTEGER NOT NULL REFERENCES films(id),region TEXT NOT NULL);

CREATE TABLE film_languages(film_id INTEGER NOT NULL REFERENCES films(id),language TEXT NOT NULL);

CREATE TABLE film_countries(film_id INTEGER NOT NULL REFERENCES films(id),country TEXT NOT NULL);

-- INDEXES
CREATE INDEX idx_credits_person on credits(person,job);
CREATE INDEX idx_credits_job on credits(job,film_id);
CREATE INDEX idx_films_year on films(year);
CREATE INDEX idx_films_title on films(title);
CREATE INDEX idx_films_release_year on films(release_year);
CREATE INDEX idx_films_kp on films(kp);
CREATE INDEX idx_films_imdb on films(imdb);
CREATE INDEX idx_films_qid on films(qid);
CREATE INDEX idx_evidence_film_id on evidence(film_id,source);
CREATE INDEX idx_evidence_source on evidence(source,film_id);
CREATE INDEX idx_evidence_url on evidence(url);
CREATE INDEX idx_videos_film_id on videos(film_id);
CREATE INDEX idx_literary_works_film_id on literary_works(film_id);
CREATE INDEX idx_literary_works_author on literary_works(author);
CREATE INDEX idx_characters_film_id on characters(film_id);
CREATE INDEX idx_film_aliases_alias on film_aliases(alias);
CREATE INDEX idx_film_genres_genre on film_genres(genre);
CREATE INDEX idx_film_studios_studio on film_studios(studio);
CREATE INDEX idx_film_regions_region on film_regions(region);
CREATE INDEX idx_film_languages_language on film_languages(language);
CREATE INDEX idx_film_countries_country on film_countries(country);
CREATE INDEX idx_film_aliases_film_id on film_aliases(film_id);
CREATE INDEX idx_film_genres_film_id on film_genres(film_id);
CREATE INDEX idx_film_studios_film_id on film_studios(film_id);
CREATE INDEX idx_film_regions_film_id on film_regions(film_id);
CREATE INDEX idx_film_languages_film_id on film_languages(film_id);
CREATE INDEX idx_film_countries_film_id on film_countries(film_id);
