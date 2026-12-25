// #3063 #3213 러브트리 5.1 이야기책: 엮기(누구 · 언제 · 어디서 · 몇 장면) · 보내기(표지 · 메모) · 받은 책 · 보낸 책 · 재생.
// 서버 규칙은 실제 코드(server/v5-story-book-service.js)와 메모리 저장소가 답하고, 유튜브는 대역이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, page, device, auditHitOwners, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { createV5StoryBookService, STORY_LIMITS } from '../server/v5-story-book-service.js';
import { readStoredDocument } from '../server/workspace-service.js';
import { createMemoryV5StoryBooksRepo } from '../server/testing/memory-v5-story-books-repo.js';
import { snapshot, clipOf, readSeconds, bytesOf, LIMITS } from '../public/v51/storybook-model.mjs';
import { gather, volumes, ends, span, often, short } from '../public/v51/story-weave.mjs';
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
    // #3213 73-9: 트리 번호 하나로 보내는 전의 요청의 책에는 느낌 · 세로 · 담은 날이 없다. 그 값은 (트리, 순간) 짝으로 만든 책에만 들어간다.
    assert.deepEqual([sent.moments.map((x) => x.id), sent.moments.some((x) => 'shape' in x || 'vertical' in x || 'at' in x)], [['m1', 'm2', 'm4', 'm5', 'm6'], false]);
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
  // 칸마다 메모가 있는 것 → 느낌 → 초를 짚은 것
  const many = [{ key: 'c', moments: Array.from({ length: 24 }, (_, i) => mm(i, { memo: i % 4 === 2 ? '메모 ' + i : '', shape: i % 4 === 1 ? '별' : '' })) }], six = gather(many, { ...none, who: [], n: 6 }, how);
  assert.deepEqual(six.items.map((x) => x.memo), [2, 6, 10, 14, 18, 22].map((n) => '메모 ' + n)); assert.deepEqual(six.items[0].alts.map((x) => x.m.momentKey), ['k1', 'k0', 'k3'], '다른 순간은 느낌을 정한 것부터');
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
const sentLink = async (p) => { await read(p, '.stGot').waitFor({ timeout: 15000 }); return new URL(await read(p, '.sbLink').inputValue()).searchParams.get('b'); };
const jump = (p, n) => p.evaluate((n) => { while (Storybook.at < n) document.querySelector('.srArrow:last-child').click(); }, n);

