'use strict';

const privateSourceNames = {
  kp: 'Кинопоиск',
  edge: 'КП · пограничные',
  wd: 'Викиданные',
  wp: 'Википедия',
  early: 'Списки 1918–1922',
  an: 'Анимация',
  mos: 'Мосфильм',
  kino: 'Кино-СССР',
  gf: 'Госфильмофонд',
  sov: 'Советское кино',
  tm: 'TMDB',
  aud: 'А. В. Фёдоров',
  kg: 'Киноглаз',
  es: 'Cine Soviético',
  book: 'Аннотированный каталог',
  im: 'IMDb',
  yt: 'YouTube',
  m: 'Mults.info',
  ani: 'Animatsiya.net',
};
const licences = () =>
  '<p>Авторы статей и списков Русской Википедии · ' +
  A('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0 ↗') +
  '. Из текстов удалена разметка, отдельные фрагменты сокращены, сведения объединены. Ссылки на статьи, авторов в истории правок и версии находятся в карточках.</p>' +
  '<p>Структурированные данные Викиданных · ' +
  A('https://creativecommons.org/publicdomain/zero/1.0/', 'CC0 ↗') +
  '. Код приложения · ' +
  A(CONFIG.repository + '/blob/main/LICENSE', '0BSD ↗') +
  '. Шрифты и библиотеки распространяются на своих условиях.</p>';
