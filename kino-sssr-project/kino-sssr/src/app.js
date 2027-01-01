'use strict';
const $ = (id) => document.getElementById(id);
const $$ = (selector, host = document) => Array.from(host.querySelectorAll(selector));
const V = (id) => $(id).value;
const E = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const icon = (id) => '<svg aria-hidden="true"><use href="#i-' + id + '"/></svg>';
const fmtNum = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 }),
  N = (n) => fmtNum.format(n);
const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' }),
  cmp = (x, y) => collator.compare(x, y);
const num = (n, a, b, c) =>
  n % 100 >= 11 && n % 100 <= 14 ? c : n % 10 === 1 ? a : n % 10 > 1 && n % 10 < 5 ? b : c;
const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []),
  join = (v, sep = ', ') => arr(v).join(sep);
const human = (v) =>
  Array.isArray(v)
    ? v.map(human).join(', ')
    : typeof v === 'object' && v
      ? Object.values(v).map(human).join(' ')
      : String(v ?? '');
const { words } = FilmSearch;
const L = FilmLibrary;
const stamp = () => new Date().toISOString();
const today = () => {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const displayDate = (s) => s?.replace(/^(\d{4})-(\d\d)-(\d\d)$/, '$3.$2.$1') || '';
const label = (k) => metadata.names[k] || k;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const uiButton = (attrs, content, title = '', cls = 'btn') =>
  '<button type="button" ' +
  attrs +
  ' class="' +
  cls +
  '"' +
  (title ? ' title="' + E(title) + '" aria-label="' + E(title) + '"' : '') +
  '>' +
  content +
  '</button>';
const isSmall = () => matchMedia('(max-width:800px)').matches;
const friendlyError = (e) =>
  e?.name === 'AbortError'
    ? 'Слишком долго нет ответа. Попробуйте позже.'
    : e?.message || 'Не удалось выполнить действие.';
const idKeys = ['title', 'year', 'duration', 'directors', 'studios', 'genres', 'synopsis'];
const keyMovie = (id, k) => 'movie:' + id + ':' + k;
const member = (fid, id) => 'member:' + fid + ':' + id;
const movie = (id) => lib.movies.get(+id) || {};
const saved = (id) => lib.folders.get('saved').ids.has(+id);
const allFolders = (id) => [...lib.folders.values()].filter((f) => f.ids.has(+id));
const db = [],
  byId = new Map(),
  blockCache = new Map();
const pageSize = 36;
let rows = [],
  shown = [],
  page = 1,
  active = null,
  cursor = null,
  anchor = null,
  selected = new Set(),
  view = 'list';
let query = FilmSearch.compile(''),
  counts = {},
  sort = 'best',
  which = 'year',
  yearMax = 1991,
  drag = null;
let metadata = META,
  privateRows = null,
  extraReady = false,
  indexError = false,
  extraLoading = false,
  appReady = false;
let dialogType = '',
  toastTimer = 0,
  toastAction = null,
  detailToken = 0;
const libraryKey = 'filmoteka-sssr-2026-v3',
  legacyKey = 'filmoteka-sssr-2026-v1';
const writer = L.uid();
let library = L.blank(),
  lib = L.indexes(library),
  lastLocal = '',
  storageProblem = false,
  localBlocked = false;
let savedLocation = 0,
  wasSplit = false,
  filterTimer = 0;
const decoder = new TextDecoder('utf-8', { fatal: true });
function bytesFrom64(encoded) {
  const binary = atob(encoded),
    raw = new Uint8Array(binary.length);
  for (let n = 0; n < raw.length; n++) raw[n] = binary.charCodeAt(n);
  return raw;
}
function unpack(raw) {
  if (typeof raw === 'string') raw = bytesFrom64(raw);
  return JSON.parse(decoder.decode(raw[0] === 31 && raw[1] === 139 ? fflate.gunzipSync(raw) : raw));
}
async function asset(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error('Часть каталога недоступна. Проверьте подключение к интернету.');
  return unpack(new Uint8Array(await response.arrayBuffer()));
}
async function full(record) {
  const d = typeof record === 'object' ? record : byId.get(+record);
  if (!d) throw Error('Карточки нет в этом издании.');
  if (privateRows) return privateRows[d.pos];
  if (!blockCache.has(d.b)) {
    const pending = CONFIG.extra ? asset(BLOCKS[d.b]) : Promise.resolve(unpack(BLOCKS[d.b]));
    blockCache.set(d.b, pending);
    if (blockCache.size > 6) blockCache.delete(blockCache.keys().next().value);
  }
  let chunk;
  try {
    chunk = await blockCache.get(d.b);
  } catch (e) {
    blockCache.delete(d.b);
    throw e;
  }
  if (chunk[d.k]?.id !== d.id) throw Error('Изменилась версия каталога. Обновите страницу.');
  return chunk[d.k];
}
function corrected(raw) {
  const p = movie(raw.id),
    row = { ...raw };
  for (const k of idKeys) {
    const v = p['fix.' + k];
    if (v != null)
      row[k] = ['directors', 'studios', 'genres'].includes(k)
        ? v
            .split(';')
            .map((s) => s.trim())
            .filter(Boolean)
        : v;
  }
  return row;
}
function hasFragment(r, key) {
  return /(…|\.\.\.)$/.test(r[key]?.trim() || '') && !r.recovery?.[key] && !r.verified_endings?.includes(key);
}
function indexCore(raw, pos) {
  const r = { ...raw };
  if (r.sources) {
    r.src = [...new Set(r.sources.map((x) => x.s))];
    r.v = r.videos?.[0]?.id;
    r.hasPlot = !!(r.announcement || r.synopsis || r.intro || r.synopsis_en);
    r.fragment = ['synopsis', 'announcement', 'intro', 'synopsis_en'].some((k) => hasFragment(r, k));
    r.alternative = Object.values(r.recovery || {}).some((p) => p.method === 'alternative');
    r.lit = !!(r.adaptation || r.works?.length);
  }
  const d = { ...r, raw: r, pos, b: Math.floor(pos / CONFIG.blockSize), k: pos % CONFIG.blockSize, search: {} };
  d.mapPoint = d.scope === 'review' ? undefined : atlasData.points[d.id];
  d.mapGroup = d.mapPoint ? atlasData.groups[d.mapPoint[0]].name : '';
  updateCore(d);
  db.push(d);
  byId.set(d.id, d);
}
function updateCore(d) {
  const r = corrected(d.raw);
  for (const k of idKeys) if (k !== 'synopsis') d[k] = r[k];
  d.t = words(r.title);
  d.dir = join(r.directors);
  d.search.title = words([r.title, join(r.aliases), r.original, join(r.series)].join(' '));
  d.search.director = words(d.dir);
  d.search.studio = words(join(r.studios) + ' ' + join(r.regions));
  d.search.other = words(
    [
      join(r.genres),
      join(r.languages),
      r.year,
      r.release_year,
      join(r.countries),
      r.kind,
      r.kp,
      r.qid,
      r.imdb,
      r.preservation,
      r.color,
      r.sound,
    ].join(' ')
  );
  d.flags = [];
  for (const [k, test] of Object.entries({
    illustrated: d.mapPoint?.[6],
    frames: d.mapPoint?.[7],
    yt: r.v,
    watch: r.watch,
    lit: r.lit,
    plot: r.hasPlot || r.synopsis,
    fragment: r.fragment,
    alternative: r.alternative,
    att: r.audience_millions,
    silent: /немо|немы/i.test(r.sound || ''),
    short: r.short,
    anim: r.animated,
    tv: r.tv,
    survive: r.preservation,
    gap: r.long_gap,
  })) {
    if (test) d.flags.push(k);
  }
  searchPersonal(d);
}
function searchPersonal(d) {
  const p = movie(d.id);
  d.search.personal = words([p.note, p.review].filter(Boolean).join(' '));
  d.search.plot = p['fix.synopsis'] ? words(p['fix.synopsis']) : d.basePlot || '';
}
function indexExtra(d, r) {
  const z = (...keys) => words(keys.map((k) => human(r[k])).join(' '));
  d.actors = [...new Set([...(r.actors || []), ...(r.voices || []), ...(r.dub || [])])];
  for (const key of ['writers', 'composers', 'camera', 'authors']) d[key] = arr(r[key]);
  d.search.cast = z('actors', 'voices', 'roles', 'dub');
  d.search.writer = z('writers');
  d.search.composer = z('composers');
  d.search.team = z(
    'camera',
    'producers',
    'production_managers',
    'artists',
    'editors',
    'sound_crew',
    'animators',
    'stunts',
    'vocals'
  );
  d.search.book = z('adaptation', 'works', 'work_hint', 'authors');
  d.basePlot = z('synopsis', 'announcement', 'intro', 'synopsis_en', 'slogan', 'tags', 'tags_en', 'settings');
  const patch = r.recovery?.synopsis;
  const original = r.originalExcerpt || (patch?.method === 'alternative' && patch.original);
  if (original) d.basePlot += ' ' + words(original);
  d.search.plot = movie(d.id)['fix.synopsis'] ? words(movie(d.id)['fix.synopsis']) : d.basePlot;
  d.extraWords = z('locations', 'technique', 'catalogue', 'awards');
  d.search.other += ' ' + d.extraWords;
}
async function extendIndex() {
  if (extraLoading || extraReady) return;
  extraLoading = true;
  indexError = false;
  try {
    const additional = privateRows || (CONFIG.extra ? await asset(CONFIG.extra) : null);
    for (let i = 0; i < db.length; i += CONFIG.blockSize) {
      const chunk = additional
        ? additional.slice(i, i + CONFIG.blockSize)
        : unpack(BLOCKS[i / CONFIG.blockSize]);
      chunk.forEach((r, n) => indexExtra(db[i + n], r));
      if ((i / CONFIG.blockSize) % 3 === 0) await tick();
    }
    extraReady = true;
  } catch (e) {
    console.warn('Не удалось открыть дополнительный индекс.', friendlyError(e));
    indexError = true;
  } finally {
    extraLoading = false;
    updateProgress();
    filter(false);
  }
}
function updateProgress() {
  const p = $('progress');
  p.hidden = extraReady;
  if (!extraReady)
    p.innerHTML = indexError
      ? 'Пока доступны названия, режиссёры и фильтры. ' + uiButton('data-reindex', 'Повторить загрузку')
      : 'Загружаем указатель актёров, титров и описаний…';
}
function report(message) {
  $('warning').hidden = !message;
  $('warning').textContent = message;
}
function toast(message, action = null, labelText = 'Отменить') {
  clearTimeout(toastTimer);
  const host = $('toast');
  toastAction = action;
  host.textContent = message;
  host.hidden = false;
  if (action) host.insertAdjacentHTML('beforeend', uiButton('id="undo"', E(labelText), '', 'undo'));
  const owner = $('dialog').open ? $('dialog') : document.body;
  if (host.parentNode !== owner) owner.append(host);
  toastTimer = setTimeout(
    () => {
      host.hidden = true;
      toastAction = null;
    },
    action ? 9000 : 3900
  );
}
function openDialog(type, title, body, options = {}) {
  const dlg = $('dialog');
  dialogType = type;
  $('dialogTitle').textContent = title;
  $('dialogBody').innerHTML = body;
  dlg.classList.toggle('wide', !!options.wide);
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  document.body.classList.add('lock');
  if (options.focus) $(options.focus)?.focus({ preventScroll: true });
}
function closeDialog() {
  if (!$('dialog').open) return;
  $('dialog').close();
  dialogType = '';
  if (!$('filters').classList.contains('show')) document.body.classList.remove('lock');
  if ($('toast').parentNode !== document.body) document.body.append($('toast'));
}
function announceError(error) {
  toast(friendlyError(error));
}
function getLocal(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function setLocal(key, val) {
  try {
    if (val === null) localStorage.removeItem(key);
    else localStorage.setItem(key, val);
    return true;
  } catch {
    return false;
  }
}
function localDB(key, action = 'get', value = null) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('kino-sssr-local', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('values');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result,
        tx = db.transaction('values', action === 'get' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('values');
      const result =
        action === 'put' ? store.put(value, key) : action === 'delete' ? store.delete(key) : store.get(key);
      tx.oncomplete = () => {
        db.close();
        resolve(result.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
let localQueue = Promise.resolve(),
  useIDB = false;
function storageFailed() {
  storageProblem = true;
  report(
    'Не удалось сохранить изменения на устройстве. До закрытия страницы выгрузите резервную копию в разделе «Библиотека».'
  );
}
function writeLocal() {
  if (localBlocked) return storageFailed();
  const text = L.pack(library);
  lastLocal = text;
  if (!useIDB && setLocal(libraryKey, text)) {
    if (storageProblem) {
      storageProblem = false;
      report('');
    }
    return;
  }
  useIDB = true;
  localQueue = localQueue
    .then(async () => {
      await localDB(libraryKey, 'put', text);
      if (!setLocal(libraryKey, 'indexeddb') && getLocal(libraryKey))
        throw Error('Недоступно локальное хранилище');
      if (storageProblem) {
        storageProblem = false;
        report('');
      }
    })
    .catch(storageFailed);
}
async function loadLibrary() {
  try {
    let text = getLocal(libraryKey);
    if (!text || text === 'indexeddb') {
      const stored = await localDB(libraryKey).catch(() => null);
      if (stored) {
        text = stored;
        useIDB = true;
      }
    }
    if (text) {
      library = L.unpack(text);
      lastLocal = text;
    } else {
      const ids = JSON.parse(getLocal(legacyKey) || '[]'),
        edits = {};
      if (Array.isArray(ids))
        for (const id of ids) if (Number.isSafeInteger(id) && id > 0) edits[member('saved', id)] = true;
      if (L.commit(library, edits, writer)) writeLocal();
    }
  } catch {
    localBlocked = true;
    report(
      'Не удалось прочитать библиотеку. Старая копия сохранена без изменений. Проверьте её через настройки.'
    );
  }
  lib = L.indexes(library);
}
function applyLibrary(doc, refresh = true) {
  library = doc;
  lib = L.indexes(library);
  writeLocal();
  theme();
  if (refresh && appReady) {
    for (const d of db) {
      updateCore(d);
      if (d.extraWords) d.search.other += ' ' + d.extraWords;
    }
    invalidateFacets();
    filter(false);
    if (active) detail(active.id, { replace: true, keepScroll: true });
  }
}
function edit(changes, { message = '', undo = false, redraw = true } = {}) {
  const before = {};
  for (const k of Object.keys(changes)) before[k] = L.value(library, k);
  if (!L.commit(library, changes, writer)) return false;
  lib = L.indexes(library);
  writeLocal();
  const affected = new Set();
  let resetFacets = false;
  for (const k of Object.keys(changes)) {
    if (k.startsWith('movie:')) affected.add(+k.split(':')[1]);
    if (k.includes(':fix.') || k.startsWith('folder:') || k.startsWith('member:')) resetFacets = true;
  }
  for (const id of affected) {
    const d = byId.get(id);
    if (!d) continue;
    updateCore(d);
    if (d.extraWords) d.search.other += ' ' + d.extraWords;
  }
  if (resetFacets) invalidateFacets();
  if (redraw) {
    filter(false);
    updatePersonalButtons();
  }
  if (message)
    toast(
      message,
      undo
        ? () => {
            const reverse = {};
            for (const k of Object.keys(before))
              if (L.equal(L.value(library, k), changes[k])) reverse[k] = before[k];
            edit(reverse, { message: 'Действие отменено' });
            if (active) detail(active.id, { replace: true, keepScroll: true });
          }
        : null
    );
  libraryChanged();
  return true;
}
function theme() {
  const choice = lib.prefs.theme || 'auto';
  const isDark = choice === 'dark' || (choice === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = isDark ? '#1c1e1d' : '#f8f6f0';
  $('themeBtn').querySelector('span').textContent = {
    auto: 'Системная тема',
    dark: 'Тёмная тема',
    light: 'Светлая тема',
  }[choice];
  document.body.classList.toggle('compact', lib.prefs.density === 'compact');
  $('workspace').style.setProperty('--split', (lib.prefs.split || 44) + '%');
}
async function init() {
  await loadLibrary();
  theme();
  if (getLocal('kino-local-pack') === '1') {
    try {
      const file = await localDB('catalogue');
      if (file) privateRows = decodePack(file);
      else setLocal('kino-local-pack', null);
    } catch {
      report('Личный каталог недоступен. Открыто встроенное издание.');
    }
  }
  if (privateRows) {
    metadata = {
      ...META,
      names: { ...META.names, ...privateSourceNames },
      main: 0,
      early: 0,
      review: 0,
      maxy: 1991,
    };
    for (const r of privateRows) {
      metadata[r.scope]++;
      metadata.maxy = Math.max(metadata.maxy, r.release_year || 0);
    }
  }
  const core = privateRows || unpack(CORE);
  for (let i = 0; i < core.length; i++) {
    indexCore(core[i], i);
    if (i && i % 4000 === 0) await tick();
  }
  $('repo').href = CONFIG.repository;
  initCatalogue();
  choices();
  initAtlas();
  events();
  appReady = true;
  $('loading').hidden = true;
  $('app').hidden = false;
  updateProgress();
  if (!resumeCatalogue()) readRoute(true);
  updateSyncStatus();
  requestAnimationFrame(() => setTimeout(extendIndex, 35));
  if (CONFIG.extra && 'serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  }
}
