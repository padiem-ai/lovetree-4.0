import { settle, settleRects } from './helpers/v5-steady-2840.mjs';
import { setAt } from './helpers/v51-mine.mjs';
// #3063 #3213 러브트리 5.1 이야기책: 엮기(누구 · 언제 · 어디서 · 몇 장면) · 보내기(표지 · 메모) · 받은 책 · 보낸 책 · 재생.
// 서버 규칙은 실제 코드(server/v5-story-book-service.js)와 메모리 저장소가 답하고, 유튜브는 대역이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, page, device, auditHitOwners, launchV5BrowserWithYouTubeFake, Down } from './helpers/v5-server-2840.mjs';
import { createV5StoryBookService, STORY_LIMITS, storyPages } from '../server/v5-story-book-service.js';
import { readStoredDocument } from '../server/workspace-service.js';
import { createMemoryV5StoryBooksRepo } from '../server/testing/memory-v5-story-books-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { snapshot, clipOf, readSeconds, bytesOf, LIMITS } from '../public/v51/storybook-model.mjs';
import { gather, volumes, ends, span, often, short } from '../public/v51/story-weave.mjs';
import { TT, ttUrl } from './helpers/tiktok-fake-791.mjs';
import { tapBook } from './helpers/v5-server-2840-tree.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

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
  const AT = Date.UTC(2026, 9, 1, 3);
  const extras = { moments: { m1: { start: 3.456, end: 1, memo: '줄\n바꿈\u200b' + '나'.repeat(2100), shape: '하트', at: AT }, m2: { shape: '별', vertical: true }, m4: { memo: '같은 글', whole: true, shape: '없는 느낌', at: 12.5 }, m5: { memo: '고르지 않은 메모' }, m6: { start: -3, end: 99999, memo: 'data:image/png;base64,aa', vertical: false, at: 0 }, m7: { out: true, memo: '탈락 메모', shape: '멋짐', at: AT } } };
  const repo = createMemoryV5StoryBooksRepo();
  const sources = async book => (await repo.find({ productId: 'lovetree', bookId: book.bookId })).book.moments.map(m => m.from);
  const service = createV5StoryBookService({
    repo, productId: 'lovetree', communityRepo: createMemoryCommunityRepo(), extrasRepo: { get: async () => extras },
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
    // #3213 73-9: 트리 번호 하나로 보내는 전의 요청의 책에는 느낌 · 세로 · 담은 날이 없다. 그 값은 (트리, 순간) 짝으로 만든 책에만 들어간다.
    assert.deepEqual([sent.moments.map((x) => x.id), sent.moments.some((x) => 'shape' in x || 'vertical' in x || 'at' in x)], [['m1', 'm2', 'm3', 'm4', 'm5'], false]);
    assert.deepEqual(await sources(sent), ['m1', 'm2', 'm4', 'm5', 'm6'].map(id => 'tree1:' + id));
  }
  // 고른 순간 · 차례 · 표지도 서버와 같다. 탈락(m7)과 담을 것이 없는 순간(m3)은 골라도 빠진다.
  const order = ['m6', 'm7', 'm2', 'm3', 'm1'], memoIds = ['m1', 'm7', 'm4'];
  const sent = (await service.send({ subjectId: 'subject-a', body: { treeId: 'tree1', momentIds: order, memoIds, coverId: 'm1' } })).book;
  const mine = snapshot(stored, extras, memoIds, { order, cover: 'm1' });
  assert.deepEqual({ title: mine.title, moments: mine.moments, cover: mine.cover }, { title: sent.title, moments: sent.moments, cover: sent.cover });
  assert.deepEqual([sent.moments.map((x) => x.id), sent.cover, mine.left, mine.outs], [['m1', 'm2', 'm3'], 'm3', 1, 1]);
  assert.deepEqual(await sources(sent), ['m6', 'm2', 'm1'].map(id => 'tree1:' + id));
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

const DAY = 864e5, D0 = Date.UTC(2026, 9, 1, 3);
const how = { whoOf: (m) => m.people || [], hit: (id, who) => who.includes(id), mood: (m) => ['하트', '별', '물방울', '멋짐', '귀여움'].indexOf(m.shape) < 0 ? 5 : ['하트', '별', '물방울', '멋짐', '귀여움'].indexOf(m.shape), now: D0 + 60 * DAY };
const mm = (n, more = {}) => ({ momentKey: 'k' + n, id: 'video' + n, start: 1, hit: 3, end: 9, whole: false, out: false, note: '', memo: '', shape: '', at: D0 + n * DAY, ...more });

test('#3213 72 이야기 엮는 셈: 날짜 · 사람 · 느낌으로만 고르고, 없는 날짜를 지어내지 않으며, 적으면 적은 대로다', () => {
  const none = { who: null, days: 0, from: '', to: '', tree: '', n: 12 };
  const trees = [{ key: 'a', moments: [mm(3, { people: ['뷔'] }), mm(1, { people: ['뷔'], memo: '첫 메모' }), mm(1, { momentKey: 'same', people: ['뷔'] }), mm(9, { out: true })] }, { key: 'b', moments: [mm(2, { people: ['RM'] }), mm(5, { at: undefined, people: ['뷔'] }), mm(6, { kind: 'photo' }), mm(7, { kind: 'link', openUrl: 'https://example.com/a', people: ['뷔'] })] }];
  const all = gather(trees, { ...none, who: [] }, how); assert.deepEqual(all.items.map((x) => x.m.momentKey), ['k1', 'k2', 'k3', 'k7', 'k5'], '날짜 차례, 날짜를 모르는 것은 맨 뒤. 탈락 · 겹친 것 · 올린 사진은 없다');
  assert.equal(all.items.at(-1).at, 0, '없는 날짜는 0 으로 남는다'); assert.deepEqual(ends(all.items), [D0 + DAY, D0 + 7 * DAY]);
  const top = gather(trees, none, how); assert.deepEqual([top.who, top.items.length], [['뷔'], 4], '처음에는 가장 많이 담은 한 사람');
  assert.deepEqual(gather(trees, { ...none, who: [], tree: 'b' }, how).items.map((x) => x.m.momentKey), ['k2', 'k7', 'k5']);
  assert.deepEqual(gather(trees, { ...none, who: [], days: 'pick', from: '2026-10-03', to: '2026-10-04' }, how).items.map((x) => x.m.momentKey), ['k2', 'k3'], '기간을 고르면 날짜를 모르는 순간은 넣지 않는다');
  assert.equal(gather(trees, { ...none, who: ['없는 사람'] }, how).items.length, 0);
  // 몇 장면만이면 무작위로 뽑는다. 늘 같은 수를 주면 메모가 있는 것 → 느낌을 정한 것 차례로 잘 뽑히고, 보이는 차례는 날짜 차례다
  const many = [{ key: 'c', moments: Array.from({ length: 24 }, (_, i) => mm(i, { memo: i % 4 === 2 ? '메모 ' + i : '', shape: i % 4 === 1 ? '별' : '' })) }], six = gather(many, { ...none, who: [], n: 6 }, how, () => 0.5);
  assert.deepEqual(six.items.map((x) => x.memo), [2, 6, 10, 14, 18, 22].map((n) => '메모 ' + n)); assert.deepEqual(six.items[0].alts.map((x) => x.m.momentKey), ['k3', 'k1', 'k4', 'k0', 'k5', 'k7', 'k8', 'k9', 'k11', 'k12', 'k13', 'k15'], '다른 순간은 가까운 날부터 열둘');
  assert.equal(new Set(Array.from({ length: 30 }, () => gather(many, { ...none, who: [], n: 6 }, how).items.map((x) => x.m.momentKey).join())).size > 1, true, '뽑을 때마다 달라진다'); assert.equal(gather(many, { ...none, who: [], n: 6 }, { ...how, gone: (id) => id !== 'video2' && id !== 'video3' }).items.length, 2, '볼 수 없는 영상은 뺀다');
  // 장은 날짜를 모두 알 때만 넷으로, 많으면 여러 권
  assert.deepEqual(volumes(six.items, 6)[0].map((x) => x.part), [0, 0, 1, 2, 2, 3]); assert.deepEqual(volumes(all.items, 12)[0].map((x) => x.part), [-1, -1, -1, -1, -1]);
  const big = Array.from({ length: 60 }, (_, i) => ({ at: D0 + i * DAY })); assert.deepEqual(volumes(big, 0).map((v) => v.length), [20, 20, 20]); assert.equal(volumes(big, 24).length, 1);
  assert.deepEqual([span(big), span(big.slice(0, 10)), span([{ at: 0 }])], [['months', 2], ['days', 10], null]);
  // 자주 쓴 말: 두 번 넘게 적은 말만, 사람 이름은 뺀다
  assert.deepEqual(often([{ memo: '뷔 무대에서 웃음' }, { memo: '무대에서 또' }, { memo: '' }], '뷔'), { word: '무대에서', at: [0, 1] }); assert.equal(often([{ memo: '하나' }, { memo: '둘' }]), null);
  // 짧게: 20초까지는 그대로, 길면 마음이 움직인 때 둘레
  const cut = (m, q = true) => short({ m: { start: 10, hit: 40, end: 30, whole: false, ...m }, memo: '' }, q);
  assert.deepEqual(cut({}), { start: 10, end: 30, cut: false }); assert.deepEqual(cut({ end: 100 }), { start: 36, end: 51, cut: true }); assert.deepEqual(cut({ end: 100 }, false), { start: 10, end: 100, cut: false });
  assert.deepEqual(cut({ whole: true, end: 0 }), { start: 10, end: 0, cut: false }, '통째로는 끝을 모른다');
});

const read = (p, sel) => p.locator('#storyRead ' + sel), ask = (p, name) => p.locator('#storyRead .stAsk button', { hasText: name });
const cover = (p) => p.waitForFunction(() => document.querySelector('#storyRead .st-cover'), null, { timeout: 15000 });
const weave = async (p) => { await tapBook(p); await cover(p); };
const toSend = async (p) => { await read(p, '.stLine').first().click(); await read(p, '.stPhotos button').first().waitFor(); };
// 보내면 디자인처럼 공유 창으로 이어진다
const sentLink = async (p) => { await p.locator('#share[open]').waitFor({ timeout: 15000 }); return new URL(await p.evaluate(() => Share.url)).searchParams.get('b'); };
// 멈춤은 디자인에 없어 화면에 보이지 않고 자판 · 낭독기로만 쓴다
const hold = (p) => p.evaluate(() => document.querySelector('.srHold').click());
const jump = (p, n) => p.evaluate((n) => { while (Storybook.at < n) document.querySelector('.srArrow:last-child').click(); }, n);
// 초점이 있는 것의 끝 클래스와 검은 테두리의 굵기(그리지 않으면 0)
const ring = (p) => p.evaluate(() => { const a = document.activeElement, s = getComputedStyle(a); return [String(a.className).split(' ').pop(), s.outlineStyle === 'none' ? 0 : parseFloat(s.outlineWidth)]; });

test('#3213 72-1 · 73-7 이야기책 표지 기간은 넓은 화면에서 글자 크기의 1.35배 높이다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 });
  const key = await plant(dev);
  await openTree(dev, key);
  await weave(dev.p);
  const check = async () => {
    for (const [width, height] of [[1366, 900], [768, 1024]]) {
      await dev.p.setViewportSize({ width, height });
      const row = read(dev.p, '.stTitle p').first();
      await row.waitFor({ state: 'visible' });
      const size = await row.evaluate((e) => [getComputedStyle(e).fontSize, getComputedStyle(e).lineHeight]);
      assert.deepEqual(size, ['19px', '25.65px'], `${width} × ${height}`);
    }
  };
  await check();
  const id = await fakeBook(server, 7);
  await dev.go('/v51/story?b=' + id);
  await cover(dev.p);
  await check();
});

