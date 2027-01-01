// #3184 #3213 러브트리 5.1 AI 창(/v51/ask.js · limo.js · hub.js): 첫 화면 여섯, 적은 말의 답, 내 속마음이 나가지 않는 것, 켠 때만 보내는 것, 지난 대화, 찾던 말, 손님.
// 진짜 AI 와 유튜브는 부르지 않는다. 도우미는 시험 서버의 대역이 답하고, 공개 순간 찾기는 실제 서버 코드가 답한다. 화면 크기와 재생은 aihub-b 에서 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { page, device } from './helpers/v5-server-2840.mjs';
import { opts, start, save, up, publish, openHub, home, card, ask, last, settled, spy, share, rows, more } from './helpers/v5-aihub-3184.mjs';

const bootDone = (p) => p.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith('lt5.extrasImported.')), null, { timeout: 9000 });      // 자기 메모를 자기 계정에 올리는 처음 한 번의 저장(전부터 있던 것)
const chats = (p) => p.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('lt72.askChats.')).map(([k, v]) => [k.slice(14), JSON.parse(v).map((c) => c.title)])));

test('#3213 AI 가 꺼져 있어도 여섯이 모두 되고, 내 속마음은 어떤 요청에도 없고, 유튜브와 AI 는 부르지 않으며, 누르기 전 저장은 0', opts(150000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false;
  await publish(browser, server, 'subject-b', 'B 공개', [['은하수 아래 노래', '', 0, 1], ['다른 장면', '', 1, 2]], share('B'));
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; const key = await save(p, '내 바다', [['은하수 아래 웃음', '비밀조개메모 은하수비밀', 0, 0], ['강가 산책', '비밀둘째메모', 1, 3], ['꽁꽁머리말이야', '꽁꽁머리말이야\n꽁꽁뒷글', 2, 4]]), sent = spy(p);
  await up(dev, '/v51/'); assert.equal(sent.some((r) => /\/v51\/(?:_[0-9a-f]{8}\.)?(hub|maker)\.(js|css)$/.test(r.path)), false, '첫 화면에서는 새 코드를 받지 않는다'); await bootDone(p); const boot = sent.length;
  await openHub(p); assert.equal(sent.filter((r) => /\/v51\/(?:_[0-9a-f]{8}\.)?hub\.js$/.test(r.path)).length, 1, '창을 처음 열 때 받는다'); assert.equal(await p.locator('#askNote').textContent(), '지어내지 않아요. 모아 둔 정보를 먼저 보고, 없으면 위키백과에서 찾아요');
  // 첫 화면의 차례: 인사 · 트리 만들어 줘 · 여섯 · 이야기와 모으기 · 아래 줄
  assert.deepEqual(await p.locator('#askLog .hub > :not([hidden])').evaluateAll((l) => l.map((e) => e.className)), ['hbTop', 'hbMake', 'hbCards', 'hbTwo', 'hbFoot', 'hbNote']); assert.deepEqual(await p.locator('.hbCards b').allTextContents(), ['기억나는 말로 찾기', '지금 기분으로 보기', '같은 마음으로 멈춘 순간', '오늘 볼 것 셋', '친구한테 최애 영업하기', '내 성적표 보기']);
  assert.deepEqual([await p.locator('.hbTwo b').allTextContents(), await p.locator('.hbFoot button').allTextContents()], [['이야기책', '최애 조합'], ['지난 대화', '이 화면 배우기', '설정', '사용법', '새 소식', '약관과 정책', '문의']]);
  // 1) 보기로 내놓은 말은 모두 정말 찾아진다.
  let turn = await card(p, 'find'); const tries = await turn.locator('button').allTextContents(); assert.ok(tries.length > 0, tries.join()); await turn.locator('button').first().click(); await settled(p, 1); assert.ok((await rows(last(p))).length > 0, tries[0] + ' ' + await last(p).innerText());
  // 2) 기분: 고른 느낌의 순간만
  turn = await card(p, 'feel'); assert.deepEqual(await turn.locator('.hbPick button').allTextContents(), ['설렘', '웃음', '뭉클', '멋짐', '귀여움']); await turn.locator('.hbPick button').nth(1).click(); await settled(p, 1); await more(last(p)); let l = await rows(last(p)); assert.deepEqual(l[0], ['강가 산책', '내가 담은 순간']); assert.equal(l.some((x) => x[0] === '은하수 아래 웃음'), false, '다른 느낌은 없다');
  // 3) 같은 마음: 메모의 낱말은 화면 안에서만, 한마디의 낱말만 공개 찾기로
  turn = await card(p, 'same'); await turn.locator('.akCards button', { hasText: '비밀조개메모' }).click(); await settled(p, 1); await more(last(p)); l = await rows(last(p)); assert.ok(l.some((x) => x[0] === '은하수 아래 노래'), '한마디의 낱말로 공개 순간도 찾는다 ' + JSON.stringify(l)); assert.equal(l.some((x) => x[0] === '은하수 아래 웃음'), false, '시작한 순간은 빠진다');
  const asked = () => sent.filter((r) => r.path === '/api/public/moment-search').map((r) => JSON.parse(r.body)); assert.deepEqual(Object.keys(asked().at(-1)), ['words']); assert.ok(asked().at(-1).words.some((w) => w.startsWith('은하수')));
  const n = asked().length; turn = await card(p, 'same'); await turn.locator('.akCards button', { hasText: '꽁꽁머리말이야' }).click(); await settled(p, 1); assert.ok((await rows(last(p))).every((x) => x[1] === '같은 느낌'), '같은 말이 없으면 같은 느낌으로'); assert.equal(asked().length, n, '메모에서 옮겨 온 한마디는 보내지 않는다');
  // 4) 오늘 볼 것: 셋까지, 까닭 한 줄씩, 하루 동안 같다
  turn = await card(p, 'today'); const today = await rows(turn); assert.equal(today.length, 3); assert.ok(today.every((x) => x[1].length > 3)); assert.deepEqual(await rows(await card(p, 'today')), today);
  // 5) 영업: 넷 이상 모인 사람만, 고르면 다섯 장면
  turn = await card(p, 'pitch'); const who = await turn.locator('.hbPick button').first().textContent(); await turn.locator('.hbPick button').first().click(); await settled(p, 1); await more(last(p)); const five = await rows(last(p)); assert.ok(five.length > 1 && five.length <= 5, '다섯 장면까지 ' + JSON.stringify(five)); assert.equal(await p.locator('.akTurn.user').last().textContent(), who); assert.deepEqual(await last(p).locator('.akActs button').allTextContents(), ['트리로 만들어 보내기', '다시 골라 줘']);
  // 6) 통계: 세어서 나온 수
  turn = await card(p, 'look'); assert.match(await turn.innerText(), /담은 순간 3개/); assert.deepEqual(await turn.locator('.hbBars em').allTextContents(), ['1', '1', '1']); await ask(p, '내 통계 보여 줘'); assert.equal(await p.locator('.akTurn.user').last().textContent(), '내 성적표 보기');

  assert.equal((await server.workspace('subject-a')).doc.trees.length, 1, '단추를 누르기 전에는 저장하지 않는다');
  for (const r of sent.slice(boot)) for (const secret of ['비밀조개메모', '은하수비밀', '비밀둘째메모', '꽁꽁']) assert.equal((r.url + r.body).includes(secret), false, secret + ' → ' + r.method + ' ' + r.path);
  assert.deepEqual(sent.filter((r) => /ai-assist\/ask|\/api\/youtube\//.test(r.path)), [], 'AI 와 유튜브는 부르지 않는다');
  // 트리로 만들기: 내 속마음은 옮기지 않고, 메모에서 옮겨 온 한마디도 비운다. 새 트리는 나만 보기다.
  turn = await card(p, 'feel'); await turn.locator('.hbPick button').nth(2).click(); await settled(p, 1); await last(p).locator('.akActs button', { hasText: '이대로 트리 만들기' }).click(); await p.waitForFunction((k) => TreePage.tree && TreePage.tree.key !== k && location.pathname.endsWith('/tree'), key, { timeout: 15000 });
  const made = (await server.workspace('subject-a')).doc.trees.find((x) => x.id !== key), extras = await server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: made.id }); assert.equal(made.title, '뭉클 모음'); assert.equal(/비밀|꽁꽁/.test(JSON.stringify([made, extras])), false);
  assert.notEqual((await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: made.id }))?.visibility, 'public'); assert.deepEqual(dev.errors, []);
});

