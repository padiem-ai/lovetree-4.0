// #2368 2단계 화면 시험: 순간 자세히 보기의 '새 무대 찾기' — 단추가 보일 조건, 요청 본문(moment_id·뺄 영상),
// 찾는 중 표시, 결과 카드, 카드의 '순간으로 담기'(지금 담기 흐름, 자동 저장 없음), 실패·한도·꺼짐 안내.
// 가짜 응답만 쓴다(진짜 B14를 부르지 않는다). LT_DETAIL_NEW_STAGE_2368_REQUIRE=1 일 때 실행한다(건너뜀=실패).
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {serve} from './helpers/screen-audit.mjs';
import {openShellState} from './helpers/shell-states.mjs';
import {createTree, addMoment} from '../public/v41/domain.mjs';
import ko from '../public/v41/i18n/ko.mjs';

const REQUIRE = process.env.LT_DETAIL_NEW_STAGE_2368_REQUIRE === '1';
const SKIP = REQUIRE ? false : 'LT_DETAIL_NEW_STAGE_2368_REQUIRE=1 일 때 실행';
let chromium, unavailable = '';
try {
  ({chromium} = await import('playwright'));
  if (!existsSync(chromium.executablePath())) unavailable = 'Playwright Chromium 없음';
} catch { unavailable = 'Playwright Chromium 없음'; }
if (!existsSync(new URL('../dist/v41/home.html', import.meta.url))) unavailable = '화면 빌드 결과 없음';

const T = '2026-11-20T00:00:00.000Z';
const T2 = '2026-11-25T00:00:00.000Z';
const V = id => 'https://www.youtube.com/watch?v=' + id;
const MID_TITLE = '가운데 무대';
function buildTree() {
  let tree = createTree({subject: '노래 트리', title: '기준 무대', note: '시험 메모', emotion: '설렘', date: '2026-11-01', url: V('base1111111')}, T);
  tree.moments[0].keywords = ['노래:봄날'];
  tree = addMoment(tree, {title: MID_TITLE, note: '시험 메모', emotion: '설렘', date: '2026-11-05', url: V('base2222222')}, tree.moments[0].id, T2);
  tree.moments.at(-1).keywords = ['노래:봄날'];
  return {...tree, title: '기준 트리', inbox: false, createdAt: T, updatedAt: T2, moments: tree.moments.map(m => ({...m, links: m.links || []}))};
}
const SAME_SONG = [
  {shareId: 's'.repeat(24), momentId: 'same-moment-1', videoId: 'same0000001', title: '같은 노래 무대 A', thumbnail: 'https://i.ytimg.com/vi/same0000001/mqdefault.jpg', owner: {handle: 'fan_a'}},
  {shareId: 't'.repeat(24), momentId: 'same-moment-2', videoId: 'same0000002', title: '같은 노래 무대 B', thumbnail: 'https://i.ytimg.com/vi/same0000002/mqdefault.jpg', owner: {handle: 'fan_b'}}
];
const FOUND = [
  {url: 'https://www.youtube.com/watch?v=newstage001', videoId: 'newstage001', title: '바깥 무대 하나', channel: '무대 채널', thumbnail: 'https://i.ytimg.com/vi/newstage001/hqdefault.jpg', why: '같은 노래의 다른 무대예요'},
  {url: 'https://www.youtube.com/watch?v=newstage002', videoId: 'newstage002', title: '바깥 무대 둘', channel: '다른 채널', thumbnail: '', why: '앙코르 무대예요'}
];

async function mockRoutes(ctx, {sameSong = SAME_SONG, find = null, status = {ok: true, enabled: true, findEnabled: true}} = {}) {
  await ctx.route('**/api/public/same-song-moments*', route => route.fulfill({json: {items: sameSong}}));
  await ctx.route('**/api/public/fan-picks*', route => route.fulfill({json: {items: []}}));
  await ctx.route('**/api/ai-assist/status', route => route.fulfill({json: status}));
  if (find) await ctx.route('**/api/ai-assist/find', async route => {
    const body = JSON.parse(route.request().postData() || '{}');
    return find(route, body);
  });
}

