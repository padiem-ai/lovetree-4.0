// #3184 #3213 러브트리 5.1 AI 창 둘째 묶음: 재생기에 겹치는 동안 영상이 쉬고 비키면 잇는 것 · 보는 순간에서 · 남의 공개 순간 담기 · 자리와 크기 · 누름 칸과 대비(390·768·1366).
import test from 'node:test';
import assert from 'node:assert/strict';
import { device, Down } from './helpers/v5-server-2840.mjs';
import { opts, start, save, up, publish, openHub, home, card, ask, last, settled, spy, share, rows, more, IDS, audit, low } from './helpers/v5-aihub-3184.mjs';
import { tapPlay } from './helpers/v5-server-2840-tree.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

const THIN = ['hbNote'];      // 첫 화면 맨 아래 캐릭터 안내 한 줄(디자인의 흐리기 .6)
const film = (p) => p.evaluate(() => { const b = document.getElementById('askBox'), f = document.querySelector(':is(#seeStage,#pkCard) iframe'), r = f.getBoundingClientRect(), x = b.getBoundingClientRect(); return { on: TreePage.playing, same: f === window.__film, over: !!b.getClientRects().length && x.left < r.right && x.right > r.left && x.top < r.bottom && x.bottom > r.top }; });
const playing = (p, on) => p.waitForFunction((on) => TreePage.playing === on, on, { timeout: 5000 });

