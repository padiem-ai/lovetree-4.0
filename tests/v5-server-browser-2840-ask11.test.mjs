// #3376 AI 창의 디자인 11판: 누구야 · 이거 뭐야 · 공연 티켓 석 장 · 말로 부르면 열기 · 쓰는 법 · 재생목록 펴기 · 찾은 것에서 골라 주기.
// 진짜 AI 와 유튜브는 부르지 않는다. 우리 것에서 먼저 찾고, 못 하는 것만 AI 에게 넘기는 차례를 함께 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { device } from './helpers/v5-server-2840.mjs';
import { opts, start, save, up, openHub, home, card, ask, last, settled, rows, spy, audit, low } from './helpers/v5-aihub-3184.mjs';

const BASE = [['웃는 여상', '속마음하나', 1, 0, '에이티즈 여상 직캠'], ['무대 여상', '', 2, 1, '에이티즈 여상 무대'], ['산이랑 여상', '', 1, 2, '에이티즈 여상 최산'], ['산 혼자', '', 0, 3, '에이티즈 산 직캠']];
const acts = (t) => t.locator('.akActs button,.hbPick button').allTextContents();

test('#3376 누구야 · 티켓 · 부르면 열기 · 쓰는 법은 AI 가 켜져 있어도 우리 것에서 먼저 답하고, 못 하는 것만 AI 에게 넘긴다', opts(120000), async (t) => {
  const { server, browser } = await start(t); Object.assign(server.assist, { enabled: true, mode: 'ok', chunks: ['AI 답'], gap: 5 });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await save(p, '내 바다', BASE); await up(dev, '/v51/'); const sent = spy(p); await openHub(p, 'big'); await p.waitForFunction(() => Ask51.engine);
  assert.equal(sent.some((r) => /know\/who\.json|near-data|near-eyes|vip\/eyes/.test(r.path)), false, '소개와 공연 자료는 물을 때 받는다');
  let turn = await ask(p, '에이티즈 여상 누구야?'); assert.match(await turn.innerText(), /여상[\s\S]*영상/); assert.ok((await rows(turn)).length === 6, '여섯까지 먼저 보인다'); assert.ok((await acts(turn)).includes('위키백과')); assert.ok((await acts(turn)).includes('유튜브에서 더 찾기'));
  turn = await ask(p, '이거 뭐야?'); assert.match(await turn.innerText(), /영상을 틀어 놓고 물어봐 주세요/);
  turn = await card(p, 'today'); assert.deepEqual(await acts(turn), ['공연 티켓 석 장']); await turn.locator('.akActs button').click(); await settled(p, 1); assert.equal((await rows(last(p))).length, 3); assert.ok((await rows(last(p))).every((x) => /^티켓 끊고 .+ 앞자리로$/.test(x[1])));
  turn = await ask(p, '최애 비교'); assert.deepEqual(await acts(turn), ['최애 비교 열기']); turn = await ask(p, '티켓은 어떻게 끊어?'); assert.match(await turn.innerText(), /티켓 끊고 들어가기/); assert.deepEqual(await acts(turn), ['체험으로 가기']);
  turn = await ask(p, '채널은 어떻게 넣어?'); assert.match(await turn.innerText(), /채널 주소를 붙여요/); turn = await ask(p, '내 성적표 보여 줘'); assert.ok((await acts(turn)).includes('최애 발표회')); assert.ok((await acts(turn)).includes('뮤비'));
  assert.equal(server.assist.asked.length, 0, '아는 것은 AI 를 부르지 않는다'); turn = await ask(p, '없는이름봉봉 누구야?'); assert.equal(await turn.innerText(), 'AI 답'); assert.equal(server.assist.asked.length, 1);
  assert.deepEqual([...new Set(sent.map((r) => new URL(r.url).host))].filter((h) => /wiki|namu/.test(h)), [], '바깥 백과에는 묻지 않는다');
  // 부르면 열린다
  turn = await ask(p, '최애 비교 보여 줘'); await turn.locator('.akActs button').click(); await p.locator('dialog[open]').waitFor({ timeout: 9000 }); assert.deepEqual(dev.errors, []);
});

