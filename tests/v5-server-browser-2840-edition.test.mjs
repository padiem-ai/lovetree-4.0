// #3115 기본 판: 첫 주소('/')에서 고른 판이 없는 사람이 보는 판(functions/index.js 의 DEFAULT_EDITION)을 41 · 51 두 값으로 모두 본다.
// 둘 사이에 달라지는 것은 "고른 적 없는 첫 주소"와 "돌아갈 곳 없는 로그인"뿐이고, 이미 나눈 주소(docs/LINKS_41_TO_51.md)는 같은 판에서 같은 것을 연다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { onRequest as rootPage, rootVersionScript } from '../functions/index.js';
import { onRequest as v41Page } from '../functions/v41/index.js';
import { onRequest as treeLink } from '../functions/t/[[path]].js';
import { onRequest as personLink } from '../functions/u/[[path]].js';
import { onRequest as playLink } from '../functions/v51/door.js';
import { validNext } from '../functions/_lib/shared-auth.mjs';
import { startV5Server, SITE, REQUIRE, device, saveTree, serverTrees, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }

const LIVE = 'https://lovetree.padiem.net';

// 운영과 같은 앞단: 첫 주소 · /v41/ · /t/ · /u/ · /v51/door 는 실제 Pages 함수가 답하고, 나머지는 시험 서버로 넘긴다. edition 은 시험이 바꾼다.
async function frontOf(server) {
  const state = { edition: '51' };
  const env = { ASSETS: { fetch: (request) => { const url = new URL(request.url); return fetch(server.origin + url.pathname + url.search); } } };
  const pages = [[/^\/$/, rootPage], [/^\/v41\/$/, v41Page], [/^\/t\//, treeLink], [/^\/u\//, personLink], [/^\/v51\/door$/, playLink]];
  const pass = (req, res, path) => {
    const up = httpRequest(server.origin + path, { method: req.method, headers: { ...req.headers, host: new URL(server.origin).host } }, (answer) => { res.writeHead(answer.statusCode || 502, answer.headers); answer.pipe(res); });
    up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    req.pipe(up);
  };
  const front = createServer(async (req, res) => {
    const url = new URL(req.url, LIVE), hit = pages.find(([shape]) => shape.test(url.pathname));
    if (url.pathname === '/auth/login') { pass(req, res, '/auth/login?next=' + encodeURIComponent(validNext(url.searchParams.get('next')))); return; }
    if (url.pathname.startsWith('/v41/design/views/')) { res.writeHead(301, { location: url.pathname.replace('/v41/design/views/', '/v41/views/') }); res.end(); return; }
    if (!hit || req.method !== 'GET') { pass(req, res, req.url); return; }
    try {
      const answer = await hit[1]({ request: new Request(url, { headers: { 'user-agent': req.headers['user-agent'] || '', 'accept-language': 'ko' } }), env, next: () => fetch(server.origin + req.url), params: {} });
      const headers = Object.fromEntries([...answer.headers].filter(([name]) => !['content-length', 'content-encoding', 'transfer-encoding'].includes(name)));
      if (headers.location) headers.location = headers.location.replace(LIVE, '');
      let body = Buffer.from(await answer.arrayBuffer());
      if (url.pathname === '/') body = Buffer.from(body.toString('utf8').replace(rootVersionScript(), () => rootVersionScript(state.edition)));
      res.writeHead(answer.status, headers); res.end(body);
    } catch (error) { res.writeHead(500); res.end(String(error)); }
  });
  await new Promise((resolve) => front.listen(0, '127.0.0.1', resolve));
  return { state, origin: 'http://127.0.0.1:' + front.address().port, close: () => new Promise((resolve) => { front.closeAllConnections?.(); front.close(() => resolve()); }) };
}

async function world(t) {
  const server = await startV5Server({ root: SITE, people: [] });
  const front = await frontOf(server);
  const browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await front.close(); await server.close(); });
  // 한 사람의 브라우저: 고른 판 · 언어 · 저장 막힘 · 회원 여부
  const person = async ({ ver = '', locale = 'ko-KR', width = 1366, member = false, blocked = false } = {}) => {
    const ctx = await browser.newContext({ locale, viewport: { width, height: width < 500 ? 844 : 900 }, reducedMotion: 'reduce', isMobile: width < 500, hasTouch: width < 500 });
    await ctx.addInitScript(({ ver, member, blocked }) => {
      if (ver && !sessionStorage.getItem('판')) { sessionStorage.setItem('판', '1'); localStorage.setItem('lt72.ver', ver); }
      if (member) {
        const own = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
        Object.defineProperty(document, 'cookie', { configurable: true, get() { const v = own.get.call(document); return (v ? v + '; ' : '') + '__Host-lovetree-shared=1'; }, set(v) { own.set.call(document, v); } });
      }
      if (blocked) for (const name of ['getItem', 'setItem', 'removeItem']) Storage.prototype[name] = () => { throw new DOMException('막힘', 'SecurityError'); };
    }, { ver, member, blocked });
    if (member) await ctx.request.get(front.origin + '/auth/login?next=%2Fv5%2F', { maxRedirects: 0 });
    return ctx;
  };
  const open = async (ctx, path) => {
    const p = await ctx.newPage(), docs = [], errors = [];
    p.on('request', (r) => { if (r.resourceType() === 'document' && r.frame() === p.mainFrame()) { const u = new URL(r.url()); docs.push(u.pathname + u.search); } });
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(front.origin + path, { waitUntil: 'load' }).catch((e) => { if (!/ERR_ABORTED|interrupted by another/.test(e.message)) throw e; });
    // 어느 판이든 켜질 때까지: 4.1 은 회원 여부가 정해지고(손님이 연 사람 화면은 정하지 않는다), 5 · 5.1 은 up 표시가 선다. 화면 파일만 여는 주소는 문서가 뜨면 된다.
    await p.waitForFunction(() => location.pathname.startsWith('/v41/views/') ? document.readyState === 'complete' && document.body.childElementCount > 0
      : /^\/v51?(\/|$)/.test(location.pathname) ? document.documentElement.classList.contains('up') : !!document.getElementById('version-open') && (!!document.body.dataset.member || location.hash.startsWith('#u/')), null, { timeout: 30000 })
      .catch(async (e) => { throw new Error(path + ' 가 열리지 않는다: ' + p.url() + ' ' + JSON.stringify(docs) + ' ' + errors.join(' / ') + ' ' + e.message.split('\n')[0]); });
    await p.waitForTimeout(500);
    const at = await p.evaluate(() => ({
      edition: /^\/v51(\/|$)/.test(location.pathname) ? '5.1' : /^\/v5(\/|$)/.test(location.pathname) ? '5' : '4.1',
      url: location.pathname + location.search + location.hash, title: document.title, words: document.body.innerText.trim().length > 0 || document.body.childElementCount > 0
    }));
    return { p, docs, errors, at };
  };
  return { server, front, browser, person, open };
}

