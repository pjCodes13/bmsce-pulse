/* BMSCE Pulse: academic rules and the maths that uses them.
   Every number a student's result depends on lives in DEFAULT_RULES.
   Values marked "check" are common VTU-autonomous defaults; confirm them against your batch's rule book. */
(function () {
  'use strict';

  var DEFAULT_RULES = {
    cieMax: 50,            // confirmed: CIE 50 + SEE 50
    seeMax: 50,            // SEE weight in the total
    seeWrittenFor: 100,    // SEE paper is written for 100, scaled to seeMax
    seeMinPct: 35,         // check: minimum SEE score (of 100) to pass
    cieMinTheoryPct: 40,   // check: CIE needed to sit SEE, theory courses
    cieMinLabPct: 50,      // check: CIE needed to sit SEE, lab courses
    attendanceMinPct: 85,  // check: per course; below it the course is DX
    aictePointsRegular: 100,
    aictePointsLateral: 75,
    totalSemesters: 8,
    // confirmed in the 2026 regulations: 10-point scale, lower bound of each band
    grades: [
      { letter: 'O',  points: 10, min: 90 },
      { letter: 'A+', points: 9,  min: 80 },
      { letter: 'A',  points: 8,  min: 70 },
      { letter: 'B+', points: 7,  min: 60 },
      { letter: 'B',  points: 6,  min: 55 },
      { letter: 'C',  points: 5,  min: 50 },
      { letter: 'P',  points: 4,  min: 40 },
      { letter: 'F',  points: 0,  min: 0 }
    ],
    percentFactor: 10      // confirmed: % = CGPA x 10 (not VTU's (CGPA - 0.75) x 10)
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function round(n, d) { var f = Math.pow(10, d == null ? 2 : d); return Math.round(n * f) / f; }

  function sortedGrades(r) { return r.grades.slice().sort(function (a, b) { return b.min - a.min; }); }

  /* Total out of 100 from CIE (out of cieMax) and SEE (out of seeWrittenFor). */
  function total(r, cie, see) {
    var seeScaled = (see / r.seeWrittenFor) * r.seeMax;
    return (cie / r.cieMax) * r.cieMax + seeScaled;
  }

  function gradeForTotal(r, t) {
    var g = sortedGrades(r);
    for (var i = 0; i < g.length; i++) if (t >= g[i].min) return g[i];
    return g[g.length - 1];
  }

  /* Eligibility to sit SEE. Returns { ok, reason } with reason 'attendance' | 'cie' | null. */
  function eligibility(r, course) {
    var att = attendancePct(course);
    if (att != null && att < r.attendanceMinPct) return { ok: false, reason: 'attendance' };
    // marks still to come can lift CIE, so only judge once every part has a mark
    var pending = Object.keys(course.cie || {}).some(function (k) { return course.cie[k].got == null; });
    if (pending) return { ok: true, reason: null };
    var minPct = course.lab ? r.cieMinLabPct : r.cieMinTheoryPct;
    if (cieTotal(course) < (minPct / 100) * r.cieMax) return { ok: false, reason: 'cie' };
    return { ok: true, reason: null };
  }

  /* Result for one course given an expected SEE score. */
  function result(r, course, see, assumeEligible) {
    if (see == null || see === '') return { code: '–', letter: '–', points: null, total: null, reason: 'nosee' };
    var el = eligibility(r, course);
    if (!el.ok && !assumeEligible) return { code: 'DX', letter: 'DX', points: 0, total: null, reason: el.reason };
    if (see < (r.seeMinPct / 100) * r.seeWrittenFor) {
      return { code: 'F', letter: 'F', points: 0, total: round(total(r, cieTotal(course), see), 1), reason: 'see' };
    }
    var t = total(r, cieTotal(course), see);
    var g = gradeForTotal(r, t);
    return { code: g.letter, letter: g.letter, points: g.points, total: round(t, 1), reason: null };
  }

  /* Minimum SEE (of seeWrittenFor) for each grade band, given current CIE. */
  function seeTargets(r, course) {
    var cie = cieTotal(course);
    var floor = (r.seeMinPct / 100) * r.seeWrittenFor;
    return sortedGrades(r).filter(function (g) { return g.points > 0; }).map(function (g) {
      var neededScaled = g.min - cie;                      // marks needed out of seeMax
      var raw = Math.ceil((neededScaled / r.seeMax) * r.seeWrittenFor - 1e-9);
      var need = Math.max(raw, Math.ceil(floor), 0);
      return { letter: g.letter, points: g.points, need: need, reachable: need <= r.seeWrittenFor };
    });
  }

  function cieTotal(course) {
    var c = course.cie || {};
    var s = 0;
    Object.keys(c).forEach(function (k) { s += Number(c[k].got) || 0; });
    return round(s, 1);
  }
  function cieMaxOf(course) {
    var c = course.cie || {};
    var s = 0;
    Object.keys(c).forEach(function (k) { s += Number(c[k].max) || 0; });
    return s;
  }

  function attendancePct(course) {
    if (!course || !course.held) return null;
    return (course.attended / course.held) * 100;
  }

  /* Bunk budget: classes you can miss and stay at the minimum, or classes in a row needed to recover. */
  function bunkBudget(r, attended, held) {
    var p = r.attendanceMinPct / 100;
    if (held === 0) return { canMiss: 0, mustAttend: 0 };
    if (attended / held >= p) {
      return { canMiss: Math.max(0, Math.floor(attended / p - held + 1e-9)), mustAttend: 0 };
    }
    if (p >= 1) return { canMiss: 0, mustAttend: Infinity };
    return { canMiss: 0, mustAttend: Math.ceil((p * held - attended) / (1 - p) - 1e-9) };
  }

  function sgpa(rows) { // rows: [{credits, points}]
    var c = 0, cp = 0;
    rows.forEach(function (x) { if (x.points == null) return; c += Number(x.credits) || 0; cp += (Number(x.credits) || 0) * (Number(x.points) || 0); });
    return c ? cp / c : null;
  }

  /* CGPA from semesters: [{sgpa, credits}] */
  function cgpa(sems) {
    var c = 0, cp = 0;
    sems.forEach(function (s) {
      var cr = Number(s.credits) || 0, g = Number(s.sgpa);
      if (!cr || isNaN(g)) return;
      c += cr; cp += cr * g;
    });
    return c ? { value: cp / c, credits: c } : { value: null, credits: 0 };
  }

  function percent(r, cg) { return cg == null ? null : cg * r.percentFactor; }

  /* SGPA needed in each remaining semester to land on target. */
  function targetPlan(r, sems, target, creditsPerSem) {
    var now = cgpa(sems);
    var done = sems.filter(function (s) { return Number(s.credits) > 0 && !isNaN(Number(s.sgpa)); }).length;
    var left = r.totalSemesters - done;
    if (left <= 0) return { left: 0, need: null, best: now.value };
    var futureCredits = left * creditsPerSem;
    var need = (target * (now.credits + futureCredits) - (now.value || 0) * now.credits) / futureCredits;
    var best = ((now.value || 0) * now.credits + 10 * futureCredits) / (now.credits + futureCredits);
    return { left: left, need: need, best: best };
  }

  /* B.E. branches: the 13 on bmsce.ac.in/home/Under-Graduation (2026-27 admissions), plus ISE from BMSCE's
     Mandatory Disclosure and the B.E. departments in the site's Academics menu, so current students in
     every branch can pick theirs (checked Dec 2026). */
  var BRANCHES = [
    ['CV', 'Civil Engineering'],
    ['ME', 'Mechanical Engineering'],
    ['EEE', 'Electrical and Electronics Engineering'],
    ['ECE', 'Electronics and Communication Engineering'],
    ['IEM', 'Industrial Engineering and Management'],
    ['CSE', 'Computer Science and Engineering'],
    ['ISE', 'Information Science and Engineering'],
    ['BT', 'Biotechnology'],
    ['CHE', 'Chemical Engineering'],
    ['AIML', 'Artificial Intelligence and Machine Learning'],
    ['CSE-DS', 'Computer Science and Engineering (Data Science)'],
    ['CSE-IC', 'Computer Science and Engineering (IoT and Cyber Security including Blockchain Technology)'],
    ['AIDS', 'Artificial Intelligence and Data Science'],
    ['CSBS', 'Computer Science and Business Systems'],
    ['ETE', 'Electronics and Telecommunication Engineering'],
    ['EIE', 'Electronics and Instrumentation Engineering'],
    ['MD', 'Medical Electronics Engineering'],
    ['AS', 'Aerospace Engineering']
  ];

  window.PulseRules = {
    BRANCHES: BRANCHES,
    DEFAULT_RULES: DEFAULT_RULES,
    clone: clone, clamp: clamp, round: round,
    total: total, gradeForTotal: gradeForTotal, sortedGrades: sortedGrades,
    eligibility: eligibility, result: result, seeTargets: seeTargets,
    cieTotal: cieTotal, cieMaxOf: cieMaxOf, attendancePct: attendancePct,
    bunkBudget: bunkBudget, sgpa: sgpa, cgpa: cgpa, percent: percent, targetPlan: targetPlan
  };
})();
