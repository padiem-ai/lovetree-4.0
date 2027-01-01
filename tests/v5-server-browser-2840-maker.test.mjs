// #3184 러브트리 5.1 트리 만들어 줘 · 골라서 모으기(/v51/maker.js · maker-read.mjs): 말 읽기, 함께 나온 순간만, 누르기 전 유튜브 요청 0, 남의 메모, 없음과 실패, 방금 만든 트리의 축하.
// 진짜 유튜브와 AI 는 부르지 않는다. 유튜브 찾기는 화면 앞의 대역이, 공개 순간 찾기와 담기는 실제 서버 코드가 답한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { device, VIDEO, Down } from './helpers/v5-server-2840.mjs';
import { asked, listUrl, read, pick, seek } from '../public/v51/maker-read.mjs';
import { opts, start, save, up, publish, openHub, home, last, settled, spy, share, audit, low } from './helpers/v5-aihub-3184.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

const tube = async (p, answer) => { const asked = []; await p.route('**/api/youtube/search**', (r) => { asked.push(new URL(r.request().url()).searchParams.get('q')); const a = answer(asked.length); return r.fulfill({ status: a.status || 200, contentType: 'application/json', body: JSON.stringify(a.body) }); }); return asked; };
const made = (p, text) => p.waitForFunction((x) => { const u = [...document.querySelectorAll('#askLog .akTurn.user')].at(-1), n = [...document.querySelectorAll('#askLog .mkIn')].at(-1); return u?.textContent === x && !!n && n.querySelectorAll('.crLine').length > 2 && !n.querySelector('.crLine.on'); }, text, { timeout: 12000 });
const tell = async (p, text) => { await p.locator('#askInput').fill(text); await p.locator('#askInput').press('Enter'); await made(p, text); };
const room = (p) => p.locator('#askLog .mkIn').last(), lines = (p) => room(p).locator('.crLine span').allTextContents();
const cells = (p) => room(p).locator('.mkGrid button').evaluateAll((l) => l.map((b) => [b.querySelector('small').textContent, b.querySelector('em')?.textContent || '', b.getAttribute('aria-pressed') === 'true']));
const treesOf = async (server, who = 'subject-a') => (await server.workspace(who))?.doc?.trees || [], bare = (server, treeId) => server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId }), open = async (server, treeId) => (await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId }))?.visibility;

test('#3184 말 읽기: 사람 · 느낌 · 낱말을 규칙으로 읽고, 흔한 한 글자 이름은 함부로 사람으로 보지 않으며, 함께 나온 순간만 고른다', () => {
  const names = [['yeosang', '여상', '에이티즈 여상'], ['san', '산', '에이티즈 산'], ['jungkook', '정국', 'BTS 정국']].map(([id, call, full]) => ({ id, call, full })), is = (text, more = {}) => { const q = read(text, { names, ...more }); return [q.who, q.feels, q.words.map((w) => w.alt[0]), q.both]; };
  assert.deepEqual(is('여상이랑 산이 웃는 순간 모아 줘'), [['yeosang', 'san'], [1], [], true]);
  assert.deepEqual(is('여상, 정국 따로 나온 무대 엮어 줘'), [['yeosang', 'jungkook'], [], ['무대'], false]);
  assert.deepEqual(is('산 정상에서 찍은 순간')[0], []); assert.deepEqual(is('산 정상에서 찍은 순간', { mine: new Set(['san']) })[0], ['san']); assert.deepEqual(is('에이티즈 여상의 울컥한 순간'), [['yeosang'], [2], [], false]);
  for (const s of ['트리 만들어 줘', '여상이랑 산이 웃는 순간 모아 줘', '정국 무대로 트리 하나 엮어 줘']) assert.equal(asked(s), true, s); for (const s of ['트리는 어떻게 만들어?', '트리 만드는 방법', '여상 웃는 거']) assert.equal(asked(s), false, s);
  assert.equal(listUrl('이거 https://www.youtube.com/playlist?list=PLabcdefghijk 담아 줘'), 'https://www.youtube.com/playlist?list=PLabcdefghijk'); assert.equal(listUrl('https://youtu.be/dQw4w9WgXcQ'), '');
  const row = (id, who, shape, note = '', memo = '', mine = false) => ({ m: { id, start: 0, who, shape }, mine, fields: { note, memo, title: '', tree: '' } }), rows = [row('a', ['yeosang'], 1), row('b', ['yeosang', 'san'], 1), row('c', ['yeosang', 'san'], 0), row('d', ['yeosang', 'san'], 5, '웃는 거 봐'), row('b', ['yeosang', 'san'], 1), row('e', ['yeosang', 'san'], 1, '', '남의 말')], how = { whoOf: (r) => r.m.who, moodOf: (r) => r.m.shape }, ids = (q) => pick(rows, { who: [], feels: [], words: [], both: false, ...q }, how).map((r) => r.m.id).join('');
  assert.equal(ids({ who: ['yeosang', 'san'], both: true, feels: [1] }), 'bde', '함께 나온 순간만, 같은 순간은 한 번'); assert.equal(ids({ who: ['yeosang', 'san'], feels: [1] }), 'abde', '한 명이라도');
  assert.equal(ids({ words: [{ who: '', alt: ['남의'] }] }), '', '남의 메모에서는 찾지 않는다'); assert.deepEqual(seek({ who: ['yeosang'], feels: [1], words: [{ alt: ['무대'] }] }, (id) => names.find((n) => n.id === id).call), ['여상', '무대']);
});

