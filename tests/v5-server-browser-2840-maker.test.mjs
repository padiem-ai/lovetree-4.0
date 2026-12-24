// #3184 러브트리 5.1 트리 만들어 줘 · 골라서 모으기(/v51/maker.js · maker-read.mjs): 말 읽기, 함께 나온 순간만, 누르기 전 유튜브 요청 0, 남의 메모, 손님 이어하기, 방금 만든 트리의 축하.
// 진짜 유튜브와 AI 는 부르지 않는다. 유튜브 찾기는 화면 앞의 대역이, 공개 순간 찾기와 담기는 실제 서버 코드가 답한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, page, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { asked, listUrl, read, pick, seek } from '../public/v51/maker-read.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #3184 트리 만들기 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #3184 트리 만들기 시험을 건너뜀'; }
const opts = (timeout = 90000) => ({ skip: REQUIRE ? false : skip, timeout });
const HANDLES = { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' };
const start = async (t, more = {}) => {
  const server = await startV5Server({ root: SITE, handles: { ...HANDLES }, ...more }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const share = (c) => 'share' + c.repeat(20);
const IDS = [VIDEO, 'aihubVid001', 'aihubVid002', 'aihubVid003', 'aihubVid004', 'aihubVid005'];
// [한마디, 메모, 느낌 번호, 영상 번호, 영상 제목]
const save = (p, name, rows) => p.evaluate(async ({ name, rows, IDS }) => { const s = crypto.randomUUID().slice(0, 8); return (await account.save({ name, skin: 'mind', moments: rows.map(([note, memo = '', feel = -1, v = 0, title = '영상'], i) => ({ momentKey: 'hub-' + s + '-' + i, id: IDS[v], start: 10 + i * 20, hit: 11 + i * 20, end: 18 + i * 20, whole: false, out: false, note, memo, shape: feel < 0 ? '' : glyphs[feel], vertical: false, videoTitle: title })) })).key; }, { name, rows, IDS });
const up = async (dev, path) => { await dev.go(path); await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !!globalThis.Limo51 && !!globalThis.Data51 && (!location.pathname.endsWith('/tree') || !!TreePage.tree), null, { timeout: 20000 }); };
const publish = async (browser, server, as, name, rows, id) => {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' }), p = await ctx.newPage();
  await p.goto(server.origin + '/auth/login?next=%2Fv51%2F&as=' + as, { waitUntil: 'load' });
  await p.waitForFunction((n) => typeof Store === 'object' && Store.nick === n, HANDLES[as], { timeout: 20000 });
  const key = await save(p, name, rows); await ctx.close(); await server.publish({ subjectId: as, treeId: key, shareId: id, discoverable: true }); return key;
};
const openHub = async (p, how = 'small') => { await p.evaluate((how) => Ask51.open(how), how); await p.locator('#askLog .hub').waitFor({ timeout: 8000 }); };
// 이 화면이 보낸 모든 요청의 주소와 본문
const spy = (p) => { const sent = []; p.on('request', (r) => sent.push({ url: decodeURIComponent(r.url()), path: new URL(r.url()).pathname, method: r.method(), body: r.postData() || '' })); return sent; };

const tube = async (p, answer) => { const asked = []; await p.route('**/api/youtube/search**', (r) => { asked.push(new URL(r.request().url()).searchParams.get('q')); const a = answer(asked.length); return r.fulfill({ status: a.status || 200, contentType: 'application/json', body: JSON.stringify(a.body) }); }); return asked; };
const said = (p) => p.locator('#askLog .akLocal').last();
const ask = async (p, text) => { await p.locator('#askInput').fill(text); await p.locator('#askInput').press('Enter'); await p.waitForFunction((x) => { const r = [...document.querySelectorAll('#askLog .akLocal')].at(-1); return r?.querySelector('.lmMe')?.textContent === x && !!r.querySelector('.mkBox') && !r.querySelector('.mkCrew.on'); }, text, { timeout: 12000 }); };
const cells = (p) => said(p).locator('.mkOne').evaluateAll((l) => l.map((b) => [b.querySelector('b').textContent, b.querySelector('small').textContent, b.getAttribute('aria-pressed') === 'true']));
const treesOf = async (server, who = 'subject-a') => (await server.workspace(who))?.doc?.trees || [];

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

test('#3184 트리 만들어 줘: 내 순간 · 추천 · 공개에서 모아 대화 안에서 보여 주고, 유튜브는 누른 때 한 번만, 누른 때에만 나만 보기로 저장한다', opts(150000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false;
  await publish(browser, server, 'subject-b', 'B 공개', [['반짝우산 둘이', '남의비밀메모', 1, 1, '에이티즈 여상 최산 공개'], ['반짝우산 혼자', '남의비밀메모', 1, 2, '에이티즈 여상 공개']], share('B')); await publish(browser, server, 'subject-c', 'C 공개', [['반짝우산 차단', '', 1, 3, '에이티즈 여상 최산 차단'], ['다른 말', '', 1, 4]], share('C'));
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; const key = await save(p, '내 바다', [['반짝우산 함께', '내메모 하나', 1, 0, '에이티즈 여상 최산 무대'], ['반짝우산 나만', '내메모 둘', 1, 5, '에이티즈 여상 무대'], ['함께 설렘', '', 0, 5, '에이티즈 여상 최산 다른 날']]);
  await up(dev, '/v51/'); await p.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith('lt5.extrasImported.'))); const searches = await tube(p, () => ({ body: { items: [['tubeVideo01', '에이티즈 여상 최산 직캠'], ['tubeVideo02', '에이티즈 여상 직캠'], [VIDEO, '에이티즈 여상 최산 이미']].map(([videoId, title]) => ({ videoId, title, channelTitle: '채널', durationSeconds: 100 })) } }));
  await p.route('**/people/tester_c/block', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })); await p.evaluate(() => Safe.open({ kind: 'lovee', shareId: '', who: 'tester_c', text: 'tester_c' })); await p.locator('#safe .sfRow.stop').click(); await p.locator('#askYes').click(); await p.waitForFunction(() => Safe.hidesWho('tester_c'));
  const sent = spy(p); await openHub(p, 'big'); assert.equal(sent.some((r) => /\/maker/.test(r.path) && !/maker-read/.test(r.path)), false, '만들기 화면은 쓸 때 받는다');
  await ask(p, '여상이랑 산이 나온 반짝우산 모아 줘'); assert.deepEqual(await cells(p), [['반짝우산 함께', '내 순간', true], ['반짝우산 둘이', 'tester_b', true]], '두 사람이 함께 나온 순간만, 차단한 것은 없다');
  assert.equal(await p.locator('dialog[open]').count(), 0, '새 창을 띄우지 않는다'); assert.deepEqual(searches, [], '누르기 전 유튜브 요청 0'); assert.equal((await treesOf(server)).length, 1);
  await said(p).locator('.mkMore').click(); await p.waitForFunction(() => document.querySelectorAll('.mkOne').length === 3 && !document.querySelector('.mkCrew.on')); assert.deepEqual((await cells(p)).at(-1), ['에이티즈 여상 최산 직캠', '유튜브', true], '함께 나온 것만, 이미 있는 영상은 빼고'); assert.equal(searches.length, 1); assert.match(searches[0], /여상.*산.*반짝우산/); assert.equal(await said(p).locator('.mkMore').isVisible(), false, '한 번만');
  await said(p).locator('.mkOne').nth(0).click(); assert.equal(await said(p).locator('.akYes').textContent(), '2개로 트리 만들기'); await said(p).locator('.mkOne').nth(0).click(); await said(p).locator('.mkFoot .mkName').fill('둘이 함께'); assert.equal((await treesOf(server)).length, 1, '누르기 전에는 저장하지 않는다');
  for (const r of sent) assert.equal(/내메모|남의비밀/.test(r.url + r.body), false, r.path); const from = sent.length;
  await said(p).locator('.akYes').click(); await p.waitForFunction((k) => TreePage.tree && TreePage.tree.key !== k && TreePage.tree.moments.length === 3, key, { timeout: 15000 });
  const made = (await treesOf(server)).find((x) => x.id !== key), extras = await server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: made.id }), all = JSON.stringify([made, extras]); assert.equal(made.title, '둘이 함께'); assert.equal(all.includes('남의비밀'), false, '남의 메모는 없다'); assert.ok(all.includes('내메모 하나'), '내 순간의 메모는 함께 온다'); assert.equal(all.includes('내메모 둘'), false);
  assert.equal(sent.slice(from).filter((r) => /\/api\/visits\//.test(r.path)).length, 1, '남의 순간은 지금의 담기와 같은 길로'); assert.notEqual((await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: made.id }))?.visibility, 'public'); assert.equal((await treesOf(server)).find((x) => x.id === key).moments.length, 3, '원래 트리는 그대로');
  assert.deepEqual(sent.filter((r) => /ai-assist\/ask/.test(r.path)), []); assert.deepEqual(dev.errors, []);
});

