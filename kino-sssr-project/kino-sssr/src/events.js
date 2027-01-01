'use strict';

function safe(fn) {
  return function (...args) {
    try {
      const result = fn.apply(this, args);
      if (result?.catch) result.catch(announceError);
    } catch (e) {
      announceError(e);
    }
  };
}
function closeFilters() {
  $('filters').classList.remove('show');
  $('veil').hidden = true;
  $('filtersBtn').setAttribute('aria-expanded', 'false');
  if (!dialogType) document.body.classList.remove('lock');
}
function openFilters() {
  $('filters').classList.add('show');
  $('veil').hidden = false;
  $('filtersBtn').setAttribute('aria-expanded', 'true');
  document.body.classList.add('lock');
  $('closeFilters').focus({ preventScroll: true });
}
function chooseTheme(value) {
  const themes = ['auto', 'light', 'dark'];
  const next = value || themes[(themes.indexOf(lib.prefs.theme || 'auto') + 1) % themes.length];
  edit({ 'pref:theme': next }, { redraw: false });
  theme();
}
function shuffle() {
  if (!rows.length) return;
  let pos = Math.floor(Math.random() * rows.length);
  if (rows.length > 1 && rows[pos] === active) pos = (pos + 1) % rows.length;
  detail(rows[pos].id);
}
function sortBy(key) {
  const prior = V('sort');
  const reverse = { title: 'nameDesc', year: 'desc', duration: 'short' };
  $('sort').value = prior === columnSort[key] ? reverse[key] || 'best' : columnSort[key];
  filter();
}
function renameFolder(id) {
  const f = lib.folders.get(id);
  if (!f || id === 'saved') return;
  askName('Переименовать папку', f.name, (name) => {
    if ([...lib.folders.values()].some((other) => other.id !== id && cmp(other.name, name) === 0))
      return toast('Название занято.');
    edit({ ['folder:' + id]: name });
    showFolders();
  });
}
function handleButton(b, e) {
  const d = b.dataset;
  if (d.atlas) return atlasAction(b);
  if (b.closest('.gallery')) return photoClick(b);
  if (d.catalogue) return chooseCatalogue(d.catalogue);
  if (b.classList.contains('dialog-close') || 'cancel' in d) return dismissDialog();
  if (b.classList.contains('clear')) return reset();
  switch (b.id) {
    case 'changeCatalogue':
    case 'catalogueBtn':
      return showCatalogues();
    case 'widenSearch':
      return chooseCatalogue(catalogueMode === 'personal' ? 'personal-all' : 'all');
    case 'viewSaved':
      return folderView('saved', true);
    case 'foldersBtn':
      return showFolders();
    case 'presetsBtn':
      return showPresets();
    case 'diaryBtn':
      return showDiary(true);
    case 'syncBtn':
      return showSettings();
    case 'about':
      return showAbout();
    case 'sources':
      return showAbout(true);
    case 'saveSearch':
      return savePreset();
    case 'share':
      return share();
    case 'reset':
      return reset();
    case 'closeFilters':
    case 'showResults':
      return closeFilters();
    case 'filtersBtn':
      return openFilters();
    case 'columnsBtn':
      return showColumns();
    case 'shuffle':
      return shuffle();
    case 'export':
      $('options').hidden = !$('options').hidden;
      b.setAttribute('aria-expanded', String(!$('options').hidden));
      return;
    case 'backupBtn':
      return backup();
    case 'importBtn':
      $('options').hidden = true;
      $('import').click();
      return;
    case 'undo':
      $('toast').hidden = true;
      return toastAction?.();
    case 'themeBtn':
      return chooseTheme();
    case 'loadPack':
      return $('packInput').click();
    case 'removePack':
      return removePack();
    case 'prepareGoogle':
      return prepareGoogle();
    case 'login':
      return signIn();
    case 'syncNow':
      if (changingAccount)
        return confirmChoice(
          'Объединить с другим аккаунтом?',
          'На выбранный Диск попадёт вся библиотека этого браузера, включая личные записи.',
          'Продолжить',
          () => {
            showSettings();
            return synchronize();
          }
        );
      return synchronize();
    case 'disconnect':
      return disconnect();
    case 'eraseCloud':
      return eraseCloud();
  }
  if ('accept' in d) {
    const action = confirmAction;
    confirmAction = null;
    closeDialog();
    return action?.();
  }
  if ('privacy' in d) return showPrivacy();
  if ('backup' in d) return backup();
  if ('import' in d) return $('import').click();
  if ('reindex' in d) return extendIndex();
  if ('facetValue' in d) return toggleFacet(d.facetValue, false);
  if ('exclude' in d) return toggleFacet(d.exclude, true);
  if ('pickClose' in d) return closeFacet();
  if ('pickMore' in d) {
    facetLimit += 120;
    return refreshFacet();
  }
  if ('facetMode' in d) {
    const t = facets[facetOpen] || emptyFacet();
    t.all = !t.all;
    facets[facetOpen] = t;
    return filter();
  }
  if (d.decade) {
    const y = +d.decade;
    if (y === yearMax) return range(Math.floor(y / 10) * 10, y);
    return range(y, Math.min(y === 1918 ? 1929 : y + 9, yearMax));
  }
  if (d.clear) return clearOne(d);
  if (d.sort) return sortBy(d.sort);
  if (d.pg) return go(+d.pg);
  if (d.dl) return download(d.dl);
  if ('allResults' in d) {
    selected = new Set(rows.map((r) => r.id));
    return updateBulk();
  }
  if ('bulkFolder' in d) return editFolders([...selected]);
  if ('bulkWatch' in d) return bulkWatched();
  if ('bulkUnwatch' in d) return applyBulkWatched(null);
  if ('unpick' in d) {
    selected.clear();
    anchor = null;
    return updateBulk();
  }
  if ('compare' in d) return compareSelected();
  if ('month' in d) {
    diaryMonth = diaryMonth === d.month ? '' : d.month;
    return showDiary();
  }
  if ('viewDiary' in d) return diaryResults();
  if (d.open) {
    if (dialogType) closeDialog();
    if (atlasOpen) return openAtlasFilm(+d.open, e);
    return detail(+d.open);
  }
  if (d.video) return detail(+d.video, { video: true });
  if (d.save) return toggleSaved(+d.save);
  if (d.watched) return watched(+d.watched);
  if (d.step) return atlasOpen ? stepTab(+d.step) : move(+d.step);
  if ('expand' in d) return expand();
  if ('closeFilm' in d) return closeFilm();
  if (d.shareFilm) return share(+d.shareFilm);
  if (d.scroll) {
    if (d.scroll === 'profile') $('writing').open = true;
    return $(d.scroll)?.scrollIntoView({ block: 'center' });
  }
  if (d.look) return filmography(d.term, d.look);
  if (d.filterPerson) return findRelated(d.filterPerson, d.role);
  if ('write' in d) return flushWriting(true);
  if (d.correct) return showCorrections(+d.correct);
  if ('clearFixes' in d) {
    for (const field of $$('[data-fix]')) field.value = '';
    return;
  }
  if (d.folderAdd) return editFolders([+d.folderAdd]);
  if (d.folderOpen) return folderView(d.folderOpen);
  if (d.renameFolder) return renameFolder(d.renameFolder);
  if (d.deleteFolder) return deleteFolder(d.deleteFolder);
  if ('savePreset' in d) return savePreset();
  if (dialogType === 'presets') return presetAction(d);
  if (dialogType === 'columns') return columnAction(d, b);
}
function clicked(e) {
  const t = e.target,
    b = t.closest('button');
  if (facetOpen && !t.closest('.facet')) closeFacet();
  if (!t.closest('#options,#export')) {
    $('options').hidden = true;
    $('export').setAttribute('aria-expanded', 'false');
  }
  if (t === $('veil')) return closeFilters();
  if (t === $('dialog')) {
    const rect = t.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
      dismissDialog();
    return;
  }
  if (b && !b.disabled) return handleButton(b, e);
  if (t.matches('[data-pick]')) return pick(+t.dataset.pick, e.shiftKey, t.checked);
  if (t.id === 'pickPage') {
    for (const d of shown)
      if (t.checked) selected.add(d.id);
      else selected.delete(d.id);
    return updateBulk();
  }
  const tr = t.closest('#films tr');
  if (tr && !t.closest('button,input,a,label,select') && !window.getSelection()?.toString())
    return detail(+tr.dataset.id);
}
function submitted(e) {
  const f = e.target;
  e.preventDefault();
  switch (f.id) {
    case 'assignForm':
      return applyFolders();
    case 'fixForm':
      return saveCorrections(f);
    case 'bulkWatchedForm':
      return applyBulkWatched(V('bulkDate'));
    case 'folderForm':
      return createFolder($('newFolderName'));
    case 'nameForm': {
      const name = checkedName($('newName'));
      if (name) return namedAction(name);
      break;
    }
    case 'mergeForm':
      return acceptMerge(f);
  }
}
function changed(e) {
  const t = e.target,
    d = t.dataset,
    val = t.value;
  if (t.id === 'whichYear') {
    yearMax = val === 'release_year' ? metadata.maxy : 1991;
    $('from').value = '1918';
    $('to').value = yearMax;
    return filter();
  }
  // Debounced text fields already issued a search on input. Replacing rows
  // again on blur would discard the pending click on a result.
  if (['q', 'min', 'max'].includes(t.id)) return;
  if (t.id === 'from' || t.id === 'to') {
    const [lo, hi] = yearBounds();
    if (String(lo) !== V('from') || String(hi) !== V('to')) range(lo, hi);
    return;
  }
  if (formKeys.includes(t.id) || boolKeys.includes(t.id) || ['kind', 'has'].includes(t.name)) return filter();
  if (t.id === 'rating' && active)
    return edit({ [keyMovie(active.id, 'rating')]: +val || null }, { message: 'Оценка сохранена', undo: true });
  if (t.id === 'watchedDate' && active) return watched(active.id, val || null);
  if (t.id === 'diaryYear') {
    diaryYear = val;
    diaryMonth = '';
    return showDiary();
  }
  if (t.id === 'themeSelect') return chooseTheme(val);
  if (t.hasAttribute('data-map-lines')) {
    hideAtlasHint();
    $('mapPlotLines').value = val;
    if (!setLocal(mapPlotKey, val)) toast('Длина описания изменена только до обновления страницы.');
    return;
  }
  if (t.id === 'density') {
    edit({ 'pref:density': t.checked ? 'compact' : 'normal' }, { redraw: false });
    theme();
    return;
  }
  if (t.id === 'autoSync') {
    autoSync = t.checked;
    setLocal('kino-auto', autoSync ? '1' : null);
    scheduleSync();
    return;
  }
  if (t.id === 'import' || t.id === 'packInput') {
    const file = t.files[0];
    t.value = '';
    return t.id === 'import' ? importFile(file) : loadPack(file);
  }
  if (d.col) {
    columnsDraft = columnsDraft.filter((c) => c.key !== d.col);
    if (t.checked) columnsDraft.push({ key: d.col, width: columnDefs[d.col][1] });
    return showColumns(false);
  }
  if (d.width) {
    const column = columnsDraft.find((c) => c.key === d.width);
    column.width = Math.max(40, Math.min(700, Math.round(+val || column.width)));
    t.value = column.width;
  }
}
function typed(e) {
  const t = e.target;
  if (e.isComposing) return;
  if (t.dataset.text) {
    t.dataset.dirty = '1';
    $('writeStatus').textContent = 'Сохраняем…';
    clearTimeout(textSaveTimer);
    textSaveTimer = setTimeout(safe(flushWriting), 450);
  }
  if (t.dataset.combine) {
    document.querySelector('[name="conflict-' + t.dataset.combine + '"][value="edit"]').checked = true;
  }
  if (['q', 'min', 'max', 'from', 'to'].includes(t.id)) {
    clearTimeout(filterTimer);
    if (['from', 'to'].includes(t.id) && t.value && t.value.length < 4) return;
    filterTimer = setTimeout(
      safe(() => filter()),
      110
    );
  }
}
function keyPressed(e) {
  if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
  const key = e.key,
    code = e.code;
  const t = e.target;
  if (dialogType === 'picture' && (key === 'ArrowLeft' || key === 'ArrowRight')) {
    e.preventDefault();
    return setPicture(
      +document.querySelector('#dialogBody .gallery').dataset.index + (key === 'ArrowRight' ? 1 : -1)
    );
  }
  if (dialogType) return;
  if (atlasOpen && $('veil').hidden) return atlasKey(e);
  if (key === 'Escape') {
    e.preventDefault();
    if (facetOpen) return closeFacet();
    if (!$('options').hidden) {
      $('options').hidden = true;
      return;
    }
    if (!$('veil').hidden) return closeFilters();
    if (t.matches('input,textarea,select')) {
      t.blur();
      return;
    }
    if (active) return closeFilm();
    if (selected.size) {
      selected.clear();
      updateBulk();
    }
    return;
  }
  const option = t.closest('[data-facet-value]');
  if (option && facetOpen && ['ArrowDown', 'ArrowUp'].includes(key)) {
    const options = $$('[data-facet-value]'),
      i = options.indexOf(option);
    e.preventDefault();
    const next = options[i + (key === 'ArrowDown' ? 1 : -1)];
    (next || $(facetOpen)).focus();
    return;
  }
  if (t.id === 'q' && (key === 'Enter' || key === 'ArrowDown')) {
    e.preventDefault();
    filter();
    t.blur();
    if (cursor && key === 'Enter') return detail(cursor);
    return focusRow();
  }
  if (t.matches('input,select,textarea,[contenteditable]') || !$('veil').hidden) return;
  if (
    e.repeat &&
    !['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(key) &&
    !['KeyJ', 'KeyK'].includes(code)
  )
    return;
  if (code === 'KeyM') {
    e.preventDefault();
    return enterAtlas({ id: active?.id });
  }
  const id = active?.id || cursor;
  if (key === '?' || (code === 'Slash' && e.shiftKey)) {
    e.preventDefault();
    return showAbout();
  }
  if (key === '/' || code === 'Slash') {
    e.preventDefault();
    if (view === 'full') closeFilm(true, false);
    $('q').focus();
    $('q').select();
    return;
  }
  if (t.id === 'separator' && (key === 'ArrowLeft' || key === 'ArrowRight')) {
    e.preventDefault();
    return setSplit((lib.prefs.split || 44) + (key === 'ArrowLeft' ? 2 : -2), true);
  }
  if (key === 'ArrowDown' || key === 'ArrowUp' || code === 'KeyK' || code === 'KeyJ') {
    e.preventDefault();
    return move(key === 'ArrowDown' || code === 'KeyJ' ? 1 : -1);
  }
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    e.preventDefault();
    const delta = key === 'ArrowLeft' ? -1 : 1;
    if (active) return move(delta);
    if (page + delta >= 1 && page + delta <= Math.ceil(rows.length / pageSize)) go(page + delta);
    return;
  }
  if (!id) return;
  if (code === 'KeyB') {
    e.preventDefault();
    return e.shiftKey ? editFolders([id]) : toggleSaved(id);
  }
  if (code === 'KeyW') {
    e.preventDefault();
    return watched(id);
  }
  if (code === 'KeyF') {
    e.preventDefault();
    return active ? expand() : detail(id, { fullscreen: true });
  }
  if (t.closest('button,a,summary') && !t.matches('.nm')) return;
  if (key === 'Enter') {
    e.preventDefault();
    return detail(id);
  }
  if (key === ' ') {
    e.preventDefault();
    return pick(id, e.shiftKey);
  }
}

