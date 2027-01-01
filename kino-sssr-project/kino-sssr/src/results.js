'use strict';

const columnDefs = {
  title: ['Название', 240],
  year: ['Год', 68],
  directors: ['Режиссёр', 143],
  studios: ['Студия', 132],
  duration: ['Мин', 57],
  genres: ['Жанры', 156],
  actors: ['В ролях', 190],
  languages: ['Язык', 115],
  regions: ['Республика', 140],
  writers: ['Сценарий', 145],
  composers: ['Композитор', 145],
  camera: ['Оператор', 145],
  color: ['Цвет', 90],
  kind: ['Вид', 120],
  mapGroup: ['Раздел карты', 175],
  release_year: ['Выход', 80],
  production: ['Производство', 120],
  kp_rating: ['КП', 65],
  kp_votes: ['Голоса КП', 107],
  audience_millions: ['Зрители, млн', 112],
  source_count: ['Источники', 100],
  watched: ['Смотрел', 48],
  date: ['Дата просмотра', 128],
  rating: ['Оценка', 68],
  folders: ['Папки', 155],
  note: ['Заметка', 185],
  review: ['Отзыв', 185],
  video: ['Видео', 45],
  bookmark: ['Закладка', 45],
};
const iconColumns = { watched: 'watch', bookmark: 'save', video: 'play' };
const columnSort = {
  title: 'name',
  year: 'asc',
  duration: 'long',
  kp_rating: 'rating',
  audience_millions: 'audience',
  source_count: 'sources',
  date: 'recent',
  rating: 'personal',
};
let columnsDraft = [],
  draggedColumn = '',
  tableCompact = false;
const device = () => (isSmall() ? 'Mobile' : 'Desktop');
const defaultColumns = (dev) =>
  (dev === 'Desktop'
    ? ['year', 'title', 'directors', 'studios', 'duration', 'video', 'watched', 'bookmark']
    : ['title', 'year', 'directors', 'duration', 'video', 'watched', 'bookmark']
  ).map((key) => ({ key, width: columnDefs[key][1] }));
