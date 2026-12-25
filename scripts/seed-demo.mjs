#!/usr/bin/env node
/* BMSCE Pulse: create a DEMO account full of made-up data, for showing the product.
   The data is invented. The USN uses year 99, so it can't belong to a real student.
   Usage:  node scripts/seed-demo.mjs [server]     (default http://localhost:5179)
   The generated password is written to .demo-credentials.local.md (git-ignored). */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const BASE = (process.argv[2] || 'http://localhost:5179').replace(/\/$/, '');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets/js/rules.js'), 'utf8'), sandbox);
const R = sandbox.window.PulseRules;

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const day = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return iso(d); };

// a seeded random so the demo looks the same every time it's made
let seed = 20261218;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

function course(code, short, name, credits, type, days, attended, held, see, cie) {
  // attendance history: one entry per class day going back from yesterday, absences spread out
  const log = [];
  const d = new Date(); d.setHours(0, 0, 0, 0);
  while (log.length < held) {
    d.setDate(d.getDate() - 1);
    if (days.includes(d.getDay())) log.push({ date: iso(d), state: 'present' });
  }
  let misses = held - attended;
  while (misses > 0) { const k = Math.floor(rnd() * log.length); if (log[k].state === 'present') { log[k].state = 'absent'; misses--; } }
  log.reverse();
  const parts = {};
  cie.forEach((p, i) => { parts['p' + i] = { label: p[0], got: p[1], max: p[2] }; });
  return { code, short, name, credits, type, lab: type === 'lab', attended, held, see, days, cie: parts, log };
}

const courses = [
  course('23CS5PCCON', 'CN', 'Computer Networks', 4, 'integrated', [1, 3, 5], 43, 51, 70, [['Test 1', 11, 15], ['Test 2', 12.5, 15], ['AAT', 8, 10], ['Lab', 9, 10]]),
  course('23CS5PCTOC', 'TOC', 'Theory of Computation', 4, 'theory', [1, 2, 4], 47, 52, 62, [['Test 1', 9, 15], ['Test 2', 10, 15], ['Quiz', 7, 10], ['AAT', 8, 10]]),
  course('23CS5PCAIN', 'AI', 'Artificial Intelligence', 3, 'theory', [2, 4, 5], 36, 40, 75, [['Test 1', 13, 15], ['Test 2', 12, 15], ['Quiz', 8, 10], ['AAT', null, 10]]),
  course('23CS5PCSEP', 'SEPM', 'Software Engineering and Project Management', 3, 'theory', [1, 3], 38, 42, 72, [['Test 1', 12, 15], ['Test 2', 13, 15], ['Quiz', 9, 10], ['AAT', 9, 10]]),
  course('23CS5PECCC', 'Cloud', 'Cloud Computing (elective)', 3, 'theory', [2, 5], 33, 38, 55, [['Test 1', 5, 15], ['Test 2', 6, 15], ['Quiz', 4, 10], ['AAT', 3, 10]]),
  course('23CS5PCFSL', 'FS lab', 'Full Stack Development Lab', 2, 'lab', [3], 13, 14, 80, [['Lab record', 17, 20], ['Lab test', 14, 20], ['Viva', 7, 10]])
];