function showPrivacy() {
  openDialog(
    'privacy',
    'Конфиденциальность',
    '<p>Библиотека по умолчанию хранится в этом браузере. Настройки, папки, сохранённые поиски, закладки, даты просмотра, оценки, отзывы, заметки и личные правки остаются на устройстве.</p>' +
      '<p>Номера открытых на карте фильмов сохраняются в sessionStorage для текущей вкладки браузера. Они не входят в резервную копию и не синхронизируются. При просмотре иллюстраций браузер загружает миниатюры с того же сайта и может сохранить их в кеше для доступа без сети.</p>' +
      '<p>Веб-версия получает статические файлы каталога с хостинга. Поиск работает в браузере. У приложения нет сервера для сбора запросов и собственных счётчиков. ' +
      A(
        'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement',
        'Политика GitHub ↗'
      ) +
      '</p>' +
      '<h3>Подключение Google Drive по желанию</h3>' +
      '<p>Код входа Google загружается только после нажатия «Подключить Google Drive». Разрешение <code>drive.appdata</code> даёт доступ к скрытой папке этого приложения. Имя и идентификатор аккаунта нужны для подтверждения выбора. Ключ доступа живёт только в памяти вкладки.</p>' +
      '<p>При синхронизации библиотека, включая записи и настройки, передаётся напрямую в Google Drive. Резервные файлы и копии на Диске не имеют дополнительного шифрования. Файл личного каталога туда не отправляется. Содержимое библиотеки не публикуется в GitHub.</p>' +
      '<p>В разделе «Библиотека» можно отключить соединение или удалить копию с Диска. Чтобы отозвать разрешение, откройте ' +
      A('https://myaccount.google.com/connections', 'подключения Google ↗') +
      '. ' +
      A('https://policies.google.com/privacy', 'Политика Google ↗') +
      '</p>' +
      '<p>Экспортируйте резервную копию перед очисткой хранилища сайта. При удалении данных сайта исчезнут несинхронизированные изменения и загруженное личное издание. На общем устройстве записи доступны всем пользователям профиля браузера.</p>' +
      '<p>Внешние источники открываются по вашему действию. Ссылку на поиск видят её получатели. Не включайте в запрос личные данные.</p>' +
      (CONFIG.extra
        ? '<p><a href="./privacy.html" target="_blank" rel="noopener noreferrer">Открыть на отдельной странице ↗</a></p>'
        : '') +
      '<p>' +
      A(CONFIG.repository + '/issues', 'Задать вопрос автору ↗') +
      ' · Не публикуйте в обращении личные данные.</p>'
  );
}
function showAbout(sourcesOnly = false) {
  const keys = [
    ['/', 'Перейти к поиску'],
    ['M', 'Перейти на карту или вернуться к таблице'],
    ['[ ]', 'Переключить вкладку на карте'],
    ['Shift + клик', 'Открыть фильм на карте в фоновой вкладке'],
    ['↑ ↓ · K J', 'Предыдущий и следующий фильм'],
    ['← →', 'Страницы списка или соседние фильмы в карточке'],
    ['Enter', 'Открыть фильм'],
    ['Пробел', 'Отметить строку'],
    ['Shift + клик', 'Выделить диапазон строк галочками'],
    ['B', 'В избранное или обратно'],
    ['Shift + B', 'Выбрать папки'],
    ['W', 'Отметить просмотр или снять отметку'],
    ['F', 'Развернуть карточку или вернуть список'],
    ['Esc', 'Закрыть окно, список подсказок или карточку'],
    ['?', 'Открыть справку'],
  ];
  const help =
    '<h3>Поиск</h3><p>Введите начало слова, например <b>Люб</b>, или несколько слов в любом порядке. Для точной фразы используйте «кавычки». Ё и е равнозначны. Названия находятся также по латинице и по русским словам, набранным в английской раскладке.</p>' +
    '<p>В фильтрах можно выбрать несколько значений. «Любое из» учитывает хотя бы одно, «Все вместе» требует совпадения всех выбранных. Кнопка «−» исключает значение. Нажмите на год или проведите по шкале, чтобы выбрать период.</p>' +
    '<p>Чтобы выбрать случайный непросмотренный фильм, укажите «Не смотрел» и нажмите ' +
    icon('random') +
    '. Щёлкните по имени в карточке, чтобы открыть фильмографию.</p>' +
    '<h3>Клавиши</h3><div class="hotkeys">' +
    keys.map(([k, t]) => '<kbd>' + k + '</kbd><span>' + t + '</span>').join('') +
    '</div>' +
    '<p class="hint">Буквенные клавиши работают и в русской раскладке. При наборе текста они отключены.</p>';
  const info =
    '<h3>Состав издания</h3>' +
    (combined()
      ? '<p>Кнопка «Каталог» вверху страницы переключает издания. В открытом каталоге фильмы с датой из Викиданных или Русской Википедии. Расширенный добавляет названия, годы, титры и ссылки из других справочников. Описания из этих справочников не включены. Условия использования материалов зависят от источника.</p>'
      : '') +
    '<p>Основной раздел · ' +
    N(metadata.main) +
    '. Ранние постановки · ' +
    N(metadata.early) +
    '. ' +
    (metadata.review
      ? 'Ещё ' + N(metadata.review) + ' требуют проверки. В разделе «Поиск и источники» их можно отобрать отдельно.'
      : 'В открытое издание включены карточки с подтверждённым годом из открытых источников.') +
    '</p>' +
    '<p>Год создания, выпуска и проката может различаться. Чем меньше сведений указано в источниках, тем меньше полей у карточки. Пометка «Фрагмент» означает, что в источнике каталога не удалось подтвердить полный текст. Другое описание сопровождается ссылкой на исходный фрагмент.</p>' +
    '<h3>Карта и иллюстрации</h3><p>Карта Afterlight объединяет фильмы в 18 разделов. ' +
    'Иллюстрации и кадры из подборок Afterlight и Afterlight Study опубликованы с разрешения. ' +
    'Ссылки на источники и подписи находятся в карточках фильмов. Права на изображения сохраняются у правообладателей.</p>' +
    uiButton('data-atlas="help"', 'Подробнее о карте', '', 'link') +
    '<h3>Источники</h3>' +
    metadata.refs
      .map(([k, url, txt]) => '<p>' + A(url, E(label(k)) + ' ↗') + ' · ' + E(txt) + '</p>')
      .join('') +
    licences() +
    '<p>' +
    uiButton('data-privacy', 'Конфиденциальность', '', 'link') +
    '</p>';
  openDialog(
    'help',
    sourcesOnly ? 'Источники и методика' : 'Как пользоваться фильмотекой',
    (sourcesOnly ? '' : help) + info
  );
}

