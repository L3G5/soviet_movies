'use strict';

const FilmSearch = (() => {
  const lower = (x) =>
    String(x ?? '')
      .toLowerCase()
      .replace(/ё/g, 'е');
  const words = (x) =>
    lower(x)
      .replace(/[^\p{Letter}\p{Number}]+/gu, ' ')
      .trim();
  const keyboard = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";
  const russian = 'йцукенгшщзхъфывапролджэячсмитьбю';
  const latin = {
    shch: 'щ',
    sch: 'щ',
    zh: 'ж',
    kh: 'х',
    ts: 'ц',
    ch: 'ч',
    sh: 'ш',
    yu: 'ю',
    ju: 'ю',
    ya: 'я',
    ja: 'я',
    yo: 'е',
    ye: 'е',
    iy: 'ий',
    ia: 'ия',
    a: 'а',
    b: 'б',
    v: 'в',
    g: 'г',
    d: 'д',
    e: 'е',
    z: 'з',
    i: 'и',
    j: 'й',
    k: 'к',
    l: 'л',
    m: 'м',
    n: 'н',
    o: 'о',
    p: 'п',
    r: 'р',
    s: 'с',
    t: 'т',
    u: 'у',
    f: 'ф',
    h: 'х',
    c: 'к',
    y: 'ы',
    w: 'в',
    x: 'кс',
  };
  const trans = new RegExp(Object.keys(latin).join('|'), 'g');
  function variants(s, exact) {
    const list = [words(s)];
    if (!exact && s.length >= 3 && /[a-z]/i.test(s)) {
      const text = s.toLowerCase();
      const alt = words([...text].map((c) => russian[keyboard.indexOf(c)] || c).join(''));
      const translit = words(text.replace(trans, (part) => latin[part]));
      list.push(alt, translit, translit.replace(/ы$/, 'й').replace(/кии$/, 'кий'));
    }
    return [...new Set(list.filter(Boolean))];
  }
  function stem(word) {
    if (!/^[а-я]{5,}$/.test(word)) return '';
    const root = word.replace(
      /(иями|ями|ами|ого|ему|ому|его|ыми|ими|иях|ах|ях|ий|ый|ой|ая|яя|ых|их|ую|юю|ые|ие|ом|ем|ов|ев|ам|ям|ью|ия|и|ы|а|у|я|е|о|ю|ь)$/,
      ''
    );
    return root.length >= 4 ? root : '';
  }
  function near(a, b) {
    if (Math.abs(a.length - b.length) > 1 || a.length < 4 || b.length < 4) return false;
    let i = 0,
      j = 0,
      m = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) {
        i++;
        j++;
        continue;
      }
      if (++m > 1) return false;
      if (a.length > b.length) i++;
      else if (a.length < b.length) j++;
      else if (a[i] === b[j + 1] && b[j] === a[i + 1]) {
        i += 2;
        j += 2;
      } else {
        i++;
        j++;
      }
    }
    return m + a.length - i + b.length - j <= 1;
  }
  function compile(input, fuzzy = false) {
    const terms = [];
    for (const raw of input.match(/"[^"]+"|«[^»]+»|\S+/gu) || []) {
      const exact = /^["«].+["»]$/u.test(raw);
      const alternatives = variants(raw, exact);
      if (alternatives.length)
        terms.push({ alternatives, exact, root: fuzzy && !exact ? stem(alternatives[0]) : '' });
    }
    return {
      terms,
      full: words(input),
      fuzzy,
      highlight: [...new Set(terms.flatMap((t) => t.alternatives))].sort((a, b) => b.length - a.length),
    };
  }
  function contains(text, term) {
    if (!text) return 0;
    for (let a = 0; a < term.alternatives.length; a++) {
      const needle = term.alternatives[a];
      let pos = text.indexOf(needle);
      while (pos >= 0) {
        const boundary = !pos || text[pos - 1] === ' ';
        const end = pos + needle.length === text.length || text[pos + needle.length] === ' ';
        if (term.exact || needle.length === 1) {
          if (boundary && end) return 5 - a * 0.1;
        } else if (boundary) return (end ? 5 : 4) - a * 0.1;
        else if (needle.length >= 3) return 2 - a * 0.1;
        pos = text.indexOf(needle, pos + 1);
      }
      if (term.root && text.includes(term.root) && text.split(' ').some((w) => stem(w) === term.root))
        return 1.5;
    }
    return 0;
  }
  const weights = {
    title: 55,
    director: 30,
    cast: 22,
    writer: 20,
    composer: 19,
    studio: 17,
    book: 16,
    team: 14,
    other: 10,
    plot: 4,
    personal: 3,
  };
  const keys = Object.keys(weights);
  function rank(d, q, field) {
    if (!q.terms.length) return 0;
    const hay = d.search,
      fields = field === 'all' ? keys : [field];
    let total = 0;
    for (const term of q.terms) {
      let score = 0;
      for (const key of fields) {
        const hit = contains(hay[key], term);
        if (hit) {
          score = weights[key] + 3 * hit;
          break;
        }
      }
      if (!score && q.fuzzy && !term.exact && term.alternatives[0].length >= 4) {
        const needle = term.alternatives[0];
        for (const k of field === 'all' ? ['title', 'director', 'cast'] : [field]) {
          if (!hay[k] || k === 'plot') continue;
          if (hay[k].split(' ').some((w) => near(w, needle))) {
            score = 2;
            break;
          }
        }
      }
      if (!score) return -1;
      total += score;
    }
    if (field === 'all' || field === 'title') {
      const t = q.full;
      if (d.t === t) total += 1000;
      else if (d.t.startsWith(t)) total += 400;
      else if (d.t.includes(' ' + t)) total += 250;
      else if (d.t.includes(t)) total += 160;
      else if (q.terms.every((term) => contains(d.t, term))) total += 120;
    }
    return total;
  }
  return { lower, words, compile, rank, near, stem };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = FilmSearch;
