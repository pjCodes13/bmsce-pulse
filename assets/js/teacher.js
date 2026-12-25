/* BMSCE Pulse teacher portal: students who shared their standing with this teacher's college address. */
(function () {
  'use strict';
  var U = window.PulseUI, esc = U.esc, fmt = U.fmt;
  var main = document.querySelector('[data-main]'), who = document.querySelector('[data-who]');
  var all = [], filter = 'all', query = '';

  function signInScreen(msg, googleOn) {
    main.innerHTML = '<section class="tile tp-gate" data-reveal><h1 class="tp-h grad-text">For teachers and proctors</h1>' +
      '<p class="tp-sub">See attendance and CIE standing for the students who chose to share it with you. You only see what they share, and only after signing in with your own college account.</p>' +
      (msg ? '<p class="auth-err">' + esc(msg) + '</p>' : '') +
      (googleOn ? '<a class="btn btn-primary" href="/auth/google?as=teacher">Sign in with your @bmsce.ac.in Google account</a>'
        : '<p class="meta">Google sign-in isn’t set up on this Pulse server yet, so the teacher view can’t open. Whoever runs it needs to add a Google OAuth client.</p>') +
      '</section>';
    U.enhance(main);
  }

  function row(s) {
    var att = s.courses.filter(function (c) { return c.attendanceRisk; }), cie = s.courses.filter(function (c) { return c.cieRisk; });
    var flags = att.map(function (c) { return '<span class="pill-tag is-risk"><span class="dot"></span>' + esc(c.code) + ' attendance ' + fmt(c.attendancePct, 0) + '%</span>'; })
      .concat(cie.map(function (c) { return '<span class="pill-tag is-risk"><span class="dot"></span>' + esc(c.code) + ' CIE ' + fmt(c.cie, c.cie % 1 ? 1 : 0) + ' of ' + c.cieMax + '</span>'; }));
    return '<details class="tp-student' + (s.risk ? ' is-risk' : '') + '"><summary>' +
      '<span class="tp-name"><strong>' + esc(s.name) + '</strong><span class="meta">' + esc(s.usn) + (s.branch ? ' · ' + esc(s.branch) : '') + (s.semester ? ' · sem ' + s.semester : '') + (s.section ? ' ' + esc(s.section) : '') + '</span></span>' +
      '<span class="tp-flags">' + (flags.length ? flags.join('') : '<span class="meta">On track</span>') + '</span></summary>' +
      '<table class="table tp-table"><thead><tr><th scope="col">Course</th><th scope="col" class="r">Attendance</th><th scope="col" class="r">CIE so far</th></tr></thead><tbody>' +
      s.courses.map(function (c) {
        return '<tr><td>' + esc(c.name) + ' <span class="meta">' + esc(c.code) + '</span></td>' +
          '<td class="r num' + (c.attendanceRisk ? ' risk-text' : '') + '">' + (c.held ? c.attended + ' of ' + c.held + ' · ' + fmt(c.attendancePct, 1) + '%' : '–') + '</td>' +
          '<td class="r num' + (c.cieRisk ? ' risk-text' : '') + '">' + fmt(c.cie, c.cie % 1 ? 1 : 0) + ' of ' + c.cieMax + (c.ciePending ? ' <span class="meta">pending</span>' : '') + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<p class="meta">Updated ' + (s.updatedAt ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(s.updatedAt)) : '–') + '</p></details>';
  }

  function render() {
    var list = all.filter(function (s) {
      if (filter === 'risk' && !s.risk) return false;
      if (query && (s.name + ' ' + s.usn).toLowerCase().indexOf(query) === -1) return false;
      return true;
    });
    var atRisk = all.filter(function (s) { return s.risk; }).length;
    document.querySelector('[data-list]').innerHTML = list.length ? list.map(row).join('')
      : '<p class="empty">' + (all.length ? 'No students match.' : 'No students have shared with you yet. Ask them to add your college email under Teachers in their Pulse settings and turn sharing on.') + '</p>';
    document.querySelector('[data-count]').textContent = U.plural(all.length, 'student') + ' · ' + atRisk + (atRisk === 1 ? ' needs' : ' need') + ' attention';
  }

  function portal(data) {
    var t = data.teacher;
    who.innerHTML = '<span class="meta">' + esc(t.email) + '</span><button type="button" class="btn btn-sm btn-ghost" data-out>Sign out</button>';
    who.querySelector('[data-out]').addEventListener('click', function () {
      fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).then(function () { location.reload(); });
    });
    main.innerHTML = '<div class="tp-head"><div><h1 class="tp-h grad-text">Your students</h1><p class="meta" data-count></p></div>' +
      '<div class="tp-tools"><div class="seg" role="tablist" aria-label="Filter"><button type="button" role="tab" aria-selected="true" data-f="all">Everyone</button><button type="button" role="tab" aria-selected="false" data-f="risk">Needs attention</button></div>' +
      '<label class="sr-only" for="tp-q">Search by name or USN</label><input class="input input-text tp-q" id="tp-q" type="search" placeholder="Search name or USN…" autocomplete="off"></div></div>' +
      '<div class="tp-list" data-list></div>';
    all = data.students;
    main.querySelectorAll('[data-f]').forEach(function (b) {
      b.addEventListener('click', function () {
        filter = b.dataset.f;
        main.querySelectorAll('[data-f]').forEach(function (x) { x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
        render();
      });
    });
    main.querySelector('#tp-q').addEventListener('input', function (e) { query = e.target.value.trim().toLowerCase(); render(); });
    render();
    U.enhance(main);
  }

  Promise.all([
    fetch('/api/config').then(function (r) { return r.json(); }).catch(function () { return {}; }),
    fetch('/api/teacher/students', { credentials: 'same-origin' }).then(function (r) { return r.json().then(function (j) { j.status = r.status; return j; }); })
  ]).then(function (res) {
    var cfg = res[0], r = res[1];
    if (r.status === 200) portal(r);
    else if (r.status === 403) signInScreen('You’re signed in with a USN account. Teachers sign in with their college Google account.', cfg.google);
    else signInScreen(null, cfg.google);
  }, function () { signInScreen('Can’t reach the Pulse server. Check your connection and try again.', false); });
})();
