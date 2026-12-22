/* Ledger sheet: every cell saves as soon as you leave it (no inline scripts: the security policy blocks them). */
(function () {
  'use strict';
  var wrap = document.querySelector('[data-sheet]');
  if (!wrap) return;
  var csrf = wrap.getAttribute('data-csrf') || '';
  var status = document.getElementById('sheet-status');

  function say(text, bad) {
    if (!status) return;
    status.textContent = text;
    status.className = 'sheet-status' + (bad ? ' sheet-bad' : ' sheet-ok');
  }

  function recount() {
    var el = document.getElementById('total-fee');
    if (!el) return;
    var sum = 0;
    wrap.querySelectorAll('[data-field="mediaFee"]').forEach(function (i) { var n = parseInt(i.value, 10); if (n > 0) sum += n; });
    el.textContent = String(sum);
  }

  function send(url, params, input) {
    var body = new URLSearchParams(params);
    body.set('_csrf', csrf);
    input.classList.remove('cell-ok', 'cell-bad');
    input.disabled = true;
    say('Saving…');
    return fetch(url, {
      method: 'POST', credentials: 'same-origin', body: body,
      headers: { 'X-Requested-With': 'fetch', 'Accept': 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    }).then(function (res) { return res.json().catch(function () { return { ok: false, error: 'Could not save (code ' + res.status + '). Reload the page and try again.' }; }); })
      .catch(function () { return { ok: false, error: 'No connection. Your change was not saved.' }; })
      .then(function (data) {
        input.disabled = false;
        if (data.ok) {
          input.value = data.value;
          input.setAttribute('data-saved', data.value);
          input.classList.add('cell-ok');
          setTimeout(function () { input.classList.remove('cell-ok'); }, 1400);
          say('Saved ✔');
          recount();
        } else {
          input.classList.add('cell-bad');
          input.title = data.error || 'Not saved';
          say((data.error || 'Not saved') + ' (not saved)', true);
        }
      });
  }

  wrap.querySelectorAll('input.cell').forEach(function (input) { input.setAttribute('data-saved', input.value); });

  wrap.addEventListener('change', function (e) {
    var input = e.target;
    if (!input.classList || !input.classList.contains('cell')) return;
    if (input.value === input.getAttribute('data-saved')) return;
    if (input.hasAttribute('data-teacher')) {
      send('/admin/ledger/teacher', { phone: input.getAttribute('data-teacher'), field: input.getAttribute('data-field'), value: input.value }, input);
    } else {
      send('/admin/ledger/' + encodeURIComponent(input.getAttribute('data-id')), { field: input.getAttribute('data-field'), value: input.value }, input);
    }
  });

  // Enter moves down to the same column of the next row, like a spreadsheet
  wrap.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || !e.target.classList || !e.target.classList.contains('cell')) return;
    e.preventDefault();
    var td = e.target.closest('td');
    var tr = td && td.parentElement && td.parentElement.nextElementSibling;
    var index = td ? Array.prototype.indexOf.call(td.parentElement.children, td) : -1;
    e.target.blur();
    if (tr && index >= 0) { var next = tr.children[index] && tr.children[index].querySelector('input.cell'); if (next) next.focus(); }
  });
})();
