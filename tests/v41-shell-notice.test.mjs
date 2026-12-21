import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
// #353 후속: 담기·중복·로그인 필요 안내가 상태 안내보다 먼저 일정 시간 보이는지 가짜 DOM·가짜 시계로 직접 부른다.
// shell.mjs 배선(입구 안내를 hold로 보내는 한 줄)은 글자로 고정한다(#245 전례와 같은 이유).
import { createNotifier, NOTICE_HOLD_MS, NOTICE_HIDE_MS, syncedNoticeText, newlyReachedTrees, DISCOVER_MIN_MOMENTS } from '../public/v41/shell/notice.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

function harness() {
  const els = {};
  for (const id of ['settings-feedback', 'toast', 'account-settings']) els[id] = { textContent: '', hidden: false, open: false };
  let clock = 1000;
  let nextId = 1;
  const timers = [];
  const notifier = createNotifier({
    $: (id) => els[id],
    now: () => clock,
    setTimer: (fn, ms) => { const timer = { id: nextId++, fn, ms, cleared: false }; timers.push(timer); return timer; },
    clearTimer: (timer) => { if (timer) timer.cleared = true; },
  });
  return { els, notifier, timers, advance: (ms) => { clock += ms; } };
}

test('상태 안내: 토스트·설정 상태 줄에 함께 뜨고 숨김 타이머를 다시 건다', () => {
  const h = harness();
  assert.equal(h.notifier.notify('내 기록을 불러왔어요.'), true);
  assert.equal(h.els['toast'].textContent, '내 기록을 불러왔어요.');
  // #453 C2: 설정이 닫혀 있을 때 온 안내는 창 안 줄에 쌓이지 않는다.
  assert.equal(h.els['settings-feedback'].textContent, '', '닫힌 설정 창에는 쓰지 않는다');
  assert.equal(h.els['toast'].hidden, false);
  // 안내 하나에 숨김 타이머 1과 자리 다시 재기 2(600·1400 — 화면이 늦게 편성돼도 알림이 아래 내용을 덮지 않게)가 걸린다.
  assert.equal(h.timers.length, 3);
  assert.equal(h.timers[0].ms, 600);
  assert.equal(h.timers[1].ms, 1400);
  assert.equal(h.timers[2].ms, NOTICE_HIDE_MS);
  // 자리 다시 재기는 토스트를 숨기지 않는다.
  h.timers[0].fn();
  h.timers[1].fn();
  assert.equal(h.els['toast'].hidden, false);

  h.els['account-settings'].open = true;
  assert.equal(h.notifier.notify('설정 창이 열려 있을 때의 안내'), true);
  assert.equal(h.els['settings-feedback'].textContent, '설정 창이 열려 있을 때의 안내');
  assert.equal(h.els['toast'].hidden, true, '설정이 열려 있으면 토스트는 숨는다');
  assert.equal(h.timers[2].cleared, true, '이전 숨김 타이머를 지운다');
  h.timers[3].fn();
  assert.equal(h.els['toast'].hidden, true);
});

test('담기 안내 우선: hold 동안 상태 안내가 와도 덮지 않고, hold가 지나면 다시 보인다(#353 후속)', () => {
  const h = harness();
  h.els['account-settings'].open = true;
  assert.equal(h.notifier.notify('모아둔 순간에 담았어요', { hold: true }), true);
  h.advance(2000);
  assert.equal(h.notifier.notify('서버에 저장됐어요.'), false, 'hold 동안 상태 안내는 미룬다');
  assert.equal(h.els['toast'].textContent, '모아둔 순간에 담았어요');
  assert.equal(h.els['settings-feedback'].textContent, '모아둔 순간에 담았어요');
  h.advance(NOTICE_HOLD_MS - 2000 + 1);
  assert.equal(h.notifier.notify('내 기록을 불러왔어요.'), true, 'hold가 지나면 상태 안내가 보인다');
  assert.equal(h.els['toast'].textContent, '내 기록을 불러왔어요.');
  assert.equal(h.els['settings-feedback'].textContent, '내 기록을 불러왔어요.');
});

test('synced 안내 문구(#549): 기록 0개 새 계정은 첫 순간 안내로, 기록이 있으면 예전 문구', () => {
  assert.equal(syncedNoticeText({ writable: true, previousDirty: false, momentCount: 0 }), '반가워요. 첫 순간을 남겨 보세요.');
  assert.equal(syncedNoticeText({ writable: true, previousDirty: false, momentCount: 1 }), '내 기록을 불러왔어요.');
  assert.equal(syncedNoticeText({ writable: true, previousDirty: false, momentCount: 12 }), '내 기록을 불러왔어요.');
  // #905: 자동 저장 성공 안내('서버에 저장됐어요.')는 거뒀다 — previousDirty 를 넘겨도 저장 안내가 나지 않는다.
  assert.equal(syncedNoticeText({ writable: true, previousDirty: true, momentCount: 0 }), '반가워요. 첫 순간을 남겨 보세요.');
  assert.equal(syncedNoticeText({ writable: false, previousDirty: false, momentCount: 0 }), '기록을 읽었어요. 서버 편집 연결은 아직 준비되지 않았어요.');
});