test('#3213 적은 말의 답: 먼저 러브트리 안에서 답하고, 읽고 써야 하는 부탁만 AI 로. 켜지 않으면 취향과 트리 이름이 요청에 없고, 켜도 나만 보기 메모는 없다', opts(120000), async (t) => {
  const { server, browser } = await start(t); Object.assign(server.assist, { enabled: true, screen: true, mode: 'ok', chunks: ['AI 답'], gap: 5 });
  await publish(browser, server, 'subject-b', 'B 공개', [['무대 장악 공개', '', 0, 1], ['다른 장면', '', 1, 2]], share('B')); const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await save(p, '비밀아닌 트리이름', [['여상 무대 장악 내 것', '취향비밀메모', 1, 0, '여상 직캠'], ['정국 무대', '', 1, 3, '정국 직캠'], ['정국 또', '', 1, 4, '정국 직캠']]); await server.publish({ subjectId: 'subject-a', treeId: key, shareId: share('A') }); await up(dev, '/v51/tree?t=' + key); await p.evaluate(() => Taste.put((v) => ({ ...v, tone: 'chic', forget: ['p:jungkook'] }))); await openHub(p, 'big'); await p.waitForFunction(() => Ask51.engine);
  let turn = await ask(p, '무대 장악 찾아 줘'); assert.match(await turn.innerText(), /내 순간에서 1개 찾았어요/); await more(turn); const l = await rows(turn); assert.deepEqual(l[0], ['여상 무대 장악 내 것', '비밀아닌 트리이름'], '내 순간이 먼저'); assert.ok(l.some((x) => x[0] === '무대 장악 공개'), '공개 순간도'); assert.equal(server.assist.asked.length, 0);
  assert.match(await (await ask(p, '순간 몇 개 담았어?')).innerText(), /담은 순간은 3개예요/); assert.match(await (await ask(p, '북마크는 어떻게 옮겨?')).innerText(), /북마크 옮기기[\s\S]*Ctrl \+ Shift \+ O/); assert.equal(server.assist.asked.length, 0, '아는 것은 AI 를 부르지 않는다');
  turn = await ask(p, '이 장면이 왜 좋은지 설명해 줘'); assert.equal(await turn.innerText(), 'AI 답'); assert.equal(server.assist.asked.length, 1); let body = server.assist.asked.at(-1).body; assert.equal('taste' in body || 'screen_context' in body, false, '켜지 않으면 보내지 않는다'); assert.equal(/비밀아닌|여상|취향비밀|내 순간에서/.test(JSON.stringify(body)), false, '화면 안의 답도 앞 대화에 없다');
  assert.match(await p.locator('#askNote').textContent(), /AI가 틀릴 수 있어요/); await p.locator('#askInput').fill('적는 중'); await p.locator('#askTaste').click(); assert.match(await p.locator('#askNote').textContent(), /속마음과 순간은 보내지 않아요/); if (await p.locator('#askSee').isVisible()) await p.locator('#askSee').click();
  await ask(p, '다시 설명해 줘'); body = server.assist.asked.at(-1).body; assert.deepEqual([body.taste.people, body.taste.feels, body.taste.tone], [['에이티즈 여상'], ['웃음'], 'chic']); assert.equal(/정국/.test(JSON.stringify(body.taste)), false, '잊어 달라고 한 것은 없다'); assert.equal(JSON.stringify(server.assist.asked).includes('취향비밀메모'), false, '켜도 메모는 없다');
  // 끊기면 까닭과 [다시 묻기]
  server.assist.mode = 'cut'; server.assist.chunks = []; turn = await ask(p, '한 번 더 설명해 줘'); assert.match(await turn.innerText(), /답을 가져오지 못했어요/); server.assist.mode = 'ok'; server.assist.chunks = ['AI 답']; await turn.locator('.akActs button', { hasText: '다시 묻기' }).click(); await p.waitForFunction(() => [...document.querySelectorAll('#askLog .akTurn.assistant .akText')].at(-1).textContent === 'AI 답'); assert.equal(await p.locator('.akTurn.user', { hasText: '한 번 더 설명해 줘' }).count(), 1, '같은 말이 두 번 남지 않는다');
  assert.deepEqual(dev.errors.filter((e) => !/50\d|assist/.test(e)), []);
});

