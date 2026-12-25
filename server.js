/* BMSCE Pulse server: static files plus a small JSON API for accounts and saved data.
   No dependencies. Run:  node server.js   then open http://localhost:5178
   Data lives in ./data (users.json, sessions.json). Passwords are stored as scrypt hashes. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
/* Optional .env file next to server.js (KEY=value lines), for the Google client id and secret */
try {
  fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/).forEach(line => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  });
} catch (e) { /* no .env file */ }
const ON_VERCEL = !!process.env.VERCEL;
/* Storage: a Redis database (Upstash, via Vercel) when its keys are set, otherwise JSON files in ./data */
const KV_URL = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const USE_KV = !!(KV_URL && KV_TOKEN);
const DATA = ON_VERCEL ? '/tmp/pulse-data' : (process.env.DATA_DIR || path.join(ROOT, 'data'));
const PORT = Number(process.env.PORT) || 5178;
const HOST = process.env.HOST || '127.0.0.1';
const SESSION_DAYS = 30;
const MAX_BODY = 512 * 1024;
const SECURE_COOKIE = process.env.COOKIE_SECURE === '1' || ON_VERCEL;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.webp': 'image/webp'
};

/* Storage: small JSON files, written atomically ------------------------ */
try { fs.mkdirSync(DATA, { recursive: true }); } catch (e) { /* read-only disk */ }
function readJSON(name, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8')); } catch (e) { return fallback; }
}
const users = USE_KV ? {} : readJSON('users.json', {});       // usn or g:email -> account
const sessions = USE_KV ? {} : readJSON('sessions.json', {}); // sha256(token) -> { usn, expires }

/* Redis: each account and each session is its own hash field. A request loads only the records it needs
   (its session, its account), never everyone's, and writes back only the fields that changed.
   Two small indexes answer the questions that span accounts:
     pulse:usn            USN -> account key, so one USN can't end up on two accounts
     pulse:share:<email>  the accounts sharing with that teacher */
const pending = [];
const snap = { users: {}, sessions: {} };
async function kv(cmds) {
  const r = await fetch(KV_URL + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + KV_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(cmds) });
  if (!r.ok) throw new Error('database ' + r.status);
  return (await r.json()).map(x => { if (x.error) throw new Error('database: ' + x.error); return x.result; });
}
function take(which, k, raw) {
  const target = which === 'users' ? users : sessions;
  if (raw == null) { delete target[k]; delete snap[which][k]; }
  else if (snap[which][k] !== raw || !target[k]) { target[k] = JSON.parse(raw); snap[which][k] = raw; }
}
async function pull(which, keys) {
  keys = [...new Set(keys.filter(Boolean))];
  if (!USE_KV || !keys.length) return;
  const [vals] = await kv([['HMGET', 'pulse:' + which, ...keys]]);
  keys.forEach((k, i) => take(which, k, vals[i]));
}
/* An account named in a request body, with its lockout counters */
async function pullAccount(usn) {
  if (!USE_KV || !usn) return;
  const keys = ['login:' + usn, 'rec:' + usn];
  const [raw, fails] = await kv([['HMGET', 'pulse:users', usn], ['HMGET', 'pulse:fails', ...keys]]);
  take('users', usn, raw[0]);
  keys.forEach((k, i) => { if (fails[i]) accountFails.set(k, JSON.parse(fails[i])); else accountFails.delete(k); });
}
/* Signing an account out everywhere needs all its sessions; it's rare, so it may read the whole list */
async function endSessions(key) {
  if (USE_KV) {
    const [flat] = await kv([['HGETALL', 'pulse:sessions']]);
    for (let i = 0; i < (flat || []).length; i += 2) take('sessions', flat[i], flat[i + 1]);
  }
  Object.keys(sessions).forEach(k => { if (sessions[k].usn === key || sessions[k].expires < Date.now()) delete sessions[k]; });
  writeJSON('sessions.json', sessions);
}
/* Reserve a USN for one account. False if another account holds it. */
async function claimUsn(usn, key) {
  if (USE_KV) {
    await pull('users', [usn]);
    if (users[usn] && usn !== key) return false;
    const [won, holder] = await kv([['HSETNX', 'pulse:usn', usn, key], ['HGET', 'pulse:usn', usn]]);
    return won === 1 || holder === key;
  }
  return !(users[usn] && usn !== key) && !Object.values(users).some(x => (x.key || x.usn) !== key && x.usn === usn);
}
function indexShares(key, before, after) {
  if (!USE_KV) return;
  const cmds = after.filter(e => !before.includes(e)).map(e => ['SADD', 'pulse:share:' + e, key])
    .concat(before.filter(e => !after.includes(e)).map(e => ['SREM', 'pulse:share:' + e, key]));
  if (cmds.length) pending.push(kv(cmds));
}
/* Accounts saved before the indexes existed are indexed once */
let indexed = false;
async function ensureIndexes() {
  if (!USE_KV || indexed) return;
  const [v] = await kv([['GET', 'pulse:schema']]);
  if (v !== '2') {
    const [flat] = await kv([['HGETALL', 'pulse:users']]), cmds = [];
    for (let i = 0; i < (flat || []).length; i += 2) {
      const u = JSON.parse(flat[i + 1]);
      if (u.usn) cmds.push(['HSETNX', 'pulse:usn', u.usn, flat[i]]);
      cleanShares(u.state && u.state.profile && u.state.profile.shareWith).forEach(e => cmds.push(['SADD', 'pulse:share:' + e, flat[i]]));
    }
    await kv(cmds.concat([['SET', 'pulse:schema', '2']]));
  }
  indexed = true;
}
/* Who is asking: load their session and account */
async function loadRequester(req) {
  if (!USE_KV) return;
  await ensureIndexes();
  const t = cookies(req).pulse_session;
  if (!t) return;
  const k = tokenKey(t);
  await pull('sessions', [k]);
  if (sessions[k]) await pull('users', [sessions[k].usn]);
}
function writeJSON(name, obj) {
  if (!USE_KV) {
    const file = path.join(DATA, name), tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
    fs.renameSync(tmp, file);
    return;
  }
  const which = name === 'users.json' ? 'users' : 'sessions', key = 'pulse:' + which;
  const cmds = [];
  Object.keys(obj).forEach(k => { const s = JSON.stringify(obj[k]); if (snap[which][k] !== s) { cmds.push(['HSET', key, k, s]); snap[which][k] = s; } });
  Object.keys(snap[which]).forEach(k => { if (!(k in obj)) { cmds.push(['HDEL', key, k]); delete snap[which][k]; } });
  if (cmds.length) pending.push(kv(cmds));
}