function decodePack(buffer) {
  const bytes = new Uint8Array(buffer);
  const invalid = () => {
    throw Error('Нужен файл .kino, созданный сборщиком этой версии фильмотеки.');
  };
  if (
    bytes.length < 18 ||
    bytes[0] !== 31 ||
    bytes[1] !== 139 ||
    new DataView(buffer).getUint32(bytes.length - 4, true) > 256 * 1024 * 1024
  )
    invalid();
  const rows = unpack(bytes);
  if (!Array.isArray(rows) || !rows.length || rows.length > 100000) invalid();
  const ids = new Set();
  for (const r of rows) {
    if (
      !r ||
      !Number.isSafeInteger(r.id) ||
      r.id <= 0 ||
      ids.has(r.id) ||
      typeof r.title !== 'string' ||
      typeof r.kind !== 'string' ||
      !['main', 'early', 'review'].includes(r.scope) ||
      !Number.isInteger(r.year) ||
      r.year < 1918 ||
      r.year > 1991 ||
      !Array.isArray(r.sources) ||
      !r.sources.every((x) => x && typeof x.s === 'string' && (!x.url || typeof x.url === 'string'))
    )
      invalid();
    for (const k of [
      'directors',
      'writers',
      'studios',
      'actors',
      'genres',
      'aliases',
      'voices',
      'dub',
      'camera',
      'composers',
      'authors',
    ]) {
      if (r[k] && (!Array.isArray(r[k]) || r[k].some((n) => typeof n !== 'string'))) invalid();
    }
    for (const k of ['synopsis', 'intro', 'synopsis_en', 'announcement', 'slogan'])
      if (r[k] && typeof r[k] !== 'string') invalid();
    if (r.release_year && (!Number.isInteger(r.release_year) || r.release_year > 2200)) invalid();
    if (r.videos && (!Array.isArray(r.videos) || r.videos.some((v) => typeof v?.id !== 'string'))) invalid();
    ids.add(r.id);
  }
  return rows;
}
async function loadPack(file) {
  if (!file) return;
  if (file.size > 96 * 1024 * 1024) throw Error('Файл каталога слишком большой.');
  const data = await file.arrayBuffer(),
    n = decodePack(data).length;
  confirmChoice(
    'Открыть личное издание?',
    'В этом браузере будет доступно ' +
      N(n) +
      ' карточек. Папки и просмотры сохранятся. Заменится только загруженный ранее каталог.',
    'Загрузить',
    async () => {
      flushWriting();
      await localQueue;
      if (storageProblem) throw Error('Сначала сохраните резервную копию библиотеки.');
      await localDB('catalogue', 'put', data);
      if (!setLocal('kino-local-pack', '1')) throw Error('Включите локальное хранилище для этого сайта.');
      reloadCatalogue();
    }
  );
}
function removePack() {
  confirmChoice(
    'Удалить личный каталог из браузера?',
    'Загруженный файл .kino будет удалён с этого устройства. Все записи о фильмах сохранятся.',
    'Удалить',
    async () => {
      flushWriting();
      await localQueue;
      if (storageProblem) throw Error('Сначала сохраните резервную копию библиотеки.');
      await localDB('catalogue', 'delete');
      setLocal('kino-local-pack', null);
      reloadCatalogue();
    }
  );
}
function storageStatus() {
  return storageProblem || localBlocked
    ? 'Локальная запись недоступна. Сохраните копию в JSON.'
    : 'Сохранение на устройстве включено. ' +
        N(lib.folders.size) +
        ' ' +
        num(lib.folders.size, 'папка', 'папки', 'папок') +
        ', ' +
        N([...lib.movies.values()].filter((p) => p.watched).length) +
        ' ' +
        num([...lib.movies.values()].filter((p) => p.watched).length, 'просмотр', 'просмотра', 'просмотров') +
        '.';
}
let syncBusy = false,
  syncEnabled = false,
  needsMerge = false,
  changingAccount = false,
  autoTimer = 0;
