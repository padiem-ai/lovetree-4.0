// #3115 5.1 찾아서 담기 화면 시험: 담기 창 안에서 찾기·고르기·장면 후보·담기, 없음·실패·횟수 끝남, 빠르게 여러 번, 손님.
// 서버 길(/api/youtube/search · /api/youtube/scene-candidates)은 대역으로 답한다 — 진짜 유튜브 찾기를 부르지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, page, launchV5BrowserWithYouTubeFake, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { oldHome } from './helpers/v51-mine.mjs';

import { TT, ttUrl, installTikTokFake } from './helpers/tiktok-fake-791.mjs';
import { press51, seeMemo51 } from './helpers/v5-server-2840-tree.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #3115 찾아서 담기 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #3115 찾아서 담기 시험을 건너뜀'; }
const opts = { skip: REQUIRE ? false : skip, timeout: 240000 };
const SIZES = [[360, 740], [390, 844], [768, 1024], [1366, 900]];

const ITEM_A = { videoId: 'findAdd0001', title: '봄날 무대 직캠', channelTitle: '시험 채널 하나', thumbnailUrl: 'https://i.ytimg.com/vi/findAdd0001/hqdefault.jpg', durationSeconds: 225, url: 'https://www.youtube.com/watch?v=findAdd0001' };
const ITEM_B = { videoId: 'findAdd0002', title: '저녁 노을 무대', channelTitle: '시험 채널 둘', thumbnailUrl: 'https://i.ytimg.com/vi/findAdd0002/hqdefault.jpg', durationSeconds: 65, url: 'https://www.youtube.com/watch?v=findAdd0002' };
const ITEM_C = { videoId: VIDEO, title: '이미 담아 둔 무대', channelTitle: '시험 채널 셋', thumbnailUrl: 'https://i.ytimg.com/vi/' + VIDEO + '/hqdefault.jpg', durationSeconds: 3723, url: 'https://www.youtube.com/watch?v=' + VIDEO };
const SCENES = {
  videoId: 'findAdd0001',
  durationSeconds: 600,
  fanScenes: [{ startSeconds: 12, fanCount: 3, who: 'secret_fan_should_not_show', names: ['비밀팬'] }],
  chapters: [{ startSeconds: 0, title: '여는 장면' }, { startSeconds: 30, title: '피크 무대' }],
  chaptersTruncated: false
};

async function start(t, more = {}) {
  const server = await startV5Server({ root: SITE, ...more });
  const browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
}
const ready = (p) => p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && !!Store.nick, null, { timeout: 20000 });
const go51 = async (dev) => { await dev.go('/v51/'); await ready(dev.p); await dev.p.evaluate(() => document.getElementById('brandHint')?.remove()); };
const serverState = async (server, who = 'subject-a') => (await (await fetch(server.origin + '/api/workspace?features=bound-writes,delta-writes', { headers: { cookie: 'lt5test=' + who } })).json()).state;

function wire(dev, state) {
  dev.ctx.route('**/api/youtube/search**', async (route) => {
    const url = new URL(route.request().url());
    const q = url.searchParams.get('q') || '';
    state.searches.push({ q, headers: route.request().headers() });
    const mode = typeof state.mode === 'function' ? state.mode(q) : state.mode;
    const wait = typeof state.delay === 'function' ? Number(state.delay(q)) || 0 : 0;
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    if (mode === 'network') return route.abort();
    if (mode === 'fail') return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'youtube_search_unavailable', message: '지금은 검색할 수 없어요.' } }) });
    if (mode === 'limit') return route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: { code: 'youtube_search_limit', message: '오늘의 검색 횟수를 다 썼어요.' } }) });
    if (mode === 'rate') return route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: { code: 'rate_limited', message: '잠시 뒤 다시 시도해 주세요.' } }) });
    if (mode === 'badjson') return route.fulfill({ status: 200, contentType: 'application/json', body: 'not-json' });
    if (mode === 'empty') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ query: q, items: [] }) });
    const items = typeof state.items === 'function' ? state.items(q) : state.items || [ITEM_A, ITEM_B, ITEM_C];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ query: q, items }) });
  });
  dev.ctx.route('**/api/youtube/scene-candidates**', async (route) => {
    const url = new URL(route.request().url());
    const id = url.searchParams.get('v') || '';
    state.sceneCalls.push(id);
    if (state.sceneMode === 'fail') return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'youtube_unreachable' } }) });
    const custom = state.scenes && Object.prototype.hasOwnProperty.call(state.scenes, id) ? state.scenes[id] : undefined;
    if (state.sceneMode === 'empty' || custom === null) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ videoId: id, durationSeconds: 600, fanScenes: [], chapters: [], chaptersTruncated: false }) });
    const data = custom || { ...SCENES, videoId: id };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
  });
}
const freshState = (more = {}) => ({ mode: 'ok', searches: [], sceneCalls: [], sceneMode: 'ok', scenes: null, ...more });

// 속마음 모양 단추는 디자인 11판의 크기와 간격(41px · 39px 마다 하나)을 그대로 두기로 했다. 누름 칸이 간격보다 넓을 수 없어 44 에서 뺀다. 그 크기는 add11 의 시험이 따로 잰다
const audit = async (p, tag, within = '#composer') => {
  const got = await p.evaluate(auditHitOwners, { within, skip: '.mkIn .mkShapes button,.mkIn .rmSw' });
  assert.deepEqual(got.misses, [], tag + ' 가림: ' + JSON.stringify(got.misses.slice(0, 6)));
  assert.deepEqual(got.small, [], tag + ' 44px 미만: ' + JSON.stringify(got.small.slice(0, 6)));
  assert.deepEqual(got.overlaps, [], tag + ' 겹침: ' + JSON.stringify(got.overlaps.slice(0, 6)));
  const over = await p.evaluate(() => ({ doc: document.documentElement.scrollWidth - innerWidth, comp: document.getElementById('composer').scrollWidth - document.getElementById('composer').clientWidth }));
  assert.ok(over.doc <= 1 && over.comp <= 1, tag + ' 가로 넘침: ' + JSON.stringify(over));
  const free = await p.evaluate(() => {
    if (document.getElementById('screen').classList.contains('blank')) return [];      // 링크를 넣기 전에는 재생기가 없다
    const screen = document.getElementById('screen').getBoundingClientRect();
    const bad = [...document.querySelectorAll('#findAddPanel:not([hidden]),#findAddScenes:not([hidden]),#findAddNote:not([hidden])')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !(r.right <= screen.left + 0.5 || r.left >= screen.right - 0.5 || r.bottom <= screen.top + 0.5 || r.top >= screen.bottom - 0.5);
    }).map((el) => el.id);
    return bad;
  });
  assert.deepEqual(free, [], tag + ' 재생기 위에 겹친 칸');
};
const storageHas = (p, text) => p.evaluate((text) => {
  const all = [];
  for (let i = 0; i < localStorage.length; i += 1) all.push(localStorage.getItem(localStorage.key(i)) || '');
  for (let i = 0; i < sessionStorage.length; i += 1) all.push(sessionStorage.getItem(sessionStorage.key(i)) || '');
  return all.some((v) => v.includes(text)) || location.href.includes(text) || location.href.includes(encodeURIComponent(text));
}, text);
async function openComposer(p, via = 'menu') {
  if (via === 'menu') await p.locator('#menu [data-do=add]').click();
  else await p.evaluate(() => Composer.open());
  await p.locator('#composer').waitFor({ state: 'visible', timeout: 10000 });
  await p.waitForFunction(() => !document.getElementById('composer').hidden && !!document.getElementById('findAdd'), null, { timeout: 10000 });
}
// 62-2 (확정 디자인 v7.12): 넓은 화면의 담기 창에는 찾아서 담기 단추가 없다(디자인의 네 단추만). 찾기 판은 FindAdd.open() 으로 연다. 휴대폰은 전처럼 단추를 누른다.
const tapFind = async (p) => { if (await p.locator('#findAdd').isVisible()) await p.locator('#findAdd').click(); else await p.evaluate(() => FindAdd.open('')); await p.locator('#findAddPanel').waitFor({ state: 'visible' }); };
const findHint = async (p) => { if (await p.locator('#findAdd').isVisible()) { await p.locator('#findAdd').click(); } else { await p.evaluate(() => FindAdd.open('')); } };
const seedTree = (p, title) => p.evaluate(async (title) => {
  await account.save({ name: title, skin: 'mind', moments: [{ momentKey: 'seedKey0001', id: 'seedVid0001', start: 0, hit: 0, end: 5, whole: false, out: false, note: '먼저 담은 순간', memo: '', shape: '', vertical: false, videoTitle: '먼저 영상' }] });
  await Store.load();
}, title);

