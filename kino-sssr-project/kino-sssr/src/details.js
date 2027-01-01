const A = (url, s, cl = '') =>
  url && /^https?:\/\//i.test(url)
    ? '<a target="_blank" rel="noopener noreferrer" class="' +
      cl +
      '" href="' +
      E(url) +
      '">' +
      s.replace(
        /↗$/,
        '<svg aria-hidden="true" style="width:.9em;height:.9em;vertical-align:-.04em;display:inline-block;stroke:currentColor;stroke-width:1.8;fill:none" viewBox="0 0 16 16"><path d="M3 13L13 3M4 3H13V12"/></svg>'
      ) +
      '</a>'
    : '';
const row = (name, v) =>
  v ? '<div class="row"><div class="key">' + E(name) + '</div><div>' + v + '</div></div>' : '';
const R = (name, v) => row(name, E(human(v)));
const section = (title, content) =>
  content ? '<section class="section"><h3>' + E(title) + '</h3>' + content + '</section>' : '';
const more = (title, content) =>
  content ? '<details><summary>' + E(title) + '</summary>' + content + '</details>' : '';
const person = (n, w) =>
  '<button class="person" data-look="' + w + '" data-term="' + E(n) + '">' + E(n) + '</button>';
const people = (p, w) =>
  arr(p)
    .map((n) => person(n, w))
    .join(', ');
const links = (a, w) =>
  arr(a)
    .map((n) => '<button class="tag" data-look="' + w + '" data-term="' + E(n) + '">' + E(n) + '</button>')
    .join('');
const fmtDate = (x) =>
  arr(x)
    .map((v) => String(v).replace(/^(\d{4})-(\d\d)-(\d\d)$/, '$3.$2.$1'))
    .join(', ');
const tag = (x) => (x ? '<span>' + E(x) + '</span>' : '');

let textSaveTimer = 0,
  lastDetailRaw = null;
