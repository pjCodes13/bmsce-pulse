/* BMSCE Pulse, Planner: timetable, SEE papers, a study plan that stops at each paper, deadlines, calendar file. */
(function () {
  'use strict';
  var V = window.PulseViews = window.PulseViews || {};
  var P = window.PulsePlan, U = window.PulseUI, S = window.PulseStore;
  var esc = U.esc, icon = U.icon;
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var showAll = false, last = { day: 1, start: '', end: '' };
  function short(A, code) { var c = A.course(code); return c ? c.short || c.name : code; }

  function timetable(A) {
    var st = A.st, now = new Date(), wd = now.getDay(), nm = now.getHours() * 60 + now.getMinutes(), min = function (t) { return +t.slice(0, 2) * 60 + +t.slice(3); };
    return '<section class="tile span-12" aria-labelledby="wk-h"><div class="tile-head"><h2 id="wk-h">Your timetable</h2></div><div class="week">' + [1, 2, 3, 4, 5, 6].map(function (d) {
      var slots = st.timetable[d] || [];
      return '<div class="week-day' + (d === wd ? ' is-today' : '') + '"><h3>' + DAYS[d] + '</h3>' + (slots.length ? slots.map(function (s, i) {
        return '<div class="slot' + (d === wd && nm >= min(s[0]) && nm < min(s[1]) ? ' is-now' : '') + '"><strong>' + esc(short(A, s[2])) + '</strong><span>' + s[0] + '–' + s[1] + '</span>' + (s[3] ? '<span>' + esc(s[3]) + '</span>' : '') +
          '<button type="button" class="slot-del" data-del-slot="' + d + ':' + i + '" aria-label="Remove ' + esc(short(A, s[2])) + ' on ' + DAYS[d] + ' at ' + s[0] + '">' + icon('x', 'icon-16') + '</button></div>';
      }).join('') : '<p class="meta">No classes</p>') + '</div>';
    }).join('') + '</div>' +
      '<form class="tt-form" data-tt novalidate><p class="tt-h">Add a class</p><div class="tt-row">' +
      '<label class="field"><span>Day</span><select class="input input-text" name="day">' + [1, 2, 3, 4, 5, 6].map(function (d) { return '<option value="' + d + '"' + (last.day === d ? ' selected' : '') + '>' + DAYS[d] + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>Course</span><select class="input input-text" name="code">' + st.courses.map(function (c) { return '<option value="' + esc(c.code) + '">' + esc(c.short || c.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>Starts</span><input class="input" type="time" name="start" value="' + last.start + '"></label><label class="field"><span>Ends</span><input class="input" type="time" name="end" value="' + last.end + '"></label>' +
      '<label class="field"><span>Room <span class="muted">(optional)</span></span><input class="input input-text" name="room" maxlength="20" autocomplete="off"></label><button class="btn btn-ghost" type="submit">' + icon('plus', 'icon-16') + 'Add</button></div><p class="field-error" data-tt-err role="alert" hidden></p></form></section>';
  }

  function papers(A) {
    var st = A.st, today = P.iso(new Date());
    return '<section class="tile" aria-labelledby="ex-h"><div class="tile-head"><h2 id="ex-h">SEE papers</h2></div><p class="tile-note">Add each date from the exam timetable. The countdown and study plan follow.</p><ul class="papers">' + st.courses.map(function (c, i) {
      var e = st.exams[c.code] || {}, n = U.daysUntil(e.date);
      return '<li class="' + (e.date && e.date < today ? 'is-done' : '') + '"><div><p>' + esc(c.short || c.name) + '</p><p class="meta">' + (e.date ? (n < 0 ? 'done' : U.inDays(n)) : 'no date yet') + '</p></div>' +
        '<label class="sr-only" for="ex-d' + i + '">' + esc(c.name) + ' paper date</label><input class="input" id="ex-d' + i + '" type="date" data-exam="' + esc(c.code) + '" data-k="date" value="' + esc(e.date) + '">' +
        '<label class="sr-only" for="ex-t' + i + '">' + esc(c.name) + ' start time</label><input class="input" id="ex-t' + i + '" type="time" data-exam="' + esc(c.code) + '" data-k="time" value="' + esc(e.time) + '"' + (e.date ? '' : ' disabled') + '></li>';
    }).join('') + '</ul></section>';
  }

  function study(A) {
    var st = A.st, days = P.studyPlan(st, P.iso(new Date())), total = 0, done = 0;
    days.forEach(function (d) { d.blocks.forEach(function (b) { total += b.hours; if (b.done) done += b.hours; }); });
    var shown = showAll ? days : days.slice(0, 7);
    return '<section class="tile" aria-labelledby="sp-h"><div class="tile-head"><h2 id="sp-h">Study plan</h2>' + (days.length ? '<span class="meta">' + done + ' of ' + total + ' hours done</span>' : '') + '</div>' +
      '<details class="tune"><summary>Hours and weak units</summary><div class="form-row"><label class="field"><span>Hours a day</span><input class="input" type="number" inputmode="numeric" min="1" max="14" data-hours value="' + (st.plan.hours || 4) + '"></label></div>' +
      '<p class="tile-note">Units you still find hard get more time.</p><div class="form-row">' + st.courses.map(function (c) {
        return '<label class="field"><span>' + esc(c.short || c.name) + '</span><select class="input" data-weak="' + esc(c.code) + '">' + [0, 1, 2, 3, 4, 5].map(function (n) { return '<option value="' + n + '"' + ((st.plan.weak[c.code] || 0) === n ? ' selected' : '') + '>' + (n === 0 ? 'None' : U.plural(n, 'unit')) + '</option>'; }).join('') + '</select></label>';
      }).join('') + '</div></details>' +
      (days.length ? '<ol class="plan-days">' + shown.map(function (d) {
        return '<li><span class="d">' + (d.date === P.iso(new Date()) ? 'Today' : U.fmtDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' })) + '</span><span class="blocks">' +
          d.papers.map(function (c) { return '<span class="blk is-paper">' + esc(short(A, c)) + ' paper</span>'; }).join('') + d.blocks.map(function (b) {
            var k = d.date + '|' + b.code;
            return '<button type="button" class="blk" aria-pressed="' + b.done + '" data-block="' + esc(k) + '">' + (b.done ? icon('check', 'icon-16') : '') + esc(short(A, b.code)) + ' <em>' + b.hours + 'h</em></button>';
          }).join('') + '</span></li>';
      }).join('') + '</ol>' + (days.length > 7 ? '<button type="button" class="btn btn-sm btn-quiet" data-all-days>' + (showAll ? 'Show one week' : 'Show all ' + days.length + ' days') + '</button>' : '')
        : '<p class="empty">Add a date for at least one SEE paper and a day-by-day plan appears here. Each course stops at its own paper, and the day before belongs to it.</p>') + '</section>';
  }

  function deadlines(A) {
    var st = A.st, all = st.deadlines.slice().sort(function (a, b) { return a.due < b.due ? -1 : 1; });
    var row = function (d) {
      var n = U.daysUntil(d.due), c = d.code && A.course(d.code);
      return '<li class="' + (n >= 0 && n <= 3 ? 'is-soon' : '') + '"><span class="dl-date"><strong>' + U.fmtDate(d.due, { day: 'numeric' }) + '</strong>' + U.fmtDate(d.due, { month: 'short' }) + '</span><div><p class="dl-title">' + esc(d.title) + '</p><p class="dl-meta">' + (c ? esc(c.short || c.name) + ' · ' : '') + U.inDays(n) + '</p></div>' +
        '<button type="button" class="btn btn-sm btn-icon btn-quiet" data-del-dl="' + esc(d.id) + '" aria-label="Mark ' + esc(d.title) + ' done">' + icon('check', 'icon-16') + '</button></li>';
    };
    var ahead = all.filter(function (d) { return U.daysUntil(d.due) >= 0; }), past = all.filter(function (d) { return U.daysUntil(d.due) < 0; });
    return '<section class="tile" aria-labelledby="dla-h"><div class="tile-head"><h2 id="dla-h">Deadlines</h2></div>' + (ahead.length ? '<ul class="dl has-act">' + ahead.map(row).join('') + '</ul>' : '<p class="empty">Nothing due.</p>') +
      (past.length ? '<details class="tune"><summary>' + U.plural(past.length, 'past deadline') + '</summary><ul class="dl has-act">' + past.map(row).join('') + '</ul></details>' : '') +
      '<form class="inline-form" data-dl novalidate><label class="field grow"><span>What’s due</span><input class="input input-text" name="title" maxlength="100" autocomplete="off" placeholder="Lab record, AAT, review…"></label>' +
      '<label class="field"><span>Course</span><select class="input input-text" name="code"><option value="">None</option>' + st.courses.map(function (c) { return '<option value="' + esc(c.code) + '">' + esc(c.short || c.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>Due</span><input class="input" type="date" name="due" value="' + S.dayOffset(7) + '"></label><button class="btn btn-ghost" type="submit">' + icon('plus', 'icon-16') + 'Add</button></form><p class="field-error" data-dl-err role="alert" hidden></p></section>';
  }
  function fests(A) {
    return '<section class="tile" aria-labelledby="fe-h"><div class="tile-head"><h2 id="fe-h">Fests</h2></div><ul class="papers fests">' + A.st.fests.map(function (f, i) {
      return '<li><div><p>' + esc(f.name) + '</p><p class="meta">' + (f.date ? U.inDays(U.daysUntil(f.date)) : 'date not announced') + '</p></div><label class="sr-only" for="fe-' + i + '">' + esc(f.name) + ' start date</label><input class="input" id="fe-' + i + '" type="date" data-fest="' + i + '" value="' + esc(f.date) + '"></li>';
    }).join('') + '</ul></section>';
  }

  V.planner = function (A) {
    var st = A.st, view = A.view, today = P.iso(new Date()), first = P.firstExam(st);
    A.title('Planner');
    Object.keys(st.plan.done).forEach(function (k) { if (k.slice(0, 10) < today) delete st.plan.done[k]; });
    var head = function (tools) { return '<div class="page-head"><div><h1>Planner</h1><p class="meta">' + (first ? 'First SEE paper ' + U.inDays(U.daysUntil(first)) + ', ' + U.fmtDate(first, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Classes, papers and deadlines') + '</p></div>' + (tools || '') + '</div>'; };
    if (!st.courses.length) { view.innerHTML = head() + A.noCourses(); return; }
    view.innerHTML = head('<button type="button" class="btn btn-ghost" data-ics>' + icon('calendar', 'icon-16') + 'Add to my calendar</button>') + '<div class="grid">' + timetable(A) + '<div class="stack span-7">' + study(A) + deadlines(A) + '</div><div class="stack span-5">' + papers(A) + fests(A) + '</div></div>';
    var fail = function (sel, msg, el) { var e = view.querySelector(sel); e.hidden = false; e.textContent = msg; el.focus(); };

    view.querySelector('[data-tt]').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target, a = f.start.value, b = f.end.value, d = +f.day.value, day = st.timetable[d] = st.timetable[d] || [];
      if (!a || !b) return fail('[data-tt-err]', 'Enter when the class starts and ends.', a ? f.end : f.start);
      if (b <= a) return fail('[data-tt-err]', 'The class has to end after it starts.', f.end);
      var clash = day.filter(function (s) { return s[0] < b && a < s[1]; })[0];
      if (clash) return fail('[data-tt-err]', 'That overlaps ' + short(A, clash[2]) + ', ' + clash[0] + ' to ' + clash[1] + '.', f.start);
      day.push([a, b, f.code.value, f.room.value.trim()]); day.sort(function (x, y) { return x[0] < y[0] ? -1 : 1; });
      last = { day: d, start: b, end: '' };
      S.save(); A.refresh('[data-tt] [name="end"]'); U.toast('Added to ' + DAYS[d]);
    });
    view.querySelector('[data-dl]').addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target;
      if (!f.title.value.trim()) return fail('[data-dl-err]', 'Name the deadline, like “CN lab record”.', f.title);
      if (!P.isDate(f.due.value)) return fail('[data-dl-err]', 'Pick a due date.', f.due);
      st.deadlines.push({ id: 'd' + Date.now(), title: f.title.value.trim(), code: f.code.value, due: f.due.value });
      S.save(); A.refresh('[data-dl] [name="title"]');
    });
    view.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.delSlot) {
        var p = b.dataset.delSlot.split(':'), d = +p[0], i = +p[1], gone = st.timetable[d].splice(i, 1)[0]; S.save(); A.refresh();
        U.toast('Removed from ' + DAYS[d], { action: { label: 'Undo', run: function () { st.timetable[d].splice(i, 0, gone); S.save(); A.refresh(); } } });
      } else if (b.dataset.block) {
        var k = b.dataset.block; if (st.plan.done[k]) delete st.plan.done[k]; else st.plan.done[k] = true;
        S.save(); A.refresh('[data-block="' + k + '"]');
      } else if (b.hasAttribute('data-all-days')) { showAll = !showAll; A.refresh('[data-all-days]'); }
      else if (b.dataset.delDl) {
        var j = st.deadlines.findIndex(function (x) { return x.id === b.dataset.delDl; }), g = st.deadlines.splice(j, 1)[0]; S.save(); A.refresh();
        U.toast('Done: ' + g.title, { action: { label: 'Undo', run: function () { st.deadlines.splice(j, 0, g); S.save(); A.refresh(); } } });
      } else if (b.hasAttribute('data-ics')) {
        A.download('bmsce-semester-' + (st.profile.semester || '') + '.ics', P.calendar(st, today), 'text/calendar');
        U.toast(st.termEnd ? 'Open the file to add your classes, papers and deadlines' : 'Open the file to add your papers and deadlines. Set your last teaching day under Attendance to include classes.', { ms: 7000 });
      }
    });
    view.addEventListener('change', function (e) {
      var t = e.target;
      if (t.type === 'date' && t.value && t.value < '2020') return; // a year half typed
      if (t.dataset.exam) {
        var x = st.exams[t.dataset.exam] = st.exams[t.dataset.exam] || { date: '', time: '' };
        x[t.dataset.k] = t.value; if (!x.date) delete st.exams[t.dataset.exam];
        S.save(); A.refresh('#' + t.id);
      } else if (t.dataset.fest) { st.fests[+t.dataset.fest].date = t.value; S.save(); A.refresh('#' + t.id); }
      else if (t.hasAttribute('data-hours')) { st.plan.hours = Math.min(14, Math.max(1, Math.round(+t.value) || 4)); S.save(); A.refresh('[data-hours]'); }
      else if (t.dataset.weak) { st.plan.weak[t.dataset.weak] = +t.value; S.save(); A.refresh('[data-weak="' + t.dataset.weak + '"]'); }
    });
  };
})();