/* Auth helpers ---------------------------------------------------------- */
const USN_RE = /^[1-4][A-Z]{2}\d{2}[A-Z]{2}\d{3}$/;
function hashPassword(pw, salt) { return crypto.scryptSync(pw, salt, 64).toString('hex'); }
function tokenKey(t) { return crypto.createHash('sha256').update(t).digest('hex'); }
function newSession(usn) {
  const token = crypto.randomBytes(32).toString('base64url');
  sessions[tokenKey(token)] = { usn, expires: Date.now() + SESSION_DAYS * 864e5 };
  writeJSON('sessions.json', sessions);
  return token;
}
function cookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) { try { out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } catch (e) { /* malformed cookie */ } } });
  return out;
}
function currentUser(req, res) {
  const t = cookies(req).pulse_session;
  if (!t) return null;
  const k = tokenKey(t), s = sessions[k];
  if (!s || s.expires < Date.now()) { if (s) { delete sessions[k]; writeJSON('sessions.json', sessions); } return null; }
  // renew when less than 20 days are left, so a device in use stays remembered
  if (res && s.expires - Date.now() < 20 * 864e5) {
    s.expires = Date.now() + SESSION_DAYS * 864e5; writeJSON('sessions.json', sessions);
    res.setHeader('Set-Cookie', sessionCookie(t, SESSION_DAYS * 86400));
  }
  return users[s.usn] || null;
}
function sessionCookie(token, maxAge) {
  return 'pulse_session=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAge + (SECURE_COOKIE ? '; Secure' : '');
}
function validState(s) {
  return !!s && typeof s === 'object' && !Array.isArray(s) && (s.version === 1 || s.version === 2) &&
    Array.isArray(s.courses) && Array.isArray(s.semesters) && s.courses.length <= 40 && s.semesters.length <= 12;
}
function clampNum(x, lo, hi) { const n = Number(x); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; }
const STATE_KEYS = ['version', 'rules', 'profile', 'prefs', 'semesters', 'backlogs', 'courses', 'timetable', 'deadlines', 'exams', 'holidays', 'termEnd', 'seeStart', 'aicte', 'placement', 'fests', 'requests', 'log', 'plan'];
/* Bound anything a client sends: no prototype keys, no runaway strings, lists or nesting */
function tidy(v, depth) {
  if (typeof v === 'string') return v.slice(0, 4000);
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v !== 'object' || depth > 6) return null;
  if (Array.isArray(v)) return v.slice(0, 800).map(x => tidy(x, depth + 1));
  const out = {};
  Object.keys(v).slice(0, 1000).forEach(k => { if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') out[k.slice(0, 80)] = tidy(v[k], depth + 1); });
  return out;
}
const str = (x, n) => String(x == null ? '' : x).slice(0, n);
const isoDay = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(x) ? x : '');
const cleanCode = (x) => str(x, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 20);
const list = (x, n) => (Array.isArray(x) ? x : []).filter(y => y && typeof y === 'object').slice(0, n);
function sanitizeState(raw) {
  // a save keeps only the parts Pulse knows, with counts, lengths and ranges bounded for the teacher view
  const s = {};
  STATE_KEYS.forEach(k => { if (raw[k] !== undefined) s[k] = tidy(raw[k], 0); });
  s.courses = list(s.courses, 40).map(c => {
    const held = clampNum(c.held, 0, 2000) || 0, cie = {};
    Object.keys(c.cie && typeof c.cie === 'object' ? c.cie : {}).slice(0, 15).forEach(k => {
      const p = c.cie[k] || {};
      cie[k.slice(0, 20)] = { label: str(p.label, 40), got: p.got == null ? null : clampNum(p.got, 0, 100), max: clampNum(p.max, 0, 100) || 0 };
    });
    return { code: cleanCode(c.code), short: str(c.short, 40), name: str(c.name, 80),
      credits: clampNum(c.credits, 0, 30) || 0, type: ['theory', 'lab', 'integrated'].includes(c.type) ? c.type : 'theory', lab: !!c.lab,
      attended: Math.min(held, clampNum(c.attended, 0, 2000) || 0), held, asOf: isoDay(c.asOf),
      see: c.see == null ? null : clampNum(c.see, 0, 100),
      days: Array.isArray(c.days) ? c.days.slice(0, 7).map(d => clampNum(d, 0, 6)).filter(d => d != null) : [], cie,
      log: list(c.log, 800).map(e => Object.assign({ date: str(e.date, 10), state: ['absent', 'off'].includes(e.state) ? e.state : 'present' }, /^\d{2}:\d{2}$/.test(e.at) ? { at: e.at } : {})) };
  });
  s.semesters = list(s.semesters, 12).map((x, i) => Object.assign({ sem: clampNum(x.sem, 1, 12) || (i + 1), sgpa: x.sgpa === '' ? '' : clampNum(x.sgpa, 0, 10), credits: x.credits === '' ? '' : clampNum(x.credits, 0, 40) },
    Array.isArray(x.courses) ? { courses: list(x.courses, 20).map(c => ({ code: cleanCode(c.code), name: str(c.name, 80), credits: clampNum(c.credits, 0, 30) || 0, grade: str(c.grade, 4) })) } : {}));
  if (s.backlogs !== undefined) s.backlogs = list(s.backlogs, 40).map(b => ({ id: str(b.id, 40), code: cleanCode(b.code), name: str(b.name, 80), credits: clampNum(b.credits, 0, 30) || 0, sem: clampNum(b.sem, 1, 12), cleared: !!b.cleared, since: isoDay(b.since) }));
  if (s.aicte !== undefined) s.aicte = list(s.aicte, 100).map(x => ({ id: str(x.id, 40), title: str(x.title, 100), head: str(x.head, 60), points: clampNum(x.points, 0, 100) || 0, signed: !!x.signed, date: isoDay(x.date) }));
  if (s.holidays !== undefined) s.holidays = [...new Set((Array.isArray(s.holidays) ? s.holidays : []).map(isoDay).filter(Boolean))].slice(0, 150).sort();
  return s;
}
function publicUser(u) {
  return { id: u.key || u.usn, usn: u.usn, name: u.name, createdAt: u.createdAt, email: u.email || '', google: !!u.google, teacher: !!u.teacher,
    canMail: !!(u.gRefresh && String(u.gScopes || '').includes('gmail.send')),
    recoveryQuestion: u.recovery ? u.recovery.question : null };
}
function cleanShares(list) {
  if (!Array.isArray(list)) return [];
  const dom = '@' + (process.env.COLLEGE_DOMAIN || 'bmsce.ac.in').toLowerCase();
  return [...new Set(list.map(e => String(e || '').trim().toLowerCase()).filter(e => /^[a-z0-9._%+-]+@[a-z0-9.-]+$/.test(e) && e.endsWith(dom)))].slice(0, 10);
}