async function openOwnDetail(page) {
  const frame = page.frameLocator('#view');
  await frame.locator('.recent-card').waitFor({state: 'visible', timeout: 15000});
  await frame.locator('.recent-card', {hasText: MID_TITLE}).first().locator('.recent-meta strong').click();
  await frame.locator('#mediaViewerHome.open').waitFor({state: 'visible', timeout: 15000});
  await frame.locator('#mediaSameSongSectionHome .media-pick-card').first().waitFor({state: 'attached', timeout: 15000});
  await page.waitForTimeout(300);
  return frame;
}

test('#2368 새 무대 찾기: 단추·요청 본문·찾는 중·결과 카드·순간으로 담기(자동 저장 없음)', {skip: SKIP, timeout: 240000}, async () => {
  if (unavailable) assert.fail(unavailable);
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  try {
    for (const [width, height] of [[390, 740], [1440, 900]]) {
      const label = width + '×' + height;
      const tree = buildTree();
      const mid = tree.moments[1];
      const {ctx, page} = await openShellState(browser, base, {kind: 'member', screen: 'home', width, height, theme: 'night', tree, returning: true});
      try {
        const errors = [];
        page.on('pageerror', e => errors.push(String(e).slice(0, 160)));
        const findCalls = [];
        const writes = [];
        page.on('request', req => {
          const u = new URL(req.url());
          if (u.origin !== base) return;
          // 찾기(/api/ai-assist/find)는 기준 시각을 실어 보내려고 POST를 쓰는 읽기 전용 조회다(#2502) — 쓰기에서 뺀다(#2742와 같은 규칙).
          const readOnlyPost = /^\/api\/(?:community\/my-news\/tree-counts|ai-assist\/find)$/.test(u.pathname) || /^\/api\/trees\/[^/]+\/discover$/.test(u.pathname);
          if (req.method() !== 'GET' && !readOnlyPost) writes.push(req.method() + ' ' + u.pathname);
        });
        let releaseFind;
        const gate = new Promise(resolve => { releaseFind = resolve; });
        await mockRoutes(ctx, {find: async (route, body) => {
          findCalls.push(body);
          await gate;
          await route.fulfill({json: {items: FOUND, partial: false, dropped: 0}});
        }});
        const frame = await openOwnDetail(page);
        await frame.locator('#mediaNewStageFindHome').scrollIntoViewIfNeeded();
        await page.waitForTimeout(150);
        const info = await frame.locator('#mediaNewStageSectionHome').evaluate(sec => {
          const button = sec.querySelector('#mediaNewStageFindHome');
          const br = button.getBoundingClientRect();
          const secR = sec.getBoundingClientRect();
          const same = document.getElementById('orbit').shadowRoot.getElementById('mediaSameSongSectionHome').getBoundingClientRect();
          return {hidden: sec.hidden, text: button.textContent.trim(), x: br.x, y: br.y, w: br.width, h: br.height, right: br.right, bottom: br.bottom, secTop: secR.top, sameBottom: same.bottom, scrollW: document.documentElement.scrollWidth, vw: innerWidth, vh: innerHeight};
        });
        assert.equal(info.hidden, false, label + ': 새 무대 찾기 칸이 보인다 ' + JSON.stringify(info));
        assert.equal(info.text, ko['moment.newStageButton']);
        assert.ok(info.w >= 44 && info.h >= 44, label + ': 단추 누름 영역 44px 이상 ' + JSON.stringify(info));
        assert.ok(info.x >= 0 && info.right <= info.vw + 1, label + ': 단추가 화면 가로 안에 있다 ' + JSON.stringify(info));
        assert.ok(info.y >= 0 && info.bottom <= info.vh + 1, label + ': 단추가 화면 세로 안에 있다 ' + JSON.stringify(info));
        assert.ok(info.secTop >= info.sameBottom - 1, label + ': 같은 노래 묶음 아래에 있다 ' + JSON.stringify(info));
        assert.ok(info.scrollW <= info.vw + 1, label + ': 가로 넘침 없음 ' + JSON.stringify(info));
        // 누르면 응답 전까지 '찾는 중…'과 잠근 단추
        await frame.locator('#mediaNewStageFindHome').click();
        await frame.locator('#mediaNewStageStatusHome', {hasText: ko['moment.newStageSearching']}).waitFor({timeout: 8000});
        assert.equal(await frame.locator('#mediaNewStageFindHome').isDisabled(), true, label + ': 찾는 동안 단추를 잠근다');
        releaseFind();
        await frame.locator('#mediaNewStageHome .media-stage-card').first().waitFor({timeout: 15000});
        assert.equal(await frame.locator('#mediaNewStageHome .media-stage-card').count(), 2, label + ': 결과 카드 두 장');
        const cardText = await frame.locator('#mediaNewStageHome .media-stage-card').first().innerText();
        for (const piece of ['바깥 무대 하나', '무대 채널', '같은 노래의 다른 무대예요']) assert.ok(cardText.includes(piece), label + ': 카드에 ' + piece + ' ' + cardText);
        assert.equal(await frame.locator('#mediaNewStageHome .media-stage-add').count(), 2, label + ': 카드마다 순간으로 담기 단추');
        assert.equal((await frame.locator('#mediaNewStageHome .media-stage-add').first().innerText()).trim(), ko['moment.newStageAdd']);
        assert.equal(findCalls.length, 1, label + ': 찾기는 한 번만 부른다');
        assert.equal(findCalls[0].moment_id, mid.id, label + ': 이 순간의 moment_id로 부른다 ' + JSON.stringify(findCalls[0]));
        assert.deepEqual(findCalls[0].exclude_video_ids, ['base2222222', 'same0000001', 'same0000002'], label + ': 이 순간의 영상과 1단계에 보이는 영상을 빼고 찾는다 ' + JSON.stringify(findCalls[0]));
        assert.equal(await frame.locator('#mediaNewStageStatusHome').isHidden(), true, label + ': 성공하면 찾는 중 안내를 숨긴다');
        await frame.locator('#mediaNewStageHome .media-stage-add').first().scrollIntoViewIfNeeded();
        await page.waitForTimeout(150);
        const cardBox = await frame.locator('#mediaNewStageHome .media-stage-card').first().evaluate(el => {
          const r = el.getBoundingClientRect();
          const add = el.querySelector('.media-stage-add').getBoundingClientRect();
          const lr = el.parentElement.getBoundingClientRect();
          return {x: r.x, y: r.y, bottom: r.bottom, add: {x: add.x, y: add.y, w: add.width, h: add.height, bottom: add.bottom}, listBottom: lr.bottom, vh: innerHeight, vw: innerWidth, scrollW: document.documentElement.scrollWidth};
        });
        assert.ok(cardBox.add.w >= 44 && cardBox.add.h >= 44, label + ': 담기 단추 44px 이상 ' + JSON.stringify(cardBox));
        assert.ok(cardBox.add.y >= 0 && cardBox.add.bottom <= cardBox.vh + 1, label + ': 담기 단추가 화면 세로 안에 있다 ' + JSON.stringify(cardBox));
        assert.ok(cardBox.y >= 0 && cardBox.bottom <= cardBox.listBottom + 1, label + ': 카드가 결과 줄 안에 있다 ' + JSON.stringify(cardBox));
        assert.ok(cardBox.scrollW <= cardBox.vw + 1, label + ': 결과를 그려도 가로 넘침 없음 ' + JSON.stringify(cardBox));
        assert.equal(writes.length, 0, label + ': 찾기만으로는 저장하지 않는다 ' + JSON.stringify(writes));
        // 카드의 '순간으로 담기' → 지금 담기 흐름(주소를 채운 쉬운 추가 확인)이 열린다. 자동 저장하지 않는다.
        await frame.locator('#mediaNewStageHome .media-stage-add').first().click();
        await page.waitForFunction(() => document.querySelector('#write-panel')?.open === true, null, {timeout: 8000});
        assert.equal(await page.locator('#quick-url').inputValue(), FOUND[0].url, label + ': 찾은 주소가 주소 칸에 들어간다');
        assert.equal(await frame.locator('#mediaViewerHome.open').count(), 0, label + ': 자세히 창을 닫고 담기 창으로 넘긴다');
        await page.waitForTimeout(400);
        assert.equal(writes.length, 0, label + ': 담기 창을 열기만 하고 저장하지 않는다 ' + JSON.stringify(writes));
        assert.deepEqual(errors.filter(e => !/localStorage/.test(e)), [], label + ': 화면 오류 없음');
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#2368 새 무대 찾기: 실패·한도·꺼짐 안내를 각각 보여 준다', {skip: SKIP, timeout: 240000}, async () => {
  if (unavailable) assert.fail(unavailable);
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  const cases = [
    {name: '실패', status: {ok: true, enabled: true, findEnabled: true}, find: {status: 503, json: {error: {code: 'find_unavailable'}}}, expected: ko['moment.newStageFailed']},
    {name: '한도', status: {ok: true, enabled: true, findEnabled: true}, find: {status: 429, json: {error: {code: 'rate_limited'}}}, expected: ko['moment.newStageLimited']},
    {name: '꺼짐', status: {ok: true, enabled: true, findEnabled: false}, find: {status: 503, json: {error: {code: 'find_unavailable'}}}, expected: ko['moment.newStageOff']}
  ];
  try {
    for (const [width, height] of [[390, 740], [1440, 900]]) for (const testCase of cases) {
      const label = width + '×' + height + ' ' + testCase.name;
      const tree = buildTree();
      const {ctx, page} = await openShellState(browser, base, {kind: 'member', screen: 'home', width, height, theme: 'night', tree, returning: true});
      try {
        const errors = [];
        page.on('pageerror', e => errors.push(String(e).slice(0, 160)));
        let findCalls = 0;
        await mockRoutes(ctx, {
          status: testCase.status,
          find: async route => { findCalls += 1; await route.fulfill(testCase.find); }
        });
        const frame = await openOwnDetail(page);
        await frame.locator('#mediaNewStageFindHome').click();
        await frame.locator('#mediaNewStageStatusHome', {hasText: testCase.expected}).waitFor({timeout: 10000});
        assert.equal((await frame.locator('#mediaNewStageStatusHome').innerText()).trim(), testCase.expected, label + ': 안내가 맞다');
        assert.equal(await frame.locator('#mediaNewStageHome').isHidden(), true, label + ': 결과 줄은 숨겨져 있다');
        assert.equal(findCalls, 1, label + ': 찾기를 한 번 불렀다');
        assert.equal(await frame.locator('#mediaNewStageFindHome').isDisabled(), false, label + ': 실패 뒤에는 다시 누를 수 있다');
        await frame.locator('#mediaNewStageStatusHome').scrollIntoViewIfNeeded();
        await page.waitForTimeout(150);
        const seen = await frame.locator('#mediaNewStageStatusHome').evaluate(el => {
          const r = el.getBoundingClientRect();
          return {x: r.x, right: r.right, bottom: r.bottom, vw: innerWidth, vh: innerHeight};
        });
        assert.ok(seen.x >= 0 && seen.right <= seen.vw + 1 && seen.bottom <= seen.vh + 1, label + ': 안내가 화면 안에 있다 ' + JSON.stringify(seen));
        assert.deepEqual(errors.filter(e => !/localStorage/.test(e)), [], label + ': 화면 오류 없음');
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#2368 새 무대 찾기: 로그인 안 한 사람과 내 순간이 아닌 순간(예시)에는 단추가 보이지 않는다', {skip: SKIP, timeout: 240000}, async () => {
  if (unavailable) assert.fail(unavailable);
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  // #2368 흔들림: 셸은 기록을 받은 뒤 첫 화면을 한 번 더 띄운다(기록이 오기 전에 그린 판을 버리고 새 판으로 바꿔 단다).
  // 그 전 문서에서 누르면 누른 창이 곧 갈아 끼워져 자세히 창이 열리지 않는다. 문서가 갈리는 중에 누르면
  // 누름 자체가 사라진다(누를 요소를 찾는 사이 문서가 바뀜).
  // 기다리는 것은 '지금 보이는 첫 화면에서 자세히 창이 열린 상태'다 — 셸이 그 첫 화면을 그렸다고 남기는
  // 표식(lt41-view-ready)의 문서 번호를 함께 보고, 누른 뒤 그 번호가 바뀌었으면(문서가 갈렸으면) 새 문서에서 다시 누른다.
  const openFirstCard = async (page, frame) => {
    const deadline = Date.now() + 15000;
    const viewerOpen = () => {
      const doc = document.querySelector('#view')?.contentDocument;
      return !!doc?.getElementById('orbit')?.shadowRoot?.querySelector('#mediaViewerHome.open');
    };
    const readyDocId = () => performance.getEntriesByName('lt41-view-ready').at(-1)?.detail?.documentId || '';
    for (;;) {
      await page.waitForFunction(() => {
        const doc = document.querySelector('#view')?.contentDocument;
        const root = doc?.getElementById('orbit')?.shadowRoot;
        return !!root && [...root.querySelectorAll('.card:not(.off) .surface')].some(el => el.getClientRects().length);
      }, null, {timeout: 15000});
      const mark = await page.evaluate(readyDocId);
      if (await page.evaluate(viewerOpen)) {
        if (await page.evaluate(readyDocId) === mark) return;
        continue;
      }
      const clicked = await frame.locator('#orbit').evaluate(() => {
        const root = document.getElementById('orbit')?.shadowRoot;
        const surface = root ? [...root.querySelectorAll('.card:not(.off) .surface')].find(el => el.getClientRects().length) : null;
        if (!surface) return false;
        surface.click();
        return true;
      }).catch(() => false);
      const opened = await page.waitForFunction(viewerOpen, null, {timeout: clicked ? 1500 : 300}).then(() => true).catch(() => false);
      if (opened && await page.evaluate(readyDocId) === mark) return;
      if (Date.now() > deadline) {
        throw new Error('첫 카드를 눌렀는데 자세히 창이 열리지 않았다(누름=' + clicked + ', 열림=' + opened + ')');
      }
    }
  };
  const sectionHidden = async frame => frame.locator('#mediaNewStageSectionHome').evaluate(sec => {
    const button = sec.querySelector('#mediaNewStageFindHome');
    const r = button.getBoundingClientRect();
    return {hidden: sec.hidden, shown: r.width > 0 && r.height > 0 && getComputedStyle(sec).display !== 'none'};
  });
  try {
    for (const [width, height] of [[390, 740], [1440, 900]]) {
      // 로그인 안 한 손님: 예시 순간 자세히 보기
      {
        const guest = await openShellState(browser, base, {kind: 'guest', screen: 'home', width, height, theme: 'night', returning: true});
        try {
          await mockRoutes(guest.ctx, {});
          const frame = guest.page.frameLocator('#view');
          await frame.locator('.recent-card, .card').first().waitFor({state: 'visible', timeout: 15000}).catch(() => {});
          await guest.page.waitForTimeout(800);
          await openFirstCard(guest.page, frame);
          const state = await sectionHidden(frame);
          assert.equal(state.hidden, true, width + '×' + height + ' 손님: 단추 칸이 숨겨진다 ' + JSON.stringify(state));
          assert.equal(state.shown, false, width + '×' + height + ' 손님: 단추가 보이지 않는다 ' + JSON.stringify(state));
        } finally { await guest.ctx.close(); }
      }
      // 로그인했지만 예시(내 순간이 아닌 순간) 자세히 보기
      {
        const tree = buildTree();
        const {ctx, page} = await openShellState(browser, base, {kind: 'member', screen: 'home', width, height, theme: 'night', tree, returning: true});
        try {
          await mockRoutes(ctx, {});
          await page.evaluate(() => localStorage.setItem('lt41.homeCards', 'example'));
          await page.reload({waitUntil: 'load'});
          await page.waitForFunction(() => document.body.dataset.member === 'in', null, {timeout: 30000});
          await page.waitForFunction(() => {
            const doc = document.querySelector('#view')?.contentDocument;
            return !!doc?.getElementById('orbit')?.shadowRoot?.querySelector('.card');
          }, null, {timeout: 20000});
          const frame = page.frameLocator('#view');
          await openFirstCard(page, frame);
          const state = await sectionHidden(frame);
          assert.equal(state.hidden, true, width + '×' + height + ' 예시 순간: 단추 칸이 숨겨진다 ' + JSON.stringify(state));
          assert.equal(state.shown, false, width + '×' + height + ' 예시 순간: 단추가 보이지 않는다 ' + JSON.stringify(state));
        } finally { await ctx.close(); }
      }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
