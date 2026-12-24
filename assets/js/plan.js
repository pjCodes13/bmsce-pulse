/* BMSCE Pulse: planning maths. No page, no storage: state in, answers out, so tests/ can check every rule.
   Dates are local 'YYYY-MM-DD' strings. A timetable slot is [start, end, courseCode, room]. */
(function () {
  'use strict';
  var R = window.PulseRules;

  /* Dates --------------------------------------------------------------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
  function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') && iso(parse(s)) === s; }
  function daysBetween(a, b) { return Math.round((parse(b) - parse(a)) / 864e5); }

  /* Timetable ----------------------------------------------------------- */
  function isHoliday(st, date) { return (st.holidays || []).indexOf(date) !== -1; }
  function slotsOn(st, date) {
    if (isHoliday(st, date)) return [];
    return ((st.timetable || {})[parse(date).getDay()] || []).filter(function (s) {
      return st.courses.some(function (c) { return c.code === s[2]; });
    }).map(function (s) { return { date: date, start: s[0], end: s[1], code: s[2], room: s[3] || '' }; });
  }
  function hasTimetable(st) { return Object.keys(st.timetable || {}).some(function (d) { return (st.timetable[d] || []).length; }); }
  /* What was logged for one class: 'present' | 'absent' | 'off' | null */
  function entryFor(st, slot) {
    var c = st.courses.filter(function (x) { return x.code === slot.code; })[0];
    return c ? (c.log || []).filter(function (e) { return e.date === slot.date && e.at === slot.start; })[0] || null : null;
  }

  /* Set, change or clear one class. 'off' means it never happened, so it counts for nothing. */
  function setEntry(st, slot, state) {
    var c = st.courses.filter(function (x) { return x.code === slot.code; })[0];
    if (!c) return;
    c.log = c.log || [];
    var old = entryFor(st, slot);
    if (old) {
      if (old.state !== 'off') { c.held--; if (old.state === 'present') c.attended--; }
      c.log.splice(c.log.indexOf(old), 1);
    }
    if (state) {
      c.log.push({ date: slot.date, state: state, at: slot.start });
      if (state !== 'off') { c.held++; if (state === 'present') c.attended++; }
    }
  }

  /* Classes that ended without being logged. Totals a student typed in already cover everything up to asOf. */
  function unmarked(st, now, back) {
    var today = iso(now), time = pad(now.getHours()) + ':' + pad(now.getMinutes()), out = [];
    for (var i = back == null ? 7 : back; i >= 0; i--) {
      var date = addDays(today, -i);
      slotsOn(st, date).forEach(function (s) {
        var c = st.courses.filter(function (x) { return x.code === s.code; })[0];
        if (i === 0 ? s.end > time : (!c.asOf || date <= c.asOf)) return;
        if (!entryFor(st, s)) out.push(s);
      });
    }
    return out;
  }

  /* Classes of each course still to come, up to and including `to`. Today counts until it's logged. */
  function upcoming(st, today, to) {
    var out = {};
    st.courses.forEach(function (c) { out[c.code] = 0; });
    if (!isDate(to)) return out;
    for (var d = today, n = 0; d <= to && n < 400; d = addDays(d, 1), n++) {
      slotsOn(st, d).forEach(function (s) { if (d !== today || !entryFor(st, s)) out[s.code]++; });
    }
    return out;
  }

  /* Where a course can still end up by the last teaching day. */
  function termOutlook(rules, c, left) {
    var p = rules.attendanceMinPct / 100, total = c.held + left;
    if (!total) return { left: 0, best: null, need: 0, spare: 0, lost: false };
    var need = Math.max(0, Math.ceil(p * total - c.attended - 1e-9));
    return { left: left, best: (c.attended + left) / total * 100, need: Math.min(need, left), spare: Math.max(0, left - need), lost: need > left };
  }

  /* "What if I'm away on these days?" Every other class counts as attended. */
  function leaveImpact(st, today, dates) {
    var away = dates.filter(function (d) { return isDate(d) && d >= today; }).sort();
    if (!away.length) return [];
    var last = away[away.length - 1], seen = upcoming(st, today, last), missed = {};
    away.forEach(function (d) {
      slotsOn(st, d).forEach(function (s) { if (d !== today || !entryFor(st, s)) missed[s.code] = (missed[s.code] || 0) + 1; });
    });
    var after = st.termEnd && st.termEnd >= last ? upcoming(st, addDays(last, 1), st.termEnd) : null;
    return st.courses.map(function (c) {
      var m = missed[c.code] || 0, held = c.held + seen[c.code], att = c.attended + seen[c.code] - m;
      var pct = held ? att / held * 100 : null, min = st.rules.attendanceMinPct;
      var out = { code: c.code, missed: m, before: R.attendancePct(c), after: pct, short: pct != null && pct < min - 1e-9, recover: null, lost: false };
      if (out.short) {
        out.recover = R.bunkBudget(st.rules, att, held).mustAttend;
        if (after) out.lost = out.recover > after[c.code];
      }
      return out;
    }).filter(function (x) { return x.missed > 0; }).sort(function (a, b) { return (a.after || 0) - (b.after || 0); });
  }

  /* SGPA target ----------------------------------------------------------
     The gentlest set of SEE scores that reaches a target SGPA. Cost is the square of each score, so the
     work is spread out instead of asking for 99 in one paper and 35 in the rest. */
  function planSgpa(rules, courses, target) {
    var list = courses.filter(function (c) { return Number(c.credits) > 0; });
    var credits = list.reduce(function (a, c) { return a + Number(c.credits); }, 0);
    if (!credits) return null;
    var U = 2; // half credits
    var opts = list.map(function (c) { return R.seeTargets(rules, c).filter(function (t) { return t.reachable; }); });
    var best = list.reduce(function (a, c, i) { return a + Number(c.credits) * (opts[i].length ? opts[i][0].points : 0); }, 0) / credits;
    var goal = Math.max(0, Math.ceil(target * credits * U - 1e-6));
    var dp = [{ cost: 0, prev: null, pick: null }]; // points so far (capped at goal) -> cheapest way there
    list.forEach(function (c, i) {
      var next = [];
      (opts[i].length ? opts[i] : [{ letter: 'F', points: 0, need: 0 }]).forEach(function (t) {
        var gain = Math.round(Number(c.credits) * U) * t.points;
        for (var k = 0; k < dp.length; k++) {
          if (!dp[k]) continue;
          var to = Math.min(goal, k + gain), cost = dp[k].cost + t.need * t.need;
          if (!next[to] || cost < next[to].cost) next[to] = { cost: cost, prev: dp[k], pick: t };
        }
      });
      dp = next;
    });
    if (!dp[goal]) return { ok: false, best: best, rows: [] };
    var rows = [], node = dp[goal], pts = 0;
    for (var i = list.length - 1; i >= 0; i--) { rows.unshift({ code: list[i].code, letter: node.pick.letter, need: node.pick.need }); pts += Number(list[i].credits) * node.pick.points; node = node.prev; }
    return { ok: true, best: best, sgpa: pts / credits, rows: rows };
  }

  /* Study plan ------------------------------------------------------------ */
  function examDate(st, code) { var e = (st.exams || {})[code]; return e && isDate(e.date) ? e.date : ''; }
  function firstExam(st) {
    var all = st.courses.map(function (c) { return examDate(st, c.code); }).filter(Boolean).sort();
    return all[0] || (isDate(st.seeStart) ? st.seeStart : '');
  }
  /* Hours per course per day until its own paper. The day before a paper belongs to that paper. */
  function studyPlan(st, from) {
    var o = st.plan || {}, perDay = Math.min(14, Math.max(1, Number(o.hours) || 4)), done = o.done || {};
    var items = st.courses.map(function (c) {
      var date = examDate(st, c.code) || (isDate(st.seeStart) ? st.seeStart : '');
      var a = R.seeTargets(st.rules, c).filter(function (t) { return t.points === 8; })[0];
      var gap = a && a.reachable && c.see != null ? Math.max(0, a.need - c.see) / 20 : 0.5;
      return { code: c.code, date: date, w: (Number(c.credits) || 1) * (1 + 0.4 * ((o.weak || {})[c.code] || 0)) * (1 + gap) * (c.lab ? 0.5 : 1) };
    }).filter(function (x) { return x.date > from; });
    if (!items.length) return [];
    var last = items.map(function (x) { return x.date; }).sort().pop();
    var n = Math.min(120, daysBetween(from, last)), sum = items.reduce(function (a, x) { return a + x.w; }, 0);
    items.forEach(function (x) { x.left = Math.max(1, n * perDay * x.w / sum); });
    var days = [];
    for (var i = 0; i < n; i++) {
      var date = addDays(from, i), room = perDay, blocks = [], open = items.filter(function (x) { return x.date > date; });
      var eve = open.filter(function (x) { return x.date === addDays(date, 1); });
      var pool = eve.length ? eve : open;
      while (room > 0 && pool.length) {
        pool.sort(function (a, b) { return b.left / daysBetween(date, b.date) - a.left / daysBetween(date, a.date) || (a.code < b.code ? -1 : 1); });
        // a second subject before a second helping of the same one
        var x = pool.filter(function (y) { return !blocks.some(function (b) { return b.code === y.code; }); })[0] || pool[0], h = Math.min(room, eve.length === 1 ? room : 2);
        var same = blocks.filter(function (b) { return b.code === x.code; })[0];
        if (same) same.hours += h; else blocks.push({ code: x.code, hours: h, done: !!done[date + '|' + x.code] });
        x.left -= h; room -= h;
      }
      days.push({ date: date, blocks: blocks, papers: items.filter(function (x) { return x.date === date; }).map(function (x) { return x.code; }) });
    }
    return days;
  }

  /* Finish a semester ------------------------------------------------------
     grades: { code: 'A+' | 'F' | 'DX' | ... }. Returns what will be saved, without changing anything. */
  function semesterResult(st, grades) {
    var pts = {}; st.rules.grades.forEach(function (g) { pts[g.letter] = g.points; });
    var rows = st.courses.map(function (c) {
      var g = grades[c.code];
      return { code: c.code, name: c.name, credits: Number(c.credits) || 0, grade: g || '', points: g == null || g === '' ? null : pts[g] || 0 };
    });
    var graded = rows.filter(function (r) { return r.points != null; });
    return { rows: rows, complete: rows.length > 0 && graded.length === rows.length, sgpa: R.sgpa(graded),
      credits: rows.reduce(function (a, r) { return a + r.credits; }, 0), failed: graded.filter(function (r) { return r.points === 0; }) };
  }
  /* Move on: SGPA joins the record, failed courses become backlogs, the semester empties. */
  function finishSemester(st, grades, today) {
    var res = semesterResult(st, grades), sem = Number(st.profile.semester) || st.semesters.length + 1;
    st.semesters = st.semesters.filter(function (s) { return s.sem !== sem; });
    st.semesters.push({ sem: sem, sgpa: R.round(res.sgpa, 2), credits: res.credits, courses: res.rows.map(function (r) { return { code: r.code, name: r.name, credits: r.credits, grade: r.grade }; }) });
    st.semesters.sort(function (a, b) { return a.sem - b.sem; });
    res.failed.forEach(function (r) {
      st.backlogs = (st.backlogs || []).filter(function (b) { return b.code !== r.code; });
      st.backlogs.push({ id: 'b' + r.code, code: r.code, name: r.name, credits: r.credits, sem: sem, cleared: false, since: today });
    });
    st.profile.semester = Math.min(st.rules.totalSemesters, sem + 1);
    clearSemester(st);
    return res;
  }
  /* Empty this semester only. Past SGPAs, backlogs, points, rules and teachers stay. */
  function clearSemester(st) {
    st.courses = []; st.timetable = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
    st.deadlines = []; st.exams = {}; st.holidays = []; st.requests = []; st.log = {};
    st.seeStart = ''; st.termEnd = ''; st.plan = { hours: (st.plan || {}).hours || 4, weak: {}, done: {} };
    st.prefs.examMode = false;
  }

  /* Paste from the college portal --------------------------------------------
     Finds each course by its code or name, and the attended/held pair on that line. A percentage on
     the same line decides between readings; without one the row is flagged to check. */
  function readAttendance(text, courses) {
    var out = [], used = {};
    var lines = String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    lines.forEach(function (line, n) {
      var up = line.toUpperCase();
      var hit = courses.filter(function (c) { return c.code && up.indexOf(c.code) !== -1; })
        .concat(courses.filter(function (c) { return c.name && c.name.length > 3 && up.indexOf(c.name.toUpperCase()) !== -1; }))[0];
      if (!hit || used[hit.code]) return;
      // a portal may break one row over several lines: read on until the next course
      var chunk = line, pair = readPair(strip(chunk, hit));
      for (var k = n + 1; k < Math.min(lines.length, n + 7) && !(pair && pair.sure); k++) {
        if (courses.some(function (c) { return c !== hit && (lines[k].toUpperCase().indexOf(c.code) !== -1 || (c.name && lines[k].toUpperCase().indexOf(c.name.toUpperCase()) !== -1)); })) break;
        chunk += ' ' + lines[k];
        pair = readPair(strip(chunk, hit)) || pair;
      }
      if (!pair) return;
      used[hit.code] = true;
      out.push({ code: hit.code, attended: pair.a, held: pair.h, sure: pair.sure });
    });
    return out;
  }
  function strip(s, c) {
    var esc = function (x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
    s = s.replace(new RegExp(esc(c.code), 'ig'), ' ');
    return c.name ? s.replace(new RegExp(esc(c.name), 'ig'), ' ') : s;
  }
  function readPair(s) {
    var pct = null;
    s = s.replace(/(\d{1,3}(?:\.\d+)?)\s*%/, function (m, p) { pct = +p; return ' '; }).replace(/\b[A-Z]+\d+\w*\b|\b\d+[A-Z]+\w*\b/ig, ' ');
    var nums = (s.match(/\d+(?:\.\d+)?/g) || []).map(Number);
    if (pct == null) { var d = nums.filter(function (x) { return x % 1 && x <= 100; })[0]; if (d != null) pct = d; }
    var ints = nums.filter(function (x) { return x % 1 === 0 && x <= 400; });
    var frac = s.match(/(\d{1,3})\s*(?:\/|of|out of)\s*(\d{1,3})/i);
    if (frac && +frac[1] <= +frac[2] && +frac[2] > 0) return { a: +frac[1], h: +frac[2], sure: pct == null || Math.abs(+frac[1] / +frac[2] * 100 - pct) < 1.01 };
    for (var i = 0; i < ints.length; i++) for (var j = 0; j < ints.length; j++) {
      if (i === j || !ints[j] || ints[i] > ints[j]) continue;
      if (pct != null && Math.abs(ints[i] / ints[j] * 100 - pct) < 1.01) return { a: ints[i], h: ints[j], sure: true };
    }
    // no % sign: a third whole number that equals the percentage settles it (36, 40, 90)
    if (pct == null) for (i = 0; i < ints.length; i++) for (j = 0; j < ints.length; j++) for (var q = 0; q < ints.length; q++) {
      if (i !== j && q !== i && q !== j && ints[j] >= 5 && ints[i] <= ints[j] && ints[q] > 0 && Math.abs(ints[i] / ints[j] * 100 - ints[q]) < 0.51) return { a: ints[i], h: ints[j], sure: true };
    }
    if (pct == null && ints.length >= 3) {
      // held = attended + missed: the larger part is taken as attended, and the row is flagged to check
      for (i = 0; i < ints.length; i++) for (j = 0; j < ints.length; j++) for (q = j + 1; q < ints.length; q++) {
        if (i !== j && i !== q && ints[j] && ints[q] && ints[i] === ints[j] + ints[q]) return { a: Math.max(ints[j], ints[q]), h: ints[i], sure: false };
      }
      if (ints.length === 3 && ints[0] <= 30) ints = ints.slice(1); // a row number in front
    }
    if (ints.length === 2 && Math.max(ints[0], ints[1]) > 0) return { a: Math.min(ints[0], ints[1]), h: Math.max(ints[0], ints[1]), sure: false };
    return null;
  }

  /* Calendar file ------------------------------------------------------------ */
  function icsText(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1'); }
  function calendar(st, today) {
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BMSCE Pulse//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:BMSCE semester',
      'BEGIN:VTIMEZONE', 'TZID:Asia/Kolkata', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0530', 'TZOFFSETTO:+0530', 'TZNAME:IST', 'END:STANDARD', 'END:VTIMEZONE'];
    var d8 = function (s) { return s.replace(/-/g, ''); }, t6 = function (t) { return t.replace(':', '') + '00'; };
    var stamp = d8(today) + 'T000000Z';
    var name = function (code) { var c = st.courses.filter(function (x) { return x.code === code; })[0]; return c ? c.name : code; };
    function ev(uid, lines) { L.push('BEGIN:VEVENT', 'UID:' + uid + '@bmsce-pulse', 'DTSTAMP:' + stamp); lines.forEach(function (x) { L.push(x); }); L.push('END:VEVENT'); }
    if (isDate(st.termEnd) && st.termEnd >= today) for (var i = 0; i < 7; i++) {
      var day = addDays(today, i); if (day > st.termEnd) break;
      ((st.timetable || {})[parse(day).getDay()] || []).forEach(function (s) {
        var ex = (st.holidays || []).filter(function (h) { return h >= day && parse(h).getDay() === parse(day).getDay(); });
        ev('class-' + parse(day).getDay() + '-' + s[0].replace(':', '') + '-' + s[2], ['DTSTART;TZID=Asia/Kolkata:' + d8(day) + 'T' + t6(s[0]), 'DTEND;TZID=Asia/Kolkata:' + d8(day) + 'T' + t6(s[1]),
          'RRULE:FREQ=WEEKLY;UNTIL=' + d8(st.termEnd) + 'T182959Z', 'SUMMARY:' + icsText(name(s[2]))].concat(s[3] ? ['LOCATION:' + icsText(s[3])] : [])
          .concat(ex.length ? ['EXDATE;TZID=Asia/Kolkata:' + ex.map(function (h) { return d8(h) + 'T' + t6(s[0]); }).join(',')] : []));
      });
    }
    st.courses.forEach(function (c) {
      var e = (st.exams || {})[c.code]; if (!e || !isDate(e.date)) return;
      ev('see-' + c.code, e.time ? ['DTSTART;TZID=Asia/Kolkata:' + d8(e.date) + 'T' + t6(e.time), 'DURATION:PT3H', 'SUMMARY:' + icsText('SEE: ' + c.name)]
        : ['DTSTART;VALUE=DATE:' + d8(e.date), 'SUMMARY:' + icsText('SEE: ' + c.name)]);
    });
    (st.deadlines || []).forEach(function (x) { if (isDate(x.due)) ev('due-' + String(x.id).replace(/[^\w-]/g, ''), ['DTSTART;VALUE=DATE:' + d8(x.due), 'SUMMARY:' + icsText('Due: ' + x.title)]); });
    L.push('END:VCALENDAR');
    // lines longer than 75 octets are folded
    var enc = new TextEncoder();
    return L.map(function (l) {
      var out = '', len = 0;
      Array.from(l).forEach(function (ch) { var n = enc.encode(ch).length; if (len + n > 74) { out += '\r\n '; len = 1; } out += ch; len += n; });
      return out;
    }).join('\r\n') + '\r\n';
  }

  /* Two devices, one account ---------------------------------------------------
     Three-way merge: whatever this device changed since `base` wins; everything else comes from the server. */
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function plain(x) { return x && typeof x === 'object' && !Array.isArray(x); }
  function keyOf(list) {
    var k = ['id', 'code', 'sem', 'email'].filter(function (n) { return list.length && list.every(function (x) { return plain(x) && x[n] != null && x[n] !== ''; }); })[0];
    return k && new Set(list.map(function (x) { return x[k]; })).size === list.length ? k : null;
  }
  function merge(base, mine, theirs) {
    if (same(mine, base)) return theirs;
    if (same(theirs, base) || same(mine, theirs)) return mine;
    if (plain(mine) && plain(theirs)) {
      var b = plain(base) ? base : {}, out = {};
      Object.keys(Object.assign({}, theirs, mine)).forEach(function (k) {
        if (k === '__proto__') return;
        var v = !(k in mine) ? (k in b ? undefined : theirs[k]) : !(k in theirs) ? (k in b && same(mine[k], b[k]) ? undefined : mine[k]) : merge(b[k], mine[k], theirs[k]);
        if (v !== undefined) out[k] = v;
      });
      return out;
    }
    if (Array.isArray(mine) && Array.isArray(theirs)) {
      var bl = Array.isArray(base) ? base : [], key = keyOf(mine.concat()) || keyOf(theirs.concat());
      if (key && [mine, theirs, bl].every(function (l) { return !l.length || keyOf(l) === key; })) {
        var idx = function (l) { var m = new Map(); l.forEach(function (x) { m.set(x[key], x); }); return m; };
        var B = idx(bl), M = idx(mine), T = idx(theirs), res = [];
        mine.forEach(function (x) {
          var k = x[key];
          if (T.has(k)) res.push(merge(B.get(k), x, T.get(k)));
          else if (!B.has(k) || !same(x, B.get(k))) res.push(x);
        });
        theirs.forEach(function (x) { if (!M.has(x[key]) && (!B.has(x[key]) || !same(x, B.get(x[key])))) res.push(x); });
        return res;
      }
      // plain lists (attendance log, holidays): keep both sides' additions, drop either side's removals
      var str = JSON.stringify, tl = theirs.map(str), ml = mine.map(str), bs = bl.map(str);
      return mine.filter(function (x, i) { return tl.indexOf(ml[i]) !== -1 || bs.indexOf(ml[i]) === -1; })
        .concat(theirs.filter(function (x, i) { return ml.indexOf(tl[i]) === -1 && bs.indexOf(tl[i]) === -1; }));
    }
    return mine;
  }
  /* Attendance totals follow the merged log, so classes logged on both devices add up, and an edit that
     reached the server without its reply getting back isn't counted twice. Typed-in totals are kept. */
  function counts(c) { var l = c.log || []; return { held: l.filter(function (e) { return e.state !== 'off'; }).length, attended: l.filter(function (e) { return e.state === 'present'; }).length }; }
  function mergeStates(base, mine, theirs) {
    var out = JSON.parse(JSON.stringify(merge(base, mine, theirs))), by = function (s, code) { return ((s && s.courses) || []).filter(function (c) { return c.code === code; })[0]; };
    (out.courses || []).forEach(function (c) {
      var b = by(base, c.code), m = by(mine, c.code), t = by(theirs, c.code);
      if (!b || !m || !t) return;
      var L = counts(c), B = counts(b), M = counts(m), T = counts(t);
      ['held', 'attended'].forEach(function (k) {
        var typedM = m[k] - b[k] - (M[k] - B[k]), typedT = t[k] - b[k] - (T[k] - B[k]);
        c[k] = Math.max(0, b[k] + L[k] - B[k] + (typedM || typedT));
      });
      c.attended = Math.min(c.attended, c.held);
    });
    return out;
  }

  window.PulsePlan = {
    iso: iso, parse: parse, addDays: addDays, isDate: isDate, daysBetween: daysBetween, isHoliday: isHoliday,
    slotsOn: slotsOn, hasTimetable: hasTimetable, entryFor: entryFor, setEntry: setEntry, unmarked: unmarked,
    upcoming: upcoming, termOutlook: termOutlook, leaveImpact: leaveImpact, planSgpa: planSgpa,
    examDate: examDate, firstExam: firstExam, studyPlan: studyPlan,
    semesterResult: semesterResult, finishSemester: finishSemester, clearSemester: clearSemester,
    readAttendance: readAttendance, calendar: calendar, mergeStates: mergeStates
  };
})();