/* Simple rate limit on auth endpoints: 10 tries a minute per address */
const tries = new Map();
function limited(req) {
  if (req.pulseRate !== undefined) return req.pulseRate > 10; // counted in Redis, shared by every server copy
  const k = (ON_VERCEL && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress, now = Date.now();
  const list = (tries.get(k) || []).filter(t => now - t < 60000);
  list.push(now); tries.set(k, list);
  return list.length > 10;
}

setInterval(() => {
  const now = Date.now();
  for (const [k, list] of tries) if (!list.some(t => now - t < 60000)) tries.delete(k);
  for (const [k, f] of accountFails) if (now - f.last > 15 * 60e3) accountFails.delete(k);
  if (typeof mailLog !== 'undefined') for (const [k, list] of mailLog) if (!list.some(t => now - t < 3600e3)) mailLog.delete(k);
  let changed = false;
  for (const k of Object.keys(sessions)) if (sessions[k].expires < now) { delete sessions[k]; changed = true; }
  if (changed) writeJSON('sessions.json', sessions);
}, 10 * 60e3).unref();

/* HTTP helpers ------------------------------------------------------------ */
function send(res, status, body, headers) {
  const data = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, SEC_HEADERS, headers || {}));
  res.end(data);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    if (Number(req.headers['content-length'] || 0) > MAX_BODY) { req.resume(); return reject(new Error('too-big')); }
    let over = false;
    req.on('data', c => { if (over) return; size += c.length; if (size > MAX_BODY) { over = true; chunks.length = 0; reject(new Error('too-big')); } else chunks.push(c); });
    req.on('end', () => { if (over) return; try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject(new Error('bad-json')); } });
    req.on('error', reject);
  });
}
function sameOrigin(req) {
  const o = req.headers.origin;
  return !o || o === 'http://' + req.headers.host || o === 'https://' + req.headers.host;
}

/* Password recovery without email: a security question the student picks, and their answer.
   The answer is stored only as a salted scrypt hash of its normalised form. */
