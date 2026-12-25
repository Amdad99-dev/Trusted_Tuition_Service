/* Tuition poster maker (admin only). Draws the poster on a canvas in the browser; nothing is sent to the server. */
(function () {
  'use strict';
  var root = document.getElementById('poster-app'), cfg = root ? root.dataset : {};
  var LOGO = '/img/logo-320.png', QR = '/img/qr-whatsapp.svg';
  if (!root) return;
  var DEFAULTS = {
    id: '1001', school: 'Cox’s Bazar Model School & College', sgender: 'Boy', dept: 'Any Department', tutor: 'Experienced Male / Female Tutor Required', cls: 'Six (English Version)', student: '1', subject: 'English', days: '4',
    salary: '4000', time: 'Afternoon', location: 'Baharchhara, Cox’s Bazar',
    fee: cfg.fee || '50', wa: cfg.wa || '', website: cfg.website || '', email: cfg.email || '', fb: 'Trusted Tuition Service Cox’s Bazar', extra: ''
  };
  var BUSINESS = ['fee', 'wa', 'website', 'email', 'fb', 'extra'];
  var NAVY = '#0e2347', BRAND = '#1b3f7a', GOLD = '#e0a526', FONT = '"Poppins","Segoe UI","Noto Sans Bengali","Nirmala UI",Roboto,Arial,sans-serif';
  var cv = document.getElementById('c'), ctx = cv.getContext('2d');
  var logo = new Image(), qr = new Image(), ready = 0;
  function loaded() { ready += 1; if (ready === 2) draw(); }
  logo.onload = loaded; qr.onload = loaded; logo.src = LOGO; qr.src = QR;

  // When the page is opened for one tuition (/admin/poster?code=1001) its details replace the sample
  var prefill = null;
  try { var pd = document.getElementById('poster-data'); prefill = pd ? JSON.parse(pd.textContent) : null; } catch (e) { prefill = null; }
  if (prefill && prefill.fields) Object.keys(prefill.fields).forEach(function (k) { if (k in DEFAULTS) DEFAULTS[k] = prefill.fields[k]; });

  var ids = Object.keys(DEFAULTS);
  function el(k) { return document.getElementById(k); }
  function load() {
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem('ttsPoster') || '{}'); } catch (e) { saved = {}; }
    ids.forEach(function (k) { el(k).value = (BUSINESS.indexOf(k) !== -1 && saved[k] !== undefined) ? saved[k] : DEFAULTS[k]; });
  }
  function saveBusiness() {
    var o = {}; BUSINESS.forEach(function (k) { o[k] = el(k).value; });
    try { localStorage.setItem('ttsPoster', JSON.stringify(o)); } catch (e) { /* private mode: fine */ }
  }
  function data() { var d = {}; ids.forEach(function (k) { d[k] = el(k).value.replace(/\s+/g, ' ').trim(); }); return d; }
  // a plain amount -> "4,000 BDT / Month"; text with an amount ("5000+") -> "5000+ BDT / Month"; other text (negotiable) stays as written
  function salaryLine(v) { var s = String(v == null ? '' : v).trim(); if (!/[0-9]/.test(s)) return s; return (/^[0-9,.\s]+$/.test(s) ? money(s) : s) + ' BDT / Month'; }
  function money(v) { var n = Number(String(v).replace(/[^0-9.]/g, '')); return n ? n.toLocaleString('en-US') : v; }

  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function font(size, weight) { return weight + ' ' + size + 'px ' + FONT; }
  // draw text that always fits the given width (it shrinks a little when it is long)
  function fit(text, x, y, maxW, size, weight, color, align) {
    var s = size; ctx.font = font(s, weight);
    while (ctx.measureText(text).width > maxW && s > 16) { s -= 1; ctx.font = font(s, weight); }
    ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.fillText(text, x, y);
  }

  function draw() {
    var d = data(), W = 1080, H = 1350, i;
    ctx.clearRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic';
    var g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#12294f'); g.addColorStop(1, '#0a1b3a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // header
    ctx.fillStyle = '#eaf1fb'; ctx.fillRect(0, 0, W, 200);
    ctx.fillStyle = GOLD; ctx.fillRect(0, 200, W, 8);
    ctx.drawImage(logo, 34, 24, 152, 152);
    ctx.fillStyle = '#c9d6ec'; ctx.fillRect(210, 30, 3, 140);
    fit('Trusted Tuition Service', 240, 92, 800, 62, '800', NAVY);
    ctx.letterSpacing = '6px'; fit('COX’S BAZAR', 242, 138, 600, 32, '700', '#b8841a'); ctx.letterSpacing = '0px';
    fit('WhatsApp: ' + d.wa, 240, 180, 800, 38, '700', BRAND);

    // ribbon
    ctx.fillStyle = GOLD; rr(150, 240, 780, 86, 18); ctx.fill();
    ctx.fillStyle = '#c78f17'; ctx.fillRect(150, 318, 780, 8);
    ctx.letterSpacing = '4px'; fit('TUITION AVAILABLE', 540, 298, 700, 54, '800', NAVY, 'center'); ctx.letterSpacing = '0px';

    // tuition id and tutor needed
    ctx.fillStyle = '#e8eefa'; rr(250, 350, 580, 70, 35); ctx.fill();
    fit('Tuition ID: ' + d.id, 540, 400, 520, 42, '800', NAVY, 'center');
    ctx.fillStyle = '#fff4dc'; rr(50, 440, 980, 78, 39); ctx.fill();
    fit(d.tutor, 540, 492, 920, 40, '800', NAVY, 'center');

    // details card
    ctx.fillStyle = '#f4efe0'; rr(34, 540, 1012, 470, 34); ctx.fill();
    var rows = [['Class', d.cls], ['Subject', d.subject], ['Student', d.student && d.sgender ? d.student + ' (' + d.sgender + ')' : (d.sgender || d.student)]];
    if (d.school) rows.splice(2, 0, ['School', d.school]);      // shown only when filled in
    if (d.dept) rows.push(['Tutor Dept.', d.dept]);          // shown only when filled in
    rows.push(['Days', d.days + ' Days / Week'], ['Salary', salaryLine(d.salary)], ['Location', d.location], ['Time', d.time]);
    var rowStep = rows.length > 8 ? 50 : (rows.length > 7 ? 55 : 62), size = rows.length > 8 ? 34 : 38;
    for (i = 0; i < rows.length; i++) {
      var y = (rows.length > 8 ? 590 : 596) + i * rowStep;
      ctx.fillStyle = GOLD; rr(70, y - 24, 16, 16, 4); ctx.fill();
      fit(rows[i][0], 104, y, 200, 30, '600', '#5b6b7b');
      fit(rows[i][1] || '-', 310, y, 700, size, '800', NAVY);
    }

    // media fee
    ctx.fillStyle = '#0a1b3a'; rr(34, 1030, 1012, 140, 28); ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = GOLD; rr(34, 1030, 1012, 140, 28); ctx.stroke();
    for (i = 0; i < 3; i++) { ctx.fillStyle = i % 2 ? '#c78f17' : GOLD; ctx.beginPath(); ctx.ellipse(110, 1130 - i * 16, 46, 15, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#c78f17'; ctx.fillRect(64, 1100, 92, 30);
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.ellipse(110, 1098, 46, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(190, 1050, 2, 100);
    fit('Media Fee', 216, 1082, 800, 34, '700', GOLD);
    fit(d.fee + '% of First Month’s Salary', 216, 1138, 800, 52, '800', '#ffffff');
    if (d.extra) fit(d.extra, 216, 1160, 800, 22, '500', '#c9d6ec');

    // footer
    ctx.fillStyle = '#eaf1fb'; ctx.fillRect(0, 1190, W, 160);
    ctx.fillStyle = '#fff'; rr(34, 1204, 132, 132, 14); ctx.fill();
    ctx.drawImage(qr, 40, 1210, 120, 120);
    var lines = ['Apply online: ' + d.website + ' (Tuition ID ' + d.id + ')', 'WhatsApp: ' + d.wa];
    if (d.email) lines.push('Email: ' + d.email);
    if (d.fb) lines.push('Facebook: ' + d.fb);
    var step = 36, top = 1270 - ((lines.length - 1) * step) / 2;
    for (i = 0; i < lines.length; i++) fit(lines[i], 192, top + i * step + 12, 850, i === 0 ? 30 : 28, i === 0 ? '800' : '600', i === 0 ? NAVY : BRAND);
  }

  ids.forEach(function (k) { el(k).addEventListener('input', function () { saveBusiness(); draw(); }); });
  document.getElementById('reset').addEventListener('click', function () {
    if (!window.confirm(prefill ? 'Reset all fields to this tuition’s details?' : 'Reset all fields to the sample details?')) return;
    try { localStorage.removeItem('ttsPoster'); } catch (e) { /* ignore */ }
    load(); draw();
  });
  document.getElementById('dl').addEventListener('click', function () {
    draw();
    cv.toBlob(function (blob) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = 'tuition-' + (el('id').value || 'poster').replace(/[^0-9A-Za-z-]/g, '') + '.png';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
    }, 'image/png');
  });
  var copyBtn = document.getElementById('copy'), post = document.getElementById('post');
  if (copyBtn && post) copyBtn.addEventListener('click', function () {
    function done() { copyBtn.textContent = 'Copied ✓'; setTimeout(function () { copyBtn.textContent = 'Copy text'; }, 2000); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(post.value).then(done, function () { post.select(); document.execCommand('copy'); done(); });
    else { post.select(); try { document.execCommand('copy'); done(); } catch (e) { /* the text stays selected: copy by hand */ } }
  });
  load();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (ready === 2) draw(); });
})();
