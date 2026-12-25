import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { ROOT, state, course, plain } from './helpers.mjs';
import { fakeRedis, fakeGoogle } from './fakes.mjs';

const cleanup = [];
after(() => cleanup.forEach(f => { try { f(); } catch { /* already gone */ } }));
let port = 5400 + Math.floor(Math.random() * 500);
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

async function start(env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-test-')), p = port++;
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, KV_REST_API_URL: '', KV_REST_API_TOKEN: '', GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', PORT: String(p), DATA_DIR: dir, ...env } });
  cleanup.push(() => child.kill(), () => fs.rmSync(dir, { recursive: true, force: true }));
  await new Promise((r, j) => { child.stdout.once('data', r); child.stderr.once('data', d => j(new Error(String(d)))); });
  const base = 'http://localhost:' + p;
  const client = (cookie = '') => async (method, url, data, headers = {}) => {
    const r = await fetch(base + url, { method, redirect: 'manual', headers: { ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}), Cookie: cookie, ...headers }, body: data === undefined ? undefined : typeof data === 'string' ? data : JSON.stringify(data) });
    r.headers.getSetCookie().forEach(c => { const [k, v] = c.split(';')[0].split('='); cookie = cookie.split('; ').filter(x => x && !x.startsWith(k + '=')).concat(v ? k + '=' + v : []).join('; '); });
    const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch { /* a page */ }
    return { ...j, status: r.status, headers: r.headers, text };
  };
  return { base, dir, client };
}
const signup = (usn, o = {}) => ({ usn, name: 'Test', password: 'long enough 1', recoveryQuestion: 'pet', recoveryAnswer: 'Biscuit', ...o });
const redisEnv = (r) => ({ KV_REST_API_URL: r.url, KV_REST_API_TOKEN: 't' });

// the same behaviour whether accounts live in files or in Redis
for (const mode of ['files', 'redis']) {
  const boot = async () => { const r = mode === 'redis' ? await fakeRedis() : null; if (r) cleanup.push(r.close); return { ...(await start(r ? redisEnv(r) : {})), r }; };

  test(mode + ': sign up, save, load, sign out, sign in, delete', async () => {
    const { client } = await boot(), a = client();
    assert.equal((await a('POST', '/api/signup', signup('1BM99CS101'))).status, 201);
    assert.equal((await client()('POST', '/api/signup', signup('1BM99CS101'))).status, 400);
    const s = state({ courses: [course({ held: 10, attended: 9 })], aicte: [{ id: 'a', title: 'NSS', points: 20, signed: true }] });
    const put = await a('PUT', '/api/state', { state: s, rev: 0 });
    assert.deepEqual([put.status, put.rev], [200, 1]);
    const got = await a('GET', '/api/state');
    assert.deepEqual([got.rev, got.state.courses[0].attended, got.state.aicte[0].points, got.state.profile.usn], [1, 9, 20, '1BM99CS101']);
    await a('POST', '/api/logout'); assert.equal((await a('GET', '/api/me')).status, 401);
    assert.equal((await a('POST', '/api/login', { usn: '1bm99cs101', password: 'nope' })).status, 401);
    assert.equal((await a('POST', '/api/login', { usn: '1bm99cs101', password: 'long enough 1' })).status, 200);
    assert.equal((await a('DELETE', '/api/account')).status, 200);
    assert.equal((await a('POST', '/api/login', { usn: '1BM99CS101', password: 'long enough 1' })).status, 401);
    assert.equal((await client()('POST', '/api/signup', signup('1BM99CS101'))).status, 201); // the USN is free again
  });

  test(mode + ': a stale device gets the newer save back instead of overwriting it', async () => {
    const { client } = await boot(), a = client(), b = client();
    await a('POST', '/api/signup', signup('1BM99CS102'));
    await b('POST', '/api/login', { usn: '1BM99CS102', password: 'long enough 1' });
    assert.equal((await a('PUT', '/api/state', { state: state({ seeStart: '2027-01-11' }), rev: 0 })).status, 200);
    const stale = await b('PUT', '/api/state', { state: state({ seeStart: '' }), rev: 0 });
    assert.deepEqual([stale.status, stale.conflict, stale.rev, stale.state.seeStart], [409, true, 1, '2027-01-11']);
    assert.equal((await b('PUT', '/api/state', { state: state() })).status, 200); // a page opened before this update sends no rev
  });

  test(mode + ': resetting a password signs out every device', async () => {
    const { client } = await boot(), a = client(), b = client();
    await a('POST', '/api/signup', signup('1BM99CS103'));
    assert.equal((await b('POST', '/api/recovery/reset', { usn: '1BM99CS103', answer: 'wrong', password: 'brand new 22' })).status, 401);
    assert.equal((await b('POST', '/api/recovery/reset', { usn: '1BM99CS103', answer: ' biscuit! ', password: 'brand new 22' })).status, 200);
    assert.equal((await a('GET', '/api/me')).status, 401); assert.equal((await b('GET', '/api/me')).status, 200);
  });

  test(mode + ': repeated wrong passwords are throttled', async () => {
    const { client } = await boot(); await client()('POST', '/api/signup', signup('1BM99CS104'));
    const seen = [];
    for (let i = 0; i < 9; i++) seen.push((await client()('POST', '/api/login', { usn: '1BM99CS104', password: 'bad' })).status);
    assert.ok(seen.every(x => x === 401));
    assert.equal((await client()('POST', '/api/login', { usn: '1BM99CS104', password: 'bad' })).status, 429); // address limit
  });
}