const RECOVERY_QUESTIONS = {
  school: 'What was the name of your first school?',
  pet: 'What was the name of your first pet?',
  friend: 'What is your childhood best friend’s first name?',
  street: 'What was the name of the street you grew up on?',
  phone: 'What was the first phone you owned?',
  dish: 'What dish did your family cook for festivals?',
  custom: null
};
function normAnswer(a) { return String(a || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }
function recoveryFrom(b) {
  const id = String(b.recoveryQuestion || '');
  if (!Object.prototype.hasOwnProperty.call(RECOVERY_QUESTIONS, id)) return { error: 'Pick a security question.' };
  const text = id === 'custom' ? String(b.recoveryCustom || '').trim().slice(0, 140) : RECOVERY_QUESTIONS[id];
  if (id === 'custom' && text.length < 8) return { error: 'Write your own question, at least 8 characters.' };
  const ans = normAnswer(b.recoveryAnswer);
  if (ans.length < 3) return { error: 'Your answer needs at least 3 letters or numbers.' };
  if (ans.length > 100) return { error: 'Keep the answer under 100 characters.' };
  const salt = crypto.randomBytes(16).toString('hex');
  return { recovery: { question: text, salt, hash: hashPassword(ans, salt), setAt: new Date().toISOString() } };
}
/* Per-account locks: 5 wrong recovery answers or 10 wrong passwords lock that action for 15 minutes */
const accountFails = new Map(); // 'login:USN' | 'rec:USN' -> { count, last, max }
function clearFails(key) { accountFails.delete(key); if (USE_KV) pending.push(kv([['HDEL', 'pulse:fails', key]])); }
function accountLocked(key) {
  const f = accountFails.get(key);
  return !!f && f.count >= f.max && Date.now() - f.last < 15 * 60e3;
}
function accountFail(key, max) {
  const f = accountFails.get(key) || { count: 0, last: 0, max };
  if (Date.now() - f.last > 15 * 60e3) f.count = 0;
  f.count++; f.last = Date.now(); f.max = max; accountFails.set(key, f);
  if (USE_KV) pending.push(kv([['HSET', 'pulse:fails', key, JSON.stringify(f)]]));
  return max - f.count;
}
const recoveryLocked = (usn) => accountLocked('rec:' + usn);
const recoveryFail = (usn) => accountFail('rec:' + usn, 5);

/* API ------------------------------------------------------------------------ */
async function api(req, res, url) {
  if (req.method !== 'GET' && !sameOrigin(req)) return send(res, 403, { error: 'Requests must come from this site.' });
  const hasBody = Number(req.headers['content-length'] || 0) > 0 || !!req.headers['transfer-encoding'];
  if (hasBody && !String(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 415, { error: 'Send JSON.' });
  const route = req.method + ' ' + url.pathname;
  try {
    if (route === 'POST /api/signup') {
      if (limited(req)) return send(res, 429, { error: 'Too many tries. Wait a minute and try again.' });
      const b = await readBody(req);
      const usn = String(b.usn || '').trim().toUpperCase();
      const name = String(b.name || '').trim().slice(0, 60);
      const pw = String(b.password || '');
      const errors = {};
      if (!USN_RE.test(usn)) errors.usn = 'Enter your USN exactly as it’s printed on your ID card.';
      if (!name) errors.name = 'Enter the name you want Pulse to use.';
      if (pw.length < 8) errors.password = 'Use at least 8 characters.';
      else if (pw.length > 128) errors.password = 'Use 128 characters or fewer.';
      if (!errors.usn && (await pullAccount(usn), users[usn] || (!USE_KV && Object.values(users).some(x => x.usn === usn)))) errors.usn = 'This USN already has an account. Sign in instead.';
      const rec = recoveryFrom(b);
      if (rec.error) errors.recovery = rec.error;
      if (Object.keys(errors).length) return send(res, 400, { error: 'Check the highlighted fields.', fields: errors });
      if (!await claimUsn(usn, usn)) return send(res, 400, { error: 'Check the highlighted fields.', fields: { usn: 'This USN already has an account. Sign in instead.' } });
      const salt = crypto.randomBytes(16).toString('hex');
      const first = validState(b.state) ? sanitizeState(b.state) : null;
      if (first) first.profile = Object.assign({}, first.profile, { usn, name, shareWith: [] });
      users[usn] = { usn, name, salt, hash: hashPassword(pw, salt), recovery: rec.recovery, createdAt: new Date().toISOString(), rev: 0, state: first };
      if (USE_KV) { // created only if still absent, so two sign-ups at the same moment can't share a USN
        const raw = JSON.stringify(users[usn]), [made] = await kv([['HSETNX', 'pulse:users', usn, raw]]);
        if (!made) { delete users[usn]; delete snap.users[usn]; return send(res, 400, { error: 'Check the highlighted fields.', fields: { usn: 'This USN already has an account. Sign in instead.' } }); }
        snap.users[usn] = raw;
      }
      writeJSON('users.json', users);
      const token = newSession(usn);
      return send(res, 201, { user: publicUser(users[usn]) }, { 'Set-Cookie': sessionCookie(token, SESSION_DAYS * 86400) });
    }
    if (route === 'POST /api/login') {
      if (limited(req)) return send(res, 429, { error: 'Too many tries. Wait a minute and try again.' });
      const b = await readBody(req);
      const usn = String(b.usn || '').trim().toUpperCase().slice(0, 20);
      await pullAccount(usn);
      const u = Object.prototype.hasOwnProperty.call(users, usn) ? users[usn] : null;
      if (accountLocked('login:' + usn)) return send(res, 429, { error: 'Too many wrong passwords for this USN. Wait 15 minutes, or reset your password.' });
      const pwIn = String(b.password || '').slice(0, 256);
      const has = !!(u && u.hash && u.salt);
      const got = hashPassword(pwIn, has ? u.salt : 'no-such-account');
      const ok = has && crypto.timingSafeEqual(Buffer.from(got, 'hex'), Buffer.from(u.hash, 'hex'));
      if (!ok) { accountFail('login:' + usn, 10); return send(res, 401, { error: 'That USN and password don’t match. Check both and try again.' }); }
      clearFails('login:' + usn);
      const token = newSession(usn);
      return send(res, 200, { user: publicUser(u) }, { 'Set-Cookie': sessionCookie(token, SESSION_DAYS * 86400) });
    }
    if (route === 'GET /api/recovery/questions') {
      return send(res, 200, { questions: Object.entries(RECOVERY_QUESTIONS).map(([id, text]) => ({ id, text })) });
    }
    if (route === 'POST /api/recovery/question') {
      if (limited(req)) return send(res, 429, { error: 'Too many tries. Wait a minute and try again.' });
      const b = await readBody(req);
      const usn = String(b.usn || '').trim().toUpperCase();
      await pullAccount(usn);
      const u = users[usn];
      if (!u || !u.hash) return send(res, 404, { error: 'No Pulse account uses that USN. Check it, or create an account.' });
      if (!u.recovery) return send(res, 409, { error: 'This account has no security question yet, so the password can’t be reset here. Ask whoever runs this Pulse server.' });
      if (recoveryLocked(usn)) return send(res, 429, { error: 'Too many wrong answers. Wait 15 minutes and try again.' });
      return send(res, 200, { question: u.recovery.question });
    }
    if (route === 'POST /api/recovery/reset') {
      if (limited(req)) return send(res, 429, { error: 'Too many tries. Wait a minute and try again.' });
      const b = await readBody(req);
      const usn = String(b.usn || '').trim().toUpperCase();
      await pullAccount(usn);
      const u = users[usn];
      if (!u || !u.recovery) return send(res, 400, { error: 'Start again from your USN.' });
      if (recoveryLocked(usn)) return send(res, 429, { error: 'Too many wrong answers. Wait 15 minutes and try again.' });
      const pw = String(b.password || '');
      if (pw.length < 8 || pw.length > 128) return send(res, 400, { error: 'Use 8 to 128 characters for the new password.', field: 'password' });
      const ok = crypto.timingSafeEqual(Buffer.from(hashPassword(normAnswer(b.answer).slice(0, 100), u.recovery.salt), 'hex'), Buffer.from(u.recovery.hash, 'hex'));
      if (!ok) {
        const left = recoveryFail(usn);
        return send(res, 401, { error: left > 0 ? 'That answer doesn’t match. ' + left + (left === 1 ? ' try' : ' tries') + ' left before a 15-minute wait.' : 'Too many wrong answers. Wait 15 minutes and try again.', field: 'answer' });
      }
      clearFails('rec:' + usn); clearFails('login:' + usn);
      u.salt = crypto.randomBytes(16).toString('hex');
      u.hash = hashPassword(pw, u.salt);
      // sign out every device that was signed in with the old password
      await endSessions(usn);
      writeJSON('users.json', users);
      const token = newSession(usn);
      return send(res, 200, { user: publicUser(u) }, { 'Set-Cookie': sessionCookie(token, SESSION_DAYS * 86400) });
    }
    if (route === 'POST /api/logout') {
      const t = cookies(req).pulse_session;
      if (t) { delete sessions[tokenKey(t)]; writeJSON('sessions.json', sessions); }
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
    }
    const u = currentUser(req, res);
    if (route === 'GET /api/me') {
      if (!u) return send(res, 401, { error: 'Not signed in.' });
      return send(res, 200, { user: publicUser(u), rev: u.rev || 0 });
    }
    if (route === 'GET /api/state') {
      if (!u) return send(res, 200, { state: null, user: null });
      return send(res, 200, { state: u.state || null, rev: u.rev || 0, user: publicUser(u) });
    }
    if (route === 'PUT /api/state') {
      if (!u) return send(res, 401, { error: 'Not signed in.' });
      const b = await readBody(req);
      if (!validState(b.state)) return send(res, 400, { error: 'That data isn’t a Pulse save.' });
      // a tab still showing another account must never save over this one
      if (b.owner !== undefined && b.owner !== (u.key || u.usn)) return send(res, 409, { error: 'You’re signed in as a different account now. Reload to continue.', switched: true });
      // another device saved since this one last loaded: hand back that save so this one can merge, not overwrite
      if (b.rev !== undefined && b.rev !== (u.rev || 0)) return send(res, 409, { error: 'This account was changed on another device.', conflict: true, state: u.state, rev: u.rev || 0 });
      const shared = cleanShares(u.state && u.state.profile && u.state.profile.shareWith);
      const next = sanitizeState(b.state);
      const prof = Object.assign({}, next.profile);
      prof.name = String(prof.name || u.name || '').slice(0, 60);
      // a Google account sets its USN only through POST /api/usn, which checks it isn't taken
      if (u.google) prof.email = u.email;
      prof.usn = u.usn || '';
      prof.section = String(prof.section || '').slice(0, 10);
      prof.shareWith = cleanShares(prof.shareWith);
      next.profile = prof;
      u.state = next; u.rev = (u.rev || 0) + 1; u.updatedAt = new Date().toISOString();
      indexShares(u.key || u.usn, shared, prof.shareWith);
      writeJSON('users.json', users);
      return send(res, 200, { ok: true, rev: u.rev, updatedAt: u.updatedAt });
    }
    if (route === 'POST /api/usn') {
      if (!u) return send(res, 401, { error: 'Not signed in.' });
      if (!u.google) return send(res, 409, { error: 'This account already has its USN.' });
      if (u.usn) return send(res, 409, { error: 'Your USN is already saved: ' + u.usn + '.' });
      if (limited(req)) return send(res, 429, { error: 'Too many tries. Wait a minute and try again.' });
      const b = await readBody(req);
      const want = String(b.usn || '').trim().toUpperCase();
      if (!USN_RE.test(want)) return send(res, 400, { error: 'Enter your USN exactly as it’s printed on your ID card.', field: 'usn' });
      if (!await claimUsn(want, u.key)) return send(res, 409, { error: 'That USN is already linked to another Pulse account. If it’s yours, sign in with your USN and password, or ask whoever runs Pulse for help.', field: 'usn' });
      u.usn = want;
      if (u.state && u.state.profile) u.state.profile.usn = want;
      writeJSON('users.json', users);
      return send(res, 200, { user: publicUser(u) });
    }
    if (route === 'PUT /api/recovery') {
      if (!u) return send(res, 401, { error: 'Not signed in.' });
      if (!u.hash) return send(res, 409, { error: 'Google accounts sign in with Google, so they don’t need a security question.' });
      if (limited(req)) return send(res, 429, { error: 'Too many tries. Wait a minute and try again.' });
      const b = await readBody(req);
      await pullAccount(u.usn);
      if (accountLocked('login:' + u.usn)) return send(res, 429, { error: 'Too many wrong passwords. Wait 15 minutes.' });
      const okPw = crypto.timingSafeEqual(Buffer.from(hashPassword(String(b.currentPassword || '').slice(0, 256), u.salt), 'hex'), Buffer.from(u.hash, 'hex'));
      if (!okPw) { accountFail('login:' + u.usn, 10); return send(res, 401, { error: 'Your current password doesn’t match.', field: 'currentPassword' }); }
      const rec = recoveryFrom(b);
      if (rec.error) return send(res, 400, { error: rec.error });
      u.recovery = rec.recovery; writeJSON('users.json', users);
      return send(res, 200, { ok: true, question: u.recovery.question });
    }
    if (route === 'POST /api/mail') {
      if (!u) return send(res, 401, { error: 'Not signed in.' });
      return sendMail(req, res, u);
    }
    if (route === 'GET /api/teacher/students') {
      if (!u) return send(res, 401, { error: 'Not signed in.' });
      if (!u.google || !u.email) return send(res, 403, { error: 'Teachers sign in with their @' + (process.env.COLLEGE_DOMAIN || 'bmsce.ac.in') + ' Google account.' });
      return send(res, 200, { teacher: publicUser(u), students: await teacherStudents(u) });
    }
    if (route === 'GET /api/config') {
      return send(res, 200, { google: googleReady(), domain: COLLEGE_DOMAIN });
    }
    if (route === 'DELETE /api/account') {
      if (!u) return send(res, 401, { error: 'Not signed in.' });
      const ukey = u.key || u.usn;
      indexShares(ukey, cleanShares(u.state && u.state.profile && u.state.profile.shareWith), []);
      if (USE_KV && u.usn) pending.push(kv([['HDEL', 'pulse:usn', u.usn]]));
      delete users[ukey];
      await endSessions(ukey);
      writeJSON('users.json', users);
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
    }
    return send(res, 404, { error: 'No such endpoint.' });
  } catch (e) {
    if (e.message === 'too-big') return send(res, 413, { error: 'That save is too large.' }, { Connection: 'close' });
    if (e.message === 'bad-json') return send(res, 400, { error: 'The request wasn’t valid JSON.' });
    console.error(e);
    return send(res, 500, { error: 'Something went wrong on the server. Your data is still in this browser.' });
  }
}

/* Google sign-in (college accounts only), mail and the teacher view ---------
   Needs GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and PUBLIC_URL in the environment.
   Without them, everything else works and these routes explain what's missing. */
const COLLEGE_DOMAIN = (process.env.COLLEGE_DOMAIN || 'bmsce.ac.in').toLowerCase();
const G_ID = process.env.GOOGLE_CLIENT_ID || '';
const G_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const PUBLIC_URL = (process.env.PUBLIC_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : 'http://localhost:' + PORT)).replace(/\/$/, '');
const G_REDIRECT = PUBLIC_URL + '/auth/google/callback';
// Sign-in asks only for name and email (no Google review needed). Sending mail asks separately, when a student chooses to.
const G_SCOPES = 'openid email profile';
const G_MAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
// Test hook: point the Google endpoints at a local mock. Never honoured on Vercel.
const G_AUTH_URL = (!ON_VERCEL && process.env.GOOGLE_AUTH_URL) || 'https://accounts.google.com/o/oauth2/v2/auth';
const G_TOKEN_URL = (!ON_VERCEL && process.env.GOOGLE_TOKEN_URL) || 'https://oauth2.googleapis.com/token';
const googleReady = () => !!(G_ID && G_SECRET);

/* Refresh tokens are encrypted at rest with a key kept outside the users file */
function secretKey() {
  if (process.env.TOKEN_KEY) return crypto.createHash('sha256').update(process.env.TOKEN_KEY).digest();
  if (ON_VERCEL) return crypto.createHash('sha256').update('pulse-token-key:' + KV_TOKEN).digest();
  const file = path.join(DATA, 'secret.key');
  try { return Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'hex'); } catch (e) {
    const k = crypto.randomBytes(32);
    fs.writeFileSync(file, k.toString('hex'), { mode: 0o600 });
    return k;
  }
}
const KEY = secretKey();
function seal(text) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map(b => b.toString('base64')).join('.');
}
function unseal(box) {
  const [iv, tag, enc] = box.split('.').map(s => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', KEY, iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

function signState(o) {
  const body = Buffer.from(JSON.stringify(o)).toString('base64url');
  return body + '.' + crypto.createHmac('sha256', KEY).update('oauth:' + body).digest('base64url');
}
function readState(s) {
  const [body, mac] = String(s).split('.');
  const want = crypto.createHmac('sha256', KEY).update('oauth:' + body).digest('base64url');
  if (!mac || mac.length !== want.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return null;
  try { return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch (e) { return null; }
}
function htmlPage(res, status, title, body) {
  res.writeHead(status, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" }, SEC_HEADERS));
  res.end('<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title + ' · BMSCE Pulse</title>' +
    '<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#000;color:#eee;font:16px/1.5 system-ui,sans-serif">' +
    '<main style="max-width:460px;padding:32px"><h1 style="font-weight:600;letter-spacing:-.02em">' + title + '</h1><p style="color:#aaa">' + body + '</p>' +
    '<p><a style="color:#fff" href="/login.html">Back to sign in</a></p></main></body>');
}
function escHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

async function googleStart(req, res, url) {
  if (!googleReady()) return htmlPage(res, 503, 'Google sign-in isn’t set up yet', 'Whoever runs this Pulse server needs to add a Google OAuth client. Until then, sign in with your USN and password.');
  const role = url.searchParams.get('as') === 'teacher' ? 'teacher' : 'student';
  const mail = url.searchParams.get('mail') === '1';
  const state = signState({ n: crypto.randomBytes(18).toString('base64url'), expires: Date.now() + 10 * 60e3, role, mail });
  const q = new URLSearchParams(Object.assign({
    client_id: G_ID, redirect_uri: G_REDIRECT, response_type: 'code', scope: mail ? G_SCOPES + ' ' + G_MAIL_SCOPE : G_SCOPES,
    hd: COLLEGE_DOMAIN, state, include_granted_scopes: 'true'
  }, mail ? { access_type: 'offline', prompt: 'consent' } : { prompt: 'select_account' }));
  res.writeHead(302, Object.assign({ Location: G_AUTH_URL + '?' + q, 'Set-Cookie': 'pulse_oauth=' + state + '; Path=/auth; HttpOnly; SameSite=Lax; Max-Age=600' + (SECURE_COOKIE ? '; Secure' : '') }, SEC_HEADERS));
  res.end();
}

async function googleCallback(req, res, url) {
  const state = url.searchParams.get('state') || '';
  const saved = readState(state);
  if (!saved || saved.expires < Date.now() || cookies(req).pulse_oauth !== state) return htmlPage(res, 400, 'That sign-in link expired', 'Start again from the sign-in page.');
  if (url.searchParams.get('error')) return htmlPage(res, 400, 'Sign-in was cancelled', 'Nothing was changed. You can try again any time.');
  const tokenRes = await fetch(G_TOKEN_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: url.searchParams.get('code') || '', client_id: G_ID, client_secret: G_SECRET, redirect_uri: G_REDIRECT, grant_type: 'authorization_code' })
  });
  const tok = await tokenRes.json();
  if (!tokenRes.ok || !tok.id_token) return htmlPage(res, 502, 'Google didn’t confirm the sign-in', 'Try again in a moment.');
  // the ID token came straight from Google's token endpoint over TLS; check who it's for and which domain
  const claims = JSON.parse(Buffer.from(tok.id_token.split('.')[1], 'base64url').toString('utf8'));
  const email = String(claims.email || '').toLowerCase();
  const okIss = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com';
  if (!okIss || claims.aud !== G_ID || claims.exp * 1000 < Date.now() || !claims.email_verified) return htmlPage(res, 400, 'Couldn’t verify that Google account', 'Try again, or sign in with your USN and password.');
  if (claims.hd !== COLLEGE_DOMAIN || !email.endsWith('@' + COLLEGE_DOMAIN)) return htmlPage(res, 403, 'Use your college account', 'Pulse only accepts @' + COLLEGE_DOMAIN + ' Google accounts. You signed in as ' + escHtml(email) + '.');
  const key = 'g:' + email;
  await pull('users', [key]);
  let u = users[key];
  if (!u) {
    u = users[key] = { key, usn: '', email, name: String(claims.name || email.split('@')[0]).slice(0, 60), google: true, createdAt: new Date().toISOString(), state: null };
  }
  u.google = true; u.email = email;
  if (tok.refresh_token) u.gRefresh = seal(tok.refresh_token);
  if (tok.scope) u.gScopes = tok.scope;
  if (saved.role === 'teacher') u.teacher = true;
  writeJSON('users.json', users);
  const token = newSession(key);
  res.writeHead(302, Object.assign({ Location: saved.role === 'teacher' ? '/teacher.html' : saved.mail ? '/app.html#/write' : '/app.html', 'Set-Cookie': [sessionCookie(token, SESSION_DAYS * 86400), 'pulse_oauth=; Path=/auth; Max-Age=0'] }, SEC_HEADERS));
  res.end();
}

async function googleAccessToken(u) {
  if (!u.gRefresh) throw Object.assign(new Error('no-token'), { code: 'no-token' });
  const r = await fetch(G_TOKEN_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: G_ID, client_secret: G_SECRET, refresh_token: unseal(u.gRefresh), grant_type: 'refresh_token' })
  });
  const j = await r.json();
  if (!r.ok || !j.access_token) { if (j.error === 'invalid_grant') { delete u.gRefresh; writeJSON('users.json', users); } throw Object.assign(new Error('token'), { code: 'token' }); }
  return j.access_token;
}

