import test from 'node:test';
import assert from 'node:assert/strict';
import { R, P, course, state, plain } from './helpers.mjs';

// 2027-01-04 is a Monday
const MON = '2027-01-04';
const tt = { 1: [['09:00', '10:00', 'CN', 'A1']], 2: [], 3: [['09:00', '10:00', 'CN', ''], ['11:00', '12:00', 'CN', '']], 4: [], 5: [['09:00', '10:00', 'AI', '']], 6: [] };
const two = () => state({ timetable: plain(tt), courses: [course({ attended: 17, held: 20 }), course({ code: 'AI', name: 'Artificial Intelligence', attended: 9, held: 10, credits: 3 })] });

test('classes to come follow the timetable, holidays and what is already logged today', () => {
  const s = two();
  assert.deepEqual(plain(P.upcoming(s, MON, P.addDays(MON, 6))), { CN: 3, AI: 1 });
  s.holidays = [P.addDays(MON, 2)];
  assert.equal(P.upcoming(s, MON, P.addDays(MON, 6)).CN, 1);
  P.setEntry(s, P.slotsOn(s, MON)[0], 'present');
  assert.equal(P.upcoming(s, MON, P.addDays(MON, 6)).CN, 0);
  assert.deepEqual(plain(P.upcoming(s, MON, '')), { CN: 0, AI: 0 });
});

test('marking, changing and clearing one class keeps the totals right', () => {
  const s = two(), slot = P.slotsOn(s, MON)[0], c = s.courses[0];
  P.setEntry(s, slot, 'present'); assert.deepEqual([c.attended, c.held], [18, 21]);
  P.setEntry(s, slot, 'absent'); assert.deepEqual([c.attended, c.held], [17, 21]);
  P.setEntry(s, slot, 'off'); assert.deepEqual([c.attended, c.held], [17, 20]);
  P.setEntry(s, slot, null); assert.deepEqual([c.attended, c.held, c.log.length], [17, 20, 0]);
});

test('two classes of one course on the same day are separate', () => {
  const s = two(), [a, b] = P.slotsOn(s, P.addDays(MON, 2));
  P.setEntry(s, a, 'present');
  assert.equal(P.entryFor(s, a).state, 'present'); assert.equal(P.entryFor(s, b), null);
});

test('catch-up lists only classes after the typed-in totals, and today only once they end', () => {
  const s = two(); s.courses[0].asOf = MON; s.courses[1].asOf = '2027-01-08';
  const wed = new Date(2027, 0, 6, 10, 30);
  assert.deepEqual(plain(P.unmarked(s, wed).map(x => x.date + ' ' + x.start)), ['2027-01-06 09:00']);
  const sat = new Date(2027, 0, 9, 8, 0);
  assert.equal(P.unmarked(s, sat).length, 2); // both Wednesday classes; AI's Friday is covered by asOf
  delete s.courses[0].asOf; assert.equal(P.unmarked(s, sat).length, 0);
});

test('term outlook matches brute force for every small case', () => {
  const r = R.DEFAULT_RULES;
  for (let held = 0; held <= 30; held++) for (let att = 0; att <= held; att++) for (let left = 0; left <= 12; left++) {
    if (!(held + left)) continue;
    const o = P.termOutlook(r, { attended: att, held }, left);
    let need = null;
    for (let k = 0; k <= left; k++) if ((att + k) * 100 >= r.attendanceMinPct * (held + left)) { need = k; break; }
    assert.equal(o.lost, need === null, `${att}/${held}+${left}`);
    if (need !== null) { assert.equal(o.need, need, `${att}/${held}+${left}`); assert.equal(o.spare, left - need); }
  }
});

