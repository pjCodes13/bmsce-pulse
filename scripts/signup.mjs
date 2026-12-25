#!/usr/bin/env node
/* BMSCE Pulse: create your account from the terminal, with your real courses and marks.
   Usage:  node scripts/signup.mjs [server]     (default http://localhost:5179)
   Your password is typed by you and hidden; it goes only to your own Pulse server. */
import readline from 'node:readline';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = (process.argv[2] || 'http://localhost:5179').replace(/\/$/, '');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// load the same rules and branch list the site uses
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets/js/rules.js'), 'utf8'), sandbox);
const R = sandbox.window.PulseRules;

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const lines = rl[Symbol.asyncIterator]();
async function nextLine(q) {
  try { rl.setPrompt(q); rl.prompt(); } catch { process.stdout.write(q); } // piped input closes readline early
  const { value, done } = await lines.next();
  if (done) { console.log(red('\nInput ended before sign-up finished. Nothing was created.')); process.exit(1); }
  return value;
}
const ask = async (q) => (await nextLine(q)).trim();
const dim = (s) => '\x1b[2m' + s + '\x1b[0m', bold = (s) => '\x1b[1m' + s + '\x1b[0m', red = (s) => '\x1b[31m' + s + '\x1b[0m';

// hidden input: readline shows a dot for each character instead of the character
let muteQ = null;
rl._writeToOutput = (str) => {
  if (muteQ === null) return rl.output.write(str);
  if (str === '\r\n' || str === '\n') return rl.output.write(str);
  if (str.length === 1 && str >= ' ' && str !== '\u007f') return rl.output.write('•');
  rl.output.write('\r' + muteQ + '•'.repeat(rl.line.length) + '\x1b[K');
};
function askHidden(q) {
  muteQ = q;
  return nextLine(q).then((a) => { muteQ = null; if (!process.stdin.isTTY) process.stdout.write('\n'); return a; });
}

async function askUntil(q, check, hidden) {
  for (;;) {
    const a = hidden ? await askHidden(q) : await ask(q);
    const err = check(a);
    if (!err) return a;
    console.log(red('  ' + err));
  }
}
const num = (a, lo, hi) => { const n = Number(a); return a !== '' && !isNaN(n) && n >= lo && n <= hi; };
const yes = (a) => /^y(es)?$/i.test(a);

