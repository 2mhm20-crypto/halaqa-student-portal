// صفحة الطالب: دخول بالاسم واسم الأب والرمز، ثم عرض الملخص للقراءة فقط.
// لا تقرأ أي جدول مباشرة: تستدعي دالتي قاعدة البيانات portal_login و portal_change_code فقط.
// كل النصوص تُعرض عبر textContent أو esc حتى لا يُنفَّذ أي محتوى.
(function () {
  'use strict';
  var CFG = window.PORTAL_CONFIG || {};
  var KEY = 'halaqa_portal_v1';
  var app = document.getElementById('app');
  var ATT = { present: 'حاضر', late: 'حاضر (متأخر)', absent_unexcused: 'غائب', absent_excused: 'غائب بإذن', absent_apology: 'غائب (اعتذر)' };
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function fmtDate(d) {
    if (!d) return '—';
    var p = String(d).slice(0, 10).split('-');
    return Number(p[2]) + ' ' + MONTHS[Number(p[1]) - 1];
  }
  function fmtTime(t) {
    if (!t) return '';
    var d = new Date(t);
    if (isNaN(d)) return '';
    return fmtDate(d.toISOString()) + '، ' + d.toLocaleTimeString('ar', { hour: 'numeric', minute: '2-digit' });
  }
  function signed(n) { return '⁦' + (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0') + '⁩'; }

  function store(v) {
    try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch (e) { /* التخزين غير متاح: يبقى الدخول لهذه الجلسة فقط */ }
  }
  function saved() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }

  function rpc(name, body) {
    if (!CFG.url || !CFG.key) return Promise.reject(new Error('config'));
    return fetch(CFG.url.replace(/\/+$/, '') + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { apikey: CFG.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    });
  }

  function errText(res) {
    if (!res) return 'تعذر الاتصال. تأكد من الإنترنت وحاول مرة أخرى.';
    if (res.error === 'locked') return 'محاولات خاطئة كثيرة. حاول بعد ' + (res.minutes || 15) + ' دقيقة.';
    if (res.error === 'missing') return 'اكتب اسمك واسم أبيك والرمز.';
    if (res.error === 'format') return 'الرمز الجديد 6 خانات من حروف إنجليزية وأرقام.';
    if (res.error === 'taken') return 'اختر رمزًا آخر.';
    return 'الاسم أو الرمز غير صحيح، أو صفحتك غير مفعّلة بعد.';
  }

  /* ---------------- الدخول ---------------- */
  function loginView(msg, name) {
    app.innerHTML =
      '<section class="card"><form id="f" autocomplete="on">' +
      '<label for="n">اسمك واسم أبيك</label><input id="n" name="username" autocomplete="username" placeholder="محمد طارق" required>' +
      '<label for="c">رمزك (6 خانات)</label><input id="c" class="code" name="password" autocomplete="current-password" maxlength="6" placeholder="K7QM4R" required>' +
      '<button class="primary" type="submit">دخول</button>' +
      '<p class="err" id="e"></p></form>' +
      '<p class="muted">يبقى الدخول محفوظًا على هذا الجهاز حتى تضغط «خروج». الرمز من معلمك.</p></section>';
    if (!CFG.url || !CFG.key) msg = 'الصفحة لم تُجهَّز بعد: ملف الإعداد config.js فارغ.';
    document.getElementById('e').textContent = msg || '';
    if (name) document.getElementById('n').value = name;
    document.getElementById('f').onsubmit = function (ev) {
      ev.preventDefault();
      var n = document.getElementById('n').value.trim();
      var c = document.getElementById('c').value.trim().toUpperCase();
      var btn = ev.target.querySelector('button');
      btn.disabled = true; btn.textContent = 'جارٍ الدخول…';
      rpc('portal_login', { p_name: n, p_code: c }).then(function (res) {
        if (!res || !res.ok) { loginView(errText(res), n); return; }
        var s = { name: n, code: c, data: res.data, updated_at: res.updated_at };
        store(s); pageView(s);
      }).catch(function () { loginView(errText(null), n); });
    };
  }

  /* ---------------- الصفحة ---------------- */
  var tab = 'day';
  function pageView(s, note) {
    var d = s.data || {};
    var on = {}; (d.sections || []).forEach(function (k) { on[k] = true; });
    var h = '<section class="card"><div class="head"><div><h2>' + esc(d.name || s.name) + '</h2>' +
      '<span class="muted">آخر تحديث: ' + esc(fmtTime(d.generated_at || s.updated_at) || '—') + '</span></div>' +
      '<button id="out">خروج</button></div>' + (note ? '<p class="muted">' + esc(note) + '</p>' : '') + '</section>';
    if (!s.data) {
      h += '<section class="card"><p>لا توجد بيانات بعد. سيظهر ملخصك بعد أن يحدّث المعلم الصفحات.</p></section>';
    } else {
      var tiles = '';
      if (on.last && d.last) tiles += tile('موضع الحفظ', d.last.text, d.last.date ? 'آخر تسميع: ' + fmtDate(d.last.date) : 'لا تسميع بعد');
      if (on.points && d.points) tiles += tile('النقاط هذا الشهر', '<span class="num">' + esc(d.points.total) + '</span>', '', true);
      if (on.attendance && d.attendance) {
        var a = d.attendance, tot = a.present + a.late + a.absent;
        tiles += tile('الحضور هذا الشهر', (a.present + a.late) + ' من ' + tot + ' أيام', a.late ? 'منها ' + a.late + ' تأخير' : '');
      }
      if (on.behavior && d.behavior) tiles += tile('السلوك هذا الشهر', d.behavior.label || '—', '');
      if (on.rank && d.rank && d.rank.rank) tiles += tile('ترتيبك هذا الشهر', d.rank.rank + ' من ' + d.rank.of, '');
      if (tiles) h += '<section class="card"><div class="grid">' + tiles + '</div></section>';
      if (on.points_detail && d.points_detail) {
        var pd = d.points_detail;
        h += '<section class="card"><h2>تفصيل النقاط هذا الشهر</h2><ul class="plain">' +
          pd.parts.map(function (p) { return '<li><span>' + esc(p.label) + ' × ' + esc(p.n) + '</span><span>' + signed(p.pts) + '</span></li>'; }).join('') +
          pd.manual.map(function (m) { return '<li><span>' + esc(fmtDate(m.date)) + (m.reason ? ' — ' + esc(m.reason) : '') + '</span><span>' + signed(m.amount) + '</span></li>'; }).join('') +
          (pd.parts.length || pd.manual.length ? '' : '<li><span class="muted">لا نقاط بعد.</span></li>') + '</ul></section>';
      }
      if (on.reports && d.reports) {
        h += '<section class="card"><h2>تقريري</h2><div class="tabs">' +
          [['day', 'اليوم'], ['week', 'الأسبوع'], ['month', 'الشهر']].map(function (t) { return '<button data-tab="' + t[0] + '" class="' + (tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') +
          '</div>' + report(d.reports[tab], tab, on) + '</section>';
      }
    }
    h += '<section class="card"><button class="link" id="chg">تغيير رمزي</button><div id="chgf"></div></section>';
    app.innerHTML = h;
    document.getElementById('out').onclick = function () { store(null); loginView('', ''); };
    Array.prototype.forEach.call(app.querySelectorAll('[data-tab]'), function (b) { b.onclick = function () { tab = b.dataset.tab; pageView(s); }; });
    document.getElementById('chg').onclick = function () { changeForm(s); };
  }

  function tile(k, v, sub, html) {
    return '<div class="tile"><div class="k">' + esc(k) + '</div><div class="v">' + (html ? v : esc(v)) + '</div>' + (sub ? '<div class="s">' + esc(sub) + '</div>' : '') + '</div>';
  }

  function report(r, kind, on) {
    if (!r) return '<p class="muted">لا يوجد يوم حلقة مسجّل بعد.</p>';
    var title = kind === 'day' ? fmtDate(r.from) : fmtDate(r.from) + ' ← ' + fmtDate(r.to);
    if (r.empty) return '<p class="muted">' + esc(title) + ': لا سجلات.</p>';
    var rows = '<div><span>الفترة</span><span>' + esc(title) + '</span></div>';
    if (on.attendance) {
      if (kind === 'day') rows += '<div><span>الحضور</span><span>' + esc(ATT[r.status] || '—') + '</span></div>';
      else rows += '<div><span>الحضور</span><span>' + esc(r.present) + ' يوم' + (r.late ? '، منها ' + esc(r.late) + ' تأخير' : '') + '</span></div><div><span>الغياب</span><span>' + esc(r.absent) + '</span></div>';
    }
    rows += '<div><span>التسميع</span><span>' + (r.tasmee ? esc(r.tasmee) + ' ثمن جديد' : '—') + '</span></div>';
    rows += '<div><span>المراجعة</span><span>' + (kind === 'day' ? (r.review ? 'تمت' : '—') : esc(r.review) + ' مرة') + '</span></div>';
    if (on.behavior) rows += '<div><span>السلوك</span><span>' + esc(r.behavior || '—') + '</span></div>';
    if (on.points && r.points != null) rows += '<div><span>النقاط</span><span>' + signed(r.points) + '</span></div>';
    return '<div class="rows">' + rows + '</div>';
  }

  function changeForm(s) {
    var box = document.getElementById('chgf');
    box.innerHTML = '<form id="cf"><label for="n1">الرمز الجديد (6 خانات: حروف إنجليزية وأرقام)</label><input id="n1" class="code" maxlength="6" required>' +
      '<label for="n2">أعد كتابته</label><input id="n2" class="code" maxlength="6" required>' +
      '<button class="primary" type="submit">حفظ الرمز الجديد</button><p class="err" id="ce"></p></form>' +
      '<p class="muted">سيرى معلمك رمزك الجديد. احفظه جيدًا.</p>';
    document.getElementById('cf').onsubmit = function (ev) {
      ev.preventDefault();
      var a = document.getElementById('n1').value.trim().toUpperCase();
      var b = document.getElementById('n2').value.trim().toUpperCase();
      var e = document.getElementById('ce');
      if (!/^[A-Z0-9]{6}$/.test(a)) { e.textContent = errText({ error: 'format' }); return; }
      if (a !== b) { e.textContent = 'الرمزان غير متطابقين.'; return; }
      rpc('portal_change_code', { p_name: s.name, p_code: s.code, p_new: a }).then(function (res) {
        if (!res || !res.ok) { e.textContent = errText(res); return; }
        s.code = a; store(s); pageView(s, 'تم تغيير رمزك.');
      }).catch(function () { e.textContent = errText(null); });
    };
  }

  /* ---------------- البداية: دخول محفوظ؟ نعرض آخر نسخة ثم نحدّثها ---------------- */
  var s = saved();
  if (s && s.name && s.code) {
    pageView(s);
    rpc('portal_login', { p_name: s.name, p_code: s.code }).then(function (res) {
      if (res && res.ok) { s.data = res.data; s.updated_at = res.updated_at; store(s); pageView(s); }
      else if (res && res.error !== 'locked') { store(null); loginView('انتهى الدخول. قد يكون الرمز تغيّر أو أُغلقت الصفحة.', s.name); }
    }).catch(function () { pageView(s, 'بلا إنترنت: هذه آخر نسخة محفوظة.'); });
  } else {
    loginView('', '');
  }
})();
