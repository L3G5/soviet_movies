'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/library.js');
const search = require('../src/search.js');
const copy = (doc) => L.unpack(L.pack(doc));
const note = 'movie:747:note',
  rating = 'movie:747:rating',
  day = 'movie:747:watched',
  member = 'member:weekend:747';

test('short Russian substrings, boundaries, quotes, spelling and extra indexes', () => {
  const find = (input, field = 'all', fuzzy = false) => {
    const d = {
      t: 'о любви',
      search: {
        title: 'о любви',
        cast: 'лебедев',
        director: 'михаил богин',
        plot: 'елка зеленая',
        personal: 'на выходные',
      },
    };
    return search.rank(d, search.compile(input, fuzzy), field);
  };
  assert.ok(find('Люб') > 0);
  assert.ok(find('юбв') > 0);
  assert.ok(find('Люб бог') > 0);
  assert.ok(find('люб', 'title') > find('леб', 'cast'));
  assert.ok(find('«О любви»', 'title') > 0);
  assert.equal(find('"люб"'), -1);
  assert.equal(find('люб', 'plot'), -1);
  assert.ok(find('Ёлка', 'plot') > 0);
  assert.ok(find('выходн', 'personal') > 0);
  assert.ok(find('Богни', 'director', true) > 0);
  assert.equal(find('Богни', 'director', false), -1);
  assert.ok(search.compile('Cjkzhbc').highlight.includes('солярис'));
  assert.ok(search.compile('Tarkovskiy').highlight.includes('тарковский'));
  assert.ok(search.compile('Lyubov').highlight.includes('любов'));
  assert.ok(search.near('любвь', 'любовь'));
  assert.equal(search.near('общий', 'разный'), false);
});

test('serializer round-trips all fields, including a bulk edit and a tombstone', () => {
  const doc = L.blank(),
    values = {
      [note]: 'Тихий вечер',
      [day]: '2024-02-29',
      [rating]: 8,
      'movie:747:review': 'Понравился свет',
      'folder:weekend': 'На выходные',
      'movie:747:fix.title': 'Исправлено',
      'preset:one': { name: 'Комедии', query: { facets: { genre: { include: ['комедия'] } } } },
      'pref:columnsMobile': [{ key: 'title', width: 258 }],
      'pref:theme': 'dark',
    };
  for (let n = 1; n <= 23000; n++) values['member:weekend:' + n] = true;
  L.commit(doc, values, 'desktop');
  L.commit(doc, { [member]: null }, 'phone');
  const other = copy(doc);
  assert.deepEqual(other, doc);
  assert.ok(L.pack(doc).length < 1000000);
  const profile = L.indexes(other);
  assert.equal(profile.folders.get('weekend').ids.size, 22999);
  assert.equal(profile.movies.get(747).watched, '2024-02-29');
  assert.equal(profile.movies.get(747).review, 'Понравился свет');
  assert.equal(profile.prefs.theme, 'dark');
  assert.equal(profile.presets.get('one').name, 'Комедии');
  assert.equal(profile.folders.get('saved').ids.size, 0);
});

test('wall clock drift cannot override a causally newer edit', () => {
  const a = L.blank();
  L.commit(a, { [rating]: 5, [note]: 'начало' }, 'computer', 100000);
  const b = copy(a);
  L.commit(b, { [rating]: 8 }, 'mobile', 1);
  L.commit(a, { [day]: '1999-07-15' }, 'computer', 200000);
  const plan = L.merge([a, b]);
  assert.deepEqual(plan.conflicts, []);
  assert.equal(L.value(plan.proposed, rating), 8);
  assert.equal(L.value(plan.proposed, day), '1999-07-15');
  assert.deepEqual(L.merge([b, a]).proposed, plan.proposed);
});

test('concurrent writes require a choice, including deletion. A resolved merge survives stale replicas', () => {
  const a = L.blank();
  L.commit(a, { [rating]: 5, [note]: 'первый' }, 'computer', 1);
  const b = copy(a),
    c = copy(a);
  L.commit(b, { [rating]: 8, [note]: 'второй' }, 'mobile', 2);
  L.commit(a, { [rating]: null, [note]: 'другой' }, 'computer', 800000);
  L.commit(c, { [rating]: 6, [note]: 'третий' }, 'tablet', 2);
  const plan = L.merge([a, b, c]);
  assert.equal(plan.conflicts.length, 2);
  assert.equal(plan.conflicts[0].options.length, 3);
  assert.throws(() => L.resolve(plan, { [rating]: null }, 'computer'));
  const result = L.resolve(plan, { [rating]: null, [note]: 'общий отзыв' }, 'computer', 900000);
  assert.equal(L.value(result, note), 'общий отзыв');
  assert.equal(L.value(result, rating), null);
  assert.equal(L.merge([a, result, c, b]).conflicts.length, 0);
  assert.deepEqual(L.merge([copy(result), c]).proposed, result);
});