// '셸은 synced 안내를 notice.mjs의 한 벌에서 가져온다' 소스 글자 시험(3 단정)은 지웠다(이슈 952) —
// 부팅 뒤 실제로 토스트에 안내가 뜨는 결과를 아래 실행 시험이 확인한다(문구는 이 파일의
// syncedNoticeText 함수 시험이 입출력으로 잠근다).

test('중복·로그인 필요 안내도 같은 규칙으로 지켜진다', () => {
  const dup = harness();
  assert.equal(dup.notifier.notify('이미 모아둔 순간에 있는 주소예요.', { hold: true }), true);
  dup.advance(1000);
  assert.equal(dup.notifier.notify('내 기록을 불러왔어요.'), false);
  assert.equal(dup.els['toast'].textContent, '이미 모아둔 순간에 있는 주소예요.');

  const retry = harness();
  retry.els['account-settings'].open = true;
  assert.equal(retry.notifier.notify('로그인한 뒤 다시 공유해 주세요.', { hold: true }), true);
  retry.advance(1000);
  assert.equal(retry.notifier.notify('로그인이 필요해요.'), false, '재시도 안내가 상태 안내에 덮이지 않는다');
  assert.equal(retry.els['settings-feedback'].textContent, '로그인한 뒤 다시 공유해 주세요.');
});

// '셸이 입구 안내를 hold로 보낸다' 소스 글자 시험(3 단정)은 지웠다(이슈 952) — hold 규칙 자체
// (hold 동안 상태 안내가 덮지 않는다)는 위 createNotifier 실행 시험들이 입출력으로 확인하고,
// 셸 연결 글자는 #245 전례의 문자열 고정으로는 사고를 막지 못했다(#477 같은 사례).

// 2026-11-15 보고(게스트 책·자동 공개 안내) — 판정·문구·단추·셸 배선.
test('자동 공개 판정: 순간 최소 수에 처음 도달한 트리만 새로 공개다', () => {
  assert.deepEqual(newlyReachedTrees({ t1: 1, t2: 2 }, { t1: 2, t2: 3 }), [{ treeId: 't1', momentCount: 2 }], '기준 미만 → 기준 이상 전이만 대상');
  assert.deepEqual(newlyReachedTrees({ t1: 2 }, { t1: 3 }), [], '이미 최소 수 이상이었던 트리는 새로 공개가 아니다');
  assert.deepEqual(newlyReachedTrees(null, { t1: 2 }), [{ treeId: 't1', momentCount: 2 }], '기기 첫 관측(before 없음)은 prev=0 — 기준 이상이면 대상');
  assert.deepEqual(newlyReachedTrees({}, { t1: 1 }), [], '기준 미만은 대상이 아니다');
  assert.deepEqual(newlyReachedTrees({}, { t1: 2, t2: 3 }).map((row) => row.treeId), ['t1', 't2'], '여러 트리는 전부 돌려준다 — 셸이 하나씩 안내한다');
  assert.equal(DISCOVER_MIN_MOMENTS, 2, '둘러보기 소개 기준(#538 SQL moment_count>=최소 순간 수)과 같다');
});


test('hold+단추 안내: hold 동안 상태 안내가 덮지 않고, 단추 없는 안내는 기존 길을 탄다', () => {
  const h = harness();
  const holdText = '둘러보기에 소개했어요. 공유 판에서 언제든 끌 수 있어요.';
  assert.equal(h.notifier.notify(holdText, { hold: true, action: { label: '끄기', run: () => {} } }), true);
  assert.equal(h.els['toast'].textContent, holdText, '가짜 DOM(replaceChildren 없음)에서는 문장만 — 진짜 단추 모양은 화면 검사가 잡는다');
  h.advance(1000);
  assert.equal(h.notifier.notify('서버에 저장됐어요.'), false, 'hold 동안 상태 안내가 덮지 않는다');
  h.advance(NOTICE_HOLD_MS + 1);
  assert.equal(h.notifier.notify('내 기록을 불러왔어요.'), true, 'hold가 지나면 상태 안내가 보인다');
  // 단추가 없는 안내는 기존과 같다(가짜 DOM에서도).
  const h2 = harness();
  h2.notifier.notify('서버에 저장됐어요.');
  assert.equal(h2.els['toast'].textContent, '서버에 저장됐어요.');
});

// '셸 배선: 질문 창 트리거·discoverAsked 기억' 소스 글자 시험(9 단정)은 지웠다(이슈 952) —
// 자동 공개 판정은 위 newlyReachedTrees 함수 시험이, 소개 스위치의 discover PUT 저장은
// tests/v41-share-steps.test.mjs가, 질문 창 흐름은 둘러보기 화면 시험이 확인한다.

/* ── 이슈 952: 지운 소스 글자 시험의 대체 실행 시험 ──
   부팅(예시 → 실제 기록 교대)이 끝나면 셸이 notice.mjs 한 벌의 synced 안내를 토스트에 띄운다.
   글자 배선 대신 실제로 뜬 안내를 확인한다(문구 값 자체는 위 syncedNoticeText 함수 시험이 잠근다).
   LT_SHELL_952_REQUIRE=1 일 때 실행(CI 화면 잡 — 건너뜀=실패). */