test('#3115 5.1 찾아서 담기: 360·390·768·1366에서 찾기·고르기·장면 후보·담기까지 — 말은 누를 때만 부르고 주소·기기에 남기지 않는다', opts, async (t) => {
  const { server, browser } = await start(t);
  for (const [width, height] of SIZES) {
    const dev = await device(browser, server.origin, { width });
    const p = dev.p;
    await p.setViewportSize({ width, height });
    const state = freshState();
    wire(dev, state);
    await go51(dev);
    const treeName = '찾아 담는 트리 ' + width;
    await seedTree(p, treeName);
    await openComposer(p);
    // 담을 트리는 위의 이름 칸에서 고른다: 이름을 쓰면 있는 트리가 나온다
    assert.ok(await p.locator('#treeNames option').evaluateAll((list, name) => list.some((o) => o.value === name), treeName), width + ': 이름 칸에 내 트리가 나온다');
    await p.locator('#person').fill(treeName);
    // 62-2: 넓은 화면에는 찾아서 담기 단추가 없고 디자인의 네 단추만 있다. 휴대폰에는 있다.
    if (width > 760) assert.deepEqual(await p.locator('#findRow > *').evaluateAll((l) => l.map((e) => e.innerText.trim())), ['유튜브에서 찾기', '틱톡에서 찾기'], width + ': 담기 창의 찾기 두 단추');
    else assert.equal(await p.locator('#findAdd').innerText(), '유튜브에서 찾기', width + ': 담기 창에 [유튜브에서 찾기]');
    await audit(p, width + ' 담기 처음');
    await tapFind(p);
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'findAddQ', width + ': 열면 검색 칸에 초점');
    const query = '무대찾기' + width;
    await p.locator('#findAddQ').fill(query);
    await p.waitForTimeout(160);
    assert.equal(state.searches.length, 0, width + ': 글자만 칠 때는 서버를 부르지 않는다');
    await audit(p, width + ' 찾기 판');
    if ((width / 2) % 2 === 0) await p.locator('#findAddQ').press('Enter');
    else await p.locator('#findAddGo').click();
    await p.locator('.faResult').first().waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(state.searches.length, 1, width + ': 한 번만 부른다');
    assert.equal(state.searches[0].q, query);
    assert.match(state.searches[0].headers.accept || '', /application\/json/);
    assert.equal(await p.locator('.faResult').count(), 3);
    const first = p.locator('.faResult').first();
    const text = await first.innerText();
    assert.match(text, /봄날 무대 직캠/, width + ': 제목');
    assert.match(text, /시험 채널 하나/, width + ': 채널');
    assert.match(text, /3:45/, width + ': 길이');
    assert.match(await first.locator('img.faThumb').getAttribute('src'), /ytimg\.com/, width + ': 그림');
    assert.match(await p.locator('.faResult').nth(2).innerText(), /1:02:03/, width + ': 한 시간 길이');
    assert.equal(await storageHas(p, query), false, width + ': 찾은 말이 주소·기기에 남지 않는다');
    await audit(p, width + ' 결과');
    // 자판: 검색 칸에서 아래 화살표 → 첫 결과, Enter 로 고르기
    await p.locator('#findAddQ').focus();
    await p.keyboard.press('ArrowDown');
    assert.equal(await p.evaluate(() => document.activeElement?.classList.contains('faResult')), true, width + ': 자판으로 결과에 간다');
    await p.keyboard.press('Enter');
    await p.locator('#findAddPanel').waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal(await p.locator('#address').inputValue(), 'https://www.youtube.com/watch?v=findAdd0001', width + ': 고른 영상이 담기 창에 들어온다');
    await p.locator('#findAddScenes').waitFor({ state: 'visible', timeout: 10000 });
    await p.locator('.faScene').first().waitFor({ state: 'visible' });
    const scenesText = await p.locator('#findAddScenes').innerText();
    for (const must of ['장면 후보', '다른 팬들이 담은 장면', '다른 팬 3명이 0:12부터 담았어요', '영상 챕터', '0:00 여는 장면', '0:30 피크 무대']) assert.ok(scenesText.includes(must), width + ': 장면 후보 ' + must);
    assert.equal(/secret_fan_should_not_show|비밀팬/.test(scenesText), false, width + ': 다른 팬의 이름은 보이지 않는다');
    await audit(p, width + ' 장면 후보');
    let expectStart = 12, expectEnd = 20;
    if (width === 360) {
      await p.locator('.faScene[data-kind=fan]').click();
      expectStart = 12; expectEnd = 20;
    } else if (width === 390) {
      await p.locator('.faScene', { hasText: '피크 무대' }).click();
      expectStart = 30; expectEnd = 60;
    } else {
      await p.locator('.faScene').first().focus();
      await p.keyboard.press('ArrowDown');
      assert.match(await p.evaluate(() => document.activeElement?.textContent || ''), /여는 장면/, width + ': 자판으로 장면 고르기');
      await p.keyboard.press('Enter');
      expectStart = 0; expectEnd = 30;
    }
    await p.locator('#detail').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await p.locator('#cut').isVisible(), true, width + ': 구간이 들어간다');
    const cutText = await p.locator('#cutText').innerText();
    assert.ok(cutText.includes(expectStart === 0 ? '0:00' : (expectStart < 60 ? '0:' + expectStart : '1:00')), width + ': 시작 시각 ' + cutText);
    assert.ok(cutText.includes(expectEnd === 60 ? '1:00' : '0:' + expectEnd), width + ': 끝 시각 ' + cutText);
    assert.equal(await p.evaluate(() => !!document.activeElement?.closest('#capFeel')), true, width + ': 구간을 넣으면 느낌 고르기로 초점이 간다');
    // 느낌 · 한 줄 · 담을 트리(미리 고름) → 담기
    await p.locator('#capFeel button').nth(1).click();
    await p.locator('#memo').fill('찾아서 담은 한 줄');
    await audit(p, width + ' 구간·느낌');
    await p.locator('#save').click();
    await p.locator('#detail').waitFor({ state: 'hidden', timeout: 15000 });
    const saved = await serverState(server);
    const tree = (saved.trees || []).find((row) => row.title === treeName);
    assert.ok(tree, width + ': 내 트리에 담겼다');
    const moment = (tree.moments || []).find((m) => m.url === 'https://www.youtube.com/watch?v=findAdd0001');
    assert.ok(moment, width + ': 고른 영상 주소로 담겼다');
    assert.equal(moment.note, '', width + ': 한 줄은 메모로 남는다');
    assert.equal(await p.evaluate((name) => Store.trees.find((x) => x.name === name).moments.at(-1).memo, treeName), '찾아서 담은 한 줄', width + ': 메모');
    assert.equal(moment.startSeconds, expectStart, width + ': 저장된 시작');
    assert.equal(moment.endSeconds, expectEnd, width + ': 저장된 끝');
    await audit(p, width + ' 담은 뒤', '#inputs');
    await p.locator('#close').click();
    await p.locator('#composer').waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal(await p.evaluate(() => document.activeElement === document.querySelector('#menu [data-do=add]')), true, width + ': 창을 닫으면 원래 단추로 초점이 돌아온다');
    assert.equal(await storageHas(p, query), false, width + ': 닫은 뒤에도 찾은 말이 남지 않는다');
    assert.deepEqual(dev.errors, [], width + ': 화면 오류 0');
    await dev.ctx.close();
  }
  // 고른 트리에 이어 담기(트리 고르기) — 트리가 여러 개면 담기 창에서 고른다
  const dev = await device(browser, server.origin, { width: 390 });
  const state = freshState();
  wire(dev, state);
  await go51(dev);
  await seedTree(dev.p, '고를 트리 하나');
  await seedTree(dev.p, '고를 트리 둘');
  await openComposer(dev.p);
  assert.deepEqual(await dev.p.locator('#treeNames option').evaluateAll((list) => list.map((o) => o.value).filter((v) => v.startsWith('고를 트리')).sort()), ['고를 트리 둘', '고를 트리 하나'], '이름 칸에서 담을 트리를 고른다');
  await dev.ctx.close();
});