test('#3213 트리 만들어 줘: 내 순간 · 추천 · 공개에서 모아 대화 안에서 보여 주고, 유튜브는 누른 때 한 번만, 누른 때에만 나만 보기로 저장한다', opts(150000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false;
  await publish(browser, server, 'subject-b', 'B 공개', [['반짝우산 둘이', '남의비밀메모', 1, 1, '에이티즈 여상 최산 공개'], ['반짝우산 혼자', '남의비밀메모', 1, 2, '에이티즈 여상 공개']], share('B')); await publish(browser, server, 'subject-c', 'C 공개', [['반짝우산 차단', '', 1, 3, '에이티즈 여상 최산 차단'], ['다른 말', '', 1, 4]], share('C'));
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; const key = await save(p, '내 바다', [['반짝우산 함께', '내메모 하나', 1, 0, '에이티즈 여상 최산 무대'], ['반짝우산 나만', '내메모 둘', 1, 5, '에이티즈 여상 무대'], ['함께 설렘', '', 0, 5, '에이티즈 여상 최산 다른 날']]);
  await up(dev, '/v51/'); await p.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith('lt5.extrasImported.'))); const searches = await tube(p, () => ({ body: { items: [['tubeVideo01', '에이티즈 여상 최산 직캠'], ['tubeVideo02', '에이티즈 여상 직캠'], [VIDEO, '에이티즈 여상 최산 이미']].map(([videoId, title]) => ({ videoId, title, channelTitle: '채널', durationSeconds: 100 })) } }));
  await p.route('**/people/tester_c/block', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })); await p.evaluate(() => Safe.open({ kind: 'lovee', shareId: '', who: 'tester_c', text: 'tester_c' })); await p.locator('#safe .sfRow.stop').click(); await p.locator('#askYes').click(); await p.waitForFunction(() => Safe.hidesWho('tester_c'));
  const sent = spy(p); await openHub(p, 'big'); assert.equal(sent.some((r) => /\/(?:_[0-9a-f]{8}\.)?maker\.(js|css)/.test(r.path)), false, '만들기 화면은 쓸 때 받는다'); await p.locator('.hbMake').click(); await settled(p); assert.match(await last(p).innerText(), /누구의 어떤 순간을 모을까\?/); assert.ok((await last(p).locator('button').allTextContents()).includes('산이랑 여상이 둘이 나온 순간'));
  await tell(p, '여상이랑 산이 나온 반짝우산 모아 줘'); assert.deepEqual(await cells(p), [['반짝우산 함께', '', true], ['반짝우산 둘이', '', true]], '두 사람이 함께 나온 순간만, 차단한 것은 없다'); assert.deepEqual(await lines(p), ['여상 · 산 · 함께 나온 순간 · 반짝우산', '러브트리에서 2개 찾았어', '다 엮었어. 빼고 싶은 건 눌러 줘']);
  assert.equal(await p.locator('dialog[open]').count(), 0, '새 창을 띄우지 않는다'); assert.deepEqual(searches, [], '누르기 전 유튜브 요청 0'); assert.equal((await treesOf(server)).length, 1);
  await room(p).locator('.mkMore').click(); await p.waitForFunction(() => document.querySelectorAll('.mkGrid button').length === 3 && !document.querySelector('.crLine.on')); assert.deepEqual((await cells(p)).at(-1), ['에이티즈 여상 최산 직캠', '유튜브', true], '함께 나온 것만, 이미 있는 영상은 빼고'); assert.equal(searches.length, 1); assert.match(searches[0], /여상.*산.*반짝우산/); assert.equal(await room(p).locator('.mkMore').count(), 0, '한 번만'); assert.equal((await lines(p))[2], '유튜브에서 1개 더 찾았어');
  await room(p).locator('.mkGrid button').nth(0).click(); assert.equal(await room(p).locator('.yes').textContent(), '2개로 트리 만들기'); await room(p).locator('.mkGrid button').nth(0).click(); await room(p).locator('.wcSeek').fill('둘이 함께'); assert.equal((await treesOf(server)).length, 1, '누르기 전에는 저장하지 않는다');
  for (const r of sent) assert.equal(/내메모|남의비밀/.test(r.url + r.body), false, r.path); const from = sent.length; await room(p).locator('.yes').click(); await p.waitForFunction((k) => TreePage.tree && TreePage.tree.key !== k && TreePage.tree.moments.length === 3, key, { timeout: 15000 });
  const tree = (await treesOf(server)).find((x) => x.id !== key), all = JSON.stringify([tree, await bare(server, tree.id)]); assert.equal(tree.title, '둘이 함께'); assert.equal(all.includes('남의비밀'), false, '남의 메모는 없다'); assert.ok(all.includes('내메모 하나'), '내 순간의 메모는 함께 온다'); assert.equal(all.includes('내메모 둘'), false);
  assert.equal(sent.slice(from).filter((r) => /\/api\/visits\//.test(r.path)).length, 1, '남의 순간은 지금의 담기와 같은 길로'); assert.notEqual(await open(server, tree.id), 'public'); assert.equal((await treesOf(server)).find((x) => x.id === key).moments.length, 3, '원래 트리는 그대로'); assert.deepEqual(sent.filter((r) => /ai-assist\/ask/.test(r.path)), []); assert.deepEqual(dev.errors, []);
});