const state = {
  version: 2,
  rules: JSON.parse(JSON.stringify(R.DEFAULT_RULES)),
  profile: {
    name: 'Ananya Demo', usn: '1BM99CS001', email: '', branch: 'Computer Science and Engineering', branchShort: 'CSE',
    semester: 5, section: 'C', entry: 'regular', proctorName: 'Dr. Proctor (demo)', proctorEmail: 'proctor.demo@bmsce.ac.in',
    teachers: [{ name: 'Networks faculty (demo)', email: 'cn.demo@bmsce.ac.in' }], shareWith: [], complete: true
  },
  prefs: { theme: 'dark', showPercent: false, includeBacklogs: true, examMode: false },
  semesters: [
    { sem: 1, sgpa: 8.42, credits: 20 }, { sem: 2, sgpa: 8.05, credits: 20 },
    { sem: 3, sgpa: 8.71, credits: 22 }, { sem: 4, sgpa: 8.36, credits: 22 }
  ],
  backlogs: [],
  courses,
  timetable: {
    1: [['08:30', '09:25', '23CS5PCCON', 'LHC 204'], ['09:25', '10:20', '23CS5PCTOC', 'LHC 204'], ['10:40', '11:35', '23CS5PCSEP', 'LHC 204']],
    2: [['08:30', '09:25', '23CS5PCAIN', 'LHC 206'], ['09:25', '10:20', '23CS5PECCC', 'PG 112'], ['11:35', '12:30', '23CS5PCTOC', 'LHC 204']],
    3: [['08:30', '09:25', '23CS5PCSEP', 'LHC 204'], ['10:40', '11:35', '23CS5PCCON', 'LHC 204'], ['13:30', '16:20', '23CS5PCFSL', 'CSE lab 3']],
    4: [['09:25', '10:20', '23CS5PCTOC', 'LHC 204'], ['10:40', '11:35', '23CS5PCAIN', 'LHC 206']],
    5: [['08:30', '09:25', '23CS5PCCON', 'LHC 204'], ['09:25', '10:20', '23CS5PCAIN', 'LHC 206'], ['10:40', '11:35', '23CS5PECCC', 'PG 112'], ['14:30', '15:25', '23CS5PCCON', 'Networks lab']],
    6: []
  },
  deadlines: [
    { id: 'd1', title: 'AI assignment (AAT) upload', code: '23CS5PCAIN', due: day(2) },
    { id: 'd2', title: 'Cloud Computing improvement test', code: '23CS5PECCC', due: day(5) },
    { id: 'd3', title: 'Full stack lab record, final sign', code: '23CS5PCFSL', due: day(6) },
    { id: 'd4', title: 'Mini project review 2', code: '23CS5PCSEP', due: day(9) }
  ],
  seeStart: day(24),
  aicte: [
    { id: 'a1', title: 'NSS annual camp', head: 'Community service', points: 20, signed: true },
    { id: 'a2', title: 'IEEE student branch workshop', head: 'Technical', points: 12, signed: true },
    { id: 'a3', title: 'Campus tree plantation drive', head: 'Environment', points: 10, signed: true },
    { id: 'a4', title: '24-hour hackathon, participant', head: 'Innovation', points: 10, signed: true },
    { id: 'a5', title: 'Coding club contest volunteer', head: 'Technical', points: 10, signed: false }
  ],
  placement: [
    { id: 'p1', label: 'CGPA 7.0 or more', auto: 'cgpa', min: 7.0 },
    { id: 'p2', label: 'CGPA 7.5 or more', auto: 'cgpa', min: 7.5 },
    { id: 'p3', label: 'CGPA 8.5 or more', auto: 'cgpa', min: 8.5 },
    { id: 'p4', label: 'No active backlogs', auto: 'backlogs' },
    { id: 'p5', label: 'Two projects on your resume', done: true },
    { id: 'p6', label: 'An internship done', done: false },
    { id: 'p7', label: '150 or more coding problems solved', done: true }
  ],
  fests: [{ name: 'Phase Shift', kind: 'Technical fest', date: '' }, { name: 'Utsav', kind: 'Cultural fest', date: '' }],
  requests: [], log: {}
};

const password = 'demo-' + crypto.randomBytes(6).toString('base64url');
const recoveryAnswer = 'demo ' + crypto.randomBytes(3).toString('hex');
const r = await fetch(BASE + '/api/signup', {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE },
  body: JSON.stringify({ name: state.profile.name, usn: state.profile.usn, password, state, recoveryQuestion: 'pet', recoveryAnswer })
});
const j = await r.json().catch(() => ({}));
if (r.status !== 201) {
  console.error('Couldn’t create the demo account: ' + (j.fields ? Object.values(j.fields).join(' ') : j.error || r.status));
  process.exit(1);
}
fs.writeFileSync(path.join(ROOT, '.demo-credentials.local.md'),
  '# BMSCE Pulse demo account (made-up data, local only)\n\n- USN: ' + state.profile.usn + '\n- Password: ' + password + '\n- Security question: What was the name of your first pet?\n- Answer: ' + recoveryAnswer + '\n- Sign in: ' + BASE + '/login.html#signin\n');
console.log('Demo account created: ' + state.profile.name + ' (' + state.profile.usn + '). Password saved to .demo-credentials.local.md');