test('concurrent identical changes merge once. Removing a folder versus adding a film prompts', () => {
  const a = L.blank(),
    key = 'folder:weekend';
  L.commit(a, { [key]: 'Выходные' }, 'computer');
  const b = copy(a);
  L.commit(a, { [day]: '2021-10-01', [key]: null }, 'computer');
  L.commit(b, { [day]: '2021-10-01', [member]: true }, 'mobile');
  const plan = L.merge([a, b]);
  assert.deepEqual(
    plan.conflicts.map((x) => x.key),
    [key]
  );
  assert.equal(plan.conflicts[0].deletedFolder, true);
  const kept = L.resolve(plan, { [key]: 'Выходные' }, 'computer');
  assert.ok(L.indexes(kept).folders.get('weekend').ids.has(747));
  const deleted = L.resolve(L.merge([a, b]), { [key]: null }, 'computer');
  assert.equal(L.value(deleted, member), null);
  assert.equal(L.merge([b, copy(deleted)]).conflicts.length, 0);
});

test('malformed backups, invalid dates and unknown properties fail before mutation', () => {
  const a = L.blank();
  for (const data of [
    { [note]: 'не сохранить', [rating]: 11 },
    { [day]: '2023-02-29' },
    { [day]: 'abcd' },
    { 'folder: bad': 'a' },
    { 'movie:-1:rating': 1 },
  ]) {
    assert.throws(() => L.commit(a, data, 'a'));
    assert.deepEqual(a, L.blank());
  }
  for (const data of [{}, null, { version: 0 }, 'bad']) {
    assert.throws(() => L.unpack(data));
  }
  L.commit(a, { [rating]: 7 }, 'a');
  const broken = JSON.parse(L.pack(a));
  broken.clock.a = 0;
  assert.throws(() => L.unpack(broken));
});

test('keep both IDs for identical independent writes until both have been observed', () => {
  const a = L.blank(),
    b = L.blank(),
    c = L.blank();
  L.commit(a, { [note]: 'А' }, 'a', 100);
  L.commit(b, { [note]: 'А' }, 'b', 200);
  L.commit(c, { [note]: 'А' }, 'c', 300);
  const joined = copy(L.merge([a, b, c]).proposed);
  assert.deepEqual(joined, L.merge([c, L.merge([b, a]).proposed]).proposed);
  // A change that observed only b and c still races with a.
  const partial = L.merge([b, c]).proposed;
  L.commit(partial, { [note]: 'Б' }, 'b', 400);
  const plan = L.merge([joined, partial]);
  assert.deepEqual(
    plan.conflicts.map((x) => x.key),
    [note]
  );
  const decided = L.resolve(plan, { [note]: 'Б' }, 'a');
  assert.deepEqual(L.merge([decided, a, b, c, partial, joined]).proposed, decided);
  assert.equal(L.merge([decided, a, b, c, partial, joined]).conflicts.length, 0);
  const damaged = JSON.parse(L.pack(joined));
  damaged.also[0][3].push('movie:747:rating');
  assert.throws(() => L.unpack(damaged));
});

test('reconcile six active replicas and stale backups without losing an independent edit', () => {
  let seed = 71;
  const rand = (n) => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  const fields = [note, 'movie:747:review', 'movie:1876:note'];
  // A larger deterministic stress pass can be run with KINO_MERGE_TRIALS=800.
  const trials = Number(process.env.KINO_MERGE_TRIALS || 30);
  for (let trial = 0; trial < trials; trial++) {
    const docs = Array.from({ length: 6 }, () => L.blank()),
      archive = [];
    for (let n = 0; n < 240; n++) {
      const i = rand(6),
        actor = 'act' + i,
        d = docs[i];
      if (rand(11) < 5) L.commit(d, { [fields[rand(3)]]: ['a', 'b', null, 'c'][rand(4)] }, actor, n + 1);
      else {
        const inputs = [d, docs[rand(6)], docs[rand(6)]];
        if (archive.length && rand(3) === 0) inputs.push(archive[rand(archive.length)]);
        const plan = L.merge(inputs);
        const decisions = Object.fromEntries(
          plan.conflicts.map((c) => [c.key, c.options[rand(c.options.length)].value])
        );
        docs[i] = L.resolve(plan, decisions, actor, n + 1);
        if (rand(5) === 0) archive.push(copy(docs[i]));
      }
    }
    const final = L.merge(docs);
    const resolved = L.resolve(
      final,
      Object.fromEntries(final.conflicts.map((c) => [c.key, c.options[0].value])),
      'end'
    );
    const merged = L.merge([copy(resolved), ...docs, ...archive]);
    assert.deepEqual(merged.conflicts, []);
    assert.deepEqual(merged.proposed, resolved);
  }
});