const REQUIRE952N = process.env.LT_SHELL_952_REQUIRE === '1';
let chromium952n = null;
let skip952n = false;
try {
  ({ chromium: chromium952n } = await import('playwright'));
  if (!existsSync(chromium952n.executablePath())) skip952n = 'Playwright chromium이 설치되어 있지 않아 실행 시험을 건너뜀';
} catch {
  skip952n = 'playwright 패키지가 없어 실행 시험을 건너뜀';
}
if (REQUIRE952N && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip952n = '빌드 결과가 없어 실행 시험을 건너뜀';

function tree952(n, momentCount = 1) {
  let t = createTree({ subject: '시험' + n, title: '시험 트리 ' + n, note: '', emotion: '설렘', date: '2026-11-18', url: '' }, '2026-11-18T00:00:00Z');
  for (let i = 1; i < momentCount; i += 1) t = addMoment(t, { title: '순간 ' + i, note: '', emotion: '설렘', date: '2026-11-18', url: '' }, t.moments[0].id, '2026-11-18T00:0' + i + ':00Z');
  return t;
}

// #1320: '불러왔어요' 안내는 없애고, 기록 0개 새 계정의 첫 순간 안내만 남긴다.
test('952 실행: 부팅 뒤 첫 순간 안내는 기록 0개 계정에만 뜬다', { skip: skip952n || undefined }, async () => {
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952n.launch();
  try {
    for (const [trees, expected] of [
      [[tree952(1)], null],
      [[], '반가워요. 첫 순간을 남겨 보세요.']
    ]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
      await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctx.route('**/api/workspace*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) }));
      await ctx.addInitScript(() => {
        window.__noticeTrace = [];
        let previous = '';
        new MutationObserver(() => {
          const snapshot = ['tree-tips', 'updates-card', 'toast'].map(id => {
            const el = document.getElementById(id);
            return [id, el?.hidden, id === 'toast' ? el?.textContent : ''];
          });
          const key = JSON.stringify(snapshot);
          if (key !== previous) { previous = key; window.__noticeTrace.push([Math.round(performance.now()), snapshot]); }
        }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
      });
      const page = await ctx.newPage();
      try {
        await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
        // #1103: 안내는 차례로 온다 — 첫 트리 판·새 소식 띠를 닫으면 정보 안내가 그 자리에 뜬다.
        // 첫 트리 판·새 소식 띠는 부팅 뒤 늦게 나타날 수 있다. 한 번만 보고 지나가면, 늦게 뜬 판이 줄을 잡아
        // 정보 안내가 5초 대기 규칙(#1103)으로 건너뛰어져 시험이 흔들렸다. 그래서 끝까지 지켜보며 나타나는 대로 닫는다.
        // 판정은 그대로다: 20초 안에 기대한 문구의 토스트가 떠야 한다.
        const deadline = Date.now() + (expected ? 20000 : 4000);
        let seen = false;
        while (Date.now() < deadline) {
          const state = await page.evaluate((want) => {
            const tips = document.getElementById('tree-tips'), card = document.getElementById('updates-card'), toast = document.getElementById('toast');
            const shown = !!toast && !toast.hidden && toast.textContent;
            return { tips: !!tips && !tips.hidden, card: !!card && !card.hidden, done: want ? shown === want : false };
          }, expected);
          if (state.done) { seen = true; break; }
          if (state.tips) await page.click('#tree-tips-close').catch(() => {});
          else if (state.card) await page.click('#updates-dismiss').catch(() => {});
          await page.waitForTimeout(100);
        }
        if (expected) assert.ok(seen, `20초 안에 '${expected}' 안내가 토스트에 떠야 한다`);
        else {
          const trace = await page.evaluate(() => window.__noticeTrace);
          assert.equal(trace.some(row => row[1][2] && row[1][2].includes('불러왔어요')), false, '기록이 있으면 불러왔어요 안내가 없다');
        }
      } catch (error) {
        console.log('안내 변화', trees.length, JSON.stringify(await page.evaluate(() => window.__noticeTrace)));
        throw error;
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});

test('#952: 늦은 새 소식·회원 응답에서도 부팅 완료 안내는 한 번만 뜬다', { skip: REQUIRE952N ? false : skip952n || undefined, timeout: 180000 }, async () => {
  if (skip952n) assert.fail(skip952n);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952n.launch();
  try {
    for (const scenario of [
      { name: '기록 있음', trees: [tree952(1)], status: 200, delay: 0, cpu: 1 },
      { name: '기록 없음', trees: [], status: 200, delay: 0, cpu: 1 },
      { name: '응답 지연', trees: [], status: 200, delay: 600, cpu: 1 },
      { name: '느린 기기', trees: [tree952(1)], status: 200, delay: 600, cpu: 4 },
      { name: '인증 실패', trees: [], status: 401, delay: 600, cpu: 4 },
      { name: '조회 실패', trees: [], status: 503, delay: 600, cpu: 4 }
    ]) {
      const { name, trees, status, delay, cpu } = scenario;
      const expected = trees.length ? null : '반가워요. 첫 순간을 남겨 보세요.';
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      try {
        // #2174: 손님 첫 방문에는 새 소식 카드가 뜨지 않는다(첫 방문 안내가 대신 뜬다). 아래 시험은 카드를 기대하므로
        // 로그인하지 않은 손님(401·503)은 이미 와 본 손님으로 시작한다. 기대 문구·판정은 그대로다.
        await ctx.addInitScript((returning) => {
          localStorage.setItem('lt41.theme', 'night');
          if (returning) localStorage.setItem('lt41.homeFirstGuide.261213', '1');
          window.__bootNotices = [];
          let visible = '';
          new MutationObserver(() => {
            const t = document.getElementById('toast');
            const next = t && !t.hidden ? t.textContent : '';
            if (next && next !== visible) window.__bootNotices.push(next);
            visible = next;
          }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
        }, status !== 200);
        await ctx.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/workspace*', async route => {
          if (delay) await new Promise(resolve => setTimeout(resolve, delay));
          await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(status === 200
            ? { revision: 1, state: { version: 1, trees }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }
            : { ok: false, code: status === 401 ? 'unauthenticated' : 'unavailable' }) });
        });
        // 기록이 먼저 도착하고 새 소식이 나중에 줄에 들어오는 순서를 고정한다.
        await ctx.route('**/v41/updates.json', async route => {
          await new Promise(resolve => setTimeout(resolve, 900));
          await route.continue();
        });
        const page = await ctx.newPage();
        if (cpu !== 1) {
          const cdp = await ctx.newCDPSession(page);
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
        }
        await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
        // 새 소식·첫 트리 안내를 각각 한 번만 닫는다. 완료 안내를 다시 요청하지 않는다.
        for (const id of ['tree-tips', 'updates-card']) {
          if (id === 'tree-tips' && !trees.length) continue;
          await page.waitForFunction(id => !document.getElementById(id)?.hidden, id, { timeout: 10000 });
          await page.click(id === 'tree-tips' ? '#tree-tips-close' : '#updates-dismiss');
        }
        if (status === 200 && expected) {
          await page.waitForFunction(want => {
            const t = document.getElementById('toast');
            return !!t && !t.hidden && t.textContent === want;
          }, expected, { timeout: 20000 });
          // 같은 안내가 다시 나타나지 않으며 기존 표시 시간이 지나면 사라진다.
          await page.waitForFunction(() => document.getElementById('toast').hidden, null, { timeout: 10000 });
        } else if (status === 200) {
          await page.waitForTimeout(2000);
          assert.equal(await page.evaluate(() => {
            const t = document.getElementById('toast');
            return !!t && !t.hidden && t.textContent.includes('불러왔어요');
          }), false, name + ': 기록이 있으면 완료 안내가 없다');
        } else {
          await page.waitForFunction(() => document.body.dataset.member === 'out' && document.getElementById('account-avatar').hidden, null, { timeout: 10000 });
          // #1942(#1940 남은 것): 읽기 실패는 첫 화면의 실패 카드 하나로 알린다 — 알림 줄에 같은 말을 또 띄우지 않는다(기대값 바꿈: 예전에는 알림 줄을 기대했다).
          if (status === 503) {
            await page.waitForFunction(() => { const f = document.querySelector('#view')?.contentDocument?.querySelector('#orbit')?.shadowRoot?.querySelector('.lt-home-failed'); return !!f && !f.hidden && /불러오지 못했어요/.test(f.textContent); }, null, { timeout: 20000 });
            await page.waitForTimeout(1500);
            assert.equal(await page.evaluate(() => window.__bootNotices.some(t => /확인하지 못했어요|불러오지 못했어요/.test(t))), false, name + ': 실패 카드와 같은 말을 알림 줄에 또 띄우지 않는다 ' + JSON.stringify(await page.evaluate(() => window.__bootNotices)));
          }
        }
        const notices = await page.evaluate(() => window.__bootNotices);
        const count = notices.filter(text => ['내 기록을 불러왔어요.', '반가워요. 첫 순간을 남겨 보세요.'].includes(text)).length;
        assert.equal(count, status === 200 && !trees.length ? 1 : 0, name + ': ' + JSON.stringify(notices));
        console.log(name, '완료 안내', count, '회');
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});

// #2174: 처음 온 손님에게는 새 소식 카드 대신 첫 방문 안내가 뜨고, 안내를 닫고 다시 오면 카드가 뜬다.
test('#2174 손님 첫 방문: 카드 없이 안내, 닫고 다시 오면 카드', { skip: REQUIRE952N ? false : skip952n || undefined, timeout: 180000 }, async () => {
  if (skip952n) assert.fail(skip952n);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952n.launch();
  try {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    try {
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
      await ctx.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctx.route('**/api/workspace*', route => route.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false,"code":"unauthenticated"}' }));
      const page = await ctx.newPage();
      const updated = page.waitForResponse(r => r.url().includes('/v41/updates.json'), { timeout: 20000 });
      await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
      await updated;
      const guide = page.frameLocator('#view').locator('#lt-first-home-guide');
      await guide.waitFor({ state: 'visible', timeout: 20000 });
      // 새 소식 응답을 받은 뒤에도 카드는 뜨지 않는다(첫 방문 손님).
      await page.waitForTimeout(1500);
      assert.equal(await page.locator('#updates-card').isVisible(), false, '첫 방문 손님에게는 새 소식 카드가 없다');
      // #2624: 닫기 전에는 새로 고침해도 안내가 남고 기록도 남기지 않는다.
      assert.equal(await page.evaluate(() => localStorage.getItem('lt41.homeFirstGuide.261213')), null, '보여주기만으로는 기록하지 않는다');
      const kept = page.waitForResponse(r => r.url().includes('/v41/updates.json'), { timeout: 20000 });
      await page.reload({ waitUntil: 'load' });
      await kept;
      await guide.waitFor({ state: 'visible', timeout: 20000 });
      await page.waitForTimeout(1200);
      assert.equal(await page.locator('#updates-card').isVisible(), false, '새로 고침 뒤에도 첫 방문 손님에게는 새 소식 카드가 없다');
      await guide.locator('button', { hasText: '닫기' }).click();
      assert.equal(await page.evaluate(() => localStorage.getItem('lt41.homeFirstGuide.261213')), '1', '닫기를 눌렀을 때만 기록한다');
      // 안내를 닫고 다시 오면 같은 손님에게 새 소식 카드가 뜬다.
      const again = page.waitForResponse(r => r.url().includes('/v41/updates.json'), { timeout: 20000 });
      await page.reload({ waitUntil: 'load' });
      await again;
      await page.waitForFunction(() => { const c = document.getElementById('updates-card'); return !!c && !c.hidden; }, null, { timeout: 15000 });
      assert.equal(await page.frameLocator('#view').locator('#lt-first-home-guide').count(), 0, '닫은 안내는 다시 뜨지 않는다');
    } finally { await ctx.close(); }
  } finally { await browser.close(); server.close(); }
});

// #2624: 로그인 회원은 트리가 없을 때만 안내가 보이고(닫기 전까지), 트리가 있으면 숨는다.
test('#2624 로그인: 트리 없으면 안내가 닫기 전까지 보이고 트리 있으면 숨는다', { skip: REQUIRE952N ? false : skip952n || undefined, timeout: 180000 }, async () => {
  if (skip952n) assert.fail(skip952n);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952n.launch();
  try {
    for (const trees of [[], [tree952(1)]]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
        await ctx.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/workspace*', route => route.fulfill({
          status: 200, contentType: 'application/json',
          body: JSON.stringify({ revision: 1, state: { version: 1, trees }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' })
        }));
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
        await page.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: 20000 });
        const guide = page.frameLocator('#view').locator('#lt-first-home-guide');
        if (!trees.length) {
          await guide.waitFor({ state: 'visible', timeout: 20000 });
          assert.equal(await page.evaluate(() => localStorage.getItem('lt41.homeFirstGuide.261213')), null, '트리 없는 회원 안내도 보여주기만으로는 기록하지 않는다');
          await page.reload({ waitUntil: 'load' });
          await page.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: 20000 });
          await guide.waitFor({ state: 'visible', timeout: 20000 });
          await guide.locator('button', { hasText: '닫기' }).click();
          assert.equal(await page.evaluate(() => localStorage.getItem('lt41.homeFirstGuide.261213')), '1', '닫기를 눌렀을 때만 기록한다');
          await page.reload({ waitUntil: 'load' });
          await page.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: 20000 });
          assert.equal(await guide.count(), 0, '닫은 뒤 새로 고침해도 다시 뜨지 않는다');
        } else {
          await page.waitForFunction(() => window.LT41?.trees?.length > 0, null, { timeout: 20000 });
          await page.waitForTimeout(2000);
          assert.equal(await guide.count(), 0, '트리가 있는 회원에게는 안내가 숨는다');
          assert.equal(await page.evaluate(() => localStorage.getItem('lt41.homeFirstGuide.261213')), null, '트리가 있는 회원에게는 안내 열쇠도 적지 않는다');
        }
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});

test('#1076: 같은 열쇠 안내는 한 번만, 다른 안내는 그 뒤에도 보인다', () => {
  const h = harness();
  assert.equal(h.notifier.notifyOnce('내 기록을 불러왔어요.', 'synced'), true);
  assert.equal(h.notifier.notifyOnce('내 기록을 불러왔어요.', 'synced'), false, '화면 이동으로 다시 온 같은 안내는 무시');
  assert.equal(h.els['toast'].textContent, '내 기록을 불러왔어요.');
  assert.equal(h.notifier.onceShown(), 1);
  assert.equal(h.notifier.notifyOnce('다른 안내', 'other'), true, '다른 열쇠는 그대로 보인다');
  assert.equal(h.notifier.onceShown(), 2);
  const held = harness();
  held.els['account-settings'].open = true;
  assert.equal(held.notifier.notifyOnce('내 기록을 불러왔어요.', 'synced'), true);
  // 창이 열려 있으면 토스트는 숨지만 안내 자체는 한 번으로 센다(다시 뜨지 않는다).
  assert.equal(held.notifier.notifyOnce('내 기록을 불러왔어요.', 'synced'), false);
});

/* #1076 화면: 첫 진입에서만 synced 안내가 뜨고, 책→지도→첫 화면 이동에서는 0번. 계정 메뉴를 열면 바로 숨는다.
   CI 셸 화면 잡(LT_SHELL_952_REQUIRE=1)에서 돈다 — 건너뜀=실패. */
// #1320: '불러왔어요'는 없애고 기록 0개 새 계정의 첫 순간 안내만 첫 진입에 한 번 뜬다.
test('1076 실행: 첫 순간 안내는 첫 진입 1번, 화면 이동 0번, 계정 메뉴를 열면 숨는다', { skip: REQUIRE952N ? false : skip952n || undefined, timeout: 180000 }, async () => {
  if (skip952n) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip952n}`);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952n.launch();
  try {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => {
      try { localStorage.setItem('lt41.theme', 'garden'); } catch {}
      window.__toastShows = 0;
      let wasVisible = false;
      setInterval(() => {
        const t = document.getElementById('toast');
        const visible = !!t && !t.hidden && t.textContent.includes('반가워요');
        if (visible && !wasVisible) window.__toastShows += 1;
        wasVisible = visible;
      }, 20);
    });
    await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx.route('**/api/workspace*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) }));
    const page = await ctx.newPage();
    try {
      await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
      // 952 실행 시험과 같은 까닭: 첫 트리 판·새 소식 띠가 늦게 뜰 수 있어 한 번만 보고 닫으면 흔들린다.
      // 나타나는 대로 닫으며 20초 안에 안내가 정확히 1번 뜨기를 기다린다. 판정(1번)은 그대로다.
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline) {
        const state = await page.evaluate(() => {
          const tips = document.getElementById('tree-tips'), card = document.getElementById('updates-card');
          return { tips: !!tips && !tips.hidden, card: !!card && !card.hidden, shows: window.__toastShows };
        });
        if (state.shows >= 1) break;
        if (state.tips) await page.click('#tree-tips-close').catch(() => {});
        else if (state.card) await page.click('#updates-dismiss').catch(() => {});
        await page.waitForTimeout(100);
      }
      assert.equal(await page.evaluate(() => window.__toastShows), 1, '20초 안에 synced 안내가 정확히 1번 떠야 한다');
      for (const view of ['track59-sketchbook.html', 'track56-network.html']) {
        await page.evaluate((v) => document.querySelector(`button[data-view="${v}"]`)?.click(), view);
        await page.waitForTimeout(700);
        assert.equal(await page.evaluate(() => window.__toastShows), 1, `${view} 이동에서 안내가 다시 뜨지 않는다`);
      }
      await page.click('.brand');
      await page.waitForTimeout(700);
      assert.equal(await page.evaluate(() => window.__toastShows), 1, '첫 화면 복귀에서도 다시 뜨지 않는다');
      await page.click('#account-avatar');
      await page.waitForTimeout(200);
      assert.equal(await page.evaluate(() => document.getElementById('toast').hidden), true, '계정 메뉴를 열면 안내가 바로 사라진다');
    } finally { await ctx.close(); }
  } finally { await browser.close(); server.close(); }
});

// #1320: 열자마자 글자 안내 0개·로그인 글자 0번을 화면에서 직접 본다(CI 화면 잡 — 건너뜀=실패).
const REQUIRE1320 = process.env.LT_SHELL_1320_REQUIRE === '1';
test('1320 실행: 로그인·로그아웃 × 390·1440 × 첫 화면·둘러보기·서재에서 열자마자 글자 안내 0개', { skip: REQUIRE1320 ? false : skip952n || undefined, timeout: 300000 }, async () => {
  if (skip952n) assert.fail(skip952n);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952n.launch();
  try {
    for (const width of [390, 1440]) for (const signed of [true, false]) for (const hash of ['#home', '#explore', '#my/shelf']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 } });
      await ctx.addInitScript(() => {
        window.__toastTexts = [];
        const rec = () => { const t = document.getElementById('toast'); if (t && !t.hidden && t.textContent) window.__toastTexts.push(t.textContent); };
        new MutationObserver(rec).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
      });
      await ctx.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctx.route('**/api/workspace*', route => route.fulfill({ status: signed ? 200 : 401, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree952(1)] }, subject: '검사기계정', writeSubjectBound: true }) }));
      const page = await ctx.newPage();
      try {
        await page.goto(`${base}/v41/${signed ? '?account=1' : ''}${hash}`, { waitUntil: 'load' });
        const firstLogin = await page.evaluate(() => {
          const el = document.querySelector('.app-header #account-entry');
          return !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && (el.innerText || '').includes('로그인');
        });
        if (signed) assert.equal(firstLogin, false, `${width} ${hash}: 로그인 사용자의 첫 칠에 로그인 글자 0`);
        await page.waitForTimeout(3000);
        const texts = await page.evaluate(() => window.__toastTexts);
        assert.equal(texts.filter(text => /불러오고 있어요|불러왔어요/.test(text)).length, 0, `${width} ${hash} signed=${signed}: 글자 안내 0 (${JSON.stringify(texts)})`);
      } finally { await ctx.close(); }
    }
    // 기록 0개 새 계정은 첫 순간 안내가 한 번 남는다.
    {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 } });
      await ctx.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctx.route('**/api/workspace*', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [] }, subject: '검사기계정', writeSubjectBound: true }) }));
      const page = await ctx.newPage();
      try {
        await page.goto(`${base}/v41/?account=1#home`, { waitUntil: 'load' });
        const deadline = Date.now() + 20000;
        let seen = false;
        while (Date.now() < deadline) {
          const state = await page.evaluate(() => {
            const tips = document.getElementById('tree-tips'), card = document.getElementById('updates-card'), t = document.getElementById('toast');
            return { tips: !!tips && !tips.hidden, card: !!card && !card.hidden, done: !!t && !t.hidden && t.textContent.includes('반가워요') };
          });
          if (state.done) { seen = true; break; }
          if (state.card) await page.click('#updates-dismiss').catch(() => {});
          else if (state.tips) await page.click('#tree-tips-close').catch(() => {});
          await page.waitForTimeout(100);
        }
        assert.equal(seen, true, '기록 0개 새 계정은 첫 순간 안내가 한 번 뜬다');
      } finally { await ctx.close(); }
    }
    // #1942(#1940 남은 것): 읽기 실패(503)는 첫 화면 실패 카드 하나로 알린다 — 알림 줄에는 같은 말이 뜨지 않는다(기대값 바꿈).
    {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 } });
      await ctx.addInitScript(() => {
        window.__offlineNotices = [];
        const rec = () => { const t = document.getElementById('toast'); if (t && !t.hidden && t.textContent) window.__offlineNotices.push(t.textContent); };
        new MutationObserver(rec).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
      });
      await ctx.route('**/api/workspace*', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
      const page = await ctx.newPage();
      try {
        await page.goto(`${base}/v41/?account=1#home`, { waitUntil: 'load' });
        await page.waitForFunction(() => { const f = document.querySelector('#view')?.contentDocument?.querySelector('#orbit')?.shadowRoot?.querySelector('.lt-home-failed'); return !!f && !f.hidden && /불러오지 못했어요/.test(f.textContent); }, null, { timeout: 20000 });
        await page.waitForTimeout(1500);
        assert.deepEqual((await page.evaluate(() => window.__offlineNotices || [])).filter(text => /확인하지 못했어요|불러오지 못했어요/.test(text)), [], '실패 카드와 같은 말을 알림 줄에 또 띄우지 않는다');
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});

