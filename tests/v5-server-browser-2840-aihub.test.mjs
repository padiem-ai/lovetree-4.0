// #3184 러브트리 5.1 AI 창 하나(/v51/ask.js · limo.js · hub.js): 첫 화면 여섯, 답의 차례, 내 메모가 나가지 않는 것, 취향 카드, 손님이 가입한 뒤 이어지는 것.
// 진짜 AI 와 유튜브는 부르지 않는다. 도우미는 시험 서버의 대역이 답하고, 공개 순간 찾기는 실제 서버 코드가 답한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, page, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { kindOf } from '../public/v51/limo-find.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #3184 AI 창 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #3184 AI 창 시험을 건너뜀'; }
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
const card = async (p, k) => { if (!await p.locator('.hub').count()) await p.locator('#askHome').click(); await p.locator('.hbCards [data-k=' + k + ']').click(); await settled(p); return last(p); };
const last = (p) => p.locator('#askLog .akLocal').last();
const settled = (p) => p.waitForFunction(() => { const r = [...document.querySelectorAll('#askLog .akLocal')].at(-1); return !!r && !r.querySelector('.hbWait') && !!r.querySelector('.lmSay'); }, null, { timeout: 12000 });
// 이 화면이 보낸 모든 요청의 주소와 본문
const spy = (p) => { const sent = []; p.on('request', (r) => sent.push({ url: decodeURIComponent(r.url()), path: new URL(r.url()).pathname, method: r.method(), body: r.postData() || '' })); return sent; };

test('#3184 적은 말의 갈 곳: 읽고 써야 하는 부탁만 AI 로, 찾는 말은 찾기로, 헷갈리면 찾기와 함께', () => {
  for (const s of ['이 장면 설명해 줘', '소개글 써 줘', '친구한테 보낼 편지 좀 써 줘', '이 가사 번역해주세요', '두 무대 비교해 줘', '트리 이름 지어 줘', 'explain this scene']) assert.equal(kindOf(s), 'write', s);
  for (const s of ['여상', '여상 웃는 거', '눈 마주친 순간 찾아 줘', '비 오는 날 무대 보여 줘', '울컥한 라이브', '이야기 나온 장면 찾아 줘']) assert.equal(kindOf(s), 'find', s);
  for (const s of ['여상이 왜 좋을까?', '다음에 뭐 담을지 추천', '이 노래 어때', '트리 공개는 어떻게 하나요']) assert.equal(kindOf(s), 'both', s);
});