test('#3376 새 가수는 소개를 바로 답하고, 트리에 없거나 몇 없는 가수는 에이전트가 찾아 둔 영상까지 보여 준다. 찾는 말과 상자는 그때만 받고, 누르면 에이전트로 간다', opts(120000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false; const dev = await device(browser, server.origin, { width: 390 }), { p } = dev; await save(p, '옛 노래', [['박화요비 어떤가요', '', 2, 1, '박화요비 어떤가요 무대'], ['여기 있는 내 것', '', 0, 2, '에이티즈 무대']]); await up(dev, '/v51/'); const sent = spy(p), boxes = () => sent.filter((r) => /agent\/box/.test(r.path)).length; await openHub(p, 'big');
  for (const [q, word] of [['박효신 누구야?', '야생화'], ['셀린 디온 누구야?', '타이타닉'], ['이소라 누구야?', '바람이 분다']]) { const turn = await ask(p, q); assert.match(await turn.innerText(), new RegExp(word)); if (/박효신/.test(q)) assert.match(await turn.innerText(), /영상 \d+개를 찾았어요/, '이름 책에 없는 가수도 친구들의 트리에 있으면 영상이 함께 온다'); const l = await acts(turn); assert.deepEqual([l.filter((x) => /나무위키/.test(x)), l.includes('유튜브에서 더 찾기')], [['나무위키에서 보기'], true], q); }
  let turn = await ask(p, '여상 찾아 줘'); assert.equal(boxes(), 0, '있는 것을 찾을 때는 상자를 받지 않는다');
  turn = await ask(p, '에이티즈 찾아 줘'); assert.equal((await rows(turn))[0][0], '여기 있는 내 것', '친구들의 트리에 많이 있어도 내 순간이 밀려나지 않는다');
  turn = await ask(p, '드렁큰 타이거 찾아 줘'); assert.match(await turn.innerText(), /러브트리에 \d+개 있어요/, '친구들의 트리에 있는 가수는 없다고 하지 않는다'); assert.equal(boxes(), 0);
  turn = await ask(p, '브라운아이드걸스 보여 줘'); assert.match(await turn.innerText(), /트리에는 아직 없고, 에이전트가 찾아 둔 영상이 \d+개 있어요/); let l = await rows(turn); assert.equal(l.length, 6); assert.ok(l.every((x) => /^브라운아이드걸스 · /.test(x[0]))); assert.deepEqual(await acts(turn), ['에이전트에게 모아 달라고 하기']); await audit(p, '에이전트의 영상'); assert.ok(boxes() > 1);
  turn = await ask(p, '박화요비 찾아 줘'); assert.match(await turn.innerText(), /러브트리에서 1개, 에이전트가 찾아 둔 영상에서 \d+개 찾았어요/); l = await rows(turn); assert.equal(l[0][0], '박화요비 어떤가요', '내 순간이 먼저다'); assert.ok(l.length > 1);
  const seen = boxes(); turn = await ask(p, '오늘 저녁 메뉴 어때?'); assert.doesNotMatch(await turn.innerText(), /러브트리에|에이전트가/, '물음의 흔한 말로는 친구들의 트리와 상자를 찾지 않는다'); assert.equal(boxes(), seen);
  turn = await ask(p, '쀍뛟쒉 찾아 줘'); assert.match(await turn.innerText(), /아직 없어요/); assert.equal(sent.filter((r) => /youtube\/search/.test(r.path)).length, 0, '유튜브 찾기는 쓰지 않는다');
  turn = await ask(p, '브라운아이드걸스 보여 줘'); await turn.locator('.akActs button').click(); await p.waitForURL(/\/v51\/agent\/\?q=/); await p.locator('.vd').first().waitFor({ timeout: 20000 }); assert.deepEqual(dev.errors, []);
});

test('#3376 보고 있는 순간에서 이름을 바로 묻고, 티켓을 고르면 그 공연으로 간다', opts(), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false; const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; const key = await save(p, '내 바다', BASE); await up(dev, '/v51/tree?t=' + key); await openHub(p, 'big');
  const face = p.locator('.hbHere [data-k=who]').first(); assert.match(await face.textContent(), /누구야\?$/); await face.click(); await settled(p); assert.match(await last(p).innerText(), /여상/);
  let turn = await ask(p, '이거 뭐야?'); assert.ok((await turn.innerText()).length > 5); assert.ok((await acts(turn)).some((x) => /누구야\?$|유튜브/.test(x)));
  turn = await ask(p, '없는이름봉봉 누구야?'); assert.match(await turn.innerText(), /소개는 아직 못 찾았어요/);
  turn = await card(p, 'today'); await turn.locator('.akActs button').click(); await settled(p, 1); await last(p).locator('.akCards button').first().click(); await p.waitForURL(/\/v51\/vip\/\?v=[\w-]{11}&hall=1/, { timeout: 15000 });
});

