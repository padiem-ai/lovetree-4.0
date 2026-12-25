// #3063 러브트리 5.1 이야기책: 엮기(순간 · 차례 · 표지 · 메모 고르기) · 미리 보기 · 보내기 · 받은 책 · 보낸 책 · 재생.
// 서버 규칙은 실제 코드(server/v5-story-book-service.js)와 메모리 저장소가 답하고, 유튜브는 대역이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, page, device, auditHitOwners, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { createV5StoryBookService, STORY_LIMITS } from '../server/v5-story-book-service.js';
import { readStoredDocument } from '../server/workspace-service.js';
import { createMemoryV5StoryBooksRepo } from '../server/testing/memory-v5-story-books-repo.js';
import { snapshot, clipOf, readSeconds, bytesOf, LIMITS } from '../public/v51/storybook-model.mjs';
import { tapBook } from './helpers/v5-server-2840-tree.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #3063 이야기책 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #3063 이야기책 시험을 건너뜀'; }
const opts = { skip: REQUIRE ? false : skip, timeout: 240000 };
const start = async (t, more = {}) => {
  const server = await startV5Server({ root: SITE, people: [], ...more });
  const browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const base = { hit: 0, whole: false, out: false, shape: '', vertical: false };
const TREE = [
  { ...base, momentKey: 'story-moment-0001', id: VIDEO, start: 1, hit: 2, end: 30, note: '첫 한마디', memo: '첫째 메모-비밀', videoTitle: '첫 영상' },
  { ...base, momentKey: 'story-moment-0002', id: VIDEO, start: 6, hit: 7, end: 9, note: '', memo: '둘째 메모-비밀', videoTitle: '둘째 영상' },
  { ...base, momentKey: 'story-moment-0003', id: VIDEO, start: 11, hit: 12, end: 15, note: '', memo: '', videoTitle: '셋째 영상' }
];
const plant = (dev, name = '엮을 트리') => dev.p.evaluate(async ({ name, moments }) => (await account.save({ name, skin: 'mind', moments })).key, { name, moments: TREE });
const openTree = async (dev, key) => {
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !document.getElementById('treeBook').hidden, null, { timeout: 20000 });
};
const text = (p, sel) => p.locator(sel).innerText();
const step = (p, title) => p.waitForFunction((title) => document.querySelector('#smTitle')?.textContent === title && !document.querySelector('#storyMake .sbBody>[role=status]:only-child'), title, { timeout: 10000 });
const foot = (p, name) => p.locator('#storyMake .sbFoot button', { hasText: name });
const posts = (p) => { const list = []; p.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/v5/story-books')) list.push(JSON.parse(r.postData())); }); return list; };
const CLOCK = '2026-12-01T00:00:00.000Z';
const fakeBook = (server, i, subjectId = 'subject-a', book = { title: '책 ' + i, moments: [{ id: 'm1', videoId: VIDEO, start: 1, end: 9, title: '영상', links: [] }] }) => {
  const bookId = 'sb.' + String(i).padStart(43, 'a');
  return server.storyRepo.insert({ productId: 'lovetree', bookId, subjectId, treeId: 't1', book }).then(() => bookId);
};

test('#3063 이야기책 미리보기 셈은 서버가 만드는 책과 같다', async () => {
  const long = '가'.repeat(497) + '😀끝', m = (id, more) => ({ id, parentId: id === 'm1' ? null : 'm1', links: [], title: '제목 ' + id, note: '', emotion: '', date: '2026-12-01', relation: '', createdAt: CLOCK, ...more });
  const tree = { id: 'tree1', subject: '사람', title: '  트리\u200b 이름 ', openView: 'tree', coverMomentId: '', createdAt: CLOCK, updatedAt: CLOCK, moments: [
    m('m1', { url: 'https://www.youtube.com/watch?v=' + VIDEO, note: long, startSeconds: 3, endSeconds: 9 }),
    m('m2', { url: 'https://example.com/page', note: '글', links: ['m1'] }),
    m('m3', { url: 'https://cdn.example/a.mp4', note: '빠질 글' }),
    m('m4', { url: 'https://youtu.be/' + VIDEO, title: '', note: '같은 글' }),
    m('m5', { url: 'https://www.youtube.com/shorts/' + VIDEO, note: '고르지 않은 글' }),
    m('m6', { url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '가'.repeat(80), note: 'data:text/plain,x' }),
    m('m7', { url: 'https://www.youtube.com/watch?v=' + VIDEO, note: '탈락 글' })
  ] };
  const extras = { moments: { m1: { start: 3.456, end: 1, memo: '줄\n바꿈\u200b' + '나'.repeat(2100) }, m4: { memo: '같은 글', whole: true }, m5: { memo: '고르지 않은 메모' }, m6: { start: -3, end: 99999, memo: 'data:image/png;base64,aa' }, m7: { out: true, memo: '탈락 메모' } } };
  const service = createV5StoryBookService({
    repo: createMemoryV5StoryBooksRepo(), productId: 'lovetree', extrasRepo: { get: async () => extras },
    workspaceRepo: { load: async () => ({ doc: { version: 1, prefs: {}, trees: [tree] } }) }
  });
  const stored = readStoredDocument({ version: 1, prefs: {}, trees: [tree] }).state.trees[0];      // 화면이 /api/workspace 에서 받는 것과 같은 문서
  for (const memoIds of [[], ['m1', 'm2', 'm4', 'm6']]) {
    let sent;
    try { sent = (await service.send({ subjectId: 'subject-a', body: { treeId: 'tree1', memoIds } })).book; } catch (error) { assert.fail('서버가 책을 만들지 못함: ' + error.message); }
    const mine = snapshot(stored, extras, memoIds);
    assert.deepEqual({ title: mine.title, moments: mine.moments }, { title: sent.title, moments: sent.moments }, '고른 메모 ' + memoIds.length + '개');
    assert.deepEqual([mine.left, mine.outs], [1, 1], '담기지 않는 순간 수와 탈락 수');
    if (!memoIds.length) assert.equal(mine.moments.some((x) => 'note' in x || 'memo' in x), false, '고르지 않으면 글이 없다');
  }
  // 고른 순간 · 차례 · 표지도 서버와 같다. 탈락(m7)과 담을 것이 없는 순간(m3)은 골라도 빠진다.
  const order = ['m6', 'm7', 'm2', 'm3', 'm1'], memoIds = ['m1', 'm7', 'm4'];
  const sent = (await service.send({ subjectId: 'subject-a', body: { treeId: 'tree1', momentIds: order, memoIds, coverId: 'm1' } })).book;
  const mine = snapshot(stored, extras, memoIds, { order, cover: 'm1' });
  assert.deepEqual({ title: mine.title, moments: mine.moments, cover: mine.cover }, { title: sent.title, moments: sent.moments, cover: sent.cover });
  assert.deepEqual([sent.moments.map((x) => x.id), sent.cover, mine.left, mine.outs], [['m6', 'm2', 'm1'], 'm1', 1, 1]);
  assert.equal(bytesOf(mine), Buffer.byteLength(JSON.stringify({ title: sent.title, moments: sent.moments, cover: sent.cover })));
  for (const cover of ['m2', 'm7', 'm5']) {
    assert.equal('cover' in snapshot(stored, extras, [], { order, cover }), false, cover);
    await assert.rejects(() => service.send({ subjectId: 'subject-a', body: { treeId: 'tree1', momentIds: order, coverId: cover } }), { status: 400 });
  }
  assert.deepEqual([LIMITS.moments, LIMITS.bookBytes, LIMITS.perAccount], [STORY_LIMITS.moments, STORY_LIMITS.bookBytes, STORY_LIMITS.perAccount]);
  assert.equal(bytesOf({ title: '가', moments: [], left: 3 }), Buffer.byteLength(JSON.stringify({ title: '가', moments: [] })));
});

test('#3063 이야기책 빠르게·끝까지 구간', () => {
  const m = { videoId: VIDEO, start: 10, end: 40 };
  assert.deepEqual(clipOf(m, true), { id: VIDEO, start: 10, end: 15 }, '빠르게는 5초');
  assert.deepEqual(clipOf(m, false), { id: VIDEO, start: 10, end: 40 }, '끝까지는 담은 만큼');
  assert.equal(clipOf({ ...m, end: 12 }, true).end, 12, '담은 구간보다 길게 보이지 않는다');
  assert.equal(clipOf({ ...m, end: 10 }, false).end, 0, '끝을 모르면 영상 끝까지');
  assert.equal(clipOf({ ...m, whole: true }, false).end, 0, '통째로');
  assert.equal(readSeconds({ memo: '가'.repeat(500) }), 9, '글이 길어도 9초까지');
});

test('#3063 이야기 엮기: 처음에는 메모가 골라져 있지 않고, 고르지 않으면 요청과 책에 메모가 없으며, 고른 하나만 간다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, sentBodies = posts(p);
  const key = await plant(dev); await openTree(dev, key);
  await p.locator('#treeCare').focus(); await p.keyboard.press('Enter'); await p.locator('#care .careRow', { hasText: /^이야기책$/ }).focus(); await p.keyboard.press('Enter'); await step(p, '이야기 엮기');
  assert.equal(await p.locator('#storyMake .sbItem').count(), 3);
  assert.equal(await p.locator('#storyMake .sbPick input').count(), 2, '메모가 있는 순간에만 고르는 칸이 있다');
  assert.equal(await p.locator('#storyMake .sbPick input:checked').count(), 0, '처음에는 메모가 하나도 골라져 있지 않다');
  assert.equal(await p.locator('#storyMake .sbUse input:checked').count(), 3, '순간은 모두 골라져 있다');
  assert.doesNotMatch(await text(p, '#storyMake'), /아직 바꿀 수 없어요/);
  // Tab 은 창 안에 머문다
  for (let i = 0; i < 14; i += 1) { await p.keyboard.press(i % 5 === 4 ? 'Shift+Tab' : 'Tab'); assert.equal(await p.evaluate(() => document.getElementById('storyMake').contains(document.activeElement)), true, 'Tab ' + i); }
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('storyMake').open && document.activeElement?.id === 'treeCare', null, { timeout: 5000 });

  // 1) 고르지 않고 보내기
  await tapBook(p); await step(p, '이야기 엮기');
  await foot(p, '미리 보기').click(); await step(p, '받는 사람은 이렇게 봐요');
  let seen = await text(p, '#storyMake');
  assert.match(seen, /링크를 아는 사람은 누구나 볼 수 있어요/); assert.match(seen, /메모는 가지 않아요/); assert.doesNotMatch(seen, /비밀|첫 한마디/);
  assert.equal(sentBodies.length, 0, '미리 보기에서는 아무것도 보내지 않는다');
  await p.locator('#smSend').dblclick(); await step(p, '이야기책 링크를 만들었어요');
  const all = TREE.map((m) => m.momentKey);
  assert.deepEqual(sentBodies, [{ treeId: key, momentIds: all }], '요청에 메모 칸이 없고 한 번만 간다');
  const link = await p.locator('#storyMake .sbLink').inputValue(), id = new URL(link).searchParams.get('b');
  assert.match(link, /\/v51\/story\?b=sb\.[\w-]{43}$/);
  let row = await server.storyRepo.find({ productId: 'lovetree', bookId: id });
  assert.doesNotMatch(JSON.stringify(row.book), /비밀|첫 한마디/, '책에도 메모가 없다');
  await p.keyboard.press('Escape');

  // 2) 하나만 고르기 — 미리 본 것이 그대로 간다
  await tapBook(p); await step(p, '이야기 엮기');
  assert.equal(await p.locator('#storyMake .sbPick input:checked').count(), 0, '다시 열어도 골라져 있지 않다');
  await p.locator('#storyMake .sbPick').nth(1).click();
  assert.match(await text(p, '#storyMake .sbCount'), /메모 1개/);
  await foot(p, '미리 보기').click(); await step(p, '받는 사람은 이렇게 봐요');
  seen = await text(p, '#storyMake'); assert.match(seen, /둘째 메모-비밀/); assert.doesNotMatch(seen, /첫째 메모/);
  await p.locator('.sbFlip').click(); await p.locator('#storyRead[data-kind=preview] .srGo').waitFor();
  assert.match(await text(p, '#storyRead .srNote'), /아직 보내지 않았어요/);
  await p.locator('#storyRead .srGo').click(); await p.keyboard.press('ArrowRight');
  assert.match(await text(p, '#storyRead .srText'), /둘째 메모-비밀/);
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.getElementById('storyRead').open && document.activeElement?.classList.contains('sbFlip'), null, { timeout: 5000 });
  await p.locator('#smSend').click(); await step(p, '이야기책 링크를 만들었어요');
  assert.deepEqual(sentBodies[1], { treeId: key, momentIds: all, memoIds: ['story-moment-0002'] });
  row = await server.storyRepo.find({ productId: 'lovetree', bookId: new URL(await p.locator('#storyMake .sbLink').inputValue()).searchParams.get('b') });
  assert.deepEqual(row.book.moments.map((x) => [x.title, x.note, x.memo]), [['첫 영상', undefined, undefined], ['둘째 영상', undefined, '둘째 메모-비밀'], ['셋째 영상', undefined, undefined]]);
  await p.keyboard.press('Escape');

  // 3) 공유창에서도 들어간다
  await p.locator('#treeSend').click(); await p.locator('#shareBook').waitFor({ timeout: 10000 });
  await p.locator('#shareBook').click(); await step(p, '이야기 엮기');
  assert.equal(await p.evaluate(() => document.getElementById('share').open), false);
  assert.deepEqual(dev.errors, []);
});