test('#3213 트리 만들어 줘의 없음과 실패: 못 읽었으면 다시 시도, 유튜브 실패와 횟수 끝남, 화면을 못 받으면 다시 시도. 재생목록 주소는 대화 안에서 편다', opts(), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev; server.assist.enabled = false; await save(p, '내 바다', [['호수정원 하나', '', 1, 0, '에이티즈 여상'], ['호수정원 둘', '', 1, 1, 'BTS 정국']]); await up(dev, '/v51/');
  const searches = await tube(p, (n) => (n === 1 ? { status: 503, body: { error: { code: 'youtube_search_unavailable' } } } : { status: 429, body: { error: { code: 'youtube_search_limit' } } }));
  await p.route('**/v51/{,_*.}maker.js', (r) => r.abort()); await openHub(p); await p.locator('.hbMake').click(); await p.locator('#toast button', { hasText: '다시 시도' }).waitFor(); await p.unroute('**/v51/{,_*.}maker.js');
  await up(dev, '/v51/'); await openHub(p); await p.locator('.hbMake').click(); await settled(p); await tell(p, '여상 정국 호수정원');      // [트리 만들어 줘] 뒤의 첫 말은 그 부탁으로 읽는다
  assert.equal(await room(p).locator('.mkGrid').count(), 0); assert.deepEqual((await lines(p)).slice(1), ['러브트리에는 아직 없어', '아직 엮을 순간이 없어. 다른 말로도 불러 봐']); await room(p).locator('.mkMore').click(); await room(p).locator('.crAgain').click(); await p.waitForFunction(() => /다 썼어/.test(document.getElementById('askLog').textContent)); assert.equal(searches.length, 2); assert.equal(await room(p).locator('.crAgain').count(), 0);
  await p.route('**/api/public/moment-search', (r) => r.fulfill({ status: 503, body: '' })); await home(p); await tell(p, '여상 호수정원 모아 줘'); assert.match((await lines(p))[1], /러브트리에서 1개 찾았어 · .*읽지 못했어/); assert.equal(await room(p).locator('.crAgain').count(), 1); assert.deepEqual(await cells(p), [['호수정원 하나', '', true]], '읽은 것은 그대로 보인다');
  await p.route('**/api/youtube/playlist**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) })); await home(p); await p.locator('#askInput').fill('https://www.youtube.com/playlist?list=PLabcdefghijklmnop'); await p.locator('#askInput').press('Enter'); await room(p).locator('.crLine.no').waitFor({ timeout: 9000 }); assert.equal(await p.evaluate(() => PlaylistImport.on), false); assert.equal(await room(p).locator('.crLine.no').count(), 1, '빈 목록은 까닭을 말한다');
  assert.deepEqual(dev.errors.filter((e) => !/503|429|maker\.js/.test(e)), []);
});