test('#3115 5.1 찾아서 담기: 없음·실패·횟수 끝남은 서로 다른 말, 실패는 [다시 시도], 횟수가 끝나면 [주소 붙이기], 빠르게 여러 번 찾으면 마지막 것만 보인다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 });
  const p = dev.p;
  const state = freshState();
  wire(dev, state);
  await go51(dev);
  const messages = {};
  for (const [width, height] of SIZES) {
    await p.setViewportSize({ width, height });
    await dev.go('/v51/'); await ready(p); await p.evaluate(() => document.getElementById('brandHint')?.remove());
    await openComposer(p);
    await tapFind(p);
    // 없음
    state.mode = 'empty';
    await p.locator('#findAddQ').fill('없는말' + width);
    await p.locator('#findAddGo').click();
    await p.waitForFunction(() => document.getElementById('findAddStatus')?.dataset.state === 'empty');
    messages.empty = await p.locator('#findAddStatus').innerText();
    assert.match(messages.empty, /찾은 영상이 없어요/, width + ': 없음 안내');
    assert.equal(await p.locator('#findAddResults').isHidden(), true, width + ': 없음에는 결과 목록이 없다');
    assert.equal(await p.locator('#findAddRetry').isHidden(), true);
    assert.equal(await p.locator('#findAddPaste').isHidden(), true);
    await audit(p, width + ' 없음');
    // 실패 → [다시 시도] → 성공
    state.mode = 'fail';
    await p.locator('#findAddQ').fill('실패말' + width);
    await p.locator('#findAddQ').press('Enter');
    await p.waitForFunction(() => document.getElementById('findAddStatus')?.dataset.state === 'error');
    messages.fail = await p.locator('#findAddStatus').innerText();
    assert.match(messages.fail, /검색하지 못했어요|다시 시도/, width + ': 실패 안내');
    assert.equal(await p.locator('.faResult').count(), 0, width + ': 실패에는 지어낸 결과가 없다');
    assert.equal(await p.locator('#findAddRetry').isVisible(), true, width + ': 실패에는 [다시 시도]');
    assert.equal(await p.locator('#findAddPaste').isHidden(), true);
    await audit(p, width + ' 실패');
    const beforeRetry = state.searches.length;
    state.mode = 'ok';
    await p.locator('#findAddRetry').click();
    await p.locator('.faResult').first().waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(state.searches.length, beforeRetry + 1, width + ': [다시 시도]가 서버를 다시 부른다');
    assert.equal(state.searches.at(-1).q, '실패말' + width, width + ': 같은 말로 다시 찾는다');
    await audit(p, width + ' 다시 시도 결과');
    // 하루 횟수 끝남 → [주소 붙이기] → 주소 칸으로
    state.mode = 'limit';
    await p.locator('#findAddQ').fill('한도말' + width);
    await p.locator('#findAddGo').click();
    await p.waitForFunction(() => document.getElementById('findAddStatus')?.dataset.state === 'limit');
    messages.limit = await p.locator('#findAddStatus').innerText();
    assert.match(messages.limit, /오늘의 검색 횟수|주소를 붙여 넣/, width + ': 횟수 끝남 안내');
    assert.equal(await p.locator('.faResult').count(), 0, width + ': 횟수 끝남에는 결과가 없다');
    assert.equal(await p.locator('#findAddPaste').isVisible(), true, width + ': 횟수가 끝나면 [주소 붙이기]');
    assert.equal(await p.locator('#findAddRetry').isHidden(), true);
    await audit(p, width + ' 횟수 끝남');
    await p.locator('#findAddPaste').click();
    await p.locator('#findAddPanel').waitFor({ state: 'hidden' });
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'address', width + ': 주소 붙이기로 이어진다');
    assert.equal(await p.locator('#composer').isVisible(), true);
    assert.notEqual(messages.empty, messages.fail);
    assert.notEqual(messages.fail, messages.limit);
    assert.notEqual(messages.empty, messages.limit);
    // 빠르게 여러 번: 늦게 온 앞 답은 버리고 마지막 것만 보인다
    state.mode = 'ok';
    state.delay = (q) => (q === '느린말' + width ? 600 : 40);
    state.items = (q) => (q === '느린말' + width ? [{ ...ITEM_A, title: '느린 결과' }] : [{ ...ITEM_B, title: '빠른 결과' }]);
    await tapFind(p);
    await p.locator('#findAddQ').fill('느린말' + width);
    await p.locator('#findAddQ').press('Enter');
    await p.locator('#findAddQ').fill('빠른말' + width);
    await p.locator('#findAddQ').press('Enter');
    await p.locator('.faResult').first().waitFor({ state: 'visible', timeout: 5000 });
    await p.waitForTimeout(750);
    assert.equal(await p.locator('.faResult').count(), 1, width + ': 마지막 결과 하나만');
    assert.match(await p.locator('.faResult').first().innerText(), /빠른 결과/, width + ': 마지막으로 찾은 것만 보인다');
    assert.equal((await p.locator('#findAddResults').innerText()).includes('느린 결과'), false, width + ': 늦게 온 앞 답은 버린다');
    assert.equal(state.searches.at(-1).q, '빠른말' + width);
    assert.equal(await storageHas(p, '빠른말' + width), false, width + ': 빠른 검색 말도 주소·기기에 남지 않는다');
    await p.locator('#findAddClose').click();
    await p.locator('#findAddPanel').waitFor({ state: 'hidden' });
    if (width <= 760) assert.equal(await p.evaluate(() => document.activeElement?.id), 'address', width + ': 찾기 판을 닫으면 주소 칸으로 초점이 돌아온다(찾기 단추는 화면에 없다)');
    await p.locator('#close').click();
    await p.locator('#composer').waitFor({ state: 'hidden' });
    state.delay = null; state.items = null;
  }
  // 429 rate_limited(잠깐 한도)는 하루 횟수 끝남이 아니라 실패([다시 시도])로 안내한다.
  await dev.go('/v51/'); await ready(p); await openComposer(p); await tapFind(p);
  state.mode = 'rate';
  await p.locator('#findAddQ').fill('잠깐한도');
  await p.locator('#findAddGo').click();
  await p.waitForFunction(() => document.getElementById('findAddStatus')?.dataset.state === 'error');
  assert.equal(await p.locator('#findAddRetry').isVisible(), true);
  assert.equal(await p.locator('#findAddPaste').isHidden(), true);
  assert.match(await p.locator('#findAddStatus').innerText(), /검색하지 못했어요/);
  state.mode = 'badjson';
  await p.locator('#findAddQ').fill('깨진답');
  await p.locator('#findAddQ').press('Enter');
  await p.waitForFunction(() => document.getElementById('findAddStatus')?.dataset.state === 'error');
  assert.match(await p.locator('#findAddStatus').innerText(), /검색하지 못했어요/);
  assert.equal(await p.locator('.faResult').count(), 0);
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});

test('#3115·#3183 찾아서 담기는 고른 이어 담기 트리에 담기고, 담은 순간도 이건 잊어 줘와 함께 움직인다', opts, async (t) => {
  const open = [['p', '카리나 직캠', 'aaaaaaaaaa0'], ['q', '바다 산책', 'aaaaaaaaaa1']].map(([k, title, videoId]) => ({ id: 'open-' + k, videoId, title, note: '', startSeconds: 1, endSeconds: 9, shareId: ('open' + k).padEnd(24, 'x'), treeTitle: '남의 트리 ' + k, owner: { handle: 'tester_b' } }));
  const { server, browser } = await start(t, { moments: open, people: null });
  const dev = await device(browser, server.origin, { width: 1366 }), p = dev.p, state = freshState();
  wire(dev, state); await go51(dev); await seedTree(p, '이어 담기 트리');
  await p.evaluate(() => Taste.put((v) => ({ ...v, on: ['f:nature'] })));
  await openComposer(p);
  await p.locator('#person').fill('이어 담기 트리');
  await tapFind(p); state.items = [{ ...ITEM_A, title: '카리나 직캠' }];
  await p.locator('#findAddQ').fill('카리나'); await p.locator('#findAddGo').click();
  await p.locator('.faResult').first().waitFor({ state: 'visible' });
  await p.locator('.faResult').first().click(); await p.locator('#findAddScenes').waitFor({ state: 'visible' });
  await p.locator('.faScene[data-kind=fan]').click(); await p.locator('#detail').waitFor({ state: 'visible' });
  await p.locator('#memo').fill('나만 보는 한 줄'); await p.locator('#save').click(); await p.locator('#detail').waitFor({ state: 'hidden' });
  await p.locator('#close').click(); await p.locator('#composer').waitFor({ state: 'hidden' });
  const trees = (await serverState(server)).trees || [], tree = trees.filter((x) => x.title === '이어 담기 트리');
  assert.equal(tree.length, 1, '새 트리를 만들지 않고 고른 트리에 담는다');
  assert.ok(tree[0].moments.some((m) => m.url === 'https://www.youtube.com/watch?v=findAdd0001' && !m.note && !JSON.stringify(m).includes('나만 보는 한 줄')), '적은 한 줄은 메모로만 남는다');
  await p.evaluate(async () => { const t = Store.trees.find((x) => x.name === '이어 담기 트리'), m = t.moments.at(-1); if (m.memo !== '나만 보는 한 줄') throw Error(m.memo); await account.change(t.key, m.momentKey, { note: '카리나 직캠' }); await Store.load(); });
  await dev.go('/v51/'); await ready(p); await oldHome(p); await p.waitForFunction(() => !document.getElementById('likesBar').hidden);
  assert.ok((await p.evaluate(() => Taste.keys())).includes('p:karina'), '찾아 담은 순간의 사람이 취향에 들어온다');
  await p.locator('#likes [data-k="p:karina"]').click(); await p.evaluate(async () => { await Taste.forget('p:karina'); await Home.draw(); });
  await p.waitForFunction(() => !document.getElementById('laneForYou').innerText.includes('카리나 직캠'));
  // 홈은 여덟 개만 보여 줘서 그 순간이 처음부터 안 보일 수 있다: 저장이 끝난 것을 기다린다
  for (let i = 0; i < 100 && !(await server.workspace('subject-a')).doc.prefs?.taste?.forget; i += 1) await p.waitForTimeout(50);
  assert.deepEqual((await server.workspace('subject-a')).doc.prefs.taste.forget, ['p:karina']);
  await p.waitForFunction(() => !Taste.keys().includes('p:karina'));      // 서버가 적은 뒤 답이 화면에 닿기까지 한 박자 늦다
  assert.equal(await p.evaluate(() => { const t = Store.trees.find((x) => x.name === '이어 담기 트리'); return Taste.forgets(t.moments.find((m) => m.note === '카리나 직캠'), t); }), true, '찾아 담은 순간에도 잊어 줘가 적용된다');
  assert.deepEqual(dev.errors, []);
});