test('#3063 이야기 엮기: 순간 · 차례 · 표지를 고르면 미리 본 그대로 책이 되고, 뺀 순간의 메모와 탈락한 순간은 가지 않는다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev, sentBodies = posts(p);
  const ids = ['aaaaaaaaaa1', 'bbbbbbbbbb2', 'cccccccccc3', 'dddddddddd4', 'eeeeeeeeee5'];
  const moments = ids.map((id, i) => ({ ...base, momentKey: 'story-moment-000' + (i + 1), id, start: 1, hit: 2, end: 30, note: '', memo: '메모-' + (i + 1), videoTitle: '영상 ' + (i + 1), out: i === 4 }));
  const key = await p.evaluate(async (moments) => (await account.save({ name: '고를 트리', skin: 'mind', moments })).key, moments);
  await openTree(dev, key); await tapBook(p); await step(p, '이야기 엮기');
  const item = (n) => p.locator('#storyMake .sbItem', { hasText: '영상 ' + n }), names = (sel) => p.locator(sel + ' .sbName').allInnerTexts(), count = () => text(p, '#storyMake .sbCount');
  assert.deepEqual(await names('#storyMake .sbItem'), ['영상 1', '영상 2', '영상 3', '영상 4'], '탈락한 순간은 목록에 없다');
  assert.match(await text(p, '#storyMake'), /재생할 수 없다고 표시된 순간 1개는 책에 담기지 않아요/);
  // 차례: 키보드로 옮겨도 초점이 그 단추에 남고, 끝에 닿으면 반대쪽 단추로 간다
  await item(3).locator('.sbMove[aria-label^="앞으로"]').focus(); await p.keyboard.press('Enter');
  assert.deepEqual(await names('#storyMake .sbItem'), ['영상 1', '영상 3', '영상 2', '영상 4']);
  assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), '앞으로 · 영상 3'); assert.match(await count(), /2번째 줄로 옮겼어요/);
  await p.keyboard.press('Enter'); assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), '뒤로 · 영상 3');
  await item(1).locator('.sbMove[aria-label^="맨 뒤로"]').click(); assert.deepEqual(await names('#storyMake .sbItem'), ['영상 3', '영상 2', '영상 4', '영상 1']);
  // 메모와 표지를 고른 순간을 빼면 둘 다 풀리고, 다시 넣어도 저절로 골라지지 않는다
  await item(2).locator('.sbPick').click(); await item(2).locator('.sbCoverGo').click(); assert.equal(await item(2).locator('.sbCoverGo').getAttribute('aria-pressed'), 'true');
  await item(2).locator('.sbUse').click(); assert.match(await count(), /순간 4개 가운데 3개를 넣어요.*고른 메모가 없어요/); assert.equal(await item(2).locator('.sbPick').isVisible(), false);
  await item(2).locator('.sbUse').click(); assert.equal(await item(2).locator('.sbPick input').isChecked(), false); assert.equal(await item(2).locator('.sbCoverGo').getAttribute('aria-pressed'), 'false');
  await item(2).locator('.sbUse').click();
  await item(1).locator('.sbPick').click(); await item(4).locator('.sbCoverGo').click();
  // 미리 보기에 갔다 와도 고른 것이 남는다
  await foot(p, '미리 보기').click(); await step(p, '받는 사람은 이렇게 봐요');
  assert.deepEqual(await names('#storyMake .sbPaper'), ['영상 3', '영상 4', '영상 1']); assert.equal(await p.locator('.sbPaper .sbItem', { hasText: '영상 4' }).locator('.sbMark').count(), 1);
  await foot(p, '다시 고르기').click(); await step(p, '이야기 엮기'); assert.deepEqual(await names('#storyMake .sbItem:not(.off)'), ['영상 3', '영상 4', '영상 1']);
  // 하나도 없으면 미리 보기로 갈 수 없고, 트리 차례로 되돌릴 수 있다
  await foot(p, '미리 보기').click(); await step(p, '받는 사람은 이렇게 봐요');
  await p.locator('.sbFlip').click(); await p.locator('#storyRead[data-kind=preview] .srGo').waitFor();
  assert.match(await p.locator('#storyRead .srFront').getAttribute('src'), /dddddddddd4/, '고른 표지가 앞에 온다'); await p.keyboard.press('Escape');
  await p.locator('#smSend').click(); await step(p, '이야기책 링크를 만들었어요');
  const k = (n) => 'story-moment-000' + n;
  assert.deepEqual(sentBodies, [{ treeId: key, momentIds: [k(3), k(4), k(1)], memoIds: [k(1)], coverId: k(4) }]);
  assert.doesNotMatch(await text(p, '#storyMake'), /내용이 달라졌어요/);
  const id = new URL(await p.locator('#storyMake .sbLink').inputValue()).searchParams.get('b'), row = await server.storyRepo.find({ productId: 'lovetree', bookId: id });
  assert.deepEqual([row.book.cover, row.book.moments.map((x) => [x.id, x.memo])], [k(4), [[k(3), undefined], [k(4), undefined], [k(1), '메모-1']]]);
  const guest = await page(browser, server.origin, { width: 390 }), g = guest.p;
  await guest.go('/v51/story?b=' + id); await g.locator('#storyRead .srGo').waitFor({ timeout: 20000 });
  assert.match(await g.locator('#storyRead .srFront').getAttribute('src'), /dddddddddd4/); assert.equal(await g.locator('#storyRead .srFan img').count(), 3);
  await g.locator('#storyRead .srGo').click(); assert.match(await text(g, '#storyRead .srText'), /영상 3/);
  // 표지를 고르기 전에 보낸 책은 전처럼 앞쪽 영상으로 열린다
  const old = await fakeBook(server, 4); await guest.go('/v51/story?b=' + old); await g.locator('#storyRead .srGo').waitFor({ timeout: 20000 });
  assert.deepEqual([await g.locator('#storyRead .srFan img').count(), await g.locator('#storyRead .srFront').count()], [1, 0]);
  await p.keyboard.press('Escape'); await tapBook(p); await step(p, '이야기 엮기');
  await p.locator('#storyMake button', { hasText: '모두 빼기' }).click(); assert.equal(await foot(p, '미리 보기').isDisabled(), true); assert.match(await count(), /하나 이상 골라/);
  await p.locator('#storyMake button', { hasText: '모두 넣기' }).click(); await item(4).locator('.sbMove[aria-label^="맨 앞으로"]').click();
  await p.locator('#storyMake button', { hasText: '트리 차례로' }).click(); assert.deepEqual(await names('#storyMake .sbItem'), ['영상 1', '영상 2', '영상 3', '영상 4']);
  assert.deepEqual([...dev.errors, ...guest.errors], []);
});