test('#3213 골라서 모으기: 함께/한 명이라도 · 느낌 · 낱말 · 어디서로 골라 새 트리로. 뺀 것은 공개 순간이 늦게 와도 그대로고, 못 읽으면 다시 시도, 회원이 바뀌면 남지 않는다', opts(150000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false; await publish(browser, server, 'subject-b', 'B 공개', [['달빛계단 웃는 거', '남의비밀', 1, 4, '에이티즈 여상 최산 공개'], ['그 밖', '', 1, 5]], share('B'));
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; const key = await save(p, '내 바다', [['달빛계단 함께', '', 1, 0, '에이티즈 여상 최산'], ['달빛계단 여상', '', 1, 1, '에이티즈 여상'], ['달빛계단 산', '', 0, 2, '에이티즈 산']]); await up(dev, '/v51/space'); const sent = spy(p);
  const chip = (text) => p.locator('#gather button', { hasText: text }), found = () => p.locator('.gtStrip button').evaluateAll((l) => l.map((b) => [b.ariaLabel, b.getAttribute('aria-pressed') === 'true'])), count = (n) => p.waitForFunction((n) => document.querySelectorAll('.gtStrip button').length === n, n, { timeout: 9000 });
  await p.locator('#spGather').click(); await p.locator('#gather[open]').waitFor({ timeout: 9000 }); assert.equal(await p.locator('.gtSay').textContent(), '누구나 느낌을 고르면 맞는 순간을 모아 줄게'); await chip(/^여상/).click(); await count(2); await chip(/^산/).click(); await count(1); assert.deepEqual(await found(), [['달빛계단 함께', true]], '처음에는 함께 나온 순간만'); await chip('한 명이라도').click(); await count(3); await chip('웃음').click(); await count(2); assert.deepEqual(sent.filter((r) => /moment-search/.test(r.path)), [], '내가 담은 것만 고를 때는 묻지 않는다');
  await p.route('**/api/public/moment-search', (r) => r.fulfill({ status: 503, body: '' })); await p.locator('#gather .wcSeek').fill('달빛계단'); await chip('다른 러비 것').click(); await p.locator('.gtAgain').waitFor(); await count(2); await p.unroute('**/api/public/moment-search');
  let go = null; await p.route('**/api/public/moment-search', async (r) => { await new Promise((ok) => { go = ok; }); await r.continue(); }); await p.locator('.gtAgain').click(); await count(2); await p.locator('.gtStrip button').nth(1).click(); assert.equal(await p.locator('#gather footer .yes').textContent(), '1개로 트리 만들기'); for (let i = 0; i < 50 && !go; i++) await p.waitForTimeout(50); go(); await count(3);
  assert.deepEqual(await found(), [['달빛계단 함께', true], ['달빛계단 여상', false], ['달빛계단 웃는 거', true]]); assert.equal(await p.locator('.gtSay').textContent(), '순간 2개 · 빼고 싶은 것은 눌러 줘'); assert.equal((await treesOf(server)).length, 1);
  await p.locator('#gather footer .yes').click(); await p.waitForFunction((k) => TreePage.tree && TreePage.tree.key !== k && TreePage.tree.moments.length === 2, key, { timeout: 15000 }); assert.equal(await p.locator('#gather[open]').count(), 0); const tree = (await treesOf(server)).find((x) => x.id !== key); assert.equal(tree.title, '여상, 산 · 웃음 · 달빛계단'); assert.deepEqual(tree.moments.map((m) => m.note), ['달빛계단 함께', '달빛계단 웃는 거']); assert.equal(JSON.stringify([tree, await bare(server, tree.id)]).includes('남의비밀'), false); assert.notEqual(await open(server, tree.id), 'public');
  await up(dev, '/v51/space'); await p.locator('#spGather').click(); await p.locator('#gather[open]').waitFor(); await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-b', url: server.origin }]); await p.evaluate(() => Ask51.confirm()); await p.waitForFunction(() => !document.querySelector('#gather[open]') && !document.querySelector('.gtStrip')); assert.deepEqual(dev.errors.filter((e) => !/503/.test(e)), []);
});