test('#3115 5.1 찾아서 담기: 손님은 가입 창으로 잇고 서버를 부르지 않는다 · 이미 내 트리에 있으면 담은 적 있어요 · 장면 후보가 없으면 숨는다', opts, async (t) => {
  const { server, browser } = await start(t);
  // 손님 × 360·390·768·1366
  for (const [width, height] of SIZES) {
    const guest = await page(browser, server.origin, { width, lang: 'ko' });
    const p = guest.p;
    await p.setViewportSize({ width, height });
    const seen = { searches: [] };
    await guest.ctx.route('**/api/youtube/search**', (route) => { seen.searches.push(route.request().url()); return route.abort(); });
    await guest.go('/v51/');
    await p.waitForFunction(() => document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await p.evaluate(() => document.getElementById('brandHint')?.remove());
    await openComposer(p);
    await findHint(p);
    await p.locator('#join[open]').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(seen.searches.length, 0, width + ': 손님은 찾기 서버를 부르지 않는다');
    assert.equal(await p.locator('#findAddPanel').isHidden(), true, width + ': 손님에게는 찾기 판을 열지 않는다');
    await p.keyboard.press('Escape');
    await p.locator('#join[open]').waitFor({ state: 'detached', timeout: 5000 }).catch(async () => { if (await p.locator('#join[open]').count()) await p.locator('#join .x').click(); });
    await guest.ctx.close();
  }
  // 회원: 이미 내 트리에 있는 영상 → '담은 적 있어요', 장면 후보 없음 → 칸 숨김, Esc 두 번으로 초점 돌아옴
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width });
    const p = dev.p;
    const state = freshState({ scenes: { [VIDEO]: null } });
    wire(dev, state);
    await go51(dev);
    await seedTree(p, '이미 담은 트리 ' + width);
    // 이미 담아 둔 영상 VIDEO 가 든 트리
    await p.evaluate(async () => {
      const tree = Store.trees.find((t) => t.name.startsWith('이미 담은 트리'));
      await account.add(tree.key, [{ momentKey: 'oldKey00001', id: 'dQw4w9WgXcQ', start: 0, hit: 0, end: 5, whole: false, out: false, note: '이미 담음', memo: '', shape: '', vertical: false, videoTitle: '이미 담은 영상' }]);
      await Store.load();
    });
    await openComposer(p);
    await tapFind(p);
    await p.locator('#findAddQ').fill('이미담은');
    await p.locator('#findAddGo').click();
    await p.locator('.faResult').first().waitFor({ state: 'visible', timeout: 5000 });
    const already = p.locator('.faResult', { hasText: '이미 담아 둔 무대' });
    assert.match(await already.innerText(), /담은 적 있어요/, width + ': 이미 내 트리에 있는 영상 표시');
    await already.click();
    await p.locator('#findAddNote').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await p.locator('#findAddNote').innerText(), '담은 적 있어요', width + ': 고르면 담은 적 있어요 알림');
    await p.waitForTimeout(350);
    assert.equal(await p.locator('#findAddScenes').isHidden(), true, width + ': 장면 후보가 없으면 칸을 보이지 않는다');
    assert.equal(await p.locator('.faScene').count(), 0);
    // Esc: 찾기 판이 열려 있으면 먼저 판만 닫고 찾기 단추로, 다시 누르면 담기 창이 닫히고 원래 단추로
    await p.locator('#close').click();
    await p.locator('#composer').waitFor({ state: 'hidden' });
    await openComposer(p);
    await tapFind(p);
    await p.keyboard.press('Escape');
    await p.locator('#findAddPanel').waitFor({ state: 'hidden' });
    if (width <= 760) assert.equal(await p.evaluate(() => document.activeElement?.id), 'address', width + ': Esc 로 판을 닫으면 주소 칸으로(찾기 단추는 화면에 없다)');
    assert.equal(await p.locator('#composer').isVisible(), true, width + ': 담기 창은 남는다');
    await p.keyboard.press('Escape');
    await p.locator('#composer').waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal(await p.evaluate(() => document.activeElement === document.querySelector('#menu [data-do=add]')), true, width + ': 담기 창을 닫으면 원래 단추로');
    assert.deepEqual(dev.errors, [], width + ': 화면 오류 0');
    await dev.ctx.close();
  }
});

// ---------- 담기 창(확정 디자인 v7.12) ----------
const until = (p, f, a) => p.waitForFunction(f, a, { timeout: 15000 });
const typed = async (p, url) => { await p.locator('#address').fill(url); await until(p, () => !document.getElementById('whole').disabled && !document.getElementById('tap').disabled); };
const film = (id) => 'https://www.youtube.com/watch?v=' + id;
const box = (p, sel) => p.locator(sel).evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });

async function draft51(t) {
  const { server, browser } = await start(t);
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, locale: 'ko-KR', reducedMotion: 'no-preference', isMobile: true, hasTouch: true,
  });
  await ctx.addInitScript(() => {
    localStorage.setItem('lt72.lang', 'ko');
    localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } }));
  });
  const p = await ctx.newPage();
  await p.goto(server.origin + '/auth/login?as=subject-a&next=%2Fv51%2F');
  await ready(p);
  await openComposer(p);
  await p.locator('#person').fill('오늘 담은 순간');
  await typed(p, film(VIDEO));
  await p.locator('#tap').tap();
  await p.locator('#capFeel button').nth(1).tap();
  const memo = p.locator('#memo');
  await memo.fill('저장할 글');
  return { p, server, memo, save: p.locator('#save') };
}

