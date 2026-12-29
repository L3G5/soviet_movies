'use strict';

// A full replica contains a version vector and one observed edit per field.
// Group edits on disk to make "select all" inexpensive. Deletion is an edit
// with a null value, so a device returning after months cannot undo it.
const FilmLibrary = (() => {
  const version = 3;
  const id = '[a-zA-Z0-9_-]{1,64}';
  const keyPattern = new RegExp(
    '^(?:movie:[1-9][0-9]{0,14}:(?:watched|rating|note|review|fix\\.(?:title|year|duration|directors|studios|genres|synopsis))' +
      '|member:' +
      id +
      ':[1-9][0-9]{0,14}|(?:folder|preset|layout):' +
      id +
      '|pref:(?:columnsDesktop|columnsMobile|theme|split|density))$'
  );
  const actorPattern = new RegExp('^' + id + '$');
  const positive = (n) => Number.isSafeInteger(n) && n > 0;
  const own = (o, name) => Object.prototype.hasOwnProperty.call(o, name);
  const blank = () => ({ clock: Object.create(null), cells: Object.create(null) });
  const uid = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const value = (doc, key) => doc.cells[key]?.[0] ?? null;
  const date = (d) =>
    /^\d{4}-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().slice(0, 10) === d;
  function sane(v, depth = 0) {
    if (depth > 7) return false;
    if (Array.isArray(v)) return v.length < 10000 && v.every((item) => sane(item, depth + 1));
    if (v && typeof v === 'object') {
      return Object.keys(v).every(
        (k) => !['constructor', 'prototype', '__proto__'].includes(k) && sane(v[k], depth + 1)
      );
    }
    return v === null || ['string', 'number', 'boolean'].includes(typeof v);
  }
  function valid(key, v) {
    if (!keyPattern.test(key)) return false;
    if (v === null) return true;
    const name = (s) => typeof s === 'string' && !!s.trim() && s.length <= 100;
    const columns = (a) =>
      Array.isArray(a) &&
      a.length <= 50 &&
      a.every(
        (x) =>
          x &&
          typeof x.key === 'string' &&
          /^[a-zA-Z_]{1,30}$/.test(x.key) &&
          Number.isFinite(x.width) &&
          x.width >= 32 &&
          x.width <= 900
      );
    if (key.startsWith('member:')) return v === true;
    if (key.startsWith('folder:')) return key !== 'folder:saved' && name(v);
    if (key.startsWith('preset:'))
      return name(v.name) && v.query && typeof v.query === 'object' && sane(v.query);
    if (key.startsWith('layout:'))
      return name(v.name) && columns(v.columns) && ['Desktop', 'Mobile'].includes(v.device);
    if (key.startsWith('pref:columns')) return columns(v);
    if (key === 'pref:theme') return ['auto', 'light', 'dark'].includes(v);
    if (key === 'pref:split') return Number.isFinite(v) && v >= 28 && v <= 68;
    if (key === 'pref:density') return ['normal', 'compact'].includes(v);
    if (key.endsWith(':watched')) return typeof v === 'string' && date(v);
    if (key.endsWith(':rating')) return positive(v) && v <= 10;
    if (key.endsWith(':fix.year')) return Number.isInteger(v) && v >= 1918 && v <= 1991;
    if (key.endsWith(':fix.duration')) return Number.isFinite(v) && v > 0 && v <= 100000;
    return typeof v === 'string' && v.length <= 50000;
  }
  function commit(doc, changes, actor, when = Date.now(), force = false) {
    if (!actorPattern.test(actor) || !positive(when)) throw Error('Неверные данные устройства.');
    const edits = Object.entries(changes).filter(([k, v]) => force || !equal(value(doc, k), v));
    for (const [k, v] of edits) if (!valid(k, v)) throw Error('Неверное значение поля «' + k + '».');
    if (!edits.length) return false;
    const count = (doc.clock[actor] || 0) + 1;
    doc.clock[actor] = count;
    for (const [k, v] of edits) doc.cells[k] = [v, actor, count, when];
    return true;
  }
  function pack(doc) {
    const edits = new Map();
    for (const [key, [v, actor, n, t]] of Object.entries(doc.cells)) {
      const stamp = actor + ':' + n;
      if (!edits.has(stamp)) edits.set(stamp, [actor, n, t, {}]);
      edits.get(stamp)[3][key] = v;
    }
    return JSON.stringify({
      format: 'kino-sssr-library',
      version,
      clock: doc.clock,
      edits: [...edits.values()],
    });
  }
  function unpack(input) {
    const data = typeof input === 'string' ? JSON.parse(input) : input;
    const bad = () => {
      throw Error('Неверный формат или версия библиотеки. Изменения не внесены.');
    };
    if (
      !data ||
      data.format !== 'kino-sssr-library' ||
      data.version !== version ||
      !Array.isArray(data.edits) ||
      !data.clock ||
      typeof data.clock !== 'object' ||
      Array.isArray(data.clock)
    )
      bad();
    const doc = blank();
    for (const [writer, n] of Object.entries(data.clock)) {
      if (!actorPattern.test(writer) || !positive(n) || n >= Number.MAX_SAFE_INTEGER) bad();
      doc.clock[writer] = n;
    }
    for (const entry of data.edits) {
      if (!Array.isArray(entry) || entry.length !== 4) bad();
      const [writer, n, t, changes] = entry;
      if (
        typeof writer !== 'string' ||
        !positive(n) ||
        !positive(t) ||
        t > 8640000000000000 ||
        !doc.clock[writer] ||
        doc.clock[writer] < n ||
        !changes ||
        typeof changes !== 'object'
      )
        bad();
      for (const [k, v] of Object.entries(changes)) {
        if (own(doc.cells, k) || !valid(k, v)) bad();
        doc.cells[k] = [v, writer, n, t];
      }
    }
    return doc;
  }
  // Causality, never wall clock, determines which changes are newer.
  // Check all heads together, including uploads by two devices at once.
  function merge(docs) {
    const proposed = blank(),
      conflicts = [],
      keys = new Set();
    for (const doc of docs) {
      for (const [actor, n] of Object.entries(doc.clock))
        proposed.clock[actor] = Math.max(proposed.clock[actor] || 0, n);
      for (const key of Object.keys(doc.cells)) keys.add(key);
    }
    for (const key of keys) {
      const options = [];
      docs.forEach((doc, source) => {
        const edit = doc.cells[key];
        if (!edit) return;
        const [v, actor, n, time] = edit;
        if (
          docs.some((other) => {
            if ((other.clock[actor] || 0) < n) return false;
            const latest = other.cells[key];
            if (!latest) throw Error('Неполная копия библиотеки. Проверьте резервный файл.');
            if (latest[1] === actor && latest[2] === n) {
              if (!equal(latest[0], v)) throw Error('Две разные правки с одинаковым номером.');
              return false;
            }
            return true;
          })
        )
          return;
        const prior = options.find((o) => equal(o.value, v));
        if (!prior) options.push({ value: v, actor, n, time, source });
        else if (actor > prior.actor) Object.assign(prior, { actor, n, time });
      });
      if (!options.length) throw Error('Противоречивые версии библиотеки. Загрузка отменена.');
      if (options.length > 1) conflicts.push({ key, options });
      const winner = options[0];
      proposed.cells[key] = [winner.value, winner.actor, winner.n, winner.time];
    }
    // Deleting a folder concurrent with a new membership deserves a choice.
    const seen = new Set(conflicts.map((c) => c.key));
    for (const k of keys)
      if (k.startsWith('member:') && (value(proposed, k) || seen.has(k))) {
        const [, fid] = k.split(':'),
          key = 'folder:' + fid;
        if (fid === 'saved' || value(proposed, key) || seen.has(key)) continue;
        const options = [];
        docs.forEach((doc, source) => {
          const cell = doc.cells[key];
          if (cell && !options.some((o) => o.value === cell[0]))
            options.push({ value: cell[0], source, time: cell[3] });
        });
        if (options.length < 2) throw Error('В резервном файле отсутствует папка.');
        conflicts.push({ key, options, deletedFolder: true });
        seen.add(key);
      }
    return { proposed, conflicts };
  }
  function resolve(plan, decisions, actor, now = Date.now()) {
    const changes = {};
    for (const conflict of plan.conflicts) {
      const k = conflict.key;
      if (!own(decisions, k)) throw Error('Нужно выбрать версию каждой правки.');
      changes[k] = decisions[k];
    }
    // A folder deletion must clear all memberships, independent of the
    // order in which conflicts were displayed or resolved.
    for (const k of Object.keys(changes)) {
      if (k.startsWith('folder:') && changes[k] === null) {
        const prefix = 'member:' + k.slice(7) + ':';
        for (const m of Object.keys(plan.proposed.cells)) if (m.startsWith(prefix)) changes[m] = null;
      }
    }
    commit(plan.proposed, changes, actor, now, true);
    return plan.proposed;
  }
  function indexes(doc) {
    const movies = new Map(),
      folders = new Map([['saved', { id: 'saved', name: 'Избранное', ids: new Set() }]]);
    const presets = new Map(),
      layouts = new Map(),
      prefs = {};
    for (const [key, [v]] of Object.entries(doc.cells)) {
      if (v === null) continue;
      const [kind, id, field] = key.split(':');
      if (kind === 'movie') {
        if (!movies.has(+id)) movies.set(+id, {});
        movies.get(+id)[field] = v;
      } else if (kind === 'folder' && id !== 'saved') folders.set(id, { id, name: v, ids: new Set() });
      else if (kind === 'preset') presets.set(id, v);
      else if (kind === 'layout') layouts.set(id, v);
      else if (kind === 'pref') prefs[id] = v;
    }
    for (const [key, [v]] of Object.entries(doc.cells))
      if (v && key.startsWith('member:')) {
        const [, id, film] = key.split(':');
        folders.get(id)?.ids.add(+film);
      }
    return { movies, folders, presets, layouts, prefs };
  }
  return { blank, pack, unpack, merge, commit, resolve, value, uid, indexes, date, equal };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = FilmLibrary;