test('#3184 방금 만든 트리에는 며칠 만에 축하를 하지 않는다. 날은 가장 이르게 담은 날부터 세고, 더 담아 서른을 채우면 한 번 축하한다', opts(), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; const rows = (n) => Array.from({ length: n }, (_, i) => ['순간 ' + i, '', 0, i % 6]);
  const full = await save(p, '한꺼번에', rows(30)), grow = await save(p, '하나씩', rows(29)); await up(dev, '/v51/tree?t=' + full); await p.waitForTimeout(1500); assert.equal(await p.locator('#cheer[open]').count(), 0, '방금 만든 트리에는 저절로 뜨지 않는다');
  const line = (ago) => p.evaluate(async (ago) => { const t = { ...TreePage.tree, firstSavedAt: Date.now() - ago, moments: TreePage.tree.moments.map((m, i) => ({ ...m, at: Date.now() - (i < 29 ? ago : 0) })) }; Cheer.open(t, '', () => {}); const days = Cheer.days(t); document.querySelector('#cheerSteps button:last-child').click(); const text = document.getElementById('cheerLine').textContent; document.getElementById('cheer').close(); return [days, text]; }, ago);
  assert.doesNotMatch((await line(1000))[1], /일 만에/); const old = await line(4 * 864e5); assert.equal(old[0], 5); assert.match(old[1], /5일 만에/);
  await up(dev, '/v51/tree?t=' + grow); await p.waitForTimeout(300); await p.evaluate(async (k) => { await account.add(k, [{ momentKey: 'grow-' + crypto.randomUUID().slice(0, 8), id: 'aihubVid001', start: 500, hit: 501, end: 508, whole: false, out: false, note: '서른째', memo: '', shape: '', vertical: false, videoTitle: '영상' }]); }, grow); await up(dev, '/v51/tree?t=' + grow); await p.locator('#cheer[open]').waitFor({ timeout: 6000 }); assert.deepEqual(dev.errors, []);
});