test('#3184 AI 가 꺼져 있어도 여섯이 모두 되고, 내 메모는 어떤 요청에도 없고, 유튜브와 AI 는 부르지 않는다', opts(150000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false;
  await publish(browser, server, 'subject-b', 'B 공개', [['은하수 아래 노래', '', 0, 1], ['다른 장면', '', 1, 2]], share('B'));
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await save(p, '내 바다', [['은하수 아래 웃음', '비밀조개메모 은하수비밀', 0, 0], ['강가 산책', '비밀둘째메모', 1, 3], ['꽁꽁머리말이야', '꽁꽁머리말이야\n꽁꽁뒷글', 2, 4]]);
  const sent = spy(p);
  await up(dev, '/v51/'); assert.equal(sent.some((r) => /\/v51\/hub\.(js|css)$/.test(r.path)), false, '첫 화면에서는 새 코드를 받지 않는다');
  // 회원 자신의 메모를 자기 계정에 올리는 처음 한 번의 저장(전부터 있던 것)이 끝난 뒤부터 센다.
  await p.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith('lt5.extrasImported.')), null, { timeout: 9000 }); const boot = sent.length;
  await openHub(p); assert.equal(sent.filter((r) => /\/v51\/hub\.js$/.test(r.path)).length, 1, '창을 처음 열 때 받는다');
  assert.match(await p.locator('#askNote').textContent(), /AI는 지금 쓸 수 없어요/);
  assert.deepEqual(await p.locator('.hbCards b').allTextContents(), ['기억나는 말로 찾기', '지금 기분으로 보기', '같은 마음으로 멈춘 순간', '오늘 볼 것 셋', '친구한테 최애 영업하기', '내 통계 보기']);

  // 1) 보기로 내놓은 말은 모두 정말 찾아진다.
  let room = await card(p, 'find'); const tries = await room.locator('.hbPick button').allTextContents(); assert.ok(tries.length >= 2, tries.join());
  for (const w of tries) assert.ok(await p.evaluate(async (w) => { await Limo51.shelfReady(); return Limo51.rank(Limo51.split(w), [...Limo51.own(), ...Limo51.shelf()]).length; }, w) > 0, w);
  await room.locator('.hbPick button').first().click(); await p.waitForFunction(() => document.querySelector('.akLocal[data-kind=look] .lmMe')?.dataset.limoDone === '1', null, { timeout: 9000 }); assert.ok(await p.locator('.akLocal[data-kind=look] .lmRow').count() > 0);
  // 2) 기분: 고른 느낌의 순간만
  room = await card(p, 'feel'); assert.deepEqual(await room.locator('.hbPick button').allTextContents(), ['설렘', '웃음', '뭉클', '멋짐', '귀여움']);
  await room.locator('.hbPick button').nth(1).click(); await settled(p); room = last(p); assert.ok((await room.locator('.lmGo b').allTextContents()).includes('강가 산책')); assert.equal((await room.innerText()).includes('은하수 아래 웃음'), false, '다른 느낌은 없다');
  // 3) 같은 마음: 메모의 낱말은 화면 안에서만, 한마디의 낱말만 공개 찾기로
  room = await card(p, 'same'); await room.locator('.lmGo', { hasText: '비밀조개메모' }).click(); await settled(p); room = last(p);
  assert.ok((await room.innerText()).includes('은하수 아래 노래'), '한마디의 낱말로 공개 순간도 찾는다'); assert.equal((await room.innerText()).includes('은하수 아래 웃음\n내 순간'), false, '시작한 순간은 빠진다');
  const asked = sent.filter((r) => r.path === '/api/public/moment-search').map((r) => JSON.parse(r.body)); assert.deepEqual(Object.keys(asked.at(-1)), ['words']); assert.ok(asked.at(-1).words.some((w) => w.startsWith('은하수')));
  // 메모의 첫머리가 옮겨 온 한마디도 보내지 않는다. 같은 말이 없으면 같은 느낌으로 고른다.
  const n = asked.length; room = await card(p, 'same'); await room.locator('.lmGo', { hasText: '꽁꽁머리말이야' }).click(); await settled(p); assert.match(await last(p).locator('.lmSay>p').first().textContent(), /같은 느낌\(뭉클\)/);
  assert.equal(sent.filter((r) => r.path === '/api/public/moment-search').length, n, '보낼 낱말이 없으면 묻지 않는다');
  // 4) 오늘 볼 것: 셋까지, 까닭 한 줄씩, 하루 동안 같다
  room = await card(p, 'today'); const why = await room.locator('.lmWhy').allTextContents(), today = await room.locator('.lmGo b').allTextContents(); assert.equal(today.length, 3); assert.equal(why.length, 3); assert.ok(why.every((x) => x.length > 3), why.join());
  room = await card(p, 'today'); assert.deepEqual(await room.locator('.lmGo b').allTextContents(), today);
  // 5) 영업: 실제로 넷 이상 모인 사람만, 고르면 다섯 장면
  room = await card(p, 'pitch'); assert.ok(await room.locator('.hbPick button').count() > 0); const who = await room.locator('.hbPick button').first().textContent(); await room.locator('.hbPick button').first().click(); await settled(p); room = last(p);
  assert.ok(await room.locator('.lmRow').count() >= 4); assert.equal(await room.locator('.lmMe').textContent(), who); assert.equal(await room.locator('.akYes').textContent(), '트리로 만들어 보내기');
  // 6) 통계: 세어서 나온 수
  room = await card(p, 'look'); const facts = await room.locator('.hbFacts li').allTextContents(); assert.equal(facts[0], '담은 순간 3개 · 트리 1그루'); assert.deepEqual(await room.locator('.hbBars em').allTextContents(), ['1', '1', '1']);
  await p.locator('#askInput').fill('내 통계 보여 줘'); await p.locator('#askInput').press('Enter'); assert.equal(await last(p).locator('.lmMe').textContent(), '내 통계 보기');

  assert.equal((await server.workspace('subject-a')).doc.trees.length, 1, '단추를 누르기 전에는 저장하지 않는다');
  for (const r of sent.slice(boot)) for (const secret of ['비밀조개메모', '은하수비밀', '비밀둘째메모', '꽁꽁']) assert.equal((r.url + r.body).includes(secret), false, secret + ' → ' + r.method + ' ' + r.path);
  assert.deepEqual(sent.filter((r) => /ai-assist\/ask|\/api\/youtube\//.test(r.path)).map((r) => r.path), [], 'AI 와 유튜브는 부르지 않는다');
  // 꺼져 있을 때 읽고 써야 하는 부탁: 사실대로 알리고, 찾기는 된다.
  await p.locator('#askInput').fill('강가 산책 설명해 줘'); await p.locator('#askInput').press('Enter'); await p.locator('.akErr').waitFor(); await p.locator('.akErr button', { hasText: '순간에서 찾아보기' }).click(); await p.waitForFunction(() => document.querySelector('.akLocal[data-kind=look] .lmMe')?.dataset.limoDone === '1');
  assert.ok((await p.locator('.akLocal[data-kind=look] .lmGo b').allTextContents()).includes('강가 산책')); assert.equal(sent.some((r) => r.path === '/api/ai-assist/ask'), false);
  // 트리로 만들기: 내 메모는 옮기지 않고, 메모에서 옮겨 온 한마디도 비운다. 새 트리는 나만 보기다.
  room = await card(p, 'feel'); await room.locator('.hbPick button').nth(2).click(); await settled(p); await last(p).locator('.akYes').click(); await p.waitForFunction((k) => TreePage.tree && TreePage.tree.key !== k && location.pathname.endsWith('/tree'), key, { timeout: 15000 });
  const made = (await server.workspace('subject-a')).doc.trees.find((x) => x.id !== key), extras = await server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: made.id }); assert.equal(made.title, '뭉클 모음'); assert.equal(/비밀|꽁꽁/.test(JSON.stringify([made, extras])), false);
  assert.notEqual((await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: made.id }))?.visibility, 'public');
  assert.deepEqual(dev.errors, []);
});