async function main() {
  console.log(bold('\nBMSCE Pulse · create your account') + dim('  (server: ' + BASE + ')'));
  try { const c = await fetch(BASE + '/api/config'); if (!c.ok) throw 0; }
  catch { console.log(red('Can’t reach Pulse at ' + BASE + '. Start it with: node server.js')); process.exit(1); }

  console.log(bold('\nAbout you'));
  const name = await askUntil('Name: ', (a) => (a ? null : 'Enter your name.'));
  const usn = (await askUntil('USN (as on your ID card): ', (a) => (/^[1-4][A-Z]{2}\d{2}[A-Z]{2}\d{3}$/i.test(a) ? null : 'That doesn’t look like a USN, e.g. the format 1BMyyBBnnn.'))).toUpperCase();
  const password = await askUntil('Password (8+ characters, hidden): ', (a) => (a.length >= 8 && a.length <= 128 ? null : 'Use 8 to 128 characters.'), true);
  await askUntil('Type it again: ', (a) => (a === password ? null : 'Those don’t match. Type the same password again.'), true);

  console.log(bold('\nIf you forget your password') + dim('  (Pulse doesn’t send reset emails)'));
  const QS = [['school', 'What was the name of your first school?'], ['pet', 'What was the name of your first pet?'], ['friend', 'What is your childhood best friend’s first name?'], ['street', 'What was the name of the street you grew up on?'], ['phone', 'What was the first phone you owned?'], ['dish', 'What dish did your family cook for festivals?'], ['custom', 'Write my own question']];
  QS.forEach((q, i) => console.log(dim('  ' + (i + 1) + '. ') + q[1]));
  const qi = Number(await askUntil('Security question number: ', (a) => (num(a, 1, QS.length) && Number.isInteger(+a) ? null : 'Pick a number from the list.'))) - 1;
  const recoveryCustom = QS[qi][0] === 'custom' ? await askUntil('Your question: ', (a) => (a.length >= 8 ? null : 'At least 8 characters.')) : '';
  const recoveryAnswer = await askUntil('Your answer (hidden, not case-sensitive): ', (a) => (a.replace(/[^\p{L}\p{N}]/gu, '').length >= 3 ? null : 'At least 3 letters or numbers.'), true);

  R.BRANCHES.forEach((b, i) => console.log(dim('  ' + String(i + 1).padStart(2) + '. ') + b[1]));
  const bi = Number(await askUntil('Branch number: ', (a) => (num(a, 1, R.BRANCHES.length) && Number.isInteger(+a) ? null : 'Pick a number from the list.'))) - 1;
  const semester = Number(await askUntil('Semester you’re in now (1-8): ', (a) => (num(a, 1, 8) && Number.isInteger(+a) ? null : 'Enter 1 to 8.')));
  const section = (await ask('Section ' + dim('(optional): '))).toUpperCase().slice(0, 4);
  const lateral = yes(await ask('Joined through lateral entry? (y/N): '));
  const proctorName = await ask('Proctor’s name ' + dim('(optional): '));
  const proctorEmail = (await askUntil('Proctor’s email ' + dim('(optional, @bmsce.ac.in): '), (a) => (!a || /^[^\s@]+@bmsce\.ac\.in$/i.test(a) ? null : 'Use their @bmsce.ac.in address, or leave it blank.'))).toLowerCase();
  const share = proctorEmail ? yes(await ask('Let your proctor see your attendance and CIE in Pulse? (y/N): ')) : false;

  const semesters = [];
  const first = lateral ? 3 : 1;
  if (semester > first) console.log(bold('\nPast semesters') + dim('  (press Enter to skip one)'));
  for (let n = first; n < semester; n++) {
    const sg = await askUntil('Semester ' + n + ' SGPA: ', (a) => (!a || num(a, 0, 10) ? null : 'SGPA is 0 to 10.'));
    if (!sg) continue;
    const cr = await askUntil('Semester ' + n + ' credits: ', (a) => (num(a, 1, 40) ? null : 'Enter the credits, 1 to 40.'));
    semesters.push({ sem: n, sgpa: Number(sg), credits: Number(cr) });
  }

  console.log(bold('\nThis semester’s courses'));
  const courses = [];
  for (;;) {
    if (courses.length && !yes(await ask('\nAdd another course? (y/N): '))) break;
    if (!courses.length) console.log(dim('Add each course from your registration.'));
    const code = (await askUntil('Course code: ', (a) => (!a ? 'Enter the course code.' : courses.some((c) => c.code === a.toUpperCase()) ? 'You already added that code.' : null))).toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20);
    const cname = await askUntil('Course name: ', (a) => (a ? null : 'Enter the course name.'));
    const credits = Number(await askUntil('Credits: ', (a) => (num(a, 0, 10) ? null : 'Enter 0 to 10.')));
    const t = (await askUntil('Type: theory, lab, or theory with lab (t/l/i): ', (a) => (/^[tli]$/i.test(a) ? null : 'Type t, l or i.'))).toLowerCase();
    const type = t === 'l' ? 'lab' : t === 'i' ? 'integrated' : 'theory';
    console.log(dim('CIE parts, as your teacher announced them. Press Enter on an empty name when done.'));
    const cie = {};
    let total = 0, k = 0;
    for (;;) {
      const label = await ask('  Part name ' + dim('(e.g. Test 1, Quiz, AAT): '));
      if (!label) { if (k) break; console.log(red('  Add at least one CIE part.')); continue; }
      const max = Number(await askUntil('  ' + label + ' is out of: ', (a) => (num(a, 1, R.DEFAULT_RULES.cieMax - total) ? null : 'Enter 1 to ' + (R.DEFAULT_RULES.cieMax - total) + ' (CIE adds up to ' + R.DEFAULT_RULES.cieMax + ').')));
      cie['p' + k++] = { label, got: null, max };
      total += max;
      if (total >= R.DEFAULT_RULES.cieMax) break;
    }
    const held = Number(await askUntil('Classes held so far: ', (a) => (num(a, 0, 500) ? null : 'Enter a number.')));
    const attended = Number(await askUntil('Classes you attended: ', (a) => (num(a, 0, held) ? null : 'Enter 0 to ' + held + '.')));
    for (const key of Object.keys(cie)) {
      const p = cie[key];
      const got = await askUntil('  ' + p.label + ' marks ' + dim('(of ' + p.max + ', Enter if not yet): '), (a) => (!a || num(a, 0, p.max) ? null : 'Enter 0 to ' + p.max + ', or leave blank.'));
      p.got = got === '' ? null : Number(got);
    }
    const see = await askUntil('Expected SEE score ' + dim('(of 100, optional): '), (a) => (!a || num(a, 0, 100) ? null : 'Enter 0 to 100, or leave blank.'));
    courses.push({ code, short: cname.length <= 10 ? cname : code, name: cname, credits, type, lab: type === 'lab', attended, held, see: see === '' ? null : Number(see), days: [], cie, log: [] });
  }

  const seeStart = await askUntil('\nDate of your first SEE paper ' + dim('(YYYY-MM-DD, optional): '), (a) => (!a || /^\d{4}-\d{2}-\d{2}$/.test(a) ? null : 'Use the format 2027-01-15, or leave blank.'));

  const state = {
    version: 2,
    rules: JSON.parse(JSON.stringify(R.DEFAULT_RULES)),
    profile: { name, usn, email: '', branch: R.BRANCHES[bi][1], branchShort: R.BRANCHES[bi][0], semester, section, entry: lateral ? 'lateral' : 'regular',
      proctorName, proctorEmail, teachers: [], shareWith: share ? [proctorEmail] : [], complete: true },
    prefs: { theme: 'dark', showPercent: false, includeBacklogs: true, examMode: false },
    semesters, backlogs: [], courses,
    timetable: { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] },
    deadlines: [], seeStart, aicte: [],
    placement: [
      { id: 'p1', label: 'CGPA 7.0 or more', auto: 'cgpa', min: 7.0 },
      { id: 'p2', label: 'CGPA 7.5 or more', auto: 'cgpa', min: 7.5 },
      { id: 'p3', label: 'CGPA 8.5 or more', auto: 'cgpa', min: 8.5 },
      { id: 'p4', label: 'No active backlogs', auto: 'backlogs' },
      { id: 'p5', label: 'Two projects on your resume', done: false },
      { id: 'p6', label: 'An internship done', done: false },
      { id: 'p7', label: '150 or more coding problems solved', done: false }
    ],
    fests: [{ name: 'Phase Shift', kind: 'Technical fest', date: '' }, { name: 'Utsav', kind: 'Cultural fest', date: '' }],
    requests: [], log: {}
  };

  const r = await fetch(BASE + '/api/signup', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE },
    body: JSON.stringify({ name, usn, password, state, recoveryQuestion: QS[qi][0], recoveryCustom, recoveryAnswer })
  });
  const j = await r.json().catch(() => ({}));
  if (r.status !== 201) {
    console.log(red('\nCouldn’t create the account: ' + (j.fields ? Object.values(j.fields).join(' ') : j.error || r.status)));
    process.exit(1);
  }
  console.log(bold('\nDone. Your account is ready.'));
  console.log(semesters.length + ' past semester(s) · ' + courses.length + ' course(s) saved.');
  console.log('Sign in at ' + BASE + '/login.html#signin with ' + usn + ' and your password.\n');
  rl.close();
}

main().catch((e) => { console.error(red('Something went wrong: ' + e.message)); process.exit(1); });