test('#3213 지난 대화: 이 기기에 회원마다 따로 남고, 삭제를 되돌릴 수 있고, 나가거나 회원이 바뀌면 화면에서 비워진다', opts(120000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false; const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await save(p, '내 바다', [['조약돌 하나', '비밀메모', 0, 0], ['조약돌 둘', '', 1, 1], ['조약돌 셋', '', 1, 2]]); await up(dev, '/v51/'); await openHub(p, 'big');
  await ask(p, '조약돌 찾아 줘'); await home(p); await ask(p, '순간 몇 개 담았어?'); await p.waitForFunction(() => Object.keys(localStorage).some((k) => /askChats\.subject-a/.test(k)));
  await p.locator('#askClose').click(); await openHub(p, 'big'); await p.locator('.hbHere [data-k=back]').click(); assert.equal(await p.locator('.akTurn.user').textContent(), '순간 몇 개 담았어?', '[아까 대화 이어서]');
  await p.locator('#askPast').click(); const titles = () => p.locator('.akPast span').allTextContents(); assert.deepEqual(await titles(), ['순간 몇 개 담았어?', '조약돌 찾아 줘']);
  await p.locator('.akPast .akX').first().click(); assert.deepEqual(await titles(), ['조약돌 찾아 줘']); await p.locator('#toast button').click(); await p.waitForFunction(() => document.querySelectorAll('.akPast span').length === 2); assert.deepEqual(await titles(), ['순간 몇 개 담았어?', '조약돌 찾아 줘'], '되돌리면 제자리로'); await p.locator('.akPast button', { hasText: '조약돌' }).click(); assert.equal(await p.locator('.akTurn.user').textContent(), '조약돌 찾아 줘');
  // 다른 회원: 화면이 비고, 앞사람의 대화는 목록에 없다.
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-b', url: server.origin }]); await p.evaluate(() => Ask51.confirm()); await p.waitForFunction(() => document.getElementById('askBox').hidden && !document.querySelector('#askLog .akTurn')); await p.locator('#aiGo').click(); await p.waitForFunction(() => globalThis.Ask51 && Store.nick === 'tester_b', null, { timeout: 20000 });
  await openHub(p, 'big'); assert.equal(await p.locator('.hbHere [data-k=back]').count(), 0); await p.locator('#askPast').click(); await p.locator('.akPast').waitFor(); assert.equal(await p.locator('.akPast').innerText(), '지난 대화\n\n아직 없어요'); await home(p); await ask(p, '트리 몇 개야?'); await p.waitForFunction(() => /트리 몇/.test(localStorage.getItem('lt72.askChats.subject-b') || '')); assert.deepEqual(await chats(p), { 'subject-a': ['순간 몇 개 담았어?', '조약돌 찾아 줘'], 'subject-b': ['트리 몇 개야?'] });
  // 나가면 화면에서 비운다. 기기에 남긴 것은 그 회원이 돌아왔을 때만 보인다.
  await p.evaluate(() => { void Store.leave(); }); await p.waitForFunction(() => document.getElementById('askBox').hidden && !document.querySelector('#askLog .akTurn,.akPast') && !document.getElementById('askInput').value); assert.deepEqual(dev.errors, []);
});