import { createNoticeQueue } from '../public/v41/shell/notice-queue.mjs';

test('#1103: 세 안내는 한 줄을 차례로 지나가고 동시에 1개만 보인다', () => {
  let clock = 1000;
  const visible = [];
  const q = createNoticeQueue({ now: () => clock });
  const show = id => visible.push(id);
  const hide = id => { const i = visible.indexOf(id); if (i >= 0) visible.splice(i, 1); assert.equal(visible.length <= 1, true); };
  assert.equal(q.request('tips', { show: () => show('tips'), hide: () => hide('tips') }), true);
  assert.equal(q.request('updates', { show: () => show('updates'), hide: () => hide('updates') }), true);
  assert.equal(q.request('toast', { show: () => show('toast'), hide: () => hide('toast'), maxWait: 5000 }), true);
  assert.deepEqual(visible, ['tips'], '먼저 온 안내가 떠 있다');
  assert.equal(q.visibleCount(), 1);
  assert.deepEqual(q.pendingIds().sort(), ['toast', 'updates']);
  q.release('tips');
  assert.deepEqual(visible, ['updates'], '그다음 ②');
  q.release('updates');
  assert.deepEqual(visible, ['toast'], '마지막 ③');
  assert.equal(q.visibleCount(), 1);
});

test('#1103: 정보 안내는 5초 넘게 기다리면 건너뛴다', () => {
  let clock = 1000;
  const visible = [];
  const q = createNoticeQueue({ now: () => clock });
  q.request('tips', { show: () => visible.push('tips'), hide: () => {} });
  q.request('toast', { show: () => visible.push('toast'), hide: () => {}, maxWait: 5000 });
  clock += 5001;
  q.release('tips');
  assert.deepEqual(visible, ['tips'], '5초가 지난 정보 안내는 뜨지 않는다');
  assert.equal(q.visibleCount(), 0);
  assert.equal(q.currentId(), null);
});