test('#3213 72 이야기 엮기: 메모는 나에게만 보이고, 처음 값은 영상만이며, 고르지 않으면 요청과 책에 메모가 없다. 뺀 쪽은 순간도 메모도 가지 않는다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, sentBodies = posts(p), wires = [];
  p.on('request', (r) => { if (r.method() !== 'GET') wires.push(r.url() + ' ' + (r.postData() || '')); });
  const key = await plant(dev); await openTree(dev, key); wires.length = 0;
  await p.locator('#treeCare').focus(); await p.keyboard.press('Enter'); await p.locator('#care .careRow', { hasText: /^이야기책$/ }).focus(); await p.keyboard.press('Enter'); await cover(p);
  assert.equal((await ring(p))[1], 3, '자판으로 열면 초점이 간 단추에 검은 테두리가 보인다');
  for (let i = 0; i < 9; i += 1) { await p.keyboard.press(i % 5 === 4 ? 'Shift+Tab' : 'Tab'); assert.equal(await p.evaluate(() => document.getElementById('storyRead').contains(document.activeElement)), true, 'Tab ' + i); }
  await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('storyRead').open && document.activeElement?.id === 'treeCare', null, { timeout: 5000 });

  // 책 안에서는 내 속마음이 쓴 그대로 보이고, 메모가 없으면 없다고 한다. 여러 번 적은 말은 이 화면에서만 센다
  // 마우스로 열고 펼치면 초점은 옮겨 가도 검은 테두리는 그리지 않는다
  await weave(p); assert.equal((await ring(p))[1], 0, '마우스로 열면 테두리가 없다'); await read(p, '.srGo').click(); assert.deepEqual(await ring(p), ['srArrow', 0], '마우스로 펼쳐도 테두리가 없다');
  assert.equal(await p.locator('#storyRead .st-part').count(), 0, '날짜를 모르면 장을 나누지 않는다'); assert.equal(await text(p, '#storyRead .stSay blockquote'), '첫째 메모-비밀');
  await read(p, '.stWord').click(); assert.equal(await text(p, '#storyRead .stSay blockquote'), '둘째 메모-비밀'); assert.match(await text(p, '#storyRead .stWord'), /‘메모’ 2번째|‘비밀’ 2번째/);
  await p.evaluate(() => document.querySelector('.srArrow:last-child').click()); assert.equal(await text(p, '#storyRead .stSay blockquote'), '속마음 없이 담은 순간');
  assert.deepEqual(wires, [], '책을 넘겨 보는 동안 아무것도 보내지 않는다');

  // 1) 영상만 보내기: 단추 차례는 디자인대로 [속마음도 함께] 다음이 [영상만 보내기]다. 처음 초점은 판에 있어 Enter 만으로는 아무것도 보내지 않는다
  await p.keyboard.press('ArrowRight'); await read(p, '.stEnd').waitFor(); assert.match(await text(p, '#storyRead .stEnd'), /이야기는 계속돼요[\s\S]*멈춘 순간[\s\S]*자주 쓴 말 · 2번/);
  await read(p, '.stEnd .stGo').click(); await read(p, '.stPhotos button').first().waitFor();
  await p.keyboard.press('Enter'); assert.deepEqual(await p.evaluate(() => [document.activeElement.className, ...[...document.querySelectorAll('.stAsk :is(.stGo,.stLine)')].map((b) => b.className + ' ' + b.textContent)]), ['stCover', 'stGo 속마음도 함께', 'stLine 영상만 보내기']); assert.match(await text(p, '#storyRead .stAsk'), /속마음 2개가 책에 들어 있어요[\s\S]*누구나 볼 수 있어요/);
  assert.doesNotMatch(await text(p, '#storyRead .stAsk'), /트리를 하나 만들어|으로 보여요/, '트리를 만들지 않고, 책 이름은 엮은 제목이다'); assert.deepEqual(sentBodies, []);
  assert.equal(await text(p, '#storyRead .stAsk .stDates'), '담은 날과 느낌도 함께 보여요', '어느 단추를 누르기 전에도 읽을 수 있다');
  assert.doesNotMatch(await text(p, '#storyRead .stAsk'), /한마디/, '한마디가 함께 간다는 글은 없다. 메모가 있는 순간의 한마디는 책에 싣지 않는다');
  await ask(p, '영상만 보내기').click(); let id = await sentLink(p); const all = TREE.map((m) => m.momentKey), pairOf = (momentId, more = {}) => ({ treeId: key, momentId, ...more }), dress = { title: '내가 사랑한 순간들', who: '나', art: { cover: 0, photos: [] } };
  assert.deepEqual(sentBodies, [{ moments: all.map((k) => pairOf(k)), ...dress }], '트리 하나의 책도 (트리, 순간) 짝으로 가고, 메모 표시가 없으며, 한 번만 간다');
  let row = await server.storyRepo.find({ productId: 'lovetree', bookId: id }); assert.doesNotMatch(JSON.stringify(row.book), /비밀|첫 한마디/, '책에도 메모가 없다');
  assert.doesNotMatch(wires.filter((w) => !w.includes('/auth/')).join('\n'), /비밀|자주 쓴|"word"/, '어떤 요청에도 메모와 자주 쓴 말이 없다');
  await p.keyboard.press('Escape'); assert.equal(await p.evaluate(() => document.getElementById('storyRead').open), true, 'Esc 는 판부터 닫는다');

  // 2) 메모가 있는 첫 쪽을 빼고 [속마음도 함께]: 남은 메모만 간다
  await p.evaluate(() => { while (Storybook.at > 1) document.querySelector('.srArrow').click(); }); await read(p, '.stOff').click(); assert.equal(await text(p, '#storyRead .stOff'), '뺀 쪽 · 다시 넣기');
  await p.evaluate(() => { while (Storybook.at) document.querySelector('.srArrow').click(); }); await toSend(p); assert.match(await text(p, '#storyRead .stAsk'), /속마음 1개가/); assert.equal(await read(p, '.stAsk .stDates').count(), 1);
  await ask(p, '속마음도 함께').click(); id = await sentLink(p);
  assert.deepEqual(sentBodies[1], { moments: [pairOf(all[1], { memo: true }), pairOf(all[2])], ...dress }, '메모 글은 가지 않고, 메모가 있는 순간에만 함께 보낸다는 표시가 간다');
  row = await server.storyRepo.find({ productId: 'lovetree', bookId: id }); assert.deepEqual(row.book.moments.map((x) => [x.title, x.note, x.memo]), [['둘째 영상', undefined, '둘째 메모-비밀'], ['셋째 영상', undefined, undefined]]);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape');

  // 3) 공유창에서도 들어간다
  await p.locator('#treeSend').click(); await p.locator('#shareBook').waitFor({ timeout: 10000 }); await p.locator('#shareBook').click(); await cover(p);
  assert.equal(await p.evaluate(() => document.getElementById('share').open), false); assert.deepEqual(dev.errors, []);
});

