// 배포가 바뀌는 순간 열려 있는 화면(#1907): 옛 판 화면을 열어 둔 채 새 판으로 바뀌는 상황을 시험 서버가 만든다.
// dist 한 벌로 '옛 판'과 '새 판'을 만든다 — 새 판은 /assets 파일 이름에 -n2를 붙여(모든 문서·모듈 안의 이름도 함께) 내보내고,
// build-revision.json은 다른 판 번호를 준다. 옛 판 파일은 404(지워짐) 또는 200(캐시에 남음)으로 고를 수 있다.
// 가장 중요한 것은 손님이 적던 내용을 잃지 않는 것이다 — 다시 불러와야 하면 먼저 기기에 담고, 다시 연 뒤 되살리는지 본다.
// LT_DEPLOY_1907_REQUIRE=1 일 때 실행(CI 화면 잡 — 건너뜀=실패).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTree } from '../public/v41/domain.mjs';
import { listenOnSafePort } from './helpers/safe-port.mjs';
import { DEPLOY_TEXT } from '../public/v41/shell/deploy-switch.mjs';

const REQUIRE = process.env.LT_DEPLOY_1907_REQUIRE === '1';
const DIST = fileURLToPath(new URL('../dist', import.meta.url));
let chromium = null, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 배포 전환 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 배포 전환 화면 시험을 건너뜀'; }
if (!skip && !existsSync(join(DIST, 'v41', 'build-revision.json'))) skip = '빌드 결과가 없어 배포 전환 화면 시험을 건너뜀';
const opt = { skip: REQUIRE ? false : skip, timeout: 180000 };

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const PREFS = { titleDisplay: 'both', displayName: '', accentColor: '', dateStyle: 'dot', startPlace: 'resume', shareView: 'book', shareDiscover: false, treeChipOrder: [], bookDisplay: 'book', shelfView: 'shelf', shelfOpenMode: 'preview', homeMoment: { mode: 'last', treeId: '', momentId: '' } };
const TREE = createTree({ subject: '시험', title: '시험 트리', note: '기록', emotion: '설렘', date: '2026-12-03', url: '' }, '2026-12-03T00:00:00.000Z');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// ---------------------------------------------------------------- 배포 전환 시험 서버
async function deployServer() {
  const assets = new Set(await readdir(join(DIST, 'assets')));
  const oldSha = JSON.parse(await readFile(join(DIST, 'v41', 'build-revision.json'), 'utf8')).sha;
  const newSha = (oldSha === 'f'.repeat(40) ? 'e' : 'f').repeat(40);
  const ctl = { phase: 'old', oldAssets: 404, breakDocs: 0, log: [], putMode: 'ok', revision: 1, state: { version: 1, trees: [TREE], prefs: PREFS } };
  const renamed = name => name.replace(/(\.(?:js|css))$/, '-n2$1');
  // 새 판: 문서·모듈 안의 해시 파일 이름과 판 번호를 함께 바꾼다(모듈끼리 부르는 이름도 같이 바뀐다).
  const rewrite = text => text.replace(/([\w.-]+?\.(?:js|css))(?=["'\x60)\s?#])/g, (match, name) => assets.has(name) ? renamed(name) : match).split(oldSha).join(newSha);
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url || '/', 'http://x').pathname);
    ctl.log.push(ctl.phase + ' ' + req.method + ' ' + path);
    const json = (code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };
    if (path === '/api/workspace' && req.method === 'GET') return json(200, { revision: ctl.revision, state: ctl.state, subject: 'usr_1907', writeSubjectBound: true, savedAt: '2026-12-03T00:00:00.000Z' });
    if (path === '/api/workspace' && (req.method === 'PUT' || req.method === 'PATCH')) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      let body = {};
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch {}
      if (req.method === 'PATCH') return json(405, { error: { code: 'method_not_allowed', message: '전체 저장으로 보내 주세요.' } });
      if (ctl.putMode === '500') return json(500, { error: { code: 'server', message: '서버가 잠시 멈췄어요.' } });
      if (body.expectedRevision !== ctl.revision) return json(409, { error: { code: 'revision_conflict', currentRevision: ctl.revision, message: '다른 곳에서 먼저 저장했어요.' } });
      ctl.state = body.state; ctl.revision += 1;
      return json(200, { revision: ctl.revision, savedAt: '2026-12-03T00:00:00.000Z' });
    }
    if (path.startsWith('/api/') || path.startsWith('/auth/')) return json(200, { ok: true, items: [] });
    if (path === '/v41/build-revision.json') return json(200, { sha: ctl.phase === 'new' ? newSha : oldSha });
    let file = path === '/v41/' || path === '/v41' ? '/v41/index.html' : path, transform = false, mark = false;
    if (file === '/v41/index.html' && ctl.phase === 'old' && ctl.breakDocs > 0) {
      // #1535와 같은 '옛 문서와 없는 진입 파일': 첫 문서만 지워진 셸 파일을 가리킨다.
      ctl.breakDocs -= 1;
      const text = (await readFile(join(DIST, file), 'utf8')).replace(/\/assets\/v41shell-[\w-]+\.js/g, '/assets/v41shell-gone.js');
      res.writeHead(200, { 'content-type': MIME['.html'] });
      return res.end(text);
    }
    if (path.startsWith('/assets/') && ctl.phase === 'new') {
      const name = path.slice('/assets/'.length), original = name.replace(/-n2(\.(?:js|css))$/, '$1');
      if (original !== name && assets.has(original)) { file = '/assets/' + original; transform = true; }
      else if (assets.has(name) && ctl.oldAssets === 404) { res.writeHead(404); return res.end('gone'); }
    }
    if (ctl.phase === 'new' && file.endsWith('.html')) { transform = true; mark = file.startsWith('/v41/views/'); }
    try {
      let data = await readFile(join(DIST, file));
      const type = MIME[extname(file)] || 'application/octet-stream';
      if (transform && /html|javascript|css/.test(type)) {
        let text = rewrite(data.toString('utf8'));
        // 새 판 안쪽 화면 표식: 옛 셸에 새 안쪽 화면이 붙었는지(섞임) 가려낸다.
        if (mark) text = text.replace('<head>', '<head><meta name="lt-test-phase" content="new">');
        data = Buffer.from(text);
      }
      res.writeHead(200, { 'content-type': type });
      return res.end(data);
    } catch { res.writeHead(404); return res.end('none'); }
  });
  const port = await listenOnSafePort(server, '127.0.0.1', { port: Number(process.env.LT_TEST_PORT) || 0 });
  return { ctl, base: 'http://127.0.0.1:' + port, close: () => new Promise(resolve => server.close(resolve)) };
}