test('#3376 재생목록 주소를 붙이면 대화 안에서 펴고, 이미 담은 것은 꺼 두고, 누른 때에만 날짜와 함께 심는다. 끊기면 남은 것만 잇는다', opts(120000), async (t) => {
  let armed = false, puts = 0;      // 심기 시작한 뒤 세 번째 저장만 끊는다: 첫 묶음과 그 날짜는 남고, 둘째 묶음이 끊긴다
  const { server, browser } = await start(t, { fail: (path, method) => (armed && path === '/api/workspace' && method === 'PATCH' && ++puts === 3 ? 500 : 0) }); server.assist.enabled = false; const dev = await device(browser, server.origin, { width: 390 }), { p } = dev; await p.setViewportSize({ width: 390, height: 844 }); await save(p, '내 바다', BASE); await up(dev, '/v51/'); await openHub(p, 'big');
  const id = (i) => 'listVid' + String(i).padStart(4, '0'), items = [{ videoId: 'aihubVid001', title: '이미 담은 것', uploadDate: '2026-12-01', durationSeconds: 90 }, ...Array.from({ length: 60 }, (_, i) => ({ videoId: id(i), title: '목록 ' + i, uploadDate: '2026-11-' + String(1 + i % 28).padStart(2, '0'), durationSeconds: 90 }))]; let bad = true;
  await p.route('**/api/youtube/playlist**', (r) => (bad ? r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'youtube_playlist', details: { reason: 'not_found' } } }) }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: '겨울 무대', items, missing: 2 }) })));
  const trees = async () => (await server.workspace('subject-a')).doc.trees, url = 'https://www.youtube.com/playlist?list=PLabcdefghijklmnop';
  await ask(p, url); assert.match(await last(p).innerText(), /비공개/); bad = false; await last(p).locator('.crAgain').click(); await p.locator('.mkGrid button').first().waitFor();
  assert.match(await last(p).innerText(), /재생목록에서 61개 가져왔어 · 볼 수 없는 2개는 뺐어/); assert.match(await last(p).innerText(), /이미 담은 1개는 꺼 뒀어/); assert.equal(await p.locator('.mkGrid button').count(), 61); assert.equal(await p.locator('.mkGrid button').first().getAttribute('aria-pressed'), 'false'); assert.equal(await p.locator('.mkFoot .wcSeek').inputValue(), '겨울 무대'); assert.equal((await trees()).length, 1, '누르기 전에는 저장하지 않는다');
  await p.locator('.mkGrid button').first().click(); await audit(p, '재생목록'); assert.deepEqual(await low(p), []); await p.locator('.mkGrid button').first().click();
  await p.locator('.mkGrid button').nth(1).click(); assert.equal(await p.locator('.mkFoot .yes').textContent(), '59개로 트리 만들기'); armed = true;
  await p.locator('.mkFoot .yes').click(); await p.waitForFunction(() => !document.querySelector('.mkFoot .yes')?.disabled && /59개로/.test(document.querySelector('.mkFoot .yes')?.textContent || ''), null, { timeout: 20000 }); assert.equal((await trees()).length, 2); await p.locator('.mkFoot .yes').click(); await p.waitForFunction(() => location.pathname.endsWith('/tree'), null, { timeout: 20000 });
  const made = (await trees()).filter((x) => x.title === '겨울 무대'); assert.equal(made.length, 1, '두 번 심지 않는다'); assert.equal(made[0].moments.length, 59); assert.ok(made[0].moments.every((m) => /^2026-11-/.test(m.date) && m.importedFrom === 'playlist')); assert.equal(await p.evaluate(() => Ask51.on), false);
  await openHub(p, 'big'); await ask(p, url + ' https://www.youtube.com/playlist?list=PLbbbbbbbbbbbbbbbb'); assert.match(await last(p).innerText(), /한 번에 하나씩 가져와/); assert.deepEqual(dev.errors.filter((e) => !/404|500/.test(e)), []);
});

test('#3376 찾기에서 친구에게 골라 달라고 하면 까닭과 함께 넷을 고르고, 좁히고, 트리로 만든다. 다른 말 화면에는 없다', opts(), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false; const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; const key = await save(p, '내 바다', BASE); await up(dev, '/v51/find'); await p.locator('#findWords').fill('여상'); const go = p.locator('.ask9'); await go.waitFor(); assert.match(await go.innerText(), /에게 골라 달라고 하기\s*순간 \d+개에서 몇 개만/);
  await go.click(); await settled(p); const l = await rows(last(p)); assert.equal(l.length, 4); assert.deepEqual(l[0], ['웃는 여상', '네가 속마음을 적은 순간']); assert.ok(l.every((x) => x[1])); assert.match(await p.locator('.akTurn.user').last().textContent(), /여상 순간 골라 줘/); const pick = last(p).locator('.akActs button', { hasText: /만$/ }).first(); if (await pick.count()) { await pick.click(); await settled(p, 1); }
  await last(p).locator('.akActs button', { hasText: '이대로 트리 만들기' }).click(); await p.waitForFunction((k) => TreePage.tree && TreePage.tree.key !== k && location.pathname.endsWith('/tree'), key, { timeout: 15000 }); assert.equal(JSON.stringify((await server.workspace('subject-a')).doc.trees.at(-1)).includes('속마음하나'), false, '속마음은 옮기지 않는다');
  await up(dev, '/v51/find?lang=en'); await p.locator('#findWords').fill('여상'); await p.locator('.finds').first().waitFor(); assert.equal(await p.locator('.ask9').count(), 0); await openHub(p, 'big'); await home(p); assert.equal(await p.locator('.hbFoot button:visible').count(), 5); assert.deepEqual(dev.errors, []);
});
