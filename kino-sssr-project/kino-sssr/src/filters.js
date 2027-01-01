'use strict';
const facetSpec = {
  folder: ['Папки', 'folders', 'personal'],
  genre: ['Жанр', 'genres', 'main'],
  studio: ['Киностудия', 'studios', 'main'],
  director: ['Режиссёр', 'directors', 'person'],
  cast: ['Актёр или голос', 'actors', 'person'],
  composer: ['Композитор', 'composers', 'person'],
  writer: ['Сценарист', 'writers', 'person'],
  camera: ['Оператор', 'camera', 'person'],
  themeGroup: ['Раздел карты', 'mapGroup', 'other'],
  region: ['Республика студии', 'regions', 'other'],
  lang: ['Язык', 'languages', 'other'],
  country: ['Страна', 'countries', 'other'],
  color: ['Цвет', 'color', 'other'],
  source: ['Источник', 'src', 'source'],
};
const flags = {
  illustrated: 'Иллюстрации',
  frames: 'Кадры из фильма',
  yt: 'Видео YouTube',
  watch: 'Просмотр на Мосфильме',
  lit: 'Литературная основа',
  plot: 'Аннотация или сюжет',
  fragment: 'Неполное описание',
  alternative: 'Альтернативное описание',
  att: 'Посещаемость',
  silent: 'Немое кино',
  short: 'Короткий метр',
  anim: 'Анимация',
  tv: 'Телевизионное кино',
  survive: 'Сведения о сохранности',
  gap: 'До выхода от трёх лет',
};
const formKeys = [
  'q',
  'where',
  'whichYear',
  'from',
  'to',
  'status',
  'myRating',
  'seenFrom',
  'seenTo',
  'min',
  'max',
  'scope',
  'sort',
];
const boolKeys = ['hasNote', 'hasReview', 'hasFix', 'fuzzy'];
const checked = (name) => $$('input[name="' + name + '"]:checked').map((c) => c.value);
const defaults = () => ({
  catalogue: catalogueMode,
  q: '',
  where: 'all',
  whichYear: 'year',
  from: '1918',
  to: '1991',
  status: '',
  myRating: '',
  seenFrom: '',
  seenTo: '',
  min: '',
  max: '',
  scope: defaultScope,
  sort: 'best',
  hasNote: false,
  hasReview: false,
  hasFix: false,
  fuzzy: false,
  kind: [],
  has: [],
  facets: {},
});
const emptyFacet = () => ({ include: [], exclude: [], all: false });
let facets = {},
  facetOpen = null,
  facetCache = null,
  facetLimit = 60,
  lastQuery = '';