test('#3213 찾던 말: 없으면 지어내지 않고 적어 두며, 생기면 열 때 한 번 알린다. 못 읽은 것은 없다고 하지 않고 적어 두지도 않는다', opts(120000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false; const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await save(p, '내 바다', [['하나', '', 0, 0], ['둘', '', 1, 1]]); await up(dev, '/v51/'); await openHub(p, 'big'); let popped = 0; dev.ctx.on('page', () => { popped++; });
  await p.route('**/api/public/moment-search', (r) => r.fulfill({ status: 503, body: '' })); let turn = await ask(p, '보랏빛고래 찾아 줘'); assert.match(await turn.innerText(), /순간을 찾지 못했어요|못/); assert.equal(await turn.locator('.akActs button').textContent(), '다시 시도'); await home(p); assert.equal(await p.locator('.hbHere [data-k=wanted]').count(), 0, '못 읽은 것은 적어 두지 않는다'); await p.unroute('**/api/public/moment-search');
  turn = await ask(p, '보랏빛고래 찾아 줘'); assert.match(await turn.innerText(), /아직 없어요\. 가져와 줄래요\?/); assert.deepEqual(await turn.locator('.hbPick button,.akActs button').allTextContents(), ['유튜브에서 찾기', '재생목록 가져오기', '적어 둔 말 보기']); assert.equal(popped, 0);
  await turn.locator('button', { hasText: '적어 둔 말 보기' }).click(); await settled(p, 1); assert.deepEqual((await last(p).locator('button').allTextContents()), ['보랏빛고래 찾아 줘', '모두 지우기', '더 부탁하기']); await home(p); assert.equal(await p.locator('.hbHere [data-k=wanted]').textContent(), '찾는 중 1');
  await publish(browser, server, 'subject-b', 'B 공개', [['보랏빛고래 등장', '', 0, 1], ['다른 장면', '', 1, 2]], share('B')); await p.locator('#askClose').click(); await p.evaluate(() => Ask51.open('big')); await p.waitForFunction(() => /이제 있어/.test(document.getElementById('askLog').textContent), null, { timeout: 9000 }); assert.match(await last(p).innerText(), /찾던 “보랏빛고래 찾아 줘”, 이제 있어!/); assert.deepEqual((await rows(last(p)))[0], ['보랏빛고래 등장', 'B 공개']);
  await p.locator('#askClose').click(); await openHub(p, 'big'); await p.waitForTimeout(800); assert.equal(await p.locator('#askLog .hub').count(), 1, '한 번만 알린다'); assert.equal(await p.locator('.hbHere [data-k=wanted]').count(), 0); assert.deepEqual(dev.errors.filter((e) => !/503/.test(e)), []);
});

