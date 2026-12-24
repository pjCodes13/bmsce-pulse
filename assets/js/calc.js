/* BMSCE Pulse: the CGPA calculator, shared by the landing page and the app. */
(function () {
  'use strict';
  var R = window.PulseRules, S = window.PulseStore, U = window.PulseUI;

  function mount(el, opts) {
    opts = opts || {};
    var st = S.state;
    var mode = 'sem';
    var courseRows = [{ name: '', credits: '', grade: '' }];
    var target = { cgpa: '', credits: '' };

    el.classList.add('calc');
    el.innerHTML =
      '<div class="calc-input">' +
        '<div class="seg" role="tablist" aria-label="How you want to enter grades">' +
          '<button type="button" role="tab" id="' + opts.id + '-t1" aria-selected="true" aria-controls="' + opts.id + '-p">Semester SGPAs</button>' +
          '<button type="button" role="tab" id="' + opts.id + '-t2" aria-selected="false" aria-controls="' + opts.id + '-p">One semester, by course</button>' +
        '</div>' +
        '<div class="calc-rows" id="' + opts.id + '-p" role="tabpanel"></div>' +
        '<div class="calc-toggles">' +
          U.toggleMarkup(opts.id + '-pct', 'Show as percentage', st.prefs.showPercent) +
          U.toggleMarkup(opts.id + '-bl', 'Count F grades (backlogs)', st.prefs.includeBacklogs) +
        '</div>' +
      '</div>' +
      '<div class="calc-out" aria-live="polite">' +
        '<p class="meta calc-out-label">Your CGPA</p>' +
        '<p class="calc-big num" data-big>–</p>' +
        '<p class="calc-sub" data-sub></p>' +
        '<div class="calc-target">' +
          '<p class="calc-target-title">Aim for a CGPA</p>' +
          '<div class="calc-target-fields">' +
            '<label class="field"><span>Target CGPA</span><input class="input" type="number" inputmode="decimal" step="0.01" min="0" max="10" data-target value="' + target.cgpa + '"></label>' +
            '<label class="field"><span>Credits per semester left</span><input class="input" type="number" inputmode="numeric" min="1" max="40" data-tcred value="' + target.credits + '"></label>' +
          '</div>' +
          '<p class="calc-plan" data-plan></p>' +
        '</div>' +
      '</div>';

    var rowsEl = el.querySelector('.calc-rows');
    var big = el.querySelector('[data-big]'), sub = el.querySelector('[data-sub]'), plan = el.querySelector('[data-plan]');
    var label = el.querySelector('.calc-out-label');

    function semRows() {
      var html = '<div class="calc-head" aria-hidden="true"><span>Semester</span><span>SGPA</span><span>Credits</span><span></span></div>';
      st.semesters.forEach(function (s, i) {
        var bad = s.sgpa !== '' && (isNaN(+s.sgpa) || +s.sgpa < 0 || +s.sgpa > 10);
        html += '<div class="calc-row" data-i="' + i + '">' +
          '<span class="calc-sem">Sem ' + (i + 1) + '</span>' +
          '<label class="sr-only" for="' + opts.id + '-g' + i + '">Semester ' + (i + 1) + ' SGPA</label>' +
          '<input class="input" id="' + opts.id + '-g' + i + '" type="number" inputmode="decimal" step="0.01" min="0" max="10" data-k="sgpa" value="' + U.esc(s.sgpa) + '" aria-invalid="' + bad + '"' + (bad ? ' aria-describedby="' + opts.id + '-e' + i + '"' : '') + '>' +
          '<label class="sr-only" for="' + opts.id + '-c' + i + '">Semester ' + (i + 1) + ' credits</label>' +
          '<input class="input" id="' + opts.id + '-c' + i + '" type="number" inputmode="numeric" min="0" max="40" data-k="credits" value="' + U.esc(s.credits) + '">' +
          '<button type="button" class="btn btn-sm btn-icon btn-quiet" data-del aria-label="Remove semester ' + (i + 1) + '">' + U.icon('x', 'icon-16') + '</button>' +
          (bad ? '<p class="field-error" id="' + opts.id + '-e' + i + '">SGPA is on a 10-point scale. Enter a number from 0 to 10.</p>' : '') +
          '</div>';
      });
      html += '<div class="calc-actions"><button type="button" class="btn btn-sm btn-ghost" data-add' + (st.semesters.length >= st.rules.totalSemesters ? ' disabled' : '') + '>' + U.icon('plus', 'icon-16') + 'Add semester ' + (st.semesters.length + 1) + '</button></div>';
      return html;
    }

    function gradeOptions(sel) {
      return '<option value=""' + (sel ? '' : ' selected') + '>Grade…</option>' + R.sortedGrades(st.rules).map(function (g) {
        return '<option value="' + g.letter + '"' + (g.letter === sel ? ' selected' : '') + '>' + g.letter + ' · ' + g.points + '</option>';
      }).join('');
    }
    function courseRowsHtml() {
      var html = '<div class="calc-head calc-head-course" aria-hidden="true"><span>Course</span><span>Credits</span><span>Grade</span><span></span></div>';
      courseRows.forEach(function (c, i) {
        html += '<div class="calc-row calc-row-course" data-i="' + i + '">' +
          '<label class="sr-only" for="' + opts.id + '-n' + i + '">Course ' + (i + 1) + ' name</label>' +
          '<input class="input input-text" id="' + opts.id + '-n' + i + '" type="text" data-k="name" value="' + U.esc(c.name) + '" autocomplete="off" placeholder="Course name…">' +
          '<label class="sr-only" for="' + opts.id + '-cc' + i + '">Course ' + (i + 1) + ' credits</label>' +
          '<input class="input" id="' + opts.id + '-cc' + i + '" type="number" inputmode="numeric" min="0" max="10" data-k="credits" value="' + c.credits + '">' +
          '<label class="sr-only" for="' + opts.id + '-gg' + i + '">Course ' + (i + 1) + ' grade</label>' +
          '<select class="input" id="' + opts.id + '-gg' + i + '" data-k="grade">' + gradeOptions(c.grade) + '</select>' +
          '<button type="button" class="btn btn-sm btn-icon btn-quiet" data-del aria-label="Remove course ' + (i + 1) + '">' + U.icon('x', 'icon-16') + '</button>' +
          '</div>';
      });
      var sg = courseSgpa();
      html += '<div class="calc-actions"><button type="button" class="btn btn-sm btn-ghost" data-add>' + U.icon('plus', 'icon-16') + 'Add course</button>' +
        '<span class="calc-sgpa">SGPA <strong class="num">' + U.fmt(sg.value) + '</strong> · <span class="num">' + sg.credits + '</span> credits</span>' +
        '<button type="button" class="btn btn-sm btn-quiet" data-push' + (sg.value == null || st.semesters.length >= st.rules.totalSemesters ? ' disabled' : '') + '>Save as semester ' + (st.semesters.length + 1) + '</button></div>';
      return html;
    }
    function courseSgpa() {
      var pts = {};
      st.rules.grades.forEach(function (g) { pts[g.letter] = g.points; });
      var rows = courseRows.filter(function (c) { return c.grade && (st.prefs.includeBacklogs || c.grade !== 'F'); })
        .map(function (c) { return { credits: +c.credits || 0, points: pts[c.grade] }; });
      var cr = rows.reduce(function (a, r) { return a + r.credits; }, 0);
      return { value: R.sgpa(rows), credits: cr };
    }

    function renderRows() { rowsEl.innerHTML = mode === 'sem' ? semRows() : courseRowsHtml(); }

    function renderOut() {
      var cg = R.cgpa(st.semesters.filter(function (s) { return s.sgpa !== '' && +s.sgpa >= 0 && +s.sgpa <= 10; }));
      var pct = R.percent(st.rules, cg.value);
      var n = st.semesters.filter(function (s) { return s.sgpa !== '' && +s.credits > 0; }).length;
      if (cg.value == null) {
        big.textContent = '–';
        label.textContent = 'Your CGPA';
        sub.textContent = 'Enter at least one semester’s SGPA and credits.';
      } else if (st.prefs.showPercent) {
        label.textContent = 'Your percentage';
        big.textContent = U.fmt(pct) + '%';
        sub.innerHTML = 'CGPA <span class="num">' + U.fmt(cg.value) + '</span> across ' + U.plural(cg.credits, 'credit') + ' in ' + U.plural(n, 'semester') + '.';
      } else {
        label.textContent = 'Your CGPA';
        big.textContent = U.fmt(cg.value);
        sub.innerHTML = 'That’s <span class="num">' + U.fmt(pct) + '%</span>, across ' + U.plural(cg.credits, 'credit') + ' in ' + U.plural(n, 'semester') + '.';
      }
      var t = parseFloat(target.cgpa), tc = parseFloat(target.credits);
      if (target.cgpa === '' || target.credits === '') { plan.textContent = 'Enter a target CGPA and the credits you expect each semester, and Pulse shows the SGPA you need from here.'; }
      else if (cg.value == null) { plan.textContent = 'Add your past semesters first.'; }
      else if (isNaN(t) || t < 0 || t > 10) { plan.innerHTML = '<span class="risk-text">Enter a target between 0 and 10.</span>'; }
      else if (isNaN(tc) || tc <= 0) { plan.innerHTML = '<span class="risk-text">Enter the credits you expect each semester, usually 18 to 24.</span>'; }
      else {
        var p = R.targetPlan(st.rules, st.semesters, t, tc);
        if (p.left === 0) plan.textContent = 'All ' + st.rules.totalSemesters + ' semesters are in. Your final CGPA is ' + U.fmt(cg.value) + '.';
        else if (p.need > 10) plan.innerHTML = '<span class="risk-text">Out of reach.</span> Even 10.00 in each of the ' + U.plural(p.left, 'semester') + ' left gets you to <span class="num">' + U.fmt(p.best) + '</span>.';
        else if (p.need <= 0) plan.innerHTML = 'You are already past it. Any passing SGPA in the ' + U.plural(p.left, 'semester') + ' left keeps you there.';
        else plan.innerHTML = 'You need an SGPA of <strong class="num">' + U.fmt(p.need) + '</strong> in each of the ' + U.plural(p.left, 'semester') + ' left' + (st.prefs.showPercent ? ' to finish at ' + U.fmt(t * st.rules.percentFactor) + '%.' : '.');
      }
      if (opts.onChange) opts.onChange();
    }

    function commit() { S.save(); renderOut(); }

    el.querySelectorAll('[role="tab"]').forEach(function (tab, i) {
      tab.addEventListener('click', function () {
        mode = i === 0 ? 'sem' : 'course';
        el.querySelectorAll('[role="tab"]').forEach(function (t, j) { t.setAttribute('aria-selected', j === i ? 'true' : 'false'); });
        rowsEl.setAttribute('aria-labelledby', tab.id);
        el.querySelector('#' + opts.id + '-bl').hidden = mode !== 'course';
        renderRows();
      });
    });

    rowsEl.addEventListener('input', function (e) {
      var row = e.target.closest('[data-i]'); if (!row) return;
      var i = +row.dataset.i, k = e.target.dataset.k;
      if (mode === 'sem') {
        st.semesters[i][k] = e.target.value === '' ? '' : +e.target.value;
        var bad = k === 'sgpa' && e.target.value !== '' && (+e.target.value < 0 || +e.target.value > 10);
        e.target.setAttribute('aria-invalid', bad ? 'true' : 'false');
        // the message appears beside the field; redrawing the rows would throw away the visitor's place
        var msg = row.querySelector('.field-error');
        if (bad && !msg) { msg = document.createElement('p'); msg.className = 'field-error'; msg.id = opts.id + '-e' + i; msg.textContent = 'SGPA is on a 10-point scale. Enter a number from 0 to 10.'; row.appendChild(msg); e.target.setAttribute('aria-describedby', msg.id); }
        else if (!bad && k === 'sgpa' && msg) { msg.remove(); e.target.removeAttribute('aria-describedby'); }
        commit();
      } else {
        courseRows[i][k] = k === 'credits' ? +e.target.value : e.target.value;
        var sgEl = rowsEl.querySelector('.calc-sgpa');
        var sg = courseSgpa();
        if (sgEl) sgEl.innerHTML = 'SGPA <strong class="num">' + U.fmt(sg.value) + '</strong> · <span class="num">' + sg.credits + '</span> credits';
      }
    });
    rowsEl.addEventListener('change', function (e) {
      if (mode === 'course' && e.target.dataset.k === 'grade') renderRows();
    });
    rowsEl.addEventListener('click', function (e) {
      var del = e.target.closest('[data-del]'), add = e.target.closest('[data-add]'), push = e.target.closest('[data-push]');
      if (mode === 'sem') {
        if (del) {
          var i = +del.closest('[data-i]').dataset.i;
          var removed = st.semesters.splice(i, 1)[0];
          renderRows(); commit();
          U.toast('Removed semester ' + (i + 1), { action: { label: 'Undo', run: function () { st.semesters.splice(i, 0, removed); renderRows(); commit(); } } });
        } else if (add && !add.disabled) {
          st.semesters.push({ sem: st.semesters.length + 1, sgpa: '', credits: '' });
          renderRows(); commit();
          var inputs = rowsEl.querySelectorAll('[data-k="sgpa"]'); inputs[inputs.length - 1].focus();
        }
      } else {
        if (del) { courseRows.splice(+del.closest('[data-i]').dataset.i, 1); renderRows(); }
        else if (add) { courseRows.push({ name: '', credits: '', grade: '' }); renderRows(); }
        else if (push && !push.disabled) {
          var sg = courseSgpa();
          st.semesters.push({ sem: st.semesters.length + 1, sgpa: R.round(sg.value, 2), credits: sg.credits });
          commit();
          U.toast('Saved as semester ' + st.semesters.length + ' with SGPA ' + U.fmt(sg.value));
          el.querySelectorAll('[role="tab"]')[0].click();
        }
      }
    });

    el.querySelector('[data-target]').addEventListener('input', function (e) { target.cgpa = e.target.value; renderOut(); });
    el.querySelector('[data-tcred]').addEventListener('input', function (e) { target.credits = e.target.value; renderOut(); });
    el.addEventListener('toggle', function (e) {
      if (e.target.id === opts.id + '-pct') { st.prefs.showPercent = e.detail.on; commit(); }
      if (e.target.id === opts.id + '-bl') { st.prefs.includeBacklogs = e.detail.on; S.save(); if (mode === 'course') renderRows(); }
    });

    el.querySelector('#' + opts.id + '-bl').hidden = true;
    renderRows(); renderOut();
    return { refresh: function () { renderRows(); renderOut(); } };
  }

  window.PulseCalc = { mount: mount };
})();