test('#3213 72 이야기 엮기: 메모는 나에게만 보이고, 처음 값은 영상만이며, 고르지 않으면 요청과 책에 메모가 없다. 뺀 쪽은 순간도 메모도 가지 않는다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, sentBodies = posts(p), wires = [];
  p.on('request', (r) => { if (r.method() !== 'GET') wires.push(r.url() + ' ' + (r.postData() || '')); });
  const key = await plant(dev); await openTree(dev, key); wires.length = 0;
  await p.locator('#treeCare').focus(); await p.keyboard.press('Enter'); await p.locator('#care .careRow', { hasText: /^이야기책$/ }).focus(); await p.keyboard.press('Enter'); await cover(p);
  for (let i = 0; i < 9; i += 1) { await p.keyboard.press(i % 5 === 4 ? 'Shift+Tab' : 'Tab'); assert.equal(await p.evaluate(() => document.getElementById('storyRead').contains(document.activeElement)), true, 'Tab ' + i); }
  await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('storyRead').open && document.activeElement?.id === 'treeCare', null, { timeout: 5000 });

  // 책 안에서는 내 메모가 쓴 그대로 보이고, 메모가 없으면 없다고 한다. 여러 번 적은 말은 이 화면에서만 센다
  await weave(p); await read(p, '.srGo').click(); assert.equal(await p.locator('#storyRead .st-part').count(), 0, '날짜를 모르면 장을 나누지 않는다'); assert.equal(await text(p, '#storyRead .stSay blockquote'), '첫째 메모-비밀');
  await read(p, '.stWord').click(); assert.equal(await text(p, '#storyRead .stSay blockquote'), '둘째 메모-비밀'); assert.match(await text(p, '#storyRead .stWord'), /‘메모’ 2번째|‘비밀’ 2번째/);
  await p.evaluate(() => document.querySelector('.srArrow:last-child').click()); assert.equal(await text(p, '#storyRead .stSay blockquote'), '메모 없이 담은 순간');
  assert.deepEqual(wires, [], '책을 넘겨 보는 동안 아무것도 보내지 않는다');

  // 1) 처음 값(영상만)으로 보내기: 앞에 있는 노란 단추에 초점이 있다
  await p.keyboard.press('ArrowRight'); await read(p, '.stEnd').waitFor(); assert.match(await text(p, '#storyRead .stEnd'), /이야기는 계속돼요[\s\S]*멈춘 순간[\s\S]*자주 쓴 말 · 2번/);
  await read(p, '.stEnd .stGo').click(); await read(p, '.stPhotos button').first().waitFor();
  assert.equal(await p.evaluate(() => document.activeElement.textContent), '영상만 보내기'); assert.match(await text(p, '#storyRead .stAsk'), /메모 2개가 책에 들어 있어요[\s\S]*누구나 볼 수 있어요/);
  assert.match(await text(p, '#storyRead .stAsk'), /‘엮을 트리’으로 보여요/); assert.deepEqual(sentBodies, []);
  await p.keyboard.press('Enter'); let id = await sentLink(p); const all = TREE.map((m) => m.momentKey);
  assert.deepEqual(sentBodies, [{ treeId: key, momentIds: all }], '요청에 메모 칸이 없고 한 번만 간다');
  let row = await server.storyRepo.find({ productId: 'lovetree', bookId: id }); assert.doesNotMatch(JSON.stringify(row.book), /비밀|첫 한마디/, '책에도 메모가 없다');
  assert.doesNotMatch(wires.filter((w) => !w.includes('/auth/')).join('\n'), /비밀|자주 쓴|"word"/, '어떤 요청에도 메모와 자주 쓴 말이 없다');
  await p.keyboard.press('Escape'); assert.equal(await p.evaluate(() => document.getElementById('storyRead').open), true, 'Esc 는 판부터 닫는다');

  // 2) 메모가 있는 첫 쪽을 빼고 [메모도 함께]: 남은 메모만 간다
  await p.evaluate(() => { while (Storybook.at > 1) document.querySelector('.srArrow').click(); }); await read(p, '.stOff').click(); assert.equal(await text(p, '#storyRead .stOff'), '뺀 쪽 · 다시 넣기');
  await p.evaluate(() => { while (Storybook.at) document.querySelector('.srArrow').click(); }); await toSend(p); assert.match(await text(p, '#storyRead .stAsk'), /메모 1개가/); await ask(p, '메모도 함께').click(); id = await sentLink(p);
  assert.deepEqual(sentBodies[1], { treeId: key, momentIds: all.slice(1), memoIds: ['story-moment-0002'] });
  row = await server.storyRepo.find({ productId: 'lovetree', bookId: id }); assert.deepEqual(row.book.moments.map((x) => [x.title, x.note, x.memo]), [['둘째 영상', undefined, '둘째 메모-비밀'], ['셋째 영상', undefined, undefined]]);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape');

  // 3) 공유창에서도 들어간다
  await p.locator('#treeSend').click(); await p.locator('#shareBook').waitFor({ timeout: 10000 }); await p.locator('#shareBook').click(); await cover(p);
  assert.equal(await p.evaluate(() => document.getElementById('share').open), false); assert.deepEqual(dev.errors, []);
});