test('#3213 72 이야기 엮기: 여러 트리에서 모아 고르고, 다른 순간으로 바꾸고, 트리를 만들지 않고 보내며, 나만 보는 트리로 둔다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev, sentBodies = posts(p);
  const make = (name, pre, n, more = {}) => p.evaluate(async ({ name, moments }) => (await account.save({ name, skin: 'mind', moments })).key, { name, moments: Array.from({ length: n }, (_, i) => ({ ...base, momentKey: 'story-' + pre + '-000' + i, id: pre + 'aaaaaaaa' + i, start: 1, hit: 2, end: 9, note: '', memo: pre + ' 메모 ' + i, videoTitle: pre + ' 영상 ' + i, at: Date.UTC(2026, 9, 1 + i * 2 + (pre === 'BB' ? 1 : 0), 3), ...more })) });
  const a = await make('첫 트리', 'AA', 5), b = await make('둘째 트리', 'BB', 5);
  await dev.go('/v51/space'); await p.waitForFunction(() => Store.nick && Store.trees.length === 2, null, { timeout: 20000 }); await p.evaluate(() => void Storybook.weave()); await cover(p);
  assert.match(await text(p, '#storyRead h1'), /^내가 사랑한 10일$/); assert.match(await text(p, '#storyRead .stPickGo'), /모두 · 처음부터 · 10장면/);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  // 고르는 창: 트리 · 몇 장면. 맞는 것이 모자라면 엮을 수 없다고 한다
  await read(p, '.stPickGo').click(); await p.locator('.stSet select').selectOption({ label: '둘째 트리 · 5' }); assert.match(await text(p, '.stSum'), /순간 5개 가운데 5장면/);
  await p.locator('.stChip', { hasText: '직접 고르기' }).click(); await p.locator('.stSet input[aria-label="끝나는 날"]').fill('2026-10-02'); await p.locator('.stSet input[aria-label="시작하는 날"]').fill('2026-10-01');
  await p.waitForFunction(() => /1개뿐이에요/.test(document.querySelector('.stSum').textContent)); assert.equal(await ask(p, '이대로 엮기').isDisabled(), true);
  await p.locator('.stChip', { hasText: '처음부터' }).click(); await ask(p, '이대로 엮기').click(); await p.waitForFunction(() => /5장면/.test(document.querySelector('#storyRead .stPickGo').textContent));
  await toSend(p); assert.doesNotMatch(await text(p, '#storyRead .stAsk'), /여러 트리/); await p.locator('.stPhotos button').nth(3).click(); await ask(p, '영상만 보내기').click(); let id = await sentLink(p);
  assert.deepEqual(sentBodies, [{ moments: [0, 1, 2, 3, 4].map((i) => ({ treeId: b, momentId: 'story-BB-000' + i })), title: '내가 사랑한 9일', who: '나', art: { cover: 0, photos: [3] } }], '표지 사진은 책 안의 자리로 간다');
  assert.deepEqual((({ title, cover, art }) => [title, cover, art])((await server.storyRepo.find({ productId: 'lovetree', bookId: id })).book), ['내가 사랑한 9일', 'm4', { cover: 0, photos: ['m4'] }]);
  const guest = await page(browser, server.origin, { width: 390 }), g = guest.p; await guest.go('/v51/story?b=' + id); await g.locator('#storyRead .srGo').waitFor({ timeout: 20000 });
  assert.equal(await text(g, '#storyRead h1'), '내가 사랑한 9일', '받은 책의 이름은 엮은 제목이다');
  assert.match(await g.locator('.stFan .stFront').getAttribute('src'), /BBaaaaaaaa3/, '첫 번째로 고른 사진이 받은 책의 부채 맨 앞에 선다'); assert.deepEqual([await g.locator('.stFan img:not(.stFace)').count(), await g.locator('.stFan .stFace').count(), await g.locator('#storyRead canvas').count()], [5, 1, 0]);
  assert.equal(await g.locator('#storyRead .stLine,#storyRead .stPickGo').count(), 0, '받은 책의 첫 장에는 [펼치기]만');
  await p.keyboard.press('Escape');
  // 모든 트리에서 8장면만: 다른 순간으로 바꿀 수 있다
  await read(p, '.stPickGo').click(); await p.locator('.stSet select').selectOption({ label: '모든 트리' }); await p.locator('.stChip', { hasText: /^8$/ }).click(); await ask(p, '이대로 엮기').click(); await p.waitForFunction(() => /8장면/.test(document.querySelector('#storyRead .stPickGo').textContent));
  await read(p, '.srGo').click(); assert.match(await text(p, '#storyRead .stPart'), /1장\s+처음 멈춘 날/);
  await p.evaluate(() => { const next = () => document.querySelector('.srArrow:last-child').click(); while (!document.querySelector('.stSwap')) next(); }); const before = await text(p, '#storyRead .stSay blockquote'); await read(p, '.stSwap').click(); assert.notEqual(await text(p, '#storyRead .stSay blockquote'), before);
  // 여러 트리의 책도 트리를 새로 만들지 않고 (트리, 순간) 짝으로 보낸다. 고르지 않은 메모는 책에 없다
  await p.evaluate(() => { while (Storybook.at) document.querySelector('.srArrow').click(); }); await toSend(p); assert.doesNotMatch(await text(p, '#storyRead .stAsk'), /트리를 하나 만들어/); await ask(p, '영상만 보내기').click(); id = await sentLink(p);
  // 열 장면 가운데 여덟을 무작위로 뽑으므로 며칠인지는 뽑을 때마다 다르다
  const wove = sentBodies.at(-1), stored = (await server.storyRepo.find({ productId: 'lovetree', bookId: id })).book;
  assert.deepEqual([Object.keys(wove).sort(), wove.moments.length, [...new Set(wove.moments.map((x) => x.treeId))].sort(), wove.moments.some((x) => 'memo' in x), wove.title], [['art', 'moments', 'title', 'who'], 8, [a, b].sort(), false, wove.title]);
  assert.deepEqual([stored.title, storyPages(stored).map((x) => x.id)], [wove.title, [1, 2, 3, 4, 5, 6, 7, 8].map((n) => 'm' + n)]); assert.doesNotMatch(JSON.stringify(stored), /메모/); assert.match(wove.title, /^내가 사랑한 \d+일$/);
  assert.deepEqual(await p.evaluate((name) => [Store.trees.length, Store.trees.some((t) => t.name === name)], wove.title), [2, false], '보낼 때 트리가 생기지 않는다');
  // [트리로 두기]는 이 책의 순간으로 나만 보는 트리를 하나 만든다. 메모는 메모로만 남고 한마디로 옮기지 않는다
  await p.keyboard.press('Escape'); await read(p, '.srGo').click(); await p.evaluate(() => { while (!document.querySelector('.stEnd')) document.querySelector('.srArrow:last-child').click(); });
  await read(p, '.stEnd .stLine').first().click(); await p.waitForFunction(() => location.pathname === '/v51/tree' && new URLSearchParams(location.search).get('t'), null, { timeout: 15000 });
  const made = await p.evaluate((name) => Store.trees.filter((t) => t.name === name).map((t) => ({ key: t.key, open: !!t.open, notes: t.moments.map((m) => m.note), memos: t.moments.map((m) => m.memo) })), wove.title);
  assert.deepEqual([made.length, made[0].open, made[0].notes.join(''), made[0].memos.every((m) => /메모/.test(m)), new URL(p.url()).searchParams.get('t')], [1, false, '', true, made[0].key]);
  assert.equal(await p.evaluate(() => Store.trees.length), 3); assert.deepEqual([...dev.errors, ...guest.errors], []);
});