function nameOf(id, v) {
  if (v === '_') return 'Нет данных';
  if (id === 'folder') return lib.folders.get(v)?.name || 'Недоступная папка';
  if (id === 'source') return label(v);
  return v;
}
function values(d, id) {
  const list = id === 'folder' ? allFolders(d.id).map((f) => f.id) : arr(d[facetSpec[id][1]]);
  return list.length ? list : ['_'];
}
function choices() {
  const box = (name, key, txt) =>
    '<label class="check"><input type="checkbox" name="' +
    name +
    '" value="' +
    E(key) +
    '"><span>' +
    E(txt) +
    '</span><small></small></label>';
  const kinds = [...new Set(db.map((d) => d.kind))];
  const freq = new Map();
  for (const d of db) freq.set(d.kind, (freq.get(d.kind) || 0) + 1);
  $('kinds').innerHTML = kinds
    .sort((a, b) => freq.get(b) - freq.get(a))
    .map((v) => box('kind', v, v))
    .join('');
  $('has').innerHTML = Object.entries(flags)
    .map(([k, t]) =>
      db.some((d) => d.flags.includes(k))
        ? box('has', k, t)
        : '<input hidden type="checkbox" name="has" value="' + k + '">'
    )
    .join('');
  for (const [id, [name, , group]] of Object.entries(facetSpec)) {
    $(group + 'Facets').insertAdjacentHTML(
      'beforeend',
      '<div class="facet" data-facet="' +
        id +
        '"><label class="field"><span>' +
        name +
        ' <b id="badge-' +
        id +
        '"></b></span>' +
        '<input type="search" id="' +
        id +
        '" placeholder="Найти…" aria-expanded="false" aria-controls="picker-' +
        id +
        '" autocomplete="off" spellcheck="false"></label>' +
        '<div class="picker" id="picker-' +
        id +
        '" hidden></div></div>'
    );
    $(id).addEventListener('focus', () => openFacet(id));
    $(id).addEventListener('click', () => openFacet(id));
    $(id).addEventListener('input', () => {
      facetLimit = 60;
      openFacet(id);
    });
    $(id).addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        openFacet(id);
        const first = $('picker-' + id).querySelector('[data-facet-value]');
        if (e.key === 'Enter') first?.click();
        else first?.focus();
      }
    });
  }
  for (let i = 10; i > 0; i--) $('myRating').add(new Option(i + ' и выше', String(i)));
  if (!metadata.review) $('scope').querySelector('[value="review"]').disabled = true;
  if (!db.some((d) => d.kp_rating)) $('sort').querySelector('[value="rating"]').hidden = true;
  if (!db.some((d) => d.audience_millions)) $('sort').querySelector('[value="audience"]').hidden = true;
}
function invalidateFacets() {
  facetCache = null;
}
function closeFacet() {
  if (!facetOpen) return;
  const input = $(facetOpen);
  input.value = '';
  input.setAttribute('aria-expanded', 'false');
  const box = $('picker-' + facetOpen);
  box.hidden = true;
  box.replaceChildren();
  facetOpen = null;
  facetCache = null;
  facetLimit = 60;
}
function openFacet(id) {
  if (facetOpen !== id) {
    closeFacet();
    facetOpen = id;
    facetLimit = 60;
  }
  $(id).setAttribute('aria-expanded', 'true');
  $('picker-' + id).hidden = false;
  refreshFacet();
}
function refreshFacet() {
  if (!facetOpen) return;
  const id = facetOpen,
    pattern = words(V(id)),
    choice = facets[id] || emptyFacet();
  const panel = $('picker-' + id);
  const field = $(id).getBoundingClientRect();
  panel.classList.toggle('above', innerHeight - field.bottom < 310 && field.top > 365);
  const oldTop = panel.dataset.pattern === pattern ? panel.querySelector('.pick-list')?.scrollTop || 0 : 0;
  panel.dataset.pattern = pattern;
  if (!facetCache) {
    const counts = new Map();
    if (id === 'folder') for (const key of lib.folders.keys()) counts.set(key, 0);
    const state = captureQuery(),
      q = FilmSearch.compile(state.q, state.fuzzy);
    const bounds = yearBounds(),
      ctx = context(state, q, id);
    for (const d of db) {
      if (
        scoreRow(d, ctx) < 0 ||
        !inBounds(d[which], bounds) ||
        (state.kind.length && !state.kind.includes(d.kind))
      )
        continue;
      for (const v of values(d, id)) counts.set(v, (counts.get(v) || 0) + 1);
    }
    for (const v of [...choice.include, ...choice.exclude]) if (!counts.has(v)) counts.set(v, 0);
    facetCache = [...counts].map(([v, n]) => ({ v, n, name: nameOf(id, v), key: words(nameOf(id, v)) }));
  }
  const list = facetCache.filter((o) => !pattern || o.key.includes(pattern));
  const weight = (o) =>
    choice.include.includes(o.v) || choice.exclude.includes(o.v)
      ? 3
      : pattern && o.key.startsWith(pattern)
        ? 2
        : o.v === '_'
          ? 0
          : 1;
  list.sort((a, b) => weight(b) - weight(a) || b.n - a.n || cmp(a.name, b.name));
  const opts = list
    .slice(0, facetLimit)
    .map(({ v, n, name }) => {
      const yes = choice.include.includes(v),
        no = choice.exclude.includes(v);
      return (
        '<div class="pick-row">' +
        uiButton(
          'data-facet-value="' + E(v) + '" aria-pressed="' + yes + '"',
          '<i>' + (yes ? '✓' : '') + '</i><span>' + E(name) + '</span><small>' + N(n) + '</small>',
          '',
          'pick-value'
        ) +
        uiButton(
          'data-exclude="' + E(v) + '" aria-pressed="' + no + '"',
          no ? '×' : '−',
          'Исключить ' + name,
          'exclude'
        ) +
        '</div>'
      );
    })
    .join('');
  panel.innerHTML =
    '<div class="pick-top">' +
    uiButton(
      'data-facet-mode aria-pressed="' + choice.all + '"',
      choice.all ? 'Все вместе' : 'Любое из',
      'Изменить условие выбора',
      'link'
    ) +
    '<span class="spacer"></span>' +
    uiButton('data-pick-close', 'Готово', '', 'link') +
    '</div>' +
    '<div class="pick-list">' +
    (opts ||
      '<p class="hint">' +
        (!extraReady && ['cast', 'writer', 'composer', 'camera'].includes(id)
          ? 'Загружаем список…'
          : 'Нет совпадений') +
        '</p>') +
    (list.length > facetLimit
      ? uiButton('data-pick-more', 'Ещё · ' + N(list.length - facetLimit), '', 'link')
      : '') +
    '</div>';
  if (oldTop && panel.querySelector('.pick-list')) panel.querySelector('.pick-list').scrollTop = oldTop;
}
function toggleFacet(v, exclude) {
  const id = facetOpen,
    state = facets[id] || emptyFacet();
  const type = exclude ? 'exclude' : 'include',
    had = state[type].includes(v);
  state.include = state.include.filter((x) => x !== v);
  state.exclude = state.exclude.filter((x) => x !== v);
  if (!had) state[type].push(v);
  if (!state.include.length && !state.exclude.length) delete facets[id];
  else facets[id] = state;
  filter();
  $(id).focus({ preventScroll: true });
}
function captureQuery() {
  const state = { catalogue: catalogueMode };
  for (const id of formKeys) state[id] = V(id);
  for (const id of boolKeys) state[id] = $(id).checked;
  state.kind = checked('kind');
  state.has = checked('has');
  state.facets = JSON.parse(JSON.stringify(facets));
  return state;
}
function prepareSavedQuery(raw) {
  const state = defaults();
  if (combined() && ['open', 'expanded'].includes(raw?.catalogue)) state.catalogue = raw.catalogue;
  if (combined() && raw?.scope === 'review') state.catalogue = 'expanded';
  for (const id of formKeys)
    if (typeof raw?.[id] === 'string') {
      if ($(id).tagName === 'SELECT' && ![...$(id).options].some((o) => o.value === raw[id])) continue;
      state[id] = raw[id].slice(0, 2000);
    }
  for (const id of boolKeys) state[id] = raw?.[id] === true;
  for (const group of ['kind', 'has'])
    if (Array.isArray(raw?.[group]))
      state[group] = raw[group].filter((v) => typeof v === 'string').slice(0, 100);
  for (const id of Object.keys(facetSpec)) {
    const f = raw?.facets?.[id];
    if (!f) continue;
    const item = emptyFacet();
    for (const mode of ['include', 'exclude'])
      if (Array.isArray(f[mode])) {
        item[mode] = f[mode].filter((v) => typeof v === 'string' && v.length <= 900).slice(0, 1000);
      }
    item.all = f.all === true;
    if (item.include.length || item.exclude.length) state.facets[id] = item;
  }
  return state;
}
function applyQuery(raw = {}, run = true) {
  clearTimeout(filterTimer);
  closeFacet();
  const state = prepareSavedQuery(raw);
  setCatalogue(state.catalogue);
  for (const id of formKeys) $(id).value = state[id];
  for (const id of boolKeys) $(id).checked = state[id];
  // Keep missing types as active chips when loading a preset from another
  // edition. Dropping a condition could silently select the whole catalogue.
  for (const cb of $$('#kinds input[hidden]')) cb.remove();
  const known = new Set($$('#kinds input').map((cb) => cb.value));
  for (const kind of state.kind)
    if (!known.has(kind)) {
      const cb = document.createElement('input');
      cb.hidden = true;
      cb.type = 'checkbox';
      cb.name = 'kind';
      cb.value = kind;
      $('kinds').append(cb);
    }
  for (const group of ['kind', 'has'])
    for (const cb of $$('input[name="' + group + '"]')) cb.checked = state[group].includes(cb.value);
  facets = state.facets;
  selected.clear();
  cursor = null;
  anchor = null;
  yearMax = state.whichYear === 'release_year' ? metadata.maxy : 1991;
  if (run) filter();
}
function reset(run = true) {
  applyQuery({}, run);
}
function yearBounds() {
  const y = (x) => (/^\d{4}$/.test(x) ? Math.max(1918, Math.min(yearMax, +x)) : null);
  const a = y(V('from')) ?? 1918,
    b = y(V('to')) ?? yearMax;
  return [Math.min(a, b), Math.max(a, b)];
}
function inBounds(y, [a, b]) {
  return !!y && y >= a && y <= b;
}
function context(state, q, ignore = null) {
  return { s: state, q, tests: Object.entries(state.facets).filter(([name]) => name !== ignore) };
}
function scoreRow(d, { s, q, tests }) {
  if (!withinCatalogue(d)) return -1;
  if (s.scope !== 'all' && (s.scope === 'normal' ? d.scope === 'review' : d.scope !== s.scope)) return -1;
  if ((s.min || s.max) && (!d.duration || (s.min && d.duration < +s.min) || (s.max && d.duration > +s.max)))
    return -1;
  if (s.has.some((h) => !d.flags.includes(h))) return -1;
  if (s.status || s.hasReview || s.hasNote || s.hasFix || s.seenFrom || s.seenTo || s.myRating) {
    const profile = movie(d.id);
    if ((s.status === 'seen' && !profile.watched) || (s.status === 'unseen' && profile.watched)) return -1;
    if (
      (s.hasReview && !profile.review) ||
      (s.hasNote && !profile.note) ||
      (s.hasFix && !idKeys.some((k) => profile['fix.' + k] != null))
    )
      return -1;
    if (s.myRating === 'none' ? profile.rating : s.myRating && !(profile.rating >= +s.myRating)) return -1;
    if (
      (s.seenFrom && !(profile.watched >= s.seenFrom)) ||
      (s.seenTo && !(profile.watched && profile.watched <= s.seenTo))
    )
      return -1;
  }
  for (const [id, t] of tests) {
    const vals = values(d, id);
    if (t.exclude.some((v) => vals.includes(v))) return -1;
    if (
      t.include.length &&
      !(t.all ? t.include.every((v) => vals.includes(v)) : t.include.some((v) => vals.includes(v)))
    )
      return -1;
  }
  return FilmSearch.rank(d, q, s.where);
}
function filter(resetPage = true) {
  clearTimeout(filterTimer);
  if (resetPage) {
    page = 1;
    anchor = null;
  }
  which = V('whichYear');
  sort = V('sort');
  const state = captureQuery(),
    bounds = yearBounds(),
    kinds = new Map();
  query = FilmSearch.compile(state.q, state.fuzzy);
  const ctx = context(state, query);
  counts = {};
  rows = [];
  let missing = 0;
  for (const d of db) {
    const score = scoreRow(d, ctx);
    if (score < 0) continue;
    const yr = d[which];
    if (inBounds(yr, bounds)) kinds.set(d.kind, (kinds.get(d.kind) || 0) + 1);
    if (state.kind.length && !state.kind.includes(d.kind)) continue;
    if (!yr) {
      missing++;
      continue;
    }
    counts[yr] = (counts[yr] || 0) + 1;
    if (!inBounds(yr, bounds)) continue;
    d.rank = score;
    rows.push(d);
  }
  const orders = {
    best: (a, b) =>
      b.rank - a.rank ||
      Number(a.scope === 'review') - Number(b.scope === 'review') ||
      Number(!!a.index_card) - Number(!!b.index_card) ||
      (b.kp_votes || 0) - (a.kp_votes || 0) ||
      b.source_count - a.source_count ||
      Number(!!b.v) - Number(!!a.v) ||
      Number(b.hasPlot) - Number(a.hasPlot),
    asc: (a, b) => a[which] - b[which],
    desc: (a, b) => b[which] - a[which],
    name: (a, b) => cmp(a.title, b.title),
    nameDesc: (a, b) => cmp(b.title, a.title),
    long: (a, b) => (b.duration || 0) - (a.duration || 0),
    short: (a, b) => (a.duration || 1e7) - (b.duration || 1e7),
    rating: (a, b) => (b.kp_rating || 0) - (a.kp_rating || 0),
    audience: (a, b) => (b.audience_millions || 0) - (a.audience_millions || 0),
    sources: (a, b) => b.source_count - a.source_count,
    personal: (a, b) => (movie(b.id).rating || 0) - (movie(a.id).rating || 0),
    recent: (a, b) => String(movie(b.id).watched || '').localeCompare(movie(a.id).watched || ''),
  };
  rows.sort((a, b) => (orders[sort] || orders.best)(a, b) || cmp(a.title, b.title) || a.id - b.id);
  if (selected.size) {
    const ids = new Set(rows.map((d) => d.id));
    selected = new Set([...selected].filter((id) => ids.has(id)));
  }
  if (resetPage || !rows.some((d) => d.id === cursor)) cursor = rows[0]?.id ?? null;
  $$('input[name=kind]').forEach(
    (cb) =>
      cb.closest('label') && (cb.parentNode.querySelector('small').textContent = N(kinds.get(cb.value) || 0))
  );
  const savedOnly = !!facets.folder?.include.includes('saved');
  $('viewSaved').classList.toggle('on', savedOnly);
  $('viewSaved').setAttribute('aria-pressed', String(savedOnly));
  $('numSaved').textContent = N(lib.folders.get('saved').ids.size);
  $('shuffle').disabled = !rows.length;
  const noun = includesCandidates()
    ? num(rows.length, 'карточка', 'карточки', 'карточек')
    : num(rows.length, 'фильм', 'фильма', 'фильмов');
  $('count').innerHTML = '<b>' + N(rows.length) + '</b> ' + noun;
  $('showResults').textContent = 'Показать · ' + N(rows.length);
  catalogueSummary();
  $('reset').disabled = L.equal(state, defaults());
  tags(state, missing);
  timeline(...bounds);
  render();
  invalidateFacets();
  refreshFacet();
  updatePosition();
  if (atlasOpen) {
    if (resetPage && lastQuery !== JSON.stringify(state)) {
      atlasMap.outside = atlasMap.pin = 0;
      resetMapCamera();
    }
    updateAtlas();
  } else if (atlasMap.resume && atlasMap.resume !== JSON.stringify(state)) {
    atlasMap.resume = '';
  }
  if (resetPage && appReady && location.hash.startsWith('#find=') && lastQuery !== JSON.stringify(state)) {
    try {
      history.replaceState(null, '', location.href.split('#')[0]);
    } catch {}
  }
  lastQuery = JSON.stringify(state);
}
function tags(s, missing) {
  const items = [];
  const put = (k, title, v = '', mode = '') =>
    items.push(
      uiButton(
        'data-clear="' + k + '" data-value="' + E(v) + '" data-mode="' + mode + '"',
        E(title) + ' <i>×</i>',
        'Убрать · ' + title,
        'chip'
      )
    );
  if (s.q) put('q', (s.where === 'all' ? '' : $('where').selectedOptions[0].text + ' · ') + s.q.slice(0, 90));
  if (s.whichYear !== 'year' || s.from !== '1918' || s.to !== '1991')
    put('dates', $('whichYear').selectedOptions[0].text + ' · ' + yearBounds().join('–'));
  for (const key of ['kind', 'has']) s[key].forEach((v) => put(key, key === 'kind' ? v : flags[v], v));
  for (const id of Object.keys(facetSpec)) {
    const t = facets[id] || emptyFacet(),
      n = t.include.length + t.exclude.length;
    $('badge-' + id).textContent = n || '';
    for (const mode of ['include', 'exclude'])
      for (const value of t[mode]) {
        const prefix = mode === 'exclude' ? 'Без · ' : t.all && t.include.length > 1 ? 'И · ' : '';
        put(id, prefix + (value === '_' ? facetSpec[id][0] + ' · ' : '') + nameOf(id, value), value, mode);
      }
  }
  for (const id of ['status', 'scope', 'myRating'])
    if (s[id] !== defaults()[id])
      put(id, (id === 'myRating' ? 'Оценка · ' : '') + $(id).selectedOptions[0].text);
  if (s.min || s.max) put('duration', (s.min || '0') + '–' + (s.max || '∞') + ' мин');
  if (s.seenFrom || s.seenTo)
    put('seen', 'Просмотр · ' + (displayDate(s.seenFrom) || '…') + ' — ' + (displayDate(s.seenTo) || '…'));
  for (const id of boolKeys) if (s[id]) put(id, $(id).parentNode.textContent.trim());
  if (items.length) items.push('<button class="clear link">Сбросить всё</button>');
  if (missing) items.push('<span class="sub">Без даты · ' + N(missing) + '</span>');
  $('tags').innerHTML = items.join('');
}
function clearOne({ clear: id, value, mode }) {
  const s = captureQuery();
  if (id === 'kind' || id === 'has') s[id] = s[id].filter((v) => v !== value);
  else if (facetSpec[id]) s.facets[id][mode] = s.facets[id][mode].filter((v) => v !== value);
  else if (id === 'duration') s.min = s.max = '';
  else if (id === 'seen') s.seenFrom = s.seenTo = '';
  else if (id === 'dates') Object.assign(s, { whichYear: 'year', from: '1918', to: '1991' });
  else s[id] = defaults()[id];
  applyQuery(s);
}
function timeline(lo, hi) {
  let h = Math.max(1, ...Object.values(counts)),
    bars = [],
    ticks = [];
  for (let y = 1918; y <= yearMax; y++) {
    let v = counts[y] || 0;
    bars.push(
      '<i data-y="' +
        y +
        '" class="' +
        (y < lo || y > hi ? 'off' : '') +
        '"><b style="--h:' +
        (v ? Math.max(3, (v / h) * 100) : 0) +
        '%"></b></i>'
    );
    if (y === 1918 || y === yearMax || (y % 10 === 0 && y > 1920 && yearMax - y >= 5))
      ticks.push(
        '<button data-decade="' +
          y +
          '" style="left:' +
          ((y - 1918) / (yearMax - 1918)) * 100 +
          '%" title="Выбрать период">' +
          y +
          '</button>'
      );
  }
  $('plot').innerHTML = bars.join('');
  $('ticks').innerHTML = ticks.join('');
}
function range(a, b) {
  $('from').value = Math.min(a, b);
  $('to').value = Math.max(a, b);
  $('tip').hidden = true;
  filter();
}
function atX(e) {
  const rect = $('plot').getBoundingClientRect(),
    frac = Math.min(0.99999, Math.max(0, (e.clientX - rect.left) / rect.width));
  const y = 1918 + Math.floor(frac * (yearMax - 1917)),
    tip = $('tip');
  tip.textContent =
    drag && drag !== y ? Math.min(drag, y) + ' – ' + Math.max(drag, y) : y + ' · ' + N(counts[y] || 0);
  tip.style.left = Math.min(rect.width - 45, Math.max(45, frac * rect.width)) + 'px';
  tip.style.top = '0px';
  tip.hidden = false;
  if (drag)
    for (let b of $('plot').children)
      b.className = +b.dataset.y >= Math.min(drag, y) && +b.dataset.y <= Math.max(drag, y) ? 'focus' : 'off';
  return y;
}
