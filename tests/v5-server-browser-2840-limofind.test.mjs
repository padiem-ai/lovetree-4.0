// #3063 #3213 말로 순간 찾기: 내 순간 · 추천 트리 · 공개 순간을 함께 찾아 한 답으로 보인다(확정 디자인 v7.12 의 답 모양). 공개 순간 찾기는 실제 서버 코드가 답한다.
// 서버로 가는 것은 찾는 낱말뿐인지, 못 읽은 것과 없는 것을 가르는지, 많이 맞은 것이 위로 오는지, 나만 보기 · 메모에서 옮겨 간 말 · 차단한 사람이 빠지는지, 손님도 찾는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { page, device } from './helpers/v5-server-2840.mjs';
import { opts, start, save, up, publish, openHub, home, ask, last, spy, share, rows, more } from './helpers/v5-aihub-3184.mjs';

const texts = async (t) => { await more(t); return (await rows(t)).map((x) => x[0]); };

test('#3063 순간 찾기: 내 순간이 먼저고 추천과 공개가 이어지며, 서버로 가는 것은 낱말뿐이고 주소와 기록에 남지 않는다. 내 공개 트리는 두 번 나오지 않는다', opts(), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false; await publish(browser, server, 'subject-b', 'B 공개', [['파도 소리 하나', '', 0, 1], ['강가 산책', '', 0, 2]], share('B'));
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, key = await save(p, '내 바다', [['파도 소리 내 것', '나만의 조개 메모', 0, 0]]); await server.publish({ subjectId: 'subject-a', treeId: key, shareId: share('A') }); await up(dev, '/v51/'); await openHub(p); const sent = spy(p), at = await p.evaluate(() => [location.href, history.length]);
  let turn = await ask(p, '파도 소리'); assert.match(await turn.innerText(), /내 순간에서 1개 찾았어요\. 러브트리의 다른 순간도 \d+개 있어요\./); const l = await texts(turn); assert.equal(l[0], '파도 소리 내 것'); assert.equal(l.filter((x) => x === '파도 소리 내 것').length, 1); assert.ok(l.includes('파도 소리 하나')); assert.equal(l.includes('강가 산책'), false);
  let asked = sent.filter((r) => r.path === '/api/public/moment-search'); assert.equal(asked.length, 1); assert.equal(asked[0].method, 'POST'); assert.deepEqual(JSON.parse(asked[0].body), { words: ['파도', '소리'] });
  turn = await ask(p, '조개'); assert.equal((await texts(turn))[0], '파도 소리 내 것', '내 속마음에서도 찾는다'); assert.deepEqual(await p.evaluate(() => [location.href, history.length]), at); assert.equal(sent.some((r) => /파도|조개/.test(r.url)), false, '찾는 말은 주소에 없다'); assert.equal(sent.some((r) => /나만의|내 바다/.test(r.body)), false);
  // 누르면 그 트리의 그 순간
  turn = await ask(p, '파도 소리'); await more(turn); await turn.locator('.akCards button', { hasText: '파도 소리 하나' }).click(); await p.waitForFunction((s) => new URLSearchParams(location.search).get('t') === s && TreePage.now?.note === '파도 소리 하나', share('B'), { timeout: 10000 }); assert.deepEqual(dev.errors, []);
});