test('#3184 답의 차례: 내 순간 → 추천 트리 → 공개 순간 → 유튜브. 헷갈리면 [AI에게 물어보기]를 함께, 부탁은 바로 AI 로', opts(), async (t) => {
  const { server, browser } = await start(t); Object.assign(server.assist, { enabled: true, mode: 'ok', chunks: ['AI 답'], gap: 5 });
  await publish(browser, server, 'subject-b', 'B 공개', [['무대 장악 공개', '', 0, 1], ['다른 장면', '', 1, 2]], share('B'));
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await save(p, '내 바다', [['무대 장악 내 것', '무대비밀', 0, 0]]); await up(dev, '/v51/'); await openHub(p, 'big');
  const sent = spy(p), ask = async (text) => { await p.locator('#askInput').fill(text); await p.locator('#askInput').press('Enter'); }, done = (text) => p.waitForFunction((x) => { const m = document.querySelector('.akLocal[data-kind=look] .lmMe'); return m?.textContent === x && m.dataset.limoDone === '1'; }, text, { timeout: 9000 });
  await ask('무대 장악'); await done('무대 장악');
  const order = () => p.evaluate(() => [...document.querySelectorAll('.akLocal[data-kind=look] > :is(.lmSay,button)')].map((x) => (x.matches('button') ? x.textContent : x.querySelector('p').textContent.replace(/\d+개/, 'n'))));
  assert.deepEqual(await order(), ['내 순간 n', '추천 트리에서 n', '공개 순간에서 n', '유튜브에서 찾아 담기']); assert.equal(server.assist.asked.length, 0);
  await ask('무대 장악은 왜 좋을까?'); await done('무대 장악은 왜 좋을까?'); assert.deepEqual((await order()).slice(-2), ['AI에게 물어보기', '유튜브에서 찾아 담기']); assert.equal(server.assist.asked.length, 0, '누르기 전에는 묻지 않는다');
  await p.locator('.lmAsk').click(); await p.waitForFunction(() => document.querySelector('#askLog .akTurn.assistant .akText')?.textContent === 'AI 답'); assert.equal(server.assist.asked.at(-1).question, '무대 장악은 왜 좋을까?');
  const n = sent.filter((r) => r.path === '/api/public/moment-search').length; await ask('무대 장악 소개글 써 줘'); await p.waitForFunction(() => document.querySelectorAll('#askLog .akTurn.assistant').length === 2 && !document.querySelector('.akDots'));
  assert.equal(sent.filter((r) => r.path === '/api/public/moment-search').length, n, '부탁은 찾지 않고 바로'); assert.equal(server.assist.asked.at(-1).history.length, 2, '찾은 것은 앞 대화에 없다');
  assert.equal(JSON.stringify(server.assist.asked).includes('무대비밀'), false); assert.equal(await p.evaluate(() => sessionStorage.getItem('ask51.chat.v1').includes('무대비밀')), false, '찾은 것은 저장하지 않는다');
  assert.equal(sent.some((r) => /\/api\/youtube\//.test(r.path)), false, '유튜브는 누르기 전에 요청 0'); assert.deepEqual(dev.errors, []);
});

test('#3184 취향 카드: 이 창에서 켠 때만, 이름과 말투만 보내고, 잊어 달라고 한 것과 메모는 없다. 회원이 바뀌면 창이 비워진다', opts(), async (t) => {
  const { server, browser } = await start(t); Object.assign(server.assist, { enabled: true, mode: 'ok', chunks: ['답'], gap: 5 });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await save(p, '내 바다', [['여상 웃음', '취향비밀메모', 1, 0, '여상 직캠'], ['정국 무대', '', 1, 1, '정국 직캠'], ['정국 또', '', 1, 2, '정국 직캠']]); await up(dev, '/v51/');
  await p.evaluate(() => Taste.put((v) => ({ ...v, tone: 'chic', forget: ['p:jungkook'] }))); await openHub(p, 'big'); await p.waitForFunction(() => Ask51.engine);
  const send = async (text) => { const n = server.assist.asked.length; await p.locator('#askInput').fill(text); await p.locator('#askInput').press('Enter'); await p.waitForFunction(() => document.getElementById('askStop').hidden && !document.querySelector('.akDots')); assert.equal(server.assist.asked.length, n + 1); return server.assist.asked.at(-1).body; };
  assert.equal('taste' in await send('소개글 써 줘'), false, '처음에는 꺼져 있다');
  await p.locator('#askInput').fill('적는 중'); await p.locator('#askTaste').click(); assert.match(await p.locator('#askNote').textContent(), /메모와 순간은 보내지 않아요/);
  const body = await send('다시 소개글 써 줘'); assert.deepEqual(body.taste.people, ['에이티즈 여상']); assert.deepEqual([body.taste.feels, body.taste.tone], [['웃음'], 'chic']); assert.deepEqual(Object.keys(body.taste).sort(), ['feels', 'fields', 'people', 'tone']); assert.equal(/취향비밀메모|정국|여상 웃음/.test(JSON.stringify(body.taste)), false);
  assert.match(await p.locator('#askHome').textContent(), /처음으로/); await card(p, 'look'); assert.ok(await p.locator('.akLocal .hbFacts').count() > 0);
  // 다른 회원으로 바뀐 채 찾으면 보내지 않고 창을 비운다. 다음 사람에게는 켠 것도 남지 않는다.
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-b', url: server.origin }]); await p.locator('#askInput').fill('여상'); await p.locator('#askInput').press('Enter');
  await p.waitForFunction(() => document.getElementById('askBox').hidden && !document.querySelector('#askLog :is(.akLocal,.akTurn,.lmRow)') && !document.getElementById('askInput').value && !sessionStorage.getItem('ask51.chat.v1'), null, { timeout: 8000 });
  await p.locator('#aiGo').click(); await p.waitForFunction(() => globalThis.Ask51 && Store.nick === 'tester_b', null, { timeout: 20000 }); await openHub(p, 'big'); await p.waitForFunction(() => Ask51.engine); await p.locator('#askInput').fill('ㅎ'); assert.equal(await p.locator('#askTaste').getAttribute('aria-pressed'), 'false');
  assert.equal(await p.locator('.hbHere [data-k=back]').count(), 0); assert.deepEqual(dev.errors, []);
});

test('#3184 보는 순간에서: 같은 마음과 내가 쓴 말이 먼저 나오고, 가리거나 차단한 것은 없으며, 창을 열고 키워도 재생이 이어진다(390·768·1366)', opts(180000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false;
  await publish(browser, server, 'subject-b', 'B 공개', [['은하수 하나', '', 0, 1, '은하수 직캠 가'], ['은하수 하나', '', 0, 2, '은하수 직캠 나']], share('B')); await publish(browser, server, 'subject-c', 'C 공개', [['은하수 셋', '', 0, 3]], share('C'));
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 768]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await p.setViewportSize({ width, height }); const key = await save(p, '내 바다 ' + width, [['은하수 내 것', '내가 쓴 은하수 메모', 0, 0]]);
    await up(dev, '/v51/tree?t=' + key); await p.locator('#seePlay').click(); await p.waitForFunction(() => TreePage.playing && !!document.querySelector('#seeStage iframe'), null, { timeout: 9000 });
    await p.evaluate(() => { window.__film = document.querySelector('#seeStage iframe'); window.__loads = 0; window.__film.addEventListener('load', () => { window.__loads++; }); });
    const same = async (tag) => { await p.waitForTimeout(500); assert.deepEqual(await p.evaluate(() => { const b = document.getElementById('askBox').getBoundingClientRect(), f = document.querySelector('#seeStage iframe'), r = f.getBoundingClientRect(); return [TreePage.playing, f === window.__film, window.__loads, !document.getElementById('askBox').hidden && b.left < r.right - 1 && b.right > r.left + 1 && b.top < r.bottom - 1 && b.bottom > r.top + 1]; }), [true, true, 0, false], width + ' ' + tag + ': 재생이 이어지고 재생기를 덮지 않는다'); };
    await openHub(p); await same('작게'); assert.deepEqual(await p.locator('.hbHere button').allTextContents(), ['이 순간과 같은 마음', '이 장면에서 내가 쓴 말']);
    await p.locator('.hbHere [data-k=said]').click(); assert.ok((await last(p).locator('.lmGo b').allTextContents()).includes('내가 쓴 은하수 메모')); await p.locator('#askHome').click();
    await p.locator('.hbHere [data-k=alike]').click(); await settled(p); const names = await last(p).locator('.lmGo').allInnerTexts(); assert.ok(names.some((x) => x.includes('은하수 하나') && x.includes('은하수 직캠 가')) && names.some((x) => x.includes('은하수 직캠 나')), '같은 한마디는 영상 제목으로 가른다: ' + names.join(' | '));
    await p.locator('#askBig').click(); await same('크게'); await p.locator('#askBig').click(); await same('다시 작게');
    // 가린 트리와 차단한 사람은 보이던 줄도 빠지고, 다시 찾아도 없다.
    await p.evaluate(async (id) => { const s = window.fetch; window.fetch = (u, o) => (String(u).includes('/people/tester_c/block') ? Promise.resolve(new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })) : s(u, o)); Safe.open({ kind: 'lovee', shareId: '', who: 'tester_c', text: 'tester_c' }); }, share('C'));
    await p.locator('#safe .sfRow.stop').click(); await p.locator('#askYes').click(); await p.waitForFunction(() => ![...document.querySelectorAll('.lmRow')].some((x) => x.textContent.includes('은하수 셋')), null, { timeout: 5000 });
    if (!await p.evaluate(() => Ask51.on)) await openHub(p); else await p.locator('#askHome').click();
    await p.locator('.hbHere [data-k=alike]').click(); await settled(p); assert.equal((await last(p).innerText()).includes('은하수 셋'), false); assert.ok((await last(p).innerText()).includes('은하수 하나'));
    await p.locator('#askClose').click(); await same('닫기').catch((e) => { throw e; }); assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3184 남의 공개 순간으로 트리 만들기: 한 트리의 것은 한 번에 담아 한도에 걸리지 않고, 걸리면 기다렸다 이어 담으며, 메모는 없고 나만 보기다', opts(), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false;
  await publish(browser, server, 'subject-b', 'B 공개', IDS.slice(0, 5).map((_, i) => ['반짝노을 ' + i, '남의비밀 ' + i, 0, i, '노을 영상 ' + i]), share('B')); await publish(browser, server, 'subject-c', 'C 공개', [['반짝노을 여섯', '남의비밀', 0, 5, '노을 영상 6'], ['다른 말', '', 1, 0]], share('C'));
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; const key = await save(p, '내 바다', [['반짝노을 내 것', '', 0, 0, '내 영상']]); await up(dev, '/v51/tree?t=' + key); await openHub(p, 'big');
  await p.evaluate(() => { const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => wait(f, ms === 10500 ? 60 : ms, ...a); });      // 한도에 걸린 뒤 쉬는 시간만 짧게
  let stopped = 0; await p.route('**/api/visits/*/tree/save', (r) => (stopped++ ? r.continue() : r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: { code: 'rate_limited' } }) })));
  const sent = spy(p); await p.locator('.hbHere [data-k=alike]').click(); await settled(p); assert.equal(await p.evaluate(() => { document.querySelectorAll('.akLocal .lmMore').forEach((b) => b.click()); return document.querySelectorAll('.akLocal .lmRow').length; }), 5, '시작한 영상은 빼고 다섯');
  await last(p).locator('.akYes').click(); await p.waitForFunction((k) => TreePage.tree && TreePage.tree.key !== k && TreePage.tree.moments.length === 5, key, { timeout: 40000 });
  assert.equal(sent.filter((r) => /\/api\/visits\//.test(r.path)).length, 3, '트리마다 한 번, 한도에 걸린 것만 다시');
  const made = (await server.workspace('subject-a')).doc.trees.find((x) => x.id !== key); assert.equal(JSON.stringify([made, await server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: made.id })]).includes('남의비밀'), false);
  assert.notEqual((await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: made.id }))?.visibility, 'public'); assert.equal(made.title, '반짝노을 내 것'); assert.deepEqual(dev.errors.filter((e) => !/429/.test(e)), []);
});