test('#1103: 우선순위가 앞서는 안내는 나중에 와도 먼저 뜬다', () => {
  const visible = [];
  const q = createNoticeQueue();
  q.request('updates', { show: () => visible.push('updates'), hide: () => { visible.splice(visible.indexOf('updates'), 1); } });
  q.request('tips', { show: () => visible.push('tips'), hide: () => { visible.splice(visible.indexOf('tips'), 1); } });
  assert.deepEqual(visible, ['tips'], '안내 판이 새 소식 띠를 선점');
  assert.deepEqual(q.pendingIds(), ['updates']);
  q.release('tips');
  assert.deepEqual(visible, ['updates'], '밀린 새 소식 띠가 그다음에 뜬다');
});

test('#1583 첫 순간 안내만 구분하고 다른 안내는 기존처럼 표시한다',()=>{
  const h=harness(),markers=[];
  h.els.toast.toggleAttribute=(name,enabled)=>markers.push({name,enabled});
  assert.equal(h.notifier.notify(syncedNoticeText({writable:true,momentCount:0}),{firstMomentIntro:true}),true);
  assert.ok(markers.some(x=>x.name==='data-lt-first-moment-intro'&&x.enabled===true));
  assert.equal(h.notifier.notify('담았어요.'),true);
  assert.ok(markers.some(x=>x.name==='data-lt-first-moment-intro'&&x.enabled===false));
  assert.equal(h.els.toast.textContent,'담았어요.');
});

