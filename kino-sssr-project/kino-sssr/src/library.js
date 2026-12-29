'use strict';

// A replica keeps a version vector and the live edit IDs behind each field.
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
  // Two devices may independently choose the same value. A later edit
  // might have observed just one of those choices, so retain both IDs.
  // A cell is [value, writer, count, time, optional additional edit IDs].
  function marks(cell) {
    return [[cell[1], cell[2], cell[3]], ...(cell[4] || [])];
  }
  function cellFor(v, ids) {
    ids.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const result = [v, ...ids[0]];
    if (ids.length > 1) result.push(ids.slice(1));
    return result;
  }
  function pack(doc) {
    const edits = new Map(),
      also = new Map();
    for (const [key, [v, actor, n, t, extra]] of Object.entries(doc.cells)) {
      const stamp = actor + ':' + n;
      if (!edits.has(stamp)) edits.set(stamp, [actor, n, t, {}]);
      edits.get(stamp)[3][key] = v;
      for (const [writer, count, time] of extra || []) {
        const id = writer + ':' + count;
        if (!also.has(id)) also.set(id, [writer, count, time, []]);
        also.get(id)[3].push(key);
      }
    }
    const data = {
      format: 'kino-sssr-library',
      version,
      clock: doc.clock,
      edits: [...edits.values()],
    };
    if (also.size) data.also = [...also.values()];
    return JSON.stringify(data);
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
    function readGroups(groups, additional) {
      if (!Array.isArray(groups)) bad();
      for (const entry of groups) {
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
          typeof changes !== 'object' ||
          Array.isArray(changes) !== additional
        )
          bad();
        if (additional) {
          for (const key of changes) {
            const cell = doc.cells[key];
            if (typeof key !== 'string' || !cell || marks(cell).some(([w]) => w === writer)) bad();
            doc.cells[key] = cellFor(cell[0], [...marks(cell), [writer, n, t]]);
          }
        } else {
          for (const [k, v] of Object.entries(changes)) {
            if (own(doc.cells, k) || !valid(k, v)) bad();
            doc.cells[k] = [v, writer, n, t];
          }
        }
      }
    }
    readGroups(data.edits, false);
    if (own(data, 'also')) readGroups(data.also, true);
    return doc;
  }
  function containsEdit(cell, actor, n) {
    return (cell[1] === actor && cell[2] === n) || cell[4]?.some(([a, k]) => a === actor && k === n);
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
      const options = [],
        survivors = new Map();
      docs.forEach((doc, source) => {
        const edit = doc.cells[key];
        if (!edit) return;
        for (const [actor, n, time] of marks(edit)) {
          const stamp = actor + ':' + n;
          if (survivors.has(stamp)) continue;
          let superseded = false;
          for (const other of docs) {
            if ((other.clock[actor] || 0) < n) continue;
            const latest = other.cells[key];
            if (!latest) throw Error('Неполная копия библиотеки. Проверьте резервный файл.');
            if (!containsEdit(latest, actor, n)) superseded = true;
            else if (!equal(latest[0], edit[0])) throw Error('Две разные правки с одинаковым номером.');
          }
          if (!superseded) survivors.set(stamp, { value: edit[0], actor, n, time, source });
        }
      });
      // Older v3 copies could have independently folded identical writes
      // into different single IDs. In this case no ID survives the join.
      // Keep the alternatives from the most up-to-date whole replicas.
      if (!survivors.size) {
        docs.forEach((doc, source) => {
          const edit = doc.cells[key];
          if (
            !edit ||
            docs.some(
              (other) =>
                Object.entries(doc.clock).every(([w, n]) => (other.clock[w] || 0) >= n) &&
                Object.entries(other.clock).some(([w, n]) => (doc.clock[w] || 0) < n)
            )
          )
            return;
          const [value, actor, n, time] = edit;
          survivors.set(actor + ':' + n, { value, actor, n, time, source });
        });
      }
      for (const item of survivors.values()) {
        const prior = options.find((o) => equal(o.value, item.value));
        const id = [item.actor, item.n, item.time];
        if (prior) prior.ids.push(id);
        else options.push({ ...item, ids: [id] });
      }
      if (!options.length) throw Error('Противоречивые версии библиотеки. Загрузка отменена.');
      if (options.length > 1) conflicts.push({ key, options });
      const winner = options[0];
      proposed.cells[key] = cellFor(winner.value, winner.ids);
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
