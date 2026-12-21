// #1960 — 일지 전용 8,000자 화면 제한 + 실제 API 저장 회귀.
// 운영체제가 포트를 고르는 로컬 서버와 헤드리스 Chromium 한 개만 사용한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {existsSync, readFileSync} from 'node:fs';
import {resolve, sep, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {closeAll, closeServer} from './helpers/close-all.mjs';
import {createFeedbackHandler, createFeedbackService} from '../server/feedback-service.js';
import {createMemoryFeedbackRepo} from '../server/testing/memory-feedback-repo.js';

const project = fileURLToPath(new URL('../', import.meta.url));
const publicV41 = resolve(project, 'public/v41');
const html = readFileSync(resolve(publicV41, 'index.html'), 'utf8');
const journal = html.match(/<dialog id="journal-panel"[\s\S]*?<\/dialog>/)?.[0];
const feedback = html.match(/<dialog id="feedback-panel"[\s\S]*?<\/dialog>/)?.[0];
const PRODUCT = 'cgi-journal-cap-test';
const REQUIRE = process.env.LT_JOURNAL_1960_REQUIRE === '1';
const available = existsSync(chromium.executablePath());

test('#1960 일지 3000자 저장, 8001자 화면 차단, 의견 2001자 차단', {skip: !available && !REQUIRE}, async () => {
  assert.ok(available, '화면 시험에 필요한 Chromium이 있어야 한다');
  assert.ok(journal && feedback, '실제 일지·의견 양식이 있어야 한다');
  const feedbackRepo = createMemoryFeedbackRepo();
  const admin = {roleFor: async () => null};
  const service = createFeedbackService({feedbackRepo, productId: PRODUCT, admin, now: () => Date.UTC(2026, 11, 4, 9)});
  const authenticate = async () => ({productId: PRODUCT, subjectId: 'fake-journal-1960'});
  const handle = createFeedbackHandler({authenticate, service, productId: PRODUCT});
  // #2244: 저장 요청(POST /api/board) 횟수 — 점수 없이는 요청이 0건이어야 한다.
  let boardPosts = 0;

  const markup = '<!doctype html><html lang="ko"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<link rel="stylesheet" href="/v41/shell.css">' +
    '<style>html,body{margin:0;min-height:100%;font-family:system-ui,"Malgun Gothic",sans-serif}body{background:#f4f6fb}' +
    'dialog{max-width:min(94vw,680px);max-height:92vh;overflow:auto}dialog::backdrop{background:rgba(10,22,37,.45)}' +
    '</style></head><body><main>로컬 테스트 화면</main>' + journal + feedback +
    '<script type="module">' +
    'import {createFeedbackBoard} from "/v41/feedback-board.mjs";' +
    'window.__board = createFeedbackBoard({$:id=>document.getElementById(id),notify:()=>{},' +
    'show:()=>document.getElementById("journal-panel").showModal(),showFull:()=>{},' +
    'isLoggedIn:()=>true,memberPhase:()=>""});window.__ready=true;' +
    '</script></body></html>';

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1:' + server.address().port);
      if (url.pathname === '/') {
        res.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
        res.end(markup);
        return;
      }
      if (url.pathname.startsWith('/v41/')) {
        const path = resolve(publicV41, decodeURIComponent(url.pathname.slice(5)));
        if (!path.startsWith(publicV41 + sep)) {res.writeHead(403);res.end();return;}
        const data = readFileSync(path);
        const ext = extname(path);
        res.writeHead(200, {'content-type': ext === '.css' ? 'text/css' : ext === '.mjs' || ext === '.js' ? 'text/javascript' : 'application/octet-stream'});
        res.end(data);
        return;
      }
      if (url.pathname.startsWith('/api/')) {
        if (url.pathname === '/api/board' && req.method === 'POST') boardPosts += 1;
        const parts = [];
        for await (const part of req) parts.push(part);
        const answer = await handle({
          method: req.method,
          path: url.pathname,
          query: url.searchParams,
          headers: {'account': 'fake-journal-1960', 'content-type': 'application/json'},
          body: Buffer.concat(parts).toString('utf8')
        });
        res.writeHead(answer.status, {'content-type': 'application/json; charset=utf-8'});
        res.end(JSON.stringify(answer.body));
        return;
      }
      res.writeHead(404);res.end();
    } catch (error) {
      res.writeHead(500, {'content-type': 'text/plain'});res.end(String(error.message));
    }
  });

  let browser;
  try {
    await new Promise((done, fail) => {
      server.once('error', fail);
      server.listen(0, '127.0.0.1', done);
    });
    const port = server.address().port;
    browser = await chromium.launch({headless: true});
    const page = await browser.newPage({ locale: 'ko-KR',viewport: {width: 390, height: 844}, deviceScaleFactor: 1});
    await page.goto('http://127.0.0.1:' + port + '/', {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => window.__ready === true);
    await page.evaluate(() => window.__board.openJournal());
    const journalBody = page.locator('#journal-form textarea[name="body"]');
    assert.equal(await journalBody.getAttribute('maxlength'), '8000');
    assert.equal((await page.locator('#journal-count').textContent()).trim(), '0/8000자');

    await page.locator('#journal-form input[name="title"]').fill('가짜 시험 일지');
    await journalBody.fill('가'.repeat(3000));
    assert.equal((await page.locator('#journal-count').textContent()).trim(), '3000/8000자');
    // #2244: 점수를 고르지 않고 저장을 누르면 요청을 보내지 않고 한 줄로 알린다(창은 닫지 않는다).
    await page.locator('#journal-save').click();
    assert.equal((await page.locator('#journal-error').textContent()).trim(), '다시 올 점수를 골라 주세요.');
    assert.equal(await page.evaluate(() => document.getElementById('journal-panel').open), true, '점수 없이는 창을 닫지 않는다');
    assert.equal(boardPosts, 0, '점수 없이는 저장 요청을 보내지 않는다');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('name')), 'score', '점수 줄로 초점을 옮긴다');
    // 서버도 같은 안내 말로 400이다.
    const noScore = await handle({method: 'POST', path: '/api/board', headers: {'account': 'fake-journal-1960', 'content-type': 'application/json'}, body: JSON.stringify({title: '점수 없는 일지', body: '내용'})});
    assert.equal(noScore.status, 400);
    assert.equal(noScore.body.error.code, 'score_required');
    assert.equal(noScore.body.error.message, '다시 올 점수를 골라 주세요.');
    assert.equal(boardPosts, 0, '서버가 거절할 요청은 화면에서 먼저 막는다(직접 호출은 요청 수에 넣지 않는다)');
    // 점수를 넣으면 저장되고, 다시 열면 그 점수가 보인다.
    await page.locator('#journal-form select[name="score"]').selectOption('4');
    await page.locator('#journal-save').click();
    await page.waitForFunction(() => !document.getElementById('journal-panel').open);
    assert.equal(boardPosts, 1, '점수를 넣으면 저장 요청을 한 번 보낸다');
    assert.equal(feedbackRepo.rows.find(row => row.kind === 'journal')?.body.length, 3000, '가짜 계정의 3,000자가 실제 메모리 저장소에 저장된다');
    assert.equal(feedbackRepo.rows.find(row => row.kind === 'journal')?.score, 4, '고른 점수가 저장된다');

    await page.evaluate(() => window.__board.openJournal());
    await page.waitForFunction(() => document.getElementById('journal-form').querySelector('[name="body"]').value.length === 3000);
    assert.equal((await page.locator('#journal-count').textContent()).trim(), '3000/8000자', '기존 일지 불러와도 카운터를 맞춘다');
    assert.equal(await page.locator('#journal-form select[name="score"]').inputValue(), '4', '다시 열면 고른 점수가 그대로 있다');

    await journalBody.fill('');
    await journalBody.focus();
    await page.keyboard.insertText('나'.repeat(8001));
    assert.equal((await journalBody.inputValue()).length, 8000, '붙여넣기도 8,001자째부터 막는다');
    assert.equal((await page.locator('#journal-count').textContent()).trim(), '8000/8000자');

    await page.evaluate(() => {
      const field = document.querySelector('#journal-form textarea[name="body"]');
      field.value = '다'.repeat(8001);
      field.dispatchEvent(new Event('input', {bubbles: true}));
    });
    await page.locator('#journal-save').click();
    assert.match(await page.locator('#journal-error').textContent(), /8000자/);
    assert.equal(feedbackRepo.rows.find(row => row.kind === 'journal')?.body.length, 3000, '초과 글은 서버에 재제출하지 않는다');
    assert.equal(boardPosts, 1, '초과 글도 저장 요청을 보내지 않는다');

    assert.equal(await page.locator('#feedback-body').getAttribute('maxlength'), '2000', '의견 상한은 변함없다');
    await page.evaluate(() => {
      document.getElementById('journal-panel').close();
      document.getElementById('feedback-panel').showModal();
    });
    const feedbackBody = page.locator('#feedback-body');
    await feedbackBody.focus();
    await page.keyboard.insertText('라'.repeat(2001));
    assert.equal((await feedbackBody.inputValue()).length, 2000, '의견 2,001자째는 차단한다');
  } finally {
    await closeAll(
      () => browser ? browser.close() : Promise.resolve(),
      () => closeServer(server)
    );
  }
});