// 이야기책이 만드는 트리는 [새 트리]를 [모두]로 둔 사람의 것도 공개하지 않는다(북마크 · 재생목록과 같다). 여러 트리의 책을 보낼 때에는 트리를 만들지 않는다.
test('#3213 72 이야기책이 만드는 트리는 [새 트리]를 [모두]로 둔 사람의 것도 나만 보기로 남는다: 여러 트리 책은 트리 없이 보내고 · 트리로 두기 · 받은 책의 이 영상들 담기', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev, sentBodies = posts(p);
  const three = (pre) => Array.from({ length: 3 }, (_, i) => ({ ...base, momentKey: 'keep-' + pre + '-000' + i, id: pre + 'aaaaaaaa' + i, start: 1, hit: 2, end: 9, note: '', memo: pre + ' 메모 ' + i, videoTitle: pre + ' 영상 ' + i, at: Date.UTC(2026, 9, 1 + i * 2 + (pre === 'BB' ? 1 : 0), 3) }));
  const plain = (d, name, pre) => d.p.evaluate(async ({ name, moments }) => (await account.save({ name, skin: 'mind', moments })).key, { name, moments: three(pre) });
  // 서버 값 셋: 공개 범위 · 그 트리의 공개 주소 수 · 둘러보기 소개
  const state = async (d, subjectId, key) => [(await d.p.evaluate((k) => account.treeVisibility(k), key)).visibility, (await d.p.evaluate(() => account.listMyShares())).filter((s) => s.treeId === key).length, (await server.discoverRepo.get({ productId: 'lovetree', subjectId, treeId: key })).discover];
  // 내 메뉴의 설정에서 [새 트리]를 [모두]로 바꾼다
  const allOpen = async (d) => {
    await d.go('/v51/'); await d.p.waitForFunction(() => typeof Store === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await setAt(d.p, 'open');
    await d.p.locator('#mine .mnPick', { hasText: '새 트리' }).getByRole('button', { name: '모두' }).click(); await d.p.locator('#mine .mnX').click();
  };
  const toEnd = (q) => q.evaluate(() => { while (!document.querySelector('.stEnd')) document.querySelector('.srArrow:last-child').click(); });
  const landed = async (q) => { await q.waitForFunction(() => location.pathname === '/v51/tree' && new URLSearchParams(location.search).get('t'), null, { timeout: 15000 }); return new URL(q.url()).searchParams.get('t'); };
  const a = await plain(dev, '첫 트리', 'AA'); await allOpen(dev); const b = await plain(dev, '둘째 트리', 'BB');
  assert.deepEqual([await state(dev, 'subject-a', a), await state(dev, 'subject-a', b)], [['private', 0, false], ['public', 1, true]], '설정이 켜져 있다: 그 뒤에 심은 보통 트리는 공개 주소와 둘러보기 소개까지 켜진다');
  // (가) 여러 트리로 엮은 책을 보낸다: 트리를 새로 만들지 않고 두 트리의 (트리, 순간) 짝으로 보낸다
  const treeCount = async () => readStoredDocument((await server.repo.load({ productId: 'lovetree', subjectId: 'subject-a' })).doc).state.trees.length;
  await dev.go('/v51/space'); await p.waitForFunction(() => Store.nick && Store.trees.length === 2, null, { timeout: 20000 }); await p.evaluate(() => void Storybook.weave()); await cover(p);
  await toSend(p); assert.doesNotMatch(await text(p, '#storyRead .stAsk'), /트리를 하나 만들어/); await ask(p, '영상만 보내기').click(); const id = await sentLink(p);
  assert.deepEqual([[...new Set(sentBodies.at(-1).moments.map((x) => x.treeId))].sort(), 'treeId' in sentBodies.at(-1), await treeCount()], [[a, b].sort(), false, 2], '보낼 때 트리가 생기지 않는다');
  // (나) [트리로 두기]: 이 책의 순간으로 트리를 하나 만든다
  await dev.go('/v51/space'); await p.waitForFunction(() => Store.nick && Store.trees.length === 2, null, { timeout: 20000 }); await p.evaluate(() => void Storybook.weave()); await cover(p);
  await read(p, '.srGo').click(); await toEnd(p); assert.equal(await text(p, '#storyRead .stEnd .stLine >> nth=0'), '트리로 두기'); await read(p, '.stEnd .stLine').first().click(); const kept = await landed(p);
  assert.deepEqual([[a, b].includes(kept), await treeCount()], [false, 3], '트리를 새로 만들었다');
  // (다) 받은 책에서 [이 영상들 담기]: 다른 회원도 [새 트리]를 [모두]로 두었다
  const other = await device(browser, server.origin, { width: 390, as: 'subject-b' }), o = other.p; await allOpen(other);
  const theirs = await plain(other, '친구가 심은 트리', 'CC'); assert.deepEqual(await state(other, 'subject-b', theirs), ['public', 1, true], '이 회원도 설정이 켜져 있다');
  await other.go('/v51/story?b=' + id); await o.locator('#storyRead .srGo').click({ timeout: 20000 }); await toEnd(o); assert.equal(await text(o, '#storyRead .stEnd .stLine >> nth=0'), '이 영상들 담기'); await o.locator('#storyRead .stEnd .stLine').first().click(); const taken = await landed(o);
  assert.notEqual(taken, theirs);
  assert.deepEqual({ kept: await state(dev, 'subject-a', kept), taken: await state(other, 'subject-b', taken) }, { kept: ['private', 0, false], taken: ['private', 0, false] }, '두 트리 모두 나만 보기이고, 공개 주소도 둘러보기 소개도 없다');
  assert.deepEqual([await state(dev, 'subject-a', a), await state(dev, 'subject-a', b)], [['private', 0, false], ['public', 1, true]], '있던 트리의 공개 범위는 그대로다');
  assert.deepEqual([...dev.errors, ...other.errors], []);
});

test('#3063 이야기책 보내기: 너무 자주 · 서른 권 · 서버 실패 · 끊김을 사실대로 알리고 다시 시도한다', opts, async (t) => {
  let broken = 0;
  const { server, browser } = await start(t, { fail: (path, method) => (method === 'POST' && path === '/api/v5/story-books' ? broken : 0) });
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  const key = await plant(dev); await openTree(dev, key);
  const again = async () => { await p.evaluate(() => { for (const id of ['share', 'storyMake', 'storyRead']) document.getElementById(id)?.close(); }); await weave(p); await toSend(p); };
  const go = () => ask(p, '영상만 보내기').click(), said = () => text(p, '#storyRead .stAsk .sbTrouble');
  await again(); broken = 503; await go(); await read(p, '.sbTrouble').waitFor(); assert.match(await said(), /보내지 못했어요/); assert.equal((await server.storyRepo.countByOwner({ productId: 'lovetree', subjectId: 'subject-a' })).n, 0);
  broken = 0; await read(p, '.sbTrouble button').filter({ hasText: '다시 시도' }).click(); await sentLink(p);
  // 끊김: 만들어졌는지 모른다고 적는다
  await again(); await p.route('**/api/v5/story-books', (r) => r.abort()); await go(); await read(p, '.sbTrouble').waitFor(); assert.match(await said(), /만들어졌는지 알 수 없어요/); await p.unroute('**/api/v5/story-books');
  // 서른 권
  for (let i = 1; i < 30; i += 1) await fakeBook(server, i);
  await go(); await p.waitForFunction(() => /30권으로 가득/.test(document.querySelector('#storyRead .sbTrouble')?.textContent || ''), null, { timeout: 8000 });
  await read(p, '.sbTrouble button').filter({ hasText: '보낸 이야기책' }).click(); await p.locator('#storyMake .sbSent').first().waitFor();
  assert.equal(await p.locator('#storyMake .sbSent').count(), 30); assert.match(await text(p, '#storyMake .sbCount'), /30권 가운데 30권/);
  for (let i = 1; i < 30; i += 1) await server.storyRepo.remove({ productId: 'lovetree', subjectId: 'subject-a', bookId: 'sb.' + String(i).padStart(43, 'a') });
  // 한 시간에 6번: 한도에 걸릴 때까지 서버에 직접 보낸 뒤 화면에서 보낸다
  const last = await p.evaluate(async (treeId) => { let s = 0; for (let i = 0; i < 8 && s !== 429; i += 1) s = (await fetch('/api/v5/story-books', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId }) })).status; return s; }, key);
  assert.equal(last, 429); await again(); await go(); await read(p, '.sbTrouble').waitFor(); assert.match(await said(), /한 시간에 6번까지.*\d+분쯤 뒤에/s);
  assert.deepEqual(dev.errors, []);
});