test('#3184 없음과 실패: 함께 나온 순간이 없으면 [한 명이라도], 못 읽었으면 다시 시도, 유튜브 횟수 끝남과 실패, 화면을 못 받으면 다시 시도', opts(), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev; server.assist.enabled = false; await save(p, '내 바다', [['호수정원 하나', '', 1, 0, '에이티즈 여상'], ['호수정원 둘', '', 1, 1, 'BTS 정국']]); await up(dev, '/v51/');
  const searches = await tube(p, (n) => (n === 1 ? { status: 503, body: { error: { code: 'youtube_search_unavailable' } } } : { status: 429, body: { error: { code: 'youtube_search_limit' } } }));
  await p.route('**/v51/maker.js', (r) => r.abort()); await openHub(p); await p.locator('.hbTwo [data-k=make]').click(); await said(p).locator('.akActs button', { hasText: '다시 시도' }).waitFor(); await p.unroute('**/v51/maker.js');
  await up(dev, '/v51/'); await openHub(p); await p.locator('.hbTwo [data-k=make]').click(); await said(p).locator('.lmSay').waitFor(); await p.locator('#askInput').fill('여상 정국 호수정원'); await p.locator('#askInput').press('Enter'); await p.waitForFunction(() => { const r = [...document.querySelectorAll('.akLocal')].at(-1); return !!r?.querySelector('.mkBox') && !r.querySelector('.mkCrew.on'); });      // [트리 만들어 줘] 뒤의 첫 말은 그 부탁으로 읽는다
  assert.equal(await said(p).locator('.mkOne').count(), 0); assert.match(await said(p).innerText(), /함께 나온 순간은 아직 없어/); await said(p).locator('.mkMore').click(); await said(p).locator('.mkAgain').click(); await p.waitForFunction(() => /횟수/.test([...document.querySelectorAll('.mkCrew span')].at(-1)?.textContent || '')); assert.equal(searches.length, 2); assert.equal(await said(p).locator('.mkAgain').count(), 0);
  await said(p).locator('.hbPick button', { hasText: '한 명이라도' }).click(); await p.locator('.gtForm').waitFor(); await p.waitForFunction(() => document.querySelectorAll('.mkOne').length === 2);
  await p.route('**/api/public/moment-search', (r) => r.fulfill({ status: 503, body: '' })); await p.locator('#askHome').click(); await ask(p, '여상 호수정원 모아 줘'); assert.match(await said(p).locator('.mkSteps').first().innerText(), /읽지 못했어/); assert.equal(await said(p).locator('.mkAgain').count(), 1); assert.deepEqual(await cells(p), [['호수정원 하나', '내 순간', true]], '읽은 것은 그대로 보인다');
  assert.deepEqual(dev.errors.filter((e) => !/503|429|maker\.js/.test(e)), []);
});