test('redis: simultaneous sign-ups for one USN create one account', async () => {
  const r = await fakeRedis(); cleanup.push(r.close);
  const one = await start(redisEnv(r)), two = await start(redisEnv(r));
  const got = await Promise.all([one, two, one, two].map(s => s.client()('POST', '/api/signup', signup('1BM99CS140'))));
  assert.deepEqual(got.map(x => x.status).sort(), [201, 400, 400, 400]);
});

test('redis: a request loads only its own account', async () => {
  const users = {}, sessions = {};
  for (let i = 100; i < 160; i++) users['1BM99CS' + i] = JSON.stringify({ usn: '1BM99CS' + i, name: 'S' + i, createdAt: '2026-12-01', state: state() });
  sessions[sha('tok')] = JSON.stringify({ usn: '1BM99CS111', expires: Date.now() + 1e8 });
  const r = await fakeRedis({ 'pulse:users': users, 'pulse:sessions': sessions }); cleanup.push(r.close);
  const { client } = await start(redisEnv(r)), a = client('pulse_session=tok');
  assert.equal((await a('GET', '/api/state')).user.name, 'S111');
  assert.equal(r.log.filter(x => x === 'HGETALL pulse:users').length, 1); // the one-time index
  r.log.length = 0;
  await a('GET', '/api/state'); await a('PUT', '/api/state', { state: state(), rev: 0 });
  assert.ok(!r.log.some(x => x.startsWith('HGETALL')), r.log.join('\n'));
  assert.equal(JSON.parse(r.db.get('pulse:users').get('1BM99CS112')).name, 'S112');
});

test('redis: accounts from before the indexes keep working, teachers included', async () => {
  const em = 'proctor.demo@bmsce.ac.in', share = (e) => state({ profile: { name: 'Asha', usn: '1BM99CS120', shareWith: [e] }, courses: [course({ held: 20, attended: 10 })] });
  const r = await fakeRedis({
    'pulse:users': { '1BM99CS120': JSON.stringify({ usn: '1BM99CS120', name: 'Asha', state: share(em) }), '1BM99CS121': JSON.stringify({ usn: '1BM99CS121', name: 'Bala', state: share('else@bmsce.ac.in') }),
      '1BM99TC001': JSON.stringify({ usn: '1BM99TC001', name: 'T', email: em, google: true, teacher: true, state: null }), 'g:old@bmsce.ac.in': JSON.stringify({ key: 'g:old@bmsce.ac.in', usn: '1BM99CS122', email: 'old@bmsce.ac.in', google: true, name: 'O', state: null }) },
    'pulse:sessions': { [sha('teach')]: JSON.stringify({ usn: '1BM99TC001', expires: Date.now() + 1e8 }), [sha('stud')]: JSON.stringify({ usn: '1BM99CS120', expires: Date.now() + 1e8 }) }
  }); cleanup.push(r.close);
  const { client } = await start(redisEnv(r)), t = client('pulse_session=teach'), s = client('pulse_session=stud');
  const see = async () => (await t('GET', '/api/teacher/students')).students.map(x => x.name);
  assert.deepEqual(await see(), ['Asha']);
  assert.equal((await client()('POST', '/api/signup', signup('1BM99CS122'))).status, 400); // held by the Google account
  await s('PUT', '/api/state', { state: share('x@gmail.com'), rev: 0 }); assert.deepEqual(await see(), []);
  await s('PUT', '/api/state', { state: share(em), rev: 1 }); assert.deepEqual(await see(), ['Asha']);
  await s('DELETE', '/api/account'); assert.deepEqual(await see(), []);
  assert.equal((await s('GET', '/api/teacher/students')).status, 401);
});

