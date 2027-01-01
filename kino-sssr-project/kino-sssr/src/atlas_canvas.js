'use strict';

const atlasTau = Math.PI * 2;
let atlasHintToken = 0,
  atlasHintTimer,
  mapSettle;
const mapX = (x) => (x - atlasMap.x * atlasMap.w) * atlasMap.zoom + atlasMap.w / 2;
const mapY = (y) => (y - atlasMap.y * atlasMap.h) * atlasMap.zoom + atlasMap.h / 2;
function resetMapCamera() {
  const a = atlasMap;
  a.x = a.y = 0.5;
  a.zoom = 1;
  hideAtlasHint();
}
function constrainMap() {
  const a = atlasMap;
  // Allow the far edge of the map to slide out from under the reader.
  const margin = (active && !atlasTabs.full ? 0.08 : 0.5) / a.zoom;
  a.x = mapClamp(a.x, margin, 1 - margin);
  a.y = mapClamp(a.y, margin, 1 - margin);
}
function zoomMap(factor, x = atlasMap.w / 2, y = atlasMap.h / 2) {
  const a = atlasMap;
  const next = mapClamp(a.zoom * factor, 1, 64);
  if (next === a.zoom) return;
  // Keep the world point directly under the pointer still while zooming.
  a.x += (x / a.w - 0.5) * (1 / a.zoom - 1 / next);
  a.y += (y / a.h - 0.5) * (1 / a.zoom - 1 / next);
  a.zoom = next;
  constrainMap();
  hideAtlasHint();
  requestMapDraw();
}
function panMap(dx, dy) {
  const a = atlasMap;
  a.x -= dx / (a.w * a.zoom);
  a.y -= dy / (a.h * a.zoom);
  constrainMap();
  hideAtlasHint();
  requestMapDraw();
}
function centerOnFilm(id) {
  const a = atlasMap;
  const p = a.index.get(id);
  if (!p) return;
  a.zoom = 2.3;
  a.x = p.x / a.w;
  a.y = p.y / a.h;
  constrainMap();
  requestMapDraw();
}
// Smooth compression of the tails at the edges of the original layout.
function mapEdge(center, offset, span) {
  const room = Math.max(1, (offset > 0 ? span - center : center) - 6);
  const distance = Math.abs(offset),
    gap = room * 0.65;
  return (
    center +
    Math.sign(offset) *
      (distance < gap ? distance : gap + (room - gap) * Math.tanh((distance - gap) / (room - gap)))
  );
}
function renderMapLayout() {
  if (!atlasOpen) return;
  const a = atlasMap,
    stage = $('mapStage');
  const w = (a.w = stage.clientWidth),
    h = (a.h = stage.clientHeight);
  if (!w || !h) return;
  if (!$('mapHint').hidden) hideAtlasHint();
  const dpi = Math.min(2, window.devicePixelRatio || 1);
  for (const canvas of [$('mapCanvas'), $('mapOverlay')]) {
    canvas.width = Math.round(w * dpi);
    canvas.height = Math.round(h * dpi);
    canvas.getContext('2d').setTransform(dpi, 0, 0, dpi, 0, 0);
  }
  const single = a.group >= 0;
  const narrow = (a.narrow = !single && (w < 815 || h > w || h < 330));
  const cols = (a.cols = h < 330 && w > 600 ? 6 : w < 490 && h > 470 ? 2 : 3);
  const lines = Math.ceil(18 / cols);
  a.unit = single
    ? Math.min(2.1, Math.max(1.28, w / 600))
    : narrow
      ? Math.min(0.86, w / cols / 227, h / lines / 130)
      : Math.min(1.35, w / 1290, h / 675);
  const epoch = (a.timeLeft = single ? 15 : Math.min(186, w * 0.31));
  a.yearStep = (w - epoch - 10) / 74;
  const rowHeight = (h - 34) / (single ? 1 : 18);
  a.layout = atlasData.groups.map((g, i) => {
    const nx = single ? 0.5 : narrow ? ((i % cols) + 0.5) / cols : g.x;
    const ny = single ? 0.5 : narrow ? (Math.floor(i / cols) + 0.5) / lines : g.y;
    const angle = single ? 0 : narrow ? g.angle * 0.45 : g.angle;
    const rx = single
      ? Math.min(w * 0.456, h * 0.755)
      : a.unit * 1.29 * Math.min(109, 68 + Math.sqrt(a.groupSizes[i]) * 0.88);
    const ry = single ? Math.min(h * 0.445, Math.max(rx * 0.59, Math.min(h * 0.41, w * 0.82))) : rx * 0.59;
    return {
      g,
      i,
      x: nx * w,
      y: a.time ? 8 + ((single ? 0 : i) + 0.5) * rowHeight : ny * h,
      angle,
      rx,
      ry,
      co: Math.cos(angle),
      si: Math.sin(angle),
    };
  });
  // Layout is fixed across filtering. Even the timeline jitter uses the
  // stable film ID so changing a search cannot move an unrelated film.
  a.index.clear();
  const featured = new Set(atlasData.groups.flatMap((g) => g.featured));
  a.points = a.items.map((d) => {
    const [group, u, v] = d.mapPoint,
      l = a.layout[group];
    const j = (Math.imul(d.id, 0x9e3779b1) >>> 0) / 4294967296;
    const k = (Math.imul(d.id, 0x6c8e9cf5) >>> 0) / 4294967296;
    const x = a.time
      ? epoch + (d.year - 1918 + 0.12 + 0.76 * j) * a.yearStep
      : mapEdge(l.x, l.rx * u * l.co - l.ry * v * l.si, w);
    const y = a.time
      ? l.y + (k - 0.5) * rowHeight * 0.85
      : mapEdge(l.y, l.ry * v * l.co + l.rx * u * l.si - (single || narrow ? 0 : a.unit * 6), h);
    const p = { x, y, d, group, featured: featured.has(d.id), j, k };
    a.index.set(d.id, p);
    return p;
  });
  $('mapNames').innerHTML =
    single || !a.items.length
      ? ''
      : a.layout
          .map(({ g, i }) =>
            uiButton(
              'data-atlas="group" data-group="' + i + '" style="--hue:' + g.color + '"',
              '<small>' + mapNumber(i) + '</small><span>' + E(g.name) + '</span>',
              g.name + ' · ' + N(a.totals[i]),
              'map-name' + (a.time ? ' timeline-name' : '') + (!a.totals[i] ? ' unlit' : '')
            )
          )
          .join('');
  a.names = $$('#mapNames button');
  for (const name of a.names) name.removeAttribute('title');
  requestMapDraw();
}
function requestMapDraw() {
  const a = atlasMap;
  if (!atlasOpen || a.frame) return;
  a.frame = requestAnimationFrame(() => {
    a.frame = 0;
    if (atlasOpen && a.w && a.h) drawFilmMap();
  });
}
function drawMapSky(ctx) {
  const a = atlasMap;
  if (a.time) return drawMapTimeline(ctx);
  if (!a.narrow && a.group < 0 && a.zoom < 3 && a.items.length > 18) {
    const seen = new Set();
    for (const l of a.layout) {
      if (!a.totals[l.i]) continue;
      const x = mapX(l.x),
        y = mapY(l.y);
      for (const id of l.g.related) {
        const target = a.layout.find((v) => v.g.key === id);
        if (!target || !a.totals[target.i]) continue;
        const pair = [id, l.g.key].sort().join('/');
        if (seen.has(pair)) continue;
        seen.add(pair);
        const ex = mapX(target.x),
          ey = mapY(target.y),
          length = Math.hypot(ex - x, ey - y);
        if (length > a.w * 0.62 * a.zoom) continue;
        if (length > a.w * 0.4 * a.zoom) ctx.setLineDash([2, 5]);
        ctx.strokeStyle = '#e8dcc73b';
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo((x + ex) * 0.5 + (ey - y) * 0.1, (y + ey) * 0.5 + (x - ex) * 0.09, ex, ey);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }
  for (const l of a.layout) {
    const x = mapX(l.x),
      y = mapY(l.y),
      r = l.rx * a.zoom;
    if (
      (a.group >= 0 && a.group !== l.i) ||
      !a.totals[l.i] ||
      x < -r * 1.25 ||
      x > a.w + r * 1.25 ||
      y < -r * 1.25 ||
      y > a.h + r * 1.25
    )
      continue;
    if (r > a.w * 2) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(l.angle);
    ctx.scale(1, l.ry / l.rx);
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.35);
    halo.addColorStop(0, l.g.color + (a.group >= 0 ? '17' : '2b'));
    halo.addColorStop(0.56, l.g.color + '0d');
    halo.addColorStop(1, l.g.color + '00');
    ctx.fillStyle = halo;
    ctx.fillRect(-r * 1.35, -r * 1.35, r * 2.7, r * 2.7);
    ctx.restore();
  }
}
function drawMapTimeline(ctx) {
  const a = atlasMap;
  ctx.lineWidth = 1;
  ctx.font = '11px Golos, sans-serif';
  ctx.textAlign = 'center';
  const years = a.yearStep * a.zoom >= 36 ? 1 : a.yearStep * a.zoom >= 9 ? 5 : 10;
  for (let year = 1918; year <= 1991; year++) {
    if (year % years && year !== 1918 && year !== 1991) continue;
    if (years > 1 && (year === 1920 || year === 1990)) continue;
    const x = mapX(a.timeLeft + (year - 1917.5) * a.yearStep);
    if (x < a.timeLeft - 3 || x > a.w + 3) continue;
    ctx.strokeStyle = '#d9d5c22b';
    ctx.beginPath();
    ctx.moveTo(x, 6);
    ctx.lineTo(x, a.h - 25);
    ctx.stroke();
    ctx.fillStyle = '#cec9b9';
    ctx.fillText(String(year), mapClamp(x, 16, a.w - 17), a.h - 6);
  }
  for (const l of a.layout) {
    if (a.group >= 0 && a.group !== l.i) continue;
    ctx.fillStyle = l.g.color + '38';
    ctx.fillRect(a.timeLeft, mapY(l.y), a.w - a.timeLeft - 8, 0.6);
  }
}
function positionMapNames() {
  const a = atlasMap,
    w = a.w,
    h = a.h;
  const width = a.time ? a.timeLeft - 5 : a.narrow ? w / a.cols - 6 : Math.min(199, w / 6.4);
  const fontSize = a.time
    ? Math.min(14, Math.max(10, h / 48))
    : a.narrow
      ? Math.min(17, Math.max(11.5, width / 11), h / Math.ceil(18 / a.cols) / 3.1)
      : mapClamp(Math.min(w / 69, h / 30), 14, 23);
  for (const [i, button] of a.names.entries()) {
    const l = a.layout[i];
    const x = a.time ? 7 : mapX(l.x);
    const y = mapY(l.y);
    button.hidden =
      y < -5 ||
      y > h ||
      (!a.time &&
        (a.zoom > 2.12 || x < 0 || x > w || a.items.length < 22 || (!a.totals[i] && a.items.length < 600)));
    if (button.hidden) continue;
    button.style.left = (a.time ? x : mapClamp(x, width / 2, w - width / 2)) + 'px';
    button.style.top = (a.time ? y : mapClamp(y, fontSize * 1.5, h - fontSize * 1.5)) + 'px';
    button.style.width = width + 'px';
    button.style.fontSize = fontSize + 'px';
  }
}

function drawFilmMap() {
  const a = atlasMap,
    ctx = $('mapCanvas').getContext('2d');
  ctx.clearRect(0, 0, a.w, a.h);
  drawMapSky(ctx);
  const z = a.zoom;
  const size = Math.min(z ** 0.43, 2.75) * (a.time ? 0.86 : a.unit);
  const sparse = a.items.length < 120;
  a.visible = [];
  // Batch circles of like colours in a handful of paths. Panning never
  // touches the catalogue or regenerates image elements on every frame.
  const paths = a.layout.map(() => [new Path2D(), new Path2D(), new Path2D()]);
  const light = new Path2D(),
    rings = [];
  const open = new Set(atlasTabs.ids);
  for (const p of a.points) {
    const x = (p.sx = mapX(p.x)),
      y = (p.sy = mapY(p.y));
    if (x < (a.time ? a.timeLeft : -5) || y < -5 || x > a.w + 5 || y > a.h + (a.time ? -22 : 5)) continue;
    const featured = p.featured && !a.time;
    const r = (p.r = featured
      ? Math.min(6, Math.max(2.6, 3.6 * size))
      : mapClamp(
          (0.62 + p.k * 0.77 + (p.j > 0.985 ? 0.63 : 0)) * size,
          sparse ? 3.2 : a.narrow ? 0.58 : 0.65,
          5.6
        ));
    const path =
      p.j > 0.967 && !featured ? light : paths[p.group][sparse || featured ? 2 : Math.floor(p.j * 3)];
    path.moveTo(x + r, y);
    path.arc(x, y, r, 0, atlasTau);
    if (featured || open.has(p.d.id) || saved(p.d.id)) rings.push(p);
    a.visible.push(p);
  }
  for (let i = 0; i < paths.length; i++) {
    const color = atlasData.groups[i].color;
    for (let j = 0; j < 3; j++) {
      ctx.fillStyle = color + ['71', 'b2', 'fa'][j];
      ctx.fill(paths[i][j]);
    }
  }
  ctx.fillStyle = '#fff5ddde';
  ctx.fill(light);
  for (const p of rings) {
    const tab = open.has(p.d.id);
    ctx.beginPath();
    ctx.strokeStyle = tab ? '#fff8e9' : saved(p.d.id) ? '#ffd686' : atlasData.groups[p.group].color + '8a';
    ctx.lineWidth = tab ? 1.65 : 1;
    ctx.arc(p.sx, p.sy, p.r + 3.4, 0, atlasTau);
    ctx.stroke();
  }
  positionMapNames();
  drawMapConnections();
  $('mapScale').textContent = N(Math.round(z * 100)) + '%';
  document.querySelector('[data-atlas="out"]').disabled = z <= 1;
  document.querySelector('[data-atlas="in"]').disabled = z >= 64;
  $('mapMarkers').hidden = true;
  clearTimeout(mapSettle);
  mapSettle = setTimeout(() => {
    if (!atlasOpen) return;
    showMapMarkers();
    updateMapStrip();
  }, 80);
}
function drawMapConnections() {
  const a = atlasMap,
    ctx = $('mapOverlay').getContext('2d');
  ctx.clearRect(0, 0, a.w, a.h);
  const pin = a.index.get(a.hover || active?.id) || a.index.get(a.pin);
  if (!pin || !a.visible.includes(pin)) return;
  const x = pin.sx,
    y = pin.sy;
  for (const id of pin.d.mapPoint[3]) {
    const p = a.index.get(id);
    if (!p) continue;
    ctx.strokeStyle = '#ffebc1b0';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(p.sx, p.sy);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p.sx, p.sy, p.r + 2, 0, atlasTau);
    ctx.stroke();
  }
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#fff3cc';
  ctx.fillStyle = '#101816';
  ctx.beginPath();
  ctx.arc(x, y, 10.5, 0, atlasTau);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff1bb';
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, atlasTau);
  ctx.fill();
}
function showMapMarkers() {
  const a = atlasMap,
    host = $('mapMarkers');
  if (
    $('mapStage').classList.contains('no-labels') ||
    (a.time && a.zoom < 3) ||
    (a.group < 0 && a.zoom <= 2.12 && a.items.length >= 22)
  ) {
    host.replaceChildren();
    return;
  }
  const sparse = a.visible.length <= 24;
  const target = a.index.get(a.pin || active?.id);
  const chosen = new Set([target, ...(target?.d.mapPoint[3] || []).map((id) => a.index.get(id))]);
  if (!a.time) for (const p of a.visible) if (p.featured) chosen.add(p);
  for (const p of a.visible) if (p.d.mapPoint[6] || sparse) chosen.add(p);
  for (const p of a.visible) chosen.add(p);
  const boxes = [],
    tags = [];
  const tight = a.w < 650;
  const limit = sparse ? 24 : Math.min(24, Math.max(4, Math.round((a.w * a.h) / 82000)));
  const w = tight ? 123 : 168,
    h = tight ? 39 : 47;
  for (const p of chosen) {
    if (!p || p.sx < 0 || p.sx > a.w || p.sy < 0 || p.sy > a.h) continue;
    const x = p.sx,
      y = p.sy;
    const left = mapClamp(x - w / 2, 6, a.w - w - 6);
    const top = y + h + 20 < a.h ? y + 14 : y - h - 14;
    const pad = sparse || p === target ? 5 : tight ? 12 : 27;
    if (
      boxes.some(([bx, by]) => Math.abs(left - bx) < w + pad && Math.abs(top - by) < h + pad * 2) ||
      (target &&
        p !== target &&
        Math.abs(target.sx - left - w / 2) < w / 2 + 10 &&
        Math.abs(target.sy - top - h / 2) < h / 2 + 10)
    )
      continue;
    const d = p.d,
      photo = filmPhotos(d.id)[0];
    boxes.push([left, top]);
    tags.push(
      uiButton(
        'data-open="' +
          d.id +
          '" style="left:' +
          left +
          'px;top:' +
          top +
          'px;--hue:' +
          groupFor(d).color +
          ';width:' +
          w +
          'px;height:' +
          h +
          'px"',
        (photo ? atlasImage(photo[0]) : '') +
          '<span><b>' +
          E(d.title) +
          '</b><small>' +
          d.year +
          '</small></span>',
        d.title + ' · ' + d.year,
        'map-marker' + (p === target ? ' pinned' : '')
      )
    );
    if (tags.length >= limit) break;
  }
  host.innerHTML = tags.join('');
  for (const marker of host.children) marker.removeAttribute('title');
  host.hidden = false;
}
function nearestMapPoint(x, y, distance) {
  let nearest,
    best = distance * distance;
  for (const p of atlasMap.visible) {
    const ds = (p.sx - x) ** 2 + (p.sy - y) ** 2;
    if (ds < best) {
      nearest = p;
      best = ds;
    }
  }
  return nearest;
}
function hideAtlasHint() {
  clearTimeout(atlasHintTimer);
  atlasHintToken++;
  $('mapHint').hidden = true;
  $('mapCanvas').classList.remove('on-film');
  if (atlasMap.hover) {
    atlasMap.hover = 0;
    if (atlasOpen) drawMapConnections();
  }
}
function placeMapHint(x, y, gap = 21) {
  const a = atlasMap,
    hint = $('mapHint'),
    width = hint.offsetWidth,
    height = hint.offsetHeight;
  let left = x + gap,
    top = y - 0.36 * height;
  if (left + width > a.w - 8) left = x - width - gap;
  if (active && !$('atlasWindow').hidden) {
    const win = $('atlasWindow').getBoundingClientRect(),
      stage = $('mapStage').getBoundingClientRect();
    if (left + width > win.left - stage.left && left < win.right - stage.left) {
      if (x - width - 21 >= 8) left = x - width - 21;
      else if (x + 21 + width < a.w) left = x + 21;
    }
  }
  hint.style.left = mapClamp(left, 8, a.w - width - 8) + 'px';
  hint.style.top = mapClamp(top, 8, a.h - height - 8) + 'px';
}
function showGroupHint(i, x, y) {
  const g = atlasData.groups[i],
    a = atlasMap;
  const chosen = g.featured.map((id) => a.index.get(id)?.d).filter(Boolean);
  const top = chosen.length ? chosen : a.items.filter((d) => d.mapPoint[0] === i).slice(0, 3);
  const hint = $('mapHint');
  hint.style.setProperty('--hue', g.color);
  hint.classList.remove('long-preview');
  hint.innerHTML =
    '<div class="hint-photo artwork">' +
    atlasImage(g.art, 'Иллюстрация раздела', false) +
    '<small>Afterlight · ' +
    mapNumber(i) +
    '</small></div><div class="hint-details"><small>' +
    E(g.name) +
    ' · ' +
    N(a.totals[i]) +
    ' ' +
    num(a.totals[i], 'фильм', 'фильма', 'фильмов') +
    '</small>' +
    '<strong>' +
    E(g.title) +
    '</strong><div class="hint-titles">' +
    top.map((d) => '<div>' + d.year + '　' + E(d.title) + '</div>').join('') +
    '</div><span>Нажмите, чтобы приблизить раздел</span></div>';
  hint.hidden = false;
  const button = a.names[i]?.getBoundingClientRect(),
    stage = $('mapStage').getBoundingClientRect();
  if (button) placeMapHint(button.x + button.width / 2 - stage.x, y, button.width / 2 + 7);
  else placeMapHint(x, y);
}
function showFilmHint(p, x, y) {
  const d = p.d,
    profile = movie(d.id),
    g = groupFor(d),
    photo = filmPhotos(d.id)[0];
  const hint = $('mapHint');
  const badges = [
    saved(d.id) ? 'В избранном' : '',
    profile.watched ? 'Просмотрено' : '',
    profile.rating ? '★ ' + profile.rating + '/10' : '',
  ].filter(Boolean);
  const facts = [
    join(d.genres, ' · ') || d.kind,
    d.duration && N(d.duration) + ' мин',
    join(d.studios),
  ].filter(Boolean);
  const nearby = d.mapPoint[3].map((id) => byId.get(id)).filter((r) => r && withinCatalogue(r));
  const lines = V('mapPlotLines');
  hint.classList.toggle('long-preview', !!d.hasPlot && (lines === 'max' || +lines > 4));
  hint.style.setProperty('--hue', g.color);
  hint.innerHTML =
    (photo
      ? '<div class="hint-photo">' +
        atlasImage(photo[0], '', false) +
        '<small>' +
        E(photoCredit(photo[1])) +
        '</small></div>'
      : '') +
    '<div class="hint-details"><small>' +
    E(g.name) +
    ' · ' +
    d.year +
    '</small><strong>' +
    E(d.title) +
    '</strong><div class="hint-facts">' +
    E(facts.join(' · ')) +
    '</div>' +
    (d.dir ? '<div>Реж. ' + E(d.dir) + '</div>' : '') +
    (d.actors?.length
      ? '<div class="hint-cast">В ролях · ' + E(d.actors.slice(0, 3).join(', ')) + '</div>'
      : '') +
    (lines === '0' ? '' : '<p id="hintPlot" hidden></p>') +
    (badges.length ? '<small>' + badges.join(' · ') + '</small>' : '') +
    (nearby.length ? '<span>Рядом · ' + E(nearby.map((r) => r.title).join(' · ')) + '</span>' : '') +
    '</div>';
  hint.hidden = false;
  placeMapHint(x, y);
  if (lines === '0') return;
  // A short dwell avoids loading a record block for every point the mouse
  // crosses. A late response can never overwrite a more recent preview.
  const token = atlasHintToken;
  atlasHintTimer = setTimeout(async () => {
    try {
      const r = corrected(await full(d));
      if (token !== atlasHintToken || !atlasOpen) return;
      const text = r.synopsis || r.announcement || r.intro || r.slogan;
      if (text) {
        const summary = $('hintPlot');
        summary.textContent = text;
        summary.hidden = false;
        // Start with one line. The photo, credits and related titles vary in
        // height, so only give the synopsis the space left inside the map.
        const lineHeight = summary.getBoundingClientRect().height;
        if (!lineHeight || hint.scrollHeight > hint.clientHeight) {
          summary.hidden = true;
          return;
        }
        const spare = atlasMap.h - 16 - hint.getBoundingClientRect().height;
        const capacity = 1 + Math.floor(spare / lineHeight);
        summary.style.webkitLineClamp = lines === 'max' ? capacity : Math.min(+lines, capacity);
        placeMapHint(x, y);
      }
    } catch {
      /* Keep the indexed credits visible offline. */
    }
  }, 130);
}