test('#3184 골라서 모으기: 나의 공간과 AI 창에서 열고, 함께/한 명이라도 · 느낌 · 낱말 · 어디서로 골라 새 트리로. 뺀 것은 공개 순간이 늦게 와도 그대로다', opts(150000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false; await publish(browser, server, 'subject-b', 'B 공개', [['달빛계단 웃는 거', '남의비밀', 1, 4, '에이티즈 여상 최산 공개'], ['그 밖', '', 1, 5]], share('B'));
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; const key = await save(p, '내 바다', [['달빛계단 함께', '', 1, 0, '에이티즈 여상 최산'], ['달빛계단 여상', '', 1, 1, '에이티즈 여상'], ['달빛계단 산', '', 0, 2, '에이티즈 산']]); await up(dev, '/v51/space'); const sent = spy(p);
  await p.locator('#spGather').click(); await p.locator('.gtForm').waitFor({ timeout: 9000 }); const chip = (text) => p.locator('.gtForm button', { hasText: text }), found = async () => (await cells(p)).map((x) => x[0]), count = (n) => p.waitForFunction((n) => document.querySelectorAll('.mkOne').length === n, n, { timeout: 9000 });
  await chip(/^여상 /).click(); await count(2); await chip(/^산 /).click(); await count(1); assert.deepEqual(await found(), ['달빛계단 함께'], '처음에는 함께 나온 순간만'); await chip('한 명이라도').click(); await count(3); await chip('웃음').click(); await count(2); assert.deepEqual(sent.filter((r) => /moment-search/.test(r.path)), [], '내가 담은 것만 고를 때는 묻지 않는다');
  await p.locator('.gtForm input').fill('달빛계단'); await count(2); let open = null; await p.route('**/api/public/moment-search', async (r) => { await new Promise((ok) => { open = ok; }); await r.continue(); }); await chip('공개된 순간도').click(); await count(2); await said(p).locator('.mkOne').nth(1).click(); await said(p).locator('.mkFoot .mkName').fill('달빛 모음'); for (let i = 0; i < 50 && !open; i++) await p.waitForTimeout(50); open(); await count(3);
  assert.deepEqual(await cells(p), [['달빛계단 함께', '내 순간', true], ['달빛계단 여상', '내 순간', false], ['달빛계단 웃는 거', 'tester_b', true]]); assert.equal(await said(p).locator('.mkFoot .mkName').inputValue(), '달빛 모음'); assert.equal((await treesOf(server)).length, 1);
  await said(p).locator('.akYes').click(); await p.waitForFunction((k) => TreePage.tree && TreePage.tree.key !== k && TreePage.tree.moments.length === 2, key, { timeout: 15000 }); const made = (await treesOf(server)).find((x) => x.id !== key); assert.equal(made.title, '달빛 모음'); assert.deepEqual(made.moments.map((m) => m.note), ['달빛계단 함께', '달빛계단 웃는 거']);
  // 다른 회원으로 바뀌면 고르던 것이 남지 않는다.
  assert.equal(await said(p).locator('.akYes').textContent(), '트리로 만들었어'); await p.locator('#askHome').click(); await p.locator('.hbTwo [data-k=gather]').click(); await p.locator('.gtForm').first().waitFor(); await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-b', url: server.origin }]); await p.evaluate(() => Ask51.confirm()); await p.waitForFunction(() => !document.querySelector('.gtForm')); assert.deepEqual(dev.errors, []);
});

