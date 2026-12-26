(function () {
  'use strict';
  document.documentElement.classList.add('js');

  // Mobile menu
  var toggle = document.querySelector('[data-nav-toggle]');
  var nav = document.getElementById('site-nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  // Stop double-submits (a slow phone connection + two taps = two posts)
  function resetForms() {
    document.querySelectorAll('form[data-once]').forEach(function (f) {
      f.removeAttribute('data-submitting');
      var b = f.querySelector('button[type="submit"]');
      if (b) { b.disabled = false; b.classList.remove('is-loading'); }
    });
  }
  document.querySelectorAll('form[data-once]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      if (f.getAttribute('data-submitting') === '1') { e.preventDefault(); return; }
      f.setAttribute('data-submitting', '1');
      var b = f.querySelector('button[type="submit"]');
      if (b) { b.classList.add('is-loading'); setTimeout(function () { b.disabled = true; }, 0); }
    });
  });
  window.addEventListener('pageshow', function (e) { if (e.persisted) resetForms(); });

  // Bangla digits -> English digits in phone/salary boxes (the server also accepts both)
  var BN = '০১২৩৪৫৬৭৮৯';
  document.querySelectorAll('input[data-digits]').forEach(function (input) {
    input.addEventListener('input', function () {
      var v = input.value.replace(/[০-৯]/g, function (d) { return String(BN.indexOf(d)); });
      if (v !== input.value) input.value = v;
    });
  });

  // Mobile numbers: spaces, dashes and "+" can be typed and are NOT counted; only the digits count (11, or 13 with +88).
  function phoneLimit(v) { return /^\s*\+?\s*88/.test(v) ? 13 : 11; }
  function phoneDigits(v) { return v.replace(/\D/g, ''); }
  function phoneNote(input, show) {
    var next = input.nextElementSibling;
    var note = next && next.classList && next.classList.contains('phone-short') ? next : null;
    if (!show) { if (note) note.remove(); input.removeAttribute('aria-invalid'); return; }
    if (!note) { note = document.createElement('p'); note.className = 'field-error phone-short'; note.setAttribute('role', 'alert'); input.parentNode.insertBefore(note, input.nextSibling); }
    note.textContent = input.getAttribute('data-short-msg') || '';
    input.setAttribute('aria-invalid', 'true');
  }
  function phoneIsShort(input) { var n = phoneDigits(input.value).length; return n > 0 && n < phoneLimit(input.value); }
  document.querySelectorAll('input[data-phone]').forEach(function (input) {
    input.addEventListener('input', function () {
      var v = input.value.replace(/[০-৯]/g, function (d) { return String(BN.indexOf(d)); }).replace(/[^0-9+\-\s()]/g, '');
      var limit = phoneLimit(v), count = 0, out = '';
      for (var i = 0; i < v.length; i++) {            // keep everything, but drop the digits after the limit
        if (/\d/.test(v[i])) { if (count >= limit) continue; count++; }
        out += v[i];
      }
      if (out !== input.value) input.value = out;
      if (!phoneIsShort(input)) phoneNote(input, false);
    });
    input.addEventListener('blur', function () { phoneNote(input, phoneIsShort(input)); });
  });
  document.addEventListener('submit', function (e) { // a short number stops the form before it is sent
    var bad = e.target.querySelector ? Array.prototype.find.call(e.target.querySelectorAll('input[data-phone]'), phoneIsShort) : null;
    if (!bad) return;
    e.preventDefault(); e.stopImmediatePropagation();
    phoneNote(bad, true); bad.focus();
  }, true);

  // SSC / HSC result: only numbers from 1.00 to 5.00 can be typed (Bangla digits are turned into English digits)
  document.querySelectorAll('input[data-gpa]').forEach(function (input) {
    var last = '';
    input.addEventListener('input', function () {
      var v = input.value.replace(/[০-৯]/g, function (d) { return String(BN.indexOf(d)); }).replace(/,/g, '.').replace(/[^0-9.]/g, '');
      var dot = v.indexOf('.');
      if (dot !== -1) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, '');
      var ok = /^([1-5](\.\d{0,2})?)?$/.test(v) && (v === '' || parseFloat(v) <= 5);
      if (!ok) v = last;                    // a wrong key press is simply not accepted
      input.value = v; last = v;
    });
    input.addEventListener('blur', function () {
      if (!input.value) return;
      var n = parseFloat(input.value);
      if (isNaN(n)) { input.value = ''; return; }
      input.value = Math.min(5, Math.max(1, n)).toFixed(2); // 0.5 becomes 1.00, 5 becomes 5.00
      last = input.value;
    });
  });

  // Confirm before dangerous actions (delete)
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-confirm]') : null;
    if (el && !window.confirm(el.getAttribute('data-confirm'))) e.preventDefault();
  });

  // Admin WhatsApp menus: keep one open at a time, close after choosing an option or tapping elsewhere
  document.addEventListener('click', function (e) {
    var target = e.target;
    var option = target.closest ? target.closest('.wa-option') : null;
    var current = target.closest ? target.closest('.wa-menu') : null;
    document.querySelectorAll('details.wa-menu[open]').forEach(function (d) {
      if (d === current && !option) return;
      if (d === current && option) { setTimeout(function () { d.removeAttribute('open'); }, 150); return; }
      d.removeAttribute('open');
    });
  });

  // Admin: "Copy message" buttons (the text to copy is in the box named by data-copy)
  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-copy]') : null;
    if (!btn) return;
    var box = document.getElementById(btn.getAttribute('data-copy'));
    if (!box) return;
    var done = function () { var old = btn.textContent; btn.textContent = '✔ Copied'; setTimeout(function () { btn.textContent = old; }, 1800); };
    box.focus(); box.select();
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(box.value).then(done, function () { document.execCommand('copy'); done(); });
    else { document.execCommand('copy'); done(); }
  });

  // Character counter for long text boxes
  document.querySelectorAll('textarea[data-counter]').forEach(function (ta) {
    var max = ta.getAttribute('maxlength');
    if (!max) return;
    var out = document.createElement('p');
    out.className = 'hint counter';
    ta.parentNode.appendChild(out);
    var update = function () { out.textContent = ta.value.length + ' / ' + max; };
    ta.addEventListener('input', update);
    update();
  });
})();
