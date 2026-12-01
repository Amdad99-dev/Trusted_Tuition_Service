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
