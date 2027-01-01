'use strict';

let atlasOpen = false;
const atlasMap = {
  group: -1,
  time: false,
  pin: 0,
  outside: 0,
  hover: 0,
  items: [],
  totals: [],
  points: [],
  visible: [],
  layout: [],
  index: new Map(),
  w: 0,
  h: 0,
  x: 0.5,
  y: 0.5,
  zoom: 1,
  frame: 0,
  stripKey: '',
  noticeTimer: 0,
  resume: '',
  returnTo: '',
  lastQuery: '',
  scroll: 0,
};
const mapClamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
const mapNumber = (i) => String(i + 1).padStart(2, '0');
const groupFor = (d) => atlasData.groups[d.mapPoint[0]];
const mapPeriod = [
  [1918, 1991],
  [1918, 1929],
  [1930, 1939],
  [1940, 1949],
  [1950, 1959],
  [1960, 1969],
  [1970, 1979],
  [1980, 1989],
  [1990, 1991],
];
const mapPlotKey = 'kino-map-plot-lines';
function mapPlotOptions(selected) {
  const options = [
    ['0', 'Скрыть'],
    ...[1, 2, 4, 8, 12].map((n) => [String(n), n + ' ' + num(n, 'строка', 'строки', 'строк')]),
    ['max', 'Максимум'],
  ];
  if (!options.some(([size]) => size === selected)) selected = '4';
  return options
    .map(
      ([size, title]) =>
        '<option value="' + size + '"' + (size === selected ? ' selected' : '') + '>' + title + '</option>'
    )
    .join('');
}
function initAtlas() {
  initAtlasTabs();
  bindMapCanvas();
  $('mapPlotLines').innerHTML = mapPlotOptions(getLocal(mapPlotKey));
  $('mapYears').innerHTML =
    mapPeriod
      .map(([lo, hi], i) => '<option value="' + i + '">' + (i ? lo + '–' + hi : 'Все годы') + '</option>')
      .join('') + '<option value="current" disabled hidden></option>';
  $('mapYears').addEventListener('change', () => {
    $('whichYear').value = 'year';
    yearMax = 1991;
    range(...mapPeriod[+V('mapYears')]);
  });
  $('mapGroup').addEventListener('change', () => focusMapGroup(+V('mapGroup'), atlasMap.time));
  $('q').addEventListener('focus', showMapMatches);
  document.addEventListener('focusin', (e) => {
    if (atlasOpen && !e.target.closest('.map-find')) $('mapMatches').hidden = true;
  });
  document.addEventListener('pointerdown', (e) => {
    if (atlasOpen && !e.target.closest('.map-find')) $('mapMatches').hidden = true;
  });
  $('mapStrip').addEventListener(
    'wheel',
    (e) => {
      const strip = $('mapStrip');
      if (e.ctrlKey || e.metaKey || !e.deltaY || strip.clientWidth >= strip.scrollWidth) return;
      e.preventDefault();
      strip.scrollLeft += e.deltaY;
    },
    { passive: false }
  );
  renderTabs();
}
function setMapHash(push = false) {
  if (!atlasOpen) return;
  const g = atlasData.groups[atlasMap.group];
  const hash = active?.mapPoint ? '#map-' + active.id : g ? '#map/' + g.key : '#map';
  if (location.hash === hash) return;
  try {
    history[push ? 'pushState' : 'replaceState'](null, '', hash);
  } catch {}
}
function enterAtlas({ id = 0, group = -1, fromHash = false } = {}) {
  const a = atlasMap;
  const d = byId.get(id);
  const resume = !atlasOpen && !fromHash && !id && group < 0 && a.resume === JSON.stringify(captureQuery());
  if (!atlasOpen) {
    if (active) closeFilm(false, false);
    closeFacet();
    closeFilters();
    if (dialogType) closeDialog();
    a.scroll = scrollY;
    a.returnTo = location.hash.startsWith('#find=') ? location.hash : history.state?.previous || '';
    a.lastQuery = JSON.stringify(captureQuery());
    atlasOpen = true;
    $('mapSearch').append(document.querySelector('#finder .search'));
    $('q').setAttribute('aria-controls', 'mapMatches');
    $('q').dataset.previousPlaceholder = $('q').placeholder;
    $('q').placeholder = 'Найти фильм';
    $('atlasWindow').append($('sheet'));
    $('atlas').hidden = false;
    document.body.classList.add('atlas-mode');
    document.documentElement.classList.add('has-atlas');
    $('mapCanvas').focus({ preventScroll: true });
    renderTabs();
  } else minimizeTabs(false);
  if (resume) {
    updateAtlas();
    setMapHash(true);
    return;
  }
  if (d?.mapPoint && !withinCatalogue(d) && combined()) {
    setCatalogue('expanded');
    filter();
  }
  if (id && !d?.mapPoint) toast('Для этой записи пока нет точки на карте.');
  a.time = false;
  a.group = d?.mapPoint ? d.mapPoint[0] : group;
  a.pin = d?.mapPoint ? id : 0;
  a.outside = a.pin && !rows.includes(d) ? id : 0;
  resetMapCamera();
  updateAtlas();
  if (a.pin) centerOnFilm(a.pin);
  if (!fromHash) setMapHash(true);
  if (fromHash && d?.mapPoint) detail(d.id, { fromHash: true });
}
function leaveAtlas(updateHistory = true) {
  if (!atlasOpen) return;
  closeFilters();
  closeFacet();
  minimizeTabs(false);
  hideAtlasHint();
  clearTimeout(atlasMap.noticeTimer);
  $('mapNotice').hidden = true;
  atlasMap.resume = JSON.stringify(captureQuery());
  atlasOpen = false;
  $('workspace').append($('sheet'));
  document.querySelector('.search-line').prepend(document.querySelector('#mapSearch .search'));
  $('q').removeAttribute('aria-controls');
  $('q').placeholder = $('q').dataset.previousPlaceholder;
  $('showResults').textContent = 'Показать · ' + N(rows.length);
  $('atlas').hidden = true;
  $('mapMatches').hidden = true;
  document.body.classList.remove('atlas-mode');
  document.documentElement.classList.remove('has-atlas');
  if (updateHistory) {
    const previous = atlasMap.lastQuery === JSON.stringify(captureQuery()) ? atlasMap.returnTo : '';
    try {
      history.replaceState(null, '', location.href.split('#')[0] + previous);
    } catch {}
  }
  const unchanged = atlasMap.lastQuery === JSON.stringify(captureQuery());
  render();
  window.scrollTo(0, unchanged ? atlasMap.scroll : 0);
  $('openAtlas').focus({ preventScroll: true });
}
function focusMapGroup(group, time = false) {
  if (!atlasOpen) return enterAtlas({ group });
  const a = atlasMap;
  minimizeTabs(false);
  a.group = group;
  a.pin = a.outside = 0;
  a.time = time;
  resetMapCamera();
  updateAtlas();
  setMapHash();
}
function updateAtlas() {
  if (!atlasOpen) return;
  hideAtlasHint();
  const a = atlasMap;
  const mapped = rows.filter((d) => d.mapPoint);
  const missing = rows.length - mapped.length;
  a.totals = atlasData.groups.map(() => 0);
  for (const d of mapped) a.totals[d.mapPoint[0]]++;
  a.items = a.group < 0 ? mapped : mapped.filter((d) => d.mapPoint[0] === a.group);
  const outside = byId.get(a.outside);
  if (outside && withinCatalogue(outside) && !a.items.includes(outside)) a.items = [outside, ...a.items];
  else a.outside = 0;
  if (a.pin && !a.items.some((d) => d.id === a.pin)) a.pin = 0;
  $('mapCatalogue').innerHTML =
    E($('catalogueName').textContent) +
    ' · ' +
    '<span class="all-count">' +
    N(catalogueSize(metadata)) +
    '</span>' +
    '<span class="visible-count">' +
    N(a.items.length) +
    '</span>' +
    ($('catalogueBtn').hidden ? '' : icon('down'));
  $('mapCatalogue').disabled = $('catalogueBtn').hidden;
  $('mapGroup').innerHTML =
    '<option value="-1">Все разделы</option>' +
    atlasData.groups
      .map((g, i) => '<option value="' + i + '">' + E(g.name) + ' · ' + N(a.totals[i]) + '</option>')
      .join('');
  $('mapGroup').value = String(a.group);
  const bounds = yearBounds(),
    dec = mapPeriod.findIndex(([lo, hi]) => lo === bounds[0] && hi === bounds[1]);
  $('mapYears').lastElementChild.textContent = bounds.join('–');
  $('mapYears').value = which === 'year' && dec >= 0 ? String(dec) : 'current';
  $('mapPics').setAttribute('aria-pressed', String(checked('has').includes('illustrated')));
  $('mapFilters').classList.toggle('filtered', !$('reset').disabled);
  $('mapReset').hidden = $('reset').disabled && a.group < 0;
  $('mapGroupBack').hidden = a.group < 0;
  $('mapCount').textContent =
    N(a.items.length) +
    ' ' +
    num(a.items.length, 'фильм', 'фильма', 'фильмов') +
    (a.outside ? ' · 1 вне выборки' : missing ? ' · ' + N(missing) + ' без координат' : '');
  $('showResults').textContent = 'На карте · ' + N(a.items.length);
  $('mapEmpty').hidden = !!a.items.length;
  $('mapEmptyTitle').textContent =
    a.group >= 0 && mapped.length
      ? 'Раздел пуст с этими фильтрами'
      : missing
        ? 'У кандидатов пока нет координат'
        : 'Ничего не найдено';
  $('mapEmptyText').textContent = mapped.length
    ? 'Выберите другой раздел или измените поиск.'
    : missing
      ? 'Эти карточки можно открыть в таблице.'
      : 'Измените запрос или уберите один из фильтров.';
  for (const b of $$('.map-layout button'))
    b.setAttribute('aria-pressed', String((b.dataset.atlas === 'time') === a.time));
  $('mapGuide').innerHTML =
    a.group >= 0
      ? uiButton('data-atlas="table-group"', icon('grid') + 'Раздел в таблице', '', 'map-table')
      : '<span class="mouse-help">Колесо — масштаб · Потяните, чтобы сдвинуть · Shift + щелчок — вкладка в фоне</span>' +
        '<span class="touch-help">Сведите или разведите пальцы</span>';
  renderMapLayout();
  showMapMatches();
}
function showMapMatches() {
  if (!atlasOpen) return;
  const host = $('mapMatches');
  const a = atlasMap;
  if (document.activeElement !== $('q') || !V('q').trim()) {
    if (!host.contains(document.activeElement)) host.hidden = true;
    return;
  }
  const items = a.items.slice(0, 7);
  host.hidden = !items.length;
  host.innerHTML = items
    .map((d) => {
      const photo = filmPhotos(d.id)[0];
      return (
        '<div>' +
        uiButton(
          'data-open="' + d.id + '"',
          '<span class="near-art">' +
            (photo ? atlasImage(photo[0]) : icon('map')) +
            '</span><span><b>' +
            mark(d.title) +
            '</b><small>' +
            d.year +
            ' · ' +
            E(d.dir || d.mapGroup) +
            '</small></span>',
          '',
          'match-film'
        ) +
        uiButton(
          'data-atlas="locate" data-id="' + d.id + '"',
          icon('pin'),
          'Найти точку на карте',
          'map-tool'
        ) +
        '</div>'
      );
    })
    .join('');
}
function updateMapStrip() {
  const a = atlasMap;
  if (!atlasOpen || $('mapStrip').hidden) return;
  // The lead cards come from the supplied selection. Search results retain
  // catalogue order. While zoomed, the strip follows the visible area.
  const visible = a.zoom > 1.02 ? new Set(a.visible.map((p) => p.d.id)) : null;
  const candidates = visible ? a.items.filter((d) => visible.has(d.id)) : a.items;
  const ids = new Set(candidates.map((d) => d.id));
  const list = new Set();
  const add = (id) => {
    if (ids.has(id) && list.size < 24) list.add(id);
  };
  add(a.pin);
  if (!V('q').trim()) {
    if (a.group >= 0) atlasData.groups[a.group].featured.forEach(add);
    else {
      [747, 1876, 3116, 3797, 843, 2596, 3108, 3556, 1, 2714].forEach(add);
      atlasData.groups.forEach((g) => add(g.featured[0]));
    }
  }
  for (const d of candidates) {
    if (list.size >= 24) break;
    if (d.mapPoint[6] || V('q').trim()) add(d.id);
  }
  for (const d of candidates.slice(0, 24)) add(d.id);
  const key =
    a.group + ':' + JSON.stringify([...list].map((id) => [id, byId.get(id).title, byId.get(id).year]));
  if (key === a.stripKey) return;
  a.stripKey = key;
  const section = atlasData.groups[a.group];
  const art = section
    ? uiButton(
        'data-atlas="artwork" style="--hue:' + section.color + '"',
        '<span class="strip-image">' +
          atlasImage(section.art) +
          '</span>' +
          '<span class="strip-section"><small>Раздел ' +
          mapNumber(a.group) +
          '</small><b>' +
          E(section.title) +
          '</b></span>' +
          icon('expand'),
        'Иллюстрация раздела · ' + section.name,
        'strip-film section-art'
      )
    : '';
  $('mapStrip').innerHTML =
    art +
    ([...list]
      .map((id) => {
        const d = byId.get(id),
          photo = filmPhotos(d.id)[0];
        return uiButton(
          'data-open="' + id + '" style="--hue:' + groupFor(d).color + '"',
          '<span class="strip-image">' +
            (photo ? atlasImage(photo[0], '') : icon('map')) +
            '</span>' +
            '<span class="strip-label"><b>' +
            E(d.title) +
            '</b><small>' +
            d.year +
            '</small></span>',
          d.title + ' · ' + d.year + (photo ? ' · ' + photoCredit(photo[1]) : ''),
          'strip-film'
        );
      })
      .join('') ||
      '<span>Здесь нет фильмов. ' +
        uiButton('data-atlas="fit"', 'Вернуть масштаб', '', 'map-table') +
        '</span>');
  $('mapStrip').scrollLeft = 0;
}
function showSectionArt() {
  const a = atlasMap,
    g = atlasData.groups[a.group];
  if (!g) return;
  const related = g.related.map((key) => atlasData.groups.findIndex((item) => item.key === key));
  openDialog(
    'artwork',
    g.name,
    '<figure class="section-figure">' +
      atlasImage(g.art, g.title, false) +
      '<figcaption>«' +
      E(g.title) +
      '» · Иллюстрация раздела ' +
      mapNumber(a.group) +
      ' · Afterlight</figcaption></figure>' +
      '<h3>Связанные разделы</h3><div class="inline">' +
      related
        .map((i) => uiButton('data-atlas="group" data-group="' + i + '"', E(atlasData.groups[i].name)))
        .join('') +
      '</div>'
  );
}
function toggleMapLabels() {
  hideAtlasHint();
  const off = $('mapStage').classList.toggle('no-labels');
  $('mapLabels').setAttribute('aria-pressed', String(!off));
  if (!off) requestMapDraw();
}
function showMapHelp() {
  const n = Object.keys(atlasData.points).length;
  openDialog(
    'map-help',
    'Как читать карту',
    '<p>У каждой точки есть фильм. Нажмите на название раздела, чтобы рассмотреть его ближе. ' +
      'Наведите на точку, чтобы увидеть карточку и связи, или нажмите, чтобы открыть фильм.</p>' +
      '<p>В меню «Описание при наведении» рядом с масштабом можно скрыть описание или выбрать число строк. ' +
      '«Максимум» показывает столько текста, сколько помещается на карте. Этот выбор сохраняется в браузере. ' +
      'Если у фильма нет иллюстрации, подсказка содержит только текст.</p>' +
      '<p>Карта использует поиск и фильтры таблицы. Они сохраняются при переходе между видами. ' +
      'На карте ' +
      N(n) +
      ' ' +
      num(n, 'фильм', 'фильма', 'фильмов') +
      ' в 18 разделах. У кандидатов пока нет координат.</p>' +
      '<h3>Масштаб и вкладки</h3><p>Приближайте колёсиком или двумя пальцами. Тяните карту, чтобы перемещаться. ' +
      'Для обзора нажмите «Вся карта». В режиме «В фоне» каждый фильм добавляется во вкладку, а карта остаётся открытой.</p>' +
      '<p>Можно также нажать на точку с Shift, Ctrl, ⌘ или средней кнопкой. ' +
      'Вкладки сохраняются в этом окне браузера при обновлении страницы. Потяните за шапку карточки, чтобы передвинуть окно, ' +
      'или за нижний правый угол, чтобы изменить размер.</p>' +
      '<div class="shortcuts">' +
      [
        ['M', 'Карта и таблица'],
        ['/', 'Поиск'],
        ['+ − 0', 'Масштаб и сброс'],
        ['L', 'Скрыть или вернуть подписи точек и разделов'],
        ['← →', 'Перейти к соседней вкладке или сдвинуть карту'],
        ['[ ]', 'Вкладки'],
        ['F', 'Развернуть или вернуть окно'],
        ['Esc', 'Свернуть окно, вернуться к обзору или к таблице'],
        ['B / Shift+B', 'Избранное или папка'],
        ['W', 'Просмотрено'],
      ]
        .map(([k, v]) => '<p><kbd>' + k + '</kbd>　' + v + '</p>')
        .join('') +
      '</div><h3>Откуда взялись связи</h3><p>Карта Afterlight объединяет фильмы по темам. ' +
      'Внутри каждого раздела расположение рассчитано отдельно методом t-SNE по составу съёмочной группы, ' +
      'описанию, годам и типу картины. Сведения о фильмах разной полноты. Ближайшие соседи могут быть связаны ' +
      'несколькими признаками. Расстояние между разделами условно.</p>' +
      '<p>Иллюстрации и кадры из подборок Afterlight и Afterlight Study. Источник и ссылка на оригинал — под каждым изображением в карточке. ' +
      'Рисунки разделов относятся ко всей теме. Права на изображения сохраняются у их правообладателей.</p>'
  );
}

