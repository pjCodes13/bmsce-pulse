// Local stand-ins for the two outside services the server talks to. Tests only.
import http from 'node:http';
const body = (req) => new Promise(r => { let b = ''; req.on('data', c => b += c).on('end', () => r(b)); });
const listen = (srv) => new Promise(r => srv.listen(0, '127.0.0.1', () => r('http://127.0.0.1:' + srv.address().port)));

/* Upstash's REST pipeline API, for the commands server.js uses */
export async function fakeRedis(seed = {}) {
  const db = new Map(Object.entries(seed).map(([k, v]) => [k, new Map(Object.entries(v))])), log = [];
  const h = (k) => db.get(k) || db.set(k, new Map()).get(k);
  const run = {
    HGETALL: (k) => [...h(k)].flat(), HGET: (k, f) => h(k).get(f) ?? null, HMGET: (k, ...f) => f.map(x => h(k).get(x) ?? null),
    HSET: (k, f, v) => { h(k).set(f, v); return 1; }, HSETNX: (k, f, v) => h(k).has(f) ? 0 : (h(k).set(f, v), 1), HDEL: (k, ...f) => f.filter(x => h(k).delete(x)).length,
    SADD: (k, m) => { h(k).set(m, 1); return 1; }, SREM: (k, m) => +h(k).delete(m), SMEMBERS: (k) => [...h(k).keys()],
    GET: (k) => db.has(k) ? db.get(k) : null, SET: (k, v) => { db.set(k, v); return 'OK'; }, INCR: (k) => { const n = (db.get(k) || 0) + 1; db.set(k, n); return n; }, EXPIRE: () => 1
  };
  const srv = http.createServer(async (req, res) => {
    const cmds = JSON.parse(await body(req));
    const out = JSON.stringify(cmds.map(([c, ...a]) => { log.push([c, ...a.slice(0, 2)].join(' ')); return run[c] ? { result: run[c](...a) } : { error: 'unknown ' + c }; }));
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(out);
  });
  return { url: await listen(srv), db, log, close: () => srv.close() };
}

/* Google's OAuth endpoints: /set?email= picks who signs in next */
export async function fakeGoogle() {
  let email = 'student.one@bmsce.ac.in'; const codes = new Map();
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/auth') {
      const code = 'c' + codes.size; codes.set(code, { email, aud: u.searchParams.get('client_id') });
      const back = new URL(u.searchParams.get('redirect_uri')); back.searchParams.set('code', code); back.searchParams.set('state', u.searchParams.get('state'));
      res.writeHead(302, { Location: back.toString() }); return res.end();
    }
    const c = codes.get(new URLSearchParams(await body(req)).get('code')), dom = c.email.split('@')[1];
    const jwt = ['{}', JSON.stringify({ iss: 'https://accounts.google.com', aud: c.aud, exp: Date.now() / 1000 + 600, email: c.email, email_verified: true, name: 'Test Person', ...(dom === 'gmail.com' ? {} : { hd: dom }) }), ''].map(x => Buffer.from(x).toString('base64url')).join('.');
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ id_token: jwt, scope: 'openid email profile' }));
  });
  return { url: await listen(srv), as: (e) => { email = e; }, close: () => srv.close() };
}
