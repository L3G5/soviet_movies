'use strict';
let namedAction = null,
  confirmAction = null,
  folderTargets = [],
  previousSearch = null;
let diaryYear = '',
  diaryMonth = '';
function askName(title, initial, action) {
  namedAction = action;
  openDialog(
    'name',
    title,
    '<form id="nameForm"><label class="field"><span>Название</span>' +
      '<input id="newName" placeholder="Название" required maxlength="100" value="' +
      E(initial) +
      '"></label>' +
      '<div class="dialog-actions"><button type="button" class="link dialog-close">Отмена</button><button class="btn dark">Сохранить</button></div></form>',
    { focus: 'newName' }
  );
  $('newName').select();
}
function confirmChoice(title, text, yes, action) {
  confirmAction = action;
  openDialog(
    'confirm',
    title,
    '<p>' +
      E(text) +
      '</p><div class="dialog-actions">' +
      uiButton('data-cancel', 'Отмена') +
      uiButton('data-accept', E(yes), '', 'btn dark') +
      '</div>'
  );
}
function checkedName(input) {
  const name = input.value.trim();
  if (!name) {
    input.focus();
    toast('Введите название.');
    return '';
  }
  return name;
}
function createFolder(input, ids = [], after = null) {
  const name = checkedName(input);
  if (!name) return;
  if ([...lib.folders.values()].some((f) => cmp(name, f.name) === 0))
    return toast('Папка с таким названием уже есть.');
  const id = L.uid(),
    changes = { ['folder:' + id]: name };
  for (const film of ids) changes[member(id, film)] = true;
  edit(changes, { message: 'Создана папка «' + name + '»', undo: true });
  if (after) after(id);
  else showFolders();
}
function showFolders() {
  const html = [...lib.folders.values()]
    .map((f) => {
      const available = [...f.ids].filter((id) => byId.has(id)).length;
      return (
        '<div class="saved-row">' +
        uiButton(
          'data-folder-open="' + f.id + '"',
          icon(f.id === 'saved' ? 'save' : 'folder') +
            '<span>' +
            E(f.name) +
            '</span> <small>' +
            N(available) +
            (available !== f.ids.size ? ' из ' + N(f.ids.size) : '') +
            '</small>',
          '',
          'open-item'
        ) +
        (f.id !== 'saved'
          ? uiButton('data-rename-folder="' + f.id + '"', icon('edit'), 'Переименовать', 'icon-btn') +
            uiButton('data-delete-folder="' + f.id + '"', icon('trash'), 'Удалить папку', 'icon-btn')
          : '') +
        '</div>'
      );
    })
    .join('');
  openDialog(
    'folders',
    'Мои папки',
    '<form id="folderForm" class="inline new-row"><input required maxlength="100" id="newFolderName" placeholder="Название новой папки" aria-label="Название новой папки">' +
      '<button class="btn dark">' +
      icon('plus') +
      'Создать</button></form>' +
      html +
      '<p class="hint">В одной папке может быть сколько угодно фильмов. Если какой-то фильм доступен только в другом издании, его закладка сохранится.</p>'
  );
}
function folderView(id, toggle = false) {
  const f = lib.folders.get(id);
  if (!f) return;
  const already = facets.folder?.include.length === 1 && facets.folder.include[0] === id;
  if (!already) previousSearch = captureQuery();
  closeDialog();
  closeFilm(true, false);
  if (already && toggle) {
    applyQuery(previousSearch || {});
    previousSearch = null;
  } else {
    const expand = combined() && [...f.ids].some((key) => byId.get(key)?.index_card);
    applyQuery({ catalogue: expand ? 'expanded' : catalogueMode, scope: 'all', facets: { folder: { include: [id] } } });
  }
  window.scrollTo(0, 0);
}
function editFolders(ids) {
  if (!ids.length) return;
  folderTargets = [...new Set(ids)];
  const list = [...lib.folders.values()]
    .map((f) => {
      const present = folderTargets.reduce((n, id) => n + Number(f.ids.has(id)), 0);
      return (
        '<label class="check folder-check"><input type="checkbox" data-target-folder="' +
        f.id +
        '" data-original="' +
        present +
        '" ' +
        (present === folderTargets.length ? 'checked' : '') +
        '><span>' +
        E(f.name) +
        '</span><small>' +
        N(present) +
        ' из ' +
        N(folderTargets.length) +
        '</small></label>'
      );
    })
    .join('');
  openDialog(
    'assign',
    ids.length === 1
      ? 'Папки · ' + byId.get(ids[0]).title
      : 'В папку · ' + N(ids.length) + ' ' + num(ids.length, 'фильм', 'фильма', 'фильмов'),
    '<form id="assignForm">' +
      list +
      '<label class="field new-row"><span>Или создать новую папку</span><input id="assignNew" maxlength="100" placeholder="Название новой папки"></label>' +
      '<p class="hint">Отметьте папки, куда добавить все выбранные фильмы. Снимите отметку, чтобы убрать фильмы из папки. Частично заполненные папки без изменений сохранят свой состав.</p>' +
      '<div class="dialog-actions"><button type="button" class="link dialog-close">Отмена</button><button class="btn dark">Применить</button></div></form>'
  );
  for (const cb of $$('[data-target-folder]'))
    cb.indeterminate = +cb.dataset.original > 0 && +cb.dataset.original < ids.length;
}
function applyFolders() {
  const changes = {},
    newName = V('assignNew').trim();
  if (newName) {
    if ([...lib.folders.values()].some((f) => cmp(f.name, newName) === 0))
      return toast('Уже есть папка с таким названием.');
    const id = L.uid();
    changes['folder:' + id] = newName;
    for (const film of folderTargets) changes[member(id, film)] = true;
  }
  for (const cb of $$('[data-target-folder]')) {
    const fid = cb.dataset.targetFolder;
    if (cb.indeterminate || !lib.folders.has(fid)) continue;
    for (const film of folderTargets)
      if (lib.folders.get(fid).ids.has(film) !== cb.checked) changes[member(fid, film)] = cb.checked || null;
  }
  if (!Object.keys(changes).length) {
    closeDialog();
    return;
  }
  closeDialog();
  selected.clear();
  edit(changes, { message: 'Папки обновлены', undo: true });
}
function deleteFolder(id) {
  const f = lib.folders.get(id);
  if (!f || id === 'saved') return;
  confirmChoice(
    'Удалить «' + f.name + '»?',
    'Исчезнет только эта папка. Остальные закладки, просмотры и записи сохранятся.',
    'Удалить',
    () => {
      const changes = { ['folder:' + id]: null };
      for (const film of f.ids) changes[member(id, film)] = null;
      if (facets.folder)
        for (const key of ['include', 'exclude'])
          facets.folder[key] = facets.folder[key].filter((x) => x !== id);
      edit(changes, { message: 'Папка удалена', undo: true });
    }
  );
}
function bulkWatched() {
  if (!selected.size) return;
  const ids = [...selected];
  openDialog(
    'bulk-watched',
    'Просмотр · ' + N(ids.length),
    '<form id="bulkWatchedForm"><label class="field"><span>Дата просмотра</span><input id="bulkDate" type="date" required max="' +
      today() +
      '" value="' +
      today() +
      '"></label>' +
      '<label class="check"><input id="keepDate" type="checkbox" checked>Сохранить уже указанные даты</label>' +
      '<div class="dialog-actions">' +
      uiButton('data-bulk-unwatch', 'Снять отметку', '', 'link') +
      '<button class="btn dark">Применить</button></div></form>'
  );
}
function applyBulkWatched(day) {
  const changes = {};
  for (const id of selected) {
    if (day && $('keepDate').checked && movie(id).watched) continue;
    changes[keyMovie(id, 'watched')] = day;
  }
  selected.clear();
  closeDialog();
  if (!edit(changes, { message: day ? 'Просмотры отмечены' : 'Отметки сняты', undo: true })) updateBulk();
}
function savePreset() {
  const q = captureQuery();
  askName('Сохранить поиск', q.q.slice(0, 65), (name) => {
    if ([...lib.presets.values()].some((p) => cmp(p.name, name) === 0))
      return toast('Название занято. Обновите поиск в разделе «Поиски».');
    const id = L.uid();
    closeDialog();
    edit({ ['preset:' + id]: { name, query: q } }, { message: 'Поиск «' + name + '» сохранён', undo: true });
  });
}
function showPresets() {
  const list = [...lib.presets]
    .map(([id, p]) => {
      const q = prepareSavedQuery(p.query);
      const labels = [
        combined() ? (q.catalogue === 'open' ? 'Открытый' : 'Расширенный') : '',
        q.scope === 'all' ? 'Все разделы' : q.scope === 'review' ? 'Требуют проверки' : '',
        q.q,
        q.from !== '1918' || q.to !== '1991' ? q.from + '–' + q.to : '',
        ...Object.entries(q.facets).flatMap(([k, t]) => [
          ...t.include.map((x) => nameOf(k, x)),
          ...t.exclude.map((x) => '− ' + nameOf(k, x)),
        ]),
        ...q.kind,
        ...q.has.map((k) => flags[k]),
        q.status === 'seen' ? 'Просмотрено' : q.status ? 'Не смотрел' : '',
      ].filter(Boolean);
      return (
        '<div class="saved-row">' +
        uiButton(
          'data-preset="' + id + '"',
          '<span>' + E(p.name) + '<small>' + E(labels.join(' · ') || 'Все фильмы') + '</small></span>',
          '',
          'open-item'
        ) +
        uiButton('data-update-preset="' + id + '"', icon('save'), 'Обновить текущими условиями', 'icon-btn') +
        uiButton('data-rename-preset="' + id + '"', icon('edit'), 'Переименовать', 'icon-btn') +
        uiButton('data-delete-preset="' + id + '"', icon('trash'), 'Удалить', 'icon-btn') +
        '</div>'
      );
    })
    .join('');
  openDialog(
    'presets',
    'Сохранённые поиски',
    uiButton('data-save-preset', icon('plus') + 'Сохранить текущий поиск', '', 'btn dark') +
      '<p class="hint">Поиск запоминает каталог, запрос, фильтры и сортировку. При каждом открытии результаты обновляются.</p>' +
      (list || '<p class="empty">Пока нет сохранённых поисков.</p>')
  );
}
function presetAction(d) {
  const id = d.preset || d.renamePreset || d.deletePreset || d.updatePreset;
  const p = lib.presets.get(id);
  if (!p) return;
  if (d.preset) {
    closeDialog();
    closeFilm(true, false);
    applyQuery(p.query);
    window.scrollTo(0, 0);
  } else if (d.renamePreset)
    askName('Переименовать поиск', p.name, (name) => {
      edit({ ['preset:' + id]: { ...p, name } });
      showPresets();
    });
  else if (d.updatePreset)
    confirmChoice(
      'Обновить «' + p.name + '»?',
      'Сохранённые условия будут заменены текущими.',
      'Обновить',
      () => {
        edit(
          { ['preset:' + id]: { ...p, query: captureQuery() } },
          { message: 'Условия обновлены', undo: true }
        );
      }
    );
  else if (d.deletePreset)
    confirmChoice('Удалить поиск?', '«' + p.name + '» исчезнет из сохранённых поисков.', 'Удалить', () => {
      edit({ ['preset:' + id]: null }, { message: 'Поиск удалён', undo: true });
    });
}
function showDiary(fresh = false) {
  let watchedList = [...lib.movies]
    .filter(([, p]) => p.watched)
    .sort((a, b) => b[1].watched.localeCompare(a[1].watched));
  const years = [...new Set(watchedList.map(([, p]) => p.watched.slice(0, 4)))];
  if (fresh || !years.includes(diaryYear)) {
    diaryYear = years[0];
    diaryMonth = '';
  }
  if (!years.length) {
    openDialog(
      'diary',
      'Дневник просмотров',
      '<p class="empty">Отметьте просмотр кнопкой ' +
        icon('watch') +
        ' или клавишей W. Дату можно изменить в карточке фильма.</p>'
    );
    return;
  }
  const annual = watchedList.filter(([, p]) => p.watched.startsWith(diaryYear));
  const counts = Array(12).fill(0);
  annual.forEach(([, p]) => counts[+p.watched.slice(5, 7) - 1]++);
  const months = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const bars = months
    .map((m, i) => {
      const value = counts[i],
        month = String(i + 1).padStart(2, '0');
      return uiButton(
        'data-month="' +
          month +
          '" aria-pressed="' +
          (diaryMonth === month) +
          '"' +
          (!value ? ' disabled' : ''),
        '<b>' +
          N(value) +
          '</b><i style="height:' +
          Math.max(2, (82 * value) / Math.max(...counts)) +
          'px"></i><span>' +
          m +
          '</span>',
        m + ' · ' + value,
        'month'
      );
    })
    .join('');
  const list = diaryMonth ? annual.filter(([, p]) => p.watched.slice(5, 7) === diaryMonth) : annual;
  const lines = new Map();
  for (const [id, p] of list) {
    const d = byId.get(id);
    const line = uiButton(
      'data-open="' + id + '" ' + (!d ? 'disabled' : ''),
      '<span>' +
        E(d?.year || '—') +
        '</span><b>' +
        E(d?.title || '№ ' + id + ' · Другое издание') +
        (p.review || p.note ? '<small>' + E((p.review || p.note).slice(0, 140)) + '</small>' : '') +
        '</b><small>' +
        (p.rating ? '★ ' + p.rating : '') +
        '</small>',
      '',
      'related'
    );
    lines.set(p.watched, (lines.get(p.watched) || '') + line);
  }
  const pos = fresh ? 0 : $('dialog').scrollTop;
  openDialog(
    'diary',
    'Дневник просмотров',
    '<div class="inline"><label>Год <select id="diaryYear">' +
      years.map((y) => '<option ' + (y === diaryYear ? 'selected' : '') + '>' + y + '</option>').join('') +
      '</select></label>' +
      '<span class="spacer"></span><strong>' +
      N(annual.length) +
      ' ' +
      num(annual.length, 'фильм', 'фильма', 'фильмов') +
      '</strong></div>' +
      '<div class="months">' +
      bars +
      '</div><p class="hint">По дате последнего просмотра. Изменить её можно в карточке фильма.</p>' +
      '<div class="dialog-actions">' +
      (diaryMonth ? uiButton('data-month=""', 'Весь год', '', 'link') : '') +
      uiButton('data-view-diary', 'Открыть в таблице') +
      '</div>' +
      [...lines]
        .map(([date, items]) => '<div class="diary-day"><h3>' + displayDate(date) + '</h3>' + items + '</div>')
        .join('')
  );
  $('dialog').scrollTop = pos;
}
function diaryResults() {
  const from = diaryYear + '-' + (diaryMonth || '01') + '-01';
  const to = diaryMonth
    ? diaryYear + '-' + diaryMonth + '-' + new Date(+diaryYear, +diaryMonth, 0).getDate()
    : diaryYear + '-12-31';
  closeDialog();
  closeFilm(true, false);
  applyQuery({ seenFrom: from, seenTo: to, sort: 'recent', scope: 'all', catalogue: 'expanded' });
  window.scrollTo(0, 0);
}
function encodeSearch(state) {
  const s = prepareSavedQuery(state),
    base = defaults();
  const delta = Object.fromEntries(Object.entries(s).filter(([k, v]) => !L.equal(base[k], v)));
  if (CONFIG.public && !privateRows) delta.catalogue = s.catalogue;
  delta.scope = s.scope;
  return '#find=' + encodeURIComponent(JSON.stringify(delta));
}
function readRoute(initial = false) {
  const hash = location.hash;
  const map = hash.match(/^#map(?:-(\d+)|\/([a-z]+))?$/);
  if (map) {
    if (initial) filter();
    return enterAtlas({
      id: +map[1],
      group: atlasData.groups.findIndex((g) => g.key === map[2]),
      fromHash: true,
    });
  }
  if (atlasOpen) leaveAtlas(false);
  if (!initial && !hash.startsWith('#film-')) closeFilm(false, false);
  if (hash.startsWith('#find=')) {
    try {
      const data = JSON.parse(decodeURIComponent(hash.slice(6)));
      if (!data || typeof data !== 'object') throw Error();
      const q = prepareSavedQuery(data);
      lastQuery = JSON.stringify(q);
      applyQuery(q);
      return;
    } catch {
      toast('Не удалось разобрать ссылку на поиск.');
    }
  }
  if (initial) filter();
  const match = hash.match(/^#film-(\d+)$/);
  if (match) detail(+match[1], { fromHash: true });
  else if (hash === '#privacy') showPrivacy();
}
async function share(film = null) {
  const state = captureQuery();
  if (
    !film &&
    (state.facets.folder ||
      state.where === 'personal' ||
      state.myRating ||
      state.seenFrom ||
      state.seenTo ||
      state.status ||
      state.hasFix ||
      state.hasNote ||
      state.hasReview)
  ) {
    return toast('Для ссылки уберите личные фильтры. Поиск с ними можно сохранить в «Поиски».');
  }
  const hash = film
    ? (atlasOpen && byId.get(+film)?.mapPoint ? '#map-' : '#film-') + film
    : encodeSearch(state);
  let base = location.href.split('#')[0];
  if (location.protocol === 'file:') {
    base = CONFIG.siteUrl;
    if (!CONFIG.public) toast('В открытом издании часть карточек может отсутствовать.');
  }
  const link = base + hash;
  try {
    await navigator.clipboard.writeText(link);
    toast('Ссылка скопирована' + (CONFIG.public && !privateRows ? '' : ' · для этой версии каталога'));
  } catch {
    openDialog(
      'share',
      'Ссылка на ' + (film ? 'фильм' : 'поиск'),
      '<textarea readonly rows="4" id="linkText" aria-label="Ссылка">' + E(link) + '</textarea>',
      { focus: 'linkText' }
    );
    $('linkText').select();
  }
}
function fileDownload(parts, name, type = 'application/json') {
  const blob = new Blob(parts, { type: type + ';charset=utf-8' });
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function backup() {
  flushWriting();
  $('options').hidden = true;
  fileDownload([L.pack(library)], 'kino-library-' + today() + '.json');
}
async function download(type) {
  $('options').hidden = true;
  const data =
    type === 'one' && active ? [active] : selected.size ? rows.filter((r) => selected.has(r.id)) : rows.slice();
  if (!data.length) return toast('Пустая выборка');
  const csv = type === 'csv';
  const cell = (v) =>
    '"' +
    String(v ?? '')
      .replace(/^([=+\-@\t\r])/, "'$1")
      .replaceAll('"', '""') +
    '"';
  const fields = columns().map((c) => c.key);
  const parts = [csv ? '\ufeffid;' + fields.map((k) => cell(columnDefs[k][0])).join(';') + '\r\n' : '['];
  if (!csv && data.length > 500) data.sort((a, b) => a.id - b.id);
  if (data.length > 100) toast('Готовим выгрузку…');
  let buf = '';
  for (let i = 0; i < data.length; i++) {
    const d = data[i];
    if (csv) buf += d.id + ';' + fields.map((key) => cell(columnValue(d, key))).join(';') + '\r\n';
    else buf += (i ? ',' : '') + JSON.stringify(corrected(await full(d)));
    if (i % 500 === 499) {
      parts.push(new Blob([buf]));
      buf = '';
      await tick();
    }
  }
  parts.push(buf + (csv ? '' : ']'));
  fileDownload(
    parts,
    'kino-sssr-' + (type === 'one' ? data[0].id : data.length) + (csv ? '.csv' : '.json'),
    csv ? 'text/csv' : 'application/json'
  );
  toast('Выгружено · ' + N(data.length));
}
async function importFile(file) {
  if (!file) return;
  if (file.size > 160 * 1024 * 1024) throw Error('Файл слишком большой.');
  const input = JSON.parse(await file.text());
  if (Array.isArray(input)) {
    const changes = {};
    for (const v of input) {
      const id = typeof v === 'number' ? v : v?.id;
      if (
        byId.has(id) &&
        (typeof v === 'number' || byId.get(id).title === v.title || byId.get(id).raw.title === v.title)
      )
        changes[member('saved', id)] = true;
    }
    if (!Object.keys(changes).length) throw Error('Не найдены знакомые карточки.');
    closeDialog();
    if (!edit(changes, { message: 'Распознано карточек · ' + N(Object.keys(changes).length), undo: true }))
      toast('Все эти фильмы уже в избранном.');
    return;
  }
  const imported = L.unpack(input);
  if (!Object.keys(imported.cells).length) throw Error('В этом файле пустая библиотека.');
  confirmChoice(
    'Объединить библиотеки?',
    'Текущие данные сохранятся. При несовместимых правках вы сможете выбрать нужную версию.',
    'Объединить',
    async () => {
      const merged = await mergeDialog([library, imported], 'Из файла');
      if (merged) {
        applyLibrary(merged);
        libraryChanged();
        toast('Библиотека загружена');
      }
    }
  );
}
