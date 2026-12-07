/*
 * "Type OR pick" boxes: institutions (school / madrasah / college / university), area and department.
 *  - click the box: the whole list opens
 *  - type (Bangla OR English, any part of the name, any word order): only the matching names stay
 *  - pick a name, or just keep what you typed (names that are not in the list are fine)
 * The box says what it lists with data-pick="inst:u" | "inst:s" | "inst:h" | "inst:a" | "area" | "dept".
 * No inline code is used, so it works with the site's Content-Security-Policy.
 */
(function (root) {
  'use strict';

  // ---------- matching (pure functions, also used by the tests) ----------
  function norm(text) {
    return String(text == null ? '' : text)
      .normalize('NFC')
      .replace(/[\u200c\u200d]/g, '')       // invisible joiners in Bangla
      .replace(/\u09C0/g, '\u09BF').replace(/\u09C2/g, '\u09C1')   // ী -> ি , ূ -> ু  (long / short vowel signs)
      .replace(/\u0988/g, '\u0987').replace(/\u098A/g, '\u0989')   // ঈ -> ই , ঊ -> উ
      .replace(/[\u09B6\u09B7]/g, '\u09B8').replace(/\u09A3/g, '\u09A8')  // শ ষ -> স , ণ -> ন
      .replace(/\u09DF/g, '\u09AF').replace(/\u09AF\u09BC/g, '\u09AF')    // য় -> য
      .toLowerCase()
      .replace(/[\u2019'`]/g, '')           // Cox's -> coxs
      .replace(/[".,()\-\/&]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function prepare(list) {
    return (list || []).map(function (x, i) {
      return { i: i, type: x.t || x.type, k: x.k || '', v: x.v || '', g: x.g || null, en: x.en || '', bn: x.bn || '', nEn: norm(x.en), nBn: norm(x.bn), key: norm((x.en || '') + ' ' + (x.bn || '') + ' ' + (x.v || '')) };
    });
  }

  /** Names that contain every word typed (Bangla or English). Best matches first. */
  function search(items, query) {
    var q = norm(query);
    if (!q) return items.slice();
    var tokens = q.split(' ');
    var hits = [];
    items.forEach(function (it) {
      for (var k = 0; k < tokens.length; k++) if (it.key.indexOf(tokens[k]) === -1) return;
      var score = 2;
      if (it.nEn.indexOf(q) === 0 || it.nBn.indexOf(q) === 0) score = 0;                      // starts with what you typed
      else if (tokens.every(function (t) { return (' ' + it.key).indexOf(' ' + t) !== -1; })) score = 1; // every word starts a word
      hits.push({ it: it, score: score });
    });
    hits.sort(function (a, b) { return a.score - b.score || a.it.i - b.it.i; });
    return hits.map(function (h) { return h.it; });
  }

  root.InstSearch = { norm: norm, prepare: prepare, search: search };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.InstSearch;
  if (typeof document === 'undefined') return;

  // ---------- the box on the page ----------
  var TAGS = {
    en: { kindergarten: 'Kindergarten', primary: 'Primary', school: 'School', madrasah: 'Madrasah', college: 'College', higher: 'University' },
    bn: { kindergarten: 'কিন্ডারগার্টেন', primary: 'প্রাথমিক', school: 'স্কুল', madrasah: 'মাদ্রাসা', college: 'কলেজ', higher: 'বিশ্ববিদ্যালয়' },
  };
  var NOTE = {
    en: 'No match in the list. What you typed will be saved as it is.',
    bn: 'তালিকায় মিল নেই। আপনি যা লিখেছেন সেটাই সংরক্ষিত হবে।',
  };

  function loadStyles() {
    var me = document.querySelector('script[src*="institution-search.js"]');
    var version = me && me.getAttribute('src').indexOf('?') > -1 ? me.getAttribute('src').split('?')[1] : '';
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/institution-search.css' + (version ? '?' + version : '');
    document.head.appendChild(link);
  }

  function highlight(el, text, rawQuery) {
    var words = String(rawQuery || '').toLowerCase().split(/\s+/).filter(Boolean);
    var low = text.toLowerCase();
    var marks = [];
    words.forEach(function (w) {
      var at = low.indexOf(w);
      while (at !== -1) { marks.push([at, at + w.length]); at = low.indexOf(w, at + w.length); }
    });
    if (!marks.length) { el.textContent = text; return; }
    marks.sort(function (a, b) { return a[0] - b[0]; });
    var merged = [marks[0].slice()];
    marks.slice(1).forEach(function (m) {
      var last = merged[merged.length - 1];
      if (m[0] <= last[1]) last[1] = Math.max(last[1], m[1]); else merged.push(m.slice());
    });
    var pos = 0;
    merged.forEach(function (m) {
      if (m[0] > pos) el.appendChild(document.createTextNode(text.slice(pos, m[0])));
      var mark = document.createElement('mark');
      mark.textContent = text.slice(m[0], m[1]);
      el.appendChild(mark);
      pos = m[1];
    });
    if (pos < text.length) el.appendChild(document.createTextNode(text.slice(pos)));
  }

  function attach(input, lists, uid) {
    var lang = input.getAttribute('data-lang') === 'en' ? 'en' : 'bn';
    var pick = (input.getAttribute('data-pick') || 'inst:a').split(':');
    var items = lists[pick[0]] || [];
    if (pick[0] === 'inst' && pick[1]) items = items.filter(function (x) { return x.k.indexOf(pick[1]) !== -1; });
    var other = lang === 'en' ? 'bn' : 'en';

    var box = document.createElement('div');
    box.className = 'inst-box';
    input.parentNode.insertBefore(box, input);
    box.appendChild(input);

    var list = document.createElement('ul');
    list.className = 'inst-list';
    list.id = 'inst-list-' + uid;
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    box.appendChild(list);

    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('aria-expanded', 'false');

    var rows = [];
    var active = -1;

    function setActive(n, scroll) {
      if (active > -1 && rows[active]) { rows[active].classList.remove('is-active'); rows[active].setAttribute('aria-selected', 'false'); }
      active = n;
      if (active > -1 && rows[active]) {
        rows[active].classList.add('is-active');
        rows[active].setAttribute('aria-selected', 'true');
        if (scroll) rows[active].scrollIntoView({ block: 'nearest' });
      }
    }
    function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); setActive(-1); }
    function choose(text) { input.value = text; close(); input.dispatchEvent(new Event('change', { bubbles: true })); }

    function open() {
      var q = input.value;
      var hits = search(items, q);
      list.textContent = '';
      rows = [];
      active = -1;
      if (!hits.length) {
        if (!norm(q)) { close(); return; }
        var note = document.createElement('li');
        note.className = 'inst-empty';
        note.textContent = NOTE[lang];
        note.addEventListener('click', close);   // tap the note to hide the list and continue
        list.appendChild(note);
      }
      hits.forEach(function (it) {
        var main = it[lang] || it[other];
        var alt = it[lang] && it[other] ? it[other] : '';
        var li = document.createElement('li');
        li.className = 'inst-item';
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', 'false');
        var name = document.createElement('span');
        name.className = 'inst-name';
        var m = document.createElement('span');
        m.className = 'inst-main';
        highlight(m, main, q);
        name.appendChild(m);
        if (alt) { var a = document.createElement('span'); a.className = 'inst-alt'; highlight(a, alt, q); name.appendChild(a); }
        li.appendChild(name);
        var tag = document.createElement('span');
        tag.className = 'inst-tag';
        tag.textContent = it.g ? it.g[lang === 'en' ? 0 : 1] : (TAGS[lang][it.type] || '');
        li.appendChild(tag);
        li.addEventListener('click', function () { choose(it.v || main); });
        list.appendChild(li);
        rows.push(li);
      });
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      list.scrollTop = 0;
    }

    list.addEventListener('mousedown', function (e) { e.preventDefault(); }); // keep the cursor in the box
    // The list opens when the box is tapped / clicked or when the visitor types. Moving in with the Tab or
    // "Next" key does not pop a list over the next fields (the arrow keys open it).
    var pointer = false;
    input.addEventListener('mousedown', function () { pointer = true; });
    input.addEventListener('touchstart', function () { pointer = true; }, { passive: true });
    input.addEventListener('focus', function () { if (pointer) open(); });
    input.addEventListener('click', function () { if (list.hidden) open(); });
    input.addEventListener('input', open);
    input.addEventListener('blur', function () { pointer = false; close(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { close(); return; }
      if (e.key === 'Tab') { close(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (list.hidden) open();
        if (!rows.length) return;
        e.preventDefault();
        var next = e.key === 'ArrowDown' ? active + 1 : active - 1;
        if (next >= rows.length) next = 0;
        if (next < 0) next = rows.length - 1;
        setActive(next, true);
        return;
      }
      if (e.key === 'Enter' && !list.hidden && active > -1 && rows[active]) {
        e.preventDefault();               // choose the highlighted name instead of sending the form
        rows[active].click();
      }
    });
  }

  function init() {
    var inputs = document.querySelectorAll('input[data-pick]');
    if (!inputs.length) return;
    var lists = {};
    try {
      var node = document.getElementById('pick-data');
      var raw = JSON.parse((node && node.textContent) || '{}');
      Object.keys(raw).forEach(function (name) { lists[name] = prepare(raw[name]); });
    } catch (e) { lists = {}; }             // no lists: the boxes stay normal text boxes
    loadStyles();
    Array.prototype.forEach.call(inputs, function (input, n) { attach(input, lists, n + 1); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