const reviewNames = { review: 'Мой отзыв', note: 'Личная заметка' };
const correctionNames = {
  title: 'Название',
  year: 'Год каталога',
  duration: 'Хронометраж, мин',
  directors: 'Режиссёры',
  studios: 'Студии',
  genres: 'Жанры',
  synopsis: 'Сюжет',
};
function profileButtons(d) {
  const id = d.id,
    p = movie(id),
    favs = allFolders(id);
  const editFields = Object.keys(reviewNames)
    .map(
      (key) =>
        '<label class="field"><span>' +
        reviewNames[key] +
        '</span><textarea id="my-' +
        key +
        '" data-text="' +
        key +
        '" data-film="' +
        id +
        '" maxlength="50000" rows="' +
        (key === 'review' ? 4 : 2) +
        '" placeholder="' +
        (key === 'review' ? 'Что запомнилось в фильме?' : 'Например, с кем посмотреть') +
        '">' +
        E(p[key]) +
        '</textarea></label>'
    )
    .join('');
  return (
    '<section class="section profile" id="profile"><div class="inline"><h3>Моя запись</h3><span class="spacer"></span>' +
    uiButton('data-correct="' + id + '"', icon('edit') + 'Правки', 'Изменить данные фильма для себя', 'link') +
    '</div>' +
    '<div class="personal-line">' +
    uiButton(
      'data-watched="' + id + '" aria-pressed="' + !!p.watched + '"',
      icon(p.watched ? 'check' : 'watch') +
        '<span>' +
        (p.watched ? 'Просмотрено' : 'Отметить просмотр') +
        '</span>',
      'Просмотрено (W)',
      'btn'
    ) +
    '<label class="watch-date" ' +
    (p.watched ? '' : 'hidden') +
    '>Дата <input type="date" id="watchedDate" aria-label="Дата просмотра" value="' +
    E(p.watched || today()) +
    '" max="' +
    today() +
    '"></label>' +
    '<label class="rate">Оценка <select id="rating" aria-label="Моя оценка"><option value="">—</option>' +
    Array.from(
      { length: 10 },
      (_, i) =>
        '<option value="' +
        (i + 1) +
        '" ' +
        (p.rating === i + 1 ? 'selected' : '') +
        '>' +
        (i + 1) +
        '/10</option>'
    ).join('') +
    '</select></label></div>' +
    '<div id="movieFolders">' +
    favs
      .map((f) => uiButton('data-folder-open="' + f.id + '"', icon('folder') + E(f.name), '', 'chip'))
      .join('') +
    '</div>' +
    '<details id="writing" ' +
    (p.review || p.note ? 'open' : '') +
    '><summary>Отзыв и заметка</summary>' +
    editFields +
    '<div class="inline"><span class="sub" id="writeStatus">Видно только вам</span><span class="spacer"></span>' +
    uiButton('data-write', 'Сохранить', '', 'btn dark') +
    '</div></details></section>'
  );
}
function flushWriting(notify = false) {
  clearTimeout(textSaveTimer);
  const pending = $$('#profile [data-text][data-dirty]');
  if (!pending.length && !notify) return;
  const changes = {};
  for (const input of pending) {
    changes[keyMovie(input.dataset.film, input.dataset.text)] = input.value.trim() ? input.value : null;
    delete input.dataset.dirty;
  }
  if (pending.length) edit(changes);
  if ($('writeStatus'))
    $('writeStatus').textContent = storageProblem ? 'В памяти вкладки' : 'Сохранено на устройстве';
  if (notify) toast(storageProblem ? 'Выгрузите резервную копию' : 'Запись сохранена');
}
function updatePersonalButtons() {
  if (!active) return;
  const p = movie(active.id);
  for (const b of $$('#sheet [data-watched]')) {
    b.setAttribute('aria-pressed', String(!!p.watched));
    const text = b.querySelector('span');
    b.innerHTML =
      icon(p.watched ? 'check' : 'watch') +
      (text ? '<span>' + (p.watched ? 'Просмотрено' : 'Отметить просмотр') + '</span>' : '');
  }
  if ($('watchedDate')) {
    $('watchedDate').parentNode.hidden = !p.watched;
    $('watchedDate').value = p.watched || today();
    $('rating').value = p.rating || '';
  }
  if ($('movieFolders'))
    $('movieFolders').innerHTML = allFolders(active.id)
      .map((f) => uiButton('data-folder-open="' + f.id + '"', icon('folder') + E(f.name), '', 'chip'))
      .join('');
  for (const b of $$('#sheet [data-save]')) b.setAttribute('aria-pressed', String(saved(active.id)));
  updatePosition();
}
function toggleSaved(id) {
  const yes = !saved(id);
  edit(
    { [member('saved', id)]: yes || null },
    { message: yes ? 'Добавлено в избранное' : 'Убрано из избранного', undo: true }
  );
}
function watched(id, day = undefined) {
  const value = day === undefined ? (movie(id).watched ? null : today()) : day;
  if (value && (!L.date(value) || value > today())) {
    toast('Выберите дату не позднее сегодняшней.');
    updatePersonalButtons();
    return;
  }
  edit(
    { [keyMovie(id, 'watched')]: value || null },
    { message: value ? 'Просмотрено · ' + displayDate(value) : 'Отметка о просмотре снята', undo: true }
  );
}
function updatePosition() {
  if (!active || !$('filmPosition')) return;
  if (atlasOpen) return updateTabPosition();
  const i = rows.indexOf(active);
  $('filmPosition').textContent = i < 0 ? 'Вне выборки' : N(i + 1) + ' из ' + N(rows.length);
  for (const b of $$('#sheet [data-step]')) {
    b.disabled = !rows.length || (i >= 0 && !rows[i + +b.dataset.step]);
  }
}
function detailBar(d) {
  return (
    '<div class="sheetbar">' +
    uiButton('data-step="-1"', icon('left'), 'Предыдущий фильм', 'icon-btn') +
    uiButton('data-step="1"', icon('right'), 'Следующий фильм', 'icon-btn') +
    '<span class="sub" id="filmPosition"></span><span class="spacer"></span>' +
    uiButton(
      'data-save="' + d.id + '" aria-pressed="' + saved(d.id) + '"',
      icon('save'),
      'Избранное (B)',
      'icon-btn'
    ) +
    uiButton('data-folder-add="' + d.id + '"', icon('folder'), 'В папку (Shift+B)', 'icon-btn') +
    uiButton(
      'data-watched="' + d.id + '" aria-pressed="' + !!movie(d.id).watched + '"',
      icon(movie(d.id).watched ? 'check' : 'watch'),
      'Просмотрено (W)',
      'icon-btn'
    ) +
    uiButton('data-share-film="' + d.id + '"', icon('link'), 'Ссылка на фильм', 'icon-btn') +
    uiButton('data-dl="one"', icon('download'), 'Сохранить JSON', 'icon-btn extra-btn') +
    (atlasOpen
      ? uiButton('data-atlas="locate" data-id="' + d.id + '"', icon('pin'), 'Показать на карте', 'icon-btn')
      : uiButton(
          'data-expand',
          icon(view === 'full' ? 'collapse' : 'expand'),
          view === 'full' ? 'Вернуть список (F)' : 'На всю ширину (F)',
          'icon-btn expand-btn'
        ) + uiButton('data-close-film', icon('x'), 'К списку (Esc)', 'icon-btn close')) +
    '</div>'
  );
}
function setView(next) {
  const old = view;
  if (old !== 'full' && next === 'full') savedLocation = scrollY;
  view = next;
  document.body.classList.toggle('reading', view === 'full');
  document.body.classList.toggle('split-view', view === 'split');
  $('workspace').dataset.view = view;
  $('sheet').hidden = view === 'list';
  $('separator').hidden = view !== 'split';
  fitSheet();
  $('separator').setAttribute('aria-valuenow', String(lib.prefs.split || 44));
  if (view === 'full' && old !== view) window.scrollTo(0, 0);
  if (view !== 'full' && old !== view) {
    render();
    if (old === 'full') window.scrollTo(0, savedLocation);
  }
}
function expand() {
  if (atlasOpen) return maximizeTabs();
  if (!active || isSmall()) return;
  const y = window.scrollY,
    top = $('sheet').scrollTop;
  if (document.activeElement === $('separator')) $('separator').blur();
  setView(view === 'full' ? 'split' : 'full');
  $('sheet').querySelector('.sheetbar').outerHTML = detailBar(active);
  if (view === 'full') window.scrollTo(0, top);
  else $('sheet').scrollTop = y;
  updatePosition();
}
function closeFilm(historyUpdate = true, restoreFocus = true) {
  if (atlasOpen) return minimizeTabs();
  if (!active) return;
  flushWriting();
  detailToken++;
  active = null;
  lastDetailRaw = null;
  setView('list');
  $('sheet').replaceChildren();
  if (historyUpdate && location.hash.startsWith('#film-')) {
    try {
      const previous = history.state?.previous || '';
      history.replaceState(null, '', location.href.split('#')[0] + previous);
    } catch {}
  }
  focusRow(false);
  if (restoreFocus)
    document.querySelector('#films [data-open="' + cursor + '"]')?.focus({ preventScroll: true });
}
function prose(r, key, src) {
  const text = r[key];
  if (!text) return '';
  const source = r[key + '_source'],
    patch = r.recovery?.[key],
    custom = key === 'synopsis' && movie(r.id)['fix.synopsis'];
  const link = patch?.url || src(source);
  const heading =
    key === 'synopsis_en'
      ? 'Сюжет на английском'
      : key === 'intro'
        ? 'О картине'
        : key === 'announcement'
          ? 'Аннотация'
          : 'Сюжет';
  const clipped = !custom && hasFragment(r, key);
  const by = custom ? 'Моя правка' : link ? A(link, E(label(source)) + ' ↗', 'note') : '';
  const note = !custom && patch?.method === 'alternative' ? 'Другое описание · ' : clipped ? 'Фрагмент · ' : '';
  const credits =
    '<div class="note">' +
    note +
    by +
    (source === 'wp' && !custom
      ? ' · ' + A('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0')
      : '') +
    '</div>';
  const paragraphs = (txt) =>
    txt
      .split(/\n+/)
      .map((line) => '<p>' + mark(line) + '</p>')
      .join('');
  const matches =
    (V('where') === 'plot' || !query.full || !words(r.title).includes(query.full)) &&
    query.terms.length &&
    query.highlight.some((t) => t.length > 2 && words(text).includes(t));
  let h = '';
  if (key === 'synopsis_en' && r.synopsis)
    h =
      '<details ' +
      (matches ? 'open' : '') +
      '><summary>' +
      heading +
      '</summary>' +
      paragraphs(text) +
      credits +
      '</details>';
  else if (text.length > 420) {
    const cut = text.slice(110, 360).match(/[.!?][»"]?(?=\s|$)/u);
    const offset = cut ? 110 + cut.index + cut[0].length : text.indexOf(' ', 290);
    const end = offset > 0 ? offset : text.length;
    const summary = text.slice(0, end).trimEnd();
    const rest = text.slice(end).trim();
    h =
      '<div class="plot-text">' +
      paragraphs(summary + (!cut && rest ? '…' : '')) +
      '</div>' +
      (rest
        ? '<details class="longplot' +
          (!cut ? ' repeated' : '') +
          '" ' +
          (matches ? 'open' : '') +
          '><summary><span>Читать полностью</span><span>Свернуть сюжет</span></summary>' +
          paragraphs(!cut ? text : rest) +
          '</details>'
        : '') +
      credits;
  } else
    h =
      '<div class="' +
      (key === 'announcement' ? 'lead' : 'plot-text') +
      '">' +
      paragraphs(text) +
      '</div>' +
      credits;
  if (patch?.method === 'alternative')
    h += more(
      'Исходный фрагмент',
      paragraphs(patch.original) +
        A(src(patch.original_source), E(label(patch.original_source)) + ' ↗', 'note')
    );
  return '<div class="synopsis">' + h + '</div>';
}
function detailBody(r, d) {
  let h = '',
    s = '',
    linksList = [],
    used = new Set();
  const src = (k) => r.sources.find((v) => v.s === k)?.url;
  const via = (k) => (src(k) ? ' ' + A(src(k), '↗', 'note') : '');
  if (r.scope === 'review')
    h += '<p class="warn"><strong>Требует проверки.</strong> ' + E(r.reason) + '</p>';
  else if (r.reason) h += '<p class="warn">' + E(r.reason) + '</p>';
  const cover = r.poster && /^https?:\/\//.test(r.poster) ? r.poster : '';
  h +=
    '<div class="hero"><div class="head"><div class="overline">' +
    r.year +
    '　 /　 ' +
    E(r.kind) +
    '</div>' +
    '<h2 id="detailTitle">' +
    mark(r.title) +
    '</h2>' +
    '<div class="label">' +
    tag(r.duration ? N(r.duration) + ' мин' : '') +
    tag(r.color) +
    tag(r.sound) +
    tag(r.episodes ? String(r.episodes) + ' сер.' : '') +
    links(r.genres, 'genre') +
    '</div>';
  h +=
    '<div class="inline intro">' +
    (r.directors ? '<span>Реж. ' + people(r.directors, 'director') + '</span>' : '') +
    '<span class="spacer"></span>' +
    (d.mapPoint && !atlasOpen
      ? uiButton('data-atlas="locate" data-id="' + d.id + '"', icon('map') + 'На карте', '', 'link')
      : '') +
    uiButton('data-scroll="profile"', icon('diary') + 'Моя запись', '', 'link') +
    '</div>';
  h += gallery(d);
  if (r.index_card)
    h += '<p class="note">Дополнительная карточка · ' +
      r.sources.map((s) => A(s.url, E(label(s.s)) + ' ↗')).join(' · ') + '</p>';
  if (r.slogan) h += '<p class="slogan">«' + E(r.slogan.replace(/^[«"]|[»"]$/g, '')) + '»</p>';
  for (const k of ['announcement', 'synopsis', 'intro', 'synopsis_en']) h += prose(r, k, src);
  let youtube =
    'https://www.youtube.com/results?search_query=' +
    encodeURIComponent(
      r.title + ' ' + r.year + ' ' + (r.animated ? 'мультфильм' : 'фильм') + ' ' + (r.directors?.[0] || '')
    );
  h +=
    '<div class="watch">' +
    (r.watch ? A(src('mos'), 'Смотреть на Мосфильме ↗', 'primary') : '') +
    (r.videos
      ? '<button data-scroll="video">' + icon('play') + ' Видео · ' + r.videos.length + '</button>'
      : '') +
    A(youtube, 'Поиск на YouTube ↗') +
    (cover ? A(cover, 'Изображение ↗') : '') +
    '</div></div></div>';
  h += profileButtons(d) + nearby(d);
  let tiles = [
    ['Год каталога', r.year],
    ['Выход', r.release_year],
    ['Прокат в СССР', r.distribution_year],
    ['Зрители в СССР', r.audience_millions ? N(r.audience_millions) + ' млн' : ''],
    ['Кинопоиск', r.kp_rating ? N(Math.round(r.kp_rating * 10) / 10) + '/10' : ''],
  ].filter((x) => x[1]);
  if (tiles.length > 1)
    h +=
      '<div class="strip">' +
      tiles.map(([k, v]) => '<div><strong>' + E(v) + '</strong><span>' + E(k) + '</span></div>').join('') +
      '</div>';
  h += section(
    'Фильм',
    row('Киностудия', people(r.studios, 'studio')) +
      R('Республика студии', r.regions) +
      R('Страны по источникам', r.countries) +
      R('Язык', r.languages) +
      R('Цикл', r.series) +
      R('Техника', r.technique) +
      R('Сохранность', r.preservation) +
      R('Примечание', r.note) +
      R('Оригинальное название', r.original) +
      more('Другие названия и написания', r.aliases ? '<p>' + E(r.aliases.join(' · ')) + '</p>' : '')
  );
  if (r.works || r.adaptation) {
    let t = arr(r.works)
      .map((w) =>
        row(
          'По мотивам',
          A('https://www.wikidata.org/wiki/' + w.qid, E(w.title) + ' ↗') +
            (w.authors?.length ? ' · ' + people(w.authors, 'book') : '')
        )
      )
      .join('');
    if (!r.works)
      t += R('Название по описанию', r.work_hint) + row('Авторы по описанию', people(r.authors, 'book'));
    if (r.adaptation) t += '<p>' + E(r.adaptation) + '</p>';
    if (r.author_method || r.work_hint)
      t +=
        '<p class="note">Название или имя выделено из текста автоматически. Проверьте формулировку в источнике.</p>';
    h += section('Первоисточник', t);
  }
  const cast = (a, w = 'cast') =>
    arr(a)
      .map((n) => person(n, w) + (r.roles?.[n] ? ' <span class="note">— ' + E(r.roles[n]) + '</span>' : ''))
      .join('<br>');
  for (let [key, cap] of [
    ['actors', r.animated ? 'Участники по титрам' : 'В ролях'],
    ['voices', 'Озвучивание'],
    ['dub', 'Дубляж и озвучивание'],
  ]) {
    let v = arr(r[key]);
    if (v.length) {
      let t = cast(v.slice(0, 8));
      if (v.length > 8) t += more('Ещё ' + (v.length - 8), cast(v.slice(8)));
      h += section(cap, t);
    }
  }
  for (let [key, cap, kind] of [
    ['directors', 'Режиссура', 'director'],
    ['writers', 'Сценарий', 'writer'],
    ['producers', 'Продюсеры'],
    ['production_managers', 'Дирекция картины'],
    ['camera', 'Операторы'],
    ['composers', 'Музыка', 'composer'],
    ['artists', 'Художники'],
    ['editors', 'Монтаж'],
    ['sound_crew', 'Звук'],
    ['animators', 'Мультипликаторы'],
    ['stunts', 'Каскадёры'],
    ['vocals', 'Вокал'],
  ]) {
    let v = arr(r[key]);
    if (v.length)
      s += row(
        cap,
        people(v.slice(0, 15), kind || 'team') +
          (v.length > 15 ? more('Все участники', people(v.slice(15), kind || 'team')) : '')
      );
  }
  if (r.writer_note) s += '<p class="note">' + E(r.writer_note) + '</p>';
  h += section('Съёмочная группа', s);
  s =
    R('Год производства', r.production) +
    R('В Госфильмофонде', r.archive_year) +
    R('Создание в Викиданных', r.creation) +
    R('Завершение', r.finish_note || r.finish) +
    R('Премьера по КП', fmtDate(r.premiere)) +
    R('Выпуск по каталогам', fmtDate(r.catalogue_release)) +
    R('Показ в СССР', fmtDate(r.soviet_dates)) +
    R('Викиданные', fmtDate(r.published)) +
    R('Дата в TMDB', fmtDate(r.tmdb_release)) +
    R('Дата в статье', r.release_note) +
    R('Прокат', r.distribution_note || r.distribution_year);
  if (r.audience_millions)
    s +=
      row(
        'Посещаемость',
        N(r.audience_millions) + ' млн за первые 12 месяцев проката в СССР, в среднем на серию.' + via('aud')
      ) + R('Место по сборнику', r.audience_rank);
  s +=
    R('Зрителей по КП', r.audience_ussr ? N(r.audience_ussr) : '') +
    R(
      'Оценка КП',
      r.kp_rating
        ? N(r.kp_rating) + ' · ' + N(r.kp_votes || 0) + ' оценок' + (r.kp_asof ? ' · ' + r.kp_asof : '')
        : ''
    ) +
    R('Прокатчики', r.distributors) +
    R('Награды', r.awards);
  h += section('Даты и прокат', s);
  h += section(
    'Технические сведения',
    R('Длительность', r.duration ? N(r.duration) + ' мин' : '') +
      R('На серию', r.episode_duration ? N(r.episode_duration) + ' мин' : '') +
      R('В разных источниках', r.durations?.length > 1 ? r.durations.map(N).join(' / ') + ' мин' : '') +
      R('Цвет по источникам', r.color_variants?.length > 1 ? r.color_variants : '') +
      R('Число частей', r.parts) +
      R('Метраж', r.footage ? String(r.footage).replace(/\s*м\.?$/, '') + ' м' : '') +
      R('Формат', r.format) +
      R('Реставрация', r.restored) +
      R('Звук на Мосфильме', r.restored_audio) +
      R('Субтитры', r.subtitles)
  );
  h += section(
    'Места и темы',
    R('Место действия', r.settings) +
      R('Места съёмок', r.locations) +
      R('Темы', r.tags) +
      R('Темы TMDB', r.tags_en)
  );
  s = '';
  for (let v of r.videos || []) {
    if (!/^[\w-]{11}$/.test(v.id)) continue;
    let desc = [v.channel, v.duration ? Math.round(v.duration / 60) + ' мин' : '', v.type]
      .filter(Boolean)
      .join(' · ');
    s += A(
      'https://www.youtube.com/watch?v=' + v.id,
      icon('play') + '<span>' + E(v.title || 'Видео из каталога') + '<small>' + E(desc) + '</small></span>',
      'vid'
    );
  }
  for (let id of r.trailers || [])
    if (/^[\w-]{11}$/.test(id))
      s += A('https://www.youtube.com/watch?v=' + id, 'Трейлер или фрагмент ↗', 'vid');
  if (s)
    h +=
      '<div id="video">' +
      section(
        'Видео на YouTube',
        s +
          '<p class="note">Подбор по открытым метаданным. Возможны отдельные части, другие версии, ограничения доступа и ошибки сопоставления.</p>'
      ) +
      '</div>';
  const other = db.filter((x) => withinCatalogue(x) && x !== d && x.scope !== 'review' && x.t === d.t);
  if (other.length)
    h += section(
      'То же название',
      other
        .map(
          (o) =>
            '<button class="related" data-open="' +
            o.id +
            '"><span>' +
            o.year +
            '</span>' +
            E(o.title + ' · ' + (o.dir || o.kind)) +
            '</button>'
        )
        .join('')
    );
  s = '';
  for (let v of r.sources) {
    used.add(v.url);
    let bits = [
      v.year,
      v.duration ? N(v.duration) + ' мин' : '',
      v.color,
      join(v.directors),
      v.premiere ? fmtDate(v.premiere) : '',
    ]
      .filter(Boolean)
      .join(' · ');
    s +=
      '<div class="src"><div>' +
      A(v.url, E(label(v.s)) + ' ↗') +
      '</div><div>' +
      E(v.catalogue || v.title) +
      '<div class="note">' +
      E(bits) +
      '</div></div></div>';
  }
  for (let [url, cap] of [
    [r.imdb ? 'https://www.imdb.com/title/' + r.imdb + '/' : '', 'IMDb'],
    [r.kino_teatr, 'Кино-Театр.Ру'],
    [r.geocinema, 'Geocinema'],
    [r.vufku, 'ВУФКУ'],
    [r.enwiki, 'Wikipedia EN'],
    [r.ruwiki && !src('wp') ? r.ruwiki : '', 'Википедия'],
    [r.kp ? 'https://www.kinopoisk.ru/film/' + r.kp + '/' : '', 'Кинопоиск'],
    [
      r.tmdb ? 'https://www.themoviedb.org/' + (r.tmdb_type === 'tv' ? 'tv' : 'movie') + '/' + r.tmdb : '',
      'TMDB',
    ],
  ])
    if (url && !used.has(url)) linksList.push(A(url, E(cap) + ' ↗'));
  for (let u of r.extra_sources || [])
    if (u && !used.has(u)) {
      used.add(u);
      linksList.push(A(u, E(String(u).split('/')[2] || 'Архив') + ' ↗'));
    }
  if (linksList.length) s += '<div class="watch">' + linksList.join('') + '</div>';
  h += section(
    'Источники и расхождения',
    s +
      '<p class="note">Годы и хронометражи разных версий могут отличаться. Карточка объединена автоматически. Для проверки используйте ссылки на оригиналы. Номер записи ' +
      r.id +
      '.</p>'
  );
  if (cover) h += '<div class="note">Постер открывается на внешнем сайте.</div>';
  return '<div class="reading-content">' + h + '</div>';
}
async function detail(
  id,
  { video = false, fromHash = false, replace = false, keepScroll = false, fullscreen = false } = {}
) {
  const d = byId.get(+id);
  if (!d) {
    toast('Фильма нет в этом издании.');
    return;
  }
  flushWriting();
  if (!withinCatalogue(d) || (d.scope === 'review' && !includesCandidates())) {
    if (combined()) setCatalogue('expanded');
    if (d.scope === 'review') $('scope').value = 'all';
    filter();
  }
  closeFacet();
  closeFilters();
  if (atlasOpen) return showAtlasTab(d, { video, fullscreen });
  const serial = ++detailToken;
  const top = $('sheet').scrollTop,
    screen = scrollY;
  const openBlocks = new Set(
    keepScroll ? $$('#sheet details[open]').map((x) => x.querySelector('summary')?.textContent) : []
  );
  const opening = !active;
  active = d;
  cursor = d.id;
  const i = rows.indexOf(d);
  if (i >= 0 && Math.floor(i / pageSize) + 1 !== page) {
    page = Math.floor(i / pageSize) + 1;
    render();
  }
  setView(isSmall() || fullscreen || view === 'full' ? 'full' : 'split');
  if (!keepScroll) {
    $('sheet').innerHTML = detailBar(d) + '<p class="hint">Открываем карточку…</p>';
    $('sheet').scrollTop = 0;
    if (view === 'full') window.scrollTo(0, 0);
  }
  updatePosition();
  focusRow(false);
  if (!fromHash) {
    try {
      const url = '#film-' + d.id;
      if (opening && !replace && !location.hash.startsWith('#film-'))
        history.pushState({ film: d.id, previous: location.hash }, '', url);
      else history.replaceState({ film: d.id, previous: history.state?.previous || '' }, '', url);
    } catch {}
  }
  try {
    const raw = await readerRecord(d);
    if (serial !== detailToken) return;
    lastDetailRaw = raw;
    $('sheet').innerHTML = detailBar(d) + detailBody(corrected(raw), d);
    if (keepScroll) {
      for (const block of $$('#sheet details'))
        if (openBlocks.has(block.querySelector('summary')?.textContent)) block.open = true;
      $('sheet').scrollTop = top;
      window.scrollTo(0, screen);
    } else {
      if (view === 'split' && $('sheet').getBoundingClientRect().top > innerHeight * 0.48)
        $('workspace').scrollIntoView({ block: 'start' });
      if (view === 'full') $('sheet').querySelector('.close').focus({ preventScroll: true });
    }
    updatePosition();
    if (video && $('video')) $('video').scrollIntoView({ block: 'center' });
  } catch (e) {
    if (serial !== detailToken) return;
    $('sheet').innerHTML =
      detailBar(d) +
      '<div class="section"><h2>' +
      E(d.title) +
      '</h2><p>Карточка недоступна. ' +
      E(friendlyError(e)) +
      '</p>' +
      uiButton('data-open="' + d.id + '"', 'Повторить') +
      '</div>' +
      profileButtons(d);
  }
}
function showCorrections(id) {
  if (lastDetailRaw?.id !== id) return;
  const r = lastDetailRaw,
    profile = movie(id);
  const fields = idKeys
    .map((k) => {
      const original = join(r[k], '; '),
        override = profile['fix.' + k] ?? '';
      const inp =
        k === 'synopsis'
          ? '<textarea rows="5" data-fix="' +
            k +
            '" maxlength="50000" placeholder="Мой текст">' +
            E(override) +
            '</textarea>'
          : '<input data-fix="' +
            k +
            '" maxlength="1200" value="' +
            E(override) +
            '" placeholder="' +
            E(original || 'Нет данных') +
            '" ' +
            (k === 'year'
              ? 'type="number" min="1918" max="1991"'
              : k === 'duration'
                ? 'type="number" step="any" min="1" max="100000"'
                : '') +
            '>';
      return (
        '<label class="field"><span>' +
        correctionNames[k] +
        '</span>' +
        inp +
        '<small class="hint">В каталоге · ' +
        E(original.slice(0, 140) || '—') +
        '</small></label>'
      );
    })
    .join('');
  openDialog(
    'correct',
    'Мои правки · ' + r.title,
    '<p class="hint">Пустое поле возвращает исходное значение. Несколько имён или названий разделяйте точкой с запятой. Правки видны только в вашей библиотеке.</p>' +
      '<form id="fixForm" data-id="' +
      id +
      '">' +
      fields +
      '<div class="dialog-actions"><button type="button" data-clear-fixes class="link">Очистить</button>' +
      '<button class="btn dark">Сохранить</button></div></form>'
  );
}
function saveCorrections(form) {
  const id = +form.dataset.id,
    changes = {};
  for (const input of $$('[data-fix]', form)) {
    let v = input.value.trim();
    const k = input.dataset.fix;
    if (v && input.type === 'number') v = Number(v);
    changes[keyMovie(id, 'fix.' + k)] = v || null;
  }
  edit(changes, { message: 'Правки сохранены', undo: true });
  closeDialog();
  detail(id, { replace: true, keepScroll: true });
}
function findRelated(term, role) {
  closeDialog();
  const scope = active?.scope === 'review' ? 'all' : 'normal';
  if (atlasOpen) leaveAtlas();
  closeFilm(false, false);
  const search = { scope };
  if (facetSpec[role]) search.facets = { [role]: { include: [term] } };
  else {
    search.q = '«' + term + '»';
    search.where = role;
  }
  applyQuery(search);
  window.scrollTo(0, 0);
  try {
    history.pushState(null, '', location.href.split('#')[0] + encodeSearch(search));
  } catch {}
}
function filmography(name, role) {
  if (['genre', 'studio', 'region', 'lang'].includes(role)) return findRelated(name, role);
  if (!extraReady && !indexError) {
    toast('Дождитесь загрузки указателя имён.');
    return;
  }
  const keyNames = {
    directors: 'Режиссура',
    actors: 'В ролях',
    writers: 'Сценарий',
    composers: 'Музыка',
    camera: 'Оператор',
    authors: 'Литература',
  };
  const target = words(name);
  const matches = [];
  for (const d of db) {
    if (!withinCatalogue(d) || (d.scope === 'review' && active?.scope !== 'review')) continue;
    const jobs = [];
    for (const k of Object.keys(keyNames)) if (d[k]?.includes(name)) jobs.push(keyNames[k]);
    if (!jobs.length && target && (' ' + d.search.team + ' ').includes(' ' + target + ' '))
      jobs.push('В группе');
    if (!jobs.length && target && (' ' + d.search.book + ' ').includes(' ' + target + ' '))
      jobs.push('Литература');
    if (jobs.length) matches.push({ d, jobs });
  }
  matches.sort((a, b) => a.d.year - b.d.year || cmp(a.d.title, b.d.title));
  openDialog(
    'person',
    name,
    '<div class="dialog-actions"><b>Фильмография · ' +
      N(matches.length) +
      '</b>' +
      uiButton('data-filter-person="' + E(name) + '" data-role="' + E(role) + '"', 'Показать в таблице') +
      '</div>' +
      '<p class="hint">По точному написанию имени. Возможны однофамильцы и разные записи одного имени.</p>' +
      matches
        .map(({ d, jobs }) =>
          uiButton(
            'data-open="' + d.id + '"',
            '<span>' + d.year + '</span><b>' + E(d.title) + '</b><small>' + jobs.join(' · ') + '</small>',
            '',
            'related'
          )
        )
        .join('')
  );
}
async function compareSelected() {
  const ids = [...selected];
  if (ids.length < 2 || ids.length > 6) return;
  openDialog('compare', 'Сравнение фильмов', '<p>Загрузка…</p>', { wide: true });
  const films = await Promise.all(ids.map(async (id) => corrected(await full(id))));
  if (dialogType !== 'compare') return;
  const cells = [
    ['Год', (r) => r.year],
    ['Режиссёр', (r) => r.directors],
    ['Хронометраж', (r) => r.duration && r.duration + ' мин'],
    ['Студия', (r) => r.studios],
    ['Жанры', (r) => r.genres],
    ['В ролях', (r) => r.actors?.slice(0, 6)],
    ['Сценарий', (r) => r.writers],
    ['Музыка', (r) => r.composers],
    ['Язык', (r) => r.languages],
    ['Цвет', (r) => r.color],
    ['Зрители, млн', (r) => r.audience_millions],
    ['Кинопоиск', (r) => r.kp_rating],
    ['Моя оценка', (r) => movie(r.id).rating],
    ['Дата просмотра', (r) => displayDate(movie(r.id).watched)],
    ['Отзыв', (r) => movie(r.id).review],
    ['Заметки', (r) => movie(r.id).note],
    ['Описание', (r) => r.announcement || r.synopsis || r.intro],
  ];
  $('dialogBody').innerHTML =
    '<div class="compare"><table><thead><tr><th></th>' +
    films.map((r) => '<th>' + uiButton('data-open="' + r.id + '"', E(r.title), '', 'link') + '</th>').join('') +
    '</tr></thead><tbody>' +
    cells
      .filter(([, fn]) => films.some(fn))
      .map(
        ([name, fn]) =>
          '<tr><th>' +
          name +
          '</th>' +
          films.map((r) => '<td>' + E(human(fn(r)) || '—') + '</td>').join('') +
          '</tr>'
      )
      .join('') +
    '</tbody></table></div>';
}