test('#3063 순간 찾기: 서버가 실패해도 내 결과는 남고 못 읽었다고 말하며 [다시 시도]로 이어진다. 못 읽은 것을 없다고 하지 않는다', opts(), async (t) => {
  let down = true; const { server, browser } = await start(t, { fail: (path) => (down && path === '/api/public/moment-search' ? 500 : 0) }); server.assist.enabled = false; await publish(browser, server, 'subject-b', 'B 공개', [['파도 소리 하나', '', 0, 1], ['강가 산책', '', 0, 2]], share('B'));
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev; await save(p, '내 바다', [['파도 소리 내 것', '', 0, 0]]); await up(dev, '/v51/'); await openHub(p); let turn = await ask(p, '파도 소리'); assert.match(await turn.innerText(), /읽지 못했어/); assert.equal((await texts(turn))[0], '파도 소리 내 것'); assert.deepEqual(await turn.locator('.akActs button').allTextContents(), ['다시 시도']);
  turn = await ask(p, '없는우주선말 보여 줘'); assert.equal(/아직 없어요/.test(await turn.innerText()), false, '실패를 없음으로 섞지 않는다'); down = false; const n = await p.locator('.akTurn.assistant').count(); await turn.locator('.akActs button').click(); await p.waitForFunction((n) => document.querySelectorAll('.akTurn.assistant').length > n && !document.querySelector('.crLine.on'), n); assert.match(await last(p).innerText(), /아직 없어요/); assert.equal(await last(p).locator('.akCards').count(), 0, '없는 것은 지어내지 않는다');
  assert.deepEqual(dev.errors.filter((e) => !/500/.test(e)), []);
});

test('#3063 순간 찾기: 많이 맞은 것이 위로, 나만 보기 트리와 메모에서 옮겨 간 말은 남에게 나오지 않는다', opts(120000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false; await publish(browser, server, 'subject-b', 'B 공개', [['등대불빛 겨울항구 새벽', '', 0, 1], ['등대불빛 겨울항구', '', 0, 2], ['은하수열쇠 보물지도', '은하수열쇠 보물지도\n둘째 줄은 더 비밀', 0, 3]], share('B'));
  const c = await device(browser, server.origin, { width: 1366, as: 'subject-b' }); await save(c.p, '나만 보기', [['등대불빛 겨울항구 비공개', '', 0, 4]]); await c.ctx.close();
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await save(p, '내 바다', [['조용한 아침', '', 0, 0]]); await up(dev, '/v51/'); await openHub(p); assert.deepEqual(await texts(await ask(p, '등대불빛 겨울항구 새벽')), ['등대불빛 겨울항구 새벽', '등대불빛 겨울항구'], '비공개는 없고 많이 맞은 것이 먼저');
  assert.match(await (await ask(p, '은하수열쇠 찾아 줘')).innerText(), /아직 없어요/); await dev.ctx.close();
  const own = await device(browser, server.origin, { width: 1366, as: 'subject-b' }); await up(own, '/v51/'); await openHub(own.p); assert.deepEqual(await texts(await ask(own.p, '은하수열쇠 찾아 줘')), ['은하수열쇠 보물지도'], '내 순간에서는 전처럼 나온다'); assert.deepEqual([dev.errors, own.errors], [[], []]); 
});

test('#3063 순간 찾기: AI 가 꺼져 있으면 손님도 추천 트리와 공개 순간을 찾고, 추천 트리 전체는 쓸 때 한 번만 받는다', opts(), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false; await publish(browser, server, 'subject-b', 'B 공개', [['무대 장악 이거지', '', 0, 1], ['강가 산책', '', 0, 2]], share('B')); const g = await page(browser, server.origin, { width: 1366 }), { p } = g, boards = []; p.on('request', (r) => { if (/\/v51\/limone\/(_[0-9a-f]+\.)?boards51\.js$/.test(r.url())) boards.push(1); });
  await up(g, '/v51/'); assert.equal(boards.length, 0, '첫 화면에서는 받지 않는다'); const n = server.calls.length; await openHub(p); const turn = await ask(p, '무대 장악'); assert.match(await turn.innerText(), /내 순간에는 아직 없고, 러브트리에 \d+개 있어요/); assert.ok((await texts(turn)).length > 1); const once = boards.length; assert.ok(once >= 1); await ask(p, '눈 마주친'); assert.equal(boards.length, once);
  assert.deepEqual(server.calls.slice(n).filter((c) => /public\/moments$|workspace|ai-assist\/ask/.test(c.path)), []); await home(p); await ask(p, '무대 장악'); await last(p).locator('.akCards button').first().click(); await p.waitForFunction(() => location.pathname.endsWith('/tree') && !!TreePage.tree, null, { timeout: 10000 }); assert.deepEqual(g.errors, []);
});