let merging = null,
  syncMessage = '',
  lastCheck = 0,
  autoSync = getLocal('kino-auto') === '1';
const drive = GoogleArchive;
const hasEdits = () => getLocal('kino-dirty') === '1';
const fileMode = location.protocol === 'file:';
const connected = () => drive.ready() && syncEnabled;
function updateSyncStatus() {
  const status = syncBusy
    ? 'Обмен…'
    : needsMerge
      ? 'Нужен выбор'
      : connected()
        ? !navigator.onLine
          ? 'Без сети'
          : hasEdits()
            ? 'Есть изменения'
            : 'Google Drive'
        : getLocal('kino-account')
          ? 'Войти снова'
          : 'На устройстве';
  $('syncStatus').textContent = status;
  $('syncBtn').title = 'Библиотека · ' + status;
  $('syncBtn').classList.toggle('alert', needsMerge || storageProblem);
  if ($('driveStatus')) $('driveStatus').textContent = syncMessage || status;
}
function showSettings() {
  flushWriting();
  const profile = drive.account(),
    last = getLocal('kino-last-sync');
  const id = getLocal('kino-client-id') || CONFIG.googleClientId;
  const signin = globalThis.google?.accounts?.oauth2;
  const driveInfo =
    '<h3>' +
    icon('cloud') +
    ' Google Drive</h3>' +
    '<p>По желанию можно синхронизировать библиотеку между телефоном и компьютером. В скрытой папке приложения будут храниться папки, поиски, просмотры, оценки, отзывы, заметки, правки и настройки. Сам каталог остаётся на устройстве.</p>' +
    '<p class="hint">Нужен только доступ к данным приложения. Объединение учитывает историю изменений каждого поля. Для одновременных правок вы сами выберете вариант.</p>';
  const buttons = profile
    ? '<p>Аккаунт · <b>' +
      E(profile.name) +
      '</b></p>' +
      (changingAccount
        ? '<p class="warn">Вы выбрали другой аккаунт. Подтвердите перенос, только если хотите объединить записи двух аккаунтов.</p>'
        : '') +
      '<div class="inline">' +
      uiButton(
        'id="syncNow"',
        syncEnabled ? 'Синхронизировать сейчас' : 'Объединить с Google Drive',
        '',
        'btn dark'
      ) +
      uiButton('id="disconnect"', 'Отключить') +
      '</div>' +
      (syncEnabled
        ? '<label class="check"><input type="checkbox" id="autoSync" ' +
          (autoSync ? 'checked' : '') +
          '>При изменениях и возврате во вкладку</label>'
        : '') +
      '<p class="hint">При истечении доступа потребуется снова войти. До этого записи будут сохраняться локально.</p>' +
      (syncEnabled ? uiButton('id="eraseCloud"', 'Удалить мою копию с Диска', '', 'link danger') : '')
    : '<div class="inline">' +
      uiButton(
        signin ? 'id="login"' : 'id="prepareGoogle"',
        signin ? 'Войти через Google' : 'Подключить Google Drive',
        '',
        'btn dark'
      ) +
      (getLocal('kino-account') ? uiButton('id="disconnect"', 'Забыть подключение') : '') +
      '</div>' +
      '<details class="nested"><summary>Свой клиент OAuth</summary><label class="field"><span>Публичный ID веб-клиента</span>' +
      '<input id="clientId" autocomplete="off" spellcheck="false" value="' +
      E(id) +
      '"></label><p class="hint">Текущий источник · ' +
      E(location.origin) +
      '. Для собственной сборки добавьте его в Google Cloud. Не вводите секрет клиента.</p></details>';
  const device =
    '<h3>На этом устройстве</h3><p>' +
    storageStatus() +
    '</p>' +
    '<div class="inline">' +
    uiButton('data-backup', icon('download') + 'Резервная копия JSON') +
    uiButton('data-import', 'Загрузить из JSON') +
    '</div>' +
    '<p class="hint">Подходит также список номеров или карточек старого каталога. Такие фильмы будут добавлены в «Избранное».</p>' +
    '<div class="inline"><label>Тема <select id="themeSelect">' +
    [
      ['auto', 'Системная'],
      ['light', 'Светлая'],
      ['dark', 'Тёмная'],
    ]
      .map(
        ([k, t]) =>
          '<option value="' +
          k +
          '" ' +
          (k === (lib.prefs.theme || 'auto') ? 'selected' : '') +
          '>' +
          t +
          '</option>'
      )
      .join('') +
    '</select></label>' +
    '<label class="check"><input type="checkbox" id="density" ' +
    (lib.prefs.density === 'compact' ? 'checked' : '') +
    '>Компактные строки</label></div>' +
    '<p><label>Описание при наведении на карте <select data-map-lines>' +
    mapPlotOptions(V('mapPlotLines')) +
    '</select></label></p>';
  const pack =
    '<h3>Каталог</h3><p>' +
    E($('edition').textContent) +
    '</p>' +
    '<div class="inline">' +
    uiButton('id="loadPack"', 'Загрузить файл .kino') +
    (!$('catalogueBtn').hidden ? uiButton('id="changeCatalogue"', 'Сменить каталог') : '') +
    (packSaved() ? uiButton('id="removePack"', 'Удалить файл .kino') : '') +
    '</div>' +
    '<p class="hint">Открывайте только собственные сборки. Чтобы пользоваться тем же личным каталогом на другом устройстве, загрузите файл и там.</p>' +
    '<p class="hint" id="offlineInfo">' +
    (!CONFIG.extra ? 'Все карточки, карта и иллюстрации встроены в этот HTML.' : 'Проверяем, доступен ли сайт без сети…') +
    '</p>';
  openDialog(
    'settings',
    'Библиотека и настройки',
    device +
      '<section class="settings-block">' +
      driveInfo +
      (fileMode
        ? '<p class="warn">Для входа Google откройте веб-издание по HTTPS или запустите сайт на localhost. Перенести записи можно через резервную копию.</p>'
        : '<fieldset id="syncControls" ' + (syncBusy ? 'disabled' : '') + '>' + buttons + '</fieldset>') +
      '<p role="status" id="driveStatus"></p>' +
      (last
        ? '<p class="hint">Последняя синхронизация · ' + E(new Date(last).toLocaleString('ru')) + '</p>'
        : '') +
      uiButton('data-privacy', 'Конфиденциальность', '', 'link') +
      '</section><section class="settings-block">' +
      pack +
      '</section>'
  );
  updateSyncStatus();
  if (CONFIG.extra) offlineStatus();
}
function offlineStatus() {
  const info = $('offlineInfo');
  if (!info) return;
  if (!('serviceWorker' in navigator) || !window.isSecureContext) {
    info.textContent = 'Автономный режим сайта требует поддержки браузера и HTTPS или localhost.';
    return;
  }
  navigator.serviceWorker.ready.then((reg) => {
    if (reg.active)
      info.textContent =
        'Сайт, каталог и карта сохранены для работы без сети. Иллюстрации загружаются по мере просмотра. Можно установить сайт с помощью меню браузера.';
  });
  setTimeout(() => {
    if (info.textContent.startsWith('Проверяем'))
      info.textContent = 'Автономная копия ещё не готова. Оставьте сайт открытым при подключении к сети.';
  }, 4000);
}