test('#3213 만들기와 모으기 390·768·1366: 누름 칸 44px · 넘침 0 · 두 밝기 일곱 친구 대비 4.5', opts(150000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false; const thin = new Set();
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 768]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await p.setViewportSize({ width, height }); await save(p, '내 바다', [['여상 산 하나', '', 1, 0, '에이티즈 여상 최산'], ['여상 둘', '', 0, 1, '에이티즈 여상'], ['산 셋', '', 2, 2, '에이티즈 산']]); await tube(p, () => ({ body: { items: [{ videoId: 'tubeVideo01', title: '에이티즈 여상 최산 직캠', channelTitle: '채널', durationSeconds: 90 }] } }));
    await up(dev, '/v51/'); await openHub(p); await tell(p, '여상이랑 산이 웃는 하나 모아 줘'); await room(p).locator('.mkMore').click(); await p.waitForFunction(() => !!document.querySelector('.mkGrid em')); await audit(p, '만들기'); if (width !== 768) for (const x of await low(p)) thin.add(x.split(' ')[2]);
    await home(p); await p.locator('.hbStory[data-k=gather]').click(); await p.locator('#gather[open]').waitFor(); await p.locator('#gather button', { hasText: /^여상/ }).click(); await p.locator('#gather button', { hasText: /^산/ }).click(); await p.waitForFunction(() => document.querySelectorAll('.gtStrip button').length > 0); await audit(p, '모으기', '#gather'); assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
  assert.deepEqual([...thin].sort(), []);
});

test('#3376 최애 조합 창: 위쪽 소개 글 · 바로 모으기 칸 · 제목 차례가 디자인 11판과 같다', opts(120000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false;
  const LEAD = '좋아하는 둘이 함께 나온 순간만 쏙 골라 한 그루로 엮어 줄게. 사람에 느낌을 더해도 돼. 원래 트리는 그대로야';
  // 바로 모을 것이 없으면 '누가 나온 순간을 모을까?' 하나뿐이다
  const one = await device(browser, server.origin, { width: 1366 }), q = one.p; await save(q, '하나', [['하나뿐', '', -1, 0, '영상']]);
  await up(one, '/v51/space'); await q.locator('#spGather').click(); await q.locator('#gather[open]').waitFor({ timeout: 9000 });
  assert.equal(await q.locator('#gather .jnLead').textContent(), LEAD, '위쪽 소개 글');
  assert.equal(await q.locator('#gather .gtQuick button').count(), 0, '바로 모으기가 없으면 빈 칸을 두지 않는다');
  assert.equal(await q.locator('#gather h3').first().textContent(), '누가 나온 순간을 모을까?');
  await one.ctx.close();
  // 함께 나온 둘이 많으면 바로 모으기 칸이 생기고, 그때 첫 제목이 '직접 고르기'로 바뀐다
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await save(p, '내 바다', [0, 1, 2, 3, 4].map((i) => ['같이 ' + i, '', 0, 0, '에이티즈 여상 최산']));
  await up(dev, '/v51/space'); await p.locator('#spGather').click(); await p.locator('#gather[open]').waitFor({ timeout: 9000 });
  assert.deepEqual(await p.locator('#gather h3').allTextContents(), ['바로 모으기', '직접 고르기', '이 느낌만 (안 골라도 돼요)', '이 말이 든 것만 (안 적어도 돼요)', '어디에서 찾을까?'], '칸 차례');
  const quick = p.locator('#gather .gtQuick button'); assert.ok(await quick.count() >= 1, '바로 모으기 칸에 누를 것이 있다');
  assert.match(await quick.first().textContent(), /개$/, '누르는 단추에 몇 개인지 적는다');
  await quick.first().click(); await p.waitForFunction(() => document.querySelectorAll('.gtStrip button').length > 0, null, { timeout: 9000 });
  assert.equal(await quick.first().getAttribute('aria-pressed'), 'true', '고른 바로 모으기는 눌린 모양');
  assert.deepEqual(dev.errors, []);
});
