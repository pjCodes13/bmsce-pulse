/* BMSCE Pulse app: hash router and views. */
(function () {
  'use strict';
  var R = window.PulseRules, S = window.PulseStore, U = window.PulseUI, P = window.PulsePlan, V = window.PulseViews;
  var st = S.state;
  var view = document.getElementById('view');
  var esc = U.esc, fmt = U.fmt, icon = U.icon;
  var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  U.applyTheme(st.prefs.theme);
  U.hydrateIcons();

  /* Course codes are plain identifiers: letters, numbers, dashes */
  function cleanCode(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20); }
  /* Helpers ------------------------------------------------------------ */
  function course(code) { return st.courses.filter(function (c) { return c.code === code; })[0]; }
  function todayISO() { return S.isoDate(new Date()); }
  function nowMinutes() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
  function toMin(hhmm) { var p = hhmm.split(':'); return +p[0] * 60 + +p[1]; }
  function projected(assumeEligible) {
    return R.sgpa(st.courses.map(function (c) { return { credits: c.credits, points: R.result(st.rules, c, c.see, assumeEligible !== false).points }; }));
  }
  function cg() { return R.cgpa(st.semesters.filter(function (s) { return s.sgpa !== ''; })); }
  function showCg(v) { return st.prefs.showPercent ? fmt(R.percent(st.rules, v)) + '%' : fmt(v); }
  function aicteTarget() { return st.profile.entry === 'lateral' ? st.rules.aictePointsLateral : st.rules.aictePointsRegular; }
  function attState(c) {
    var pct = R.attendancePct(c), b = R.bunkBudget(st.rules, c.attended, c.held);
    return { pct: pct, b: b, risk: pct != null && pct < st.rules.attendanceMinPct };
  }
  function cieState(c) {
    var t = R.cieTotal(c);
    var need = ((c.lab ? st.rules.cieMinLabPct : st.rules.cieMinTheoryPct) / 100) * st.rules.cieMax;
    var pending = Object.keys(c.cie).some(function (k) { return c.cie[k].got == null; });
    return { total: t, need: need, short: t < need, pending: pending };
  }
  /* Plain words for where a course stands today */
  function attNote(c) {
    var a = attState(c), min = st.rules.attendanceMinPct;
    if (a.pct == null) return 'No classes logged yet.';
    if (a.risk) return a.b.mustAttend === Infinity ? 'You can’t miss any class at ' + min + '%.' : 'Attend the next <strong>' + a.b.mustAttend + '</strong> in a row to get back to ' + min + '%.';
    return a.b.canMiss ? 'You can miss <strong>' + a.b.canMiss + ' more</strong> and stay at ' + min + '%.' : '<strong>No absences to spare.</strong> The next one takes you under ' + min + '%.';
  }
  /* The same, counting the classes still to come, once the last teaching day is known */
  function outlook(c) {
    if (!P.isDate(st.termEnd) || !P.hasTimetable(st)) return null;
    return P.termOutlook(st.rules, c, P.upcoming(st, todayISO(), st.termEnd)[c.code]);
  }
  function noCourses() {
    return '<section class="tile tile-empty"><h2>Add your courses first</h2><p>Pulse works from each course’s code, credits and CIE parts. It takes a couple of minutes, once a semester.</p><div class="row-actions"><a class="btn btn-primary" href="#/setup/3">Add my courses</a></div></section>';
  }
  function download(name, text, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function aicteDots(signed, wait, target) {
    var dots = ''; for (var i = 0; i < target; i++) dots += '<i class="' + (i < signed ? 'on' : i < signed + wait ? 'pend' : '') + '"></i>';
    return '<div class="meter" role="img" aria-label="' + signed + ' points signed off, ' + wait + ' waiting for sign-off, ' + target + ' needed">' + dots + '</div>';
  }
  function nextClassDay(c) {
    var d = new Date();
    for (var i = 1; i <= 7; i++) {
      var x = new Date(d); x.setDate(d.getDate() + i);
      if (P.slotsOn(st, S.isoDate(x)).some(function (s) { return s.code === c.code; })) return DAY_NAMES[x.getDay()];
    }
    return 'the next class';
  }
  function setTitle(t) { document.title = t + ' · BMSCE Pulse'; }
  function gradeCell(res) {
    var sub = res.code === '–' ? 'not set' : res.code === 'DX' ? (res.reason === 'cie' ? 'CIE short' : 'attendance') : res.code === 'F' ? 'below SEE pass' : res.total + ' of 100';
    return '<span class="c-grade' + (res.code === 'DX' || res.code === 'F' ? ' is-dx' : '') + '">' + res.letter + '<small>' + sub + '</small></span>';
  }

  /* What to do next: ranked list --------------------------------------- */
  function nextActions() {
    var out = [];
    st.courses.forEach(function (c) {
      var a = attState(c), ci = cieState(c);
      var o = outlook(c);
      if (o && o.lost && c.held) out.push({ rank: 0, risk: true, icon: 'alert', href: '#/attendance',
        html: esc(c.short) + ' can’t reach ' + st.rules.attendanceMinPct + '% any more. <span>Attending every class left gets you to ' + fmt(o.best, 1) + '%. Ask your proctor about condonation now.</span>' });
      else if (a.risk) out.push({ rank: 0, risk: true, icon: 'alert', href: '#/course/' + c.code,
        html: 'Attend the next ' + U.plural(a.b.mustAttend, esc(c.short) + ' class', esc(c.short) + ' classes') + ' in a row. <span>You’re at ' + fmt(a.pct, 1) + '%, under the ' + st.rules.attendanceMinPct + '% line, so the course would be DX.</span>' });
      if (ci.short && !ci.pending) out.push({ rank: 1, risk: true, icon: 'alert', href: '#/course/' + c.code,
        html: esc(c.short) + ' CIE is ' + fmt(ci.total, ci.total % 1 ? 1 : 0) + ' of ' + st.rules.cieMax + '. <span>You need ' + fmt(ci.need, 0) + ' to sit the SEE' + improvementNote(c) + '.</span>' });
      else if (!a.risk && a.b.canMiss === 0) out.push({ rank: 2, icon: 'calendar', href: '#/course/' + c.code,
        html: 'Don’t miss ' + esc(c.short) + ' on ' + nextClassDay(c) + '. <span>You’re at ' + fmt(a.pct, 1) + '%, one absence from the line.</span>' });
    });
    var gap = P.unmarked(st, new Date(), 7).filter(function (x) { return x.date !== todayISO(); });
    if (gap.length) out.push({ rank: 2.5, icon: 'check', href: '#/attendance', html: 'Log ' + U.plural(gap.length, 'class', 'classes') + ' from the past week. <span>Your percentages are only as fresh as your last entry.</span>' });
    st.courses.forEach(function (c) {
      var n = U.daysUntil(P.examDate(st, c.code));
      if (n != null && n >= 0 && n <= 7) out.push({ rank: n <= 1 ? 0.5 : 3, icon: 'target', href: '#/course/' + c.code, html: esc(c.short) + ' SEE paper is ' + U.inDays(n) + '. <span>' + (c.see == null ? 'Set the score you’re aiming for to see your grade.' : 'You’re aiming for ' + c.see + ' of 100, which is ' + (/^[AOF]/.test(R.result(st.rules, c, c.see, true).letter) ? 'an ' : 'a ') + R.result(st.rules, c, c.see, true).letter + '.') + '</span>' });
    });
    st.deadlines.forEach(function (d) {
      var n = U.daysUntil(d.due);
      if (n >= 0 && n <= 3) out.push({ rank: 3, icon: 'clock', href: d.code ? '#/course/' + d.code : '#/planner',
        html: esc(d.title) + ' is due ' + U.inDays(n) + '. <span>' + U.fmtDate(d.due, { weekday: 'long', day: 'numeric', month: 'short' }) + '.</span>' });
    });
    // the course where a few more SEE marks lift the grade the most
    var best = null;
    st.courses.forEach(function (c) {
      if (c.see == null) return;
      var res = R.result(st.rules, c, c.see);
      if (res.code === 'DX' || res.letter === 'O') return;
      var t = R.seeTargets(st.rules, c).filter(function (x) { return x.points > res.points && x.reachable; }).pop();
      if (!t) return;
      var gap = t.need - c.see;
      if (gap > 0 && (!best || gap * 1 / c.credits < best.gap / best.c.credits)) best = { c: c, t: t, gap: gap, res: res };
    });
    if (best) out.push({ rank: 4, icon: 'target', href: '#/course/' + best.c.code,
      html: U.plural(best.gap, 'more SEE mark') + ' in ' + esc(best.c.short) + ' moves you from ' + best.res.letter + ' to ' + best.t.letter + '. <span>That needs ' + best.t.need + ' of 100; you expect ' + best.c.see + '.</span>' });
    var unset = st.courses.filter(function (c) { return c.see == null && R.eligibility(st.rules, c).ok; });
    if (unset.length) out.push({ rank: 5, icon: 'target', href: '#/course/' + encodeURIComponent(unset[0].code),
      html: 'Set the SEE score you expect in ' + esc(unset[0].short || unset[0].code) + (unset.length > 1 ? ' and ' + U.plural(unset.length - 1, 'other course') : '') + '. <span>Pulse then shows your grade and the score each grade needs.</span>' });
    if (!P.hasTimetable(st)) out.push({ rank: 5.5, icon: 'calendar', href: '#/planner', html: 'Add your timetable. <span>Then marking attendance takes one tap a class.</span>' });
    else if (!st.termEnd) out.push({ rank: 5.6, icon: 'calendar', href: '#/attendance', html: 'Add your last teaching day. <span>Pulse then counts how many classes you can miss across the whole semester.</span>' });
    if (!firstSee()) out.push({ rank: 6, icon: 'calendar', href: '#/planner', html: 'Add your SEE paper dates. <span>The countdown and study plan work from them.</span>' });
    return out.sort(function (a, b) { return a.rank - b.rank; }).slice(0, 5);
  }
  /* The next paper still to come, or the first one entered */
  function firstSee() {
    var t = todayISO(), all = st.courses.map(function (c) { return P.examDate(st, c.code); }).filter(Boolean).sort();
    return all.filter(function (d) { return d >= t; })[0] || all[0] || st.seeStart || '';
  }
  function improvementNote(c) {
    var d = st.deadlines.filter(function (x) { return x.code === c.code && /improvement/i.test(x.title); })[0];
    return d ? '. The improvement test is ' + U.inDays(U.daysUntil(d.due)) : '';
  }

  /* Rail ------------------------------------------------------------- */
  function renderRail() {
    var u = S.user, n = (st.profile.name || '').trim();
    document.querySelector('[data-usn]').textContent = u ? (n.split(/\s+/)[0] || u.usn) : 'Guest';
    document.querySelector('[data-rail-courses]').innerHTML = st.courses.map(function (c) {
      var a = attState(c), ci = cieState(c);
      var risk = a.risk || (ci.short && !ci.pending);
      return '<li class="' + (risk ? 'is-risk' : '') + '"><a href="#/course/' + c.code + '" data-nav="course-' + c.code + '"><span>' + esc(c.short) + '</span><span class="mono">' + (a.pct == null ? '–' : fmt(a.pct, 0) + '%') + '</span></a></li>';
    }).join('');
    var kbd = document.querySelector('[data-kbd]');
    if (kbd) kbd.textContent = U.isMac() ? '⌘ K' : 'Ctrl K';
  }
  function setCurrent(key) {
    document.querySelectorAll('[data-nav]').forEach(function (a) {
      if (a.dataset.nav === key) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  var themeBtn = document.querySelector('[data-theme-btn]');
  function renderThemeBtn() {
    var light = st.prefs.theme === 'light';
    themeBtn.innerHTML = icon(light ? 'moon' : 'sun', 'icon-16');
    themeBtn.setAttribute('aria-label', light ? 'Switch to dark appearance' : 'Switch to light appearance');
  }
  themeBtn.addEventListener('click', function () {
    st.prefs.theme = st.prefs.theme === 'light' ? 'dark' : 'light';
    S.save(); U.applyTheme(st.prefs.theme); renderThemeBtn();
  });
  renderThemeBtn();

  /* TODAY: a bento of what matters this week ---------------------------- */
  function firstName() {
    var n = (st.profile.name || '').trim();
    return n ? n.split(/\s+/)[0] : null;
  }
  function greeting() {
    var h = new Date().getHours();
    var part = h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    var n = firstName();
    return n ? part + ', ' + esc(n) : part;
  }
  function viewToday() {
    setTitle('Today');
    var see = firstSee(), seeIn = U.daysUntil(see);
    var head =
      '<div class="page-head"><div>' +
        '<h1 class="grad-text">' + (st.prefs.examMode ? 'Exam mode' : greeting()) + '</h1>' +
        '<p class="meta">' + U.fmtDate(todayISO(), { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + esc(st.profile.usn) + ' · ' + esc(st.profile.branchShort) + ', semester ' + st.profile.semester + (see && seeIn >= 0 ? ' · SEE ' + U.inDays(seeIn) : '') + '</p>' +
      '</div><div class="page-tools">' +
        U.toggleMarkup('t-exam', 'Exam mode', st.prefs.examMode) +
        U.toggleMarkup('t-pct', 'Show as percentage', st.prefs.showPercent) +
      '</div></div>';

    if (st.prefs.examMode) { view.innerHTML = head + examMode(see); bindToday(); finishBento(); return; }

    if (!st.courses.length) {
      view.innerHTML = head + '<div class="grid bento">' +
        '<section class="tile span-8 tile-empty" aria-labelledby="em-h"><h2 id="em-h">Add your courses to start</h2>' +
        '<p>Pulse needs each course’s code, credits and whether it’s a lab. After that, log attendance and CIE marks as they come in, and this page fills with what to do next.</p>' +
        '<div class="row-actions"><a class="btn btn-primary" href="#/setup/3">Add my courses</a><a class="btn btn-ghost" href="#/calculator">Enter past SGPAs</a></div></section>' +
        cgTile('span-4') + '</div>';
      bindToday(); finishBento(); return;
    }

    var actions = nextActions();
    var html = head + '<div class="grid bento">';

    html += '<section class="tile span-7" aria-labelledby="next-h"><div class="tile-head"><h2 id="next-h">Do this next</h2><span class="meta">' + U.plural(actions.length, 'item') + '</span></div>' +
      (actions.length ? '<ul class="next-list">' + actions.map(function (a) {
        return '<li><a class="next-item' + (a.risk ? ' is-risk' : '') + '" href="' + a.href + '">' + icon(a.icon) + '<p>' + a.html + '</p>' + icon('chevron-right', 'chev') + '</a></li>';
      }).join('') + '</ul>' : '<p class="empty">Nothing urgent. Every course is above ' + st.rules.attendanceMinPct + '% and eligible for SEE.</p>') +
      '</section>';

    html += cgTile('span-5 row-2');
    html += todayClasses('span-7');
    html += seeTile('span-4');
    html += deadlinesTile('span-4', 5);
    html += aicteTile('span-4');
    html += '<section class="tile span-12" aria-labelledby="courses-h"><div class="tile-head"><h2 id="courses-h">Courses</h2>' +
      '<button type="button" class="btn btn-sm btn-ghost" data-hold data-hold-hint="Press and hold to clear every expected SEE score" data-reset-wi>' + icon('reset', 'icon-16') + 'Hold to clear what-if</button></div>' +
      '<div class="table-scroll"><table class="table ctable"><caption class="sr-only">Courses this semester with attendance, CIE and expected SEE</caption><thead><tr><th scope="col">Course</th><th scope="col">Attendance</th><th scope="col">CIE</th><th scope="col">Expected SEE, of 100</th><th scope="col" class="r">Grade</th></tr></thead><tbody>' +
      st.courses.map(courseRow).join('') + '</tbody></table></div></section>';

    html += '</div>';
    view.innerHTML = html;
    bindToday();
    finishBento();
  }
  function cgTile(span) {
    var c = cg(), p = projected(), n = st.semesters.filter(function (s) { return s.sgpa !== ''; }).length;
    var dx = st.courses.filter(function (x) { return !R.eligibility(st.rules, x).ok; });
    var cr = st.courses.reduce(function (a, x) { return a + (+x.credits || 0); }, 0);
    var next = p == null || c.value == null ? null : (c.value * c.credits + p * cr) / (c.credits + cr);
    return '<section class="tile ' + span + ' cg" aria-labelledby="cg-h"><div class="tile-head"><h2 id="cg-h">' + (st.prefs.showPercent ? 'Percentage' : 'CGPA') + '</h2><a href="#/calculator">Details</a></div>' +
      '<p class="cg-big num grad-text">' + (c.value == null ? '–' : showCg(c.value)) + '</p><p class="cg-cap">' + (n ? 'after ' + U.plural(n, 'semester') : 'Add your past SGPAs to see it') + '</p>' +
      '<canvas class="cg-board" data-cg-board role="img"></canvas>' +
      '<div class="cg-labels" aria-hidden="true">' + boardValues().map(function (v) { return '<span>' + v.label.replace('Sem ', 'S') + '</span>'; }).join('') + '</div>' +
      (st.courses.length ? '<dl class="cg-next"><div><dt>This semester, projected</dt><dd class="num" data-proj>' + (st.prefs.showPercent ? fmt(R.percent(st.rules, p)) + '%' : fmt(p)) + '</dd></div><div><dt>CGPA if it holds</dt><dd class="num" data-proj-cg>' + (next == null ? '–' : showCg(next)) + '</dd></div></dl>' : '') +
      (dx.length && p != null ? '<p class="cg-note">Counts ' + dx.map(function (x) { return esc(x.short); }).join(' and ') + ' as cleared. As things stand, this semester is ' + fmt(projected(false)) + '.</p>' : '') + '</section>';
  }
  function seeTile(span) {
    var see = firstSee();
    if (!see) return '<section class="tile ' + span + ' see-tile" aria-labelledby="see-h"><div class="tile-head"><h2 id="see-h">SEE countdown</h2></div>' +
      '<p class="ink-2 small">Add your first paper’s date when the exam timetable is out.</p>' +
      '<label class="field" style="margin-top:16px"><span>First SEE paper</span><input class="input" type="date" data-see-date></label></section>';
    var n = U.daysUntil(see), dots = '', paper = st.courses.filter(function (c) { return P.examDate(st, c.code) === see; })[0];
    for (var i = 0; i < 28; i++) dots += '<i class="' + (i < Math.min(28, n) ? 'on' : '') + '"></i>';
    return '<section class="tile ' + span + ' see-tile" aria-labelledby="see-h"><div class="tile-head"><h2 id="see-h">SEE countdown</h2><a href="#/planner">Study plan</a></div>' +
      (n < 0 ? '<p class="ink-2">Your papers are over. When the grade card comes, finish the semester and Pulse adds it to your CGPA.</p><div class="row-actions"><a class="btn btn-sm btn-ghost" href="#/finish">Finish the semester</a></div>'
        : '<div class="see-row"><p class="see-n num grad-text">' + n + '</p><p class="see-l">' + (n === 1 ? 'day' : 'days') + ' to ' + (paper ? esc(paper.short || paper.name) : 'the first paper') + '<br><span class="meta">' + U.fmtDate(see, { weekday: 'short', day: 'numeric', month: 'short' }) + '</span></p></div><div class="see-dots" aria-hidden="true">' + dots + '</div>') + '</section>';
  }
  /* bento finish: spotlight tiles, staggered entrance, mini billboard */
  function finishBento() {
    view.querySelectorAll('.tile').forEach(function (t, i) { t.classList.add('spot'); t.setAttribute('data-reveal', String(Math.min(i, 8) * 55)); });
    U.enhance(view);
    var cv = view.querySelector('[data-cg-board]');
    if (cv) {
      var vals = boardValues();
      cv.setAttribute('aria-label', 'SGPA by semester: ' + vals.map(function (v) { return v.label + ' ' + (v.value == null ? 'not taken' : fmt(v.value) + (v.projected ? ' projected' : '')); }).join(', '));
      board = new U.DotMatrix(cv, { rows: 20, groupCols: 4, intro: !quiet, fit: true }); board.set(vals);
    }
  }
  var board = null;
  function boardValues() {
    var out = st.semesters.filter(function (s) { return s.sgpa !== ''; }).map(function (s, i) { return { label: 'Sem ' + (i + 1), value: +s.sgpa }; });
    if (out.length < st.rules.totalSemesters) out.push({ label: 'Sem ' + (out.length + 1), value: projected(), projected: true });
    while (out.length < st.rules.totalSemesters) out.push({ label: 'Sem ' + (out.length + 1), value: null });
    return out;
  }
  function courseRow(c) {
    var a = attState(c), ci = cieState(c), res = R.result(st.rules, c, c.see);
    var o = outlook(c);
    var note = a.pct == null ? 'Nothing logged yet' : o && o.lost ? 'Can’t reach ' + st.rules.attendanceMinPct + '%' : a.risk ? 'Attend next ' + a.b.mustAttend + ' to recover' : o && o.left ? 'Can miss ' + o.spare + ' of ' + o.left + ' left' : a.b.canMiss === 0 ? 'No absences to spare' : 'Can miss ' + a.b.canMiss + ' more';
    return '<tr data-code="' + c.code + '">' +
      '<td class="c-name"><a href="#/course/' + c.code + '">' + esc(c.name) + '</a><span class="meta">' + c.code + ' · ' + U.plural(c.credits, 'credit') + (c.lab ? ' · lab' : '') + '</span></td>' +
      '<td class="c-att' + (a.risk ? ' is-risk' : '') + '"><span class="c-pct">' + (a.pct == null ? '–' : fmt(a.pct, 1) + '%') + '</span> <span class="meta">' + c.attended + '/' + c.held + '</span>' +
        '<div class="bar" aria-hidden="true"><span style="width:' + Math.min(100, a.pct || 0) + '%"></span><i style="left:' + st.rules.attendanceMinPct + '%"></i></div><p>' + note + '</p></td>' +
      '<td class="c-cie"><span class="num">' + fmt(ci.total, ci.total % 1 ? 1 : 0) + '/' + st.rules.cieMax + '</span><br>' +
        (ci.short && !ci.pending ? '<span class="pill-tag is-risk"><span class="dot"></span>Under ' + fmt(ci.need, 0) + '</span>' : ci.pending ? '<span class="meta">Marks pending</span>' : '<span class="meta">Eligible</span>') + '</td>' +
      '<td class="c-see"><div class="wi-slider"><label class="sr-only" for="see-' + c.code + '">Expected SEE for ' + esc(c.name) + '</label>' +
        '<input class="range' + (c.see == null ? ' is-unset' : '') + '" id="see-' + c.code + '" type="range" min="0" max="100" value="' + (c.see == null ? 50 : c.see) + '" style="--v:' + (c.see == null ? 0 : c.see) + '%"' + (res.code === 'DX' ? ' aria-describedby="dx-' + c.code + '"' : '') + '><output for="see-' + c.code + '">' + (c.see == null ? '–' : c.see) + '</output></div>' +
        (res.code === 'DX' ? '<span class="sr-only" id="dx-' + c.code + '">Not eligible for SEE, so the score does not count yet.</span>' : '') + '</td>' +
      '<td class="r" data-grade>' + gradeCell(res) + '</td></tr>';
  }
  function todayClasses(span) {
    var wd = new Date().getDay();
    var slots = st.timetable[wd] || [];
    var date = todayISO(), off = P.isHoliday(st, date);
    if (off) slots = [];
    var nm = nowMinutes();
    var body;
    if (!slots.length) {
      var next = null;
      for (var i = 1; i <= 7 && !next; i++) { var d = (wd + i) % 7; if ((st.timetable[d] || []).length) next = { day: d, slot: st.timetable[d][0] }; }
      var anyTT = Object.keys(st.timetable).some(function (d) { return (st.timetable[d] || []).length; });
      body = anyTT ? '<p class="empty">' + (off ? 'Day off.' : 'No classes today.') + (next && course(next.slot[2]) ? ' Next: ' + DAY_NAMES[next.day] + ' at ' + next.slot[0] + ', ' + esc(course(next.slot[2]).short) + '.' : '') + '</p>'
        : '<p class="empty">Add your timetable in the planner and today’s classes show up here, with a button to mark yourself present.</p><a class="btn btn-sm btn-ghost" href="#/planner">Add my timetable</a>';
    } else {
      body = '<ul class="classes">' + slots.map(function (s, i) {
        var c = course(s[2]); if (!c) return '';
        var isNow = nm >= toMin(s[0]) && nm < toMin(s[1]);
        var past = nm >= toMin(s[1]);
        var e = P.entryFor(st, { date: date, start: s[0], code: s[2] }), v = e && e.state;
        return '<li class="class-row' + (isNow ? ' is-now' : past ? ' is-past' : '') + '"><span class="class-time">' + s[0] + '<br>' + s[1] + '</span>' +
          '<div style="min-width:0"><p class="class-name" title="' + esc(c.name) + '">' + esc(c.short) + '</p><p class="class-room">' + esc(s[3]) + '</p></div>' +
          (v ? '<a class="class-done' + (v === 'absent' ? ' risk-text' : '') + '" href="#/attendance">' + icon(v === 'present' ? 'check' : 'x', 'icon-16') + (v === 'present' ? 'Present' : v === 'absent' ? 'Missed' : 'No class') + '</a>'
            : '<span class="class-act"><button type="button" class="btn btn-sm btn-ghost" data-hold data-hold-hint="Press and hold to mark yourself present" data-mark="' + i + '"><span class="long">Hold to mark present</span><span class="brief">Hold: present</span></button>' + (nm >= toMin(s[0]) ? '<button type="button" class="btn btn-sm btn-quiet" data-miss="' + i + '">Missed</button>' : '') + '</span>') +
          '</li>';
      }).join('') + '</ul>';
    }
    return '<section class="tile ' + (span || 'span-4') + '" aria-labelledby="tt-h"><div class="tile-head"><h2 id="tt-h">Today’s classes</h2><a href="#/attendance">Attendance</a></div>' + body + '</section>';
  }
  function deadlinesTile(span, limit) {
    var list = st.deadlines.slice().filter(function (d) { return U.daysUntil(d.due) >= 0; }).sort(function (a, b) { return a.due < b.due ? -1 : 1; }).slice(0, limit);
    return '<section class="tile ' + span + '" aria-labelledby="dl-h"><div class="tile-head"><h2 id="dl-h">Deadlines</h2><a href="#/planner">All</a></div>' +
      (list.length ? '<ul class="dl">' + list.map(function (d) {
        var n = U.daysUntil(d.due), c = d.code && course(d.code);
        return '<li class="' + (n <= 3 ? 'is-soon' : '') + '"><span class="dl-date"><strong>' + U.fmtDate(d.due, { day: 'numeric' }) + '</strong>' + U.fmtDate(d.due, { month: 'short' }) + '</span>' +
          '<div><p class="dl-title">' + esc(d.title) + '</p><p class="dl-meta">' + (c ? esc(c.short) + ' · ' : '') + U.inDays(n) + '</p></div></li>';
      }).join('') + '</ul>' : '<p class="empty">No deadlines ahead. Add one in the planner.</p>') + '</section>';
  }
  function aicteTile(span) {
    var target = aicteTarget(), sum = function (on) { return st.aicte.filter(function (a) { return !!a.signed === on; }).reduce(function (s, a) { return s + (+a.points || 0); }, 0); };
    var signed = sum(true), pend = sum(false);
    return '<section class="tile ' + span + '" aria-labelledby="ai-h"><div class="tile-head"><h2 id="ai-h">AICTE activity points</h2><a href="#/calculator" data-jump="aicte">' + (st.aicte.length ? 'Edit' : 'Add') + '</a></div>' +
      '<p class="figline"><span class="num">' + signed + '</span><span class="muted">of ' + target + ' signed off' + (signed >= target ? ', done' : '') + '</span></p>' + aicteDots(signed, pend, target) +
      (pend ? '<div class="legend"><span><i style="background:var(--data)"></i>Signed off</span><span><i style="background:var(--data-dim)"></i>Waiting for your proctor, ' + pend + '</span></div>' : '') + '</section>';
  }
  function examMode(see) {
    var seeIn = U.daysUntil(see), when = function (c) { return P.examDate(st, c.code) || '9'; };
    var rows = st.courses.slice().sort(function (a, b) { return when(a) < when(b) ? -1 : when(a) > when(b) ? 1 : 0; }).map(function (c) {
      var res = R.result(st.rules, c, c.see);
      var t = R.seeTargets(st.rules, c);
      var pick = function (l) { var x = t.filter(function (y) { return y.letter === l; })[0]; return x ? (x.reachable ? x.need : '–') : '–'; };
      return '<tr><td><a href="#/course/' + c.code + '">' + esc(c.short) + '</a> <span class="meta">' + (P.examDate(st, c.code) ? U.fmtDate(P.examDate(st, c.code), { weekday: 'short', day: 'numeric', month: 'short' }) : 'no date') + '</span></td>' +
        (res.code === 'DX' ? '<td colspan="4" class="risk-text">Not eligible yet: ' + (res.reason === 'cie' ? 'CIE short' : 'attendance short') + '</td>'
          : ['O', 'A+', 'A', 'B+'].map(function (l) { return '<td class="num' + (res.letter === l ? ' is-pick' : '') + '">' + pick(l) + '</td>'; }).join('')) +
        '<td class="num">' + (c.see == null ? '–' : c.see) + '</td></tr>';
    }).join('');
    return '<div class="grid">' +
      (see ? '<section class="tile span-5" aria-labelledby="cd-h"><h2 id="cd-h" class="sr-only">SEE countdown</h2><div class="countdown"><span class="num">' + Math.max(0, seeIn) + '</span><p>days to your next SEE paper<br><span class="meta">' + U.fmtDate(see, { weekday: 'long', day: 'numeric', month: 'long' }) + '</span></p></div>' : '<section class="tile span-5" aria-labelledby="cd-h"><h2 id="cd-h">SEE countdown</h2><p class="ink-2" style="margin-top:8px">Add your SEE paper dates in the planner.</p>') +
      '<div class="row-actions"><a class="btn btn-primary" href="#/planner">Make a study plan</a></div></section>' +
      '<section class="tile span-7" aria-labelledby="tg-h"><div class="tile-head"><h2 id="tg-h">SEE score you need, of 100</h2></div><div class="table-scroll"><table class="table targets-table"><thead><tr><th scope="col">Course</th><th scope="col">O</th><th scope="col">A+</th><th scope="col">A</th><th scope="col">B+</th><th scope="col">You expect</th></tr></thead><tbody>' + rows + '</tbody></table></div></section>' +
      '</div>';
  }
  function bindToday() {
    view.addEventListener('toggle', onTodayToggle);
    U.bindHold(view);
    view.querySelectorAll('[data-miss]').forEach(function (b) { b.addEventListener('click', function () { markSlot(+b.dataset.miss, 'absent'); }); });
    view.querySelectorAll('[data-jump]').forEach(function (a) { a.addEventListener('click', function () { jump = a.dataset.jump; }); });
  }
  var jump = null;
  function onTodayToggle(e) {
    var id = e.target.id;
    if (id === 't-exam') { st.prefs.examMode = e.detail.on; S.save(); render(); }
    else if (id === 't-pct') { st.prefs.showPercent = e.detail.on; S.save(); render(); }
  }

  /* Delegated events for all views -------------------------------------- */
  function onInput(e) {
    var t = e.target;
    if (t.classList.contains('range') && t.closest('tr[data-code]')) {
      var c = course(t.closest('tr').dataset.code);
      c.see = +t.value;
      t.classList.remove('is-unset');
      t.style.setProperty('--v', t.value + '%');
      t.nextElementSibling.textContent = t.value;
      t.closest('tr').querySelector('[data-grade]').innerHTML = gradeCell(R.result(st.rules, c, c.see));
      var mid = view.querySelector('[data-proj]'), nx = view.querySelector('[data-proj-cg]'), g = cg(), pr = projected(), cr = st.courses.reduce(function (a, x) { return a + (+x.credits || 0); }, 0);
      if (mid) mid.textContent = st.prefs.showPercent ? fmt(R.percent(st.rules, pr)) + '%' : fmt(pr);
      if (nx && g.value != null) nx.textContent = showCg((g.value * g.credits + pr * cr) / (g.credits + cr));
      if (board) board.set(boardValues());
      S.touch(); clearTimeout(view._t); view._t = setTimeout(S.save, 300);
    }
  }
  function onChange(e) {
    var t = e.target;
    if (t.hasAttribute('data-see-date') && t.value > '2020' && t.closest('.see-tile')) { st.seeStart = t.value; S.save(); render(); }
  }
  function onHold(e) {
    var t = e.target;
    if (t.hasAttribute('data-reset-wi')) {
      var prev = st.courses.map(function (c) { return c.see; });
      st.courses.forEach(function (c) { c.see = null; });
      S.save(); render();
      U.toast('Expected SEE scores cleared', { action: { label: 'Undo', run: function () { st.courses.forEach(function (c, i) { c.see = prev[i]; }); S.save(); render(); } } });
    }
    if (t.dataset.mark != null) markSlot(+t.dataset.mark, 'present');
    if (t.hasAttribute('data-mark-course')) markCourse(t.dataset.markCourse, true);
    if (t.hasAttribute('data-reset-all')) {
      var back = S.reset(); renderRail(); render();
      U.toast('This semester is cleared', { ms: 12000, action: { label: 'Undo', run: function () { back(); renderRail(); render(); } } });
    }
  }

  function markSlot(i, state) {
    var slot = (st.timetable[new Date().getDay()] || [])[i]; if (!slot) return;
    slot = { date: todayISO(), start: slot[0], code: slot[2] };
    var c = course(slot.code);
    P.setEntry(st, slot, state); S.save(); refresh();
    U.toast(c.short + (state === 'present' ? ' marked present' : ' marked missed') + ' · ' + fmt(R.attendancePct(c), 1) + '%', { action: { label: 'Undo', run: function () { P.setEntry(st, slot, null); S.save(); refresh(); } } });
  }
  function markCourse(code, present) {
    var c = course(code), open = P.slotsOn(st, todayISO()).filter(function (s) { return s.code === code && !P.entryFor(st, s); })[0];
    // a class on today's timetable is logged against its slot, so it can't be counted twice
    var e; if (open) P.setEntry(st, open, present ? 'present' : 'absent'); else e = S.markAttendance(c, present);
    S.save(); refresh();
    U.toast((present ? 'Marked present in ' : 'Logged an absence in ') + c.short + ' · ' + fmt(R.attendancePct(c), 1) + '%', { action: { label: 'Undo', run: function () {
      if (open) P.setEntry(st, open, null); else S.unmarkAttendance(c, e);
      S.save(); refresh();
    } } });
  }

  /* COURSES list ------------------------------------------------------- */
  var aim = null;
  function viewCourses() {
    setTitle('Courses');
    var credits = st.courses.reduce(function (s, c) { return s + (+c.credits || 0); }, 0);
    view.innerHTML = '<div class="page-head"><div><h1>Courses</h1><p class="meta">Semester ' + (st.profile.semester || '–') + ' · ' + U.plural(credits, 'credit') + '</p></div>' +
      (st.courses.length ? '<div class="page-btns"><a class="btn btn-ghost" href="#/setup/3">Edit courses</a><a class="btn btn-ghost" href="#/finish">Finish semester</a></div>' : '') + '</div>' +
      (st.courses.length ? '<div class="cards">' + st.courses.map(function (c) {
        var a = attState(c), ci = cieState(c), res = R.result(st.rules, c, c.see), risk = a.risk || (ci.short && !ci.pending);
        return '<a class="tile ccard" href="#/course/' + c.code + '"><div class="ccard-top"><div><h2>' + esc(c.name) + '</h2><p class="meta">' + c.code + '</p></div>' +
          (risk ? '<span class="pill-tag is-risk"><span class="dot"></span>' + (a.risk ? 'Attendance' : 'CIE') + '</span>' : '') + '</div>' +
          '<div class="stats"><div><p>Attendance</p><p class="' + (a.risk ? 'risk-text' : '') + '">' + (a.pct == null ? '–' : fmt(a.pct, 1) + '%') + '</p></div><div><p>CIE</p><p class="' + (ci.short && !ci.pending ? 'risk-text' : '') + '">' + fmt(ci.total, ci.total % 1 ? 1 : 0) + '/' + st.rules.cieMax + '</p></div><div><p>Grade</p><p class="' + (res.code === 'DX' || res.code === 'F' ? 'risk-text' : '') + '">' + res.letter + '</p></div></div></a>';
      }).join('') + '</div>' + aimTile(credits) : noCourses());
    var r = view.querySelector('#aim'); if (!r) return;
    r.addEventListener('input', function () { aim = +r.value; r.style.setProperty('--v', (aim - 4) / 6 * 100 + '%'); view.querySelector('[data-aim-v]').textContent = fmt(aim, 1); view.querySelector('[data-aim-out]').innerHTML = aimOut(); });
    view.addEventListener('click', function (e) {
      if (!e.target.closest('[data-aim-use]')) return;
      var plan = P.planSgpa(st.rules, st.courses, aim), prev = st.courses.map(function (c) { return c.see; });
      plan.rows.forEach(function (x) { course(x.code).see = x.need; }); S.save(); refresh('[data-aim-use]');
      U.toast('Set as your expected SEE scores', { action: { label: 'Undo', run: function () { st.courses.forEach(function (c, i) { c.see = prev[i]; }); S.save(); refresh(); } } });
    });
  }
  function aimTile(credits) {
    if (!credits) return '';
    if (aim == null) { var p = projected(); aim = Math.min(9.5, Math.max(5, Math.ceil((p == null ? 8 : p + 0.2) * 10) / 10)); }
    return '<section class="tile aim" aria-labelledby="aim-h"><div class="aim-in"><h2 id="aim-h">Aim for an SGPA</h2><p class="tile-note">Pulse finds the gentlest set of SEE scores that gets you there from the CIE marks you have.</p>' +
      '<p class="aim-v num grad-text" data-aim-v>' + fmt(aim, 1) + '</p><label class="sr-only" for="aim">Target SGPA</label><input class="range" id="aim" type="range" min="4" max="10" step="0.1" value="' + aim + '" style="--v:' + (aim - 4) / 6 * 100 + '%"></div><div data-aim-out aria-live="polite">' + aimOut() + '</div></section>';
  }
  function aimOut() {
    var plan = P.planSgpa(st.rules, st.courses, aim), blocked = st.courses.filter(function (c) { return !R.eligibility(st.rules, c).ok; }), pend = st.courses.some(function (c) { return cieState(c).pending; });
    if (!plan.ok) return '<p class="aim-no"><strong>' + fmt(aim, 1) + ' is out of reach this semester.</strong> With full marks in every paper, your CIE so far tops out at ' + fmt(plan.best) + '.' + (pend ? ' CIE marks still to come can raise that.' : '') + '</p>';
    return '<ul class="aim-list">' + plan.rows.map(function (x) {
      var c = course(x.code);
      return '<li><span>' + esc(c.short || c.name) + '</span><span class="aim-bar" aria-hidden="true"><i style="width:' + x.need + '%"></i></span><span class="num">' + x.need + '</span><span class="meta">' + x.letter + '</span></li>';
    }).join('') + '</ul><p class="tile-note">SEE score out of 100. Together they make ' + fmt(plan.sgpa) + '.' + (pend ? ' CIE marks still to come will lower these.' : '') + (blocked.length ? ' ' + blocked.map(function (c) { return esc(c.short); }).join(' and ') + ' must become eligible first.' : '') + '</p>' +
      '<div class="row-actions"><button type="button" class="btn btn-ghost" data-aim-use>Use as my expected scores</button></div>';
  }

  /* COURSE detail ------------------------------------------------------ */
  function viewCourse(code) {
    var c = course(code);
    if (!c) { view.innerHTML = '<div class="page-head"><div><a class="back" href="#/courses">' + icon('arrow-left', 'icon-16') + 'Courses</a><h1>Course not found</h1><p class="meta">No course with code ' + esc(code) + '. Pick one from the list, or add it in Settings.</p></div></div>'; return; }
    setTitle(c.short);
    var a = attState(c), ci = cieState(c), res = R.result(st.rules, c, c.see);
    var html = '<div class="page-head"><div><a class="back" href="#/courses">' + icon('arrow-left', 'icon-16') + 'Courses</a>' +
      '<h1>' + esc(c.name) + '</h1><p class="meta">' + c.code + ' · ' + U.plural(c.credits, 'credit') + ' · ' + (c.lab ? 'lab, CIE needs ' + st.rules.cieMinLabPct + '%' : 'theory, CIE needs ' + st.rules.cieMinTheoryPct + '%') + '</p></div>' +
      '<button type="button" class="btn btn-primary" data-hold data-hold-hint="Press and hold to mark yourself present" data-mark-course="' + c.code + '">Hold to mark present</button></div>';
    html += '<div class="grid">';

    // CIE breakdown
    html += '<section class="tile span-5" aria-labelledby="cie-h"><div class="tile-head"><h2 id="cie-h">CIE breakdown</h2><span class="meta">of ' + st.rules.cieMax + '</span></div><div class="cie-rows">' +
      Object.keys(c.cie).map(function (k) {
        var p = c.cie[k];
        return '<div class="cie-row"><label for="cie-' + k + '">' + esc(p.label) + '</label><input class="input" id="cie-' + k + '" type="number" inputmode="decimal" step="0.5" min="0" max="' + p.max + '" data-cie="' + k + '" value="' + (p.got == null ? '' : p.got) + '" placeholder="Pending"><span class="of">/ ' + p.max + '</span></div>';
      }).join('') +
      '</div><div class="cie-total"><span>Total</span><span class="num" data-cie-total>' + fmt(ci.total, ci.total % 1 ? 1 : 0) + ' / ' + R.cieMaxOf(c) + '</span></div>' +
      '<div data-cie-status>' + cieStatus(c) + '</div></section>';

    // What-if
    html += '<section class="tile span-7" aria-labelledby="wi-h"><div class="tile-head"><h2 id="wi-h">Grade what-if</h2><span class="meta">SEE of 100</span></div>' +
      '<div style="display:flex;gap:24px;align-items:center;flex-wrap:wrap"><p class="big-grade' + (res.code === 'DX' || res.code === 'F' ? ' is-dx' : '') + '" data-big-grade>' + res.letter + '</p>' +
      '<div style="flex:1;min-width:200px"><div class="wi-slider" style="display:flex;gap:12px;align-items:center"><label class="sr-only" for="see-one">Expected SEE score</label><input class="range' + (c.see == null ? ' is-unset' : '') + '" id="see-one" type="range" min="0" max="100" value="' + (c.see == null ? 50 : c.see) + '" style="--v:' + (c.see == null ? 0 : c.see) + '%"><output for="see-one" class="num" data-see-out>' + (c.see == null ? '–' : c.see) + '</output></div>' +
      '<p class="meta" data-total-line>' + totalLine(c) + '</p></div></div>' +
      '<div class="table-scroll" style="margin-top:16px"><table class="table targets-table"><thead><tr><th scope="col">Grade</th><th scope="col">Points</th><th scope="col">Total needed</th><th scope="col">SEE you need</th></tr></thead><tbody data-targets>' + targetRows(c) + '</tbody></table></div></section>';

    // Attendance heatmap
    html += '<section class="tile span-8" aria-labelledby="hm-h"><div class="tile-head"><h2 id="hm-h">Attendance</h2><span class="meta ' + (a.risk ? 'risk-text' : '') + '">' + c.attended + ' of ' + c.held + (a.pct == null ? '' : ' · ' + fmt(a.pct, 1) + '%') + '</span></div>' +
      heatmap(c) +
      '<div class="legend" style="margin-top:12px"><span><i style="background:var(--data)"></i>Present</span><span><i style="background:var(--risk)"></i>Absent</span><span><i style="box-shadow:inset 0 0 0 1px var(--line-2)"></i>Class not held</span></div>' +
      '<div class="status ' + (a.risk ? 'is-risk' : 'is-ok') + '">' + icon(a.risk ? 'alert' : 'check', 'icon-16') + '<span>' +
        attNote(c) + (outlook(c) && outlook(c).left && !outlook(c).lost ? (outlook(c).spare ? ' By your last class you can miss ' + outlook(c).spare + ' of the ' + outlook(c).left + ' left.' : ' Counting to your last class, you need all ' + outlook(c).left + ' left.') : '') +
      '</span></div>' +
      '<div class="att-actions"><button type="button" class="btn btn-sm btn-ghost" data-absent="' + c.code + '">Log an absence</button></div>' +
      '<div class="att-totals"><p class="meta">Totals so far, from your attendance record</p><div class="form-row">' +
      '<label class="field"><span>Classes held</span><input class="input" type="number" inputmode="numeric" min="0" data-att-total="held" value="' + c.held + '"></label>' +
      '<label class="field"><span>Classes attended</span><input class="input" type="number" inputmode="numeric" min="0" data-att-total="attended" value="' + c.attended + '"></label></div><p class="field-error" data-att-err hidden></p></div></section>';

    // Paper and help
    var ex = P.examDate(st, c.code), n = U.daysUntil(ex);
    html += '<section class="tile span-4" aria-labelledby="pp-h"><div class="tile-head"><h2 id="pp-h">SEE paper</h2><a href="#/planner">Planner</a></div>' +
      (ex && n >= 0 ? '<div class="see-row"><p class="see-n num grad-text">' + n + '</p><p class="see-l">' + (n === 1 ? 'day' : 'days') + ' to go<br><span class="meta">' + U.fmtDate(ex, { weekday: 'long', day: 'numeric', month: 'long' }) + ((st.exams[c.code] || {}).time ? ', ' + st.exams[c.code].time : '') + '</span></p></div>' : '<p class="ink-2 small">' + (ex ? 'This paper is done.' : 'No date yet. Add it in the planner when the exam timetable is out.') + '</p>') +
      '<div class="ask"><h3>Need to ask about this course?</h3><p class="tile-note">Start an email with your attendance and CIE already in it.</p><div class="ask-btns">' +
      [['condonation', 'Attendance condonation'], ['leave', 'Medical leave'], ['marks', 'A question about marks']].map(function (x) { return '<a class="btn btn-sm btn-ghost" href="#/write/' + x[0] + '/' + c.code + '">' + x[1] + '</a>'; }).join('') + '</div></div>' + requestList(c.code) + '</section>';

    html += '</div>';
    view.innerHTML = html;
    U.bindHold(view);

    view.querySelectorAll('[data-cie]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var p = c.cie[inp.dataset.cie];
        var v = inp.value === '' ? null : +inp.value;
        var bad = v != null && (isNaN(v) || v < 0 || v > p.max);
        inp.setAttribute('aria-invalid', bad);
        if (bad) return;
        p.got = v; S.save();
        var t = R.cieTotal(c);
        view.querySelector('[data-cie-total]').textContent = fmt(t, t % 1 ? 1 : 0) + ' / ' + R.cieMaxOf(c);
        view.querySelector('[data-cie-status]').innerHTML = cieStatus(c);
        refreshWhatIf(c);
        renderRail();
      });
    });
    var slider = view.querySelector('#see-one');
    slider.addEventListener('input', function () {
      c.see = +slider.value;
      slider.classList.remove('is-unset');
      slider.style.setProperty('--v', slider.value + '%');
      view.querySelector('[data-see-out]').textContent = slider.value;
      refreshWhatIf(c);
      S.touch(); clearTimeout(view._t); view._t = setTimeout(S.save, 300);
    });
    view.querySelector('[data-absent]').addEventListener('click', function () { markCourse(c.code, false); });
    view.querySelectorAll('[data-att-total]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var held = +view.querySelector('[data-att-total="held"]').value, att = +view.querySelector('[data-att-total="attended"]').value;
        var err = view.querySelector('[data-att-err]');
        if (isNaN(held) || isNaN(att) || held < 0 || att < 0 || att > held) { err.hidden = false; err.textContent = 'Attended can’t be more than held.'; inp.setAttribute('aria-invalid', 'true'); return; }
        err.hidden = true; inp.removeAttribute('aria-invalid');
        c.held = held; c.attended = att; c.asOf = todayISO(); S.save(); refresh();
      });
    });
    view.querySelectorAll('[data-copy-req]').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = st.requests[+b.dataset.copyReq];
        copy(r.type + ' request · ' + c.name + ' (' + c.code + ')\n' + st.profile.usn + '\n\n' + r.text, 'Request copied. Paste it into an email to your proctor.');
      });
    });
  }
  function cieStatus(c) {
    var ci = cieState(c);
    if (ci.pending && ci.short) return '<div class="status">' + icon('clock', 'icon-16') + '<span>Some marks are pending. You have ' + fmt(ci.total, ci.total % 1 ? 1 : 0) + ' so far and need ' + fmt(ci.need, 0) + ' to sit the SEE.</span></div>';
    if (ci.short) return '<div class="status is-risk">' + icon('alert', 'icon-16') + '<span>' + fmt(ci.need - ci.total, (ci.need - ci.total) % 1 ? 1 : 0) + ' marks short of the ' + fmt(ci.need, 0) + ' you need to sit the SEE' + improvementNote(c) + '.</span></div>';
    return '<div class="status is-ok">' + icon('check', 'icon-16') + '<span>Eligible for SEE. ' + fmt(ci.total - ci.need, ci.total % 1 ? 1 : 0) + ' marks above the ' + fmt(ci.need, 0) + ' line.</span></div>';
  }
  function totalLine(c) {
    var res = R.result(st.rules, c, c.see);
    if (res.code === '–') return 'Drag to set the SEE score you expect.';
    if (res.code === 'DX') return res.reason === 'cie' ? 'Not eligible for SEE yet: CIE is short.' : 'Not eligible for SEE yet: attendance is under ' + st.rules.attendanceMinPct + '%.';
    if (res.code === 'F') return 'Under the SEE pass mark of ' + Math.ceil(st.rules.seeMinPct / 100 * st.rules.seeWrittenFor) + '. Total ' + res.total + ' of 100.';
    return res.total + ' of 100 overall · ' + U.plural(res.points, 'grade point');
  }
  function targetRows(c) {
    var res = R.result(st.rules, c, c.see);
    return R.seeTargets(st.rules, c).map(function (t) {
      var band = R.sortedGrades(st.rules).filter(function (g) { return g.letter === t.letter; })[0];
      return '<tr class="' + (t.reachable ? '' : 'is-out') + '"><td class="' + (res.letter === t.letter ? 'is-pick' : '') + '">' + t.letter + '</td><td class="num">' + t.points + '</td><td class="num">' + band.min + '</td><td class="num">' + (t.reachable ? t.need : 'out of reach') + '</td></tr>';
    }).join('');
  }
  function refreshWhatIf(c) {
    var res = R.result(st.rules, c, c.see);
    var g = view.querySelector('[data-big-grade]');
    g.textContent = res.letter; g.classList.toggle('is-dx', res.code === 'DX' || res.code === 'F');
    view.querySelector('[data-total-line]').textContent = totalLine(c);
    view.querySelector('[data-targets]').innerHTML = targetRows(c);
  }
  function heatmap(c) {
    var log = S.attendanceLog(c);
    if (!log.length) return '<p class="empty">No classes logged in Pulse yet. Hold to mark present after each class, or log an absence, and each one shows up here as a dot.</p>';
    var map = {};
    // a day with two classes shows the worse of the two
    log.forEach(function (d) { var o = map[d.date]; map[d.date] = o === 'absent' || d.state === 'absent' ? 'absent' : o === 'present' || d.state === 'present' ? 'present' : 'holiday'; });
    var first = new Date(log[0].date + 'T00:00:00');
    first.setDate(first.getDate() - ((first.getDay() + 6) % 7)); // back to Monday
    var end = new Date(); end.setHours(0, 0, 0, 0);
    var cells = '';
    for (var d = new Date(first); d <= end; d.setDate(d.getDate() + 1)) {
      if (d.getDay() === 0) continue;
      var iso = S.isoDate(d), s = map[iso];
      var cls = s === 'present' ? 'cls' : s === 'absent' ? 'abs' : s === 'holiday' ? 'hol' : 'none';
      var label = U.fmtDate(iso, { weekday: 'short', day: 'numeric', month: 'short' }) + (s === 'present' ? ', present' : s === 'absent' ? ', absent' : s === 'holiday' ? ', class not held' : ', no class');
      cells += '<i class="' + cls + '" title="' + label + '"></i>';
    }
    return '<div class="heat-wrap"><div class="heat-days" aria-hidden="true"><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span></div>' +
      '<div class="heat" role="img" aria-label="Attendance calendar: ' + c.attended + ' classes present, ' + (c.held - c.attended) + ' absent">' + cells + '</div></div>';
  }
  function requestList(code) {
    var list = st.requests.map(function (r, i) { return { r: r, i: i }; }).filter(function (x) { return x.r.code === code; });
    if (!list.length) return '';
    return '<ul class="req-list">' + list.map(function (x) {
      return '<li><span>' + esc(x.r.type) + ' · <span class="muted">' + U.fmtDate(x.r.date) + '</span></span><button type="button" class="btn btn-sm btn-quiet" data-copy-req="' + x.i + '">' + icon('copy', 'icon-16') + 'Copy</button></li>';
    }).join('') + '</ul>';
  }
  function copy(text, msg) {
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { U.toast(msg); }, function () { U.toast('Couldn’t copy. Select the text and copy it by hand.'); });
    else U.toast('Couldn’t copy. Select the text and copy it by hand.');
  }

  var REC_Q = [['school', 'What was the name of your first school?'], ['pet', 'What was the name of your first pet?'], ['friend', 'What is your childhood best friend’s first name?'],
    ['street', 'What was the name of the street you grew up on?'], ['phone', 'What was the first phone you owned?'], ['dish', 'What dish did your family cook for festivals?'], ['custom', 'Write my own question']];
  function recoverySection(u) {
    return '<section class="set-section" aria-labelledby="s-rec"><div><h2 id="s-rec">Security question</h2><p>Pulse doesn’t send reset emails. If you forget your password, you reset it on the sign-in page by answering this question.</p></div>' +
      '<form class="acct-box" data-rec-form novalidate>' +
        '<p>' + (u.recoveryQuestion ? 'Your question: <strong class="rec-current">' + esc(u.recoveryQuestion) + '</strong>' : '<span class="risk-text">You haven’t set one, so you can’t reset a forgotten password yet.</span>') + '</p>' +
        '<label class="field"><span>' + (u.recoveryQuestion ? 'New question' : 'Question') + '</span><select class="input input-text" name="q"><option value="">Choose a question…</option>' + REC_Q.map(function (q) { return '<option value="' + q[0] + '">' + esc(q[1]) + '</option>'; }).join('') + '</select></label>' +
        '<label class="field" data-rec-custom hidden><span>Your question</span><input class="input input-text" name="custom" maxlength="140" autocomplete="off"><span class="meta">Anyone who types your USN on the reset page can see the question, so keep anything private out of it.</span></label>' +
        '<div class="form-row"><label class="field"><span>Answer</span><input class="input input-text" name="answer" maxlength="100" autocomplete="off" spellcheck="false"></label>' +
        '<label class="field"><span>Current password</span><input class="input input-text" type="password" name="pw" autocomplete="current-password"></label></div>' +
        '<p class="field-error" data-rec-err hidden></p>' +
        '<div class="row-actions" style="margin-top:0"><button class="btn btn-sm btn-ghost" type="submit">' + (u.recoveryQuestion ? 'Change question' : 'Save question') + '</button></div>' +
      '</form></section>';
  }
  function bindRecovery() {
    var f = view.querySelector('[data-rec-form]'); if (!f) return;
    var err = f.querySelector('[data-rec-err]');
    f.q.addEventListener('change', function () { f.querySelector('[data-rec-custom]').hidden = f.q.value !== 'custom'; });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var fail = function (m, el) { err.hidden = false; err.textContent = m; if (el) el.focus(); };
      if (!f.q.value) return fail('Choose a question.', f.q);
      if (f.q.value === 'custom' && f.custom.value.trim().length < 8) return fail('Write your own question, at least 8 characters.', f.custom);
      if (f.answer.value.replace(/[^\p{L}\p{N}]/gu, '').length < 3) return fail('Your answer needs at least 3 letters or numbers.', f.answer);
      if (!f.pw.value) return fail('Enter your current password to confirm.', f.pw);
      err.hidden = true;
      var btn = f.querySelector('button[type="submit"]'); btn.disabled = true;
      fetch('/api/recovery', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recoveryQuestion: f.q.value, recoveryCustom: f.custom.value.trim(), recoveryAnswer: f.answer.value, currentPassword: f.pw.value }) })
        .then(function (r) { return r.json().then(function (j) { j.status = r.status; return j; }); })
        .then(function (r) {
          btn.disabled = false;
          if (r.status !== 200) return fail(r.error || 'Couldn’t save. Try again.', r.field === 'currentPassword' ? f.pw : null);
          if (S.user) S.user.recoveryQuestion = r.question;
          U.toast('Security question saved'); render();
        }, function () { btn.disabled = false; fail('Can’t reach the Pulse server. Check your connection and try again.'); });
    });
  }
  function accountSection() {
    var u = S.user;
    if (!u) return '<section class="set-section" aria-labelledby="s-acct"><div><h2 id="s-acct">Account</h2><p>Without an account your data lives only in this browser.</p></div><div class="acct-box">' +
      '<p>Create a free account with your USN to keep your semester across phones and laptops.</p><div class="row-actions"><a class="btn btn-primary" href="login.html">Create an account</a><a class="btn btn-ghost" href="login.html#signin">Sign in</a></div></div></section>';
    return '<section class="set-section" aria-labelledby="s-acct"><div><h2 id="s-acct">Account</h2><p>Signed in. Changes save to the Pulse server a moment after you make them.</p></div><div class="acct-box">' +
      '<p class="acct-who"><span class="acct-av" aria-hidden="true">' + esc((u.name || '?').trim().charAt(0).toUpperCase()) + '</span><span><strong>' + esc(u.name) + '</strong><br><span class="meta">' + esc(u.usn) + ' · member since ' + U.fmtDate(u.createdAt.slice(0, 10), { month: 'long', year: 'numeric' }) + '</span></span></p>' +
      '<div class="row-actions"><button type="button" class="btn btn-ghost" data-signout>Sign out</button>' +
      '<button type="button" class="btn btn-ghost hold-danger" data-hold data-hold-hint="Press and hold to delete your account and its saved data" data-delete-acct>' + icon('trash', 'icon-16') + 'Hold to delete account</button></div></div></section>' +
      (u.google ? '' : recoverySection(u));
  }

  /* SETTINGS ----------------------------------------------------------- */
  function viewSettings() {
    setTitle('Settings');
    var r = st.rules, p = st.profile;
    var num = function (key, label, step) {
      return '<label class="field"><span>' + label + '</span><input class="input" type="number" step="' + (step || 1) + '" data-rule="' + key + '" value="' + r[key] + '"></label>';
    };
    var html = '<div class="page-head"><div><h1>Settings</h1><p class="meta">' + (S.user ? 'Saved to your account and this browser' : 'Saved in this browser only') + '</p></div></div>';
    html += accountSection();
    var teachersHtml = teachersSection();

    html += '<section class="set-section" aria-labelledby="s-prof"><div><h2 id="s-prof">Profile</h2><p>Used on your dashboard and at the end of emails you write here.</p></div><div class="form-grid"><div class="form-row">' +
      '<label class="field"><span>Name</span><input class="input input-text" data-prof="name" autocomplete="name" value="' + esc(p.name) + '"></label>' +
      '<label class="field"><span>USN</span><input class="input" value="' + esc(p.usn) + '" disabled></label></div>' +
      '<label class="field"><span>Branch</span><select class="input input-text" data-prof="branchShort"><option value="">Choose your branch…</option>' + R.BRANCHES.map(function (b) { return '<option value="' + b[0] + '"' + (p.branchShort === b[0] ? ' selected' : '') + '>' + esc(b[1]) + '</option>'; }).join('') + '</select></label><div class="form-row">' +
      '<label class="field"><span>Section</span><input class="input" data-prof="section" maxlength="4" value="' + esc(p.section) + '"></label>' +
      '<label class="field"><span>Semester</span><input class="input" type="number" min="1" max="8" data-prof="semester" value="' + (p.semester || '') + '"></label>' +
      '<label class="field"><span>Entry</span><select class="input input-text" data-prof="entry"><option value="regular"' + (p.entry === 'regular' ? ' selected' : '') + '>Regular</option><option value="lateral"' + (p.entry === 'lateral' ? ' selected' : '') + '>Lateral</option></select></label></div>' +
      '<div class="form-row"><label class="field"><span>Proctor’s name</span><input class="input input-text" data-prof="proctorName" value="' + esc(p.proctorName) + '"></label>' +
      '<label class="field"><span>Proctor’s email</span><input class="input input-text" type="email" data-prof="proctorEmail" value="' + esc(p.proctorEmail) + '"></label></div></div></section>';

    html += teachersHtml;
    html += '<section class="set-section" aria-labelledby="s-app"><div><h2 id="s-app">Appearance</h2><p>Motion follows your system’s reduced-motion setting.</p></div><div class="page-tools" style="align-content:start">' +
      U.toggleMarkup('s-light', 'Light appearance', st.prefs.theme === 'light') + U.toggleMarkup('s-pct', 'Show CGPA as percentage', st.prefs.showPercent) + '</div></section>';

    html += '<section class="set-section" aria-labelledby="s-courses"><div><h2 id="s-courses">Courses this semester</h2><p>Code, name, credits, and whether it’s a lab. Labs need ' + r.cieMinLabPct + '% CIE to sit the SEE.</p></div><div><div data-course-edit>' +
      st.courses.map(function (c, i) {
        return '<div class="course-edit" data-ci="' + i + '"><label class="sr-only" for="ce-code-' + i + '">Course code</label><input class="input ce-code" id="ce-code-' + i + '" data-ce="code" value="' + esc(c.code) + '" spellcheck="false">' +
          '<label class="sr-only" for="ce-name-' + i + '">Course name</label><input class="input input-text" id="ce-name-' + i + '" data-ce="name" value="' + esc(c.name) + '">' +
          '<label class="sr-only" for="ce-cr-' + i + '">Credits</label><input class="input" id="ce-cr-' + i + '" type="number" min="0" max="10" data-ce="credits" value="' + c.credits + '">' +
          U.toggleMarkup('ce-lab-' + i, 'Lab', c.lab) +
          '<button type="button" class="btn btn-sm btn-icon btn-quiet" data-ce-del="' + i + '" aria-label="Remove ' + esc(c.name) + '">' + icon('trash', 'icon-16') + '</button></div>';
      }).join('') + '</div><div class="row-actions"><button type="button" class="btn btn-sm btn-ghost" data-ce-add>' + icon('plus', 'icon-16') + 'Add a course</button><a class="btn btn-sm btn-ghost" href="#/setup/3" data-edit-cie>Edit CIE parts</a></div></div></section>';

    html += '<section class="set-section" aria-labelledby="s-rules"><div><h2 id="s-rules">Academic rules</h2><p>BMSCE values by default. Change any of them to match your batch’s rule book and every number in Pulse follows.</p></div><div class="form-grid">' +
      '<div class="form-row">' + num('attendanceMinPct', 'Minimum attendance, %') + num('cieMinTheoryPct', 'CIE to sit SEE, theory %') + num('cieMinLabPct', 'CIE to sit SEE, lab %') + '</div>' +
      '<div class="form-row">' + num('cieMax', 'CIE out of') + num('seeMax', 'SEE weight') + num('seeWrittenFor', 'SEE paper out of') + num('seeMinPct', 'SEE pass mark, %') + '</div>' +
      '<div class="form-row">' + num('percentFactor', 'Percentage conversion factor', 0.01) + num('aictePointsRegular', 'AICTE points, regular') + num('aictePointsLateral', 'AICTE points, lateral') + num('totalSemesters', 'Semesters in the degree') + '</div>' +
      '<p class="field-error" data-rule-err hidden></p>' +
      '<div class="table-scroll"><table class="table band-table"><caption class="sr-only">Grade bands</caption><thead><tr><th scope="col">Grade</th><th scope="col">Points</th><th scope="col">Total from</th></tr></thead><tbody>' +
      R.sortedGrades(r).map(function (g) {
        var i = r.grades.indexOf(g);
        return '<tr><th scope="row" style="font-weight:500;text-align:left">' + esc(g.letter) + '</th><td><label class="sr-only" for="gp-' + i + '">' + g.letter + ' grade points</label><input class="input" id="gp-' + i + '" type="number" min="0" max="10" data-band="' + i + '" data-bk="points" value="' + g.points + '"></td>' +
          '<td><label class="sr-only" for="gm-' + i + '">' + g.letter + ' lowest total</label><input class="input" id="gm-' + i + '" type="number" min="0" max="100" data-band="' + i + '" data-bk="min" value="' + g.min + '"' + (g.min === 0 ? ' disabled' : '') + '></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="row-actions"><button type="button" class="btn btn-sm btn-ghost" data-rules-reset>' + icon('reset', 'icon-16') + 'Restore BMSCE defaults</button></div></div></section>';

    html += '<section class="set-section" aria-labelledby="s-data"><div><h2 id="s-data">Your data</h2><p>Export attendance and CIE marks as CSV, or import the same columns back. Rows only need a code plus the columns you’re changing.</p></div><div>' +
      '<div class="row-actions" style="margin-top:0"><button type="button" class="btn btn-sm btn-ghost" data-export>' + icon('download', 'icon-16') + 'Export as CSV</button>' +
      '<button type="button" class="btn btn-sm btn-ghost" data-copy-csv>' + icon('copy', 'icon-16') + 'Copy as CSV</button>' +
      '<label class="btn btn-sm btn-ghost" style="cursor:pointer">' + icon('upload', 'icon-16') + 'Import a CSV file<input type="file" accept=".csv,text/csv" data-import class="sr-only"></label></div>' +
      '<div class="import-msg" data-import-msg aria-live="polite"></div>' +
      '<div class="row-actions"><button type="button" class="btn btn-sm btn-ghost" data-backup>' + icon('download', 'icon-16') + 'Download a backup</button><label class="btn btn-sm btn-ghost" style="cursor:pointer">' + icon('upload', 'icon-16') + 'Restore a backup<input type="file" accept=".json,application/json" data-restore class="sr-only"></label></div><p class="meta" style="margin-top:8px">A backup holds everything in Pulse, past semesters included.</p>' +
      '<div class="row-actions" style="margin-top:32px"><button type="button" class="btn btn-sm btn-ghost hold-danger" data-hold data-hold-hint="Press and hold to clear this semester’s courses, marks and attendance" data-reset-all>' + icon('reset', 'icon-16') + 'Hold to clear this semester</button></div>' +
      '<p class="meta" style="margin-top:8px">This removes the current semester’s courses, marks, attendance, timetable and deadlines. Past semesters, AICTE points, backlogs, teachers and rules stay. If the semester is over, <a href="#/finish">finish it</a> instead and its SGPA joins your CGPA.</p></div></section>';

    view.innerHTML = html;
    U.bindHold(view);
    bindTeachers();
    bindRecovery();
    var so = view.querySelector('[data-signout]');
    if (so) so.addEventListener('click', function () { so.disabled = true; S.logout().then(function () { location.href = 'login.html#signin'; }); });
    var del = view.querySelector('[data-delete-acct]');
    if (del) del.addEventListener('hold', function () {
      fetch('/api/account', { method: 'DELETE', credentials: 'same-origin' }).then(function (r) {
        if (r.ok) { U.toast('Your account and its data are deleted'); S.logout().then(function () { setTimeout(function () { location.href = 'home.html'; }, 700); }); }
        else U.toast('Couldn’t delete the account. Try again in a moment.');
      }, function () { U.toast('Can’t reach the Pulse server. Check your connection and try again.'); });
    });

    view.querySelectorAll('[data-prof]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var k = inp.dataset.prof;
        p[k] = k === 'semester' ? Math.max(1, Math.min(8, +inp.value || 1)) : inp.value.trim();
        if (k === 'branchShort') { var bb = R.BRANCHES.filter(function (x) { return x[0] === p.branchShort; })[0]; p.branch = bb ? bb[1] : ''; }
        if (k === 'usn') p.usn = p.usn.toUpperCase();
        S.save(); renderRail();
      });
    });
    view.addEventListener('toggle', function (e) {
      var id = e.target.id;
      if (id === 's-light') { st.prefs.theme = e.detail.on ? 'light' : 'dark'; S.save(); U.applyTheme(st.prefs.theme); renderThemeBtn(); }
      else if (id === 's-pct') { st.prefs.showPercent = e.detail.on; S.save(); }
      else if (id.indexOf('ce-lab-') === 0) { st.courses[+id.slice(7)].lab = e.detail.on; S.save(); renderRail(); }
    });
    var ce = view.querySelector('[data-course-edit]');
    ce.addEventListener('change', function (e) {
      var row = e.target.closest('[data-ci]'); if (!row || !e.target.dataset.ce) return;
      var c = st.courses[+row.dataset.ci], k = e.target.dataset.ce;
      if (k === 'code') {
        var v = cleanCode(e.target.value);
        if (!v || st.courses.some(function (x) { return x !== c && x.code === v; })) { U.toast('Each course needs its own code. That one is empty or taken.'); e.target.value = c.code; return; }
        Object.keys(st.timetable).forEach(function (d) { st.timetable[d].forEach(function (s) { if (s[2] === c.code) s[2] = v; }); });
        st.deadlines.forEach(function (d) { if (d.code === c.code) d.code = v; });
        if (st.exams[c.code]) { st.exams[v] = st.exams[c.code]; delete st.exams[c.code]; }
        if (st.plan.weak[c.code]) { st.plan.weak[v] = st.plan.weak[c.code]; delete st.plan.weak[c.code]; }
        c.code = v;
      } else if (k === 'credits') c.credits = Math.max(0, +e.target.value || 0);
      else { c.name = e.target.value.trim() || c.name; c.short = c.short || c.name.split(' ')[0]; }
      S.save(); renderRail();
    });
    ce.addEventListener('click', function (e) {
      var b = e.target.closest('[data-ce-del]'); if (!b) return;
      var i = +b.dataset.ceDel, removed = st.courses.splice(i, 1)[0];
      S.save(); renderRail(); render();
      U.toast('Removed ' + removed.short, { action: { label: 'Undo', run: function () { st.courses.splice(i, 0, removed); S.save(); renderRail(); render(); } } });
    });
    view.querySelector('[data-ce-add]').addEventListener('click', function () {
      st.courses.push(S.newCourse({ credits: null }));
      S.save(); location.hash = '#/setup/3';
    });

    var ruleErr = view.querySelector('[data-rule-err]');
    view.querySelectorAll('[data-rule]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var v = +inp.value;
        if (inp.value === '' || isNaN(v) || v < 0) { ruleErr.hidden = false; ruleErr.textContent = 'Rules need a number of 0 or more. ' + inp.previousElementSibling.textContent + ' was put back.'; inp.value = r[inp.dataset.rule]; return; }
        if (/Pct$/.test(inp.dataset.rule) && v > 100) { ruleErr.hidden = false; ruleErr.textContent = 'Percentages go up to 100.'; inp.value = r[inp.dataset.rule]; return; }
        ruleErr.hidden = true; r[inp.dataset.rule] = v; S.save(); renderRail();
      });
    });
    view.querySelectorAll('[data-band]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var v = +inp.value; if (inp.value === '' || isNaN(v) || v < 0) { inp.value = r.grades[+inp.dataset.band][inp.dataset.bk]; return; }
        r.grades[+inp.dataset.band][inp.dataset.bk] = v; S.save(); renderRail();
      });
    });
    view.querySelector('[data-rules-reset]').addEventListener('click', function () {
      var prev = R.clone(st.rules);
      st.rules = R.clone(R.DEFAULT_RULES); S.save(); renderRail(); render();
      U.toast('Rules are back to the BMSCE defaults', { action: { label: 'Undo', run: function () { st.rules = prev; S.save(); renderRail(); render(); } } });
    });

    view.querySelector('[data-export]').addEventListener('click', function () { download('pulse-' + st.profile.usn + '-sem' + st.profile.semester + '.csv', S.toCSV(), 'text/csv'); });
    view.querySelector('[data-backup]').addEventListener('click', function () { download('pulse-backup-' + todayISO() + '.json', S.backup(), 'application/json'); });
    view.querySelector('[data-restore]').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return; e.target.value = '';
      if (f.size > 1024 * 1024) { U.toast('That file is too big to be a Pulse backup.'); return; }
      f.text().then(function (text) {
        var r = S.restore(text);
        if (r.error) { U.toast(r.error, { ms: 6000 }); return; }
        U.applyTheme(st.prefs.theme); renderThemeBtn(); refresh();
        U.toast('Backup restored', { ms: 12000, action: { label: 'Undo', run: function () { r.undo(); refresh(); } } });
      });
    });
    view.querySelector('[data-copy-csv]').addEventListener('click', function () { copy(S.toCSV(), 'CSV copied. Paste it into a spreadsheet.'); });
    view.querySelector('[data-import]').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var msg = view.querySelector('[data-import-msg]');
      if (f.size > 1024 * 1024) { msg.innerHTML = '<p class="risk-text">That file is over 1&nbsp;MB. Export from Pulse to see the columns it expects.</p>'; return; }
      f.text().then(function (text) {
        var res = S.importCSV(text);
        msg.innerHTML = '<p>' + (res.updated ? 'Updated ' + U.plural(res.updated, 'value') + '.' : 'Nothing was updated.') + '</p>' +
          (res.errors.length ? '<ul>' + res.errors.slice(0, 8).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '');
        renderRail();
        e.target.value = '';
      });
    });
  }

  /* WRITE TO A TEACHER ---------------------------------------------------- */
  var DOMAIN = 'bmsce.ac.in';
  function teacherContacts() {
    var p = st.profile, list = [];
    if (p.proctorEmail) list.push({ name: p.proctorName || 'Proctor', email: p.proctorEmail, proctor: true });
    (p.teachers || []).forEach(function (t) { if (!list.some(function (x) { return x.email === t.email; })) list.push(t); });
    return list;
  }
  var TEMPLATES = {
    condonation: function (c) { return ['Attendance condonation request: ' + c.name, 'Dear Sir/Madam,\n\nMy attendance in ' + c.name + ' (' + c.code + ') is short of ' + st.rules.attendanceMinPct + '%. I missed classes on [dates] because [reason]. I can share [documents].\n\nPlease let me know if condonation is possible and what I should submit.']; },
    leave: function (c) { return ['Medical leave: ' + c.name, 'Dear Sir/Madam,\n\nI was unwell and could not attend ' + c.name + ' (' + c.code + ') from [date] to [date]. I have a medical certificate and can submit it.\n\nPlease let me know how my attendance for these days will be handled.']; },
    marks: function (c) { return ['Question about my CIE marks: ' + c.name, 'Dear Sir/Madam,\n\nI have a question about my marks for [test or assignment] in ' + c.name + ' (' + c.code + ').\n\n[Your question]']; }
  };
  function viewWrite(kind, code) {
    setTitle('Write to a teacher');
    var u = S.user || {}, contacts = teacherContacts();
    var canSend = !!u.canMail;
    var html = '<div class="page-head"><div><h1>Write to a teacher</h1><p class="meta">' +
      (canSend ? 'Sends from ' + esc(u.email) : 'Opens in your mail app') + '</p></div></div>' +
      '<div class="grid"><section class="tile span-8 write" aria-labelledby="w-h"><h2 id="w-h" class="sr-only">New message</h2>' +
      '<form class="form-grid" data-write novalidate>' +
        '<label class="field"><span>To</span><input class="input input-text" type="email" name="to" list="w-contacts" autocomplete="off" placeholder="name@' + DOMAIN + '" required>' +
        '<datalist id="w-contacts">' + contacts.map(function (c) { return '<option value="' + esc(c.email) + '">' + esc(c.name) + '</option>'; }).join('') + '</datalist></label>' +
        '<label class="field"><span>Subject</span><input class="input input-text" name="subject" maxlength="150" required></label>' +
        '<label class="field"><span>Message</span><textarea class="textarea" name="text" rows="9" maxlength="8000" required></textarea></label>' +
        (st.courses.length ? '<div class="w-attach"><label class="field"><span>Add a summary of <span class="muted">(optional)</span></span><select class="input input-text" name="course"><option value="">No summary</option>' +
          st.courses.map(function (c) { return '<option value="' + esc(c.code) + '">' + esc(c.name) + '</option>'; }).join('') + '</select></label>' +
          '<p class="meta">Adds your attendance and CIE for that course to the end of the message.</p></div>' : '') +
        '<p class="field-error" data-w-err role="alert" hidden></p>' +
        '<div class="row-actions">' + (canSend
          ? '<button type="button" class="btn btn-primary" data-hold data-hold-hint="Press and hold to send" data-w-send>' + icon('send', 'icon-16') + 'Hold to send</button>'
          : '<button type="submit" class="btn btn-primary">' + icon('send', 'icon-16') + 'Open in my mail app</button>') +
        '</div></form></section>' +
      '<aside class="tile span-4" aria-labelledby="w-c"><div class="tile-head"><h2 id="w-c">Your teachers</h2><a href="#/settings">Edit</a></div>' +
        (contacts.length ? '<ul class="w-list">' + contacts.map(function (c) {
          return '<li><button type="button" class="w-pick" data-pick="' + esc(c.email) + '"><strong>' + esc(c.name) + (c.proctor ? ' <span class="meta">proctor</span>' : '') + '</strong><span class="meta">' + esc(c.email) + '</span></button></li>';
        }).join('') + '</ul>' : '<p class="empty">Add your proctor and teachers in Settings to pick them here. You can also type any @' + DOMAIN + ' address.</p>') +
        (canSend ? '' : u.google ? '<div class="w-allow"><p class="meta">To send straight from ' + esc(u.email) + ', allow Pulse to send email for you. Google will ask you to confirm.</p><a class="btn btn-sm btn-ghost" href="/auth/google?mail=1">Allow sending from my college email</a></div>' : '<p class="meta" style="margin-top:16px">Sign in with your @' + DOMAIN + ' Google account to send straight from your college address.</p>') +
      '</aside></div>';
    view.innerHTML = html;
    U.bindHold(view);
    var f = view.querySelector('[data-write]'), err = view.querySelector('[data-w-err]');
    var about = code && course(code);
    if (about && Object.prototype.hasOwnProperty.call(TEMPLATES, kind)) {
      var tpl = TEMPLATES[kind](about); f.subject.value = tpl[0]; f.text.value = tpl[1]; f.course.value = about.code;
      if (st.profile.proctorEmail) f.to.value = st.profile.proctorEmail;
    }
    view.querySelectorAll('[data-pick]').forEach(function (b) { b.addEventListener('click', function () { f.to.value = b.dataset.pick; f.subject.focus(); }); });
    function compose() {
      var to = f.to.value.trim().toLowerCase(), subject = f.subject.value.trim(), text = f.text.value;
      var bad = !/^[^\s@]+@[^\s@]+$/.test(to) ? ['to', 'Enter the teacher’s email address.'] : !to.endsWith('@' + DOMAIN) ? ['to', 'Pulse sends only to @' + DOMAIN + ' addresses.'] : !subject ? ['subject', 'Add a subject.'] : !text.trim() ? ['text', 'Write the message first.'] : /\[(dates?|reason|documents|test or assignment|Your question)\]/.test(text) ? ['text', 'Fill in the parts in [square brackets] first.'] : null;
      [f.to, f.subject, f.text].forEach(function (x) { x.removeAttribute('aria-invalid'); });
      if (bad) { err.hidden = false; err.textContent = bad[1]; f[bad[0]].setAttribute('aria-invalid', 'true'); f[bad[0]].focus(); return null; }
      err.hidden = true;
      var c = f.course && f.course.value ? course(f.course.value) : null;
      if (c) {
        var a = attState(c), ci = cieState(c);
        text += '\n\n— ' + c.name + ' (' + c.code + ')\nAttendance: ' + c.attended + ' of ' + c.held + (a.pct != null ? ' (' + fmt(a.pct, 1) + '%)' : '') +
          '\nCIE so far: ' + fmt(ci.total, ci.total % 1 ? 1 : 0) + ' of ' + R.cieMaxOf(c) + (ci.pending ? ' (some marks pending)' : '');
      }
      text += '\n\n' + st.profile.name + (st.profile.usn ? '\n' + st.profile.usn : '') + (st.profile.branch ? '\n' + st.profile.branch + (st.profile.semester ? ', semester ' + st.profile.semester : '') : '');
      return { to: to, subject: subject, text: text };
    }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var m = compose(); if (!m) return;
      location.href = 'mailto:' + encodeURIComponent(m.to) + '?subject=' + encodeURIComponent(m.subject) + '&body=' + encodeURIComponent(m.text);
    });
    var sendBtn = view.querySelector('[data-w-send]');
    if (sendBtn) sendBtn.addEventListener('hold', function () {
      var m = compose(); if (!m) return;
      sendBtn.disabled = true; sendBtn.lastChild.nodeValue = 'Sending…';
      fetch('/api/mail', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(m) })
        .then(function (r) { return r.json().then(function (j) { j.status = r.status; return j; }); })
        .then(function (r) {
          sendBtn.disabled = false;
          if (r.status === 200) { U.toast('Sent to ' + m.to); if (location.hash !== '#/write') location.hash = '#/write'; else render(); return; }
          err.hidden = false; err.textContent = r.error || 'Couldn’t send. Try again.';
          if (r.reauth) err.innerHTML = esc(r.error) + ' <a href="/auth/google?mail=1">Sign in with Google again</a>.';
          if (r.field && f[r.field]) f[r.field].setAttribute('aria-invalid', 'true');
          render.last = null;
        }, function () { sendBtn.disabled = false; err.hidden = false; err.textContent = 'Can’t reach the Pulse server. Check your connection and try again.'; });
    });
  }

  /* Settings: teachers and sharing */
  function teachersSection() {
    var p = st.profile, shares = p.shareWith || [], list = teacherContacts();
    return '<section class="set-section" aria-labelledby="s-teach"><div><h2 id="s-teach">Teachers</h2><p>Save the teachers you write to. Turn on sharing and that teacher sees your attendance and CIE standing when they sign in to Pulse with their college Google account. Nothing else is shared.</p></div><div class="acct-box">' +
      (list.length ? '<ul class="checks">' + list.map(function (t) {
        var on = shares.indexOf(t.email) !== -1;
        return '<li><span><strong style="font-weight:500">' + esc(t.name) + '</strong> <span class="muted">· ' + esc(t.email) + (t.proctor ? ' · proctor' : '') + '</span></span>' +
          '<span style="display:inline-flex;gap:8px;align-items:center">' + U.toggleMarkup('sh-' + list.indexOf(t), 'Share with ' + t.name, on) +
          (t.proctor ? '' : '<button type="button" class="btn btn-sm btn-icon btn-quiet" data-del-teacher="' + esc(t.email) + '" aria-label="Remove ' + esc(t.name) + '">' + icon('x', 'icon-16') + '</button>') + '</span></li>';
      }).join('') + '</ul>' : '<p class="empty">No teachers saved yet. Your proctor shows up here once you add them in Profile.</p>') +
      '<form class="tt-form" data-add-teacher novalidate style="margin-top:0;border-top:0;padding-top:0"><div class="form-row">' +
        '<label class="field"><span>Teacher’s name</span><input class="input input-text" name="name" maxlength="60" autocomplete="off"></label>' +
        '<label class="field"><span>Email</span><input class="input input-text" type="email" name="email" placeholder="name@' + DOMAIN + '" autocomplete="off"></label></div>' +
        '<p class="field-error" data-teach-err hidden></p><div class="row-actions" style="margin-top:0"><button class="btn btn-sm btn-ghost" type="submit">' + icon('plus', 'icon-16') + 'Save teacher</button></div></form>' +
      '</div></section>';
  }
  function bindTeachers() {
    var p = st.profile, list = teacherContacts();
    view.addEventListener('toggle', function (e) {
      if (e.target.id.indexOf('sh-') !== 0) return;
      var t = list[+e.target.id.slice(3)]; if (!t) return;
      p.shareWith = (p.shareWith || []).filter(function (x) { return x !== t.email; });
      if (e.detail.on) p.shareWith.push(t.email);
      S.save();
      U.toast(e.detail.on ? t.name + ' can now see your attendance and CIE' : 'Stopped sharing with ' + t.name);
    });
    view.querySelectorAll('[data-del-teacher]').forEach(function (b) {
      b.addEventListener('click', function () {
        var em = b.dataset.delTeacher;
        p.teachers = (p.teachers || []).filter(function (x) { return x.email !== em; });
        p.shareWith = (p.shareWith || []).filter(function (x) { return x !== em; });
        S.save(); render();
      });
    });
    var f = view.querySelector('[data-add-teacher]');
    if (f) f.addEventListener('submit', function (e) {
      e.preventDefault();
      var err = view.querySelector('[data-teach-err]');
      var name = f.name.value.trim(), email = f.email.value.trim().toLowerCase();
      if (!name) { err.hidden = false; err.textContent = 'Enter the teacher’s name.'; f.name.focus(); return; }
      if (!/^[^\s@]+@[^\s@]+$/.test(email) || !email.endsWith('@' + DOMAIN)) { err.hidden = false; err.textContent = 'Enter their @' + DOMAIN + ' address.'; f.email.focus(); return; }
      p.teachers = p.teachers || [];
      if (p.teachers.some(function (x) { return x.email === email; }) || p.proctorEmail === email) { err.hidden = false; err.textContent = 'That teacher is already saved.'; return; }
      p.teachers.push({ name: name, email: email });
      S.save(); render(); U.toast('Saved ' + name);
    });
  }

  /* SETUP: profile completion after sign-in --------------------------- */
  var setupStep = 1;
  var STEPS = ['About you', 'Past semesters', 'Courses', 'Marks and attendance', 'Finish'];
  var PART_PRESETS = ['Test 1', 'Test 2', 'Test 3', 'Quiz', 'AAT', 'Lab', 'Lab record', 'Lab test', 'Viva', 'Project'];

  function viewSetup() {
    setTitle('Set up');
    var p = st.profile;
    var html = '<div class="setup">' +
      '<div class="setup-head"><p class="meta">Step ' + setupStep + ' of ' + STEPS.length + ' · ' + STEPS[setupStep - 1] + '</p>' +
      '<div class="setup-bar" aria-hidden="true">' + STEPS.map(function (s, i) { return '<i class="' + (i < setupStep ? 'on' : '') + '"></i>'; }).join('') + '</div></div>' +
      '<form class="tile setup-card" data-setup novalidate>';

    if (setupStep === 1) {
      html += '<h1 class="setup-h grad-text">' + (p.name ? 'Welcome, ' + esc(p.name.split(/\s+/)[0]) : 'Welcome') + '</h1>' +
        '<p class="setup-sub">A few details so Pulse can work out your semester. Nothing is filled in for you.</p>' +
        '<div class="form-row"><label class="field"><span>Name</span><input class="input input-text" name="name" autocomplete="name" value="' + esc(p.name) + '" required></label>' +
        (S.user && S.user.google && !S.user.usn ? '<label class="field"><span>USN</span><input class="input" name="usn" value="' + esc(p.usn) + '" spellcheck="false" autocapitalize="characters" maxlength="12" placeholder="As on your ID card" required></label></div>' : '<label class="field"><span>USN</span><input class="input" value="' + esc(p.usn) + '" disabled></label></div>') +
        '<label class="field"><span>Branch</span><select class="input input-text" name="branch" required><option value="">Choose your branch…</option>' +
          R.BRANCHES.map(function (b) { return '<option value="' + b[0] + '"' + (p.branchShort === b[0] ? ' selected' : '') + '>' + esc(b[1]) + '</option>'; }).join('') + '</select></label>' +
        '<div class="form-row"><label class="field"><span>Semester you’re in now</span><select class="input" name="semester" required><option value="">Choose…</option>' +
          [1, 2, 3, 4, 5, 6, 7, 8].map(function (n) { return '<option' + (p.semester === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label>' +
        '<label class="field"><span>Section <span class="muted">(optional)</span></span><input class="input" name="section" maxlength="4" value="' + esc(p.section) + '" autocomplete="off"></label></div>' +
        U.toggleMarkup('su-lateral', 'I joined through lateral entry', p.entry === 'lateral') +
        '<div class="form-row"><label class="field"><span>Proctor’s name <span class="muted">(optional)</span></span><input class="input input-text" name="proctorName" value="' + esc(p.proctorName) + '" autocomplete="off"></label>' +
        '<label class="field"><span>Proctor’s email <span class="muted">(optional)</span></span><input class="input input-text" type="email" name="proctorEmail" value="' + esc(p.proctorEmail) + '" autocomplete="off" placeholder="name@bmsce.ac.in"></label></div>' +
        U.toggleMarkup('su-share', 'Let my proctor see my attendance and CIE in Pulse', (p.shareWith || []).indexOf(p.proctorEmail) !== -1 && !!p.proctorEmail);
    }

    if (setupStep === 2) {
      var first = p.entry === 'lateral' ? 3 : 1;
      var rows = '';
      for (var n = first; n < (p.semester || 1); n++) {
        var s = st.semesters.filter(function (x) { return x.sem === n; })[0] || {};
        rows += '<div class="su-sem"><span>Semester ' + n + '</span>' +
          '<label class="sr-only" for="su-g' + n + '">Semester ' + n + ' SGPA</label><input class="input" id="su-g' + n + '" type="number" inputmode="decimal" step="0.01" min="0" max="10" data-sem="' + n + '" data-k="sgpa" value="' + (s.sgpa == null ? '' : s.sgpa) + '" placeholder="SGPA">' +
          '<label class="sr-only" for="su-c' + n + '">Semester ' + n + ' credits</label><input class="input" id="su-c' + n + '" type="number" inputmode="numeric" min="0" max="40" data-sem="' + n + '" data-k="credits" value="' + (s.credits == null ? '' : s.credits) + '" placeholder="Credits"></div>';
      }
      html += '<h1 class="setup-h grad-text">Past semesters</h1>' +
        (rows ? '<p class="setup-sub">Your SGPA and credits from each grade card. Leave a row blank if you don’t have it to hand. You can add it later.</p><div class="su-sems">' + rows + '</div>'
              : '<p class="setup-sub">This is your first semester, so there’s nothing to add here.</p>');
    }

    if (setupStep === 3) {
      html += '<h1 class="setup-h grad-text">This semester’s courses</h1>' +
        '<p class="setup-sub">Add each course from your registration. Name the CIE parts the way your teacher announced them, with what each is out of.</p>' +
        '<div class="su-courses">' + st.courses.map(courseEditor).join('') + '</div>' +
        '<button type="button" class="btn btn-ghost" data-add-course>' + icon('plus', 'icon-16') + 'Add a course</button>';
    }

    if (setupStep === 4) {
      html += '<h1 class="setup-h grad-text">Marks and attendance so far</h1>' +
        '<p class="setup-sub">Enter what you have. Leave a mark blank if that test hasn’t happened or isn’t back yet.</p>' +
        st.courses.map(function (c, i) {
          return '<fieldset class="su-marks"><legend>' + esc(c.name) + ' <span class="meta">' + esc(c.code) + '</span></legend>' +
            '<div class="form-row"><label class="field"><span>Classes held</span><input class="input" type="number" inputmode="numeric" min="0" data-ci="' + i + '" data-k="held" value="' + (c.held || '') + '"></label>' +
            '<label class="field"><span>Classes attended</span><input class="input" type="number" inputmode="numeric" min="0" data-ci="' + i + '" data-k="attended" value="' + (c.attended || '') + '"></label></div>' +
            '<div class="form-row">' + Object.keys(c.cie).map(function (k) {
              var part = c.cie[k];
              return '<label class="field"><span>' + esc(part.label) + ' <span class="muted">of ' + part.max + '</span></span><input class="input" type="number" inputmode="decimal" step="0.5" min="0" max="' + part.max + '" data-ci="' + i + '" data-part="' + k + '" value="' + (part.got == null ? '' : part.got) + '"></label>';
            }).join('') + '</div></fieldset>';
        }).join('');
    }

    if (setupStep === 5) {
      html += '<h1 class="setup-h grad-text">Almost there</h1>' +
        '<p class="setup-sub">One more date, if you have it. Then your dashboard is ready.</p>' +
        '<label class="field"><span>First SEE paper <span class="muted">(optional)</span></span><input class="input" type="date" name="seeStart" value="' + esc(st.seeStart) + '"></label>' +
        '<ul class="su-summary">' +
          '<li><strong>' + esc(p.name) + '</strong> · ' + esc(branchName(p.branchShort)) + ', semester ' + p.semester + (p.section ? ', section ' + esc(p.section) : '') + '</li>' +
          '<li>' + U.plural(st.semesters.filter(function (s) { return s.sgpa !== '' && s.sgpa != null; }).length, 'past semester') + ' · ' + U.plural(st.courses.length, 'course') + ' this semester</li>' +
        '</ul>';
    }

    html += '<p class="field-error" data-setup-err role="alert" hidden></p>' +
      '<div class="setup-actions">' + (setupStep > 1 ? '<button type="button" class="btn btn-ghost" data-back>Back</button>' : '<span></span>') +
      (p.complete && setupStep >= 3 ? '<button type="button" class="btn btn-ghost" data-save-exit>Save and close</button>' : '') +
      (setupStep < STEPS.length ? '<button type="submit" class="btn btn-primary">Next: ' + STEPS[setupStep] + '</button>'
        : '<button type="button" class="btn btn-primary" data-hold data-hold-hint="Press and hold to finish setting up" data-finish>Hold to open my dashboard</button>') +
      '</div></form></div>';
    view.innerHTML = html;
    U.bindHold(view);
    bindSetup();
  }

  function branchName(code) { var b = R.BRANCHES.filter(function (x) { return x[0] === code; })[0]; return b ? b[1] : code; }

  function courseEditor(c, i) {
    var parts = Object.keys(c.cie);
    var sum = parts.reduce(function (a, k) { return a + (+c.cie[k].max || 0); }, 0);
    return '<fieldset class="su-course" data-ci="' + i + '"><legend class="sr-only">Course ' + (i + 1) + '</legend>' +
      '<div class="su-course-top"><div class="form-row">' +
        '<label class="field"><span>Course code</span><input class="input" data-k="code" value="' + esc(c.code) + '" spellcheck="false" autocapitalize="characters" required></label>' +
        '<label class="field su-wide"><span>Course name</span><input class="input input-text" data-k="name" value="' + esc(c.name) + '" required></label></div>' +
        '<button type="button" class="btn btn-sm btn-icon btn-quiet" data-del-course aria-label="Remove ' + esc(c.name || 'this course') + '">' + icon('trash', 'icon-16') + '</button></div>' +
      '<div class="form-row">' +
        '<label class="field"><span>Short name <span class="muted">(optional)</span></span><input class="input input-text" data-k="short" value="' + esc(c.short) + '" maxlength="10"></label>' +
        '<label class="field"><span>Credits</span><input class="input" type="number" inputmode="numeric" min="0" max="10" data-k="credits" value="' + (c.credits == null ? '' : c.credits) + '" required></label>' +
        '<label class="field"><span>Type</span><select class="input input-text" data-k="type"><option value="theory"' + (c.type === 'theory' ? ' selected' : '') + '>Theory</option><option value="integrated"' + (c.type === 'integrated' ? ' selected' : '') + '>Theory with lab</option><option value="lab"' + (c.type === 'lab' ? ' selected' : '') + '>Lab</option></select></label></div>' +
      '<div class="su-parts"><p class="su-parts-h">CIE parts <span class="meta">' + sum + ' of ' + st.rules.cieMax + ' marks</span></p>' +
        parts.map(function (k) {
          return '<div class="su-part"><label class="sr-only" for="pl-' + i + k + '">Part name</label><input class="input input-text" id="pl-' + i + k + '" data-part="' + k + '" data-pk="label" value="' + esc(c.cie[k].label) + '">' +
            '<label class="sr-only" for="pm-' + i + k + '">Out of</label><input class="input" id="pm-' + i + k + '" type="number" inputmode="numeric" min="1" max="50" data-part="' + k + '" data-pk="max" value="' + (c.cie[k].max || '') + '" placeholder="Out of">' +
            '<button type="button" class="btn btn-sm btn-icon btn-quiet" data-del-part="' + k + '" aria-label="Remove ' + esc(c.cie[k].label) + '">' + icon('x', 'icon-16') + '</button></div>';
        }).join('') +
        '<div class="su-chips">' + PART_PRESETS.map(function (l) { return '<button type="button" class="chip" data-add-part="' + esc(l) + '">' + icon('plus', 'icon-16') + esc(l) + '</button>'; }).join('') + '</div>' +
      '</div></fieldset>';
  }

  function setupError(msg) {
    var e = view.querySelector('[data-setup-err]');
    e.hidden = !msg; e.textContent = msg || '';
  }

  function validateSetup() {
    var p = st.profile, f = view.querySelector('[data-setup]');
    if (setupStep === 1) {
      if (!p.name) return 'Enter your name.';
      if (!/^[1-4][A-Z]{2}\d{2}[A-Z]{2}\d{3}$/.test(p.usn || '')) return 'Enter your USN exactly as it’s printed on your ID card.';
      if (!p.branchShort) return 'Choose your branch.';
      if (!p.semester) return 'Choose the semester you’re in now.';
      if (p.proctorEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.proctorEmail)) return 'Check the proctor’s email address.';
    }
    if (setupStep === 2) {
      var bad = st.semesters.filter(function (s) { return s.sgpa !== '' && s.sgpa != null && (s.sgpa < 0 || s.sgpa > 10); })[0];
      if (bad) return 'Semester ' + bad.sem + ': SGPA is on a 10-point scale, 0 to 10.';
      var half = st.semesters.filter(function (s) { return (s.sgpa === '' || s.sgpa == null) !== (s.credits === '' || s.credits == null); })[0];
      if (half) return 'Semester ' + half.sem + ': enter both the SGPA and the credits, or leave both blank.';
    }
    if (setupStep === 3) {
      if (!st.courses.length) return 'Add at least one course.';
      var codes = {};
      for (var i = 0; i < st.courses.length; i++) {
        var c = st.courses[i], label = 'Course ' + (i + 1);
        if (!c.code) return label + ': enter the course code.';
        if (codes[c.code]) return 'Two courses share the code ' + c.code + '. Each needs its own.';
        codes[c.code] = 1;
        if (!c.name) return c.code + ': enter the course name.';
        if (!(c.credits >= 0)) return c.code + ': enter the credits.';
        var parts = Object.keys(c.cie);
        if (!parts.length) return c.code + ': add at least one CIE part, like Test 1.';
        var sum = 0;
        for (var j = 0; j < parts.length; j++) {
          var pt = c.cie[parts[j]];
          if (!pt.label) return c.code + ': name every CIE part.';
          if (!(pt.max > 0)) return c.code + ': enter what ' + pt.label + ' is out of.';
          sum += pt.max;
        }
        if (sum > st.rules.cieMax) return c.code + ': CIE parts add up to ' + sum + ', more than ' + st.rules.cieMax + '.';
      }
    }
    if (setupStep === 4) {
      for (var k = 0; k < st.courses.length; k++) {
        var cc = st.courses[k];
        if (cc.attended > cc.held) return cc.code + ': attended can’t be more than held.';
        var over = Object.keys(cc.cie).filter(function (q) { return cc.cie[q].got != null && (cc.cie[q].got < 0 || cc.cie[q].got > cc.cie[q].max); })[0];
        if (over) return cc.code + ': ' + cc.cie[over].label + ' must be between 0 and ' + cc.cie[over].max + '.';
      }
    }
    void f;
    return null;
  }

  function bindSetup() {
    var f = view.querySelector('[data-setup]');
    var p = st.profile;
    f.addEventListener('input', function (e) {
      var t = e.target, row;
      if (setupStep === 1 && t.name) {
        if (t.name === 'semester') p.semester = +t.value || null;
        else if (t.name === 'branch') { p.branchShort = t.value; p.branch = branchName(t.value); }
        else if (t.name === 'usn') p.usn = t.value.trim().toUpperCase();
        else if (t.name === 'proctorEmail') { var old = p.proctorEmail; p.proctorEmail = t.value.trim().toLowerCase(); if (old && (p.shareWith || []).indexOf(old) !== -1) p.shareWith = p.shareWith.map(function (x) { return x === old ? p.proctorEmail : x; }); }
        else p[t.name] = t.value.trim();
      }
      if (setupStep === 2 && t.dataset.sem) {
        var n = +t.dataset.sem;
        var s = st.semesters.filter(function (x) { return x.sem === n; })[0];
        if (!s) { s = { sem: n, sgpa: '', credits: '' }; st.semesters.push(s); st.semesters.sort(function (a, b) { return a.sem - b.sem; }); }
        s[t.dataset.k] = t.value === '' ? '' : +t.value;
      }
      if (setupStep === 3 && (row = t.closest('[data-ci]'))) {
        var c = st.courses[+row.dataset.ci];
        if (t.dataset.k) {
          var v = t.value;
          if (t.dataset.k === 'credits') c.credits = v === '' ? null : +v;
          else if (t.dataset.k === 'code') c.code = cleanCode(v);
          else if (t.dataset.k === 'type') { c.type = v; c.lab = v === 'lab'; }
          else c[t.dataset.k] = v.trim();
          if (!c.short && c.name) c.shortAuto = true;
        }
        if (t.dataset.part) {
          var part = c.cie[t.dataset.part];
          if (t.dataset.pk === 'max') part.max = t.value === '' ? null : +t.value; else part.label = t.value.trim();
          var sumEl = row.querySelector('.su-parts-h .meta');
          if (sumEl) sumEl.textContent = Object.keys(c.cie).reduce(function (a, k) { return a + (+c.cie[k].max || 0); }, 0) + ' of ' + st.rules.cieMax + ' marks';
        }
      }
      if (setupStep === 4 && t.dataset.ci) {
        var cc = st.courses[+t.dataset.ci];
        if (t.dataset.part) cc.cie[t.dataset.part].got = t.value === '' ? null : +t.value;
        else { cc[t.dataset.k] = t.value === '' ? 0 : +t.value; cc.asOf = todayISO(); }
      }
      if (setupStep === 5 && t.name === 'seeStart') st.seeStart = t.value;
      S.touch(); clearTimeout(view._t); view._t = setTimeout(S.save, 400);
    });
    f.addEventListener('toggle', function (e) {
      if (e.target.id === 'su-lateral') { p.entry = e.detail.on ? 'lateral' : 'regular'; S.save(); }
      if (e.target.id === 'su-share') {
        p.shareWith = (p.shareWith || []).filter(function (x) { return x !== p.proctorEmail; });
        if (e.detail.on) {
          if (!/@bmsce\.ac\.in$/.test(p.proctorEmail || '')) { e.target.setAttribute('aria-checked', 'false'); setupError('Add your proctor’s @bmsce.ac.in email first.'); return; }
          p.shareWith.push(p.proctorEmail);
        }
        setupError(null); S.save();
      }
    });
    f.addEventListener('click', function (e) {
      var t = e.target.closest('button');
      if (!t) return;
      if (t.hasAttribute('data-save-exit')) {
        var bad = validateSetup(); setupError(bad); if (bad) return;
        if (setupStep === 3) st.courses.forEach(function (c) { if (!c.short) c.short = c.name.length <= 10 ? c.name : c.code; });
        S.save(); location.hash = '#/courses'; return;
      }
      if (t.hasAttribute('data-back')) { setupStep--; render(); window.scrollTo(0, 0); }
      if (t.hasAttribute('data-add-course')) {
        st.courses.push(S.newCourse({ credits: null }));
        S.save(); render();
        var codes = view.querySelectorAll('[data-k="code"]'); codes[codes.length - 1].focus();
      }
      var row = t.closest('[data-ci]');
      if (!row) return;
      var c = st.courses[+row.dataset.ci];
      if (t.hasAttribute('data-del-course')) {
        var i = +row.dataset.ci, removed = st.courses.splice(i, 1)[0];
        S.save(); render();
        U.toast('Removed ' + (removed.name || 'the course'), { action: { label: 'Undo', run: function () { st.courses.splice(i, 0, removed); S.save(); render(); } } });
      }
      if (t.dataset.addPart) {
        var key = 'p' + Date.now().toString(36);
        c.cie[key] = { label: t.dataset.addPart, got: null, max: null };
        S.save(); render();
        var m = view.querySelector('[data-ci="' + row.dataset.ci + '"] [data-part="' + key + '"][data-pk="max"]'); if (m) m.focus();
      }
      if (t.dataset.delPart) { delete c.cie[t.dataset.delPart]; S.save(); render(); }
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var err = validateSetup();
      setupError(err);
      if (err) return;
      if (setupStep === 1 && S.user && S.user.google && !S.user.usn) {
        var sb = f.querySelector('button[type="submit"]'); sb.disabled = true;
        fetch('/api/usn', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usn: st.profile.usn }) })
          .then(function (r) { return r.json().then(function (j) { j.status = r.status; return j; }); })
          .then(function (r) {
            sb.disabled = false;
            if (r.status !== 200) { setupError(r.error || 'Couldn’t save your USN. Try again.'); var ui = f.querySelector('[name="usn"]'); if (ui) { ui.setAttribute('aria-invalid', 'true'); ui.focus(); } return; }
            S.user.usn = r.user.usn; st.profile.usn = r.user.usn; S.save(); renderRail();
            setupStep++; render(); window.scrollTo(0, 0);
          }, function () { sb.disabled = false; setupError('Can’t reach the Pulse server. Check your connection and try again.'); });
        return;
      }
      st.semesters = st.semesters.filter(function (s) { return s.sgpa !== '' && s.sgpa != null; });
      if (setupStep === 3) st.courses.forEach(function (c) { if (!c.short) c.short = c.name.length <= 10 ? c.name : c.code; });
      S.save();
      setupStep++; render(); window.scrollTo(0, 0);
    });
    var fin = view.querySelector('[data-finish]');
    if (fin) fin.addEventListener('hold', function () {
      st.profile.complete = true; S.save();
      U.toast('Your dashboard is ready');
      location.hash = '#/';
    });
  }

  var quiet = false;
  function safeDecode(x) { try { return decodeURIComponent(x); } catch (e) { return x; } }
  /* What the page modules (view-*.js) work with */
  function ctx() { return { st: st, view: view, course: course, cg: cg, attState: attState, attNote: attNote, aicteTarget: aicteTarget, aicteDots: aicteDots, noCourses: noCourses, download: download, title: setTitle, rail: renderRail, refresh: refresh }; }
  /* Redraw the page in place: scroll, open sections and keyboard focus stay where they were */
  function refresh(focus) {
    var y = window.scrollY, open = [].map.call(view.querySelectorAll('details'), function (d) { return d.open; });
    render.last = location.hash; render();
    [].forEach.call(view.querySelectorAll('details'), function (d, i) { if (open[i]) d.open = true; });
    window.scrollTo(0, y);
    var el = focus && view.querySelector(focus); if (el) el.focus({ preventScroll: true });
  }
  /* Router ------------------------------------------------------------- */
  function render() {
    var again = location.hash === render.last; render.last = location.hash;
    quiet = again;
    var h = location.hash.replace(/^#\/?/, '');
    var parts = h.split('/');
    renderRail();
    var fresh = view.cloneNode(false);           // drop per-view listeners
    view.parentNode.replaceChild(fresh, view);
    view = fresh;
    view.classList.toggle('is-quiet', again);
    bindDelegates();
    var needsUsn = S.user && S.user.google && !S.user.usn && !S.user.teacher;
    if (needsUsn && parts[0] !== 'setup' && parts[0] !== 'settings') { setupStep = 1; location.replace('#/setup'); return; }
    if (S.user && !st.profile.complete && parts[0] !== 'setup' && parts[0] !== 'settings') { location.replace('#/setup'); return; }
    if (parts[0] === 'setup') { if (!again && parts[1]) setupStep = Math.min(5, Math.max(1, +parts[1] || 1)); setCurrent('settings'); viewSetup(); }
    else if (parts[0] === 'course' && parts[1]) { setCurrent('course-' + parts[1]); viewCourse(safeDecode(parts[1])); }
    else if (parts[0] === 'attendance') { setCurrent('attendance'); V.attendance(ctx()); }
    else if (parts[0] === 'finish') { setCurrent('courses'); V.finish(ctx()); }
    else if (parts[0] === 'courses') { setCurrent('courses'); viewCourses(); }
    else if (parts[0] === 'write') { setCurrent('write'); viewWrite(parts[1], parts[2] && safeDecode(parts[2])); }
    else if (parts[0] === 'calculator') { setCurrent('calculator'); V.degree(ctx()); }
    else if (parts[0] === 'planner') { setCurrent('planner'); V.planner(ctx()); }
    else if (parts[0] === 'settings') { setCurrent('settings'); viewSettings(); }
    else { setCurrent('today'); viewToday(); }
    view.querySelectorAll('.tile:not([data-reveal])').forEach(function (t, i) { t.classList.add('spot'); t.setAttribute('data-reveal', String(Math.min(i, 8) * 55)); });
    U.enhance(view);
    if (again) view.querySelectorAll('[data-reveal]').forEach(function (e) { e.classList.add('is-in'); });
    document.querySelectorAll('.tabbar [data-nav]').forEach(function (a) {
      var k = a.dataset.nav, cur = parts[0] || 'today';
      if (k === cur || (k === 'courses' && (cur === 'course' || cur === 'finish'))) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  /* Delegated listeners, attached again whenever the view node is replaced. */
  function bindDelegates() {
    view.addEventListener('input', onInput);
    view.addEventListener('change', onChange);
    view.addEventListener('hold', onHold);
  }

  var lastHash = location.hash;
  window.addEventListener('hashchange', function () {
    var routeChanged = location.hash !== lastHash;
    lastHash = location.hash;
    render();
    if (routeChanged) {
      window.scrollTo(0, 0); view.focus({ preventScroll: true });
      var to = jump && document.getElementById(jump); jump = null; if (to) to.scrollIntoView();
    }
  });

  /* Palette ------------------------------------------------------------ */
  var pal = U.palette(function () {
    var items = [
      { group: 'Go to', label: 'Today', icon: 'grid', run: function () { location.hash = '#/'; } },
      { group: 'Go to', label: 'Courses', icon: 'book', run: function () { location.hash = '#/courses'; } },
      { group: 'Go to', label: 'Attendance', icon: 'check', run: function () { location.hash = '#/attendance'; } },
      { group: 'Go to', label: 'CGPA, backlogs and AICTE points', icon: 'calculator', run: function () { location.hash = '#/calculator'; } },
      { group: 'Go to', label: 'Planner and study plan', icon: 'calendar', run: function () { location.hash = '#/planner'; } },
      { group: 'Go to', label: 'Write to a teacher', icon: 'send', run: function () { location.hash = '#/write'; } },
      { group: 'Go to', label: 'Settings, import and export', icon: 'sliders', run: function () { location.hash = '#/settings'; } },
      { group: 'Tools', label: st.prefs.examMode ? 'Turn off exam mode' : 'Turn on exam mode', icon: 'target', run: function () { st.prefs.examMode = !st.prefs.examMode; S.save(); location.hash = '#/'; render(); } },
      { group: 'Tools', label: st.prefs.theme === 'light' ? 'Switch to dark appearance' : 'Switch to light appearance', icon: st.prefs.theme === 'light' ? 'moon' : 'sun', run: function () { themeBtn.click(); } },
      { group: 'Tools', label: 'Finish the semester', icon: 'arrow-right', run: function () { location.hash = '#/finish'; } },
      { group: 'Tools', label: 'Copy my data as CSV', icon: 'copy', run: function () { copy(S.toCSV(), 'CSV copied. Paste it into a spreadsheet.'); } }
    ];
    st.courses.forEach(function (c) {
      var a = attState(c);
      items.push({ group: 'Courses', label: c.name, meta: c.code + (a.pct == null ? '' : ' · ' + fmt(a.pct, 0) + '%'), icon: 'book', run: function () { location.hash = '#/course/' + c.code; } });
    });
    st.deadlines.filter(function (d) { return U.daysUntil(d.due) >= 0; }).forEach(function (d) {
      items.push({ group: 'Deadlines', label: d.title, meta: U.inDays(U.daysUntil(d.due)), icon: 'clock', run: function () { location.hash = d.code ? '#/course/' + d.code : '#/planner'; } });
    });
    return items;
  });
  document.querySelector('[data-open-palette]').addEventListener('click', pal.open);

  /* Account: sync status in the top bar, then load the signed-in student's data */
  var dot = document.querySelector('[data-sync-dot]');
  var acct = document.querySelector('[data-acct]');
  S.onSync(function (status) {
    dot.dataset.s = status;
    acct.title = { saving: 'Saving…', saved: 'Saved to your account', guest: 'Not signed in: data stays in this browser', offline: 'No connection: saved on this device, goes up when you’re back', error: 'Couldn’t save to the server', 'signed-out': 'Signed out' }[status] || '';
  });
  dot.dataset.s = 'guest';
  // another device saved: redraw, but never under someone's typing
  var stale = false, booting = false;
  S.onRemote(function () {
    if (!S.user || booting) return;
    var a = document.activeElement;
    if (a && view.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) { stale = true; return; }
    refresh();
  });
  document.addEventListener('focusout', function () { if (stale) setTimeout(function () { if (stale && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { stale = false; refresh(); } }, 0); });
  // a remembered device opens from its cache straight away; the server copy replaces it a moment later
  if (st.profile.usn) { renderRail(); render(); }
  else view.innerHTML = '<div class="loading" role="status"><span class="loading-dots" aria-hidden="true"><i></i><i></i><i></i></span>Opening your semester…</div>';
  booting = true;
  S.connect().then(function (u) {
    booting = false;
    st = S.state;
    if (!u) { location.replace('login.html#signin'); return; }
    U.applyTheme(st.prefs.theme); renderThemeBtn(); renderRail();
    render.last = null; render();
  });
})();
