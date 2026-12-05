import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { performance } from 'node:perf_hooks';
import { createNodeHandler } from '../server/http.js';
import { verifyProxyProof } from '../server/proxy-proof.js';
import { withLocalHealthz, isDirectHealthzRequest, HEALTHZ_DB_TIMEOUT_MS } from '../server/healthz.js';

const SECRET = 'p'.repeat(48);
function protectedHandler(calls) {
  return async request => {
    calls.protected += 1;
    const proof = verifyProxyProof(request, { secret: SECRET, enforce: true });
    return proof.ok
      ? { status: 404, body: { ok: false } }
      : { status: 403, body: { error: { code: 'proxy_proof_required' } } };
  };
}

async function serve(t, handler, afterResponse = () => {}) {
  const nodeHandler = createNodeHandler(handler, { afterResponse });
  const server = createServer(nodeHandler);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await nodeHandler.closeAfterResponse();
  });
  return server.address().port;
}

function send(port, { path = '/healthz', method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = httpRequest({
      hostname: '127.0.0.1', port, path, method,
      headers: { connection: 'close', ...headers }
    }, res => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch (error) { reject(error); }
      });
    });
    req.setTimeout(3_000, () => req.destroy(new Error('request timeout')));
    req.once('error', reject);
    req.end();
  });
}

test('#2151 직접 연결한 127.0.0.1 요청만 DB 확인 후 200', async t => {
  const calls = { protected: 0, sql: [] };
  const handler = withLocalHealthz(protectedHandler(calls), {
    query: async statement => { calls.sql.push(statement); return { rows: [{ '?column?': 1 }] }; }
  });
  let afterCount = 0;
  const port = await serve(t, handler, () => { afterCount += 1; });
  assert.deepEqual(await send(port), { status: 200, body: { ok: true, db: true, status: 'ok' } });
  assert.deepEqual(calls.sql, [{ text: 'SELECT 1', query_timeout: HEALTHZ_DB_TIMEOUT_MS }]);
  assert.equal(calls.protected, 0, '프록시 증명 검사에 들어가지 않음');
  assert.equal(afterCount, 0, '감시 요청으로 응답 뒤 작업을 예약하지 않음');

  const normal = await send(port, { path: '/api/workspace' });
  assert.equal(normal.status, 403);
  assert.equal(normal.body.error.code, 'proxy_proof_required');
  assert.equal(calls.protected, 1);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(afterCount, 1, '다른 경로의 기존 응답 뒤 작업은 유지');
});

test('#2151 직접 소켓에도 프록시 머리글이 붙으면 거절', async t => {
  const calls = { protected: 0, sql: 0 };
  const port = await serve(t, withLocalHealthz(protectedHandler(calls), {
    query: async () => { calls.sql += 1; }
  }));
  for (const headers of [
    { 'x-forwarded-for': '203.0.113.9' },
    { 'x-forwarded-for': '127.0.0.1' },
    { forwarded: 'for=127.0.0.1' },
    { 'x-real-ip': '127.0.0.1' },
    { via: '1.1 proxy' },
    { 'x-lovetree-proxy-proof': SECRET }
  ]) {
    assert.deepEqual(await send(port, { headers }), { status: 403, body: { ok: false } });
  }
  assert.deepEqual(await send(port, { method: 'POST' }), { status: 403, body: { ok: false } });
  assert.equal(calls.sql, 0);
  assert.equal(calls.protected, 0, '감시 요청은 정상 요청 경로와 기록에 진입하지 않음');
});

test('#2151 외부 소켓 주소 흉내와 가짜 전달 주소는 우회 불가', async () => {
  const calls = { protected: 0, sql: 0 };
  const handler = withLocalHealthz(protectedHandler(calls), {
    query: async () => { calls.sql += 1; }
  });
  for (const remoteAddress of ['203.0.113.10', '192.0.2.4', '127.0.0.2', undefined, '::ffff:203.0.113.10']) {
    const result = await handler({
      method: 'GET', path: '/healthz', remoteAddress,
      headers: { 'x-forwarded-for': '127.0.0.1' }
    });
    assert.equal(result.status, 403);
    assert.deepEqual(result.body, { ok: false });
  }
  assert.equal(isDirectHealthzRequest({ method: 'GET', path: '/healthz', remoteAddress: '::1', headers: {} }), true);
  assert.equal(isDirectHealthzRequest({ method: 'GET', path: '/healthz', remoteAddress: '::ffff:127.0.0.1', headers: {} }), true);
  assert.equal(calls.sql, 0);
  assert.equal(calls.protected, 0);
});

test('#2151 DB 조회 오류와 지연 시 자료 없이 503, 지연은 2초 미만', async t => {
  const calls = { protected: 0 };
  let mode = 'error';
  const handler = withLocalHealthz(protectedHandler(calls), {
    query: () => mode === 'error' ? Promise.reject(new Error('fake DB failure')) : new Promise(() => {})
  });
  const port = await serve(t, handler);
  assert.deepEqual(await send(port), { status: 503, body: { ok: false, status: 'fail' } });
  mode = 'delay';
  const begin = performance.now();
  assert.deepEqual(await send(port), { status: 503, body: { ok: false, status: 'fail' } });
  const elapsed = performance.now() - begin;
  assert.ok(elapsed < 2_000, '감시 요청 2초 제한: ' + elapsed.toFixed(0) + 'ms');
  assert.equal(calls.protected, 0);
});

test('#2151 감시 응답의 status는 DB 확인 결과에 따라 ok 또는 fail', async t => {
  const calls = { protected: 0 };
  let mode = 'ok';
  const handler = withLocalHealthz(protectedHandler(calls), {
    query: async () => {
      if (mode === 'ok') return { rows: [{ '?column?': 1 }] };
      if (mode === 'error') throw new Error('fake DB failure');
      return new Promise(() => {});
    }
  });
  const port = await serve(t, handler);
  const ok = await send(port);
  assert.equal(ok.body.status, 'ok');
  mode = 'error';
  const failed = await send(port);
  assert.equal(failed.status, 503);
  assert.equal(failed.body.status, 'fail');
  mode = 'delay';
  const timedOut = await send(port);
  assert.equal(timedOut.status, 503);
  assert.equal(timedOut.body.status, 'fail');
  const blocked = await send(port, { headers: { via: '1.1 proxy' } });
  assert.deepEqual(blocked, { status: 403, body: { ok: false } }, '프록시 머리글은 status 없이 막힘');
  assert.equal(calls.protected, 0);
});

test('#2151 정상 경로는 기존 프록시 증명 검사와 응답을 유지', async t => {
  const calls = { protected: 0 };
  const port = await serve(t, withLocalHealthz(protectedHandler(calls), {
    query: async () => { throw new Error('health DB should not run'); }
  }));
  assert.equal((await send(port, { path: '/api/workspace' })).status, 403);
  assert.equal((await send(port, { path: '/api/workspace', headers: { 'x-lovetree-proxy-proof': SECRET } })).status, 404);
  assert.equal((await send(port, { path: '/healthz2' })).status, 403);
  assert.equal(calls.protected, 3);
});
