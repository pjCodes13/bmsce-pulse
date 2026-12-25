/* BMSCE Pulse, Attendance page: log classes, plan days away, and see where each course can still end up. */
(function () {
  'use strict';
  var V = window.PulseViews = window.PulseViews || {};
  var P = window.PulsePlan, R = window.PulseRules, U = window.PulseUI, S = window.PulseStore;
  var esc = U.esc, fmt = U.fmt, icon = U.icon;
  var away = {}; // days picked in "If you're away", kept while the page is open

  function day(iso, long) { return U.fmtDate(iso, long ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' }); }

  /* Present / Missed / No class for one timetable slot */
  function markRow(A, s) {
    var c = A.course(s.code), e = P.entryFor(A.st, s), cur = e && e.state, id = s.date + '|' + s.start + '|' + s.code;
    var opt = function (v, label) { return '<button type="button" aria-pressed="' + (cur === v) + '" data-set="' + v + '" class="m-' + v + '">' + label + '</button>'; };
    return '<li class="mark-row" data-slot="' + esc(id) + '"><span class="class-time">' + s.start + '<br>' + s.end + '</span>' +
      '<div class="mark-name"><p class="class-name">' + esc(c.short || c.name) + '</p>' + (s.room ? '<p class="class-room">' + esc(s.room) + '</p>' : '') + '</div>' +
      '<div class="mark" role="group" aria-label="' + esc(c.name) + ', ' + day(s.date, true) + ' at ' + s.start + '">' + opt('present', 'Present') + opt('absent', 'Missed') + opt('off', 'No class') + '</div></li>';
  }
  function slotOf(id) { var p = id.split('|'); return { date: p[0], start: p[1], code: p[2] }; }

  function logTile(A) {
    var st = A.st, now = new Date(), today = P.iso(now), missed = P.unmarked(st, now, 7), byDay = {};
    missed.concat(P.slotsOn(st, today)).forEach(function (s) {
      var l = byDay[s.date] = byDay[s.date] || [];
      if (!l.some(function (x) { return x.start === s.start && x.code === s.code; })) l.push(s);
    });
    // classes logged in the last week stay visible on the day you're working through
    Object.keys(byDay).forEach(function (d) { P.slotsOn(st, d).forEach(function (s) { if (!byDay[d].some(function (x) { return x.start === s.start && x.code === s.code; })) byDay[d].push(s); }); byDay[d].sort(function (a, b) { return a.start < b.start ? -1 : 1; }); });
    var days = Object.keys(byDay).sort().reverse(), body;
    if (!P.hasTimetable(st)) body = '<p class="empty">Add your timetable once and every class appears here to mark with one tap.</p><a class="btn btn-ghost" href="#/planner">Add my timetable</a>';
    else if (!days.length) body = '<p class="empty">No classes today, and nothing left to log from the past week.</p>';
    else body = days.map(function (d) {
      var open = byDay[d].filter(function (s) { return !P.entryFor(st, s); }).length;
      return '<div class="mark-day"><div class="mark-day-h"><h3>' + (d === today ? 'Today' : d === P.addDays(today, -1) ? 'Yesterday' : day(d, true)) + '</h3>' +
        (open > 1 ? '<button type="button" class="btn btn-sm btn-quiet" data-all="' + d + '">All present</button>' : '') + '</div><ul class="classes">' + byDay[d].map(function (s) { return markRow(A, s); }).join('') + '</ul></div>';
    }).join('');
    var n = missed.length;
    return '<section class="tile span-7" aria-labelledby="lg-h"><div class="tile-head"><h2 id="lg-h">Log your classes</h2>' + (n ? '<span class="meta">' + U.plural(n, 'class', 'classes') + ' to log</span>' : '') + '</div>' + body + '</section>';
  }

  /* The next teaching days, as toggles */
  function awayTile(A) {
    var st = A.st, today = P.iso(new Date()), days = [];
    for (var i = 0, d = today; i < 60 && days.length < 12; i++, d = P.addDays(d, 1)) {
      if (st.termEnd && d > st.termEnd) break;
      if (P.slotsOn(st, d).some(function (s) { return d !== today || !P.entryFor(st, s); })) days.push(d);
    }
    if (!days.length) return '<section class="tile" aria-labelledby="aw-h"><div class="tile-head"><h2 id="aw-h">If you’re away</h2></div><p class="empty">' +
      (P.hasTimetable(st) ? 'No classes left this semester.' : 'With your timetable in, you can pick days off here and see what each course drops to.') + '</p></section>';
    Object.keys(away).forEach(function (k) { if (days.indexOf(k) === -1) delete away[k]; });
    return '<section class="tile away" aria-labelledby="aw-h"><div class="tile-head"><h2 id="aw-h">If you’re away</h2></div>' +
      '<p class="tile-note">Pick the days you’d miss.</p><div class="day-chips">' + days.map(function (d) {
        return '<button type="button" class="day-chip" aria-pressed="' + !!away[d] + '" data-away="' + d + '"><span>' + U.fmtDate(d, { weekday: 'short' }) + '</span><strong>' + U.fmtDate(d, { day: 'numeric' }) + '</strong><span>' + U.fmtDate(d, { month: 'short' }) + '</span></button>';
      }).join('') + '</div><div data-away-out aria-live="polite">' + awayOut(A) + '</div></section>';
  }
  function awayOut(A) {
    var st = A.st, picked = Object.keys(away), min = st.rules.attendanceMinPct;
    if (!picked.length) return '';
    var rows = P.leaveImpact(st, P.iso(new Date()), picked), bad = rows.filter(function (r) { return r.short; });
    return '<p class="away-sum' + (bad.length ? ' risk-text' : '') + '">' + (bad.length ? U.plural(bad.length, 'course') + (bad.length === 1 ? ' drops' : ' drop') + ' under ' + min + '%.' : 'Every course stays at ' + min + '% or more.') + '</p>' +
      '<ul class="away-list">' + rows.map(function (r) {
        var c = A.course(r.code);
        var note = !r.short ? 'miss ' + r.missed : r.lost ? 'can’t recover before classes end' : 'then attend ' + r.recover + ' in a row';
        return '<li class="' + (r.short ? 'is-risk' : '') + '"><span>' + esc(c.short || c.name) + ' <span class="meta">' + note + '</span></span><span class="num">' + (r.before == null ? '' : fmt(r.before, 0) + ' → ') + '<strong>' + fmt(r.after, 1) + '%</strong></span></li>';
      }).join('') + '</ul>';
  }

  /* One dot per class of the semester: attended, missed, still to come */
  function outlookTile(A) {
    var st = A.st, today = P.iso(new Date()), min = st.rules.attendanceMinPct, left = P.upcoming(st, today, st.termEnd);
    var ready = P.isDate(st.termEnd) && P.hasTimetable(st);
    var rows = st.courses.map(function (c) {
      var o = P.termOutlook(st.rules, c, left[c.code]), a = A.attState(c), i, dots = '';
      for (i = 0; i < Math.min(c.attended, 200); i++) dots += '<i class="on"></i>';
      for (i = 0; i < Math.min(c.held - c.attended, 100); i++) dots += '<i class="off"></i>';
      if (ready) for (i = 0; i < Math.min(o.left, 150); i++) dots += '<i class="' + (i < o.need ? 'next' : 'free') + '"></i>';
      var verdict = !c.held && !o.left ? 'No classes logged yet.'
        : !ready ? A.attNote(c)
        : o.lost ? '<strong>' + min + '% is out of reach.</strong> Attending every class left gets you to ' + fmt(o.best, 1) + '%. Ask your proctor about condonation.'
        : !o.left ? (a.risk ? 'Classes are over and you’re under ' + min + '%.' : 'Classes are over. You’re safe.')
        : o.need === 0 ? '<strong>Safe already.</strong> You could miss all ' + o.left + ' left.'
        : !o.spare ? '<strong>Attend ' + (o.left === 1 ? 'the last one' : 'all ' + o.left + ' left') + '.</strong> There are none to spare.'
        : 'Attend <strong>' + o.need + ' of the ' + o.left + ' left</strong>. You can miss ' + o.spare + '.';
      return '<li class="ol' + (o.lost || (a.risk && !ready) || (ready && o.left > 0 && !o.spare && o.need > 0) ? ' is-risk' : '') + '"><div class="ol-top"><a href="#/course/' + c.code + '">' + esc(c.name) + '</a><span class="num' + (a.risk ? ' risk-text' : '') + '">' + (a.pct == null ? '–' : fmt(a.pct, 1) + '%') + ' <span class="meta">' + c.attended + ' of ' + c.held + '</span></span></div>' +
        '<div class="dotrow" aria-hidden="true">' + dots + '</div><p class="ol-v">' + verdict + '</p></li>';
    }).join('');
    return '<section class="tile span-12" aria-labelledby="ol-h"><div class="tile-head ol-head"><h2 id="ol-h">Until your last class</h2>' +
      '<label class="field field-inline"><span>Last teaching day</span><input class="input" type="date" data-term-end min="' + today + '" value="' + esc(st.termEnd) + '"></label></div>' +
      (ready ? '' : '<p class="tile-note">' + (P.hasTimetable(st) ? 'Add your last teaching day and Pulse counts the classes still to come, so “how many can I miss” covers the whole semester.' : 'Add your timetable in the planner, then your last teaching day, and Pulse counts the classes still to come.') + '</p>') +
      '<ul class="ol-list">' + rows + '</ul>' +
      '<div class="legend"><span><i style="background:var(--data)"></i>Attended</span><span><i style="background:var(--risk)"></i>Missed</span>' + (ready ? '<span><i class="lg-next"></i>Must attend</span><span><i class="lg-free"></i>Can miss</span>' : '') + '</div></section>';
  }

  function holidayTile(A) {
    var st = A.st, today = P.iso(new Date()), list = (st.holidays || []).filter(function (d) { return d >= today; }).sort(), past = (st.holidays || []).length - list.length;
    return '<section class="tile" aria-labelledby="hd-h"><div class="tile-head"><h2 id="hd-h">Days with no classes</h2>' + (past ? '<span class="meta">' + past + ' past</span>' : '') + '</div>' +
      '<p class="tile-note">Holidays, fests and test weeks. Pulse leaves them out of every count.</p>' +
      (list.length ? '<ul class="tags">' + list.map(function (d) { return '<li>' + day(d) + '<button type="button" data-del-hol="' + d + '" aria-label="Remove ' + day(d, true) + '">' + icon('x', 'icon-16') + '</button></li>'; }).join('') + '</ul>' : '') +
      '<form class="inline-form" data-hol novalidate><label class="field"><span>From</span><input class="input" type="date" name="from" required></label>' +
      '<label class="field"><span>To <span class="muted">(optional)</span></span><input class="input" type="date" name="to"></label><button class="btn btn-ghost" type="submit">' + icon('plus', 'icon-16') + 'Add days off</button></form><p class="field-error" data-hol-err role="alert" hidden></p></section>';
  }

  /* Paste a table from the college portal, check what was read, then apply */
  function pasteDialog(A) {
    var d = document.createElement('dialog');
    d.className = 'sheet'; d.setAttribute('aria-labelledby', 'ps-h');
    d.innerHTML = '<form method="dialog"><div class="tile-head"><h2 id="ps-h">Paste your attendance</h2><button class="btn btn-sm btn-icon btn-quiet" value="x" aria-label="Close">' + icon('x', 'icon-16') + '</button></div>' +
      '<p class="tile-note">Open your attendance page on the college portal, select the whole table, copy it and paste it here. Pulse finds each course by its code or name.</p>' +
      '<label class="sr-only" for="ps-t">Copied attendance table</label><textarea class="textarea" id="ps-t" rows="6" spellcheck="false" placeholder="Paste here…"></textarea><div class="ps-out" aria-live="polite"></div>' +
      '<div class="row-actions"><button type="button" class="btn btn-primary" data-apply disabled>Update attendance</button></div></form>';
    document.body.appendChild(d);
    var out = d.querySelector('.ps-out'), go = d.querySelector('[data-apply]'), t = d.querySelector('textarea'), rows = [];
    t.addEventListener('input', function () {
      rows = P.readAttendance(t.value, A.st.courses);
      go.disabled = !rows.length;
      var miss = A.st.courses.filter(function (c) { return !rows.some(function (r) { return r.code === c.code; }); });
      out.innerHTML = !t.value.trim() ? '' : !rows.length ? '<p class="risk-text">No course from your list was found in that text. Check that it includes your course codes or full names.</p>'
        : '<table class="table"><thead><tr><th scope="col">Course</th><th scope="col" class="r">Now</th><th scope="col" class="r">From the portal</th></tr></thead><tbody>' + rows.map(function (r) {
          var c = A.course(r.code);
          return '<tr><td>' + esc(c.short || c.name) + (r.sure ? '' : ' <span class="meta">check this one</span>') + '</td><td class="r num muted">' + c.attended + '/' + c.held + '</td><td class="r num">' + r.attended + '/' + r.held + '</td></tr>';
        }).join('') + '</tbody></table>' + (miss.length ? '<p class="meta">Not found, so left alone: ' + miss.map(function (c) { return esc(c.short || c.code); }).join(', ') + '</p>' : '');
    });
    go.addEventListener('click', function () {
      var prev = rows.map(function (r) { var c = A.course(r.code); return { c: r.code, held: c.held, attended: c.attended, asOf: c.asOf }; });
      rows.forEach(function (r) { Object.assign(A.course(r.code), { held: r.held, attended: r.attended, asOf: P.iso(new Date()) }); });
      S.save(); d.close(); A.refresh();
      U.toast('Updated ' + U.plural(rows.length, 'course'), { action: { label: 'Undo', run: function () { prev.forEach(function (x) { var c = A.course(x.c); if (c) Object.assign(c, { held: x.held, attended: x.attended, asOf: x.asOf }); }); S.save(); A.refresh(); } } });
    });
    d.addEventListener('close', function () { d.remove(); });
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
    U.enhance(d); d.showModal(); t.focus();
  }

  V.attendance = function (A) {
    var st = A.st, view = A.view;
    A.title('Attendance');
    if (!st.courses.length) { view.innerHTML = '<div class="page-head"><div><h1>Attendance</h1></div></div>' + A.noCourses(); return; }
    view.innerHTML = '<div class="page-head"><div><h1>Attendance</h1><p class="meta">' + st.rules.attendanceMinPct + '% needed in every course</p></div>' +
      '<button type="button" class="btn btn-ghost" data-paste>' + icon('upload', 'icon-16') + 'Paste from the college portal</button></div>' +
      '<div class="grid">' + logTile(A) + '<div class="stack span-5">' + awayTile(A) + holidayTile(A) + '</div>' + outlookTile(A) + '</div>';

    view.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.set) {
        var id = b.closest('[data-slot]').dataset.slot, slot = slotOf(id), v = b.dataset.set;
        P.setEntry(st, slot, b.getAttribute('aria-pressed') === 'true' ? null : v);
        S.save(); A.refresh('[data-slot="' + id + '"] [data-set="' + v + '"]');
      } else if (b.dataset.all) {
        var todo = P.slotsOn(st, b.dataset.all).filter(function (s) { return !P.entryFor(st, s); });
        todo.forEach(function (s) { P.setEntry(st, s, 'present'); });
        S.save(); A.refresh();
        U.toast('Marked ' + U.plural(todo.length, 'class', 'classes') + ' present', { action: { label: 'Undo', run: function () { todo.forEach(function (s) { P.setEntry(st, s, null); }); S.save(); A.refresh(); } } });
      } else if (b.dataset.away) {
        if (away[b.dataset.away]) delete away[b.dataset.away]; else away[b.dataset.away] = true;
        b.setAttribute('aria-pressed', String(!!away[b.dataset.away]));
        view.querySelector('[data-away-out]').innerHTML = awayOut(A);
      } else if (b.dataset.delHol) { st.holidays = st.holidays.filter(function (x) { return x !== b.dataset.delHol; }); S.save(); A.refresh(); }
      else if (b.hasAttribute('data-paste')) pasteDialog(A);
    });
    view.querySelector('[data-term-end]').addEventListener('change', function (e) { if (e.target.value && e.target.value < '2020') return; st.termEnd = P.isDate(e.target.value) ? e.target.value : ''; S.save(); A.refresh('[data-term-end]'); });
    view.querySelector('[data-hol]').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target, a = f.from.value, b = f.to.value || a, err = view.querySelector('[data-hol-err]');
      var bad = !P.isDate(a) ? 'Pick the first day off.' : b < a ? 'The last day off can’t be before the first.' : P.daysBetween(a, b) > 45 ? 'Add 45 days or fewer at a time.' : '';
      err.hidden = !bad; err.textContent = bad; if (bad) { f.from.focus(); return; }
      var add = []; for (var d = a; d <= b; d = P.addDays(d, 1)) if (st.holidays.indexOf(d) === -1 && P.parse(d).getDay() !== 0) add.push(d);
      st.holidays = st.holidays.concat(add).sort(); S.save(); A.refresh();
      U.toast(add.length ? 'Added ' + U.plural(add.length, 'day') + ' off' : 'Already added');
    });
  };
})();