test('#3213 72 이야기 엮기: 여러 트리에서 모아 고르고, 다른 순간으로 바꾸고, 나만 보는 트리로 두거나 보낸다', opts, async (t) => {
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
  assert.deepEqual(sentBodies, [{ treeId: b, momentIds: [0, 1, 2, 3, 4].map((i) => 'story-BB-000' + i), coverId: 'story-BB-0003' }], '첫 번째로 고른 사진이 받은 책의 표지다');
  const guest = await page(browser, server.origin, { width: 390 }), g = guest.p; await guest.go('/v51/story?b=' + id); await g.locator('#storyRead .srGo').waitFor({ timeout: 20000 });
  assert.match(await g.locator('.stFan .stFront').getAttribute('src'), /BBaaaaaaaa3/); assert.equal(await g.locator('.stFan img:not(.stFace)').count(), 5); assert.equal(await g.locator('#storyRead .stLine,#storyRead .stPickGo').count(), 0, '받은 책의 첫 장에는 [펼치기]만');
  await p.keyboard.press('Escape');
  // 모든 트리에서 8장면만: 다른 순간으로 바꿀 수 있다
  await read(p, '.stPickGo').click(); await p.locator('.stSet select').selectOption({ label: '모든 트리' }); await p.locator('.stChip', { hasText: /^8$/ }).click(); await ask(p, '이대로 엮기').click(); await p.waitForFunction(() => /8장면/.test(document.querySelector('#storyRead .stPickGo').textContent));
  await read(p, '.srGo').click(); assert.match(await text(p, '#storyRead .stPart'), /1장\s+처음 멈춘 날/);
  await p.evaluate(() => { const next = () => document.querySelector('.srArrow:last-child').click(); while (!document.querySelector('.stSwap')) next(); }); const before = await text(p, '#storyRead .stSay blockquote'); await read(p, '.stSwap').click(); assert.notEqual(await text(p, '#storyRead .stSay blockquote'), before);
  // 여러 트리의 책은 나만 보는 트리를 만들어 보낸다. 메모는 메모로만 남고, 고르지 않으면 책에 없다
  await p.evaluate(() => { while (Storybook.at) document.querySelector('.srArrow').click(); }); await toSend(p); assert.match(await text(p, '#storyRead .stAsk'), /나만 보는 ‘내가 사랑한 9일’ 트리를 하나 만들어 보내요/); await ask(p, '영상만 보내기').click(); id = await sentLink(p);
  const made = await p.evaluate(() => Store.trees.filter((t) => t.name === '내가 사랑한 9일').map((t) => ({ key: t.key, open: !!t.open, notes: t.moments.map((m) => m.note), memos: t.moments.map((m) => m.memo) })));
  assert.equal(made.length, 1); assert.equal(sentBodies.at(-1).treeId, made[0].key); assert.equal('memoIds' in sentBodies.at(-1), false); assert.deepEqual([made[0].open, made[0].notes.join('')], [false, ''], '한마디로 옮기지 않는다'); assert.ok(made[0].memos.every((m) => /메모/.test(m)));
  assert.doesNotMatch(JSON.stringify((await server.storyRepo.find({ productId: 'lovetree', bookId: id })).book), /메모/);
  await p.keyboard.press('Escape'); await read(p, '.srGo').click(); await p.evaluate(() => { while (!document.querySelector('.stEnd')) document.querySelector('.srArrow:last-child').click(); });
  await read(p, '.stEnd .stLine').first().click(); await p.waitForFunction((k) => location.search.includes(encodeURIComponent(k)), made[0].key, { timeout: 15000 });
  assert.equal(await p.evaluate(() => Store.trees.length), 3, '[트리로 두기]는 보내며 만든 트리를 다시 쓴다'); assert.ok(a); assert.deepEqual([...dev.errors, ...guest.errors], []);
});