test('leave: missed classes, the percentage after, and whether it can be won back', () => {
  const s = two(), wed = P.addDays(MON, 2);
  s.termEnd = P.addDays(MON, 4);
  const [cn] = P.leaveImpact(s, MON, [wed]);
  assert.equal(cn.missed, 2);
  assert.equal(R.round(cn.after, 2), R.round(18 / 23 * 100, 2)); // Monday attended, both Wednesday classes missed
  assert.equal(cn.short, true); assert.equal(cn.lost, true);
  assert.deepEqual(plain(P.leaveImpact(s, MON, ['2026-12-01'])), []);
  s.holidays = [wed]; assert.deepEqual(plain(P.leaveImpact(s, MON, [wed])), []);
});

test('SGPA plan is feasible, minimal and spread out (checked against brute force)', () => {
  const r = R.DEFAULT_RULES;
  const cs = [course({ code: 'A', credits: 4, cie: { x: { got: 41, max: 50 } } }), course({ code: 'B', credits: 3, cie: { x: { got: 25, max: 50 } } }), course({ code: 'C', credits: 1.5, cie: { x: { got: 33, max: 50 } } })];
  const opts = cs.map(c => R.seeTargets(r, c).filter(t => t.reachable));
  for (const target of [4, 5.5, 6.7, 7.4, 8.2, 8.9]) {
    let best = Infinity;
    for (const a of opts[0]) for (const b of opts[1]) for (const c of opts[2])
      if ((4 * a.points + 3 * b.points + 1.5 * c.points) / 8.5 >= target - 1e-9) best = Math.min(best, a.need ** 2 + b.need ** 2 + c.need ** 2);
    const p = P.planSgpa(r, cs, target);
    assert.equal(p.ok, best < Infinity, 'target ' + target);
    if (p.ok) { assert.ok(p.sgpa >= target - 1e-9); assert.equal(p.rows.reduce((s, x) => s + x.need ** 2, 0), best); }
  }
  assert.equal(P.planSgpa(r, cs, 10).ok, false);
  assert.equal(P.planSgpa(r, [], 8), null);
});

test('study plan stops each course at its own paper and gives it the day before', () => {
  const s = two(); s.exams = { CN: { date: P.addDays(MON, 5) }, AI: { date: P.addDays(MON, 9) } };
  const days = P.studyPlan(s, MON);
  assert.equal(days.length, 9);
  days.forEach(d => { assert.equal(d.blocks.reduce((a, b) => a + b.hours, 0), 4); d.blocks.forEach(b => assert.ok(s.exams[b.code].date > d.date)); });
  assert.deepEqual(plain(days[4].blocks.map(b => b.code)), ['CN']);
  assert.deepEqual(plain(days[5].papers), ['CN']);
  assert.deepEqual(plain(P.studyPlan(two(), MON)), []);
});

test('finishing a semester records it, keeps the past, and turns F and DX into backlogs', () => {
  const s = two(); s.semesters = [{ sem: 4, sgpa: 8, credits: 20 }]; s.aicte = [{ id: 'x', points: 5 }]; s.exams = { CN: { date: MON } };
  assert.equal(P.semesterResult(s, { CN: 'A' }).complete, false);
  const res = P.finishSemester(s, { CN: 'A', AI: 'DX' }, MON);
  assert.equal(R.round(res.sgpa, 2), R.round(4 * 8 / 7, 2));
  assert.deepEqual(plain(s.semesters.map(x => x.sem)), [4, 5]); assert.equal(s.profile.semester, 6);
  assert.deepEqual(plain(s.backlogs.map(b => b.code)), ['AI']);
  assert.deepEqual(plain([s.courses, s.exams, s.aicte.length]), [[], {}, 1]);
});