/* Mail: only to college addresses, only from the student's own Google account */
const mailLog = new Map(); // user key -> timestamps
async function mailLimited(key) {
  if (USE_KV) { // counted in Redis, shared by every server copy
    const k = 'pulse:mail:' + key + ':' + Math.floor(Date.now() / 3600e3);
    const [n] = await kv([['INCR', k], ['EXPIRE', k, 7200]]);
    return n > 20;
  }
  const now = Date.now(), list = (mailLog.get(key) || []).filter(t => now - t < 3600e3);
  list.push(now); mailLog.set(key, list);
  return list.length > 20;
}
function headerSafe(s, max) { return String(s || '').replace(/[\r\n]+/g, ' ').trim().slice(0, max); }
function encodeWord(s) { return /^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + Buffer.from(s, 'utf8').toString('base64') + '?='; }

async function sendMail(req, res, u) {
  if (!googleReady() || !u.google) return send(res, 409, { error: 'Sending from your college address needs Google sign-in.', fallback: 'mailto' });
  const b = await readBody(req);
  const to = headerSafe(b.to, 120).toLowerCase();
  const subject = headerSafe(b.subject, 150);
  const text = String(b.text || '').slice(0, 8000);
  if (!/^[a-z0-9._%+-]+@/.test(to) || !to.endsWith('@' + COLLEGE_DOMAIN)) return send(res, 400, { error: 'Pulse only sends to @' + COLLEGE_DOMAIN + ' addresses.', field: 'to' });
  if (!subject) return send(res, 400, { error: 'Add a subject.', field: 'subject' });
  if (!text.trim()) return send(res, 400, { error: 'Write the message first.', field: 'text' });
  if (await mailLimited(u.key || u.usn)) return send(res, 429, { error: 'That’s 20 emails this hour. Wait a while before sending more.' });
  let access;
  try { access = await googleAccessToken(u); }
  catch (e) { return send(res, 401, { error: 'Google needs you to sign in again before Pulse can send mail.', reauth: true }); }
  const raw = [
    'From: ' + encodeWord(headerSafe(u.name, 60)) + ' <' + u.email + '>',
    'To: ' + to,
    'Subject: ' + encodeWord(subject),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(text, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n')
  ].join('\r\n');
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST', headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: Buffer.from(raw, 'utf8').toString('base64url') })
  });
  if (!r.ok) return send(res, 502, { error: 'Gmail didn’t accept the message. Try again, or send it from your mail app.' });
  return send(res, 200, { ok: true });
}