function setSplit(value, save) {
  value = Math.max(28, Math.min(68, Math.round(value)));
  $('workspace').style.setProperty('--split', value + '%');
  $('separator').setAttribute('aria-valuenow', value);
  if (save) edit({ 'pref:split': value }, { redraw: false });
}
function dragHandlers() {
  const sep = $('separator'),
    plot = $('plot');
  const resizeSplit = (e, save = false) => {
    const { right, width } = $('workspace').getBoundingClientRect();
    setSplit((100 * (right - e.clientX - 8)) / width, save);
  };
  sep.onpointerdown = (e) => {
    if (e.button === 0) sep.setPointerCapture(e.pointerId);
  };
  sep.onpointermove = (e) => {
    if (sep.hasPointerCapture(e.pointerId)) resizeSplit(e);
  };
  sep.onpointerup = (e) => {
    if (sep.hasPointerCapture(e.pointerId)) resizeSplit(e, true);
  };
  sep.onpointercancel = () => theme();
  sep.ondblclick = () => setSplit(44, true);
  plot.onpointerdown = (e) => {
    if (e.button !== 0) return;
    plot.setPointerCapture(e.pointerId);
    drag = atX(e);
  };
  plot.onpointermove = (e) => {
    if (e.pointerType !== 'touch' || drag) atX(e);
  };
  plot.onpointerleave = () => {
    if (!drag) $('tip').hidden = true;
  };
  plot.onpointerup = (e) => {
    if (drag) {
      const a = drag,
        b = atX(e);
      drag = null;
      range(a, b);
    }
  };
  plot.onpointercancel = () => {
    drag = null;
    $('tip').hidden = true;
    timeline(...yearBounds());
  };
  const container = $('dialogBody');
  container.ondragstart = (e) => {
    const row = e.target.closest('[data-col-row]');
    if (row) {
      draggedColumn = row.dataset.colRow;
      e.dataTransfer.setData('text/plain', draggedColumn);
    }
  };
  container.ondragover = (e) => {
    if (draggedColumn && e.target.closest('[data-col-row]')) e.preventDefault();
  };
  container.ondrop = (e) => {
    const row = e.target.closest('[data-col-row]');
    if (!row || !draggedColumn) return;
    e.preventDefault();
    moveColumn(
      columnsDraft.findIndex((c) => c.key === draggedColumn),
      columnsDraft.findIndex((c) => c.key === row.dataset.colRow)
    );
    draggedColumn = '';
  };
  container.ondragend = () => {
    draggedColumn = '';
  };
}
function fitSheet() {
  if (view !== 'split') return;
  const top = Math.max(12, $('workspace').getBoundingClientRect().top);
  $('sheet').style.setProperty('--offset', Math.min(top, Math.max(12, innerHeight - 350)) + 'px');
}
function events() {
  window.addEventListener('scroll', fitSheet, { passive: true });
  window.addEventListener('resize', fitSheet);
  for (const [name, fn] of Object.entries({
    click: clicked,
    input: typed,
    change: changed,
    submit: submitted,
    keydown: keyPressed,
  })) {
    document.addEventListener(name, safe(fn));
  }
  $('dialog').addEventListener('cancel', (e) => {
    e.preventDefault();
    dismissDialog();
  });
  document.addEventListener('focusin', (e) => {
    if (facetOpen && !e.target.closest('.facet')) closeFacet();
    if (!e.target.closest('#options,#export')) $('options').hidden = true;
  });
  document.addEventListener('focusout', () => {
    if (pendingTabs.length) setTimeout(checkOtherTabs, 10);
    if (autoSync && hasEdits() && !syncBusy) scheduleSync();
  });
  window.addEventListener('hashchange', () => {
    if (dialogType) dismissDialog();
    readRoute();
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);
  matchMedia('(max-width:800px)').addEventListener('change', () => {
    closeFilters();
    closeFacet();
    if (active && !atlasOpen) {
      if (isSmall()) {
        wasSplit = view === 'split';
        if (wasSplit) setView('full');
      } else if (wasSplit) {
        setView('split');
        wasSplit = false;
      }
      if ($('filmPosition')) {
        $('sheet').querySelector('.sheetbar').outerHTML = detailBar(active);
        updatePosition();
      }
    }
    render();
  });
  const tableSize = () => {
    const width = $('tableWrap').clientWidth;
    if (width > 0 && tableCompact !== compactTable(width)) render();
  };
  if ('ResizeObserver' in window) new ResizeObserver(tableSize).observe($('tableWrap'));
  else window.addEventListener('resize', tableSize);
  window.addEventListener('pagehide', () => flushWriting());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushWriting();
    else {
      updateSyncStatus();
      checkOtherTabs();
      if (Date.now() - lastCheck > 15000 || hasEdits()) scheduleSync(700);
    }
  });
  window.addEventListener('online', () => {
    updateSyncStatus();
    scheduleSync(800);
    if (indexError) extendIndex();
  });
  window.addEventListener('offline', updateSyncStatus);
  window.addEventListener('storage', tabUpdate);
  dragHandlers();
}
init().catch((error) => {
  console.error(error);
  $('loading').hidden = false;
  $('loading').textContent = 'Не удалось открыть фильмотеку. ' + friendlyError(error);
});