test('reading pasted attendance', () => {
  const cs = [course({ code: '23CS5PCCON' }), course({ code: '23CS5PCAIN', name: 'Artificial Intelligence' }), course({ code: '23CS5PCTOC', name: 'Theory of Computation' })];
  const read = (t) => plain(P.readAttendance(t, cs)).map(x => [x.code.slice(-3), x.attended, x.held, x.sure]);
  assert.deepEqual(read('1\t23CS5PCCON\tComputer Networks\t51\t43\t84.31%\n2\t23CS5PCAIN\tArtificial Intelligence\t40\t36\t90'), [['CON', 43, 51, true], ['AIN', 36, 40, true]]);
  assert.deepEqual(read('Computer Networks 43/51\nTheory of Computation: 47 of 52 (90.38%)'), [['CON', 43, 51, true], ['TOC', 47, 52, true]]);
  assert.deepEqual(read('23CS5PCCON\nComputer Networks\n51\n43\n8\n84.3 %\n23CS5PCAIN\n40\n36'), [['CON', 43, 51, true], ['AIN', 36, 40, false]]);
  assert.deepEqual(read('nothing here 12 14'), []);
  // row numbers, and a missed column
  assert.deepEqual(read('2\t23CS5PCTOC\tTheory of Computation\t54\t49'), [['TOC', 49, 54, false]]);
  assert.deepEqual(read('5 23CS5PCTOC 54 49'), [['TOC', 49, 54, false]]);
  assert.deepEqual(read('1 23CS5PCCON 51 43 8\n2 23CS5PCAIN 40 36 4'), [['CON', 43, 51, false], ['AIN', 36, 40, false]]);
  assert.deepEqual(read('23CS5PCCON 0 0'), []);
});

test('calendar file has classes, papers and deadlines, folded and escaped', () => {
  const s = two(); s.termEnd = '2027-01-29'; s.holidays = ['2027-01-11']; s.exams = { CN: { date: '2027-02-02', time: '09:30' } };
  s.deadlines = [{ id: 'd1', title: 'Record; sign, ' + 'ಕ'.repeat(40), due: '2027-01-20' }];
  const t = P.calendar(s, MON);
  assert.equal((t.match(/BEGIN:VEVENT/g) || []).length, 6);
  assert.match(t, /EXDATE;TZID=Asia\/Kolkata:20270111T090000/); assert.match(t, /SUMMARY:SEE: Computer Networks/); assert.match(t, /Record\\; sign\\,/);
  t.split('\r\n').forEach(l => assert.ok(Buffer.byteLength(l) <= 75, l));
});

test('two devices: both edits survive', () => {
  const base = two(), a = plain(base), b = plain(base);
  a.courses[0].see = 70; P.setEntry(a, { date: MON, start: '09:00', code: 'CN' }, 'present');
  b.courses[0].cie.a.got = 45; b.deadlines.push({ id: 'd1', title: 'Lab', due: MON }); P.setEntry(b, { date: '2027-01-06', start: '09:00', code: 'CN' }, 'absent');
  const m = plain(P.mergeStates(base, a, b)), cn = m.courses[0];
  assert.deepEqual([cn.see, cn.cie.a.got, cn.attended, cn.held, cn.log.length, m.deadlines.length], [70, 45, 18, 22, 2, 1]);
});

test('two devices: a deletion sticks unless the other side edited it', () => {
  const base = two(), a = plain(base), b = plain(base);
  a.courses.splice(1, 1);
  assert.equal(P.mergeStates(base, a, b).courses.length, 1);
  b.courses[1].see = 50; assert.equal(P.mergeStates(base, a, b).courses.length, 2);
});

test('a save whose reply was lost is not counted twice', () => {
  const base = two(), a = plain(base); P.setEntry(a, { date: MON, start: '09:00', code: 'CN' }, 'present');
  const server = plain(a); P.setEntry(a, { date: '2027-01-06', start: '09:00', code: 'CN' }, 'present');
  const c = P.mergeStates(base, a, server).courses[0];
  assert.deepEqual([c.attended, c.held, c.log.length], [19, 22, 2]);
});

test('typed totals on one device and a logged class on the other both count', () => {
  const base = two(), a = plain(base), b = plain(base);
  Object.assign(a.courses[0], { held: 30, attended: 26 }); P.setEntry(b, { date: MON, start: '09:00', code: 'CN' }, 'absent');
  const c = P.mergeStates(base, a, b).courses[0]; assert.deepEqual([c.attended, c.held], [26, 31]);
});