// #1940: 상태 화면 한 부품(state-notice.mjs)의 낱말과 되돌리기 띠 길(notice.mjs)을 가짜 DOM으로 직접 부른다.
import { eulReul, failedText, emptyText, buildStateNotice, paintStateActions, STATE_TEXT } from '../public/v41/state-notice.mjs';

function fakeDoc() {
  const make = (tag) => {
    const node = { tag, className: '', dataset: {}, attrs: {}, children: [], textContent: '', hidden: false, listeners: {},
      setAttribute(name, value) { this.attrs[name] = String(value); },
      append(...kids) { this.children.push(...kids); },
      replaceChildren(...kids) { this.children = [...kids]; },
      addEventListener(type, fn) { this.listeners[type] = fn; },
      click() { this.listeners.click?.({ preventDefault() {} }); } };
    return node;
  };
  const doc = { createElement: make };
  return doc;
}

test('#1940 상태 부품 낱말: 받침에 맞게 을/를을 붙이고, 실패 글은 무엇이 안 됐는지 말하며 로그인하라고 하지 않는다', () => {
  assert.equal(eulReul('내 책'), '내 책을');
  assert.equal(eulReul('내 서재'), '내 서재를');
  assert.equal(eulReul('공개 트리'), '공개 트리를');
  assert.equal(failedText('내 소식').title, '내 소식을 불러오지 못했어요');
  assert.doesNotMatch(failedText('내 책').title + failedText('내 책').detail, /로그인/);
  assert.equal(emptyText('공지', '새 공지가 올라오면 여기에 모여요.').title, '공지가 아직 없어요');
  assert.equal(emptyText('책', '').title, '책이 아직 없어요');
  assert.equal(STATE_TEXT.retry, '다시 시도');
});