function columns() {
  const saved = lib.prefs['columns' + device()] || [];
  const keys = new Set();
  const valid = saved.filter(({ key }) => {
    if (!Object.hasOwn(columnDefs, key) || keys.has(key)) return false;
    keys.add(key);
    return true;
  });
  return keys.has('title') ? valid : defaultColumns(device());
}
function mark(value) {
  const text = String(value ?? '');
  if (!text || !query.highlight.length) return E(text);
  const normalized = FilmSearch.lower(text);
  const ranges = [];
  for (const part of query.highlight) {
    if (part.length < 2) continue;
    let pos = normalized.indexOf(part);
    while (pos >= 0 && ranges.length < 250) {
      ranges.push([pos, pos + part.length]);
      pos = normalized.indexOf(part, pos + part.length);
    }
  }
  let html = '',
    end = 0;
  for (const [a, b] of ranges.sort((x, y) => x[0] - y[0] || y[1] - x[1])) {
    if (a < end) continue;
    html += E(text.slice(end, a)) + '<mark>' + E(text.slice(a, b)) + '</mark>';
    end = b;
  }
  return html + E(text.slice(end));
}
function headerColumn({ key, width }) {
  let name =
    key === 'year'
      ? {
          year: 'Год',
          production: 'Пр-во',
          release_year: 'Выход',
          finish: 'Готов',
          distribution_year: 'Прокат',
        }[which]
      : columnDefs[key][0];
  const sortType = columnSort[key];
  const activeSort =
    sortType &&
    (sortType === sort ||
      (key === 'year' && sort === 'desc') ||
      (key === 'title' && sort === 'nameDesc') ||
      (key === 'duration' && sort === 'short'));
  const cls = iconColumns[key] ? 'action-col' : '';
  const attr = key === 'title' ? 'min-width:' + width + 'px' : 'width:' + width + 'px';
  const content = iconColumns[key]
    ? icon(iconColumns[key])
    : sortType
      ? uiButton(
          'data-sort="' + key + '"',
          name + (activeSort ? (sort === 'asc' || sort === 'name' || sort === 'short' ? ' ↑' : ' ↓') : ''),
          'Сортировка · ' + name,
          'sort-link'
        )
      : name;
  return '<th class="' + cls + '" title="' + name + '" scope="col" style="' + attr + '">' + content + '</th>';
}
function columnValue(d, key) {
  const p = movie(d.id);
  switch (key) {
    case 'year':
      return d[which];
    case 'folders':
      return allFolders(d.id)
        .map((f) => f.name)
        .join(', ');
    case 'rating':
      return p.rating ? p.rating + '/10' : '';
    case 'date':
      return displayDate(p.watched);
    case 'review':
    case 'note':
      return p[key] || '';
    case 'kp_rating':
      return d.kp_rating ? N(+d.kp_rating.toFixed(1)) : '';
    case 'kp_votes':
    case 'audience_millions':
      return d[key] ? N(d[key]) : '';
    case 'actors':
      return join(d.actors?.slice(0, 4));
    case 'watched':
      return p.watched ? 'Да' : 'Нет';
    case 'bookmark':
      return saved(d.id) ? 'Да' : 'Нет';
    case 'video':
      return d.v ? 'https://www.youtube.com/watch?v=' + d.v : '';
    default:
      return human(d[key]);
  }
}
function actionIcon(d, key) {
  if (key === 'video')
    return d.v ? uiButton('data-video="' + d.id + '"', icon('play'), 'Видео · ' + d.title, 'yt') : '';
  const star = key === 'bookmark',
    isSet = star ? saved(d.id) : !!movie(d.id).watched;
  const hint = (star ? 'Избранное' : 'Просмотрено') + ' · ' + d.title + (star ? ' (B)' : ' (W)');
  return uiButton(
    'data-' + (star ? 'save' : 'watched') + '="' + d.id + '" aria-pressed="' + isSet + '"',
    icon(star ? 'save' : isSet ? 'check' : 'watch'),
    hint,
    (star ? 'star' : 'watchmark') + (isSet ? ' saved' : '')
  );
}
function filmName(d, cols) {
  const info = [];
  if (!cols.some((c) => c.key === 'kind') && (d.kind !== 'Игровой фильм' || !d.genres?.length))
    info.push(d.kind);
  if (!cols.some((c) => c.key === 'genres'))
    info.push(
      ...arr(d.genres)
        .filter((g) => !['короткометражка', 'мультфильм'].includes(g))
        .slice(0, 2)
    );
  if (sort === 'rating' && d.kp_rating) info.unshift('КП ' + columnValue(d, 'kp_rating'));
  if (sort === 'audience' && d.audience_millions) info.unshift(N(d.audience_millions) + ' млн');
  if (sort === 'personal' && movie(d.id).rating) info.unshift('★ ' + columnValue(d, 'rating'));
  if (sort === 'recent' && movie(d.id).watched) info.unshift(displayDate(movie(d.id).watched));
  let extra = '';
  if (tableCompact) {
    const bits = cols
      .filter(({ key }) => key !== 'title' && !iconColumns[key])
      .map(({ key }) => {
        const v = columnValue(d, key);
        if (!v) return '';
        if (key === 'duration') return N(v) + ' мин';
        if (key === 'kp_rating') return 'КП ' + v;
        if (key === 'rating') return '★ ' + v;
        return String(v);
      })
      .filter(Boolean);
    extra = '<div class="xs">' + mark(bits.join(' · ')) + '</div>';
  }
  const badge = d.scope === 'review' ? 'Проверка' : d.scope === 'early' ? 'Раннее' : '';
  return (
    uiButton('data-open="' + d.id + '"', mark(d.title), '', 'nm') +
    extra +
    '<div class="minor">' +
    (badge ? '<span class="flag">' + badge + '</span> ' : '') +
    mark(info.join(' · ')) +
    '</div>'
  );
}
function compactTable(width = $('tableWrap').clientWidth) {
  const usable = lib.prefs['columns' + device()] ? 730 : 818;
  return isSmall() || width < usable;
}
function render() {
  const last = Math.max(1, Math.ceil(rows.length / pageSize));
  page = Math.max(1, Math.min(page, last));
  shown = rows.slice((page - 1) * pageSize, page * pageSize);
  const cols = columns(),
    wrapper = $('tableWrap');
  wrapper.hidden = !rows.length;
  tableCompact = compactTable();
  wrapper.classList.toggle('cards', tableCompact);
  const actions = cols.filter((c) => iconColumns[c.key]);
  const layout = tableCompact ? [cols.find((c) => c.key === 'title'), ...actions] : cols;
  const minWidth = tableCompact ? 0 : layout.reduce((n, c) => n + c.width, 40);
  wrapper.querySelector('.list').style.minWidth = minWidth + 'px';
  const check =
    '<label class="row-pick"><input type="checkbox" id="pickPage" aria-label="Выбрать страницу"></label>';
  const head = tableCompact
    ? '<th class="pick-col">' +
      check +
      '</th><th>Выбрать страницу</th>' +
      actions.map((c) => '<th class="action-col" aria-label="' + columnDefs[c.key][0] + '"></th>').join('')
    : '<th class="pick-col">' + check + '</th>' + layout.map(headerColumn).join('');
  $('columnsHead').innerHTML = '<tr>' + head + '</tr>';
  $('films').innerHTML = shown
    .map((d) => {
      const cells = layout.map(({ key }) => {
        if (key === 'title') return '<td class="name-cell">' + filmName(d, cols) + '</td>';
        if (iconColumns[key]) return '<td class="action-col">' + actionIcon(d, key) + '</td>';
        const value = columnValue(d, key);
        const numeric = [
          'year',
          'duration',
          'date',
          'rating',
          'source_count',
          'kp_rating',
          'kp_votes',
          'audience_millions',
        ].includes(key);
        return (
          '<td class="' +
          (numeric ? 'number' : '') +
          '"><div class="clamp" title="' +
          E(value) +
          '">' +
          (value ? mark(value) : '—') +
          '</div></td>'
        );
      });
      return (
        '<tr data-id="' +
        d.id +
        '" class="' +
        (active?.id === d.id ? 'active ' : '') +
        (cursor === d.id ? 'current ' : '') +
        (selected.has(d.id) ? 'picked' : '') +
        '">' +
        '<td class="pick-col"><label class="row-pick"><input type="checkbox" data-pick="' +
        d.id +
        '" aria-label="Выбрать · ' +
        E(d.title) +
        '" ' +
        (selected.has(d.id) ? 'checked' : '') +
        '></label></td>' +
        cells.join('') +
        '</tr>'
      );
    })
    .join('');
  $('none').hidden = !!rows.length;
  const zero = $('none');
  zero.querySelector('h2').textContent =
    !extraReady && !indexError && query.terms.length ? 'Поиск по всей картотеке…' : 'Ничего не найдено';
  zero.querySelector('p').textContent = facets.folder?.include.length
    ? 'В этой папке нет подходящих фильмов в текущем издании.'
    : 'Измените запрос или уберите один из фильтров.';
  const pages = [],
    button = (i, v) =>
      uiButton(
        'data-pg="' + i + '"' + (i === page ? ' aria-current="page"' : ''),
        v,
        'Страница ' + i,
        i === page ? 'current' : ''
      );
  if (last > 1) {
    if (page > 1) pages.push(button(page - 1, icon('left')));
    let prev = 0;
    for (const i of [...new Set([1, page - 1, page, page + 1, last])].filter((i) => i > 0 && i <= last)) {
      if (i - prev > 1) pages.push('<span>…</span>');
      pages.push(button(i, String(i)));
      prev = i;
    }
    if (page < last) pages.push(button(page + 1, icon('right')));
  }
  $('pager').innerHTML = pages.join('');
  updateBulk();
}
function updateBulk() {
  const count = shown.filter((d) => selected.has(d.id)).length;
  $('pickPage').checked = !!shown.length && count === shown.length;
  $('pickPage').indeterminate = count > 0 && count < shown.length;
  $('bulk').hidden = !selected.size;
  if (selected.size) {
    $('bulk').innerHTML =
      '<strong>Выбрано ' +
      N(selected.size) +
      '</strong>' +
      (selected.size < rows.length
        ? uiButton('data-all-results', 'Все ' + N(rows.length), 'Выбрать все результаты', 'link')
        : '') +
      '<span class="spacer"></span>' +
      uiButton('data-bulk-folder', icon('folder') + 'В папку', '', 'btn dark') +
      uiButton('data-bulk-watch', 'Просмотрено') +
      (selected.size >= 2 && selected.size <= 6 ? uiButton('data-compare', icon('compare') + 'Сравнить') : '') +
      uiButton('data-unpick', icon('x'), 'Снять выделение', 'btn icon-btn');
  }
  for (const tr of $$('#films tr')) {
    const yes = selected.has(+tr.dataset.id);
    tr.classList.toggle('picked', yes);
    tr.querySelector('[data-pick]').checked = yes;
  }
}
function pick(id, range = false, yes = !selected.has(id)) {
  const a = rows.findIndex((d) => d.id === anchor),
    b = rows.findIndex((d) => d.id === id);
  if (b < 0) return;
  for (const d of range && a >= 0 ? rows.slice(Math.min(a, b), Math.max(a, b) + 1) : [rows[b]]) {
    if (yes) selected.add(d.id);
    else selected.delete(d.id);
  }
  anchor = id;
  cursor = id;
  updateBulk();
  focusRow(false);
}
function go(index) {
  page = index;
  render();
  cursor = shown[0]?.id ?? null;
  focusRow(false);
  $('results').scrollIntoView({ block: 'start' });
}
function focusRow(focus = true) {
  for (const tr of $$('#films tr')) {
    tr.classList.toggle('current', +tr.dataset.id === cursor);
    tr.classList.toggle('active', +tr.dataset.id === active?.id);
  }
  if (focus && cursor && view !== 'full') {
    const btn = document.querySelector('#films [data-open="' + cursor + '"]');
    btn?.focus({ preventScroll: true });
    btn?.scrollIntoView({ block: 'nearest' });
  }
}
function move(delta) {
  if (!rows.length) return;
  let i = rows.findIndex((r) => r.id === (active?.id || cursor));
  if (i < 0) i = delta > 0 ? -1 : rows.length;
  const d = rows[i + delta];
  if (!d) return;
  cursor = d.id;
  const nextPage = Math.floor((i + delta) / pageSize) + 1;
  if (page !== nextPage) {
    page = nextPage;
    render();
  }
  if (active) detail(d.id, { replace: true });
  focusRow();
}
function showColumns(fresh = true) {
  if (fresh) columnsDraft = columns().map((c) => ({ ...c }));
  const items = columnsDraft.concat(
    Object.keys(columnDefs)
      .filter((k) => !columnsDraft.some((c) => c.key === k))
      .map((key) => ({ key, width: columnDefs[key][1] }))
  );
  const layouts = [...lib.layouts].filter(([, l]) => l.device === device());
  const list = items
    .map(({ key, width }, i) => {
      const on = i < columnsDraft.length;
      return (
        '<div class="column-row" data-col-row="' +
        key +
        '" draggable="' +
        on +
        '">' +
        '<label class="check"><input type="checkbox" data-col="' +
        key +
        '" ' +
        (on ? 'checked' : '') +
        (key === 'title' ? ' disabled' : '') +
        '>' +
        columnDefs[key][0] +
        '</label>' +
        (on
          ? '<div class="inline">' +
            (device() === 'Desktop'
              ? '<input type="number" data-width="' +
                key +
                '" aria-label="Ширина · ' +
                columnDefs[key][0] +
                '" min="40" max="700" value="' +
                width +
                '">'
              : '') +
            uiButton('data-col-move="-1"' + (!i ? ' disabled' : ''), icon('up'), 'Выше', 'icon-btn') +
            uiButton(
              'data-col-move="1"' + (i === columnsDraft.length - 1 ? ' disabled' : ''),
              icon('down'),
              'Ниже',
              'icon-btn'
            ) +
            '</div>'
          : '') +
        '</div>'
      );
    })
    .join('');
  const pos = fresh ? 0 : $('dialog').scrollTop;
  openDialog(
    'columns',
    'Столбцы · ' + (isSmall() ? 'телефон' : 'компьютер'),
    '<p class="hint">Выберите поля и измените их порядок стрелками или перетаскиванием.' +
      (isSmall() ? ' На узком экране поля собраны под названием.' : ' Ширина указана в пикселях.') +
      '</p>' +
      layouts
        .map(
          ([id, l]) =>
            '<div class="saved-row">' +
            uiButton('data-load-layout="' + id + '"', E(l.name), '', 'link') +
            uiButton('data-remove-layout="' + id + '"', icon('trash'), 'Удалить раскладку', 'icon-btn') +
            '</div>'
        )
        .join('') +
      '<div class="column-list">' +
      list +
      '</div><div class="dialog-actions sticky">' +
      uiButton('data-col-reset', 'По умолчанию', '', 'link') +
      uiButton('data-layout-save', 'Сохранить как…') +
      uiButton('data-col-apply', 'Применить', '', 'btn dark') +
      '</div>'
  );
  $('dialog').scrollTop = pos;
}
function moveColumn(from, to) {
  if (from < 0 || to < 0 || from >= columnsDraft.length || to >= columnsDraft.length) return;
  columnsDraft.splice(to, 0, columnsDraft.splice(from, 1)[0]);
  showColumns(false);
}
function columnAction(d, b) {
  if (d.colMove) {
    const i = columnsDraft.findIndex((c) => c.key === b.closest('[data-col-row]').dataset.colRow);
    moveColumn(i, i + Number(d.colMove));
  } else if ('colApply' in d) {
    edit({ ['pref:columns' + device()]: columnsDraft });
    closeDialog();
  } else if ('colReset' in d) {
    columnsDraft = defaultColumns(device());
    showColumns(false);
  } else if ('layoutSave' in d) {
    askName('Новая раскладка', '', (name) => {
      edit({
        ['layout:' + L.uid()]: { name, columns: columnsDraft, device: device() },
        ['pref:columns' + device()]: columnsDraft,
      });
      closeDialog();
    });
  } else if (d.loadLayout) {
    const layout = lib.layouts.get(d.loadLayout);
    if (layout) edit({ ['pref:columns' + device()]: layout.columns });
    closeDialog();
  } else if (d.removeLayout) {
    edit({ ['layout:' + d.removeLayout]: null }, { undo: true, message: 'Раскладка удалена' });
    showColumns(false);
  }
}