// 이야기책이 만드는 트리는 화면이 '나만 보는 트리'라고 알린다. [새 트리]를 [모두]로 둔 사람의 것도 공개하지 않는다(북마크 · 재생목록과 같다).
test('#3213 72 이야기책이 만드는 트리는 [새 트리]를 [모두]로 둔 사람의 것도 나만 보기로 남는다: 여러 트리 책 보내기 · 트리로 두기 · 받은 책의 이 영상들 담기', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev, sentBodies = posts(p);
  const three = (pre) => Array.from({ length: 3 }, (_, i) => ({ ...base, momentKey: 'keep-' + pre + '-000' + i, id: pre + 'aaaaaaaa' + i, start: 1, hit: 2, end: 9, note: '', memo: pre + ' 메모 ' + i, videoTitle: pre + ' 영상 ' + i, at: Date.UTC(2026, 9, 1 + i * 2 + (pre === 'BB' ? 1 : 0), 3) }));
  const plain = (d, name, pre) => d.p.evaluate(async ({ name, moments }) => (await account.save({ name, skin: 'mind', moments })).key, { name, moments: three(pre) });
  // 서버 값 셋: 공개 범위 · 그 트리의 공개 주소 수 · 둘러보기 소개
  const state = async (d, subjectId, key) => [(await d.p.evaluate((k) => account.treeVisibility(k), key)).visibility, (await d.p.evaluate(() => account.listMyShares())).filter((s) => s.treeId === key).length, (await server.discoverRepo.get({ productId: 'lovetree', subjectId, treeId: key })).discover];
  // 내 메뉴의 설정에서 [새 트리]를 [모두]로 바꾼다
  const allOpen = async (d) => {
    await d.go('/v51/'); await d.p.waitForFunction(() => typeof Store === 'object' && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    await d.p.evaluate(() => Mine.open()); await d.p.locator('#mine [data-to=set]').click();
    await d.p.locator('#mine .mnPick', { hasText: '새 트리' }).getByRole('button', { name: '모두' }).click(); await d.p.locator('#mine .mnX').click();
  };
  const toEnd = (q) => q.evaluate(() => { while (!document.querySelector('.stEnd')) document.querySelector('.srArrow:last-child').click(); });
  const landed = async (q) => { await q.waitForFunction(() => location.pathname === '/v51/tree' && new URLSearchParams(location.search).get('t'), null, { timeout: 15000 }); return new URL(q.url()).searchParams.get('t'); };
  const a = await plain(dev, '첫 트리', 'AA'); await allOpen(dev); const b = await plain(dev, '둘째 트리', 'BB');
  assert.deepEqual([await state(dev, 'subject-a', a), await state(dev, 'subject-a', b)], [['private', 0, false], ['public', 1, true]], '설정이 켜져 있다: 그 뒤에 심은 보통 트리는 공개 주소와 둘러보기 소개까지 켜진다');
  // (가) 여러 트리로 엮은 책을 보낸다: 보내려고 만든 트리
  await dev.go('/v51/space'); await p.waitForFunction(() => Store.nick && Store.trees.length === 2, null, { timeout: 20000 }); await p.evaluate(() => void Storybook.weave()); await cover(p);
  await toSend(p); assert.match(await text(p, '#storyRead .stAsk'), /나만 보는 ‘.+’ 트리를 하나 만들어 보내요/); await ask(p, '영상만 보내기').click(); const id = await sentLink(p);
  const sent = sentBodies.at(-1).treeId; assert.equal([a, b].includes(sent), false, '새로 만든 트리로 보냈다');
  // (나) [트리로 두기]: 새로 엮은 책이라 트리를 하나 더 만든다
  await dev.go('/v51/space'); await p.waitForFunction(() => Store.nick && Store.trees.length === 3, null, { timeout: 20000 }); await p.evaluate(() => void Storybook.weave()); await cover(p);
  await read(p, '.srGo').click(); await toEnd(p); assert.equal(await text(p, '#storyRead .stEnd .stLine >> nth=0'), '트리로 두기'); await read(p, '.stEnd .stLine').first().click(); const kept = await landed(p);
  assert.equal([a, b, sent].includes(kept), false, '트리를 새로 만들었다');
  // (다) 받은 책에서 [이 영상들 담기]: 다른 회원도 [새 트리]를 [모두]로 두었다
  const other = await device(browser, server.origin, { width: 390, as: 'subject-b' }), o = other.p; await allOpen(other);
  const theirs = await plain(other, '친구가 심은 트리', 'CC'); assert.deepEqual(await state(other, 'subject-b', theirs), ['public', 1, true], '이 회원도 설정이 켜져 있다');
  await other.go('/v51/story?b=' + id); await o.locator('#storyRead .srGo').click({ timeout: 20000 }); await toEnd(o); assert.equal(await text(o, '#storyRead .stEnd .stLine >> nth=0'), '이 영상들 담기'); await o.locator('#storyRead .stEnd .stLine').first().click(); const taken = await landed(o);
  assert.notEqual(taken, theirs);
  assert.deepEqual({ sent: await state(dev, 'subject-a', sent), kept: await state(dev, 'subject-a', kept), taken: await state(other, 'subject-b', taken) }, { sent: ['private', 0, false], kept: ['private', 0, false], taken: ['private', 0, false] }, '세 트리 모두 나만 보기이고, 공개 주소도 둘러보기 소개도 없다');
  assert.deepEqual([await state(dev, 'subject-a', a), await state(dev, 'subject-a', b)], [['private', 0, false], ['public', 1, true]], '있던 트리의 공개 범위는 그대로다');
  assert.deepEqual([...dev.errors, ...other.errors], []);
});