function bindMapCanvas() {
  const a = atlasMap,
    stage = $('mapStage'),
    canvas = $('mapCanvas');
  a.groupSizes = atlasData.groups.map(() => 0);
  for (const p of Object.values(atlasData.points)) a.groupSizes[p[0]]++;
  if (window.ResizeObserver) new ResizeObserver(renderMapLayout).observe(stage);
  else window.addEventListener('resize', renderMapLayout);
  const pointers = new Map();
  let moved = false,
    hoverKey = '',
    down = null,
    suppressClick = false;
  function coords(e) {
    const rect = stage.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  function clear() {
    hoverKey = '';
    hideAtlasHint();
  }
  function hover(e) {
    if (e.pointerType === 'touch' || !atlasOpen || e.buttons) return;
    const { x, y } = coords(e);
    const group = e.target.closest('.map-name');
    const marker = e.target.closest('.map-marker');
    const p = marker
      ? a.index.get(+marker.dataset.open)
      : e.target === canvas
        ? nearestMapPoint(x, y, 10)
        : null;
    const key = group ? 'g' + group.dataset.group : p ? String(p.d.id) : '';
    if (key === hoverKey && (!key || a.hover || !$('mapHint').hidden)) return;
    clear();
    if (!key) return;
    hoverKey = key;
    if (p) {
      canvas.classList.add('on-film');
      a.hover = p.d.id;
      drawMapConnections();
    }
    atlasHintTimer = setTimeout(
      () => {
        if (group) showGroupHint(+group.dataset.group, x, y);
        else if (p) showFilmHint(p, x, y);
      },
      group ? 140 : 85
    );
  }
  stage.addEventListener('pointerleave', clear);
  stage.addEventListener('focusin', (e) => {
    if (!e.target.matches('.map-name:focus-visible,.map-marker:focus-visible')) return;
    const rect = e.target.getBoundingClientRect(),
      stageRect = stage.getBoundingClientRect();
    const x = rect.x + rect.width / 2 - stageRect.x,
      y = rect.y + rect.height / 2 - stageRect.y;
    clear();
    if (e.target.classList.contains('map-name')) showGroupHint(+e.target.dataset.group, x, y);
    else {
      const p = a.index.get(+e.target.dataset.open);
      if (p) {
        a.hover = p.d.id;
        drawMapConnections();
        showFilmHint(p, x, y);
      }
    }
  });
  stage.addEventListener('focusout', clear);
  stage.addEventListener(
    'wheel',
    (e) => {
      if (!e.deltaY) return;
      e.preventDefault();
      clear();
      const { x, y } = coords(e);
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? a.h : 1);
      zoomMap(Math.exp(mapClamp(-delta * (e.ctrlKey ? 0.009 : 0.0026), -1.0, 1.0)), x, y);
    },
    { passive: false }
  );
  stage.addEventListener('pointerdown', (e) => {
    if (e.button > 1 || e.target.closest('#mapEmpty')) return;
    clear();
    const pos = coords(e);
    if (!pointers.size) {
      down = pos;
      suppressClick = moved = false;
    } else moved = true;
    pointers.set(e.pointerId, pos);
    if (e.target === canvas || e.pointerType === 'touch') e.target.setPointerCapture(e.pointerId);
    if (e.target === canvas) canvas.focus({ preventScroll: true });
  });
  stage.addEventListener('pointermove', (e) => {
    const old = pointers.get(e.pointerId);
    if (!old) return hover(e);
    const pos = coords(e);
    if (!moved && Math.hypot(pos.x - down.x, pos.y - down.y) < 5) return;
    if (!moved) {
      moved = true;
      stage.setPointerCapture(e.pointerId);
    }
    pointers.set(e.pointerId, pos);
    stage.classList.add('panning');
    if (pointers.size === 2) {
      const peer = [...pointers].find(([id]) => id !== e.pointerId)[1];
      const ratio =
        Math.hypot(pos.x - peer.x, pos.y - peer.y) / Math.max(1, Math.hypot(old.x - peer.x, old.y - peer.y));
      // The other finger is the instantaneous anchor. Successive moves
      // account for both scale and translation of the gesture.
      zoomMap(ratio, peer.x, peer.y);
    } else if (pointers.size === 1) panMap(pos.x - old.x, pos.y - old.y);
  });
  function end(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (moved) suppressClick = true;
    if (!pointers.size) stage.classList.remove('panning');
    if (moved || e.type !== 'pointerup' || e.target !== canvas) return;
    const { x, y } = coords(e);
    const p = nearestMapPoint(x, y, e.pointerType === 'touch' ? 19 : 10);
    if (p) openAtlasFilm(p.d.id, e);
  }
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('lostpointercapture', (e) => {
    if (e.relatedTarget && stage.contains(e.relatedTarget)) return;
    if (e.target === stage || !e.buttons) end(e);
  });
  stage.addEventListener(
    'click',
    (e) => {
      if (suppressClick && e.detail) {
        e.preventDefault();
        e.stopPropagation();
        suppressClick = false;
      }
    },
    true
  );
  canvas.addEventListener('dblclick', (e) => {
    const { x, y } = coords(e);
    if (!nearestMapPoint(x, y, 10)) zoomMap(2, x, y);
  });
}