test('#3135 공유 주소로 내 책을 열면 신고 메뉴가 없고 다른 회원에게는 보인다', opts, async t => {
  const { server, browser } = await start(t);
  const bookId = await fakeBook(server, 41);
  for (const width of [390, 1366]) {
    for (const as of ['subject-a', 'subject-b']) {
      const d = await device(browser, server.origin, { width, as });
      await d.go('/v51/story?b=' + bookId);
      await d.p.locator('#storyRead .srGo').waitFor({ timeout: 20000 });
      assert.equal(await d.p.locator('#storyRead .sfDots:visible').count(), as === 'subject-a' ? 0 : 1);
      assert.deepEqual(d.errors, []);
      await d.ctx.close();
    }
  }
});

test('#3063 받은 이야기책: 손님도 열고, [⋯] 안에서 신고할 수 있고, 삭제하면 열리지 않으며, 없는 책은 아는 만큼만 말한다', opts, async (t) => {
  const { server, browser } = await start(t);
  const owner = await device(browser, server.origin, { width: 1366 });
  const id = await fakeBook(server, 7, 'subject-a', { title: '받은 책', moments: [{ id: 'm1', videoId: VIDEO, start: 1, end: 9, title: '첫 영상', links: [], note: '고른 말' }, { id: 'm2', title: '글 순간', links: ['https://example.com/page'] }] });
  const hidden = await fakeBook(server, 8);
  const guest = await page(browser, server.origin, { width: 390 }), g = guest.p;
  await guest.go('/v51/story?b=' + id); await g.locator('#storyRead .srGo').waitFor({ timeout: 20000 });
  assert.equal(await text(g, '#storyRead h1'), '받은 책'); assert.equal(await g.evaluate(() => Store.nick), '', '손님');
  await g.locator('#storyRead .srGo').click(); assert.match(await text(g, '#storyRead .srText'), /고른 말/); assert.doesNotMatch(await text(g, '#storyRead'), /\d{4}\. \d|속마음 없이|처음 멈춘 날/, '모르는 날짜와 까닭을 적지 않는다');
  await g.locator('.srArrow[aria-label="다음 순간"]').click(); assert.equal(await g.locator('.srLinks a').getAttribute('rel'), 'noopener noreferrer');
  await g.locator('#storyRead .sfDots').click(); assert.doesNotMatch(await text(g, '#storyTell'), /로그인해야/); await g.locator('#storyTell .sfRow').click(); assert.match(await text(g, '#storyTell'), /신고하려면 로그인/);
  await g.keyboard.press('Escape'); await g.waitForFunction(() => document.activeElement?.classList.contains('sfDots') && document.getElementById('storyRead').open);
  await g.keyboard.press('Escape'); await g.waitForFunction(() => location.pathname === '/v51/');
  // 다른 회원의 신고와 [이 영상들 담기]
  const other = await device(browser, server.origin, { width: 390, as: 'subject-b' }), o = other.p, bodies = [];
  o.on('request', (r) => { if (r.url().endsWith('/reports')) bodies.push(JSON.parse(r.postData())); });
  await other.go('/v51/story?b=' + id); await o.locator('#storyRead .sfDots').click({ timeout: 20000 }); await o.locator('#storyTell .sfRow').click();
  assert.equal(await o.locator('#storyTell .sbFoot .yes').isDisabled(), true, '이유를 고르기 전에는 보낼 수 없다');
  await o.locator('.sbWhy button', { hasText: '광고 · 도배' }).click(); await o.locator('#storyTell .sbFoot .yes').click();
  await o.waitForFunction(() => /신고를 보냈어요/.test(document.getElementById('storyTell').textContent)); assert.deepEqual(bodies, [{ reason: 'spam' }]); await o.keyboard.press('Escape');
  await o.locator('#storyRead .srGo').click(); await jump(o, 3); await o.locator('.stEnd .stLine').first().click(); await o.waitForFunction(() => location.pathname === '/v51/tree', null, { timeout: 15000 });
  assert.deepEqual(await o.evaluate(() => Store.trees.map((t) => [t.name, t.moments.map((m) => [m.id, m.note, m.memo])])), [['받은 책', [[VIDEO, '', '']]]], '남의 글은 내 순간으로 옮기지 않는다');
  // 보낸 책 목록: 물러서면 그대로, 삭제하면 링크가 열리지 않는다
  await server.storyRepo.setHidden({ productId: 'lovetree', bookId: hidden, hidden: true, at: CLOCK });
  const w = owner.p; await owner.go('/v51/space'); await w.waitForFunction(() => Store.nick, null, { timeout: 20000 }); await w.evaluate(() => void Storybook.sent()); await w.locator('.sbSent').first().waitFor();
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

test('#3063 이야기책 재생: 담은 구간이 끝나면 넘어가고, 멈추면 넘어가지 않고, 볼 수 없는 영상은 알리고, 움직임을 줄이면 저절로 넘기지 않는다', opts, async (t) => {
  const { server, browser } = await start(t);
  const moments = [1, 2, 3].map((n) => ({ id: 'm' + n, videoId: ['aaaaaaaaaa1', 'bbbbbbbbbb2', 'cccccccccc3'][n - 1], start: 10, end: [11, 40, 10][n - 1], ...(n === 3 ? { whole: true, start: 0, end: 0 } : {}), title: '영상 ' + n, links: [] }));
  const id = await fakeBook(server, 5, 'subject-a', { title: '재생 책', moments });
  const g = await page(browser, server.origin, { width: 1366 }), { p } = g, at = () => p.evaluate(() => Storybook.at), players = () => p.evaluate(() => window.__yt.players.filter((x) => !x.destroyed).length);
  const open = async () => { await g.go('/v51/story?b=' + id); await p.locator('#storyRead .srGo').waitFor({ timeout: 20000 }); await p.locator('#storyRead .srGo').click(); };
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  await open(); assert.equal(await p.evaluate(() => window.__yt.players.at(-1).opts.host), 'https://www.youtube-nocookie.com', '유튜브 공식 재생기');
  await p.waitForFunction(() => Storybook.at === 2, null, { timeout: 5000 }); await p.locator('.srSlot iframe').waitFor({ state: 'attached' }); assert.equal(await players(), 1, '재생기는 하나다');
  // 짧게: 30초 구간은 마음이 움직인 때 둘레 15초만. [끝까지 보기]를 누르면 끊지 않는다
  assert.equal(await p.locator('.stLong').isVisible(), true); await p.evaluate(() => makePlayer.last.seek(24)); await p.waitForFunction(() => Storybook.at === 3, null, { timeout: 5000 });
  // 통째로 담은 긴 영상(60초)은 앞의 25초만
  await p.waitForFunction(() => makePlayer.last.playing() && makePlayer.last.time > 0.3, null, { timeout: 5000 }); await p.evaluate(() => makePlayer.last.seek(20)); await p.locator('.stLong').waitFor(); await p.locator('.stLong').click();
  await p.evaluate(() => makePlayer.last.seek(27)); await p.waitForTimeout(900); assert.equal(await at(), 3, '끝까지 보기를 누르면 25초에 넘어가지 않는다'); assert.equal(await p.locator('.stLong').count(), 0);
  // 멈춤 · 앞 · 뒤
  await hold(p); assert.equal(await p.locator('.srHold').getAttribute('aria-label'), '이어 보기');
  await p.locator('.srArrow[aria-label="이전 순간"]').click(); assert.equal(await at(), 2); await p.waitForTimeout(300); assert.equal(await p.locator('.srSlot iframe').count(), 0, '멈춘 채 옮기면 틀지 않는다');
  await hold(p); await p.locator('.srSlot iframe').waitFor({ state: 'attached' }); assert.equal(await p.locator('.srHold').getAttribute('aria-label'), '멈춤');
  // 담은 그대로: 담은 구간만큼(30초) 튼다
  await p.locator('.stPace button', { hasText: '담은 그대로' }).click(); await p.waitForFunction(() => makePlayer.last.playing() && makePlayer.last.time > 10.2, null, { timeout: 5000 }); await p.evaluate(() => makePlayer.last.seek(30)); await p.waitForTimeout(900); assert.equal(await at(), 2, '담은 그대로는 15초에 넘어가지 않는다'); assert.equal(await p.locator('.stLong').isVisible(), false);
  await p.locator('.stPace button', { hasText: '짧게' }).click();
  // 소리: 끄면 크기가 0, 켜면 전 크기로
  await p.locator('.stMute').click(); assert.deepEqual([await text(p, '.stMute'), await p.evaluate(() => Volume.now)], ['소리 켜기', 0]); await p.locator('.stMute').click(); assert.equal(await p.evaluate(() => Volume.now), 100);
  // 볼 수 없는 영상
  for (const [code, say] of [[100, /삭제되었거나 비공개/], [150, /여기에서 틀 수 없어요/], [5, /틀지 못했어요/]]) {
    await p.evaluate((code) => { window.__yt.fail = ['cccccccccc3']; window.__yt.failCode = code; }, code);
    await p.keyboard.press('ArrowLeft'); await jump(p, 3);
    await p.locator('.srHelp .srLine').first().waitFor(); assert.match(await text(p, '.srHelp'), say, String(code));
  }
  await p.waitForTimeout(1500); assert.equal(await at(), 3, '알린 채로 머문다');
  await p.evaluate(() => { window.__yt.fail = null; }); await p.locator('.srHelp button', { hasText: '다시 시도' }).click(); await p.locator('.srSlot iframe').waitFor({ state: 'attached' });
  await p.evaluate(() => { window.__yt.fail = true; }); await p.keyboard.press('ArrowLeft'); await p.locator('.srHelp button', { hasText: '다음으로' }).click(); assert.equal(await at(), 3);
  await p.locator('.srHelp button', { hasText: '다음으로' }).click(); await p.locator('.srEnd').waitFor(); await p.evaluate(() => { window.__yt.fail = null; });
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

// 확정 디자인의 색이 4.5 에 못 미치는 곳. 색을 바꾸지 않고 보고하기로 했다(#3213 73). 다른 곳이 더 생기면 시험이 떨어진다.
const FAINT = /^( ?(짧게|담은 그대로) |none |stArrow|stNo |stOff |stPart|\s*[1-4]장 )/;

test('#3063 이야기책 화면: 360·390·768·1366, 밝고 어두운 화면에서 누름 칸 44px · 넘침 0 · 대비 · 재생기 200px 이상에 덮인 것 없음', opts, async (t) => {
  const { server, browser } = await start(t);
  const long = '아주 길고 오래 기억하고 싶은 이름을 가진 트리의 이야기책 제목이 두 줄을 넘어가는 때';
  const id = await fakeBook(server, 3, 'subject-b', { title: long, moments: [{ id: 'm1', videoId: VIDEO, start: 1, end: 9, title: long, links: ['https://example.com/' + 'long'.repeat(40)], note: long, memo: (long + ' ').repeat(12) }] });
  // 표지 · 느낌 · 담은 날이 있는 받은 책: 첫 장의 기간 줄과 부채, 장을 나누는 쪽, 느낌과 날짜가 적힌 쪽
  const got = await fakeBook(server, 4, 'subject-a', { title: long, who: '나', cover: 'm2', art: { cover: 1, photos: ['m2'] }, moments: [1, 2, 3, 4].map((n) => ({ id: 'm' + n, videoId: VIDEO, start: n, end: 9, title: long, links: [], memo: long, shape: ['하트', '별', '물방울', '멋짐'][n - 1], at: Date.UTC(2026, 9, n, 3), ...(n === 2 ? { vertical: true } : {}) })) });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await plant(dev, long.slice(0, 40)), shots = process.env.LT_STORY_SHOTS;
  const low = new Set(), HOLD = /^ ?(멈춤|이어 보기|이 장면 다시 보기)/;
  const look = async (sel, tag) => {
    await p.mouse.move(0, 0); await settleRects(p, [sel], { label: tag + ' 자리' });
    if (shots) await p.screenshot({ path: shots + '/' + tag.replaceAll(' ', '-') + '.png' });
    const box = await p.evaluate((sel) => { const d = document.querySelector(sel), b = d.getBoundingClientRect(), out = []; for (const e of d.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (r.width && !e.closest('.stFan,.srSaid,.stPhotos,.stChips,.slRow') && (r.right > b.right + 1 || r.left < b.left - 1)) out.push(e.className || e.tagName); } return { out, over: d.scrollWidth - d.clientWidth, doc: document.documentElement.scrollWidth - innerWidth }; }, sel);
    assert.deepEqual([box.out, box.over <= 0, box.doc <= 0], [[], true, true], tag + ' 넘침 ' + JSON.stringify(box));
    const hits = await p.evaluate(auditHitOwners, { within: sel });
    assert.ok(hits.count > 0, tag); assert.deepEqual([hits.small.filter((x) => !HOLD.test(x)), hits.misses.filter((x) => !HOLD.test(x.name))], [[], []], tag + ' 누름 칸');
    for (const x of await faint(p, sel)) if (!FAINT.test(x)) low.add(x);
  };
  const film = async (tag) => assert.deepEqual(await p.evaluate(() => { const f = document.querySelector('.srSlot iframe').getBoundingClientRect(), bad = []; if (f.width < 200 || f.height < 200) bad.push(f.width + 'x' + f.height); for (const [x, y] of [[0.02, 0.02], [0.98, 0.02], [0.5, 0.5], [0.02, 0.98], [0.98, 0.98]]) if (document.elementFromPoint(f.left + f.width * x, f.top + f.height * y)?.tagName !== 'IFRAME') bad.push('덮임 ' + x + ',' + y); return bad; }), [], tag + ' 재생기');
  for (const width of [360, 390, 768, 1366]) {
    await p.setViewportSize({ width, height: width < 768 ? 780 : 900 }); await openTree(dev, key);
    for (const theme of width === 390 || width === 1366 ? ['dark', 'light'] : ['light']) {
      const tag = width + ' ' + theme; await p.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, theme);
      const go = await p.locator(width <= 760 ? '#pkMore' : '#treeCare').evaluate((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e, '::after'), n = (v) => (s.content === 'none' ? 0 : parseFloat(v) || 0); return { x: r.left + n(s.left), width: r.width - n(s.left) - n(s.right), height: r.height - n(s.top) - n(s.bottom) }; }); assert.ok(go.width >= 44 && go.height >= 44 && go.x >= 0 && go.x + go.width <= width, tag + ' 들어가는 단추 ' + JSON.stringify(go));
      await weave(p); await look('#storyRead', tag + ' own cover'); await read(p, '.stPickGo').click(); await look('#storyRead .stAsk', tag + ' picker'); await p.keyboard.press('Escape');
      await toSend(p); await look('#storyRead .stAsk', tag + ' send'); await p.keyboard.press('Escape'); await read(p, '.srGo').click(); await look('#storyRead', tag + ' part');
      await jump(p, 2); await p.locator('.srSlot iframe').waitFor({ state: 'attached' }); await hold(p); await look('#storyRead', tag + ' own page'); await film(tag);
      await p.evaluate(() => { while (!document.querySelector('.stEnd')) document.querySelector('.srArrow:last-child').click(); }); await look('#storyRead', tag + ' own end'); await p.keyboard.press('Escape');
    }
    await dev.go('/v51/story?b=' + id); await p.locator('#storyRead .srGo').waitFor({ timeout: 20000 }); await look('#storyRead', width + ' book cover');
    await p.locator('#storyRead .srGo').click(); await hold(p); await look('#storyRead', width + ' book page');
    await p.keyboard.press('ArrowRight'); await look('#storyRead', width + ' book end');
    await p.locator('#storyRead .sfDots').click(); await look('#storyTell', width + ' more'); await p.locator('#storyTell .sfRow').click(); await p.locator('.sbWhy button').last().click(); await look('#storyTell', width + ' report');
    for (const theme of width === 390 || width === 1366 ? ['dark', 'light'] : ['light']) {
      const tag = width + ' ' + theme + ' got';
      await dev.go('/v51/story?b=' + got); await p.locator('#storyRead .srGo').waitFor({ timeout: 20000 }); await p.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, theme);
      assert.match(await text(p, '#storyRead .stTitle p >> nth=0'), /^2026\. 10\. 1 ~ 2026\. 10\. 4$/); await p.locator('#storyRead .stFan .stFront').waitFor(); await look('#storyRead', tag + ' cover');
      await p.locator('#storyRead .srGo').click(); assert.equal(await p.locator('#storyRead .st-part').count(), 1, tag + ' 장을 나누는 쪽'); await look('#storyRead', tag + ' part');
      await jump(p, 2); await hold(p); assert.match(await text(p, '#storyRead .stMeta'), /^설렘 · 2026\. 10\. 1$/); await look('#storyRead', tag + ' page');
    }
  }
  assert.deepEqual([[...low], dev.errors], [[], []], '대비 · 오류');
});

// #3213 73-7 · 73-9: 받은 책은 확정 디자인의 received() 처럼 엮은 제목 · 기간 줄 · 쪽마다 느낌과 날짜 · 장 나눔으로 열린다.
// 첫 장은 디자인처럼 카드 부채와 캐릭터다. 표지 그림은 오가지 않고, 첫 번째로 고른 사진의 순간이 부채의 맨 앞에 선다. 메모가 있는 쪽에는 메모만 나온다.
test('#3213 73 받은 책: 엮은 제목 · 기간 줄 · 쪽마다 느낌과 날짜 · 장 나눔 · 부채 맨 앞의 고른 사진 · 메모만 나오는 쪽. 전의 요청으로 만든 책과 날짜가 없는 옛 책도 전처럼 열린다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev, sentBodies = posts(p), AT = Date.UTC(2026, 9, 1, 3);
  // 유튜브 그림 대신 영상마다 색이 다른 그림을 준다. 보내는 창의 표지에 어느 사진이 들어갔는지가 그림에 드러난다
  const shots = (q) => q.route(/^https:\/\/i\.ytimg\.com\/vi\/[^/]+\//, (route) => {
    const id = /\/vi\/([^/]+)\//.exec(route.request().url())[1]; let n = 0; for (const c of id) n = (n * 31 + c.charCodeAt(0)) % 360;
    return route.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="hsl(${n} 70% 50%)"/><circle cx="${40 + n % 200}" cy="90" r="40" fill="#fff"/></svg>` });
  });
  const drawn = (q, sel) => q.waitForFunction((sel) => { const c = document.querySelector(sel); return c?.specs ? c.toDataURL() : ''; }, sel, { timeout: 20000 }).then((h) => h.jsonValue());
  const make = (name, pre, more) => p.evaluate(async ({ name, moments }) => (await account.save({ name, skin: 'mind', moments })).key, { name, moments: [0, 1, 2].map((i) => ({ ...base, momentKey: 'story-' + pre + '-000' + i, id: pre + 'aaaaaaaa' + i, start: 1, hit: 2, end: 9, note: '', memo: pre + ' 나비야 메모 ' + i, videoTitle: pre + ' 영상 ' + i, ...more[i] })) });
  await shots(p);
  const a = await make('느낌 트리', 'CC', [{ shape: '하트', at: AT, note: '숨은 한마디' }, { vertical: true, at: AT + DAY }, { shape: '별', at: AT + 2 * DAY }]);
  const b = await make('다른 트리', 'DD', [{ at: AT + 3 * DAY }, { shape: '별', at: AT + 4 * DAY }, { at: AT + 5 * DAY }]);
  const trees = async () => readStoredDocument((await server.repo.load({ productId: 'lovetree', subjectId: 'subject-a' })).doc).state.trees.length;
  const guest = await page(browser, server.origin, { width: 390 }), g = guest.p; await shots(g);
  const open = async (id) => { await guest.go('/v51/story?b=' + id); await g.locator('#storyRead .srGo').waitFor({ timeout: 20000 }); };
  // 첫 장에서 끝까지 한 번에 넘기며 쪽마다 적힌 것을 모은다(넘기는 사이에 저절로 넘어가지 않게 화면 안에서 한 번에 돈다)
  const walk = () => g.evaluate(() => {
    const out = [], q = (sel) => document.querySelector('#storyRead ' + sel); q('.srGo').click();
    for (;;) {
      const kind = q('.stPage').className.replace('stPage st-', '').split(' ')[0];
      out.push({ kind, meta: q('.stMeta')?.textContent || '', quote: [...q('.stPage').querySelectorAll('.stSay blockquote')].map((b) => b.textContent).join(' / '), part: (q('.stPart')?.innerText || '').replace(/\s+/g, ' ').trim(), word: q('.stWord')?.textContent || '' });
      if (kind === 'end') return out; q('.srArrow:last-child').click();
    }
  });

  // 1) 두 트리에서 엮은 책을 표지와 사진을 골라 보낸다. 트리는 생기지 않고, 표지 사진은 유튜브 순간만 고를 수 있다
  await dev.go('/v51/space'); await p.waitForFunction(() => Store.nick && Store.trees.length === 2, null, { timeout: 20000 }); await p.evaluate(() => void Storybook.weave()); await cover(p);
  assert.equal(await text(p, '#storyRead h1'), '내가 사랑한 6일'); await toSend(p);
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#storyRead .stPhotos button')].map((x) => x.dataset.i)), ['0', '1', '2', '3', '4', '5']);
  const third = '#storyRead .stPick button:nth-child(3) canvas', bare = await drawn(p, third);
  await read(p, '.stPick button').nth(2).click(); await read(p, '.stPhotos button').nth(4).click(); await read(p, '.stPhotos button').nth(1).click();
  await p.waitForFunction(([sel, was]) => { const c = document.querySelector(sel); return c?.specs && c.toDataURL() !== was; }, [third, bare], { timeout: 20000, polling: 250 });      // 고른 사진이 그림을 바꾼다
  assert.equal(await text(p, '#storyRead .stAsk .stDates'), '담은 날과 느낌도 함께 보여요'); await ask(p, '영상만 보내기').click(); const id = await sentLink(p); await p.waitForFunction(() => /^data:image\/jpeg/.test(document.getElementById('sharePic').src));
  const order = [['CC', 0], ['CC', 1], ['CC', 2], ['DD', 0], ['DD', 1], ['DD', 2]];
  assert.deepEqual(sentBodies, [{ moments: order.map(([pre, i]) => ({ treeId: pre === 'CC' ? a : b, momentId: 'story-' + pre + '-000' + i })), title: '내가 사랑한 6일', who: '나', art: { cover: 2, photos: [4, 1] } }]);
  const row = (await server.storyRepo.find({ productId: 'lovetree', bookId: id })).book;
  assert.deepEqual([row.title, row.who, row.art, row.cover, storyPages(row).map((x) => [x.id, x.shape, x.vertical, x.at])], ['내가 사랑한 6일', '나', { cover: 2, photos: ['m5', 'm2'] }, 'm5',
    [['m1', '하트', undefined, AT], ['m2', undefined, true, AT + DAY], ['m3', '별', undefined, AT + 2 * DAY], ['m4', undefined, undefined, AT + 3 * DAY], ['m5', '별', undefined, AT + 4 * DAY], ['m6', undefined, undefined, AT + 5 * DAY]]]);
  assert.doesNotMatch(JSON.stringify(row), /메모|한마디/); assert.equal(await trees(), 2, '보낼 때 트리가 생기지 않는다');

  // 2) 받은 사람(손님): 엮은 제목, 첫 날 ~ 끝 날, 카드 부채와 캐릭터, 장 넷, 쪽마다 느낌과 날짜. 메모는 고르지 않았으므로 영상 제목만
  await open(id);
  // 검은 테두리는 자판을 쓰는 동안에만 보인다. 링크로 막 열었을 때와 손가락으로 펼치고 넘길 때는 초점만 옮기고 테두리는 그리지 않는다
  assert.deepEqual(await ring(g), ['srGo', 0], '링크로 막 연 첫 장'); await g.locator('#storyRead .srGo').tap(); assert.deepEqual(await ring(g), ['srArrow', 0], '손가락으로 펼친 뒤');
  await g.locator('#storyRead .srArrow:last-child').tap(); assert.deepEqual(await ring(g), ['srArrow', 0], '손가락으로 넘긴 뒤');
  await g.keyboard.press('Tab'); assert.equal((await ring(g))[1], 3, '자판으로 옮기면 테두리가 보인다'); await g.keyboard.press('Shift+Tab'); assert.deepEqual(await ring(g), ['srArrow', 3]);
  await g.locator('#storyRead .srArrow:last-child').tap(); assert.deepEqual(await ring(g), ['srArrow', 0], '다시 손가락으로 누르면 사라진다');
  await open(id);
  assert.deepEqual([await text(g, '#storyRead h1'), await text(g, '#storyRead .stTitle p >> nth=0'), await g.locator('#storyRead .stTitle button').count()], ['내가 사랑한 6일', '2026. 10. 1 ~ 2026. 10. 6', 1]);
  assert.deepEqual([await g.locator('.stFan img:not(.stFace)').count(), await g.locator('.stFan .stFace').count(), await g.locator('#storyRead canvas').count()], [5, 1, 0], '첫 장은 카드 부채와 캐릭터다. 표지 그림은 그리지 않는다');
  assert.match(await g.locator('.stFan .stFront').getAttribute('src'), /DDaaaaaaaa1/, '첫 번째로 고른 사진(책의 다섯째 순간)이 부채의 맨 앞에 선다');
  assert.deepEqual((await walk()).map((x) => [x.kind, x.part || x.meta, x.quote, x.word]), [
    ['part', '1장 처음 멈춘 날', '', ''], ['one', '설렘 · 2026. 10. 1', 'CC 영상 0', ''], ['one', '2026. 10. 2', 'CC 영상 1', ''],
    ['part', '2장 자꾸 돌아온 순간', '', ''], ['one', '웃음 · 2026. 10. 3', 'CC 영상 2', ''],
    ['part', '3장 더 좋아진 날', '', ''], ['one', '2026. 10. 4', 'DD 영상 0', ''], ['one', '웃음 · 2026. 10. 5', 'DD 영상 1', ''],
    ['part', '4장 지금', '', ''], ['one', '2026. 10. 6', 'DD 영상 2', ''], ['end', '', '', '']
  ]);
  assert.match(await text(g, '#storyRead .stEnd'), /6\s*멈춘 순간[\s\S]*웃음\s*가장 많이 느낀 마음 · 2번[\s\S]*나도 내 이야기 엮기[\s\S]*이 영상들 담기[\s\S]*처음부터/); assert.doesNotMatch(await text(g, '#storyRead'), /메모/);
  assert.equal(await g.locator('#storyRead .stBar i[data-cut]').count(), 4, '아래 막대도 장마다 갈라진다');

  // 3) 속마음도 함께 보낸 책: 받은 사람이 메모와 자주 쓴 말을 본다. 메모가 있는 쪽에는 메모만 나오고 그 순간의 한마디는 나오지 않는다.
  //    누구의 이야기인지(나)도 함께 가서, 그 말로 시작하는 낱말(나비야)은 보낸 사람의 책에서처럼 세지 않는다
  await p.keyboard.press('Escape'); await toSend(p); await ask(p, '속마음도 함께').click(); const withMemo = await sentLink(p);
  assert.deepEqual([sentBodies[1].moments.every((x) => x.memo === true), sentBodies[1].who, sentBodies[1].art], [true, '나', { cover: 2, photos: [] }]);
  await open(withMemo); assert.deepEqual((await walk()).filter((x) => x.kind === 'one').slice(0, 2).map((x) => [x.meta, x.quote, x.word]), [['설렘 · 2026. 10. 1', 'CC 나비야 메모 0', '‘메모’ 1번째'], ['2026. 10. 2', 'CC 나비야 메모 1', '‘메모’ 2번째']]);
  const sentMemo = (await server.storyRepo.find({ productId: 'lovetree', bookId: withMemo })).book;
  assert.deepEqual([sentMemo.moments[0].memo, 'note' in sentMemo.moments[0], JSON.stringify(sentMemo).includes('숨은 한마디')], ['CC 나비야 메모 0', false, false], '메모를 함께 보낸 순간의 한마디는 책에 싣지 않는다');

  // 4) 전의 요청(트리 번호 하나)으로 만든 책: 날짜와 느낌이 실리지 않으므로 전처럼 기간 · 장 없이 열리고, 고른 표지 순간이 부채의 맨 앞에 선다
  const [status, old] = await p.evaluate(async (body) => { const r = await fetch('/api/v5/story-books', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return [r.status, (await r.json()).book]; }, { treeId: a, momentIds: ['story-CC-0000', 'story-CC-0001', 'story-CC-0002'], coverId: 'story-CC-0002' });
  assert.deepEqual([status, old.title, old.moments.some((x) => 'at' in x || 'shape' in x || 'vertical' in x)], [201, '느낌 트리', false]);
  await open(old.bookId);
  assert.deepEqual([await text(g, '#storyRead h1'), await g.locator('#storyRead canvas').count(), await g.locator('.stFan img:not(.stFace)').count()], ['느낌 트리', 0, 3]);
  assert.match(await g.locator('.stFan .stFront').getAttribute('src'), /CCaaaaaaaa2/); assert.match(await text(g, '#storyRead .stTitle p >> nth=0'), /^순간 3 · .+에 보냄$/);
  assert.deepEqual((await walk()).map((x) => [x.kind, x.meta]), [['one', ''], ['one', ''], ['one', ''], ['end', '']], '날짜를 모르면 장을 나누지 않고 쪽에도 적지 않는다');

  // 5) 날짜와 표지가 생기기 전의 옛 사본(한마디와 메모가 함께 든 순간도 있다), 그리고 날짜를 모르는 순간이 섞인 사본
  const plainOld = await fakeBook(server, 21, 'subject-a', { title: '옛 책', cover: 'm2', moments: [{ id: 'm1', videoId: VIDEO, start: 1, end: 9, title: '첫 영상', links: [] }, { id: 'm2', videoId: VIDEO, start: 2, end: 9, title: '둘째 영상', links: [], note: '고른 말' }, { id: 'm3', videoId: VIDEO, start: 3, end: 9, title: '셋째 영상', links: [], note: '옛 한마디', memo: '옛 메모' }] });
  await open(plainOld); assert.deepEqual([await text(g, '#storyRead h1'), await g.locator('#storyRead canvas').count(), await g.locator('.stFan .stFront').count()], ['옛 책', 0, 1]);
  assert.deepEqual((await walk()).map((x) => [x.kind, x.meta, x.quote, x.part]), [['one', '', '첫 영상', ''], ['one', '', '고른 말', ''], ['one', '', '옛 메모', ''], ['end', '', '', '']], '한마디와 메모가 함께 든 전의 사본도 그대로 열리고, 그 쪽에는 메모만 적는다'); assert.doesNotMatch(await text(g, '#storyRead'), /\d{4}\. \d|처음 멈춘 날/);
  const mixed = await fakeBook(server, 22, 'subject-a', { title: '섞인 책', art: { cover: 1, photos: ['m2'] }, moments: [1, 2, 3, 4].map((n) => ({ id: 'm' + n, videoId: VIDEO, start: n, end: 9, title: '영상 ' + n, links: [], ...(n < 4 ? { at: AT + n * DAY, shape: '멋짐' } : {}) })) });
  await open(mixed); assert.equal(await g.locator('#storyRead canvas').count(), 0); assert.equal(await text(g, '#storyRead .stTitle p >> nth=0'), '2026. 10. 2 ~ 2026. 10. 4', '아는 날짜만으로 기간을 적는다');
  assert.deepEqual((await walk()).map((x) => [x.kind, x.meta]), [['one', '멋짐 · 2026. 10. 2'], ['one', '멋짐 · 2026. 10. 3'], ['one', '멋짐 · 2026. 10. 4'], ['one', ''], ['end', '']], '날짜를 모르는 순간이 섞이면 장을 나누지 않고, 없는 날짜를 지어내지 않는다');

  // 6) 표지 사진은 유튜브 순간만 고를 수 있다(틱톡 순간을 실으면 서버가 책 전체를 거절한다). 사진 줄에 틱톡 순간은 없고, 고른 자리는 책 안의 차례 그대로 간다
  const tik = { ...base, momentKey: 'story-TK-0001', id: 'TKtiktok001', kind: 'tiktok', platform: 'tiktok', videoId: TT(1), url: ttUrl(TT(1)), openUrl: ttUrl(TT(1)), site: 'TikTok', poster: '', media: {}, start: 3, hit: 4, end: 9, vertical: true, note: '', memo: '', videoTitle: '틱톡 순간', at: AT + 11 * DAY };
  const c = await p.evaluate(async ({ moments }) => (await account.save({ name: '틱톡이 낀 트리', skin: 'mind', moments })).key, { moments: [{ ...base, momentKey: 'story-TK-0000', id: 'TKaaaaaaaa0', start: 1, hit: 2, end: 9, note: '', memo: '', videoTitle: '앞 영상', at: AT + 10 * DAY }, tik, { ...base, momentKey: 'story-TK-0002', id: 'TKaaaaaaaa2', start: 1, hit: 2, end: 9, note: '', memo: '', videoTitle: '뒤 영상', at: AT + 12 * DAY }] });
  await openTree(dev, c); await weave(p); await toSend(p);
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#storyRead .stPhotos button')].map((x) => x.dataset.i)), ['0', '2'], '틱톡 순간은 사진으로 고를 수 없다');
  await read(p, '.stPhotos button').nth(1).click(); await read(p, '.stAsk .stGo').click(); const tikBook = (await server.storyRepo.find({ productId: 'lovetree', bookId: await sentLink(p) })).book;
  assert.deepEqual([sentBodies.at(-1).moments.map((x) => x.momentId), sentBodies.at(-1).art], [['story-TK-0000', 'story-TK-0001', 'story-TK-0002'], { cover: 2, photos: [2] }]);
  assert.deepEqual([storyPages(tikBook).map((x) => [x.id, !!x.videoId, !!x.tiktok]), tikBook.art, tikBook.cover], [[['m1', true, false], ['m2', false, true], ['m3', true, false]], { cover: 2, photos: ['m3'] }, 'm3']);
  assert.deepEqual([...dev.errors, ...guest.errors], []);
});