test('#3063 이야기책 보내기: 너무 자주 · 서른 권 · 서버 실패 · 끊김을 사실대로 알리고 다시 시도한다', opts, async (t) => {
  let broken = 0;
  const { server, browser } = await start(t, { fail: (path, method) => (method === 'POST' && path === '/api/v5/story-books' ? broken : 0) });
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  const key = await plant(dev); await openTree(dev, key);
  const toPreview = async () => { await p.evaluate(() => { document.getElementById('storyMake').close(); }); await tapBook(p); await step(p, '이야기 엮기'); await foot(p, '미리 보기').click(); await step(p, '받는 사람은 이렇게 봐요'); };
  const said = () => text(p, '#storyMake .sbTrouble');
  // 서버 실패 → 다시 시도로 성공
  await toPreview(); broken = 503; await p.locator('#smSend').click(); await p.locator('#storyMake .sbTrouble').waitFor();
  assert.match(await said(), /보내지 못했어요/); assert.equal((await server.storyRepo.countByOwner({ productId: 'lovetree', subjectId: 'subject-a' })).n, 0);
  broken = 0; await p.locator('#storyMake .sbTrouble button', { hasText: '다시 시도' }).click(); await step(p, '이야기책 링크를 만들었어요');
  // 끊김: 만들어졌는지 모른다고 적는다
  await toPreview(); await p.route('**/api/v5/story-books', (r) => r.abort()); await p.locator('#smSend').click(); await p.locator('#storyMake .sbTrouble').waitFor();
  assert.match(await said(), /만들어졌는지 알 수 없어요/); await p.unroute('**/api/v5/story-books');
  // 서른 권
  for (let i = 1; i < 30; i += 1) await fakeBook(server, i);
  await p.locator('#smSend').click(); await p.waitForFunction(() => /30권으로 가득/.test(document.querySelector('#storyMake .sbTrouble')?.textContent || ''), null, { timeout: 8000 });
  await p.locator('#storyMake .sbTrouble button', { hasText: '보낸 이야기책' }).click(); await p.locator('#storyMake .sbSent').first().waitFor();
  assert.equal(await p.locator('#storyMake .sbSent').count(), 30); assert.match(await text(p, '#storyMake .sbCount'), /30권 가운데 30권/);
  for (let i = 1; i < 30; i += 1) await server.storyRepo.remove({ productId: 'lovetree', subjectId: 'subject-a', bookId: 'sb.' + String(i).padStart(43, 'a') });
  // 한 시간에 6번: 한도에 걸릴 때까지 서버에 직접 보낸 뒤 화면에서 보낸다
  const last = await p.evaluate(async (treeId) => { let s = 0; for (let i = 0; i < 8 && s !== 429; i += 1) s = (await fetch('/api/v5/story-books', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId }) })).status; return s; }, key);
  assert.equal(last, 429);
  await toPreview(); await p.locator('#smSend').click(); await p.locator('#storyMake .sbTrouble').waitFor();
  assert.match(await said(), /한 시간에 6번까지.*\d+분쯤 뒤에/s);
  assert.deepEqual(dev.errors, []);
});