test('#3184 손님: 여섯이 되고, 고른 것을 저장하려 하면 가입으로 이어지며, 로그인하고 돌아오면 그대로 남아 누른 때에만 저장한다', opts(), async (t) => {
  const { server, browser } = await start(t), g = await page(browser, server.origin, { width: 390 }), { p } = g; await up(g, '/v51/'); const sent = spy(p); await openHub(p);
  let room = await card(p, 'look'); assert.match(await room.innerText(), /지금 0개 있어/); room = await card(p, 'today'); assert.equal(await room.locator('.lmRow').count(), 3);
  room = await card(p, 'feel'); await room.locator('.hbPick button').first().click(); await settled(p); const picked = await p.evaluate(() => [...[...document.querySelectorAll('.akLocal')].at(-1).querySelectorAll('.lmGo b')].map((x) => x.textContent)); assert.ok(picked.length > 1);
  for (const k of ['use', 'notice']) { await p.locator('#askHome').click(); await p.locator('.hbFoot button', { hasText: k === 'use' ? '사용법' : '새 소식' }).click(); await p.locator('#mine[open]').waitFor(); assert.equal(await p.locator('#mine .mnBack').count(), 0); await p.locator('#mine .mnX').click(); await p.locator('.hbHere [data-k=back]').click(); }
  assert.equal(sent.some((r) => r.path.includes('ai-assist')), false, '손님은 도우미 길을 부르지 않는다');
  await last(p).locator('.akYes').click(); await p.locator('#join[open]').waitFor(); assert.equal(await server.workspace('subject-a'), null);
  await p.goto(server.origin + '/auth/login?next=%2Fv51%2F', { waitUntil: 'load' }); await p.waitForFunction(() => document.querySelectorAll('.akLocal .lmRow').length > 0, null, { timeout: 15000 });
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.akLocal .lmMore')].forEach((b) => b.click()) || [...document.querySelectorAll('.akLocal .lmGo b')].map((x) => x.textContent)), picked, '고르던 것이 그대로다'); assert.equal((await server.workspace('subject-a'))?.doc?.trees?.length || 0, 0, '돌아온 것만으로는 저장하지 않는다');
  await p.locator('.akLocal .akYes').click(); await p.waitForFunction(() => location.pathname.endsWith('/tree') && !!TreePage.tree, null, { timeout: 15000 }); assert.deepEqual((await server.workspace('subject-a')).doc.trees.map((x) => [x.title, x.moments.length]), [['설렘 모음', picked.length]]);
  await up(g, '/v51/'); await p.waitForTimeout(500); assert.equal(await p.evaluate(() => Ask51.on), false, '한 번만 이어진다'); assert.deepEqual(g.errors, []);
});