test('#3376 손님: AI 가 켜져 있으면 창 대신 로그인 안내가 한마디와 함께 뜨고 누를 때마다 말이 바뀐다. 꺼져 있으면 카드가 되고, 고른 것은 가입 뒤에도 이어지며 누른 때에만 저장한다', opts(120000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = true; const g = await page(browser, server.origin, { width: 390 }), { p } = g; await up(g, '/v51/'); const sent = spy(p), says = [];
  for (let i = 0; i < 2; i++) { await p.locator('#aiGo').click(); await p.locator('#join[open]').waitFor(); assert.match(await p.locator('#joinName').textContent(), /^.+[이가] 내 덕질친구가 돼요$/); says.push(await p.locator('#joinSay').textContent()); assert.equal(await p.evaluate(() => Ask51.on), false, 'AI 창은 열리지 않는다'); await p.locator('#join .x').first().click(); }
  assert.ok(says.every((s) => /^“.+”$/.test(s)) && says[0] !== says[1], says.join()); assert.deepEqual(sent.filter((r) => /ai-assist\/ask|youtube|moment-search/.test(r.path)), [], '아무것도 묻지 않는다');
  // AI 가 꺼져 있을 때: 손님이 순간을 찾는 길은 그대로다
  server.assist.enabled = false; await up(g, '/v51/'); await openHub(p);
  let turn = await card(p, 'look'); assert.match(await turn.innerText(), /순간이 셋은 모여야 보여 줄 수 있어\. 지금 0개 있어/); assert.equal((await rows(await card(p, 'today'))).length, 3); turn = await card(p, 'feel'); await turn.locator('.hbPick button').first().click(); await settled(p, 1); await more(last(p)); const picked = (await rows(last(p))).map((x) => x[0]); assert.ok(picked.length > 1);
  for (const [text, name] of [['사용법', 'use'], ['약관과 정책', 'policy']]) { await home(p); await p.locator('.hbFoot button', { hasText: text }).click(); await p.locator('#mine[open]').waitFor(); if (name === 'policy') assert.deepEqual(await p.locator('#mine .mnBody a').allTextContents(), ['이용약관', '개인정보 처리방침']); await p.locator('#mine .mnX').click(); }
  // 고른 것 → 가입 → 그대로
  turn = await card(p, 'feel'); await turn.locator('.hbPick button').first().click(); await settled(p, 1); await more(last(p)); const chosen = (await rows(last(p))).map((x) => x[0]); await last(p).locator('.akActs button').click(); await p.locator('#join[open]').waitFor(); assert.equal(await p.locator('#joinName').textContent(), '들어오면 트리로 남겨 둘 수 있어요', '가입 창의 한 줄 안내'); assert.equal(await server.workspace('subject-a'), null); await p.locator('#join .x').first().click();
  await p.goto(server.origin + '/auth/login?next=%2Fv51%2F', { waitUntil: 'load' }); await p.waitForFunction(() => document.querySelectorAll('#askLog .akCards button').length > 0, null, { timeout: 15000 }); await more(last(p)); assert.deepEqual((await rows(last(p))).map((x) => x[0]), chosen, '고르던 것이 그대로다'); assert.equal((await server.workspace('subject-a'))?.doc?.trees?.length || 0, 0, '돌아온 것만으로는 저장하지 않는다'); assert.equal(server.assist.asked.length, 0);
  await last(p).locator('.akActs button').click(); await p.waitForFunction(() => location.pathname.endsWith('/tree') && !!TreePage.tree, null, { timeout: 15000 }); assert.deepEqual((await server.workspace('subject-a')).doc.trees.map((x) => [x.title, x.moments.length]), [['설렘 모음', chosen.length]]); await up(g, '/v51/'); await p.waitForTimeout(500); assert.equal(await p.evaluate(() => Ask51.on), false, '한 번만 이어진다'); assert.deepEqual(g.errors, []);
});