test('#3063 이야기책 보내기: 너무 자주 · 서른 권 · 서버 실패 · 끊김을 사실대로 알리고 다시 시도한다', opts, async (t) => {
  let broken = 0;
  const { server, browser } = await start(t, { fail: (path, method) => (method === 'POST' && path === '/api/v5/story-books' ? broken : 0) });
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  const key = await plant(dev); await openTree(dev, key);
  const again = async () => { await p.evaluate(() => { document.getElementById('storyMake').close(); document.getElementById('storyRead').close(); }); await weave(p); await toSend(p); };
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

test('#3063 받은 이야기책: 손님도 열고, [⋯] 안에서 신고할 수 있고, 삭제하면 열리지 않으며, 없는 책은 아는 만큼만 말한다', opts, async (t) => {
  const { server, browser } = await start(t);
  const owner = await device(browser, server.origin, { width: 1366 });
  const id = await fakeBook(server, 7, 'subject-a', { title: '받은 책', moments: [{ id: 'm1', videoId: VIDEO, start: 1, end: 9, title: '첫 영상', links: [], note: '고른 말' }, { id: 'm2', title: '글 순간', links: ['https://example.com/page'] }] });
  const hidden = await fakeBook(server, 8);
  const guest = await page(browser, server.origin, { width: 390 }), g = guest.p;
  await guest.go('/v51/story?b=' + id); await g.locator('#storyRead .srGo').waitFor({ timeout: 20000 });
  assert.equal(await text(g, '#storyRead h1'), '받은 책'); assert.equal(await g.evaluate(() => Store.nick), '', '손님');
  await g.locator('#storyRead .srGo').click(); assert.match(await text(g, '#storyRead .srText'), /고른 말/); assert.doesNotMatch(await text(g, '#storyRead'), /\d{4}\. \d|메모 없이|처음 멈춘 날/, '모르는 날짜와 까닭을 적지 않는다');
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
  await p.locator('.srHold').click(); assert.equal(await p.locator('.srHold').getAttribute('aria-label'), '이어 보기');
  await p.locator('.srArrow[aria-label="이전 순간"]').click(); assert.equal(await at(), 2); await p.waitForTimeout(300); assert.equal(await p.locator('.srSlot iframe').count(), 0, '멈춘 채 옮기면 틀지 않는다');
  await p.locator('.srHold').click(); await p.locator('.srSlot iframe').waitFor({ state: 'attached' }); assert.equal(await p.locator('.srHold').getAttribute('aria-label'), '멈춤');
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
  const id = await fakeBook(server, 3, 'subject-a', { title: long, moments: [{ id: 'm1', videoId: VIDEO, start: 1, end: 9, title: long, links: ['https://example.com/' + 'long'.repeat(40)], note: long, memo: (long + ' ').repeat(12) }] });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await plant(dev, long.slice(0, 40)), shots = process.env.LT_STORY_SHOTS;
  const low = new Set();
  const look = async (sel, tag) => {
    await p.mouse.move(0, 0); await p.waitForTimeout(650);
    if (shots) await p.screenshot({ path: shots + '/' + tag.replaceAll(' ', '-') + '.png' });
    const box = await p.evaluate((sel) => { const d = document.querySelector(sel), b = d.getBoundingClientRect(), out = []; for (const e of d.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (r.width && !e.closest('.stFan,.srSaid,.stPhotos,.stChips') && (r.right > b.right + 1 || r.left < b.left - 1)) out.push(e.className || e.tagName); } return { out, over: d.scrollWidth - d.clientWidth, doc: document.documentElement.scrollWidth - innerWidth }; }, sel);
    assert.deepEqual([box.out, box.over <= 0, box.doc <= 0], [[], true, true], tag + ' 넘침 ' + JSON.stringify(box));
    const hits = await p.evaluate(auditHitOwners, { within: sel });
    assert.ok(hits.count > 0, tag); assert.deepEqual([hits.small, hits.misses], [[], []], tag + ' 누름 칸');
    for (const x of await faint(p, sel)) if (!FAINT.test(x)) low.add(x);
  };
  const film = async (tag) => assert.deepEqual(await p.evaluate(() => { const f = document.querySelector('.srSlot iframe').getBoundingClientRect(), bad = []; if (f.width < 200 || f.height < 200) bad.push(f.width + 'x' + f.height); for (const [x, y] of [[0.02, 0.02], [0.98, 0.02], [0.5, 0.5], [0.02, 0.98], [0.98, 0.98]]) if (document.elementFromPoint(f.left + f.width * x, f.top + f.height * y)?.tagName !== 'IFRAME') bad.push('덮임 ' + x + ',' + y); return bad; }), [], tag + ' 재생기');
  for (const width of [360, 390, 768, 1366]) {
    await p.setViewportSize({ width, height: width < 768 ? 780 : 900 }); await openTree(dev, key);
    for (const theme of width === 390 || width === 1366 ? ['dark', 'light'] : ['light']) {
      const tag = width + ' ' + theme; await p.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, theme);
      const go = await p.locator(width > 760 ? '#treeCare' : '#treeBook').evaluate((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e, '::after'), n = (v) => (s.content === 'none' ? 0 : parseFloat(v) || 0); return { x: r.left + n(s.left), width: r.width - n(s.left) - n(s.right), height: r.height - n(s.top) - n(s.bottom) }; }); assert.ok(go.width >= 44 && go.height >= 44 && go.x >= 0 && go.x + go.width <= width, tag + ' 들어가는 단추 ' + JSON.stringify(go));
      await weave(p); await look('#storyRead', tag + ' own cover'); await read(p, '.stPickGo').click(); await look('#storyRead .stAsk', tag + ' picker'); await p.keyboard.press('Escape');
      await toSend(p); await look('#storyRead .stAsk', tag + ' send'); await p.keyboard.press('Escape'); await read(p, '.srGo').click(); await look('#storyRead', tag + ' part');
      await jump(p, 2); await p.locator('.srSlot iframe').waitFor({ state: 'attached' }); await p.locator('.srHold').click(); await look('#storyRead', tag + ' own page'); await film(tag);
      await p.evaluate(() => { while (!document.querySelector('.stEnd')) document.querySelector('.srArrow:last-child').click(); }); await look('#storyRead', tag + ' own end'); await p.keyboard.press('Escape');
    }
    await dev.go('/v51/story?b=' + id); await p.locator('#storyRead .srGo').waitFor({ timeout: 20000 }); await look('#storyRead', width + ' book cover');
    await p.locator('#storyRead .srGo').click(); await p.locator('.srHold').click(); await look('#storyRead', width + ' book page');
    await p.keyboard.press('ArrowRight'); await look('#storyRead', width + ' book end');
    await p.locator('#storyRead .sfDots').click(); await look('#storyTell', width + ' more'); await p.locator('#storyTell .sfRow').click(); await p.locator('.sbWhy button').last().click(); await look('#storyTell', width + ' report');
  }
  assert.deepEqual([[...low], dev.errors], [[], []], '대비 · 오류');
});

