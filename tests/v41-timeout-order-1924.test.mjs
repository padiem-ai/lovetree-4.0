// #1924: 요청 기한은 서버 -> 프록시 -> 화면 순이다. 아주 짧은 기한으로 동작을 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {existsSync, readFileSync} from 'node:fs';
import {resolve, sep, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {createNodeHandler} from '../server/http.js';
import {SERVER_REQUEST_TIMEOUT_MS, SERVER_MEDIA_TIMEOUT_MS, SERVER_DB_QUERY_TIMEOUT_MS} from '../server/request-timeouts.js';
import {createProxy, DEFAULT_PROXY_TIMEOUT_MS, DEFAULT_PROXY_LONG_TIMEOUT_MS} from '../functions/_lib/proxy.js';
import {createWorkspaceApi, DEFAULT_REQUEST_TIMEOUT_MS, DEFAULT_LONG_REQUEST_TIMEOUT_MS} from '../public/v41/api.mjs';
import {closeAll, closeServer} from './helpers/close-all.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const publicRoot = resolve(root, 'public/v41');
const pageHtml = [
  '<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body>',
  '<main id="notice"></main>',
  '<script type="module">',
  "import {createWorkspaceApi} from '/v41/api.mjs';",
  "import {paintStateNotice,failedText,STATE_TEXT} from '/v41/state-notice.mjs';",
  "const answer=await createWorkspaceApi({timeoutMs:600,longTimeoutMs:900}).get();",
  'window.__result={status:answer.status,code:answer.code,message:answer.message};',
  "if(!answer.ok){const text=failedText('내 기록');",
  "paintStateNotice(document.getElementById('notice'),{kind:'failed',title:text.title,",
  'detail:answer.message||text.detail,actions:[{label:STATE_TEXT.retry,onClick:()=>{window.__retried=true}}]});}',
  'window.__done=true;',
  '</script></body></html>'
].join('');

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

test('Refs #1924: 요청 기한 값은 서버 -> 프록시 -> 화면 순이다', () => {
  assert.deepEqual([SERVER_REQUEST_TIMEOUT_MS, SERVER_MEDIA_TIMEOUT_MS, SERVER_DB_QUERY_TIMEOUT_MS], [30000, 60000, 30000]);
  assert.deepEqual([DEFAULT_PROXY_TIMEOUT_MS, DEFAULT_PROXY_LONG_TIMEOUT_MS], [35000, 65000]);
  assert.deepEqual([DEFAULT_REQUEST_TIMEOUT_MS, DEFAULT_LONG_REQUEST_TIMEOUT_MS], [40000, 70000]);
  // server/index.js 의 글자 검사(query_timeout·statement_timeout 연결)는 두지 않는다 —
  // 화면 잡 시험이 server/index.js 를 읽으면 의존성 고르기가 서버 전체를 화면 잡으로 끌어온다(#2025 좁히기 유지, #952 방식).
});

// 브라우저 시험은 화면 잡에서만 돈다. npm test 에서는 브라우저 대역이 오므로 건너뛰고,
// 화면 잡(LT_TIMEOUT_1924_REQUIRE=1)에서는 브라우저가 없으면 건너뛰지 않고 실패한다(#1960 같은 방식).
const REQUIRE = process.env.LT_TIMEOUT_1924_REQUIRE === '1';
const available = existsSync(chromium.executablePath());

test('Refs #1924: 서버 504가 프록시와 화면보다 먼저 끝나고 다시 시도 안내가 보인다', {skip: !available && !REQUIRE}, async () => {
  assert.ok(available, '화면 시험에 필요한 Chromium이 있어야 한다');
  const slowFetch = (_url, init) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(Response.json({revision:1,state:{version:1,trees:[],prefs:{}}})), 100);
    init.signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(Object.assign(new Error('aborted'), {name:'AbortError'}));
    }, {once:true});
  });
  const shortAndLong = createWorkspaceApi({fetchImpl:slowFetch,timeoutMs:50,longTimeoutMs:250});
  const clientTimeout = await shortAndLong.get();
  assert.equal(clientTimeout.code, 'timeout');
  assert.match(clientTimeout.message, /다시 시도/);
  assert.equal((await shortAndLong.listMedia()).ok, true, '미디어 요청은 긴 기한을 적용한다');

  let upstreamDone = 0;
  let frontDone = 0;
  const handler = createNodeHandler(
    async () => new Promise(() => {}),
    {bodyReadTimeoutMs:60, requestTimeoutMs:60, mediaRequestTimeoutMs:120}
  );
  const upstream = createServer((req, res) => {
    res.once('finish', () => { upstreamDone = performance.now(); });
    return handler(req, res);
  });
  let upstreamOrigin = '';
  const proxy = createProxy({timeoutMs:260, longTimeoutMs:360});
  const front = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (path === '/') {
        res.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
        res.end(pageHtml);
        return;
      }
      if (path.startsWith('/v41/')) {
        const file = resolve(publicRoot, decodeURIComponent(path.slice('/v41/'.length)));
        if (!file.startsWith(publicRoot + sep)) { res.writeHead(403); res.end(); return; }
        const ext = extname(file);
        const body = readFileSync(file);
        res.writeHead(200, {'content-type': ext === '.mjs' || ext === '.js' ? 'text/javascript; charset=utf-8' : 'application/octet-stream'});
        res.end(body);
        return;
      }
      if (path.startsWith('/api/')) {
        const response = await proxy({
          request: new Request('https://test.example' + req.url, {method:req.method}),
          env: {LOVETREE_API_ORIGIN: upstreamOrigin}
        });
        const body = Buffer.from(await response.arrayBuffer());
        res.writeHead(response.status, {'content-type': response.headers.get('content-type') || 'application/json'});
        res.once('finish', () => { frontDone = performance.now(); });
        res.end(body);
        return;
      }
      res.writeHead(404); res.end();
    } catch (error) {
      res.writeHead(500, {'content-type':'text/plain'});
      res.end(String(error.message));
    }
  });

  let upstreamListening = false;
  let frontListening = false;
  let browser;
  try {
    const upstreamPort = await listen(upstream);
    upstreamListening = true;
    upstreamOrigin = 'http://127.0.0.1:' + upstreamPort;
    const frontPort = await listen(front);
    frontListening = true;
    browser = await chromium.launch({headless:true});
    const page = await browser.newPage({ locale: 'ko-KR',viewport:{width:390,height:844}});
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error') pageErrors.push(msg.text()); });
    page.on('requestfailed', req => pageErrors.push('request failed: ' + req.url()));
    await page.goto('http://127.0.0.1:' + frontPort + '/', {waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => window.__done === true, null, {timeout:3000}).catch(async error => {
      const state = await page.evaluate(() => ({done:window.__done,result:window.__result,modules:performance.getEntriesByType('resource').map(x=>x.name.split('/').pop())}));
      throw new Error('화면 대기 실패: ' + JSON.stringify({pageErrors,state,upstreamDone,frontDone}) + ' / ' + error.message);
    });
    const result = await page.evaluate(() => window.__result);
    assert.equal(result.status, 504);
    assert.equal(result.code, 'request_timeout');
    assert.match(result.message, /다시 시도/);
    assert.ok(upstreamDone > 0 && frontDone >= upstreamDone, '서버 응답이 먼저 완료되어야 한다');
    await page.getByRole('button', {name:'다시 시도'}).click();
    assert.equal(await page.evaluate(() => window.__retried), true);
    assert.match(await page.locator('#notice').innerText(), /서버 응답 시간이 초과됐어요/);
  } finally {
    await closeAll(
      () => browser ? browser.close() : Promise.resolve(),
      () => frontListening ? closeServer(front) : Promise.resolve(),
      () => upstreamListening ? closeServer(upstream) : Promise.resolve()
    );
  }
});