test('Google sign-in can finish on a different server copy, and forged or outside sign-ins are refused', async () => {
  const g = await fakeGoogle(), r = await fakeRedis(); cleanup.push(g.close, r.close);
  const env = { ...redisEnv(r), TOKEN_KEY: 'k', GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's', GOOGLE_AUTH_URL: g.url + '/auth', GOOGLE_TOKEN_URL: g.url + '/token' };
  const one = await start(env), two = await start(env);
  const go = async (email, tamper) => {
    g.as(email); const c1 = one.client(), begin = await c1('GET', '/auth/google');
    const back = new URL((await fetch(begin.headers.get('location'), { redirect: 'manual' })).headers.get('location'));
    const cookie = begin.headers.getSetCookie()[0].split(';')[0], c2 = two.client(tamper ? 'pulse_oauth=' + tamper(back) : cookie);
    return [await c2('GET', '/auth/google/callback' + back.search), c2];
  };
  const [ok, c] = await go('new.student@bmsce.ac.in');
  assert.deepEqual([ok.status, ok.headers.get('location')], [302, '/app.html']);
  assert.equal((await c('POST', '/api/usn', { usn: '1BM99CS130' })).status, 200);
  const [, d] = await go('another@bmsce.ac.in'); assert.equal((await d('POST', '/api/usn', { usn: '1BM99CS130' })).status, 409);
  assert.equal((await go('someone@gmail.com'))[0].status, 403);
  const forged = await go('new.student@bmsce.ac.in', (b) => { const v = Buffer.from(JSON.stringify({ expires: 9e15, role: 'teacher' })).toString('base64url') + '.AAAA'; b.searchParams.set('state', v); return v; });
  assert.equal(forged[0].status, 400);
});

test('saves are cleaned: ranges, types, unknown keys and prototype tricks', async () => {
  const { client } = await start(), a = client(); await a('POST', '/api/signup', signup('1BM99CS105'));
  const dirty = JSON.stringify({ rev: 0, state: { ...plain(state()), evil: 1, courses: [{ code: '<b>x', name: 'N'.repeat(500), credits: -4, attended: 99, held: 5, log: [{ date: '2027-01-04', state: 'off', at: '09:00' }, { date: 'x', state: 'hack', at: 'zz' }] }],
    aicte: [{ points: 1e9, title: 5 }], holidays: ['2027-01-26', 'nope'], backlogs: 'no', google: true } }).replace('"evil":1', '"__proto__":{"polluted":1},"evil":1');
  assert.equal((await a('PUT', '/api/state', dirty)).status, 200);
  const s = (await a('GET', '/api/state')).state, c = s.courses[0];
  assert.deepEqual([c.code, c.name.length, c.credits, c.attended, c.held], ['BX', 80, 0, 5, 5]);
  assert.deepEqual(c.log, [{ date: '2027-01-04', state: 'off', at: '09:00' }, { date: 'x', state: 'present' }]);
  assert.deepEqual([s.aicte[0].points, s.holidays, s.backlogs, s.evil, s.google, {}.polluted], [100, ['2027-01-26'], [], undefined, undefined, undefined]);
  assert.equal((await a('GET', '/api/me')).user.google, false);
});

test('only public files are served, unchanged ones cost a 304, and writes need this origin', async () => {
  const { client } = await start(), a = client();
  for (const p of ['/server.js', '/data/users.json', '/DATA/users.json', '/tests/fakes.mjs', '/package.json', '/.env', '/assets/%2e%2e/server.js', '/assets/..%5cserver.js', '/%E0%A4%A']) assert.ok([400, 403, 404].includes((await a('GET', p)).status), p);
  const f = await a('GET', '/assets/js/rules.js'); assert.equal(f.status, 200);
  assert.equal((await a('GET', '/assets/js/rules.js', undefined, { 'If-None-Match': f.headers.get('etag') })).status, 304);
  assert.equal((await a('GET', '/api/me', undefined, { Cookie: 'pulse_session=%E0%A4%A' })).status, 401);
  assert.equal((await a('POST', '/api/signup', signup('1BM99CS106'), { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await a('POST', '/api/signup', 'x=1', { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await a('POST', '/api/login', '{bad')).status, 400);
});