// ---------------------------------------------------------------- 화면 도우미
async function open(browser, h, hash = '#my/home', viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ locale: 'ko-KR', viewport });
  const page = await context.newPage();
  const dialogs = [], errors = [];
  page.on('dialog', dialog => { dialogs.push(dialog.type()); dialog.accept().catch(() => {}); });
  page.on('pageerror', error => errors.push(String(error?.message || error)));
  // 판 번호는 문서를 받고 1분이 지나야 묻는다 — 시계를 앞당겨 '오래 열어 둔 화면'을 만든다.
  await page.clock.install();
  await page.goto(h.base + '/v41/?account=1' + hash, { waitUntil: 'load' });
  return { context, page, dialogs, errors };
}
const homeReady = page => page.frameLocator('#view').locator('.center .actions').waitFor({ state: 'visible', timeout: 20000 });
const signedIn = page => page.waitForFunction(() => { const a = document.getElementById('account-avatar'); return !!a && !a.hidden; }, null, { timeout: 20000 });
const view = page => page.evaluate(() => {
  let doc = null;
  try { doc = document.getElementById('view').contentDocument; } catch {}
  return {
    old: window.__lt1907 === 1,
    shell: [...document.querySelectorAll('script[src*="/assets/v41shell-"]')].map(s => s.src.split('/').pop()),
    url: doc?.URL || '', phase: doc?.querySelector('meta[name="lt-test-phase"]')?.content || 'old', hash: location.hash
  };
});
const markOld = page => page.evaluate(() => { window.__lt1907 = 1; });
const goTo = (page, hash) => page.evaluate(next => { location.hash = next; }, hash);
// 시계를 바꿔 두면 performance도 가짜라 문서 종류(reload)를 읽지 못한다 — 서버가 받은 문서 요청과 옛 문서 표식으로 본다.
const documents = h => h.ctl.log.filter(line => line.endsWith(' GET /v41/')).length;
async function reloaded(page, h, count) {
  for (let i = 0; i < 400 && documents(h) < count; i += 1) await wait(50);
  assert.ok(documents(h) >= count, '문서를 다시 받았다: ' + documents(h));
  await page.waitForFunction(() => window.__lt1907 !== 1 && document.readyState === 'complete', null, { timeout: 20000 });
}
const frameIs = (page, file) => page.waitForFunction(name => { try { const d = document.getElementById('view').contentDocument; return d.URL.includes(name) && d.readyState === 'complete'; } catch { return false; } }, file, { timeout: 20000 });
async function openWrite(page) {
  await page.click('#write-menu');
  await page.waitForFunction(() => document.getElementById('write-panel')?.open, null, { timeout: 5000 });
  await page.click('#write-tab-detailed');
  await page.fill('#moment-form [name=title]', '배포 중에 쓰던 제목');
  await page.fill('#moment-form [name=note]', '사라지면 안 되는 마음');
}
const writeView = page => page.evaluate(() => {
  const note = document.getElementById('moment-draft-restored');
  const strip = document.querySelector('#write-panel .lt-deploy-note');
  return {
    open: !!document.getElementById('write-panel')?.open,
    title: document.querySelector('#moment-form [name=title]')?.value || '',
    note: document.querySelector('#moment-form [name=note]')?.value || '',
    restored: note && !note.hidden ? note.textContent : '',
    prompt: !!document.getElementById('moment-draft-prompt') && !document.getElementById('moment-draft-prompt').hidden,
    strip: strip && !strip.hidden ? strip.querySelector('p')?.textContent || '' : '',
    stripButtons: strip ? [...strip.querySelectorAll('button')].map(b => b.textContent.trim()) : []
  };
});
async function session(fn, options = {}) {
  const h = await deployServer();
  Object.assign(h.ctl, options);
  const browser = await chromium.launch({ headless: true });
  try { return await fn(browser, h); }
  finally { await browser.close(); await h.close(); }
}