test('#3115 기본 판: 고른 판 · 언어 · 저장 막힘 · 손님과 회원 · 390과 1366 에서 첫 주소와 돌아갈 곳 없는 로그인이 여는 판(기본 판 41 · 51)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const { front, person, open } = await world(t);
  const NAME = { 41: '4.1', 5: '5', 51: '5.1' };
  for (const edition of ['41', '51']) {
    front.state.edition = edition;
    const jobs = [];
    for (const member of [false, true]) for (const width of [390, 1366]) {
      for (const ver of ['', '41', '5', '51']) for (const locale of ['ko-KR', 'en-US']) jobs.push({ member, width, ver, locale });
      jobs.push({ member, width, ver: '', locale: 'ko-KR', blocked: true });
    }
    const run = async (job) => {
      const what = '기본 ' + edition + ' ' + JSON.stringify(job);
      const want = job.blocked ? '4.1' : job.ver ? NAME[job.ver] : edition === '51' && job.locale === 'ko-KR' ? '5.1' : '4.1';
      const ctx = await person(job);
      const one = await open(ctx, '/');
      assert.equal(one.at.edition, want, what + ' 첫 주소');
      assert.deepEqual(one.docs, want === '4.1' ? ['/'] : ['/', '/v' + (want === '5' ? '5' : '51') + '/'], what + ': 두 판을 오가지 않는다');
      assert.ok(one.at.words, what + ': 화면이 비지 않는다');
      if (!job.blocked) assert.equal(await one.p.evaluate(() => localStorage.getItem('lt72.ver')), job.ver || null, what + ': 고른 판의 기억을 바꾸지 않는다');
      assert.deepEqual(one.errors, [], what + ' 오류 0');
      await one.p.close();
      if (job.width === 390) { await ctx.close(); return; }      // 로그인 뒤 갈 곳은 폭과 상관없다
      const back = await open(ctx, '/auth/login');
      assert.equal(back.at.edition, want, what + ' 돌아갈 곳 없는 로그인은 첫 주소와 같은 판');
      assert.equal(back.docs.length, want === '4.1' ? 2 : 3, what + ' 로그인 뒤 두 판을 오가지 않는다 ' + JSON.stringify(back.docs));
      await ctx.close();
    };
    for (let i = 0; i < jobs.length; i += 4) await Promise.all(jobs.slice(i, i + 4).map(run));
  }
});

