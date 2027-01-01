'use strict';

// A single atlas indexes the table, the canvas and the film reader. Numeric
// thumbnail keys belong to the portable HTML, including the valid key 0.
const atlasData = unpack($('atlas-data').textContent);
const picturePages = new Map(),
  connectionRequests = new Map();
async function readerRecord(d) {
  const files = atlasData.connectionFiles;
  if (!files || !d.mapPoint) return full(d);
  const group = d.mapPoint[0];
  if (!connectionRequests.has(group)) {
    const facts = asset(files[group])
      .then((data) => {
        atlasData.connections ||= {};
        Object.assign(atlasData.connections, data);
      })
      .catch(() => {
        // Still show the film if the optional explanations are unavailable.
        connectionRequests.delete(group);
      });
    connectionRequests.set(group, facts);
  }
  const [r] = await Promise.all([full(d), connectionRequests.get(group)]);
  return r;
}
const filmPhotos = (id) => atlasData.photos[id] || [];
const photoCredit = (s) =>
  ({
    Wikipedia: 'Википедия',
    Kinopoisk: 'Кинопоиск',
    Gosfilmofond: 'Госфильмофонд',
    Mosfilm: 'Мосфильм',
    'Armenian Museum': 'Армянский музей Москвы',
  })[s] || s;