test('#3184 손님: 추천 트리와 공개 순간으로 엮고, 만들기를 누르면 가입으로 이어지며, 돌아오면 뺀 것과 이름이 그대로다. 재생목록 주소는 지금 있는 담기 화면을 연다', opts(), async (t) => {
  const { server, browser } = await start(t); await publish(browser, server, 'subject-b', 'B 공개', [['유리온실 하나', '남의비밀', 0, 1], ['유리온실 둘', '', 0, 2], ['유리온실 셋', '', 0, 3]], share('B')); const g = await page(browser, server.origin, { width: 390 }), { p } = g; await up(g, '/v51/'); const searches = await tube(p, () => ({ body: { items: [] } })); await openHub(p);
  await ask(p, '유리온실 순간 모아 줘'); assert.equal((await cells(p)).length, 3); assert.equal(await said(p).locator('.mkMore').count(), 0, '손님에게는 유튜브 단추가 없다'); await said(p).locator('.mkOne').nth(1).click(); await said(p).locator('.mkFoot .mkName').fill('온실 모음'); await said(p).locator('.akYes').click(); await p.locator('#join[open]').waitFor(); assert.equal((await treesOf(server)).length, 0);
  await p.goto(server.origin + '/auth/login?next=%2Fv51%2F', { waitUntil: 'load' }); await p.waitForFunction(() => document.querySelectorAll('.mkOne').length === 2, null, { timeout: 15000 }); assert.equal(await said(p).locator('.mkFoot .mkName').inputValue(), '온실 모음'); assert.equal((await treesOf(server)).length, 0, '돌아온 것만으로는 저장하지 않는다');
  await said(p).locator('.akYes').click(); await p.waitForFunction(() => TreePage.tree?.moments.length === 2, null, { timeout: 15000 }); const [made] = await treesOf(server); assert.equal(made.title, '온실 모음'); assert.equal(JSON.stringify([made, await server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: made.id })]).includes('남의비밀'), false); assert.notEqual((await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: made.id }))?.visibility, 'public');
  await p.route('**/api/youtube/playlist**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) })); await up(g, '/v51/'); await openHub(p); await p.locator('#askInput').fill('https://www.youtube.com/playlist?list=PLabcdefghijklmnop'); await p.locator('#askInput').press('Enter'); await p.waitForFunction(() => PlaylistImport.on, null, { timeout: 9000 }); assert.equal(await p.evaluate(() => Ask51.on), false); assert.deepEqual(searches, []); assert.deepEqual(g.errors, []);
});