function conflictTitle(key, docs) {
  const [kind, id, field] = key.split(':');
  const fromAny = (k) => docs.map((doc) => L.value(doc, k)).find((v) => v != null);
  const folder = id === 'saved' ? 'Избранное' : fromAny('folder:' + id) || 'Папка';
  const title = (n) => byId.get(+n)?.title || 'Фильм № ' + n;
  if (kind === 'member') return title(field) + ' · ' + folder;
  if (kind === 'folder') return 'Папка · ' + folder;
  if (kind === 'movie')
    return (
      title(id) +
      ' · ' +
      ({ ...reviewNames, rating: 'Оценка', watched: 'Дата просмотра' }[field] ||
        'Правка · ' + correctionNames[field.slice(4)])
    );
  if (kind === 'pref')
    return (
      'Настройки · ' +
      ({
        columnsDesktop: 'Столбцы на компьютере',
        columnsMobile: 'Столбцы на телефоне',
        theme: 'Тема',
        split: 'Ширина карточки',
        density: 'Плотность',
      }[id] || id)
    );
  return (kind === 'layout' ? 'Столбцы' : 'Поиск') + ' · ' + (fromAny(key)?.name || '');
}
function showValue(v, key) {
  if (v === null) return key.startsWith('member:') ? 'Убрать из папки' : 'Удалено';
  if (v === true) return 'Добавить в папку';
  if (key.endsWith(':watched')) return displayDate(v);
  if (key.startsWith('pref:columns'))
    return v.map((c) => (columnDefs[c.key]?.[0] || c.key) + ' · ' + c.width).join('\n');
  if (typeof v === 'object') return JSON.stringify(v, null, 2);
  return String(v);
}
function mergeDialog(docs, otherLabel, prepared = null) {
  const plan = prepared || L.merge(docs);
  if (!plan.conflicts.length) return Promise.resolve(plan.proposed);
  const html = plan.conflicts
    .map(({ key, options, deletedFolder }, i) => {
      const canCombine = /:(?:review|note|fix\.synopsis)$/.test(key);
      const choices = options
        .map((opt, j) => {
          const source = opt.source === 0 ? 'Здесь' : otherLabel + (docs.length > 2 ? ' · ' + opt.source : '');
          return (
            '<label class="conflict-choice"><input type="radio" required name="conflict-' +
            i +
            '" value="' +
            j +
            '"><span><b>' +
            E(source) +
            '</b><small>' +
            E(new Date(opt.time).toLocaleString('ru')) +
            '</small><span class="quote">' +
            E(showValue(opt.value, key)) +
            '</span></span></label>'
          );
        })
        .join('');
      return (
        '<fieldset class="conflict"><legend>' +
        E(conflictTitle(key, docs)) +
        '</legend>' +
        (deletedFolder
          ? '<p class="warn">На одном устройстве папка удалена, на другом в неё добавили фильм.</p>'
          : '') +
        '<div class="conflict-options">' +
        choices +
        '</div>' +
        (canCombine
          ? '<label class="check"><input type="radio" name="conflict-' +
            i +
            '" value="edit">Свой вариант</label>' +
            '<textarea id="custom-' +
            i +
            '" data-combine="' +
            i +
            '" rows="4" maxlength="50000">' +
            E(
              options
                .map((o) => o.value)
                .filter(Boolean)
                .join('\n\n')
            ) +
            '</textarea>'
          : '') +
        '</fieldset>'
      );
    })
    .join('');
  return new Promise((resolve) => {
    merging = { plan, resolve };
    openDialog(
      'merge',
      'Выберите версии · ' + N(plan.conflicts.length),
      '<p>Эти изменения сделаны независимо. Даты помогают сравнить версии, но часы устройств могут отличаться. Разные поля объединятся автоматически. Отмена сохранит обе исходные копии.</p>' +
        '<form id="mergeForm">' +
        html +
        '<div class="dialog-actions sticky"><button type="button" class="link dialog-close">Отмена</button>' +
        '<button class="btn dark">Применить выбор</button></div></form>',
      { wide: true }
    );
  });
}
function acceptMerge(form) {
  if (!merging) return;
  const data = new FormData(form),
    decisions = {};
  merging.plan.conflicts.forEach(({ key, options }, i) => {
    const choice = data.get('conflict-' + i);
    decisions[key] = choice === 'edit' ? V('custom-' + i) || null : options[Number(choice)].value;
  });
  const chosen = L.resolve(merging.plan, decisions, writer);
  merging.resolve(chosen);
  merging = null;
  closeDialog();
}
function scheduleSync(delay = 2400) {
  clearTimeout(autoTimer);
  if (!connected() || !autoSync || needsMerge || !navigator.onLine) return;
  autoTimer = setTimeout(() => synchronize(false).catch(announceError), delay);
}
function libraryChanged() {
  setLocal('kino-dirty', '1');
  updateSyncStatus();
  scheduleSync();
}
function clientId() {
  const value = ($('clientId')?.value || CONFIG.googleClientId).trim();
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(value))
    throw Error('Укажите публичный ID веб-клиента Google.');
  setLocal('kino-client-id', value);
  return value;
}
async function prepareGoogle() {
  clientId();
  $('prepareGoogle').disabled = true;
  syncMessage = 'Загружаем окно входа…';
  updateSyncStatus();
  try {
    await drive.loadIdentity();
    syncMessage = 'Для выбора аккаунта нажмите «Войти через Google».';
  } catch (e) {
    syncMessage = friendlyError(e);
  }
  if (dialogType === 'settings') showSettings();
}
async function signIn() {
  const id = clientId();
  $('login').disabled = true;
  syncMessage = 'Выберите аккаунт в окне Google.';
  updateSyncStatus();
  try {
    const account = await drive.authorize(id);
    const previous = getLocal('kino-account');
    changingAccount = !!previous && previous !== account.id;
    syncEnabled = false;
    syncMessage = 'Проверьте аккаунт. Нажмите «Объединить», чтобы начать обмен.';
    setTimeout(updateSyncStatus, 3600000);
  } catch (e) {
    syncMessage = friendlyError(e);
  }
  if (dialogType === 'settings') showSettings();
  else toast(syncMessage, showSettings, 'Открыть');
}
function disconnect() {
  clearTimeout(autoTimer);
  drive.disconnect();
  syncBusy = syncEnabled = autoSync = changingAccount = needsMerge = false;
  for (const k of ['kino-account', 'kino-auto', 'kino-last-sync']) setLocal(k, null);
  syncMessage = 'Соединение отключено. Библиотека осталась на устройстве.';
  showSettings();
}
function eraseCloud() {
  confirmChoice(
    'Удалить копии из Google Drive?',
    'Все данные этой фильмотеки на Диске выбранного аккаунта будут удалены. Библиотека на этом устройстве сохранится.',
    'Удалить',
    async () => {
      clearTimeout(autoTimer);
      syncBusy = true;
      syncEnabled = false;
      try {
        await drive.erase();
        disconnect();
        toast('Копии на Диске удалены');
      } catch (e) {
        syncMessage = friendlyError(e);
        syncBusy = false;
        showSettings();
      }
    }
  );
}
function sameDoc(a, b) {
  const same = (x, y) =>
    Object.keys(x).length === Object.keys(y).length && Object.keys(x).every((k) => L.equal(x[k], y[k]));
  return same(a.clock, b.clock) && same(a.cells, b.cells);
}
async function synchronize(manual = true) {
  if (syncBusy || !drive.ready() || !drive.account()) {
    if (manual) {
      syncMessage = 'Войдите в Google заново.';
      showSettings();
    }
    return;
  }
  if (
    !manual &&
    (!connected() ||
      !autoSync ||
      needsMerge ||
      dialogType ||
      document.hidden ||
      document.activeElement?.matches('input,textarea,select'))
  )
    return;
  if (localBlocked || storageProblem)
    throw Error('Сначала сохраните резервную копию и проверьте хранилище браузера.');
  flushWriting();
  clearTimeout(autoTimer);
  const account = drive.account(),
    original = lastLocal;
  syncBusy = true;
  lastCheck = Date.now();
  syncMessage = 'Читаем данные с Диска…';
  updateSyncStatus();
  if (manual && dialogType === 'settings') $('syncControls').disabled = true;
  let retry = false;
  try {
    const { heads, files } = await drive.pull();
    if (!drive.ready() || account !== drive.account()) throw Error('Соединение было прервано.');
    flushWriting();
    if (lastLocal !== original) {
      retry = true;
      throw Error('Библиотека изменилась во время обмена. Повторите синхронизацию.');
    }
    const docs = [library, ...heads],
      plan = L.merge(docs);
    if (plan.conflicts.length && (!manual || dialogType !== 'settings')) {
      needsMerge = true;
      syncMessage = 'Нужно сравнить правки. Откройте библиотеку и запустите синхронизацию.';
      toast(syncMessage, showSettings, 'Открыть');
      return;
    }
    const next = await mergeDialog(docs, 'Google Drive', plan);
    if (!next) {
      syncMessage = 'Обмен отменён. Обе копии сохранены.';
      needsMerge = true;
      return;
    }
    if (lastLocal !== original || account !== drive.account())
      throw Error('Условия изменились. Повторите синхронизацию.');
    if (!sameDoc(library, next)) {
      applyLibrary(next);
      await localQueue;
      if (storageProblem)
        throw Error('Не удалось сохранить результат на устройстве. Выгрузите резервную копию.');
    }
    const snapshot = L.pack(next);
    if (heads.length !== 1 || !sameDoc(heads[0], next)) {
      syncMessage = 'Сохраняем и проверяем копию…';
      updateSyncStatus();
      await drive.publish(next, files);
    }
    changingAccount = false;
    syncEnabled = true;
    needsMerge = false;
    setLocal('kino-account', account.id);
    setLocal('kino-last-sync', stamp());
    retry = L.pack(library) !== snapshot;
    if (!retry) setLocal('kino-dirty', null);
    syncMessage = retry ? 'Новые изменения остались на устройстве.' : 'Синхронизация завершена.';
    if (manual) toast(syncMessage);
  } catch (e) {
    syncMessage = friendlyError(e);
    if (manual) toast(syncMessage);
  } finally {
    syncBusy = false;
    updateSyncStatus();
    if (dialogType === 'settings' || (manual && !dialogType && needsMerge)) showSettings();
    if (retry) scheduleSync();
    checkOtherTabs();
  }
}

