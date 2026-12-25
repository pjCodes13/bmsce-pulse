/* BMSCE Pulse landing page.
   One layout for everyone. Signed out: the same tools, empty, working on whatever the visitor types; nothing is
   made up and nothing is stored. Signed in: they fill with the student's own data. */
(function () {
  'use strict';
  var R = window.PulseRules, S = window.PulseStore, U = window.PulseUI;
  var st = S.state;
  var signedIn = false;

  U.applyTheme(st.prefs.theme);
  U.hydrateIcons();
  U.navShrink(document.querySelector('[data-nav]'));

  function projected() {
    return R.sgpa(st.courses.map(function (c) { return { credits: c.credits, points: R.result(st.rules, c, c.see, true).points }; }));
  }
  function firstName() { var n = (st.profile.name || '').trim(); return n ? n.split(/\s+/)[0] : ''; }

  /* Nav and hero actions ---------------------------------------------- */
  var signinLink = document.querySelector('[data-signin-link]');
  var heroCta = document.querySelector('[data-hero-cta]');
  function renderChrome() {
    document.documentElement.classList.toggle('is-guest', !signedIn);
    if (signedIn) {
      signinLink.textContent = firstName() || 'Account';
      signinLink.href = 'app.html#/settings';
      heroCta.textContent = 'Open my dashboard';
      heroCta.href = 'app.html';
    } else {
      signinLink.textContent = 'Sign in';
      signinLink.href = 'login.html#signin';
      heroCta.textContent = 'Create your account';
      heroCta.href = 'login.html';
    }
  }

  /* 3D billboard: values go to hero3d.js; signed-out visitors get no values */
  var labels = document.querySelector('[data-board-labels]');
  var readout = document.querySelector('[data-readout]');
  var values;
  function boardValues() {
    var out = [];
    if (signedIn) {
      var first = st.profile.entry === 'lateral' ? 3 : 1;
      for (var n = 1; n <= st.rules.totalSemesters; n++) {
        var s = st.semesters.filter(function (x) { return x.sem === n; })[0];
        if (s && s.sgpa !== '' && s.sgpa != null) out.push({ label: 'Sem ' + n, value: +s.sgpa, credits: s.credits });
        else if (n === st.profile.semester && projected() != null) out.push({ label: 'Sem ' + n, value: projected(), projected: true });
        else out.push({ label: 'Sem ' + n, value: null, before: n < first });
      }
    } else {
      for (var m = 1; m <= 8; m++) out.push({ label: 'Sem ' + m, value: null });
    }
    return out;
  }
  function defaultReadout() {
    return signedIn ? (firstName() ? firstName() + '’s semesters · hover a column' : 'Your semesters · hover a column') : 'Sign in and your own semesters light up here';
  }
  function refreshBoard() {
    values = boardValues();
    labels.innerHTML = values.map(function (v, i) {
      var cls = v.projected ? 'is-projected' : (v.value == null ? 'is-empty' : '');
      return '<li class="' + cls + '" data-sem="' + i + '"><span class="l-sem">' + v.label.replace('Sem ', 'S') + (v.projected ? ' now' : '') + '</span><span class="l-val">' + (v.value == null ? '–' : U.fmt(v.value)) + '</span></li>';
    }).join('');
    readout.textContent = defaultReadout();
    window.PulseHero = { values: values, guest: !signedIn };
    document.dispatchEvent(new CustomEvent('pulse:sgpa', { detail: values }));
  }
  document.addEventListener('pulse:hover', function (e) {
    var i = e.detail, v = values && values[i];
    labels.querySelectorAll('li').forEach(function (li) { li.classList.toggle('is-hot', +li.dataset.sem === i); });
    if (!v || !signedIn) { readout.textContent = defaultReadout(); return; }
    if (v.value == null) readout.textContent = v.label + ' · nothing entered yet';
    else if (v.projected) readout.textContent = v.label + ' · ' + U.fmt(v.value) + ' if your expected SEE scores hold';
    else readout.textContent = v.label + ' · SGPA ' + U.fmt(v.value) + (v.credits ? ' · ' + v.credits + ' credits' : '');
  });

  /* Calculator: works for anyone; signed-out entries are never stored ---- */
  var calc = PulseCalc.mount(document.querySelector('[data-calc]'), { id: 'lc', onChange: function () { if (values) refreshBoard(); } });

  /* What-if ------------------------------------------------------------- */
  var wiList = document.querySelector('[data-whatif]');
  var wiSgpa = document.querySelector('[data-wi-sgpa]'), wiDelta = document.querySelector('[data-wi-delta]');
  var wiTargets = document.querySelector('[data-wi-targets]'), wiTargetLabel = document.querySelector('[data-wi-target-label]');
  var wiReset = document.querySelector('[data-wi-reset]');
  var active = 0, list = [];

  /* Signed out: three blank courses to try it with. They live on this page only. */
  var trial = [0, 1, 2].map(function () { return { code: '', short: '', name: '', credits: '', lab: false, held: 0, attended: 0, see: null, cie: { c: { label: 'CIE', got: null, max: 50 } } }; });
  function renderTrial() {
    wiReset.hidden = true;
    wiList.innerHTML = trial.map(function (c, i) {
      return '<div class="wi-row wi-try' + (i === active ? ' is-active' : '') + '" data-i="' + i + '">' +
        '<div class="wi-in"><label class="grow"><span>Course</span><input class="input input-text" data-k="name" maxlength="40" autocomplete="off" placeholder="Course ' + (i + 1) + '" value="' + U.esc(c.name) + '"></label>' +
        '<label><span>CIE, of 50</span><input class="input" type="number" inputmode="decimal" min="0" max="50" step="0.5" data-k="cie" value="' + (c.cie.c.got == null ? '' : c.cie.c.got) + '"></label>' +
        '<label><span>Credits</span><input class="input" type="number" inputmode="numeric" min="1" max="10" data-k="credits" value="' + c.credits + '"></label></div>' +
        '<div class="wi-grade" data-grade></div>' +
        '<div class="wi-slider"><label class="sr-only" for="wi-' + i + '">Expected SEE score for course ' + (i + 1) + ', out of 100</label><input class="range is-unset" id="wi-' + i + '" type="range" min="0" max="100" value="' + (c.see == null ? 50 : c.see) + '"><output for="wi-' + i + '"></output></div></div>';
    }).join('');
    wiList.querySelectorAll('.wi-row').forEach(updateRow);
    updateSummary();
  }
  function renderWhatIf() {
    document.querySelector('[data-frame-title]').textContent = signedIn && st.profile.semester ? 'Semester ' + st.profile.semester + ' · what-if' : 'What-if';
    if (!signedIn) { list = trial; renderTrial(); return; }
    list = st.courses;
    if (!st.courses.length) {
      wiList.innerHTML = '<div class="wi-empty"><p>Add your courses and CIE marks, and you can drag each SEE score here.</p><a class="btn btn-sm btn-primary" href="app.html#/setup/3">Add my courses</a></div>';
      wiSgpa.textContent = '–'; wiDelta.textContent = ''; wiTargets.innerHTML = ''; wiReset.hidden = true;
      return;
    }
    wiReset.hidden = false;
    active = Math.min(active, st.courses.length - 1);
    wiList.innerHTML = st.courses.map(function (c, i) {
      var cie = R.cieTotal(c);
      return '<div class="wi-row' + (i === active ? ' is-active' : '') + '" data-i="' + i + '">' +
        '<p class="wi-name">' + U.esc(c.name) + '</p>' +
        '<div class="wi-grade" data-grade></div>' +
        '<p class="wi-meta">CIE ' + U.fmt(cie, cie % 1 ? 1 : 0) + ' of ' + st.rules.cieMax + ' · ' + U.plural(c.credits, 'credit') + '</p>' +
        '<div class="wi-slider"><label class="sr-only" for="wi-' + i + '">Expected SEE score for ' + U.esc(c.name) + ', out of 100</label>' +
        '<input class="range' + (c.see == null ? ' is-unset' : '') + '" id="wi-' + i + '" type="range" min="0" max="100" step="1" value="' + (c.see == null ? 50 : c.see) + '">' +
        '<output for="wi-' + i + '"></output></div>' +
        '</div>';
    }).join('');
    wiList.querySelectorAll('.wi-row').forEach(updateRow);
    U.enhance(wiList);
    updateSummary();
  }
  function updateRow(row) {
    var c = list[+row.dataset.i], blank = !signedIn && c.cie.c.got == null;
    var res = blank ? { code: '–', letter: '–' } : R.result(st.rules, c, c.see);
    var g = row.querySelector('[data-grade]');
    g.className = 'wi-grade' + (res.code === 'DX' || res.code === 'F' ? ' is-dx' : '');
    g.innerHTML = res.letter + '<small>' + (blank ? 'enter CIE' : res.code === '–' ? 'drag to set' : res.code === 'DX' ? (res.reason === 'cie' ? 'CIE short' : 'attendance') : res.code === 'F' && res.reason === 'see' ? 'below SEE pass' : res.total + ' of 100') + '</small>';
    var r = row.querySelector('.range');
    r.style.setProperty('--v', (c.see == null ? 0 : r.value) + '%');
    row.querySelector('output').textContent = c.see == null ? '–' : r.value;
  }
  function updateSummary() {
    var p = signedIn ? projected() : R.sgpa(trial.filter(function (c) { return c.cie.c.got != null && c.see != null && +c.credits > 0; }).map(function (c) { return { credits: +c.credits, points: R.result(st.rules, c, c.see).points }; }));
    wiSgpa.textContent = U.fmt(p);
    wiDelta.textContent = '';
    if (!signedIn) wiDelta.textContent = p == null ? 'Fill in a course and drag its score' : 'from the courses you filled in';
    var last = signedIn && st.semesters.filter(function (s) { return s.sgpa !== '' && s.sgpa != null; }).slice(-1)[0];
    if (last && p != null) {
      var d = p - last.sgpa;
      wiDelta.textContent = (d >= 0 ? '+' : '−') + U.fmt(Math.abs(d)) + ' vs semester ' + last.sem + ' (' + U.fmt(+last.sgpa) + ')';
    } else if (p == null && signedIn) wiDelta.textContent = 'Drag a score to see your semester';
    var c = list[active];
    wiTargetLabel.textContent = 'Minimum SEE for each grade · ' + (c.short || c.code || c.name || 'course ' + (active + 1));
    if (!signedIn && c.cie.c.got == null) { wiTargets.innerHTML = R.sortedGrades(st.rules).slice(0, 6).map(function (g) { return '<li class="is-out"><span>' + g.letter + '</span><span class="num">–</span></li>'; }).join(''); return; }
    var res = R.result(st.rules, c, c.see);
    var el = R.eligibility(st.rules, c);
    if (!el.ok) {
      wiTargets.innerHTML = '<li><span>' + (el.reason === 'cie' ? 'CIE is under the line to sit the SEE. No SEE score helps until that’s fixed.' : 'Attendance is under ' + st.rules.attendanceMinPct + '%. Recover it first.') + '</span></li>';
      return;
    }
    wiTargets.innerHTML = R.seeTargets(st.rules, c).slice(0, 6).map(function (t) {
      var now = res.letter === t.letter;
      return '<li class="' + (t.reachable ? '' : 'is-out') + (now ? ' is-now' : '') + '"><span>' + t.letter + '</span><span class="num">' + (t.reachable ? t.need : 'out of reach') + '</span></li>';
    }).join('');
  }
  wiList.addEventListener('input', function (e) {
    var row = e.target.closest('.wi-row'); if (!row) return;
    var i = +row.dataset.i, k = e.target.dataset.k;
    if (k) {
      var v = e.target.value, bad = k === 'cie' ? v !== '' && !(+v >= 0 && +v <= 50) : k === 'credits' && v !== '' && !(+v > 0 && +v <= 10);
      e.target.setAttribute('aria-invalid', String(!!bad));
      if (k === 'cie') list[i].cie.c.got = v === '' || bad ? null : +v; else list[i][k] = bad ? '' : v;
      updateRow(row); updateSummary(); return;
    }
    if (!e.target.classList.contains('range')) return;
    list[i].see = +e.target.value;
    e.target.classList.remove('is-unset');
    if (active !== i) { active = i; wiList.querySelectorAll('.wi-row').forEach(function (r) { r.classList.toggle('is-active', +r.dataset.i === i); }); }
    updateRow(row); updateSummary();
    if (!signedIn) return;
    refreshBoard();
    S.touch(); clearTimeout(wiList._t); wiList._t = setTimeout(S.save, 400);
  });
  wiList.addEventListener('focusin', function (e) {
    var row = e.target.closest('.wi-row[data-i]'); if (!row) return;
    active = +row.dataset.i;
    wiList.querySelectorAll('.wi-row').forEach(function (r) { r.classList.toggle('is-active', +r.dataset.i === active); });
    updateSummary();
  });
  wiReset.addEventListener('hold', function () {
    var prev = st.courses.map(function (c) { return c.see; });
    st.courses.forEach(function (c) { c.see = null; });
    S.save(); renderWhatIf(); refreshBoard();
    U.toast('Expected SEE scores cleared', { action: { label: 'Undo', run: function () { st.courses.forEach(function (c, i) { c.see = prev[i]; }); S.save(); renderWhatIf(); refreshBoard(); } } });
  });

  /* Attendance ----------------------------------------------------------- */
  var att = document.querySelector('[data-att]');
  function verdictFor(attended, held) {
    var b = R.bunkBudget(st.rules, attended, held), min = st.rules.attendanceMinPct;
    return attended / held * 100 < min ? '<strong>Attend the next ' + U.plural(b.mustAttend, 'class', 'classes') + '</strong> in a row to get back to ' + min + '%.'
      : b.canMiss === 0 ? '<strong>Don’t miss the next one.</strong> One more absence takes you under ' + min + '%.'
      : 'You can miss <strong>' + U.plural(b.canMiss, 'more class', 'more classes') + '</strong> and stay at ' + min + '%.';
  }
  function dotsFor(attended, held) {
    var out = '', b = R.bunkBudget(st.rules, attended, held);
    for (var i = 0; i < attended; i++) out += '<i class="on"></i>';
    for (i = 0; i < held - attended; i++) out += '<i class="off"></i>';
    for (i = 0; i < Math.min(b.mustAttend, 200); i++) out += '<i class="next"></i>';
    return out;
  }
  /* Signed out: one course, two numbers, and the answer */
  function renderBunkTool() {
    var blank = ''; for (var i = 0; i < 60; i++) blank += '<i></i>';
    att.innerHTML = '<li class="bunk tile"><div class="bunk-in"><label class="field"><span>Classes held</span><input class="input" type="number" inputmode="numeric" min="1" max="200" data-bunk="held"></label>' +
      '<label class="field"><span>Classes attended</span><input class="input" type="number" inputmode="numeric" min="0" max="200" data-bunk="attended"></label></div>' +
      '<p class="bunk-pct num grad-text" data-bunk-pct aria-hidden="true">–</p><div class="dotrow" aria-hidden="true" data-bunk-dots>' + blank + '</div><p class="bunk-v" data-bunk-v aria-live="polite">Type both numbers for any one course. Each dot is a class.</p></li>';
    att.addEventListener('input', function () {
      var get = function (k) { return att.querySelector('[data-bunk="' + k + '"]'); }, h = get('held'), a = get('attended'), v = att.querySelector('[data-bunk-v]'), p = att.querySelector('[data-bunk-pct]');
      if (!h) return;
      var hv = Math.round(+h.value), av = Math.round(+a.value), ready = h.value !== '' && a.value !== '', bad = ready && !(hv >= 1 && hv <= 200 && av >= 0 && av <= hv);
      a.setAttribute('aria-invalid', String(!!bad));
      p.textContent = ready && !bad ? U.fmt(av / hv * 100, 1) + '%' : '–';
      p.parentNode.classList.toggle('is-risk', ready && !bad && av / hv * 100 < st.rules.attendanceMinPct);
      att.querySelector('[data-bunk-dots]').innerHTML = ready && !bad ? dotsFor(av, hv) : blank;
      v.innerHTML = bad ? 'Attended can’t be more than held, and Pulse draws up to 200 classes.' : ready ? verdictFor(av, hv) : 'Type both numbers for any one course. Each dot is a class.';
    });
  }
  function renderAttendance() {
    if (!signedIn) { if (!att.querySelector('.bunk')) renderBunkTool(); return; }
    var list = st.courses.filter(function (c) { return c.held > 0; })
      .sort(function (a, b) { return R.attendancePct(a) - R.attendancePct(b); }).slice(0, 4);
    if (!list.length) { att.innerHTML = '<li class="att-empty"><p>Add how many classes each course has held and you’ve attended, and every class becomes a dot here.</p><a class="btn btn-sm btn-primary" href="app.html#/attendance">Add attendance</a></li>'; return; }
    att.innerHTML = list.map(function (c) {
      var pct = R.attendancePct(c), risk = pct < st.rules.attendanceMinPct;
      return '<li class="att-item' + (risk ? ' is-risk' : '') + '">' +
        '<div class="att-top"><span class="att-name">' + U.esc(c.name) + '</span><span class="att-pct">' + c.attended + ' of ' + c.held + ' · ' + U.fmt(pct, 1) + '%</span></div>' +
        '<div class="dotrow" aria-hidden="true">' + dotsFor(c.attended, c.held) + '</div>' +
        '<p class="att-verdict">' + verdictFor(c.attended, c.held) + '</p></li>';
    }).join('');
  }

  /* Command palette ------------------------------------------------------ */
  var pal = U.palette(function () {
    var items = [
      { group: 'On this page', label: 'CGPA calculator', icon: 'calculator', run: function () { location.hash = 'calculator'; } },
      { group: 'On this page', label: 'SEE what-if', icon: 'target', run: function () { location.hash = 'what-if'; } },
      { group: 'On this page', label: 'Attendance bunk budget', icon: 'calendar', run: function () { location.hash = 'attendance'; } },
      { group: 'On this page', label: 'Rules Pulse uses', icon: 'list', run: function () { location.hash = 'rules'; } }
    ];
    if (signedIn) {
      items.push({ group: 'Dashboard', label: 'Open my dashboard', icon: 'grid', run: function () { location.href = 'app.html'; } });
      st.courses.forEach(function (c) {
        items.push({ group: 'Your courses', label: c.name, meta: c.code, icon: 'book', run: function () { location.href = 'app.html#/course/' + encodeURIComponent(c.code); } });
      });
    } else {
      items.push({ group: 'Account', label: 'Create your account', icon: 'user', run: function () { location.href = 'login.html'; } });
      items.push({ group: 'Account', label: 'Sign in', icon: 'user', run: function () { location.href = 'login.html#signin'; } });
    }
    return items;
  });
  document.querySelector('[data-open-palette]').addEventListener('click', pal.open);

  function renderAll() {
    st = S.state;
    // a visitor gets rows ready to type in; they are never stored
    if (!signedIn && !st.semesters.length) for (var i = 1; i <= 3; i++) st.semesters.push({ sem: i, sgpa: '', credits: '' });
    renderChrome(); refreshBoard(); renderWhatIf(); renderAttendance(); calc.refresh();
  }
  // a remembered device shows the cached semester at once, then the server copy
  signedIn = !!st.profile.usn;
  renderAll();
  S.connect().then(function (u) { signedIn = !!u; if (signedIn) att.innerHTML = ''; U.applyTheme(S.state.prefs.theme); renderAll(); });

  U.bindHold();
})();
(function () {
  var b = document.querySelector('[data-demo-hold]');
  if (!b) return;
  var n = 0;
  b.addEventListener('hold', function () {
    n++;
    b.firstChild.nodeValue = n === 1 ? 'Done · that’s the whole gesture' : 'Done · ' + n + ' times';
    window.PulseUI.toast('In your dashboard, this adds the class to your attendance.');
  });
})();