test('#3063 받은 이야기책: 손님도 열고, 신고할 수 있고, 삭제하면 열리지 않으며, 없는 책은 아는 만큼만 말한다', opts, async (t) => {
  const { server, browser } = await start(t);
  const owner = await device(browser, server.origin, { width: 1366 });
  const id = await fakeBook(server, 7, 'subject-a', { title: '받은 책', moments: [{ id: 'm1', videoId: VIDEO, start: 1, end: 9, title: '첫 영상', links: [], note: '고른 말' }, { id: 'm2', title: '글 순간', links: ['https://example.com/page'] }] });
  const hidden = await fakeBook(server, 8);
  const guest = await page(browser, server.origin, { width: 390 }), g = guest.p;
  await guest.go('/v51/story?b=' + id); await g.locator('#storyRead .srGo').waitFor({ timeout: 20000 });
  assert.equal(await text(g, '#storyRead h1'), '받은 책'); assert.equal(await g.evaluate(() => Store.nick), '', '손님');
  await g.locator('#storyRead .srGo').click(); assert.match(await text(g, '#storyRead .srText'), /고른 말/);
  await g.locator('.srArrow[aria-label="다음 순간"]').click(); assert.equal(await g.locator('.srLinks a').getAttribute('rel'), 'noopener noreferrer');
  await g.locator('.srTell').click(); assert.match(await text(g, '#storyTell'), /신고하려면 로그인/);
  await g.keyboard.press('Escape'); await g.waitForFunction(() => document.activeElement?.className === 'srTell' && document.getElementById('storyRead').open);
  await g.keyboard.press('Escape'); await g.waitForFunction(() => location.pathname === '/v51/');
  // 다른 회원의 신고
  const other = await device(browser, server.origin, { width: 390, as: 'subject-b' }), o = other.p, bodies = [];
  o.on('request', (r) => { if (r.url().endsWith('/reports')) bodies.push(JSON.parse(r.postData())); });
  await other.go('/v51/story?b=' + id); await o.locator('.srTell').click({ timeout: 20000 });
  assert.equal(await o.locator('#storyTell .sbFoot .yes').isDisabled(), true, '이유를 고르기 전에는 보낼 수 없다');
  await o.locator('.sbWhy button', { hasText: '광고 · 도배' }).click(); await o.locator('#storyTell .sbFoot .yes').click();
  await o.waitForFunction(() => /신고를 보냈어요/.test(document.getElementById('storyTell').textContent)); assert.deepEqual(bodies, [{ reason: 'spam' }]);
  // 보낸 책 목록: 물러서면 그대로, 삭제하면 링크가 열리지 않는다
  await server.storyRepo.setHidden({ productId: 'lovetree', bookId: hidden, hidden: true, at: CLOCK });
  const key = await plant(owner), w = owner.p; await openTree(owner, key);
  await tapBook(w); await step(w, '이야기 엮기'); await foot(w, '보낸 이야기책').click(); await w.locator('.sbSent').first().waitFor();
  const mine = w.locator('.sbSent', { hasText: '받은 책' });
  assert.match(await w.locator('.sbSent', { hasText: '책 8' }).innerText(), /운영센터에서 가린 책/); assert.match(await text(w, '#storyMake'), /삭제하면 이미 보낸 링크도 열리지 않아요/);
  await mine.locator('button', { hasText: '열어 보기' }).click(); await w.locator('#storyRead[data-kind=mine] .srGo').waitFor(); await w.keyboard.press('Escape');
  await w.waitForFunction(() => !document.getElementById('storyRead').open && document.activeElement?.textContent === '열어 보기');
  await mine.locator('.sbDel').click(); await w.locator('#askNo').click(); assert.ok(await server.storyRepo.find({ productId: 'lovetree', bookId: id }), '취소하면 남는다');
  await mine.locator('.sbDel').click(); assert.match(await text(w, '#askText'), /이미 보낸 링크도 열리지 않고/); await w.locator('#askYes').click();
  await w.waitForFunction(() => /삭제했어요/.test(document.querySelector('#storyMake .sbSaid')?.textContent || '')); assert.equal(await mine.count(), 0);
  for (const bad of [id, hidden, 'sb.' + 'z'.repeat(43), 'nope']) {
    await guest.go('/v51/story?b=' + bad); await g.locator('#storyRead .sbTrouble').waitFor({ timeout: 20000 });
    assert.equal(await g.locator('#storyRead .sbTrouble p').innerText(), '이야기책을 찾을 수 없어요.', bad.slice(0, 6));
  }
  await g.locator('#storyRead .sbTrouble button').click(); await g.waitForFunction(() => location.pathname === '/v51/');
  // 서버 실패는 없는 책이라고 하지 않는다
  await g.route('**/api/v5/story-books/*', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"x"}}' }));
  const left = await fakeBook(server, 9); await guest.go('/v51/story?b=' + left); await g.locator('#storyRead .sbTrouble').waitFor({ timeout: 20000 });
  assert.match(await text(g, '#storyRead .sbTrouble'), /열지 못했어요/); await g.unroute('**/api/v5/story-books/*');
  await g.locator('#storyRead .sbTrouble button', { hasText: '다시 시도' }).click(); await g.locator('#storyRead .srGo').waitFor();
  assert.deepEqual([...owner.errors, ...guest.errors, ...other.errors], []);
});