test('#3213 담기 응답을 기다릴 때만 글과 고른 느낌을 잠그고, 실패하면 그대로 이어 쓴다', opts, async (t) => {
  const { p, server, memo, save } = await draft51(t);
  let release, writes = 0;
  const hold = new Promise((done) => { release = done; });
  await p.route('**/api/workspace', async (route) => {
    if (route.request().method() !== 'PATCH' || ++writes !== 1) return route.continue();
    await hold;
    await route.fulfill({ status: 503, json: { error: { code: 'not_ready' } } });
  });
  const sent = p.waitForRequest((r) => r.method() === 'PATCH' && r.url().endsWith('/api/workspace'));
  await save.tap();
  await sent;
  try {
    assert.equal(await memo.isEditable(), false, '보낸 뒤에 쓴 글이 저장된 것처럼 사라지지 않게 한다');
    assert.equal(await memo.inputValue(), '저장할 글');
    assert.equal(await p.locator('#person').isEditable(), false);
    await p.locator('#close').tap();
    assert.ok(await memo.isVisible());
    await p.goBack();
    assert.ok(await memo.isVisible());
  } finally {
    release();
  }
  await p.locator('#save:enabled').waitFor();
  assert.ok(await memo.isEditable());
  assert.equal(await memo.inputValue(), '저장할 글');
  assert.equal(await p.locator('#capFeel [aria-pressed=true]').count(), 1);
  await memo.fill('저장할 글에 이어서');
  await save.tap();
  await p.locator('#detail').waitFor({ state: 'hidden' });
  assert.equal(writes, 2);
  assert.equal((await server.workspace('subject-a')).doc.trees[0].moments.length, 1);
  await p.locator('#done').tap();
  await p.locator('#seeAt').waitFor();
  await p.reload();
  await seeMemo51(p, '저장할 글에 이어서');
});
test('#3213 담기 응답이 오지 않아도 글을 남기고, 이미 담긴 순간은 다시 눌러도 하나다', opts, async (t) => {
  const { p, server, memo, save } = await draft51(t);
  let pending, committed;
  const stored = new Promise((done) => { committed = done; });
  await p.route('**/api/workspace', async (route) => {
    if (pending || route.request().method() !== 'PATCH') return route.continue();
    pending = route;
    const response = await route.fetch();
    committed(response.status());
  });
  await save.tap();
  assert.equal(await stored, 200);
  try {
    await p.locator('#save:enabled').waitFor({ timeout: 22000 });
    assert.ok(await memo.isEditable());
    assert.equal(await memo.inputValue(), '저장할 글');
  } finally {
    await pending.abort().catch(() => {});
  }
  const first = (await server.workspace('subject-a')).doc.trees[0].moments[0].id;
  await save.tap();
  await p.locator('#detail').waitFor({ state: 'hidden' });
  const { trees } = (await server.workspace('subject-a')).doc;
  assert.equal(trees.length, 1);
  assert.deepEqual(trees[0].moments.map((m) => m.id), [first]);
  await p.locator('#done').tap();
  await p.locator('#seeAt').waitFor();
  await p.reload();
  await seeMemo51(p, '저장할 글');
});

for (const [step, path, method] of [['메모 보내기', '/api/v5/tree-extras', 'PUT'], ['목록 다시 읽기', '/api/workspace', 'GET']]) {
  test(`#3213 담기 후속 응답이 없는 경우: ${step}가 멈춰도 글이 남고 순간은 하나다`, opts, async (t) => {
    const { p, server, memo, save } = await draft51(t);
    let pending, wrote = false;
    p.on('response', (r) => {
      if (r.request().method() === 'PATCH' && r.url().endsWith('/api/workspace') && r.ok()) wrote = true;
    });
    await p.route('**' + path + '**', (route) => {
      if (!wrote || pending || route.request().method() !== method) return route.continue();
      pending = route;
    });
    await save.tap();
    try {
      if (method === 'GET') {
        await p.locator('#save:enabled').waitFor({ timeout: 22000 });
        assert.equal(await memo.inputValue(), '저장할 글');
        await save.tap();
      }
      await p.locator('#detail').waitFor({ state: 'hidden', timeout: 22000 });
      assert.ok(pending, '실제로 응답을 보류했다');
    } finally {
      if (pending) await pending.abort().catch(() => {});
    }
    await p.locator('#done').tap();
    await p.locator('#seeAt').waitFor();
    await p.reload();
    await seeMemo51(p, '저장할 글');
    const { trees } = (await server.workspace('subject-a')).doc;
    assert.equal(trees.length, 1);
    assert.equal(trees[0].moments.length, 1);
    const extra = await server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: trees[0].id });
    assert.equal(extra.moments[trees[0].moments[0].id].memo, '저장할 글');
  });
}

test('#3213 담기 창: 빈 화면 가운데의 링크 칸 → 나란한 두 단추 → 느낌과 한 줄, 새 트리와 있던 트리에 담고 새로 고쳐도 남는다', opts, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width }), p = dev.p, state = freshState(), name = '새로 담는 트리 ' + width; wire(dev, state); await go51(dev);
    await openComposer(p);
    assert.equal(await p.evaluate(() => document.getElementById('composer').classList.contains('empty')), true);
    const card = await box(p, '#urlBox'), room = await box(p, '#scene'); assert.ok(Math.abs(card.x + card.w / 2 - width / 2) < 3 && card.y > room.y && card.y < room.y + room.h * 0.45, width + ' 링크 칸은 가로 가운데이고 타일 셋보다 위다 ' + JSON.stringify(card));
    assert.deepEqual(await p.locator('#findRow > *,#two11 b').evaluateAll((l) => l.map((e) => e.innerText.trim())), ['유튜브에서 찾기', '틱톡에서 찾기', '공연에서 담기', '채널 통째로', '재생목록 통째로', '북마크 이사']);
    await p.locator('#person').fill(name); await typed(p, film('newTree' + width + (width < 1000 ? '1' : '')));
    const a = await box(p, '#tap'), b = await box(p, '#whole'); assert.ok(Math.abs(a.y - b.y) < 1 && Math.abs(a.w - b.w) < 5 && b.x > a.x + a.w, width + ' 두 단추는 나란히 같은 크기'); assert.deepEqual([await p.locator('#tap').innerText(), await p.locator('#whole').innerText()], ['이 부분만', '영상 전체']);
    assert.deepEqual([state.sceneCalls, state.searches], [[], []], '주소를 붙인 것만으로는 유튜브 찾기도 장면 후보도 부르지 않는다');
    await p.locator('#tap').click(); await p.locator('#capFeel button').nth(2).click(); await p.locator('#memo').fill('첫 줄'); await audit(p, width + ' 느낌과 한 줄');
    await p.locator('#memo').blur(); await p.locator('#capRec').waitFor();      // 폰에서 쓰는 동안에는 디자인대로 글 칸만 남고, 글쇠판을 내리면 돌아온다
    // 언제: 어제로 고쳐 담는다
    await p.locator('#capRec').click(); await p.locator('#record[open]').waitFor(); await p.locator('#record .rcDays button').nth(1).click(); await p.locator('#record footer .yes').click(); await until(p, () => !document.getElementById('record').open); assert.match(await p.locator('#capRec').innerText(), /어제/);
    await p.locator('#save').click(); await until(p, () => document.getElementById('detail').hidden && /담겼어요/.test(document.getElementById('toast').textContent)); assert.match(await p.locator('#doneText').innerText(), /트리 보기 1/);
    // 같은 영상 전체는 한 번만. 창을 다시 열고 이름으로 고른 트리에서도 그렇다
    await p.locator('#whole:not([disabled])').click(); await until(p, () => !document.getElementById('detail').hidden); await p.locator('#save').click(); await until(p, () => document.getElementById('detail').hidden);
    await p.locator('#close').click(); await p.locator('#composer').waitFor({ state: 'hidden' }); await openComposer(p); await p.locator('#person').fill(name); await typed(p, film('newTree' + width + (width < 1000 ? '1' : '')));
    await p.evaluate(() => { document.getElementById('toast').textContent = ''; }); await p.locator('#whole').click(); await until(p, () => /이미/.test(document.getElementById('toast').textContent));
    await p.reload({ waitUntil: 'load' }); await ready(p);
    const kept = await p.evaluate((name) => Store.trees.filter((x) => x.name === name).map((x) => x.moments.map((m) => [m.memo || '', m.shape || '', !!m.whole, m.at ? new Date(m.at).toDateString() === new Date(Date.now() - 864e5).toDateString() : null])), name);
    assert.deepEqual(kept, [[['첫 줄', '물방울', false, true], ['', '', true, kept[0]?.[1]?.[3]]]], width + ' 새 트리 하나에 둘');
    const doc = (await serverState(server)).trees.find((x) => x.title === name); assert.equal(JSON.stringify(doc).includes('첫 줄'), false, '적은 한 줄은 나만 보는 메모다'); assert.equal((await p.evaluate(async (id) => (await (await fetch('/api/trees/' + encodeURIComponent(id) + '/visibility')).json()).visibility, doc.id)), 'private', '처음 값은 나만 보기');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3213 담기 창: 쇼츠는 세로 틀이고, 끌어다 놓은 영상이 담기며, 다른 창이 떠 있을 때와 재생기가 보일 때는 판을 띄우지 않는다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; wire(dev, freshState()); await go51(dev);
  const drag = (type, data, at = 'body') => p.evaluate(([type, data, at]) => { const d = new DataTransfer(); for (const k in data) d.setData(k, data[k]); const e = new DragEvent(type, { dataTransfer: d, bubbles: true, cancelable: true }); document.querySelector(at).dispatchEvent(e); return [document.documentElement.classList.contains('ltDrop'), e.defaultPrevented]; }, [type, data, at]);
  const link = { 'text/uri-list': 'https://www.youtube.com/shorts/dropShort01' }, pic = { 'text/html': '<img src="https://i.ytimg.com/vi/dropPict001/hqdefault.jpg">' };
  assert.deepEqual(await drag('dragover', { 'text/plain': '그냥 글' }), [false, false]); assert.deepEqual(await drag('dragover', link), [true, true]);
  assert.match(await p.evaluate(() => getComputedStyle(document.body, '::after').content), /여기에 놓으면 영상이 담겨요/);
  assert.deepEqual(await drag('drop', link), [false, true]); await until(p, () => Composer.on && document.getElementById('screen').dataset.tall === '1' && !!document.querySelector('#screen iframe'));
  const tall = await box(p, '#screen'); assert.ok(tall.h > tall.w * 1.7 && tall.w >= 200, JSON.stringify(tall));
  await until(p, () => !document.getElementById('whole').disabled); assert.deepEqual(await drag('dragover', pic), [false, true], '재생기 위에는 판을 올리지 않는다'); await drag('drop', pic); await until(p, () => document.querySelector('#screen iframe')?.src.includes('dropPict001') || decks[0].id === 'dropPict001');
  await p.locator('#close').click(); await p.locator('#composer').waitFor({ state: 'hidden' }); await p.evaluate(() => Bring.open()); assert.deepEqual(await drag('dragover', link), [false, false], '다른 창이 떠 있으면 받지 않는다'); await drag('drop', link); assert.equal(await p.evaluate(() => Composer.on), false);
  assert.deepEqual(dev.errors, []);
});