/* Teacher view: students who chose to share with this teacher's verified college address.
   Only a summary leaves the server: attendance and CIE standing per course, never the full save. */
async function teacherStudents(u) {
  const me = (u.email || '').toLowerCase();
  const out = [];
  let pool = Object.values(users);
  if (USE_KV) {
    const [keys] = await kv([['SMEMBERS', 'pulse:share:' + me]]);
    await pull('users', keys || []);
    pool = (keys || []).map(k => users[k]).filter(Boolean);
  }
  pool.forEach(s => {
    const st = s.state;
    if (!st || !st.profile || !Array.isArray(st.profile.shareWith)) return;
    if (!st.profile.shareWith.some(e => String(e).toLowerCase() === me)) return;
    const rules = st.rules || {};
    const minAtt = Number(rules.attendanceMinPct) || 85;
    const courses = (st.courses || []).map(c => {
      const parts = Object.values(c.cie || {});
      const got = parts.reduce((a, p) => a + (Number(p.got) || 0), 0);
      const max = parts.reduce((a, p) => a + (Number(p.max) || 0), 0);
      const pending = parts.some(p => p.got == null);
      const need = ((c.lab ? Number(rules.cieMinLabPct) || 50 : Number(rules.cieMinTheoryPct) || 40) / 100) * (Number(rules.cieMax) || 50);
      const pct = c.held ? (c.attended / c.held) * 100 : null;
      return { code: String(c.code || '').slice(0, 20), name: String(c.name || '').slice(0, 80), attended: c.attended || 0, held: c.held || 0, attendancePct: pct,
        attendanceRisk: pct != null && pct < minAtt, cie: got, cieMax: max, cieNeed: need, ciePending: pending, cieRisk: !pending && got < need };
    });
    out.push({ name: st.profile.name || s.name, usn: st.profile.usn || s.usn || '', branch: st.profile.branchShort || '', semester: st.profile.semester || null,
      section: st.profile.section || '', courses, risk: courses.some(c => c.attendanceRisk || c.cieRisk), updatedAt: s.updatedAt || s.createdAt });
  });
  return out.sort((a, b) => (b.risk - a.risk) || a.name.localeCompare(b.name));
}