test('#3063 이야기책 재생: 5초쯤에 넘어가고, 멈추면 넘어가지 않고, 볼 수 없는 영상은 알리고, 움직임을 줄이면 저절로 넘기지 않는다', opts, async (t) => {
  const { server, browser } = await start(t);
  const moments = [1, 2, 3].map((n) => ({ id: 'm' + n, videoId: ['aaaaaaaaaa1', 'bbbbbbbbbb2', 'cccccccccc3'][n - 1], start: 10, end: n === 1 ? 11 : 40, title: '영상 ' + n, links: [] }));
  const id = await fakeBook(server, 5, 'subject-a', { title: '재생 책', moments });
  const g = await page(browser, server.origin, { width: 1366 }), { p } = g, at = () => p.evaluate(() => Storybook.at);
  const open = async () => { await g.go('/v51/story?b=' + id); await p.locator('#storyRead .srGo').waitFor({ timeout: 20000 }); await p.locator('#storyRead .srGo').click(); };
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  await open(); assert.equal(await p.evaluate(() => window.__yt.players.at(-1).opts.host), 'https://www.youtube-nocookie.com', '유튜브 공식 재생기');
  await p.waitForFunction(() => Storybook.at === 2, null, { timeout: 5000 });
  const t0 = Date.now(); await p.waitForFunction(() => Storybook.at === 3, null, { timeout: 9000 }); const took = Date.now() - t0;
  assert.ok(took > 4000 && took < 7500, '빠르게는 5초쯤: ' + took);
  // 멈춤 · 앞 · 뒤
  await p.locator('.srHold').click(); assert.equal(await p.locator('.srHold').getAttribute('aria-label'), '이어 보기');
  await p.waitForTimeout(6000); assert.equal(await at(), 3, '멈추면 넘어가지 않는다');
  await p.locator('.srArrow[aria-label="이전 순간"]').click(); assert.equal(await at(), 2); await p.waitForTimeout(300);
  assert.equal(await p.locator('.srSlot iframe').count(), 0, '멈춘 채 옮기면 틀지 않는다');
  await p.locator('.srHold').click(); await p.locator('.srSlot iframe').waitFor({ state: 'attached' }); assert.equal(await p.locator('.srHold').getAttribute('aria-label'), '멈춤');
  // 끝까지: 담은 구간만큼(30초) 튼다
  await p.locator('.srPace button', { hasText: '끝까지' }).click(); await p.waitForTimeout(6500); assert.equal(await at(), 2, '끝까지는 5초에 넘어가지 않는다');
  await p.locator('.srPace button', { hasText: '빠르게' }).click();
  // 볼 수 없는 영상
  for (const [code, say] of [[100, /삭제되었거나 비공개/], [150, /여기에서 틀 수 없어요/], [5, /틀지 못했어요/]]) {
    await p.evaluate((code) => { window.__yt.fail = ['cccccccccc3']; window.__yt.failCode = code; }, code);
    await p.keyboard.press('ArrowLeft'); await p.evaluate(() => { while (Storybook.at < 3) document.querySelector('.srArrow:last-child').click(); });
    await p.locator('.srHelp .srLine').first().waitFor(); assert.match(await text(p, '.srHelp'), say, String(code));
  }
  await p.waitForTimeout(1500); assert.equal(await at(), 3, '알린 채로 머문다');
  await p.evaluate(() => { window.__yt.fail = null; }); await p.locator('.srHelp button', { hasText: '다시 시도' }).click(); await p.locator('.srSlot iframe').waitFor({ state: 'attached' });
  await p.evaluate(() => { window.__yt.fail = true; }); await p.keyboard.press('ArrowLeft'); await p.locator('.srHelp button', { hasText: '다음으로' }).click(); assert.equal(await at(), 3);
  await p.locator('.srHelp button', { hasText: '다음으로' }).click(); await p.locator('.srEnd').waitFor();
  // 움직임 줄이기
  await p.emulateMedia({ reducedMotion: 'reduce' }); await open();
  await p.locator('.srHelp p').waitFor({ timeout: 5000 }); assert.match(await text(p, '.srHelp'), /다음 단추로 넘겨/);
  await p.waitForTimeout(1500); assert.equal(await at(), 1, '저절로 넘기지 않는다'); assert.equal(await p.locator('.srHold').getAttribute('aria-label'), '이 장면 다시 보기');
  await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.srSlot iframe') && location.pathname === '/v51/');
  assert.deepEqual(g.errors, []);
});