// #3213 73-9: 서버가 화면보다 먼저 들어간다. 그동안 지금 화면(전의 요청을 보내고, 새 칸을 모르는 받은 화면)이 그대로 도는지 본다.
test('#3213 73-9 서버가 먼저 들어가도 지금 화면은 그대로다: 지금 화면이 보낸 책과 새 요청으로 만든 책을 받은 화면이 전처럼 연다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev, sentBodies = posts(p), AT = Date.UTC(2026, 9, 1, 3);
  const make = (name, pre, more) => p.evaluate(async ({ name, moments }) => (await account.save({ name, skin: 'mind', moments })).key, { name, moments: [0, 1, 2].map((i) => ({ ...base, momentKey: 'story-' + pre + '-000' + i, id: pre + 'aaaaaaaa' + i, start: 1, hit: 2, end: 9, note: '', memo: pre + ' 메모 ' + i, videoTitle: pre + ' 영상 ' + i, ...more[i] })) });
  const a = await make('느낌 트리', 'CC', [{ shape: '하트', at: AT }, { vertical: true, at: AT + DAY }, { shape: '별', at: AT + 2 * DAY }]);
  const b = await make('다른 트리', 'DD', [{}, {}, {}]);
  const guest = await page(browser, server.origin, { width: 390 }), g = guest.p;
  const opens = async (id, title, front) => {
    await guest.go('/v51/story?b=' + id); await g.locator('#storyRead .srGo').waitFor({ timeout: 20000 });
    assert.equal(await text(g, '#storyRead h1'), title); assert.equal(await g.locator('.stFan img:not(.stFace)').count(), 3);
    if (front) assert.match(await g.locator('.stFan .stFront').getAttribute('src'), front); else assert.equal(await g.locator('.stFan .stFront').count(), 0, '표지를 고르지 않은 책은 앞에 세운 그림이 없다');
    await g.locator('#storyRead .srGo').click(); await jump(g, 4); await g.locator('#storyRead .stEnd').waitFor();
    assert.doesNotMatch(await text(g, '#storyRead'), /\d{4}\. \d|처음 멈춘 날/, '지금 화면은 날짜를 적지 않는다');
  };
  // 1) 지금 화면은 전의 요청을 보낸다. 서버는 그 책에 느낌 · 세로 · 담은 날을 넣지 않고(날짜를 그리는 화면보다 값이 먼저 나가지 않게), 받은 화면은 전처럼 연다
  await openTree(dev, a); await weave(p); await toSend(p); await ask(p, '영상만 보내기').click(); const first = await sentLink(p);
  assert.deepEqual([sentBodies.length, sentBodies[0].treeId, Object.keys(sentBodies[0]).filter((k) => !['treeId', 'memoIds', 'momentIds', 'coverId'].includes(k))], [1, a, []]);
  const row = await server.storyRepo.find({ productId: 'lovetree', bookId: first });
  assert.deepEqual([row.book.moments.map((x) => x.id), row.book.moments.some((x) => 'shape' in x || 'vertical' in x || 'at' in x)], [['story-CC-0000', 'story-CC-0001', 'story-CC-0002'], false]);
  assert.doesNotMatch(JSON.stringify(row.book), /메모/);
  await opens(first, '느낌 트리', null);
  // 2) 새 요청(여러 트리의 짝 · 엮은 제목 · 누구의 이야기 · 표지)으로 만든 책도 지금의 받은 화면이 연다. 새 트리는 생기지 않는다
  const trees = async () => readStoredDocument((await server.repo.load({ productId: 'lovetree', subjectId: 'subject-a' })).doc).state.trees.length;
  const before = await trees();
  const [status, book] = await p.evaluate(async (body) => {
    const r = await fetch('/api/v5/story-books', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return [r.status, (await r.json()).book];
  }, { moments: [{ treeId: b, momentId: 'story-DD-0001' }, { treeId: a, momentId: 'story-CC-0002' }, { treeId: a, momentId: 'story-CC-0000' }], title: '엮은 제목', who: '고양이', art: { cover: 2, photos: [1] } });
  assert.deepEqual([status, book.title, book.who, book.art, book.cover, book.moments.map((x) => [x.id, x.videoId, x.shape, x.at])], [201, '엮은 제목', '고양이', { cover: 2, photos: ['m2'] }, 'm2',
    [['m1', 'DDaaaaaaaa1', undefined, undefined], ['m2', 'CCaaaaaaaa2', '별', AT + 2 * DAY], ['m3', 'CCaaaaaaaa0', '하트', AT]]]);
  assert.equal(await trees(), before, '새 트리를 만들지 않는다');
  await opens(book.bookId, '엮은 제목', /CCaaaaaaaa2/);
  assert.deepEqual([...dev.errors, ...guest.errors], []);
});