function pictureSrc(key) {
  if (typeof key === 'string') return 'pictures/' + key + '.webp';
  const page = Math.floor(key / atlasData.pageSize);
  if (!picturePages.has(page)) {
    if (picturePages.size >= 5) picturePages.delete(picturePages.keys().next().value);
    picturePages.set(page, $('thumb-' + page).textContent.split(','));
  }
  return 'data:image/webp;base64,' + picturePages.get(page)[key % atlasData.pageSize];
}
function atlasImage(key, alt = '', lazy = true) {
  return (
    '<img data-picture alt="' +
    E(alt) +
    '" decoding="async"' +
    (lazy ? ' loading="lazy"' : '') +
    ' draggable="false" src="' +
    pictureSrc(key) +
    '">'
  );
}
// Previously viewed images and section artwork are cached by the service worker.
// An unavailable thumbnail never prevents browsing the text offline.
document.addEventListener(
  'error',
  (e) => {
    if (e.target.matches?.('img[data-picture]')) {
      e.target.hidden = true;
      e.target.parentNode?.classList.add('unavailable-picture');
    }
  },
  true
);
window.addEventListener('online', () => {
  for (const image of $$('img[data-picture][hidden]')) {
    image.parentNode.classList.remove('unavailable-picture');
    image.hidden = false;
    image.src = image.src;
  }
});
function gallery(d, index = 0, large = false) {
  const photos = filmPhotos(d.id);
  if (!photos.length) return '';
  const count = photos.length,
    i = (index + count) % count;
  const [key, source, page, original, credit, note] = photos[i];
  const kind = i < d.mapPoint[7] ? 'Кадр' : 'Иллюстрация';
  const image = atlasImage(key, kind + ' · ' + d.title + ', ' + d.year, false);
  const step = (delta) =>
    count > 1
      ? uiButton(
          'data-photo-step="' + delta + '"',
          icon(delta < 0 ? 'left' : 'right'),
          delta < 0 ? 'Предыдущее изображение' : 'Следующее изображение',
          'photo-step'
        )
      : '';
  const thumbs =
    count < 2
      ? ''
      : '<div class="photo-strip">' +
        photos
          .map(([k, name], n) =>
            uiButton(
              'data-photo="' + n + '" aria-pressed="' + (n === i) + '"',
              atlasImage(k),
              n + 1 + ' · ' + photoCredit(name),
              'photo-thumb'
            )
          )
          .join('') +
        '</div>';
  const links = [
    A(page, E(photoCredit(source)) + ' ↗'),
    A(credit, 'Сведения о файле ↗'),
    A(original, 'Оригинал ↗'),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    '<figure class="gallery" data-index="' +
    i +
    '"><div class="photo-stage">' +
    step(-1) +
    (large
      ? '<div class="photo-frame">' + image + '</div>'
      : uiButton('data-enlarge', image + icon('expand'), 'Рассмотреть изображение', 'photo-frame')) +
    step(1) +
    '</div>' +
    thumbs +
    '<figcaption>' +
    kind +
    (count > 1 ? ' ' + (i + 1) + ' из ' + count : '') +
    ' · ' +
    links +
    (note ? '<div>' + E(note) + '</div>' : '') +
    '</figcaption></figure>'
  );
}
function setPicture(index, focus = '') {
  if (!active || !filmPhotos(active.id).length) return;
  const expanded = dialogType === 'picture';
  const small = document.querySelector('#sheet .gallery');
  if (small) small.outerHTML = gallery(active, index);
  const host = expanded ? $('dialogBody') : $('sheet');
  if (expanded) host.innerHTML = gallery(active, index, true);
  if (focus) host.querySelector(focus)?.focus({ preventScroll: true });
  const chosen = host.querySelector('.photo-thumb[aria-pressed=true]');
  if (chosen)
    chosen.parentNode.scrollLeft =
      chosen.offsetLeft - (chosen.parentNode.clientWidth - chosen.clientWidth) / 2;
}
function photoClick(b) {
  const index = +b.closest('.gallery').dataset.index;
  const d = b.dataset;
  if ('enlarge' in d) {
    openDialog('picture', active.title + ' · ' + active.year, gallery(active, index, true), { wide: true });
  } else if (d.photoStep) setPicture(index + Number(d.photoStep), '[data-photo-step="' + d.photoStep + '"]');
  else if ('photo' in d) setPicture(+d.photo, '[data-photo="' + d.photo + '"]');
}
function commonCredits(d, other) {
  const roles = {
    directors: 'Режиссёр',
    writers: 'Сценарий',
    composers: 'Музыка',
    camera: 'Оператор',
    actors: 'В ролях',
    studios: 'Студия',
    genres: 'Жанр',
  };
  for (const k of Object.keys(roles)) {
    const common = d[k]?.find((v) => other[k]?.includes(v));
    if (common) return roles[k] + ' · ' + common;
  }
  return other.kind;
}
function nearby(d) {
  if (!d.mapPoint) return '';
  const [group, , , near, also, secondary] = d.mapPoint;
  const reasons = atlasData.connections?.[d.id] || {};
  const names = [group, ...secondary].map((index) => atlasData.groups[index]);
  const why = names.map((g) => row(g.name, (reasons[g.key] || []).map(E).join('<br>'))).join('');
  const visible = (list) => list.map((id) => byId.get(id)).filter((r) => r && withinCatalogue(r));
  const cards = (films) =>
    films
      .map((other) => {
        const photo = filmPhotos(other.id)[0];
        const shared = reasons[other.id]?.map(E).join('<br>') || E(commonCredits(d, other));
        return uiButton(
          'data-open="' + other.id + '"',
          '<span class="near-art">' +
            (photo ? atlasImage(photo[0]) : icon('map')) +
            '</span><span><b>' +
            E(other.title) +
            '</b><small>' +
            other.year +
            ' · ' +
            shared +
            '</small></span>' +
            icon('right'),
          '',
          'near-film'
        );
      })
      .join('');
  const place = atlasData.groups[group];
  return section(
    'Рядом на карте',
    '<div class="inline map-links">' +
      uiButton(
        'data-atlas="locate" data-id="' + d.id + '"',
        icon('map') + E(place.name),
        'Показать на карте'
      ) +
      secondary
        .map((index) =>
          uiButton(
            'data-atlas="group" data-group="' + index + '"',
            E(atlasData.groups[index].name),
            'Перейти в раздел',
            'link'
          )
        )
        .join('') +
      '</div>' +
      more('Как выбраны разделы', why) +
      cards(visible(near)) +
      more('Ещё похожие фильмы', cards(visible(also.filter((id) => !near.includes(id)))))
  );
}
