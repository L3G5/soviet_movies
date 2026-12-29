'use strict';

// The open snapshot and the additional index have disjoint IDs. Changing the
// source set never changes record positions, browser storage or library keys.
let catalogueMode = 'open',
  defaultScope = 'normal';
const combined = () => !!(CONFIG.public && META.open && !privateRows);
const catalogueSize = (m) => m.main + m.early;
const withinCatalogue = (row) => catalogueMode !== 'open' || !row.index_card;
const includesCandidates = () => metadata.review && ['all', 'review'].includes(V('scope'));
const packSaved = () => ['1', 'stored'].includes(getLocal('kino-local-pack'));
const catalogueKey = 'kino-catalogue-choice';

function setCatalogue(mode) {
  if (combined()) {
    catalogueMode = mode === 'open' ? 'open' : 'expanded';
    metadata = catalogueMode === 'open' ? META.open : META;
  } else catalogueMode = CONFIG.public && !privateRows ? 'open' : 'personal';
  $('scope').querySelector('[value="review"]').disabled = !metadata.review;
}
function initCatalogue() {
  const choice = getLocal(catalogueKey);
  setCatalogue(choice);
  const useAll = catalogueMode === 'personal' ? getLocal('kino-personal-scope') === 'all' : choice === 'all';
  defaultScope = metadata.review && useAll ? 'all' : 'normal';
  $('scope').value = defaultScope;
  $('catalogueBtn').hidden = !combined() && !privateRows && !packSaved() && !metadata.review;
}
function catalogueSummary() {
  const all = includesCandidates();
  const n = catalogueSize(metadata) + (all ? metadata.review : 0);
  const label =
    catalogueMode === 'personal'
      ? 'Личный'
      : catalogueMode === 'open'
        ? 'Открытый'
        : all
          ? 'С кандидатами'
          : 'Расширенный';
  $('catalogueName').textContent = label;
  $('catalogueCount').textContent = 'Каталог · ' + N(n);
  $('catalogueBtn').setAttribute('aria-label', 'Сменить каталог · ' + label + ' · ' + N(n));
  const edition =
    catalogueMode === 'personal' ? 'Личный' : catalogueMode === 'open' ? 'Открытый' : 'Расширенный';
  $('edition').textContent =
    edition +
    ' каталог' +
    (all ? ' с кандидатами' : '') +
    ' · ' +
    N(n) +
    ' ' +
    num(n, 'карточка', 'карточки', 'карточек');
  const wider = $('widenSearch');
  wider.hidden = !!(rows.length || all || (!metadata.review && !combined()));
  if (!wider.hidden) {
    const widest = combined() ? META : metadata;
    wider.textContent = 'Искать во всех ' + N(catalogueSize(widest) + widest.review) + ' карточках';
  }
}

function showCatalogues() {
  const choice = (key, label, count, text, selected) =>
    uiButton(
      'data-catalogue="' + key + '" aria-pressed="' + !!selected + '"',
      '<span><b>' +
        label +
        (count ? ' · ' + N(count) : '') +
        '</b><small>' +
        text +
        '</small></span>' +
        '<span class="tick">' +
        (selected ? icon('check') : '') +
        '</span>',
      '',
      'btn catalogue-choice'
    );
  const all = includesCandidates();
  let content = '';
  if (CONFIG.public) {
    content += choice(
      'open',
      'Открытый',
      catalogueSize(META.open || META),
      'Только Викиданные и Русская Википедия. У каждой карточки есть год в этих источниках.',
      catalogueMode === 'open'
    );
    if (META.open) {
      content += choice(
        'expanded',
        'Расширенный',
        catalogueSize(META),
        'Открытый каталог и ещё ' +
          N(catalogueSize(META) - catalogueSize(META.open)) +
          ' фильмов из архивов и справочников. У дополнительных карточек есть ссылки на источники.',
        catalogueMode === 'expanded' && !all
      );
      content += choice(
        'all',
        'С кандидатами',
        catalogueSize(META) + META.review,
        'Расширенный каталог и ещё ' +
          N(META.review) +
          ' записей с пометкой «Проверка». Возможны повторы и ошибки в датах или типе фильма.',
        catalogueMode === 'expanded' && all
      );
    }
  }
  if (!CONFIG.public || privateRows || packSaved()) {
    const own = catalogueMode === 'personal';
    content += choice(
      'personal',
      'Личный',
      own ? catalogueSize(metadata) : 0,
      privateRows || packSaved() ? 'Файл .kino, сохранённый в этом браузере.' : 'Карточки из личной сборки.',
      own && !all
    );
    if (own && metadata.review)
      content += choice(
        'personal-all',
        'Личный с кандидатами',
        catalogueSize(metadata) + metadata.review,
        'Включая записи, которые требуют проверки.',
        all
      );
  }
  content +=
    '<p class="hint">Запрос, фильтры и записи о фильмах сохраняются при смене встроенного каталога. Выбор каталога запоминается на этом устройстве.</p>' +
    '<div class="inline">' +
    uiButton('id="loadPack"', 'Загрузить файл .kino', '', 'link') +
    uiButton('id="sources"', 'Источники и методика', '', 'link') +
    '</div>';
  openDialog('catalogues', 'Выберите каталог', content);
}

// Local packs have their own in-memory records, so swapping one requires a
// reload. Pass the query in this tab's history state, never in the shared URL.
// Consume the state immediately and reopen a card only if the target contains it.
function reloadCatalogue() {
  const query = captureQuery();
  delete query.catalogue;
  if (!['early', 'main'].includes(query.scope)) delete query.scope;
  const resume = { query, film: active?.id, page };
  try {
    history.replaceState({ resume }, '', location.href.split('#')[0]);
  } catch {
    location.hash = '';
  }
  location.reload();
}
function resumeCatalogue() {
  const resume = history.state?.resume;
  if (!resume || location.hash) return false;
  history.replaceState(null, '', location.href);
  applyQuery(resume.query, false);
  page = resume.page;
  filter(false);
  const d = byId.get(resume.film);
  if (d && withinCatalogue(d) && (d.scope !== 'review' || includesCandidates()))
    detail(d.id, { replace: true });
  return true;
}

async function chooseCatalogue(key) {
  const personal = key === 'personal' || key === 'personal-all';
  const all = key === 'all' || key === 'personal-all';
  flushWriting();
  closeDialog();
  const persisted = personal
    ? setLocal('kino-personal-scope', all ? 'all' : 'normal')
    : setLocal(catalogueKey, key);
  if (!persisted) toast('Выбор каталога действует до закрытия страницы.');
  if (personal !== (catalogueMode === 'personal')) {
    // The local file stays in IndexedDB until the user explicitly removes it.
    await localQueue;
    if (!persisted || storageProblem || !setLocal('kino-local-pack', personal ? '1' : 'stored'))
      throw Error('Сохраните библиотеку и проверьте доступ к хранилищу браузера.');
    reloadCatalogue();
    return;
  }
  if ((key === 'open' && active?.index_card) || (!all && active?.scope === 'review')) closeFilm(true, false);
  setCatalogue(key);
  defaultScope = all ? 'all' : 'normal';
  if (all || !['main', 'early'].includes(V('scope'))) $('scope').value = defaultScope;
  yearMax = V('whichYear') === 'release_year' ? metadata.maxy : 1991;
  filter();
}