test('#3213 창의 자리는 디자인대로, 재생기에 겹치는 동안은 영상이 쉬고 비키면 재생 중이던 것만 잇는다. 가리거나 차단한 것은 없다(390·768·1366)', opts(180000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false; await publish(browser, server, 'subject-b', 'B 공개', [['은하수 하나', '', 0, 1], ['은하수 둘', '', 0, 2]], share('B')); await publish(browser, server, 'subject-c', 'C 공개', [['은하수 셋', '', 0, 3], ['다른 말', '', 1, 4]], share('C'));
  for (const [width, height, small, big] of [[390, 844, [0, 186, 390, 844], [0, 186, 390, 844]], [768, 1024, [346, 286, 750, 1006], [388, 0, 768, 1024]], [1366, 768, [944, 78, 1348, 750], [986, 0, 1366, 768]]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await p.setViewportSize({ width, height }); const key = await save(p, '내 바다 ' + width, [['은하수 내 것', '내가 쓴 은하수 메모', 0, 0]]); await up(dev, '/v51/tree?t=' + key); await tapPlay(p); await p.waitForFunction(() => TreePage.playing && !!document.querySelector(':is(#seeStage,#pkCard) iframe'), null, { timeout: 9000 }); await p.evaluate(() => { window.__film = document.querySelector(':is(#seeStage,#pkCard) iframe'); });
    const box = () => p.evaluate(() => { const r = document.getElementById('askBox').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }), near = (a, b, say) => assert.ok(a.every((x, i) => Math.abs(x - b[i]) <= 1), width + ' ' + say + ' ' + a + ' / ' + b);
    const check = async (tag) => { await p.waitForTimeout(500); const f = await film(p); assert.deepEqual([f.on, f.same], [!f.over, true], width + ' ' + tag + ': 겹치면 쉬고 아니면 이어진다 ' + JSON.stringify(f)); return f.over; };
    await openHub(p, 'small'); await p.waitForTimeout(350); near(await box(), small, '작게'); const covered = await check('작게'); if (width === 390) assert.equal(covered, true);
    assert.deepEqual(await p.locator('.hbHere button').allTextContents(), ['이 순간과 같은 마음', '이 장면에서 내가 쓴 말']); await p.locator('.hbHere [data-k=said]').click(); await settled(p); assert.deepEqual((await rows(last(p)))[0], ['은하수 내 것', '내가 쓴 은하수 메모']); await home(p); await p.locator('.hbHere [data-k=alike]').click(); await settled(p); await more(last(p)); assert.ok((await rows(last(p))).some((x) => x[0] === '은하수 하나')); assert.ok((await rows(last(p))).some((x) => x[0] === '은하수 셋'));
    if (width > 760) { await p.locator('#askBig').click(); await p.waitForTimeout(350); near(await box(), big, '크게'); await check('크게'); await p.locator('#askSide').click(); await p.waitForTimeout(300); assert.equal((await box())[0], 0, '왼쪽으로'); await check('왼쪽'); await p.locator('#askSide').click(); }
    // 가리거나 차단한 것은 보이던 줄도 빠지고, 다시 찾아도 없다.
    await p.route('**/people/tester_c/block', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })); await p.evaluate(() => Safe.open({ kind: 'lovee', shareId: '', who: 'tester_c', text: 'tester_c' })); await p.locator('#safe .sfRow.stop').click(); await p.locator('#askYes').click(); await p.waitForFunction(() => ![...document.querySelectorAll('.akCards button')].some((x) => x.textContent.includes('은하수 셋')), null, { timeout: 5000 }); if (!await p.evaluate(() => Ask51.on)) await openHub(p); await home(p); await p.locator('.hbHere [data-k=alike]').click(); await settled(p); await more(last(p)); assert.equal((await rows(last(p))).some((x) => x[0] === '은하수 셋'), false);
    await p.locator('#askClose').click(); await playing(p, true); assert.equal((await film(p)).same, true, '닫으면 보던 자리에서 잇는다');
    // 멈춰 둔 것은 닫아도 저절로 틀지 않는다.
    await p.evaluate(() => TreePage.rest()); await playing(p, false); await openHub(p, 'small'); await p.waitForTimeout(400); await p.locator('#askClose').click(); await p.waitForTimeout(600); assert.equal((await film(p)).on, false, width + ' 멈춰 둔 것은 그대로'); assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3213 골라서 모으기: 따로 뜨는 창이고, 떠 있는 동안 영상이 쉬고, 닫으면 보던 자리와 누르던 단추로 돌아온다. 나의 공간에서도 연다', opts(), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; const key = await save(p, '내 바다', [['하나', '', 1, 0, '에이티즈 여상'], ['둘', '', 0, 1, '에이티즈 여상']]); await up(dev, '/v51/tree?t=' + key); await tapPlay(p); await playing(p, true); await p.evaluate(() => { window.__film = document.querySelector(':is(#seeStage,#pkCard) iframe'); }); const at = await p.evaluate(() => location.href + ' ' + TreePage.now.momentKey);
  await openHub(p, 'big'); await p.locator('.hbStory[data-k=gather]').click(); await p.locator('dialog#gather[open]').waitFor(); assert.equal(await p.evaluate(() => document.getElementById('gather').matches(':modal')), true); await playing(p, false); await audit(p, '모으기', '#gather'); await p.keyboard.press('Escape'); await p.locator('dialog#gather[open]').waitFor({ state: 'hidden' }); await playing(p, true);
  assert.deepEqual([await p.evaluate(() => location.href + ' ' + TreePage.now.momentKey), (await film(p)).same, await p.evaluate(() => Ask51.on), await p.evaluate(() => document.activeElement?.dataset.k)], [at, true, true, 'gather']);
  await up(dev, '/v51/space'); await p.locator('#spGather').click(); await p.locator('dialog#gather[open]').waitFor(); await p.locator('#gather .mnX').click(); assert.equal(await p.evaluate(() => document.activeElement?.id), 'spGather'); assert.deepEqual(dev.errors, []);
});

test('#3184 남의 공개 순간으로 트리 만들기: 한 트리의 것은 한 번에 담아 한도에 걸리지 않고, 걸리면 기다렸다 이어 담으며, 메모는 없고 나만 보기다', opts(), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false;
  await publish(browser, server, 'subject-b', 'B 공개', IDS.slice(0, 5).map((_, i) => ['반짝노을 ' + i, '남의비밀 ' + i, 0, i, '노을 영상 ' + i]), share('B')); await publish(browser, server, 'subject-c', 'C 공개', [['반짝노을 여섯', '남의비밀', 0, 5, '노을 영상 6'], ['다른 말', '', 1, 0]], share('C'));
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; const key = await save(p, '내 바다', [['반짝노을 내 것', '', 0, 0, '내 영상']]); await up(dev, '/v51/tree?t=' + key); await openHub(p, 'big');
  await p.evaluate(() => { const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => wait(f, ms === 10500 ? 60 : ms, ...a); }); let stopped = 0; await p.route('**/api/visits/*/tree/save', (r) => (stopped++ ? r.continue() : r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: { code: 'rate_limited' } }) })));      // 한도에 걸린 뒤 쉬는 시간만 짧게
  const sent = spy(p); await p.locator('.hbHere [data-k=alike]').click(); await settled(p); await more(last(p)); assert.equal((await rows(last(p))).length, 5, '시작한 영상은 빼고 다섯'); await last(p).locator('.akActs button', { hasText: '이대로 트리 만들기' }).click(); await p.waitForFunction((k) => TreePage.tree && TreePage.tree.key !== k && TreePage.tree.moments.length === 5, key, { timeout: 40000 });
  assert.equal(sent.filter((r) => /\/api\/visits\//.test(r.path)).length, 3, '트리마다 한 번, 한도에 걸린 것만 다시'); const made = (await server.workspace('subject-a')).doc.trees.find((x) => x.id !== key); assert.equal(JSON.stringify([made, await server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: made.id })]).includes('남의비밀'), false);
  assert.notEqual((await server.visibilityRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: made.id }))?.visibility, 'public'); assert.equal(made.title, '반짝노을 내 것'); assert.deepEqual(dev.errors.filter((e) => !/429/.test(e)), []);
});