function mapNotice(text) {
  const slot = $('mapNotice');
  slot.textContent = text;
  slot.hidden = false;
  clearTimeout(atlasMap.noticeTimer);
  atlasMap.noticeTimer = setTimeout(() => {
    slot.hidden = true;
  }, 2200);
}
function atlasAction(b) {
  const key = b.dataset.atlas,
    a = atlasMap,
    t = atlasTabs;
  const id = +b.dataset.id || active?.id;
  switch (key) {
    case 'enter':
      return enterAtlas();
    case 'exit':
      return leaveAtlas();
    case 'catalogue':
      return showCatalogues();
    case 'filters':
      return openFilters();
    case 'help':
      return showMapHelp();
    case 'reset':
      a.group = -1;
      a.outside = a.pin = 0;
      resetMapCamera();
      reset();
      return setMapHash();
    case 'illustrated': {
      const input = document.querySelector('#has [value="illustrated"]');
      input.checked = !input.checked;
      return filter();
    }
    case 'in':
      return zoomMap(1.5);
    case 'out':
      return zoomMap(1 / 1.5);
    case 'fit':
      resetMapCamera();
      return requestMapDraw();
    case 'overview':
      return focusMapGroup(-1, a.time);
    case 'time':
    case 'clouds':
      return focusMapGroup(a.group, key === 'time');
    case 'labels':
      return toggleMapLabels();
    case 'artwork':
      return showSectionArt();
    case 'strip':
      $('mapStrip').hidden = !$('mapStrip').hidden;
      b.setAttribute('aria-expanded', String(!$('mapStrip').hidden));
      return updateMapStrip();
    case 'locate': {
      if (!atlasOpen) return enterAtlas({ id });
      const d = byId.get(id);
      if (!d?.mapPoint) return toast('У этой записи пока нет точки на карте.');
      minimizeTabs(false);
      $('mapCanvas').focus({ preventScroll: true });
      a.group = d.mapPoint[0];
      a.time = false;
      a.pin = id;
      a.outside = rows.includes(d) ? 0 : id;
      resetMapCamera();
      updateAtlas();
      centerOnFilm(id);
      return setMapHash();
    }
    case 'group':
      if (dialogType) closeDialog();
      return focusMapGroup(+b.dataset.group, a.time);
    case 'table-group': {
      const g = atlasData.groups[a.group];
      leaveAtlas();
      if (g) {
        facets.themeGroup = { ...emptyFacet(), include: [g.name] };
        filter();
        window.scrollTo(0, 0);
      }
      return;
    }
    case 'collect':
      t.collect = !t.collect;
      b.setAttribute('aria-pressed', String(t.collect));
      if (t.collect) minimizeTabs();
      mapNotice(
        t.collect ? 'Фильмы будут открываться в фоновых вкладках' : 'Фильмы будут сразу открываться в окне'
      );
      return;
    case 'tabs':
      if (active) return showTabList();
      if (t.last) return detail(t.last);
      return;
    case 'tab-list':
      return showTabList();
    case 'tab':
      if (dialogType) closeDialog();
      return detail(id);
    case 'minimize':
      return minimizeTabs();
    case 'maximize':
      return maximizeTabs();
    case 'close': {
      const list = dialogType === 'tabs';
      removeTab(id);
      if (list && t.ids.length) showTabList();
      else if (list) closeDialog();
      return;
    }
    case 'tab-folder':
      closeDialog();
      return editFolders([...t.ids]);
    case 'clear-tabs': {
      const previous = [...t.ids],
        last = t.last;
      closeDialog();
      minimizeTabs();
      t.ids = [];
      t.last = 0;
      renderTabs();
      requestMapDraw();
      return toast('Все вкладки закрыты', () => {
        t.ids = [...new Set([...previous, ...t.ids])];
        t.last = last;
        renderTabs();
        requestMapDraw();
      });
    }
  }
}
function atlasKey(e) {
  const { target, key, code } = e;
  const a = atlasMap;
  if (key === 'Escape') {
    e.preventDefault();
    if (target.closest('.map-find') || target.matches('input,textarea,select')) {
      $('mapMatches').hidden = true;
      return target.blur();
    }
    if (active) return atlasTabs.full ? maximizeTabs() : minimizeTabs();
    if (a.zoom > 1) {
      resetMapCamera();
      return requestMapDraw();
    }
    return a.group >= 0 ? focusMapGroup(-1, a.time) : leaveAtlas();
  }
  if (target.id === 'q' && (key === 'Enter' || key === 'ArrowDown')) {
    e.preventDefault();
    filter();
    const first = a.items[0];
    if (first && key === 'Enter') {
      target.blur();
      return openAtlasFilm(first.id, e);
    }
    return $('mapMatches').querySelector('.match-film')?.focus();
  }
  if (target.closest('#mapMatches') && ['ArrowUp', 'ArrowDown'].includes(key)) {
    const list = $$('#mapMatches .match-film');
    const next = list.indexOf(target) + (key === 'ArrowUp' ? -1 : 1);
    e.preventDefault();
    return (list[next] || $('q')).focus();
  }
  if (target.matches('input,select,textarea,[contenteditable]')) return;
  const id = active?.id || a.hover || a.pin;
  if (key === '?' || (code === 'Slash' && e.shiftKey)) {
    e.preventDefault();
    return showMapHelp();
  }
  if (key === '/' || code === 'Slash') {
    e.preventDefault();
    if (atlasTabs.full && active) minimizeTabs();
    $('q').focus();
    return $('q').select();
  }
  if (key === '+' || key === '=' || key === '-' || code === 'Digit0') {
    e.preventDefault();
    if (code !== 'Digit0') return zoomMap(key === '-' ? 1 / 1.3 : 1.3);
    resetMapCamera();
    return requestMapDraw();
  }
  if (
    active &&
    (['ArrowLeft', 'ArrowRight'].includes(key) ||
      ['KeyJ', 'KeyK', 'BracketLeft', 'BracketRight'].includes(code))
  ) {
    e.preventDefault();
    return stepTab(key === 'ArrowLeft' || code === 'KeyK' || code === 'BracketLeft' ? -1 : 1);
  }
  if (active && target.closest('#tabStrip') && ['Home', 'End', 'Delete'].includes(key)) {
    e.preventDefault();
    return key === 'Delete' ? removeTab(active.id) : detail(atlasTabs.ids.at(key === 'Home' ? 0 : -1));
  }
  if (!active && key.startsWith('Arrow')) {
    e.preventDefault();
    return panMap({ ArrowLeft: 68, ArrowRight: -68 }[key] || 0, { ArrowUp: 68, ArrowDown: -68 }[key] || 0);
  }
  if (
    active &&
    !target.closest('a,summary') &&
    ['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp'].includes(key)
  ) {
    const delta = key.endsWith('Down') ? 1 : -1;
    e.preventDefault();
    $('sheet').scrollTop += delta * (key.startsWith('Page') ? $('sheet').clientHeight * 0.86 : 50);
    return;
  }
  if (e.repeat) return;
  if (code === 'KeyM') return leaveAtlas();
  if (code === 'KeyL') return toggleMapLabels();
  if (code === 'KeyF') {
    e.preventDefault();
    if (active) return maximizeTabs();
    if (id || atlasTabs.last) return detail(id || atlasTabs.last, { fullscreen: true });
  }
  if (id && code === 'KeyB') return e.shiftKey ? editFolders([id]) : toggleSaved(id);
  if (id && code === 'KeyW') return watched(id);
  if (key === 'Enter' && target === $('mapCanvas') && id) return openAtlasFilm(id, e);
}
