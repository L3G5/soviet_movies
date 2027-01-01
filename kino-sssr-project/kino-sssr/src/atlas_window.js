'use strict';

// The active tab borrows the catalogue's one reader. Inactive tabs keep IDs
// and reading positions, never copies of personal data or live edit controls.
const atlasTabs = { ids: [], last: 0, positions: new Map(), collect: false, full: false, rect: null };
const tabStorage = 'kino-map-tabs-v1';
function initAtlasTabs() {
  try {
    const { ids, last } = JSON.parse(sessionStorage.getItem(tabStorage));
    atlasTabs.ids = [...new Set(ids.filter((id) => byId.has(id)))];
    atlasTabs.last = atlasTabs.ids.includes(last) ? last : atlasTabs.ids[0];
  } catch {}
  bindWindowMove();
  $('tabStrip').addEventListener(
    'wheel',
    (e) => {
      const strip = $('tabStrip');
      if (strip.scrollWidth <= strip.clientWidth || !e.deltaY || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      strip.scrollLeft += e.deltaY;
    },
    { passive: false }
  );
  document.addEventListener('auxclick', (e) => {
    if (e.button !== 1 || !atlasOpen || dialogType) return;
    const b = e.target.closest('[data-open],[data-atlas="tab"]');
    if (!b) return;
    e.preventDefault();
    if (b.dataset.open) queueTab(+b.dataset.open);
    else removeTab(+b.dataset.id);
  });
  $('atlas').addEventListener('mousedown', (e) => {
    if (e.button === 1 && e.target.closest('[data-open],[data-atlas="tab"],#mapCanvas')) e.preventDefault();
  });
}
function renderTabs() {
  const t = atlasTabs;
  if (!t.ids.includes(t.last)) t.last = t.ids[0] || 0;
  $('tabCount').textContent = N(t.ids.length);
  $('showTabs').disabled = !t.ids.length;
  $('showTabs').setAttribute('aria-label', 'Открытые вкладки · ' + N(t.ids.length));
  $('windowTitle').textContent = 'Карточки · ' + N(t.ids.length);
  try {
    sessionStorage.setItem(tabStorage, JSON.stringify({ ids: t.ids, last: t.last }));
  } catch {}
  if (!active || !atlasOpen) return;
  const strip = $('tabStrip');
  strip.innerHTML = t.ids
    .map((id) => {
      const d = byId.get(id),
        now = active.id === id;
      return (
        '<div class="atlas-tab' +
        (now ? ' current' : '') +
        '">' +
        uiButton(
          'data-atlas="tab" data-id="' +
            id +
            '" id="mapTab-' +
            id +
            '" role="tab" aria-selected="' +
            now +
            '" aria-controls="sheet" tabindex="' +
            (now ? '0' : '-1') +
            '"',
          '<span>' + E(d.title) + '</span><small>' + d.year + '</small>',
          d.title + ' · ' + d.year,
          'tab-title'
        ) +
        uiButton(
          'data-atlas="close" data-id="' + id + '" tabindex="-1"',
          icon('x'),
          'Закрыть · ' + d.title,
          'tab-close'
        ) +
        '</div>'
      );
    })
    .join('');
  const tab = $('mapTab-' + active.id)?.parentNode;
  if (tab) {
    const a = tab.getBoundingClientRect(),
      b = strip.getBoundingClientRect();
    if (a.right > b.right) strip.scrollLeft += a.right - b.right + 4;
    if (a.left < b.left) strip.scrollLeft -= b.left - a.left + 4;
    $('sheet').setAttribute('aria-labelledby', 'mapTab-' + active.id);
  }
  updateTabPosition();
}
function updateTabPosition() {
  if (!active || !$('filmPosition')) return;
  const index = atlasTabs.ids.indexOf(active.id);
  $('filmPosition').textContent = 'Вкладка ' + (index + 1) + ' из ' + N(atlasTabs.ids.length);
  for (const b of $$('#sheet [data-step]')) {
    b.disabled = !atlasTabs.ids[index + +b.dataset.step];
    b.title = +b.dataset.step === 1 ? 'Следующая вкладка (])' : 'Предыдущая вкладка ([)';
    b.setAttribute('aria-label', b.title);
  }
}
function queueTab(id) {
  if (!byId.has(id)) return;
  hideAtlasHint();
  $('mapMatches').hidden = true;
  const exists = atlasTabs.ids.includes(id);
  if (!exists) {
    atlasTabs.ids.push(id);
    if (!atlasTabs.last) atlasTabs.last = id;
    renderTabs();
    requestMapDraw();
  }
  mapNotice((exists ? 'Уже открыто · ' : 'Вкладка добавлена · ') + byId.get(id).title);
}
function openAtlasFilm(id, e = {}) {
  const background =
    e.shiftKey ||
    e.ctrlKey ||
    e.metaKey ||
    e.button === 1 ||
    (atlasTabs.collect && !e.target?.closest('#atlasWindow'));
  if (background) return queueTab(id);
  return detail(id);
}
function rememberTab() {
  if (!active || !$('detailTitle')) return;
  atlasTabs.positions.set(active.id, {
    scroll: $('sheet').scrollTop,
    details: $$('#sheet details[open]').map((x) => x.querySelector('summary')?.textContent),
    photo: +document.querySelector('#sheet .gallery')?.dataset.index || 0,
  });
}
async function showAtlasTab(d, { video = false, fullscreen = false } = {}) {
  hideAtlasHint();
  $('mapMatches').hidden = true;
  $('mapNotice').hidden = true;
  const t = atlasTabs,
    sheet = $('sheet'),
    win = $('atlasWindow');
  rememberTab();
  const serial = ++detailToken;
  const position = t.positions.get(d.id);
  if (!t.ids.includes(d.id)) t.ids.push(d.id);
  t.last = d.id;
  active = d;
  lastDetailRaw = null;
  win.hidden = false;
  sheet.hidden = false;
  sheet.setAttribute('role', 'tabpanel');
  if (fullscreen) t.full = true;
  resizeAtlasWindow();
  sheet.innerHTML = detailBar(d) + '<p class="hint">Открываем карточку…</p>';
  sheet.scrollTop = 0;
  renderTabs();
  $('mapTab-' + d.id)?.focus({ preventScroll: true });
  setMapHash();
  requestMapDraw();
  try {
    const raw = await readerRecord(d);
    if (serial !== detailToken) return;
    lastDetailRaw = raw;
    sheet.innerHTML = detailBar(d) + detailBody(corrected(raw), d);
    if (position) {
      for (const block of $$('#sheet details'))
        block.open = position.details.includes(block.querySelector('summary')?.textContent);
      if (position.photo) setPicture(position.photo);
      sheet.scrollTop = position.scroll;
    }
    if (video) $('video')?.scrollIntoView({ block: 'center' });
  } catch (e) {
    if (serial !== detailToken) return;
    sheet.innerHTML =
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
  updateTabPosition();
}
function minimizeTabs(focus = true) {
  if (!active) return;
  flushWriting();
  rememberTab();
  detailToken++;
  lastDetailRaw = active = null;
  $('sheet').hidden = true;
  $('sheet').removeAttribute('role');
  $('sheet').removeAttribute('aria-labelledby');
  $('sheet').replaceChildren();
  $('atlasWindow').hidden = true;
  if (focus) {
    setMapHash();
    $('mapCanvas').focus({ preventScroll: true });
    requestMapDraw();
  }
}
function stepTab(delta) {
  const id = atlasTabs.ids[atlasTabs.ids.indexOf(active?.id) + delta];
  if (id) return detail(id);
}
function removeTab(id) {
  const t = atlasTabs,
    i = t.ids.indexOf(id);
  if (i < 0) return;
  const current = active?.id === id;
  if (current) minimizeTabs(false);
  t.ids.splice(i, 1);
  t.positions.delete(id);
  if (current && t.ids.length) return detail(t.ids[i] || t.ids[i - 1]);
  renderTabs();
  setMapHash();
  requestMapDraw();
  if (!active) $('mapCanvas').focus({ preventScroll: true });
}
function showTabList() {
  const tabs = atlasTabs.ids
    .map((id) => {
      const d = byId.get(id);
      return (
        '<div class="tab-list-item">' +
        uiButton(
          'data-atlas="tab" data-id="' + id + '" aria-pressed="' + (active?.id === id) + '"',
          '<b>' + E(d.title) + '</b><small>' + d.year + ' · ' + E(d.mapGroup || d.kind) + '</small>',
          '',
          'btn'
        ) +
        uiButton('data-atlas="close" data-id="' + id + '"', icon('x'), 'Закрыть · ' + d.title, 'icon-btn') +
        '</div>'
      );
    })
    .join('');
  openDialog(
    'tabs',
    'Вкладки · ' + N(atlasTabs.ids.length),
    '<div class="dialog-actions">' +
      uiButton('data-atlas="tab-folder"', icon('folder') + 'Все в папку') +
      uiButton('data-atlas="clear-tabs"', 'Закрыть все', '', 'link') +
      '</div>' +
      tabs
  );
}
function maximizeTabs() {
  if (!active) return;
  atlasTabs.full = !atlasTabs.full;
  resizeAtlasWindow();
}
function resizeAtlasWindow() {
  const win = $('atlasWindow'),
    full = atlasTabs.full;
  win.classList.toggle('maximized', full);
  const btn = $('maximizeTabs');
  btn.title = full ? 'Вернуть размер (F)' : 'На весь экран (F)';
  btn.setAttribute('aria-label', btn.title.slice(0, -4));
  btn.innerHTML = icon(full ? 'collapse' : 'expand');
  if (!atlasTabs.rect || full || isSmall()) {
    win.removeAttribute('style');
    return;
  }
  const rect = atlasTabs.rect;
  const width = Math.min(innerWidth - 12, Math.max(350, rect.width));
  const height = Math.min(innerHeight - 12, Math.max(270, rect.height));
  Object.assign(win.style, {
    left: mapClamp(rect.left, 6, innerWidth - width - 6) + 'px',
    top: mapClamp(rect.top, 6, innerHeight - height - 6) + 'px',
    width: width + 'px',
    height: height + 'px',
  });
}
function bindWindowMove() {
  const win = $('atlasWindow');
  $('dragWindow').addEventListener('dblclick', maximizeTabs);
  window.addEventListener('resize', resizeAtlasWindow);
  for (const target of [$('dragWindow'), $('resizeWindow')]) {
    const resize = target.id === 'resizeWindow';
    target.addEventListener('pointerdown', (e) => {
      if (e.button || atlasTabs.full || isSmall() || !e.isPrimary) return;
      e.preventDefault();
      target.setPointerCapture(e.pointerId);
      const { left, top, width, height } = win.getBoundingClientRect();
      const move = (event) => {
        if (event.pointerId !== e.pointerId) return;
        const dx = event.clientX - e.clientX,
          dy = event.clientY - e.clientY;
        atlasTabs.rect = resize
          ? {
              left,
              top,
              width: Math.min(innerWidth - left - 6, width + dx),
              height: Math.min(innerHeight - top - 6, height + dy),
            }
          : { left: left + dx, top: top + dy, width, height };
        resizeAtlasWindow();
      };
      target.addEventListener('pointermove', move);
      target.addEventListener('lostpointercapture', () => target.removeEventListener('pointermove', move), {
        once: true,
      });
    });
  }
}