test('#1940 상태 부품 만들기: 제목·설명·단추가 한 틀로 나오고, 단추를 누르면 부른 쪽 동작이 불린다', () => {
  const doc = fakeDoc();
  let pressed = 0;
  const card = buildStateNotice({ kind: 'failed', title: '내 책을 불러오지 못했어요', detail: '잠시 뒤에 다시 시도해 주세요.', actions: [{ label: '다시 시도', primary: true, onClick: () => { pressed++; } }, { label: '닫기' }], doc });
  assert.equal(card.className, 'lt-state');
  assert.equal(card.dataset.kind, 'failed');
  assert.equal(card.attrs.role, 'status');
  assert.deepEqual(card.children.map((c) => c.className), ['lt-state-title', 'lt-state-detail', 'lt-state-actions']);
  const buttons = card.children[2].children;
  assert.deepEqual(buttons.map((b) => b.textContent), ['다시 시도', '닫기']);
  assert.equal(buttons[0].className, 'primary');
  assert.equal(buttons[0].attrs.type ?? buttons[0].type, 'button');
  buttons[0].click();
  assert.equal(pressed, 1);
  const bare = buildStateNotice({ kind: 'loading', title: '불러오는 중', doc });
  assert.deepEqual(bare.children.map((c) => c.className), ['lt-state-title'], '설명·단추가 없으면 그리지 않는다');
  const host = doc.createElement('div');
  paintStateActions(host, [{ label: '되돌리기', onClick() {} }], doc);
  assert.deepEqual(host.children.map((b) => b.textContent), ['되돌리기']);
});