test('#3213 64-1 담은 순간 고치기는 한마디나 순간 번호만 읽는다', opts, async (t) => {
  const { server, browser } = await start(t);
  const g = await page(browser, server.origin, { width: 1366, lang: 'ko' });
  const { p } = g;
  await g.go('/v51/');
  await until(p, () => document.documentElement.classList.contains('up'));
  await p.evaluate((id) => {
    const moments = ['', '파도 소리', '   '].map((note, i) => ({
      id, momentKey: 'draft-card' + i, start: i * 10, hit: i * 10, end: i * 10 + 7,
      note, memo: i === 2 ? '' : '나만 읽는 첫 줄\n두 번째 줄', videoTitle: '영상 제목',
    }));
    Store.setDraft({ name: '바다', skin: 'mind', moments });
    Composer.open();
  }, VIDEO);
  const cards = p.locator('#stacked button');
  await cards.first().waitFor({ state: 'visible' });
  assert.deepEqual(await cards.evaluateAll((l) => l.map((b) => b.ariaLabel)), [
    '순간 1 고치기', '파도 소리 고치기', '순간 3 고치기',
  ]);
  await cards.first().click();
  assert.equal(await p.locator('#memo').inputValue(), '나만 읽는 첫 줄\n두 번째 줄');
  assert.deepEqual(g.errors, []);
});

test('#3213 손님이 담다가 로그인하고 돌아와도 담은 구간 · 느낌 · 한 줄이 그대로이고 두 번 담기지 않는다', opts, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 390, lang: 'ko' }), { p } = g;
  await g.go('/v51/'); await p.waitForFunction(() => document.documentElement.classList.contains('up')); await p.evaluate(() => Composer.open()); await typed(p, film('guestFilm01'));
  await p.locator('#tap').click(); await p.locator('#capFeel button').first().click(); await p.locator('#memo').fill('손님의 한 줄'); const cut = await p.evaluate(() => [draft.start, draft.hit, draft.end]); await p.locator('#save').click(); await until(p, () => document.getElementById('detail').hidden);
  assert.equal(await p.evaluate(() => Store.draft().moments.length), 1); await p.locator('#done').click(); await until(p, () => location.pathname === '/v51/new' && !!TreePage.tree);
  await p.evaluate(() => LT.login()); await p.locator('#join [data-who]').first().click(); await ready(p); await until(p, () => Store.trees.length === 1);
  const rows = () => p.evaluate(async () => { await Store.load(); return Store.trees.map((x) => x.moments.map((m) => [m.start, m.hit, m.end, m.shape, m.memo])); }); assert.deepEqual(await rows(), [[[...cut, '하트', '손님의 한 줄']]]);
  await p.reload({ waitUntil: 'load' }); await ready(p); assert.deepEqual(await rows(), [[[...cut, '하트', '손님의 한 줄']]]); assert.deepEqual(g.errors || [], []); await g.ctx.close();
});

test('#3213 대문의 안내: 친구를 누른 뒤 링크 칸 [여기 붙여넣기] → [눌러서 담기] → 담으면 다시 나오지 않는다', opts, async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 1366, lang: 'ko' }), { p } = g, say = () => p.evaluate(() => { const e = document.querySelector('#doorTip.on .hwSay'); return e && e.style.visibility !== 'hidden' ? e.textContent : ''; });
  await g.go('/v51/'); await p.waitForFunction(() => document.documentElement.classList.contains('up')); const door = (sel) => p.locator('#door').locator(sel); await door('.buddy').first().waitFor(); await p.waitForTimeout(700); assert.equal(await say(), '');
  await door('.buddy').first().click(); await until(p, () => document.querySelector('#doorTip.on .hwSay')?.textContent === '여기 붙여넣기');
  const near = await p.evaluate(() => { const a = document.querySelector('#doorTip .hwSay').getBoundingClientRect(), b = document.getElementById('door').shadowRoot.querySelector('#first input').getBoundingClientRect(); return Math.abs(a.x + a.width / 2 - b.x - b.width / 2) < 40 && (Math.abs(a.bottom - b.top) < 14 || Math.abs(a.top - b.bottom) < 14); }); assert.equal(near, true);
  // 맞는 주소를 넣으면 담기 창이 바로 열린다. 누를 수 없는 동안에는 숨어 있다가 담기 창의 [담기]를 가리킨다
  await door('#first input').fill(film('doorStep001')); await until(p, () => Composer.on && !document.getElementById('tap').disabled); await p.waitForTimeout(500); assert.equal(await say(), '');
  await p.locator('#tap').click(); await until(p, () => document.querySelector('#doorTip.on .hwSay')?.textContent === '눌러서 담기');
  await p.locator('#save').click(); await until(p, () => document.getElementById('detail').hidden && !document.querySelector('#doorTip.on')); await p.locator('#close').click(); await until(p, () => !Composer.on); await p.waitForTimeout(800); assert.equal(await say(), '', '한 번 끝내면 다시 나오지 않는다');
  await door('.buddy').first().click(); await p.waitForTimeout(900); assert.equal(await say(), ''); await g.ctx.close();
});

test('#3213 심기: 느낌 다섯 색과 두 단추. 처음은 나만 보기이고 [모두에게 공개]를 누른 때만 공개되며, 같은 것을 두 번 심지 않는다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev; await go51(dev);
  const plant = (name) => p.evaluate((name) => { const tree = { name, kind: 'basic', skin: 'love', characterId: 'laugh', moments: ['하트', '별', '물방울', '멋짐', '귀여움', ''].map((shape, i) => ({ momentKey: newKey(), id: 'plantFilm0' + i, start: 3, hit: 5, end: 9, note: '', memo: '', shape, whole: false, out: false, videoTitle: '순간 ' + i })) }; Planting.start(tree, async () => { const { key } = await account.save({ name, kind: 'basic', skin: 'love', moments: tree.moments }); await Store.load(); return key; }); }, name);
  const seen = (name) => p.evaluate(async (name) => { await Store.load(); const l = Store.trees.filter((x) => x.name === name); return [l.length, l.length ? (await (await fetch('/api/trees/' + encodeURIComponent(l[0].key) + '/visibility')).json()).visibility : '']; }, name), acts = p.locator('#plantActs button');
  await plant('나만 심기'); await acts.nth(1).waitFor(); assert.deepEqual(await acts.allTextContents(), ['나의 공간으로', '모두에게 공개']);
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#carrier svg:not(.roots) path')].map((e) => e.getAttribute('stroke'))), ['#ff98be', '#ffb454', '#8aceff', '#c3a3ff', '#7fd69a', '#8fbf78']);
  await p.waitForTimeout(2300); await acts.first().click(); await until(p, () => document.getElementById('planting').hidden); assert.deepEqual(await seen('나만 심기'), [1, 'private']);
  await plant('나만 심기'); await until(p, () => location.pathname === '/v51/tree' && !!TreePage.tree); assert.deepEqual(await seen('나만 심기'), [1, 'private'], '이미 심은 것은 그 트리로 간다');
  await dev.go('/v51/'); await ready(p); await plant('모두 심기'); await acts.nth(1).waitFor(); await p.waitForTimeout(2300); await acts.nth(1).click(); await until(p, () => /둘러보기에 보여요/.test(document.getElementById('toast').textContent)); assert.deepEqual(await seen('모두 심기'), [1, 'public']);
  assert.deepEqual(dev.errors, []);
});