test('#3184 휴대폰에서 적는 중에 자판이 올라와도 창과 쓰던 글은 그대로고, 적는 칸이 화면 안에 있다', opts(), async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev; const key = await save(p, '내 바다', [['여상 하나', '', 0, 0]]); await up(dev, '/v51/tree?t=' + key); await openHub(p); await p.locator('#askInput').click(); await p.locator('#askInput').fill('적던 글'); await p.setViewportSize({ width: 390, height: 430 }); await p.evaluate(() => { TreePage.play(TreePage.tree.moments[0].momentKey); }); await p.waitForTimeout(1200);
  assert.deepEqual(await p.evaluate(() => { const r = document.getElementById('askInput').getBoundingClientRect(); return [Ask51.on, document.getElementById('askInput').value, document.activeElement?.id, r.top >= 0 && r.bottom <= innerHeight, TreePage.playing]; }), [true, '적던 글', 'askInput', true, false]); assert.deepEqual(dev.errors, []);
});

test('#3213 첫 화면과 답 390·768·1366: 누름 칸 44px · 넘침 0 · 그림이 없으면 대신할 그림 · 첫 화면을 못 받으면 다시 시도 · 대비', opts(150000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false; const thin = new Set();
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 768]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await p.setViewportSize({ width, height }); await save(p, '내 바다', [['여상 하나', '메모', 0, 0, '여상 직캠'], ['여상 둘', '', 1, 1, '여상 직캠'], ['여상 셋', '', 2, 2, '여상 직캠']]); await p.route('**/i.ytimg.com/**', (r) => r.fulfill({ status: 404, body: '' })); await up(dev, '/v51/');
    if (width === 390) { await p.route('**/v51/{,_*.}hub.js', (r) => r.abort()); await p.evaluate(() => Ask51.open('small')); await p.locator('.akHi .akActs button').waitFor(); await p.unroute('**/v51/{,_*.}hub.js'); await up(dev, '/v51/'); }
    const see = async (tag) => { await audit(p, tag); if (width !== 768) for (const x of await low(p)) thin.add(x.split(' ')[2]); };
    await openHub(p); await see('첫 화면'); if (width > 760) { await p.locator('#askBig').click(); await p.waitForTimeout(200); await audit(p, '첫 화면 크게'); }
    for (const k of ['find', 'feel', 'today', 'pitch', 'look']) { await card(p, k); await see(k); } await home(p); await ask(p, '코끼리코끼리 찾아 줘'); await see('없음'); if (width > 760) { await p.locator('#askPast').click(); await p.locator('.akPast').waitFor(); await see('지난 대화'); }
    await card(p, 'today'); await p.waitForFunction(() => [...document.querySelectorAll('#askLog .akCards img')].every((i) => i.dataset.none === '1' && i.complete && i.naturalWidth > 0), null, { timeout: 8000 }); assert.deepEqual(dev.errors.filter((e) => !/hub\.js/.test(e)), [], width + ' 화면 오류 0'); await dev.ctx.close();
  }
  // 색은 디자인이 정한다(#3213). 4.5 가 안 되는 것은 여기 적힌 자리뿐이고, 새로 생기면 실패한다.
  assert.deepEqual([...thin].sort(), THIN);
});