test('#3184 방금 만든 트리에는 며칠 만에 축하를 하지 않는다. 날은 심은 날부터 세고, 더 담아 서른을 채우면 한 번 축하한다', opts(), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; const rows = (n) => Array.from({ length: n }, (_, i) => ['순간 ' + i, '', 0, i % 6]);
  const full = await save(p, '한꺼번에', rows(30)), grow = await save(p, '하나씩', rows(29)); await up(dev, '/v51/tree?t=' + full); await p.waitForTimeout(1500); assert.equal(await p.locator('#cheer[open]').count(), 0, '방금 만든 트리에는 저절로 뜨지 않는다');
  const line = (ago) => p.evaluate(async (ago) => { const t = TreePage.tree; Cheer.open({ ...t, firstSavedAt: Date.now() - ago }, '', () => {}); await new Promise((r) => setTimeout(r, 0)); const days = Cheer.days({ ...t, firstSavedAt: Date.now() - ago }); for (let i = 0; i < 100 && !/가득|찼/.test(document.getElementById('cheerLine').textContent); i++) await new Promise((r) => setTimeout(r, 100)); const text = document.getElementById('cheerLine').textContent; document.getElementById('cheer').close(); return [days, text]; }, ago);
  assert.doesNotMatch((await line(1000))[1], /일 만에/); const old = await line(4 * 864e5); assert.equal(old[0], 5); assert.match(old[1], /5일 만에/);
  await up(dev, '/v51/tree?t=' + grow); await p.waitForTimeout(300); await p.evaluate(async (k) => { await account.add(k, [{ momentKey: 'grow-' + crypto.randomUUID().slice(0, 8), id: 'aihubVid001', start: 500, hit: 501, end: 508, whole: false, out: false, note: '서른째', memo: '', shape: '', vertical: false, videoTitle: '영상' }]); }, grow); await up(dev, '/v51/tree?t=' + grow); await p.locator('#cheer[open]').waitFor({ timeout: 6000 }); assert.deepEqual(dev.errors, []);
});