// 62-5. 다른 창에서 보내는 형식을 그대로 전달한다. 화면 안에서 시작한 끌기는 dragstart부터 구별한다.
async function dropPage(t, path = '/v51/space') {
  const { browser, server } = await start(t);
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'ko-KR', reducedMotion: 'no-preference' });
  await ctx.addInitScript(() => {
    localStorage.setItem('lt72.lang', 'ko');
    localStorage.setItem('lt72.brandHintSeen', '1');
    localStorage.setItem('lt72.how.tpl.laugh', '1');
    localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } }));
  });
  const p = await ctx.newPage(), writes = [], errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('request', r => {
    if (['PATCH', 'PUT'].includes(r.method()) && /\/api\/(workspace|v5\/tree-extras)$/.test(new URL(r.url()).pathname)) writes.push(r.method());
  });
  t.after(() => assert.deepEqual(errors, []));
  await p.goto(server.origin + '/auth/login?as=subject-a&next=' + encodeURIComponent(path));
  await ready(p);
  // 담기 창의 본문은 처음 열 때 받는다: 놓은 뒤에는 창이 열릴 때까지 기다린다
  const drag = async (type, data, at = 'body') => { const got = await send(type, data, at); if (type === 'drop') await p.waitForFunction((link) => !Composer.on || !document.getElementById('composer').hidden && (!link || !!document.getElementById('address').value), /https?:/.test(JSON.stringify(data)) && !data.file); return got; };
  const send = (type, data, at) => p.locator(at).evaluate((el, { type, data }) => {
    const d = new DataTransfer();
    for (const [key, value] of Object.entries(data)) {
      if (key === 'file') d.items.add(new File(['본문'], value));
      else d.setData(key, value);
    }
    const e = new DragEvent(type, { dataTransfer: d, bubbles: true, cancelable: true, composed: true });
    el.dispatchEvent(e);
    return [document.documentElement.classList.contains('ltDrop'), e.defaultPrevented];
  }, { type, data });
  return { p, server, drag, writes, address: p.locator('#address') };
}

const dropLink = { 'text/uri-list': ITEM_A.url };

test('#3213 62-5 유튜브: 주소 목록의 설명을 건너뛰고 첫 영상만 열며, 밖으로 나가면 안내를 거둔다', opts, async t => {
  const { p, drag, address, writes } = await dropPage(t);
  const data = { 'text/uri-list': '# 영상 주소\r\n' + ITEM_A.url + '\r\n' + ITEM_B.url };
  assert.deepEqual(await drag('dragover', data), [true, true]);
  assert.equal((await drag('dragleave', data))[0], false);
  await drag('dragover', data);
  assert.deepEqual(await drag('drop', data), [false, true]);
  assert.equal(await address.inputValue(), ITEM_A.url);
  await p.locator('#tap:enabled').waitFor();
  assert.deepEqual(writes, []);
});