test('#3184 휴대폰에서 적는 중에 화면이 낮아지고 재생기가 나와도 창과 쓰던 글은 그대로고, 재생기는 창 밖에 있거나 쉰다', opts(), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev; const key = await save(p, '내 바다', [['여상 하나', '', 0, 0]]); await up(dev, '/v51/tree?t=' + key); await openHub(p); await p.locator('#askInput').click(); await p.locator('#askInput').fill('적던 글');
  await p.setViewportSize({ width: 390, height: 430 }); await p.evaluate(() => { TreePage.play(TreePage.tree.moments[0].momentKey); }); await p.waitForTimeout(1200);
  assert.deepEqual(await p.evaluate(() => [Ask51.on, document.getElementById('askInput').value, document.activeElement?.id]), [true, '적던 글', 'askInput']); assert.equal(await p.evaluate(() => { const b = document.getElementById('askBox').getBoundingClientRect(), f = document.querySelector('#seeStage iframe'), r = f?.getBoundingClientRect(); return !!r && TreePage.playing && b.left < r.right - 1 && b.right > r.left + 1 && b.top < r.bottom - 1 && b.bottom > r.top + 1; }), false, '도는 재생기를 덮지 않는다'); assert.deepEqual(dev.errors, []);
});

test('#3184 첫 화면과 답 390·768·1366: 누름 칸 44px · 넘침 0 · 두 밝기 일곱 친구 대비 4.5 · 그림이 없으면 대신할 그림 · 첫 화면을 못 받으면 다시 시도', opts(150000), async (t) => {
  const { server, browser } = await start(t);
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 768]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await p.setViewportSize({ width, height }); await save(p, '내 바다', [['여상 하나', '메모', 0, 0, '여상 직캠'], ['여상 둘', '', 1, 1, '여상 직캠'], ['여상 셋', '', 2, 2, '여상 직캠']]);
    await p.route('**/i.ytimg.com/**', (r) => r.fulfill({ status: 404, body: '' })); await up(dev, '/v51/');
    if (width === 390) { await p.route('**/v51/hub.js', (r) => r.abort()); await p.evaluate(() => Ask51.open('small')); await p.locator('.akHi .akChip').waitFor(); await p.locator('#askInput').fill('여상'); await p.locator('#askInput').press('Enter'); await p.waitForFunction(() => document.querySelectorAll('.lmRow').length > 0); await p.unroute('**/v51/hub.js'); await p.locator('#askClose').click(); await up(dev, '/v51/'); }
    const audit = async (tag) => { const bad = await p.evaluate(() => { const b = document.getElementById('askBox'), r = b.getBoundingClientRect(), out = []; if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5) out.push('화면 밖'); if (document.documentElement.scrollWidth > innerWidth + 1) out.push('가로 넘침'); for (const e of b.querySelectorAll('button,a,textarea')) { if (!e.getClientRects().length) continue; const x = e.getBoundingClientRect(); if (x.width < 43.6 || x.height < 43.6) out.push('작음 ' + (e.ariaLabel || e.textContent)); if (x.left < r.left - 0.5 || x.right > r.right + 0.5) out.push('넘침 ' + e.textContent); if (e.scrollWidth > e.clientWidth + 1 && !e.matches('textarea')) out.push('글자 잘림 ' + e.textContent); } if (/undefined|\bnull\b|NaN|\{[a-z]\}|hb_|ak_/.test(b.innerText)) out.push('글자'); return out; }); assert.deepEqual(bad, [], width + ' ' + tag); };
    const low = () => p.evaluate(() => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; }, mix = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3])), lum = (v) => { const [r, g, b] = v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, out = [], root = document.documentElement, ids = Brand.ids, was = [root.dataset.theme, Brand.now];
      for (const theme of ['dark', 'light']) for (const id of ids) { root.dataset.theme = theme; Brand.fix(id); for (const e of document.querySelectorAll('#askBox *')) { if (!e.getClientRects().length || e.closest('svg') || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue; const up = []; for (let n = e; n && n.nodeType === 1; n = n.parentElement) { up.push(rgb(getComputedStyle(n).backgroundColor)); if (up.at(-1)[3] === 1) break; } const back = up.reverse().reduce((b, a) => mix(a, b), [0, 0, 0]), [a, b] = [lum(mix(rgb(getComputedStyle(e).color), back)), lum(back)].sort((x, y) => y - x), r = (a + 0.05) / (b + 0.05); if (r < 4.5) out.push([theme, id, e.className || e.tagName, e.textContent.slice(0, 12), r.toFixed(2)].join(' ')); } } root.dataset.theme = was[0] || 'dark'; Brand.fix(was[1]); return [...new Set(out)]; });
    await openHub(p); await audit('첫 화면'); assert.deepEqual(await low(), [], width + ' 첫 화면 대비'); await p.locator('#askBig').click(); await p.waitForTimeout(200); await audit('첫 화면 크게');
    for (const k of ['find', 'feel', 'today', 'pitch', 'look']) { await card(p, k); await audit(k); if (width !== 768) assert.deepEqual(await low(), [], width + ' ' + k + ' 대비'); }
    await card(p, 'today'); await p.waitForFunction(() => [...document.querySelectorAll('.akLocal:last-child .lmGo img')].every((i) => i.dataset.none === '1' && i.complete && i.naturalWidth > 0), null, { timeout: 8000 });
    assert.deepEqual(dev.errors.filter((e) => !/hub\.js/.test(e)), [], width + ' 화면 오류 0'); await dev.ctx.close();
  }
});