/* Static files ---------------------------------------------------------------- */
/* Only these are ever served: the site's own pages and the assets folder. Everything else (data,
   .env, scripts, server.js, notes) is invisible, whatever the letter case of the path. */
const PAGES = new Set(['/index.html', '/home.html', '/app.html', '/login.html', '/teacher.html']);
function servable(p) {
  const low = p.toLowerCase();
  if (PAGES.has(low)) return true;
  return low.startsWith('/assets/') && !low.split('/').some(seg => seg === '..' || seg.startsWith('.')) && /\.(css|js|svg|png|jpe?g|webp|woff2|ico)$/.test(low);
}
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()'
};
if (SECURE_COOKIE) SEC_HEADERS['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
function csp(html) {
  const hashes = [];
  html.replace(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g, (m, body) => { hashes.push("'sha256-" + crypto.createHash('sha256').update(body).digest('base64') + "'"); return m; });
  return [
    "default-src 'self'",
    "script-src 'self' https://cdn.jsdelivr.net " + hashes.join(' '),
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "connect-src 'self' https://cdn.jsdelivr.net",
    "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"
  ].join('; ');
}
/* On Vercel the pages and assets come packed in site-bundle.js (made by scripts/vercel-build.mjs) */
let SITE = null;
try { SITE = require('./site-bundle.js'); } catch (e) { /* running locally: read from disk */ }
function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', { 'Content-Type': 'text/plain', Allow: 'GET, HEAD' });
  let p;
  try { p = decodeURIComponent(url.pathname); } catch (e) { return send(res, 400, 'Bad request', { 'Content-Type': 'text/plain' }); }
  if (p.includes('\0') || p.includes('\\')) return send(res, 400, 'Bad request', { 'Content-Type': 'text/plain' });
  if (p === '/') p = '/index.html';
  if (!servable(p)) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT + path.sep)) return send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain' });
  const packed = SITE && SITE[p.toLowerCase()] !== undefined ? SITE[p.toLowerCase()] : SITE && SITE[p];
  const read = packed !== undefined && packed !== null ? (cb) => cb(null, Buffer.from(packed, 'base64')) : (cb) => fs.readFile(file, cb);
  read((err, data) => {
    if (err) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    // always revalidated, so a deploy shows at once; an unchanged file costs a 304 instead of a download
    const tag = '"' + crypto.createHash('sha1').update(data).digest('base64url') + '"';
    const headers = Object.assign({ 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: tag }, SEC_HEADERS);
    if (path.extname(file) === '.html') headers['Content-Security-Policy'] = csp(data.toString('utf8'));
    if (String(req.headers['if-none-match'] || '').replace(/W\//g, '').split(/\s*,\s*/).includes(tag)) { res.writeHead(304, headers); return res.end(); }
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

const ALLOWED_HOSTS = new Set(['localhost:' + PORT, '127.0.0.1:' + PORT, '[::1]:' + PORT]);
try { if (process.env.PUBLIC_URL) ALLOWED_HOSTS.add(new URL(process.env.PUBLIC_URL).host); } catch (e) { /* bad PUBLIC_URL */ }
['VERCEL_URL', 'VERCEL_BRANCH_URL', 'VERCEL_PROJECT_PRODUCTION_URL'].forEach(n => { if (process.env[n]) ALLOWED_HOSTS.add(process.env[n].toLowerCase()); });
(process.env.ALLOWED_HOSTS || '').split(',').map(h => h.trim()).filter(Boolean).forEach(h => ALLOWED_HOSTS.add(h));
async function handler(req, res) {
  // on Vercel every request arrives at /api/index; the address the visitor asked for is in __pulse_path
  if (ON_VERCEL) {
    const u = new URL(req.url || '/', 'http://x');
    const p = u.searchParams.get('__pulse_path');
    if (p !== null) { u.searchParams.delete('__pulse_path'); req.url = (p.startsWith('/') ? p : '/' + p) + (u.search || ''); }
  }
  // finish database writes before the response goes out (a Vercel function stops once it has)
  const end = res.end.bind(res);
  res.end = function () {
    const args = arguments;
    Promise.allSettled(pending.splice(0)).then(rs => { rs.forEach(x => { if (x.status === 'rejected') console.error(x.reason); }); end.apply(null, args); });
    return res;
  };
  try {
    if (String(req.url || '').startsWith('/api/') || String(req.url || '').startsWith('/auth/')) {
      await loadRequester(req);
      if (USE_KV && /^\/api\/(signup|login|recovery|usn)/.test(String(req.url || '')) && req.method !== 'GET') {
        const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress;
        const key = 'pulse:rate:' + ip + ':' + Math.floor(Date.now() / 60000);
        const [n] = await kv([['INCR', key], ['EXPIRE', key, 120]]);
        req.pulseRate = n;
      }
    }
    await handle(req, res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, USE_KV && /database/.test(e.message) ? 503 : 500, { error: 'Something went wrong on the server. Try again in a moment.' });
  }
}
module.exports = handler;
if (require.main === module) {
  http.createServer(handler).listen(PORT, HOST, () => console.log('BMSCE Pulse running at http://localhost:' + PORT +
    (googleReady() ? ' · Google sign-in on (@' + COLLEGE_DOMAIN + ' only)' : ' · Google sign-in off (no client in .env)') + (USE_KV ? ' · database: Redis' : ' · database: ./data files')));
}
function handle(req, res) {
  if (!ALLOWED_HOSTS.has(String(req.headers.host || '').toLowerCase())) return send(res, 421, 'Unknown host', { 'Content-Type': 'text/plain' });
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) return api(req, res, url);
  if (req.method === 'GET' && (url.pathname === '/auth/google' || url.pathname === '/auth/google/callback')) {
    const fn = url.pathname === '/auth/google' ? googleStart : googleCallback;
    return fn(req, res, url).catch(e => { console.error(e); htmlPage(res, 500, 'Sign-in failed', 'Something went wrong talking to Google. Try again in a moment.'); });
  }
  serveStatic(req, res, url);
}
