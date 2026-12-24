// #3184 러브트리 5.1 AI 창 둘째 묶음: 보는 순간에서 · 재생이 이어지는 것 · 남의 공개 순간 담기 · 휴대폰 자판 · 누름 칸과 대비(390·768·1366).
import test from 'node:test';
import assert from 'node:assert/strict';
import { device } from './helpers/v5-server-2840.mjs';
import { opts, start, save, up, publish, openHub, card, last, settled, spy, share, IDS, audit, low } from './helpers/v5-aihub-3184.mjs';

test('#3184 보는 순간에서: 같은 마음과 내가 쓴 말이 먼저 나오고, 가리거나 차단한 것은 없으며, 창을 열고 키워도 재생이 이어진다(390·768·1366)', opts(180000), async (t) => {
  const { server, browser } = await start(t); server.assist.enabled = false;
  await publish(browser, server, 'subject-b', 'B 공개', [['은하수 하나', '', 0, 1, '은하수 직캠 가'], ['은하수 하나', '', 0, 2, '은하수 직캠 나']], share('B')); await publish(browser, server, 'subject-c', 'C 공개', [['은하수 셋', '', 0, 3]], share('C'));
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 768]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await p.setViewportSize({ width, height }); const key = await save(p, '내 바다 ' + width, [['은하수 내 것', '내가 쓴 은하수 메모', 0, 0]]);
    await up(dev, '/v51/tree?t=' + key); await p.locator('#seePlay').click(); await p.waitForFunction(() => TreePage.playing && !!document.querySelector('#seeStage iframe'), null, { timeout: 9000 });
    await p.evaluate(() => { window.__film = document.querySelector('#seeStage iframe'); window.__loads = 0; window.__film.addEventListener('load', () => { window.__loads++; }); });
    const same = async (tag) => { await p.waitForTimeout(250); assert.deepEqual(await p.evaluate(() => { const b = document.getElementById('askBox').getBoundingClientRect(), f = document.querySelector('#seeStage iframe'), r = f.getBoundingClientRect(); return [TreePage.playing, f === window.__film, window.__loads, !document.getElementById('askBox').hidden && b.left < r.right - 1 && b.right > r.left + 1 && b.top < r.bottom - 1 && b.bottom > r.top + 1]; }), [true, true, 0, false], width + ' ' + tag + ': 재생이 이어지고 재생기를 덮지 않는다'); };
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
    await openHub(p); await audit(p, '첫 화면'); assert.deepEqual(await low(p), [], width + ' 첫 화면 대비'); await p.locator('#askBig').click(); await p.waitForTimeout(200); await audit(p, '첫 화면 크게');
    for (const k of ['find', 'feel', 'today', 'pitch', 'look']) { await card(p, k); await audit(p, k); if (width !== 768) assert.deepEqual(await low(p), [], width + ' ' + k + ' 대비'); }
    await card(p, 'today'); await p.waitForFunction(() => [...document.querySelectorAll('.akLocal:last-child .lmGo img')].every((i) => i.dataset.none === '1' && i.complete && i.naturalWidth > 0), null, { timeout: 8000 });
    assert.deepEqual(dev.errors.filter((e) => !/hub\.js/.test(e)), [], width + ' 화면 오류 0'); await dev.ctx.close();
  }
});
