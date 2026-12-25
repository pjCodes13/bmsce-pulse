/* BMSCE Pulse, CGPA page (the calculator plus the rest of the degree: backlogs, AICTE points, placement
   filters) and the page that finishes a semester. */
(function () {
  'use strict';
  var V = window.PulseViews = window.PulseViews || {};
  var P = window.PulsePlan, R = window.PulseRules, U = window.PulseUI, S = window.PulseStore;
  var esc = U.esc, fmt = U.fmt, icon = U.icon;
  function uid(p) { return p + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); }

  /* AICTE activity points ---------------------------------------------- */
  function aicteTile(A) {
    var st = A.st, target = A.aicteTarget(), sum = function (on) { return st.aicte.filter(function (a) { return !!a.signed === on; }).reduce(function (s, a) { return s + (+a.points || 0); }, 0); };
    var signed = sum(true), wait = sum(false);
    return '<section class="tile" id="aicte" aria-labelledby="ai-h"><div class="tile-head"><h2 id="ai-h">AICTE activity points</h2><span class="meta">' + (st.profile.entry === 'lateral' ? 'Lateral entry' : 'Regular entry') + '</span></div>' +
      '<p class="figline"><span class="num">' + signed + '</span><span class="muted">of ' + target + ' signed off' + (signed >= target ? ', done' : '') + (wait ? ' · ' + wait + ' waiting' : '') + '</span></p>' + A.aicteDots(signed, wait, target) +
      (st.aicte.length ? '<ul class="rows">' + st.aicte.map(function (a) {
        return '<li><div class="rows-main"><p>' + esc(a.title) + '</p><p class="meta">' + U.plural(a.points, 'point') + '</p></div>' + U.toggleMarkup('ai-' + a.id, a.signed ? 'Signed off' : 'Waiting', a.signed) +
          '<button type="button" class="btn btn-sm btn-icon btn-quiet" data-del-ai="' + esc(a.id) + '" aria-label="Remove ' + esc(a.title) + '">' + icon('x', 'icon-16') + '</button></li>';
      }).join('') + '</ul>' : '<p class="empty">Add each activity as you do it: NSS camps, workshops, volunteering. Turn it on once your proctor signs.</p>') +
      '<form class="inline-form" data-add-ai novalidate><label class="field grow"><span>Activity</span><input class="input input-text" name="title" maxlength="100" autocomplete="off"></label>' +
      '<label class="field w-num"><span>Points</span><input class="input" type="number" inputmode="numeric" name="points" min="1" max="100"></label><button class="btn btn-ghost" type="submit">' + icon('plus', 'icon-16') + 'Add</button></form><p class="field-error" data-err role="alert" hidden></p></section>';
  }

  /* Backlogs ----------------------------------------------------------------- */
  function backlogTile(A) {
    var st = A.st, open = st.backlogs.filter(function (b) { return !b.cleared; });
    return '<section class="tile" id="backlogs" aria-labelledby="bl-h"><div class="tile-head"><h2 id="bl-h">Backlogs</h2><span class="meta">' + (open.length ? open.length + ' to clear' : 'none') + '</span></div>' +
      (st.backlogs.length ? '<ul class="rows">' + st.backlogs.map(function (b) {
        return '<li class="' + (b.cleared ? 'is-done' : '') + '"><div class="rows-main"><p>' + esc(b.name || b.code) + '</p><p class="meta">' + esc(b.code) + (b.sem ? ' · semester ' + b.sem : '') + (b.credits ? ' · ' + U.plural(b.credits, 'credit') : '') + '</p></div>' + U.toggleMarkup('bl-' + b.id, 'Cleared', b.cleared) +
          '<button type="button" class="btn btn-sm btn-icon btn-quiet" data-del-bl="' + esc(b.id) + '" aria-label="Remove ' + esc(b.name || b.code) + '">' + icon('x', 'icon-16') + '</button></li>';
      }).join('') + '</ul>' + (st.backlogs.some(function (b) { return b.cleared; }) ? '<p class="meta">After clearing one, update that semester’s SGPA above from your new grade card.</p>' : '')
        : '<p class="empty">Nothing to clear. If a course ends in F or DX when you finish a semester, it’s added here for you.</p>') +
      '<form class="inline-form" data-add-bl novalidate><label class="field grow"><span>Course</span><input class="input input-text" name="name" maxlength="80" autocomplete="off"></label>' +
      '<label class="field w-num"><span>Semester</span><input class="input" type="number" inputmode="numeric" name="sem" min="1" max="8"></label><button class="btn btn-ghost" type="submit">' + icon('plus', 'icon-16') + 'Add</button></form><p class="field-error" data-err role="alert" hidden></p></section>';
  }

  function placementTile(A) {
    var st = A.st, cg = A.cg().value, open = st.backlogs.filter(function (b) { return !b.cleared; }).length;
    var rows = st.placement.map(function (p) { return { p: p, auto: !!p.auto, ok: p.auto === 'cgpa' ? cg != null && cg >= p.min : p.auto === 'backlogs' ? !open : !!p.done }; });
    return '<section class="tile" aria-labelledby="pl-h"><div class="tile-head"><h2 id="pl-h">Placement filters</h2><span class="meta">' + rows.filter(function (r) { return r.ok; }).length + ' of ' + rows.length + ' met</span></div><ul class="checks">' + rows.map(function (r) {
      return '<li><span>' + esc(r.p.label) + '</span>' + (r.auto ? '<span class="auto ' + (r.ok ? 'ok' : 'no') + '">' + icon(r.ok ? 'check' : 'x', 'icon-16') + (r.p.auto === 'cgpa' ? (cg == null ? 'No CGPA yet' : fmt(cg)) : r.ok ? 'None' : open) + '</span>' : U.toggleMarkup('pl-' + r.p.id, r.p.label, r.ok)) + '</li>';
    }).join('') + '</ul></section>';
  }

  function recordTile(A) {
    var done = A.st.semesters.filter(function (s) { return s.courses && s.courses.length; });
    return '<section class="tile" aria-labelledby="rc-h"><div class="tile-head"><h2 id="rc-h">Finished semesters</h2></div>' +
      (done.length ? done.map(function (s) {
        return '<details class="rec"><summary><span>Semester ' + s.sem + '</span><span class="num">' + fmt(+s.sgpa) + '</span></summary><table class="table"><tbody>' + s.courses.map(function (c) {
          return '<tr><td>' + esc(c.name) + ' <span class="meta">' + U.plural(c.credits, 'credit') + '</span></td><td class="r num' + (/^(F|DX|AB)$/.test(c.grade) ? ' risk-text' : '') + '">' + esc(c.grade) + '</td></tr>';
        }).join('') + '</tbody></table></details>';
      }).join('') : '<p class="empty">Finish a semester in Pulse and its grades are kept here, course by course.</p>') +
      (A.st.courses.length ? '<div class="row-actions"><a class="btn btn-ghost" href="#/finish">Finish semester ' + (A.st.profile.semester || '') + '</a></div>' : '') + '</section>';
  }

  V.degree = function (A) {
    var st = A.st, view = A.view;
    A.title('CGPA');
    view.innerHTML = '<div class="page-head"><div><h1>CGPA and degree</h1><p class="meta">On BMSCE’s 10-point scale</p></div></div>' +
      '<div class="grid"><div class="tile span-12" data-calc></div>' + '<div class="stack span-6">' + aicteTile(A) + recordTile(A) + '</div><div class="stack span-6">' + backlogTile(A) + placementTile(A) + '</div></div>';
    window.PulseCalc.mount(view.querySelector('[data-calc]'), { id: 'ac', onChange: A.rail });

    function form(sel, check, add) {
      var f = view.querySelector(sel), err = f.nextElementSibling;
      f.addEventListener('submit', function (e) {
        e.preventDefault(); var bad = check(f); err.hidden = !bad; err.textContent = bad ? bad[0] : '';
        if (bad) { bad[1].focus(); return; }
        add(f); S.save(); A.refresh(sel + ' input');
      });
    }
    form('[data-add-ai]', function (f) { return !f.title.value.trim() ? ['Name the activity.', f.title] : !(+f.points.value >= 1 && +f.points.value <= 100) ? ['Enter its points, 1 to 100.', f.points] : null; },
      function (f) { st.aicte.push({ id: uid('a'), title: f.title.value.trim(), points: Math.round(+f.points.value), signed: false, date: P.iso(new Date()) }); });
    form('[data-add-bl]', function (f) { return !f.name.value.trim() ? ['Name the course.', f.name] : f.sem.value && !(+f.sem.value >= 1 && +f.sem.value <= 8) ? ['Semesters run from 1 to 8.', f.sem] : null; },
      function (f) { st.backlogs.push({ id: uid('b'), code: '', name: f.name.value.trim(), credits: 0, sem: +f.sem.value || null, cleared: false, since: P.iso(new Date()) }); });

    view.addEventListener('click', function (e) {
      var b = e.target.closest('[data-del-ai],[data-del-bl]'); if (!b) return;
      var key = b.dataset.delAi ? 'aicte' : 'backlogs', id = b.dataset.delAi || b.dataset.delBl;
      var i = st[key].findIndex(function (x) { return x.id === id; }), gone = st[key].splice(i, 1)[0];
      S.save(); A.refresh();
      U.toast('Removed ' + (gone.title || gone.name), { action: { label: 'Undo', run: function () { st[key].splice(i, 0, gone); S.save(); A.refresh(); } } });
    });
    view.addEventListener('toggle', function (e) {
      var id = e.target.id || '', find = function (l) { return l.filter(function (x) { return x.id === id.slice(3); })[0]; }, x;
      if (id.indexOf('ai-') === 0 && (x = find(st.aicte))) x.signed = e.detail.on;
      else if (id.indexOf('bl-') === 0 && (x = find(st.backlogs))) x.cleared = e.detail.on;
      else if (id.indexOf('pl-') === 0 && (x = find(st.placement))) x.done = e.detail.on;
      else return;
      S.save(); A.refresh('#' + CSS.escape(id));
    });
  };

  /* FINISH A SEMESTER ---------------------------------------------------- */
  var grades = {};
  V.finish = function (A) {
    var st = A.st, view = A.view, sem = st.profile.semester || st.semesters.length + 1;
    A.title('Finish semester ' + sem);
    if (!st.courses.length) { view.innerHTML = '<div class="page-head"><div><h1>Finish the semester</h1></div></div>' + A.noCourses(); return; }
    var opts = R.sortedGrades(st.rules).map(function (g) { return [g.letter, g.letter + ' · ' + g.points]; });
    if (!opts.some(function (o) { return o[0] === 'F'; })) opts.push(['F', 'F · 0']);
    opts.push(['DX', 'DX · not eligible'], ['AB', 'AB · absent']);
    view.innerHTML = '<div class="page-head"><div><a class="back" href="#/courses">' + icon('arrow-left', 'icon-16') + 'Courses</a><h1>Finish semester ' + sem + '</h1><p class="meta">Copy the grades from your grade card</p></div></div>' +
      '<div class="grid"><section class="tile span-8" aria-labelledby="fn-h"><h2 id="fn-h" class="sr-only">Grades</h2><ul class="fin">' + st.courses.map(function (c, i) {
        return '<li><label for="fg-' + i + '">' + esc(c.name) + ' <span class="meta">' + U.plural(c.credits, 'credit') + '</span></label><select class="input" id="fg-' + i + '" data-grade="' + esc(c.code) + '"><option value="">Grade…</option>' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (grades[c.code] === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></li>';
      }).join('') + '</ul></section>' +
      '<aside class="tile span-4 fin-out" aria-labelledby="fo-h"><h2 id="fo-h" class="meta">SGPA for semester ' + sem + '</h2><p class="cg-big num grad-text" data-sg aria-live="polite">–</p><p class="tile-note" data-after></p>' +
      '<button type="button" class="btn btn-primary" data-hold data-hold-hint="Press and hold to finish the semester" data-finish-sem disabled>Hold to finish semester ' + sem + '</button>' +
      '<p class="tile-note">Saves this SGPA to your CGPA, then empties courses, attendance, timetable and deadlines ready for semester ' + Math.min(st.rules.totalSemesters, sem + 1) + '. AICTE points, teachers and past semesters stay.</p></aside></div>';
    U.bindHold(view);
    function update() {
      var r = P.semesterResult(st, grades), past = st.semesters.filter(function (s) { return s.sem !== sem && s.sgpa !== ''; });
      view.querySelector('[data-sg]').textContent = r.sgpa == null ? '–' : fmt(r.sgpa);
      var left = r.rows.filter(function (x) { return x.points == null; }).length;
      view.querySelector('[data-after]').textContent = !r.complete ? (left === r.rows.length ? 'Pick a grade for every course.' : U.plural(left, 'grade') + ' to go.')
        : 'CGPA becomes ' + fmt(R.cgpa(past.concat([{ sgpa: r.sgpa, credits: r.credits }])).value) + '.' + (r.failed.length ? ' ' + r.failed.map(function (x) { return x.name; }).join(' and ') + (r.failed.length === 1 ? ' joins' : ' join') + ' your backlogs.' : '');
      view.querySelector('[data-finish-sem]').disabled = !r.complete;
    }
    view.addEventListener('change', function (e) { if (e.target.dataset.grade) { grades[e.target.dataset.grade] = e.target.value; update(); } });
    view.querySelector('[data-finish-sem]').addEventListener('hold', function () {
      if (!P.semesterResult(st, grades).complete) return;
      var before = JSON.parse(JSON.stringify(st)), res = P.finishSemester(st, grades, P.iso(new Date()));
      grades = {}; S.save(); location.hash = '#/calculator';
      U.toast('Semester ' + sem + ' saved with SGPA ' + fmt(res.sgpa), { ms: 12000, action: { label: 'Undo', run: function () { Object.keys(before).forEach(function (k) { st[k] = before[k]; }); S.save(); A.refresh(); } } });
    });
    update();
  };
})();