test('#3063 나의 공간에서 보낸 이야기책 목록을 연다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, go = p.locator('#spStory'), shots = process.env.LT_STORY_SHOTS;
  // 트리가 하나도 없어도 단추가 있고, 보낸 책이 없으면 없다고 한다
  await dev.go('/v51/space'); await p.locator('#spMore').click({ timeout: 20000 }); assert.equal(await go.innerText(), '보낸 이야기책'); await go.click(); await step(p, '보낸 이야기책');
  assert.match(await text(p, '#storyMake'), /아직 보낸 이야기책이 없어요/); await p.keyboard.press('Escape');
  await fakeBook(server, 1); await plant(dev);
  for (const width of [360, 390, 768, 1366]) {
    await p.setViewportSize({ width, height: 800 }); await dev.go('/v51/space'); await p.locator('#spMore').click({ timeout: 20000 }); await go.waitFor();
    if (shots) await p.screenshot({ path: shots + '/' + width + '-space.png' });
    const box = await go.boundingBox(); assert.ok(box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width, width + ' ' + JSON.stringify(box));
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + ' 넘침');
    const hits = await p.evaluate(auditHitOwners, { within: '#spMenu' }); assert.deepEqual([hits.small, hits.misses], [[], []], width + ' 누름 칸');
    await go.click(); await p.locator('.sbSent').first().waitFor(); assert.equal(await p.locator('.sbSent').count(), 1);
    await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('storyMake').open && document.activeElement?.id === 'spMore');
  }
  assert.deepEqual(dev.errors, []);
});