test('#3115 기본 판: 이미 나눈 주소는 기본 판이 41 이든 51 이든 같은 판에서 같은 것을 연다(손님 · 회원)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const { server, front, person, open, browser } = await world(t);
  const dev = await device(browser, server.origin, { width: 1366 });
  const key = await saveTree(dev, { name: '기본 판 트리' });
  await dev.ctx.close();
  const moment = (await serverTrees(server)).find((row) => row.id === key).moments[0].id;
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  // 첫 주소의 문서를 거치는 주소만 연다. /v5/ · /v51/ 로 바로 들어오는 주소는 첫 주소의 함수를 거치지 않는다(표의 다른 시험이 본다).
  const LINKS = ['/v41/', '/#home', '/?account=1', '/?lang=en', '/#share/' + shareId + '/book', '/v41/#share/' + shareId + '/tree', '/#share/' + shareId + '/book?reel=1', '/#visit/' + shareId, '/#visit/' + shareId + '/tree?moment=' + moment,
    '/#my/tree?tree=' + key + '&moment=' + moment, '/#u/tester_a', '/v41/#u/tester_a', '/#settings/handle', '/v41/design/views/track61-tree.html', '/v41/views/track61-tree.html', '/u/tester_a', '/t/' + shareId, '/t/' + shareId + '?reel=1', '/t/' + shareId + '?v=51'];
  for (const member of [false, true]) {
    const seen = {};
    for (const edition of ['41', '51']) {
      front.state.edition = edition; seen[edition] = {};
      for (let i = 0; i < LINKS.length; i += 4) await Promise.all(LINKS.slice(i, i + 4).map(async (path) => {
        const ctx = await person({ member });
        const { docs, errors, at } = await open(ctx, path);
        assert.ok(at.words, path + ': 화면이 비지 않는다');
        seen[edition][path] = { ...at, docs, errors };
        await ctx.close();
      }));
    }
    assert.deepEqual(seen['51'], seen['41'], (member ? '회원' : '손님') + ': 달라진 주소 0');
    if (process.env.LT_EDITION_SHOW) for (const [path, x] of Object.entries(seen['51'])) console.log('LINK', JSON.stringify([member ? '회원' : '손님', path.replaceAll(shareId, '번호').replaceAll(key, '트리'), x.edition, x.url.replaceAll(shareId, '번호').replaceAll(key, '트리'), x.title, x.errors]));
    for (const path of LINKS) assert.equal(seen['51'][path].edition, path.endsWith('?v=51') ? '5.1' : '4.1', path + ' 가 여는 판');
  }
});

test('#3115 되돌리기: 기본 판 51 에서 5.1 로 만든 트리와 링크는 41 로 되돌린 뒤에도 열린다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, front, person, open } = await world(t);
  front.state.edition = '51';
  const ctx = await person({ member: true });
  const first = await open(ctx, '/');
  assert.equal(first.at.edition, '5.1', '기본 판 51 의 첫 주소');
  await first.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  const key = await saveTree({ p: first.p }, { name: '5.1 에서 만든 트리' });
  await first.p.close();
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  front.state.edition = '41';
  const home = await open(ctx, '/');
  assert.deepEqual([home.at.edition, home.docs], ['4.1', ['/']], '되돌리면 첫 주소는 바로 4.1');
  await home.p.close();
  const mine = await open(ctx, '/#my/tree?tree=' + key);
  await mine.p.waitForFunction((key) => location.hash.includes('tree=' + key) && JSON.stringify(window.LT41?.tree || {}).includes('5.1 에서 만든 트리'), key, { timeout: 20000 });
  assert.equal(mine.at.edition, '4.1', '그 트리가 4.1 에서 열린다');
  await mine.p.close();
  for (const [path, edition] of [['/t/' + shareId, '4.1'], ['/t/' + shareId + '?v=51', '5.1'], ['/v51/tree?t=' + shareId, '5.1']]) {
    const one = await open(ctx, path);
    assert.equal(one.at.edition, edition, path);
    if (edition === '5.1') await one.p.waitForFunction(() => typeof TreePage === 'object' && TreePage.tree?.name === '5.1 에서 만든 트리', null, { timeout: 20000 });
    else await one.p.waitForFunction((id) => location.hash.startsWith('#visit/' + id) && JSON.stringify(window.LT41?.tree || {}).includes('5.1 에서 만든 트리'), shareId, { timeout: 20000 });
    await one.p.close();
  }
  await ctx.close();
});
