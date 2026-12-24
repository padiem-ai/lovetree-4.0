// #3184 러브트리 5.1 AI 창 하나(/v51/ask.js · limo.js · hub.js): 첫 화면 여섯, 답의 차례, 내 메모가 나가지 않는 것, 취향 카드, 손님이 가입한 뒤 이어지는 것.
// 진짜 AI 와 유튜브는 부르지 않는다. 도우미는 시험 서버의 대역이 답하고, 공개 순간 찾기는 실제 서버 코드가 답한다. 화면 크기와 재생은 aihub-b 에서 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { page, device } from './helpers/v5-server-2840.mjs';
import { opts, start, save, up, publish, openHub, card, last, settled, spy, share } from './helpers/v5-aihub-3184.mjs';
import { kindOf } from '../public/v51/limo-find.mjs';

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