test('#3184 만들기와 모으기 390·768·1366: 누름 칸 44px · 넘침 0 · 두 밝기 일곱 친구 대비 4.5 · 창을 연 채 재생이 이어진다', opts(180000), async (t) => {
  const { server, browser } = await start(t);
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 768]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await p.setViewportSize({ width, height }); const key = await save(p, '내 바다', [['여상 산 하나', '', 1, 0, '에이티즈 여상 최산'], ['여상 둘', '', 0, 1, '에이티즈 여상'], ['산 셋', '', 2, 2, '에이티즈 산']]); await tube(p, () => ({ body: { items: [{ videoId: 'tubeVideo01', title: '에이티즈 여상 최산 직캠', channelTitle: '채널', durationSeconds: 90 }] } }));
    await up(dev, '/v51/tree?t=' + key); await p.locator('#seePlay').click(); await p.waitForFunction(() => TreePage.playing && !!document.querySelector('#seeStage iframe'), null, { timeout: 9000 }); await p.evaluate(() => { window.__film = document.querySelector('#seeStage iframe'); }); await openHub(p);
    const audit = async (tag) => { const bad = await p.evaluate(() => { const b = document.getElementById('askBox'), r = b.getBoundingClientRect(), out = []; if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5) out.push('화면 밖'); if (document.documentElement.scrollWidth > innerWidth + 1) out.push('가로 넘침'); for (const e of b.querySelectorAll('button,a,textarea')) { if (!e.getClientRects().length) continue; const x = e.getBoundingClientRect(); if (x.width < 43.6 || x.height < 43.6) out.push('작음 ' + (e.ariaLabel || e.textContent)); if (x.left < r.left - 0.5 || x.right > r.right + 0.5) out.push('넘침 ' + e.textContent); if (e.scrollWidth > e.clientWidth + 1 && !e.matches('textarea')) out.push('글자 잘림 ' + e.textContent); } if (/undefined|\bnull\b|NaN|\{[a-z]\}|hb_|ak_/.test(b.innerText)) out.push('글자'); return out; }); assert.deepEqual(bad, [], width + ' ' + tag); };
    const low = () => p.evaluate(() => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; }, mix = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3])), lum = (v) => { const [r, g, b] = v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, out = [], root = document.documentElement, ids = Brand.ids, was = [root.dataset.theme, Brand.now];
      for (const theme of ['dark', 'light']) for (const id of ids) { root.dataset.theme = theme; Brand.fix(id); for (const e of document.querySelectorAll('#askBox *')) { if (!e.getClientRects().length || e.closest('svg') || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue; const up = []; for (let n = e; n && n.nodeType === 1; n = n.parentElement) { up.push(rgb(getComputedStyle(n).backgroundColor)); if (up.at(-1)[3] === 1) break; } const back = up.reverse().reduce((b, a) => mix(a, b), [0, 0, 0]), [a, b] = [lum(mix(rgb(getComputedStyle(e).color), back)), lum(back)].sort((x, y) => y - x), r = (a + 0.05) / (b + 0.05); if (r < 4.5) out.push([theme, id, e.className || e.tagName, e.textContent.slice(0, 12), r.toFixed(2)].join(' ')); } } root.dataset.theme = was[0] || 'dark'; Brand.fix(was[1]); return [...new Set(out)]; });
    await audit('첫 화면'); await ask(p, '여상이랑 산이 웃는 하나 모아 줘'); await said(p).locator('.mkMore').click(); await p.waitForFunction(() => document.querySelectorAll('.mkOne .mkYt').length === 1); await said(p).locator('.mkOne').first().click(); await audit('만들기'); if (width !== 768) assert.deepEqual(await low(), [], width + ' 만들기 대비');
    await p.locator('#askHome').click(); await p.locator('.hbTwo [data-k=gather]').click(); await p.locator('.gtForm').waitFor(); await p.locator('.gtForm button', { hasText: /^여상 / }).click(); await p.locator('.gtForm button', { hasText: /^산 / }).click(); await p.waitForFunction(() => [...document.querySelectorAll('.akLocal')].at(-1).querySelectorAll('.mkOne').length === 1); await audit('모으기'); if (width !== 768) assert.deepEqual(await low(), [], width + ' 모으기 대비');
    await p.locator('#askBig').click(); await p.waitForTimeout(300); await audit('모으기 크게'); assert.deepEqual(await p.evaluate(() => { const b = document.getElementById('askBox').getBoundingClientRect(), f = document.querySelector('#seeStage iframe'), r = f.getBoundingClientRect(); return [TreePage.playing, f === window.__film, b.left < r.right - 1 && b.right > r.left + 1 && b.top < r.bottom - 1 && b.bottom > r.top + 1]; }), [true, true, false], width + ' 재생이 이어지고 재생기를 덮지 않는다');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});