test('#1940 20번 되돌리기 안내(placement strip)는 위쪽 띠에 글과 단추를 놓고 떠 있는 알림은 쓰지 않으며, 단추를 누르면 띠를 거두고 되돌린다', () => {
  const doc = fakeDoc();
  const els = { toast: { textContent: '', hidden: true }, 'settings-feedback': { textContent: '' }, 'account-settings': { open: false },
    'undo-feedback': Object.assign(doc.createElement('div'), { hidden: true }), 'undo-message': doc.createElement('span'), 'undo-actions': doc.createElement('div') };
  els['undo-actions'].ownerDocument = doc;
  const timers = [];
  const notifier = createNotifier({ $: (id) => els[id], now: () => 1000, setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimer() {} });
  let undone = 0;
  assert.equal(notifier.notify('지웠어요.', { hold: true, action: { label: '되돌리기', placement: 'strip', run: () => { undone++; } } }), true);
  assert.equal(els['undo-feedback'].hidden, false, '띠가 보인다');
  assert.equal(els['undo-message'].textContent, '지웠어요.');
  assert.deepEqual(els['undo-actions'].children.map((b) => b.textContent), ['되돌리기']);
  assert.equal(els.toast.hidden, true, '읽는 글 위에 뜨는 알림은 쓰지 않는다');
  assert.equal(els.toast.textContent, '');
  els['undo-actions'].children[0].click();
  assert.equal(undone, 1, '되돌리기가 불린다');
  assert.equal(els['undo-feedback'].hidden, true, '누르면 띠가 걷힌다');
});

test('#1940 되돌리기 띠 요소가 없는 환경에서는 예전처럼 떠 있는 알림에 단추를 달아 준다', () => {
  const h = harness();
  assert.equal(h.notifier.notify('지웠어요.', { hold: true, action: { label: '되돌리기', placement: 'strip', run() {} } }), true);
  assert.equal(h.els.toast.hidden, false);
  assert.equal(h.els.toast.textContent, '지웠어요.');
});

test('#2372 내 소식 소개 줄 기준 — 1→2에서 새로 닿고 이미 2개 이상이면 아니다', () => {
  assert.deepEqual(newlyReachedTrees({ t1: 0 }, { t1: 0 }), []);
  assert.deepEqual(newlyReachedTrees({ t1: 1 }, { t1: 2 }), [{ treeId: 't1', momentCount: 2 }]);
  assert.deepEqual(newlyReachedTrees({ t1: 2 }, { t1: 3 }), [], '이미 기준 이상이면 새로 공개가 아니다');
  assert.deepEqual(newlyReachedTrees({}, { t1: 1 }), [], '기준 미만은 대상이 아니다');
});