test('#3213 62-5 틱톡: 그림 파일의 주소 대신 그림에 걸린 링크를 열고 받은 그림을 화면에 넣지 않는다', opts, async t => {
  const { p, drag, address, writes } = await dropPage(t);
  const url = ttUrl(TT(1)), image = 'https://example.invalid/cover.jpg';
  await installTikTokFake(p.context(), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  await p.route('**/api/tiktok/oembed?**', r => r.fulfill({ json: {
    videoId: TT(1), title: '한 무대', authorName: 'artist', canonicalUrl: url,
    thumbnailUrl: 'https://p16-sign.tiktokcdn-us.com/' + TT(1) + '.jpg',
  } }));
  const data = { 'text/uri-list': image, 'text/html': `<a href="${url}"><img id="foreign-cover" src="${image}"></a>` };
  await drag('dragover', data);
  await drag('drop', data);
  assert.equal(await address.inputValue(), url);
  await p.locator('#inputs[data-film=tiktok] #whole:enabled').waitFor();
  assert.equal(await p.locator('#foreign-cover').count(), 0);
  assert.deepEqual(writes, []);
});

test('#3213 62-5 담을 수 없는 링크는 붙여넣기와 같은 안내를 내고 저장하지 않는다', opts, async t => {
  const { p, drag, address, writes } = await dropPage(t);
  const url = 'https://example.invalid/watch';
  await openComposer(p);
  await address.fill(url);
  await address.evaluate(el => el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' })));
  const why = p.locator('#videoWhy');
  await why.waitFor();
  const text = await why.innerText();
  assert.match(text, /유튜브와 틱톡 영상을 담을 수 있어요/);      // 다른 사이트 주소(12판)
  await p.locator('#close').click();
  await p.locator('#composer').waitFor({ state: 'hidden' });
  await drag('drop', { 'text/uri-list': url });
  assert.ok(await why.isVisible());
  assert.equal(await why.innerText(), text);
  assert.equal(await address.inputValue(), url);
  assert.ok(await p.locator('#whole').isDisabled());
  assert.deepEqual(writes, []);
});

test('#3213 62-5 파일·다른 글은 화면을 떠나지 않고 글 칸은 원래대로 글을 받는다', opts, async t => {
  const { p, drag, writes } = await dropPage(t);
  const before = p.url();
  for (const data of [{ file: 'play.txt' }, { 'text/plain': '다른 글' }, { file: 'link.txt', ...dropLink }, { 'text/html': '<p>' + ITEM_A.url + '</p>' }]) {
    assert.deepEqual(await drag('drop', data), [false, true]);
    assert.equal(p.url(), before);
    assert.ok(await p.locator('#composer').isHidden());
  }
  await openComposer(p);
  const plain = { 'text/plain': '적는 글', 'text/html': '<b>적는 글</b>' };
  assert.deepEqual(await drag('dragover', plain, '#person'), [false, false]);
  assert.deepEqual(await drag('drop', plain, '#person'), [false, false]);
  assert.deepEqual(await drag('drop', { file: 'a.txt' }, '#person'), [false, true]);
  assert.deepEqual(writes, []);
});

test('#3213 62-5 안쪽 끌기에는 안내를 띄우지 않고, 끝낸 뒤에는 새 링크를 받는다', opts, async t => {
  const { p, drag, address } = await dropPage(t);
  await drag('dragstart', dropLink, '#menu [data-do=add]');
  assert.deepEqual(await drag('dragover', dropLink), [false, false]);
  await drag('drop', dropLink);
  assert.ok(await p.locator('#composer').isHidden());
  await drag('dragend', dropLink, '#menu [data-do=add]');
  await drag('drop', dropLink);
  assert.equal(await address.inputValue(), ITEM_A.url);
});

test('#3213 62-5 담기 중에 놓아도 쓰던 주소·이름·메모와 구간은 그대로이고 저장을 기다릴 때도 받지 않는다', opts, async t => {
  const { p, drag, address, writes } = await dropPage(t);
  await openComposer(p);
  await p.locator('#person').fill('쓰던 트리');
  await address.fill('https://youtu.be/');
  await drag('drop', dropLink);
  assert.equal(await address.inputValue(), 'https://youtu.be/');
  await typed(p, ITEM_B.url);
  await p.locator('#tap').click();
  const memo = p.locator('#memo');
  await memo.fill('쓰던 메모');
  await drag('drop', dropLink);
  assert.ok(await memo.isVisible());
  assert.equal(await memo.inputValue(), '쓰던 메모');
  assert.equal(await address.inputValue(), ITEM_B.url);
  assert.equal(await p.locator('#person').inputValue(), '쓰던 트리');
  assert.deepEqual(writes, []);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await p.route('**/api/workspace**', async r => {
    if (r.request().method() === 'PATCH') await gate;
    await r.continue();
  });
  try {
    const sent = p.waitForRequest(r => r.method() === 'PATCH' && r.url().includes('/api/workspace'));
    await p.locator('#save').click();
    await sent;
    await drag('drop', dropLink);
    assert.equal(await address.inputValue(), ITEM_B.url);
    assert.ok(await p.locator('#save').isDisabled());
    assert.equal(await memo.inputValue(), '쓰던 메모');
  } finally { release(); }
  await p.locator('#detail').waitFor({ state: 'hidden' });
  assert.equal(writes.filter(m => m === 'PATCH').length, 1);
});

test('#3213 62-5 트리에서 그림을 놓으면 기본 트리로, 더 담기 안에서는 골랐던 트리로 간다', opts, async t => {
  const { p, server, drag, address } = await dropPage(t);
  await openComposer(p);
  await p.locator('#person').fill('보고 있던 트리');
  await typed(p, ITEM_B.url);
  const save = async () => {
    await p.locator('#whole:enabled').click();
    await p.locator('#done').click();
    await p.locator('#composer').waitFor({ state: 'hidden' });
    await p.locator('#seeAdd').waitFor();
  };
  await save();
  const tree = p.url();
  const linked = { 'text/html': `<a href="${ITEM_A.url}&amp;t=12"><img src="${ITEM_B.thumbnailUrl}"></a>` };
  await drag('drop', linked, '#treeName');
  assert.equal(await address.inputValue(), ITEM_A.url + '&t=12');
  assert.ok(await p.locator('#person').isVisible());
  assert.equal((await serverState(server)).trees.length, 1);
  await save();
  await p.goto(tree, { waitUntil: 'networkidle' });
  await press51(p, '#seeAdd');
  await drag('drop', { 'text/plain': ITEM_C.url, 'text/uri-list': ITEM_C.thumbnailUrl });
  assert.equal(await address.inputValue(), ITEM_C.url);
  assert.equal(await p.locator('#existingName').innerText(), '보고 있던 트리');
  await save();
  const trees = (await serverState(server)).trees;
  assert.deepEqual(Object.fromEntries(trees.map(x => [x.title, x.moments.map(m => m.url)])), {
    '내 트리': [ITEM_A.url], '보고 있던 트리': [ITEM_B.url, ITEM_C.url],
  });
});

test('#3213 62-5 놀이 창은 가리지 않고 놀이의 순간을 받는 담기 창은 내 트리로 바뀌지 않는다', opts, async t => {
  const { p, drag, address, writes } = await dropPage(t, '/v51/play?lab=1');
  await p.locator('.makePlus[data-make=laugh]:visible').first().click();
  const panel = p.locator('#arcade #panel');
  await panel.locator('.makeWho').fill('무대');
  await drag('drop', dropLink);
  assert.equal(await panel.locator('.makeWho').inputValue(), '무대');
  assert.ok(await p.locator('#composer').isHidden());
  await panel.locator('[data-go="1"]').click();
  await panel.locator('[data-paste]').click();
  await address.waitFor();
  await drag('drop', dropLink);
  assert.equal(await address.inputValue(), ITEM_A.url);
  await p.locator('#tap:enabled').click();
  await p.locator('#memo').fill('놀이의 한마디');
  await p.locator('#save').click();
  await panel.locator('.slotNote').first().waitFor();
  assert.equal(await panel.locator('.slotNote').first().inputValue(), '놀이의 한마디');
  assert.deepEqual(writes, []);
});

test('#3213 62-5 영상 전체의 저장 응답을 기다리거나 담은 뒤 메모를 적을 때 놓아도 바뀌거나 저장되지 않는다', opts, async t => {
  const { p, drag, address, writes } = await dropPage(t);
  await openComposer(p);
  await typed(p, ITEM_B.url);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await p.route('**/api/workspace**', async r => {
    if (r.request().method() === 'PATCH') await gate;
    await r.continue();
  });
  try {
    const sent = p.waitForRequest(r => r.method() === 'PATCH' && r.url().includes('/api/workspace'));
    await p.locator('#whole').click();
    await sent;
    await drag('drop', dropLink);
    assert.equal(await address.inputValue(), ITEM_B.url);
  } finally { release(); }
  const memo = p.locator('#memo');
  await memo.fill('직접 누르기 전');
  const before = writes.slice();
  await drag('drop', dropLink);
  assert.equal(await address.inputValue(), ITEM_B.url);
  assert.equal(await memo.inputValue(), '직접 누르기 전');
  assert.ok(await p.locator('#save').isEnabled());
  assert.deepEqual(writes, before);
});

test('#3213 62-5 브라우저가 놓을 때까지 숨기는 글 주소도 받되 입력 칸의 일반 글은 그대로 둔다', opts, async t => {
  const { p, address, writes } = await dropPage(t);
  const client = await p.context().newCDPSession(p);
  const send = async (data, x, y) => {
    const items = [{ mimeType: 'text/plain', data }];
    for (const type of ['dragEnter', 'dragOver', 'drop']) {
      await client.send('Input.dispatchDragEvent', { type, x, y, data: { items, dragOperationsMask: 1 } });
    }
  };
  await send('그냥 글', 320, 260);
  assert.ok(await p.locator('#composer').isHidden());
  await send(ITEM_A.url, 320, 260); await p.locator('#composer').waitFor();
  assert.equal(await address.inputValue(), ITEM_A.url);
  await p.locator('#close').click();
  await p.locator('#composer').waitFor({ state: 'hidden' });
  await openComposer(p);
  const box = await address.boundingBox();
  await send('끌어온 글', box.x + 10, box.y + box.height / 2);
  assert.equal(await address.inputValue(), '끌어온 글');
  assert.deepEqual(writes, []);
});

test('#3213 62-5 놀이 취소 뒤 일반 화면에 그림과 틱톡 주소를 함께 놓으면 틱톡 영상을 연다', opts, async t => {
  const { p, drag, address, writes } = await dropPage(t, '/v51/play?lab=1');
  const url = ttUrl(TT(1));
  await installTikTokFake(p.context(), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  await p.route('**/api/tiktok/oembed?**', r => r.fulfill({ json: {
    videoId: TT(1), title: '한 무대', authorName: 'artist', canonicalUrl: url,
    thumbnailUrl: 'https://p16-sign.tiktokcdn-us.com/' + TT(1) + '.jpg',
  } }));
  await p.locator('.makePlus[data-make=laugh]:visible').first().click();
  const panel = p.locator('#arcade #panel');
  await panel.locator('.makeWho').fill('무대');
  await panel.locator('[data-go="1"]').click();
  await panel.locator('[data-paste]').click();
  await address.waitFor();
  await p.locator('#close').click();
  await p.locator('#composer').waitFor({ state: 'hidden' });
  await panel.locator('.exit').click();
  await until(p, () => !Arcade.on);
  await drag('drop', { 'text/uri-list': 'https://example.invalid/cover.jpg', 'text/plain': url });
  assert.equal(await address.inputValue(), url);
  await p.locator('#inputs[data-film=tiktok] #whole:enabled').waitFor();
  assert.deepEqual(writes, []);
});

test('#3376 담기 창: 속마음을 쓸 때 모양 넷과 종류를 고르고, 담은 순간에 그 모양이 남으며 새로 쓸 때의 모양은 마지막에 고른 것이다', opts, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), p = dev.p; wire(dev, freshState()); await go51(dev);
  await p.evaluate(() => { try { localStorage.removeItem('lt72.memoLast'); } catch {} });
  await openComposer(p); await p.locator('#person').fill('모양 담기');
  await typed(p, film('shapeAdd001')); await p.locator('#tap').click(); await p.locator('#detail').waitFor({ state: 'visible' });
  const shapes = p.locator('#detail .mkIn .mkShapes'); await shapes.waitFor({ timeout: 10000 });
  assert.deepEqual(await shapes.locator('button').evaluateAll((l) => l.map((b) => b.dataset.pick)), ['shape:stick', 'shape:letter', 'shape:sub', 'shape:tv']);
  await shapes.locator('[data-pick="shape:letter"]').click(); await shapes.locator('[data-pick="shape:letter"]').click();
  await p.locator('#detail .mkIn .rmKinds [data-pick="kind:sky"]').click();
  await audit(p, '담기 모양 줄', '#detail');
  await p.locator('#memo').fill('모양 고른 한 줄'); await p.locator('#save').click(); await until(p, () => document.getElementById('detail').hidden);
  const key = await p.evaluate(() => Store.trees.find((x) => x.name === '모양 담기')?.key || '');
  await p.waitForFunction(async (key) => { const t = Store.trees.find((x) => x.key === key), m = t?.moments.at(-1); return JSON.stringify((await ServerApi.extrasNow(key))?.looks?.mv?.[m?.momentKey]) === '["letter","sky"]'; }, key, { timeout: 10000 });
  // 두 번째 순간: 모양을 다시 고르지 않아도 마지막에 고른 모양이 남는다
  await typed(p, film('shapeAdd002')); await p.locator('#tap').click(); await p.locator('#detail').waitFor({ state: 'visible' }); await p.locator('#memo').focus(); await p.locator('#detail .mkIn .mkShapes').waitFor();
  await p.waitForFunction(() => document.querySelector('#detail .mkIn .mkShapes [aria-pressed=true]')?.dataset.pick === 'shape:letter', null, { timeout: 5000 });
  await p.locator('#memo').fill('두 번째 한 줄'); await p.locator('#save').click(); await until(p, () => document.getElementById('detail').hidden);
  await p.waitForFunction(async (key) => { const t = Store.trees.find((x) => x.key === key), ms = t?.moments || []; return ms.length === 2 && JSON.stringify((await ServerApi.extrasNow(key))?.looks?.mv?.[ms[1].momentKey]) === '["letter","sky"]'; }, key, { timeout: 10000 });
  assert.deepEqual(dev.errors, []);
});