// ---------------------------------------------------------------- 시험
test('#1907 a: 옛 파일이 404여도 이미 연 화면으로 옮기면 옛 셸에 새 안쪽 화면이 남지 않고 새 판으로 다시 열린다', opt, async () => {
  assert.ok(!skip, String(skip));
  await session(async (browser, h) => {
    const t = await open(browser, h);
    try {
      await homeReady(t.page);
      // 책 화면을 한 번 열어 둔다 — 다음에 책으로 옮길 때는 받을 지연 모듈이 없어 404가 나지 않는다.
      await goTo(t.page, '#my/book'); await frameIs(t.page, 'track59-sketchbook');
      await goTo(t.page, '#my/home'); await frameIs(t.page, 'home.html');
      await markOld(t.page);
      h.ctl.phase = 'new'; h.ctl.oldAssets = 404;
      await t.page.clock.fastForward('01:05');
      await goTo(t.page, '#my/book');
      await reloaded(t.page, h, 2);
      await frameIs(t.page, 'track59-sketchbook');
      const v = await view(t.page);
      assert.equal(v.old, false, '옛 셸이 그대로 남지 않는다');
      assert.match(v.shell[0] || '', /-n2\.js$/, '셸이 새 판 파일로 다시 떴다');
      assert.equal(v.phase, 'new');
      assert.match(v.hash, /^#my\/book/, '가려던 화면으로 열린다');
      assert.ok(h.ctl.log.includes('new GET /v41/build-revision.json'), '화면을 옮길 때 판 번호를 물었다');
      assert.deepEqual(t.dialogs, [], '나가기 확인 창이 뜨지 않는다');
    } finally { await t.context.close(); }
  });
});

test('#1907 b: 옛 해시 파일이 캐시에서 200으로 나와도 판 번호로 새 판을 알아채 알리고, 다음 화면 이동은 옛 셸에 새 화면을 붙이지 않는다', opt, async () => {
  assert.ok(!skip, String(skip));
  await session(async (browser, h) => {
    // 휴대폰 폭: 첫 트리 안내 판이 위쪽을 차지하는 화면에서도 새 버전 안내가 가려지지 않아야 한다.
    const t = await open(browser, h, '#my/home', { width: 390, height: 844 });
    try {
      await homeReady(t.page);
      await markOld(t.page);
      h.ctl.phase = 'new'; h.ctl.oldAssets = 200;
      await t.page.clock.fastForward('01:05');
      // 손님이 다른 창에 갔다가 돌아왔다.
      await t.page.evaluate(() => dispatchEvent(new Event('focus')));
      await t.page.waitForFunction(text => !document.getElementById('toast')?.hidden && document.getElementById('toast').textContent.includes(text), DEPLOY_TEXT.stale, { timeout: 10000 });
      const toast = await t.page.evaluate(() => {
        const box = document.getElementById('toast'), r = box.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { text: box.textContent, buttons: [...box.querySelectorAll('button')].map(b => b.textContent.trim()), onTop: !!hit && box.contains(hit), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight };
      });
      assert.ok(toast.text.includes(DEPLOY_TEXT.stale));
      assert.deepEqual(toast.buttons, [DEPLOY_TEXT.reload]);
      assert.ok(toast.onTop, '새 버전 안내가 다른 안내에 가려지지 않는다');
      assert.ok(toast.inside, '새 버전 안내가 화면 안에 있다');
      assert.equal((await view(t.page)).old, true, '보고 있는 화면은 알림만 하고 그대로 둔다');
      const mark = h.ctl.log.length;
      await goTo(t.page, '#my/board');
      await reloaded(t.page, h, 2);
      await frameIs(t.page, 'track58-pinboard');
      const v = await view(t.page);
      assert.match(v.shell[0] || '', /-n2\.js$/);
      assert.equal(v.phase, 'new');
      const after = h.ctl.log.slice(mark);
      const doc = after.indexOf('new GET /v41/'), board = after.findIndex(line => line.includes('/v41/views/track58-pinboard'));
      assert.ok(doc >= 0 && board > doc, '보드 화면은 새 셸이 연다(옛 셸이 먼저 받지 않는다): ' + after.join(' | '));
      assert.deepEqual(t.dialogs, []);
    } finally { await t.context.close(); }
  });
});

test('#1907 c: 첫 화면이 아닌 곳에서 복구해도 표식이 지워져, 같은 세션의 다음 배포에서 다시 한 번 자동으로 새로 고친다', opt, async () => {
  assert.ok(!skip, String(skip));
  await session(async (browser, h) => {
    const t = await open(browser, h, '#my/book');
    try {
      await reloaded(t.page, h, 2);
      await frameIs(t.page, 'track59-sketchbook');
      await t.page.waitForFunction(() => sessionStorage.getItem('lt41.deployRecovery.v1') === null, null, { timeout: 10000 });
      await markOld(t.page);
      // 같은 세션의 다음 배포: 늦게 부른 모듈이 없어졌다.
      await t.page.evaluate(() => { import('/assets/late-gone.js').catch(() => {}); dispatchEvent(new Event('vite:preloadError', { cancelable: true })); });
      await reloaded(t.page, h, 3);
      await frameIs(t.page, 'track59-sketchbook');
      assert.equal(await t.page.locator('#lt-deploy-recovery').count(), 0, '단추보다 자동 새로 고침이 먼저다');
      assert.equal(h.ctl.log.filter(line => line === 'old GET /v41/').length, 3, '처음·복구·다음 배포 복구 세 번만 문서를 받았다');
    } finally { await t.context.close(); }
  }, { breakDocs: 1 });
});

test('#1907 쓰던 글: 새 판 때문에 다시 불러와도 쓰기 창 입력을 기기에 담고, 다시 연 뒤 같은 창에 되살린다', opt, async () => {
  assert.ok(!skip, String(skip));
  await session(async (browser, h) => {
    const t = await open(browser, h);
    try {
      await homeReady(t.page);
      await signedIn(t.page);
      await openWrite(t.page);
      await markOld(t.page);
      h.ctl.phase = 'new'; h.ctl.oldAssets = 404;
      // 쓰는 중에 새 판 때문에 지연 모듈을 받지 못했다.
      await t.page.evaluate(() => dispatchEvent(new Event('vite:preloadError', { cancelable: true })));
      await reloaded(t.page, h, 2);
      await t.page.waitForFunction(() => document.getElementById('write-panel')?.open && !!document.querySelector('#moment-form [name=title]')?.value, null, { timeout: 20000 });
      const w = await writeView(t.page);
      assert.equal(w.title, '배포 중에 쓰던 제목');
      assert.equal(w.note, '사라지면 안 되는 마음');
      assert.equal(w.restored, DEPLOY_TEXT.restored, '되살렸다고 창 안에 알린다');
      assert.equal(w.prompt, false, '다시 묻지 않고 이어 쓴다');
      assert.deepEqual(t.dialogs, [], '나가기 확인 창 없이 다시 불러왔다');
      assert.match((await view(t.page)).shell[0] || '', /-n2\.js$/);
      // 되살린 내용으로 저장까지 이어진다.
      await t.page.click('#moment-form button[type=submit]');
      await t.page.waitForFunction(() => !document.getElementById('write-panel')?.open, null, { timeout: 10000 });
      for (let i = 0; i < 100 && h.ctl.revision === 1; i += 1) await wait(50);
      assert.ok(h.ctl.state.trees[0].moments.some(m => m.title === '배포 중에 쓰던 제목' && m.note === '사라지면 안 되는 마음'), '서버에 저장됐다');
    } finally { await t.context.close(); }
  });
});

test('#1907 서버에 못 보낸 기록: 새 판으로 다시 불러오기 전에 기기에 담고, 다시 연 뒤 이어서 저장한다', opt, async () => {
  assert.ok(!skip, String(skip));
  await session(async (browser, h) => {
    const t = await open(browser, h);
    try {
      await homeReady(t.page);
      await signedIn(t.page);
      h.ctl.putMode = '500';
      await openWrite(t.page);
      await t.page.click('#moment-form button[type=submit]');
      await t.page.waitForFunction(() => /저장 안 됨/.test(document.getElementById('write-menu')?.textContent || ''), null, { timeout: 15000 });
      await markOld(t.page);
      h.ctl.phase = 'new'; h.ctl.oldAssets = 404; h.ctl.putMode = 'ok';
      await t.page.evaluate(() => dispatchEvent(new Event('vite:preloadError', { cancelable: true })));
      await reloaded(t.page, h, 2);
      for (let i = 0; i < 200 && h.ctl.revision === 1; i += 1) await wait(50);
      assert.ok(h.ctl.state.trees[0].moments.some(m => m.title === '배포 중에 쓰던 제목'), '다시 연 뒤 서버에 저장됐다');
      assert.deepEqual(t.dialogs, []);
    } finally { await t.context.close(); }
  });
});

test('#1907 담지 못하면: 기기에 담을 수 없는 입력이 있으면 자동으로 다시 불러오지 않고, 되살린다고 말하지 않는다', opt, async () => {
  assert.ok(!skip, String(skip));
  await session(async (browser, h) => {
    const t = await open(browser, h);
    try {
      // 기기 보관이 가득 찼다(쓰기 창 임시 보관이 실패한다).
      await t.page.evaluate(() => {
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (String(key).startsWith('lt41.momentDraft.')) throw new DOMException('가득 참', 'QuotaExceededError');
          return setItem.call(this, key, value);
        };
      });
      await homeReady(t.page);
      await signedIn(t.page);
      await openWrite(t.page);
      await markOld(t.page);
      h.ctl.phase = 'new'; h.ctl.oldAssets = 404;
      await t.page.evaluate(() => dispatchEvent(new Event('vite:preloadError', { cancelable: true })));
      await t.page.waitForFunction(() => !!document.querySelector('#write-panel .lt-deploy-note p')?.textContent, null, { timeout: 10000 });
      await wait(1500);
      const v = await view(t.page), w = await writeView(t.page);
      assert.equal(v.old, true, '다시 불러오지 않았다');
      assert.equal(w.title, '배포 중에 쓰던 제목', '쓰던 입력이 그대로 있다');
      assert.equal(w.strip, DEPLOY_TEXT.unsaved);
      assert.deepEqual(w.stripButtons, [DEPLOY_TEXT.reload]);
      assert.doesNotMatch(w.strip, /되살|복원/, '담지 못했으면 되살린다고 말하지 않는다');
      assert.equal(await t.page.locator('#lt-deploy-recovery').count(), 0, '쓰던 화면을 가리지 않는다');
    } finally { await t.context.close(); }
  });
});