// 글자 대비 4.5(큰 글자 3): 바탕이 비치면 겹쳐 셈한다. 그림 위 번호표는 제 바탕이 있다.
const faint = (p, sel) => p.evaluate((sel) => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const c = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1), lum = (v) => { const f = v.slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const bad = [];
  for (const e of document.querySelectorAll(sel + ' *')) {
    if (!e.getClientRects().length || e.closest(':disabled,svg,.srSaid') || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const s = getComputedStyle(e), layers = []; for (let n = e; n; n = n.parentElement) { const b = rgba(getComputedStyle(n).backgroundColor); layers.push(b); if (b[3] === 1) break; }
    let bg = [255, 255, 255, 1]; for (const b of layers.reverse()) bg = over(b, bg);
    const paints = (s.backgroundImage.match(/rgba?\([^)]*\)/g) || []).map((v) => over(rgba(v), bg));      // 노란 단추는 물들임(gradient)이라 그 색마다 잰다
    const r = Math.min(...(paints.length ? paints : [bg]).map((g) => { const a = lum(over(rgba(s.color), g)), b = lum(g); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); })), size = parseFloat(s.fontSize), need = size >= 24 || size >= 18.66 && +s.fontWeight >= 700 ? 3 : 4.5;
    if (r < need) bad.push(e.className + ' ' + e.textContent.slice(0, 14) + ' ' + r.toFixed(2));
  }
  return bad;
}, sel);

