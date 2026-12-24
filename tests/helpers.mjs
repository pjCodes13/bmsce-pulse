// Loads the browser scripts (rules.js, plan.js) into a sandbox so node can test them as they ship.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const box = vm.createContext({ window: {}, TextEncoder, console });
for (const f of ['rules.js', 'plan.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/js', f), 'utf8'), box);
export const R = box.window.PulseRules, P = box.window.PulsePlan;
export const plain = (x) => JSON.parse(JSON.stringify(x));
export function course(o = {}) {
  return { code: 'CN', short: 'CN', name: 'Computer Networks', credits: 4, type: 'theory', lab: false, attended: 0, held: 0, see: null, cie: { a: { label: 'CIE', got: 40, max: 50 } }, log: [], ...o };
}
export function state(o = {}) {
  return { version: 2, rules: plain(R.DEFAULT_RULES), profile: { semester: 5, name: 'T', usn: '1BM99CS009' }, prefs: {}, semesters: [], backlogs: [], courses: [],
    timetable: { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] }, deadlines: [], exams: {}, holidays: [], termEnd: '', seeStart: '', aicte: [], requests: [], plan: { hours: 4, weak: {}, done: {} }, ...o };
}