// A storage notification can arrive mid-edit. Keep it until the user closes
// their form. A new page has its own writer ID, even on the same computer.
let pendingTabs = [],
  checkingTabs = false;
async function tabUpdate(e) {
  if (e.key !== libraryKey || !e.newValue) return;
  try {
    const next = e.newValue === 'indexeddb' ? await localDB(libraryKey) : e.newValue;
    if (next && next !== lastLocal) {
      pendingTabs.push(L.unpack(next));
      checkOtherTabs();
    }
  } catch {
    toast('Не удалось прочитать изменения из другой вкладки.');
  }
}
async function checkOtherTabs() {
  if (
    checkingTabs ||
    !pendingTabs.length ||
    syncBusy ||
    dialogType ||
    document.activeElement?.matches('textarea,input')
  )
    return;
  checkingTabs = true;
  const copies = pendingTabs.splice(0);
  try {
    flushWriting();
    const result = await mergeDialog([library, ...copies], 'Другая вкладка');
    if (result) {
      if (!sameDoc(result, library)) {
        applyLibrary(result);
        libraryChanged();
      }
    } else {
      pendingTabs.unshift(...copies);
      toast('Версии разошлись. Сохраните резервную копию или сравните правки.', checkOtherTabs, 'Сравнить');
    }
  } catch (e) {
    announceError(e);
  } finally {
    checkingTabs = false;
  }
}
function dismissDialog() {
  if (merging) {
    merging.resolve(null);
    merging = null;
  }
  if (dialogType === 'privacy' && location.hash === '#privacy') {
    try {
      history.replaceState(null, '', location.href.split('#')[0]);
    } catch {}
  }
  closeDialog();
  if (!checkingTabs) setTimeout(checkOtherTabs, 0);
}