test('#3063 이야기책 화면: 360·390·768·1366, 밝고 어두운 화면에서 누름 칸 44px · 넘침 0 · 대비', opts, async (t) => {
  const { server, browser } = await start(t);
  const long = '아주 길고 오래 기억하고 싶은 이름을 가진 트리의 이야기책 제목이 두 줄을 넘어가는 때';
  const id = await fakeBook(server, 3, 'subject-a', { title: long, moments: [{ id: 'm1', videoId: VIDEO, start: 1, end: 9, title: long, links: ['https://example.com/' + 'long'.repeat(40)], note: long, memo: (long + ' ').repeat(12) }] });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await plant(dev, long.slice(0, 40)), shots = process.env.LT_STORY_SHOTS;
  const look = async (sel, tag) => {
    await p.mouse.move(0, 0); await p.waitForTimeout(120);
    if (shots) await p.screenshot({ path: shots + '/' + tag.replaceAll(' ', '-') + '.png' });
    const box = await p.evaluate((sel) => { const d = document.querySelector(sel), b = d.getBoundingClientRect(), out = []; for (const e of d.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (r.width && !e.closest('.srFan,.srSaid') && (r.right > b.right + 1 || r.left < b.left - 1)) out.push(e.className || e.tagName); } return { out, over: d.scrollWidth - d.clientWidth, doc: document.documentElement.scrollWidth - innerWidth }; }, sel);
    assert.deepEqual([box.out, box.over <= 0, box.doc <= 0], [[], true, true], tag + ' 넘침 ' + JSON.stringify(box));
    const hits = await p.evaluate(auditHitOwners, { within: sel });
    assert.ok(hits.count > 0, tag); assert.deepEqual([hits.small, hits.misses], [[], []], tag + ' 누름 칸');
    assert.deepEqual(await faint(p, sel), [], tag + ' 대비');
  };
  for (const width of [360, 390, 768, 1366]) {
    await p.setViewportSize({ width, height: width < 768 ? 780 : 900 }); await openTree(dev, key);
    for (const theme of ['dark', 'light']) {
      const tag = width + ' ' + theme; await p.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, theme);
      if (shots) await p.screenshot({ path: shots + '/' + width + '-' + theme + '-tree.png' });
      const go = await p.locator(width > 760 ? '#treeCare' : '#treeBook').evaluate((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e, '::after'), n = (v) => (s.content === 'none' ? 0 : parseFloat(v) || 0); return { x: r.left + n(s.left), width: r.width - n(s.left) - n(s.right), height: r.height - n(s.top) - n(s.bottom) }; }); assert.ok(go.width >= 44 && go.height >= 44 && go.x >= 0 && go.x + go.width <= width, tag + ' 들어가는 단추 ' + JSON.stringify(go));
      await tapBook(p); await step(p, '이야기 엮기'); await look('#storyMake', tag + ' pick');
      await p.locator('.sbPick').first().click(); await p.locator('.sbCoverGo').first().click(); await p.locator('.sbUse').last().click(); await look('#storyMake', tag + ' picked'); await foot(p, '미리 보기').click(); await step(p, '받는 사람은 이렇게 봐요'); await look('#storyMake', tag + ' preview');
      await foot(p, '다시 고르기').click(); await step(p, '이야기 엮기'); await foot(p, '보낸 이야기책').click(); await p.locator('.sbSent').first().waitFor(); await look('#storyMake', tag + ' sent');
      await p.keyboard.press('Escape');
    }
    await dev.go('/v51/story?b=' + id); await p.locator('#storyRead .srGo').waitFor({ timeout: 20000 }); await look('#storyRead', width + ' book cover');
    await p.locator('#storyRead .srGo').click(); await p.waitForTimeout(200); await look('#storyRead', width + ' book page');
    await p.keyboard.press('ArrowRight'); await look('#storyRead', width + ' book end');
    await p.locator('.srTell').click(); await p.locator('.sbWhy button').last().click(); await look('#storyTell', width + ' report');
  }
  assert.deepEqual(dev.errors, []);
});
