/* BMSCE Pulse: the student's data. It comes only from their signed-in account (cached on their device). Guests get an empty state that is never stored. */
(function () {
  'use strict';
  var R = window.PulseRules, P = window.PulsePlan;
  var KEY = 'bmsce-pulse:v2';
  var SYNC = 'bmsce-pulse:sync'; // what the server had when this device last heard from it, and whether edits are waiting
  var PREFS = 'bmsce-pulse:prefs';
  try { localStorage.removeItem('bmsce-pulse:v1'); } catch (e) { /* old sample-data cache */ }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoDate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dayOffset(n) {
    var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n);
    return isoDate(d);
  }

  /* An empty semester: nothing is filled in until the student enters it. */
  function empty(profile) {
    return {
      version: 2,
      rules: R.clone(R.DEFAULT_RULES),
      profile: Object.assign({
        name: '', usn: '', email: '', branch: '', branchShort: '', semester: null, section: '', entry: 'regular',
        proctorName: '', proctorEmail: '', teachers: [], shareWith: [], complete: false
      }, profile || {}),
      prefs: { theme: readPrefs().theme || 'dark', showPercent: false, includeBacklogs: true, examMode: false },
      semesters: [],
      backlogs: [],
      courses: [],
      timetable: { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] },
      deadlines: [],
      seeStart: '',
      exams: {},        // course code -> { date, time }
      holidays: [],     // days with no classes
      termEnd: '',      // last teaching day
      plan: { hours: 4, weak: {}, done: {} },
      aicte: [],
      placement: [
        { id: 'p1', label: 'CGPA 7.0 or more', auto: 'cgpa', min: 7.0 },
        { id: 'p2', label: 'CGPA 7.5 or more', auto: 'cgpa', min: 7.5 },
        { id: 'p3', label: 'CGPA 8.5 or more', auto: 'cgpa', min: 8.5 },
        { id: 'p4', label: 'No active backlogs', auto: 'backlogs' },
        { id: 'p5', label: 'Two projects on your resume', done: false },
        { id: 'p6', label: 'An internship done', done: false },
        { id: 'p7', label: '150 or more coding problems solved', done: false }
      ],
      fests: [
        { name: 'Phase Shift', kind: 'Technical fest', date: '' },
        { name: 'Utsav', kind: 'Cultural fest', date: '' }
      ],
      requests: [],
      log: {}
    };
  }

  /* A course as the student defines it. CIE parts are theirs to name and size. */
  function newCourse(o) {
    return Object.assign({ code: '', short: '', name: '', credits: 3, type: 'theory', lab: false, attended: 0, held: 0, see: null, asOf: isoDate(new Date()), days: [], cie: {}, log: [] }, o || {});
  }

  /* Attendance history is only what the student logs in Pulse, day by day. */
  function attendanceLog(course) { return (course.log || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }); }
  /* One class, outside the timetable (a make-up class, or a course with no slots yet) */
  function markAttendance(course, present, date) {
    var e = { date: date || isoDate(new Date()), state: present ? 'present' : 'absent' };
    course.log = course.log || [];
    course.log.push(e);
    course.held++; if (present) course.attended++;
    return e;
  }
  function unmarkAttendance(course, entry) {
    var i = (course.log || []).indexOf(entry);
    if (i === -1) return;
    course.log.splice(i, 1);
    course.held--; if (entry.state === 'present') course.attended--;
  }

  /* Only the theme is remembered for guests. */
  function readPrefs() { try { return JSON.parse(localStorage.getItem(PREFS)) || {}; } catch (e) { return {}; } }
  function writePrefs() { try { localStorage.setItem(PREFS, JSON.stringify({ theme: state.prefs.theme })); } catch (e) { /* ignore */ } }

  function migrate(s) {
    var base = empty();
    Object.keys(base).forEach(function (k) { if (s[k] === undefined) s[k] = base[k]; });
    s.profile = Object.assign(base.profile, s.profile);
    s.courses.forEach(function (c) {
      if (!c.log) c.log = []; if (!c.type) c.type = c.lab ? 'lab' : 'theory';
      c.code = String(c.code || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20);
      if (!c.cie || typeof c.cie !== 'object') c.cie = {};
      // totals saved before Pulse tracked single classes already cover everything up to now
      if (!c.asOf) c.asOf = isoDate(new Date());
    });
    s.plan = Object.assign({ hours: 4, weak: {}, done: {} }, s.plan);
    // today's marks used to be kept by position in the timetable; tie each one to its class instead
    Object.keys(s.log || {}).forEach(function (date) {
      var slots = (s.timetable || {})[P.parse(date).getDay()] || [];
      Object.keys(s.log[date]).forEach(function (i) {
        var slot = slots[i], c = slot && s.courses.filter(function (x) { return x.code === slot[2]; })[0];
        var e = c && c.log.filter(function (x) { return x.date === date && !x.at; })[0];
        if (e) e.at = slot[0];
      });
    });
    s.log = {};
    s.version = 2;
    return s;
  }

  /* Cached copy of the signed-in student's data, so a remembered device opens instantly. */
  function loadCache() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { var s = JSON.parse(raw); if (s && s.version === 2 && s.profile && s.profile.usn) return migrate(s); }
    } catch (e) { /* storage off or corrupt */ }
    return null;
  }

  var listeners = [];
  var cached = loadCache();
  var state = cached || empty();

  /* Account sync ---------------------------------------------------------
     Every save carries the revision it was based on. If another device saved first, the server returns
     that copy and the two are merged, so neither device's edits are lost. Edits still waiting to go up
     are remembered on the device, so closing the tab or losing signal doesn't drop them. */
  var user = null, pushTimer = null, retryTimer = null, inFlight = false, syncListeners = [], remoteListeners = [], connected = false;
  var dirty = false, rev = 0, base = null, lastSent = '';
  if (cached) { var kept = readSync(); if (kept && kept.usn === cached.profile.usn) { dirty = !!kept.dirty; rev = kept.rev || 0; base = kept.base || null; } }
  function readSync() { try { return JSON.parse(localStorage.getItem(SYNC)); } catch (e) { return null; } }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function syncStatus(s) { syncListeners.forEach(function (fn) { fn(s, user); }); }
  function api(method, url, body, more) {
    return fetch(url, Object.assign({
      method: method, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined
    }, more)).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; });
    });
  }
  function push(leaving) {
    if (!user || !dirty) return;
    if (inFlight && !leaving) { again(400); return; }
    clearTimeout(pushTimer); clearTimeout(retryTimer);
    var sent = JSON.stringify(state), id = user.id;
    if (inFlight && sent === lastSent) return; // already on its way
    lastSent = sent;
    if (!id) { connect(); return; } // opened offline: find out who is signed in first
    var body = '{"state":' + sent + ',"rev":' + rev + ',"owner":' + JSON.stringify(id) + '}';
    inFlight = true; syncStatus('saving');
    api('PUT', '/api/state', body, leaving && body.length < 60000 ? { keepalive: true } : null).then(function (r) {
      inFlight = false;
      if (r.status === 409 && r.switched) { clearCache(); location.reload(); return; }
      if (r.status === 409 && r.conflict) { adopt(r); push(); return; }
      if (r.status === 200) { rev = r.rev; base = JSON.parse(sent); dirty = JSON.stringify(state) !== sent; writeCache(); if (dirty) again(400); }
      if (r.status === 401) { user = null; } // keep the cache: signing in again sends these edits
      if (r.status >= 500) again(15000);
      syncStatus(r.status === 200 ? 'saved' : r.status === 401 ? 'signed-out' : 'error');
    }, function () { inFlight = false; syncStatus('offline'); again(15000); });
  }
  function again(ms) { clearTimeout(retryTimer); retryTimer = setTimeout(push, ms); }
  /* Take the server's copy, keeping what this device changed since it last synced */
  function adopt(r) {
    var theirs = r.state ? migrate(r.state) : empty({ name: user.name, usn: user.usn });
    var next = dirty && base ? P.mergeStates(base, state, theirs) : clone(theirs);
    base = clone(theirs); rev = r.rev || 0;
    dirty = JSON.stringify(next) !== JSON.stringify(base);
    replaceState(migrate(next));
    remoteListeners.forEach(function (fn) { fn(state); });
  }
  function clearCache() { dirty = false; base = null; rev = 0; try { localStorage.removeItem(KEY); localStorage.removeItem(SYNC); } catch (e) { /* ignore */ } }
  function writeCache() {
    if (!user) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      localStorage.setItem(SYNC, JSON.stringify({ usn: state.profile.usn, rev: rev, dirty: dirty, base: base }));
    } catch (e) { /* storage full or off: the server copy still holds */ }
  }
  function replaceState(next) {
    Object.keys(state).forEach(function (k) { delete state[k]; });
    Object.assign(state, next);
    writeCache();
  }
  /* Who is signed in on this device? Loads their data; guests get an empty state. */
  function connect() {
    if (location.protocol === 'file:') return Promise.resolve(null);
    return api('GET', '/api/state').then(function (r) {
      connected = true;
      if (r.status >= 500) throw new Error('server');
      if (r.status !== 200 || !r.user) {
        // a session that ran out with edits still waiting: keep them for the next sign-in
        user = null; if (!dirty) clearCache(); replaceState(empty()); syncStatus('guest');
        listeners.forEach(function (fn) { fn(state); });
        return null;
      }
      var mine = state.profile.usn && state.profile.usn === r.user.usn;
      user = r.user;
      if (!mine) {
        var held = loadCache(), k = readSync();
        dirty = false; base = null;
        if (held && k && k.dirty && k.base && k.usn === user.usn && held.profile.usn === user.usn) { dirty = true; base = k.base; replaceState(held); }
      }
      if (r.state) {
        if (dirty && !base) base = clone(state);
        adopt(r);
      } else if (!dirty) { rev = r.rev || 0; replaceState(empty({ name: user.name, usn: user.usn })); base = null; dirty = true; }
      if (!state.profile.usn) state.profile.usn = user.usn;
      writeCache();
      syncStatus('saved');
      listeners.forEach(function (fn) { fn(state); });
      if (dirty) push();
      return user;
    }).catch(function () {
      // no connection: a remembered device keeps working from its copy
      if (cached || user) { user = Object.assign({ usn: state.profile.usn, name: state.profile.name }, user, { offline: true }); syncStatus('offline'); return user; }
      syncStatus('offline'); return null;
    });
  }

  /* Back on this tab: another device may have saved, or another tab may have switched account */
  function checkAccount() {
    if (!user || location.protocol === 'file:') return;
    if (user.offline) { connect(); return; }
    api('GET', '/api/me').then(function (r) {
      if (r.status !== 200 && r.status !== 401) return;
      if ((r.user ? r.user.id : null) !== user.id) { location.reload(); return; }
      if (dirty) push(); else if (r.rev !== rev && !inFlight) connect();
    }, function () {});
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) push(true); else checkAccount(); });
  window.addEventListener('pagehide', function () { push(true); });
  window.addEventListener('focus', checkAccount);
  window.addEventListener('online', checkAccount);
  window.addEventListener('storage', function (e) { if (e.key === KEY && user) checkAccount(); });

  function save() {
    dirty = true;
    writePrefs();
    writeCache();
    listeners.forEach(function (fn) { fn(state); });
    if (user) { clearTimeout(pushTimer); pushTimer = setTimeout(push, 700); }
  }

  /* Start this semester over. Everything from earlier semesters stays. Returns a way back. */
  function reset() {
    var before = clone(state);
    P.clearSemester(state); save();
    return function () { replaceState(before); save(); };
  }

  /* Full backup: everything except who you are */
  function backup() { return JSON.stringify({ app: 'bmsce-pulse', saved: new Date().toISOString(), state: state }, null, 1); }
  function restore(text) {
    var b; try { b = JSON.parse(text); } catch (e) { return { error: 'That file isn’t a Pulse backup.' }; }
    var s = b && b.app === 'bmsce-pulse' && b.state;
    if (!s || !Array.isArray(s.courses) || !Array.isArray(s.semesters)) return { error: 'That file isn’t a Pulse backup. Use the one you got from “Download a backup”.' };
    var before = clone(state), who = { usn: state.profile.usn, email: state.profile.email };
    var next = migrate(s); next.profile = Object.assign(next.profile, who);
    replaceState(next); save();
    return { undo: function () { replaceState(before); save(); } };
  }

  function signup(data) {
    return api('POST', '/api/signup', data).then(function (r) { if (r.status === 201) { user = r.user; rev = 0; base = clone(data.state); dirty = false; replaceState(data.state); syncStatus('saved'); } return r; });
  }
  function login(usn, password) {
    return api('POST', '/api/login', { usn: usn, password: password }).then(function (r) {
      if (r.status === 200) return connect().then(function () { return r; });
      return r;
    });
  }
  function logout() {
    return api('POST', '/api/logout').then(function () { user = null; clearCache(); replaceState(empty()); syncStatus('guest'); });
  }

  /* CSV ------------------------------------------------------------------ */
  function csvEscape(v) {
    v = v == null ? '' : String(v);
    return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }

  function toCSV() {
    var rows = [['code', 'course', 'credits', 'attended', 'held', 'component', 'got', 'max', 'expected_see']];
    state.courses.forEach(function (c) {
      Object.keys(c.cie).forEach(function (k) {
        var p = c.cie[k];
        rows.push([c.code, c.name, c.credits, c.attended, c.held, p.label, p.got == null ? '' : p.got, p.max, c.see]);
      });
    });
    return rows.map(function (r) { return r.map(csvEscape).join(','); }).join('\n');
  }

  function parseCSV(text) {
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') q = false;
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return c.trim() !== ''; }); });
  }

  /* Import attendance and/or CIE marks. Returns { updated, errors[] }. */
  function importCSV(text) {
    var rows = parseCSV(text);
    var errors = [];
    if (rows.length < 2) return { updated: 0, errors: ['The file has no data rows. Export a CSV from Pulse to see the expected columns.'] };
    var head = rows[0].map(function (h) { return h.trim().toLowerCase(); });
    var ix = function (n) { return head.indexOf(n); };
    if (ix('code') === -1) return { updated: 0, errors: ['Add a "code" column with each course code, exactly as you entered it in Pulse.'] };
    var updated = 0;
    rows.slice(1).forEach(function (r, n) {
      var line = n + 2;
      var code = (r[ix('code')] || '').trim();
      var c = state.courses.filter(function (x) { return x.code.toLowerCase() === code.toLowerCase(); })[0];
      if (!c) { errors.push('Row ' + line + ': no course with code "' + code + '". Add the course first, or fix the code.'); return; }
      if (ix('attended') !== -1 && ix('held') !== -1 && r[ix('held')] !== '') {
        var a = Number(r[ix('attended')]), h = Number(r[ix('held')]);
        if (isNaN(a) || isNaN(h) || a < 0 || h < a) errors.push('Row ' + line + ': attended must be a number no bigger than held.');
        else { c.attended = a; c.held = h; c.asOf = isoDate(new Date()); updated++; }
      }
      if (ix('component') !== -1 && ix('got') !== -1) {
        var label = (r[ix('component')] || '').trim();
        var key = Object.keys(c.cie).filter(function (k) { return c.cie[k].label.toLowerCase() === label.toLowerCase(); })[0];
        var got = r[ix('got')] === '' ? null : Number(r[ix('got')]);
        if (!label) return;
        if (!key) { errors.push('Row ' + line + ': ' + c.short + ' has no CIE part called "' + label + '".'); return; }
        if (got != null && (isNaN(got) || got < 0 || got > c.cie[key].max)) { errors.push('Row ' + line + ': ' + label + ' must be between 0 and ' + c.cie[key].max + '.'); return; }
        c.cie[key].got = got; updated++;
      }
    });
    if (updated) save();
    return { updated: updated, errors: errors };
  }

  window.PulseStore = {
    get state() { return state; },
    save: save, reset: reset, empty: empty, backup: backup, restore: restore, onRemote: function (fn) { remoteListeners.push(fn); }, onChange: function (fn) { listeners.push(fn); },
    // an edit in progress (a slider being dragged): remembered on the device now, sent a moment later
    touch: function () { dirty = true; writeCache(); },
    connect: connect, signup: signup, login: login, logout: logout,
    get user() { return user; }, onSync: function (fn) { syncListeners.push(fn); },
    attendanceLog: attendanceLog, markAttendance: markAttendance, unmarkAttendance: unmarkAttendance, newCourse: newCourse,
    get connected() { return connected; },
    toCSV: toCSV, importCSV: importCSV, dayOffset: dayOffset, isoDate: isoDate
  };
})();
