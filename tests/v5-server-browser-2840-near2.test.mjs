// #3376 다가가기 · 이해하기의 새 판: 문 셋, 골라 담기, 나란히 보기, 누구야, 객석, 소리. 재생기는 가짜이고 바깥으로 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, until, start, visitor, list, sit, trees } from './helpers/v51-vip.mjs';

const chips = (p) => p.locator('#doors button').evaluateAll((l) => l.map((b) => b.querySelector('b').textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')));
const card = (p, n) => p.locator('#tkList .tk:visible').nth(n);

test('#3376 다가가기의 목록: 문 셋, 그룹별 보기, 해외 공연, 찾기와 정렬 한 줄, 서버가 없는 것은 보이지 않는다', opts(120000), async (t) => {
  const { browser, origin } = await start(t);
  for (const width of [1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { width, height: 844 }); await p.locator('#doors').waitFor();
    assert.deepEqual(await chips(p), ['콘서트 가기*', '내가 PD', '첫눈에 반하기']); assert.equal(await p.locator('#tkSort').evaluate((e) => !!e.closest('#tkTop')), true, '찾기와 정렬이 한 줄');
    for (const gone of ['내 방송', '러비 방송', '요청하기', '모두의 자리']) assert.equal(await p.getByText(gone).count(), 0, '아직 없는 기능: ' + gone);
    await p.locator('#tkSort [data-k=team]').click(); await p.locator('.tkG button').first().waitFor(); await p.locator('.tkG button', { hasText: /^에이티즈/ }).click(); await until(p, () => [...document.querySelectorAll('#tkList .tk')].filter((e) => e.offsetWidth).length > 1); assert.ok((await p.locator('#tkList .tk:visible .tkT').allTextContents()).every((x) => /에이티즈|여상|산|우영|성화|홍중|윤호|민기|종호/.test(x)));
    await p.locator('#tkSort [data-k=new]').click(); await p.locator('button', { hasText: /^해외 공연$/ }).first().click(); await until(p, () => [...document.querySelectorAll('#tkList .tk')].some((e) => e.offsetWidth));
    await p.locator('#doors [data-k=pd]').click(); assert.equal(await p.locator('.th h1').innerText(), '오늘은 내가 PD'); assert.ok((await p.locator('#tkList .tkGo:visible').allTextContents()).every((x) => x === '촬영 시작'));
    await p.locator('#doors [data-k=love]').click(); assert.equal(await p.locator('.th h1').innerText(), '첫눈에 반한 사람은?'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + ': 넘침 0');
    assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 첫눈에 반하기는 이름을 가리고 번호로 나오고, 내가 PD 는 고른 컷이 쌓여 [촬영 끝]에서 끝난다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), { p, errors } = await visitor(browser, origin);
  await p.locator('#doors [data-k=love]').click(); await card(p, 0).click(); await until(p, () => vip.s.state === 'seat' && !vip.s.busy); const names = await p.locator('#seatRow .seatc').allInnerTexts(); assert.ok(names.length > 2 && names.every((x) => /^\d+번$/.test(x)), names.join());
  await p.goto(origin + '/v51/vip/?list=1&door=pd'); await list(p); await card(p, 1).click(); await until(p, () => vip.s.state === 'seat' && vip.s.ready && !vip.s.busy); await p.locator('#cutEnd').waitFor(); for (const [t, i] of [[60, 2], [70, 3]]) { await p.evaluate((t) => vip.p.seekTo(t), t); await p.locator('#seatRow .seatc').nth(i).click(); await until(p, () => !vip.s.busy && vip.s.ps === 1); await p.waitForTimeout(300); } await until(p, () => document.querySelectorAll('#cutSeg i').length > 1);
  await p.locator('#cutEnd').click(); await until(p, () => vip.s.state === 'exit' && !vip.s.busy); assert.match(await p.locator('#exCutT').innerText(), /^내가 찍은 무대 · 컷 2개/); assert.equal(await p.getByText('방송 내보내기').count(), 0); assert.deepEqual(errors, []);
});

test('#3376 골라 담기: 공연 여럿이 새 트리와 있던 트리에 한 번에 담기고, 두 번 담기지 않으며, 손님 것은 초안에 있다', opts(150000), async (t) => {
  const { server, browser, origin } = await start(t), { p, errors } = await visitor(browser, origin, { as: 'subject-a' }), go = p.locator('#gatherBar .go');
  await p.locator('#gatherB').click(); assert.equal(await go.isDisabled(), true); await card(p, 0).click(); await card(p, 1).click(); assert.match(await p.locator('#gatherBar .n').innerText(), /^공연 2개 · 순간 \d+개$/);
  await p.locator('#gatherBar .how button').nth(1).click(); assert.equal(await p.locator('#gatherBar .n').innerText(), '공연 2개 · 순간 2개'); await go.click(); await p.locator('.ask9 input').fill('모은 공연'); await p.locator('.ask9').getByRole('button', { name: '새 트리로 담기' }).click(); await p.locator('.ask9 h3', { hasText: '담았어요' }).waitFor();
  let mine = await trees(server); assert.equal(mine.length, 1); assert.equal(mine[0].moments.length, 2); assert.equal(await p.locator('.ask9 a.big').getAttribute('href'), '/v51/tree?t=' + encodeURIComponent(mine[0].id));
  // 담기 창의 [공연에서 담기]로 온 길: 보던 트리에 바로
  await p.goto(origin + '/v51/vip/?list=1&pick=1&to=' + encodeURIComponent(mine[0].id)); await list(p); await p.locator('#gatherBar').waitFor(); for (const i of [0, 1, 2]) await card(p, i).click(); await p.locator('#gatherBar .how button').nth(1).click(); assert.equal(await go.innerText(), '보던 트리에 담기'); await go.click(); await p.locator('.ask9 h3', { hasText: '담았어요' }).waitFor();
  mine = await trees(server); assert.deepEqual([mine.length, mine[0].moments.length], [1, 3], '이미 있는 둘은 다시 담지 않는다');
  const g = await visitor(browser, origin); await g.p.locator('#gatherB').click(); await card(g.p, 0).click(); await g.p.locator('#gatherBar .go').click(); await g.p.locator('.ask9').getByRole('button', { name: '새 트리로 담기' }).click(); await g.p.locator('.ask9 a', { hasText: '들어가서 내 트리로 만들기' }).waitFor(); assert.ok(JSON.parse(await g.p.evaluate(() => localStorage.getItem('lt72.draft'))).moments.length > 1);
  assert.deepEqual([...errors, ...g.errors], []);
});

test('#3376 자리에서: [누구야]는 모아 둔 자료로만 답하고, [소리가 안 맞아요]는 의견으로 남으며, 객석은 혼자이고 서버에 말하지 않는다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), { p, errors } = await visitor(browser, origin, { as: 'subject-a' }), sent = []; p.on('request', (r) => sent.push(r.method() + ' ' + r.url()));
  await sit(p); await p.locator('#pit').waitFor(); await p.locator('#pitI').fill('혼잣말'); await p.locator('#pitGo').click(); await p.locator('.pb.mine', { hasText: '혼잣말' }).waitFor(); await p.locator('#pitAct').click(); await p.locator('#pitM button').first().click();
  await p.locator('#more').click(); assert.equal(await p.locator('#dance9').isVisible(), false); await p.locator('#tWho').click(); await p.locator('#pWho .knBot').first().waitFor(); await until(p, () => /올린 곳|아직 없어요|요\./.test(document.querySelector('#pWho .knSay')?.textContent || '')); const film = await p.evaluate(() => { const f = document.querySelector('#screen .slot:not(.wait) iframe').getBoundingClientRect(), s = document.querySelector('#side').getBoundingClientRect(); return [f.width >= 200 && f.height >= 200, f.right <= s.left + 1 || f.bottom <= s.top + 1]; }); assert.deepEqual(film, [true, true], '재생기를 덮지 않는다');
  await p.locator('#pWho .x9').click(); await p.locator('#more').click(); const back = p.waitForResponse((r) => r.url().endsWith('/api/feedback')); await p.locator('#tOff').click(); const r = await back; assert.equal(r.status() < 300, true, String(r.status())); assert.match(r.request().postDataJSON().body, /^다가가기에서 소리가 안 맞아요: /); assert.equal(sent.some((x) => /혼잣말|vipchat|wikipedia|\/api\/know/.test(decodeURIComponent(x))), false);
  // 순서 바꾸기는 이 기기에 남는다
  await p.locator('.ordB').click().catch(() => {}); assert.deepEqual(errors, []);
});

test('#3376 이해하기: 종목 줄과 한순간 · 여러 순간으로 거르고, 눈을 바꾸면 그 영상으로 이어진다', opts(120000), async (t) => {
  const { browser, origin } = await start(t);
  for (const width of [1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { width, height: 844 }); await p.goto(origin + '/v51/vip/?list=sport'); await list(p); await p.locator('#tkCat').waitFor(); assert.equal(await p.locator('#doors').isVisible(), false);
    const all = await p.locator('#tkList .tk:visible').count(); await p.locator('#tkCat .same9').first().click(); const same = await p.locator('#tkList .tk:visible').count(); assert.ok(same > 3 && same < all); assert.ok((await p.locator('#tkList .tkSame:visible').allTextContents()).every((x) => x === '한순간'));
    await card(p, 0).click(); await until(p, () => vip.s.state === 'seat' && vip.s.ready && !vip.s.busy); const v = await p.evaluate(() => vip.p.getVideoData().video_id); await p.locator('#seatRow .seatc').nth(1).click(); await until(p, (v) => !vip.s.busy && vip.p.getVideoData().video_id !== v, v); assert.match(await p.locator('#sS').innerText(), /한순간/); assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 나란히 보기: 한 칸은 200px 이상이고 소리는 하나이며, 들어가지 않는 나눔은 고를 수 없고, 스위치로 끌 수 있다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), { p, errors } = await visitor(browser, origin);
  await p.addInitScript(() => { const P = window.YT.Player.prototype; P.mute = function () { this.quiet = true; }; P.unMute = function () { this.quiet = false; }; });
  const url = '/v51/vip/split/?v=Nl6unWjkv9k,-jFpPvrYTpY,2ggelstEX1I,mgbIxJ-wtsU', state = () => p.evaluate(() => ({ box: [...document.querySelectorAll('#row .v')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), r.right <= innerWidth + 1]; }), loud: window.__yt.filter((x) => !x.dead && x.quiet === false).length, live: window.__yt.filter((x) => !x.dead).length }));
  for (const [w, h] of [[1366, 860], [768, 1024], [390, 844]]) {
    await p.setViewportSize({ width: w, height: h }); await p.goto(origin + url); await p.locator('#row .col').first().waitFor(); assert.equal((await state()).live, 0, '누르기 전에는 틀지 않는다'); await p.locator('#go').click();
    for (const n of [2, 3, 4]) { const b = p.locator('.many [data-n="' + n + '"]'); if (!(await b.isVisible()) || await b.isDisabled()) continue; await b.click(); await until(p, (n) => document.querySelectorAll('#row .v .pl.on').length === n, n); const s = await state(); assert.ok(s.box.every(([bw, bh, inside]) => bw >= 200 && bh >= 200 && inside), w + ' ' + n + ' ' + JSON.stringify(s)); await until(p, () => window.__yt.filter((x) => !x.dead && x.quiet === false).length === 1); }
  }
  await p.setViewportSize({ width: 800, height: 500 }); await p.goto(origin + url); await p.locator('#row .col').first().waitFor(); assert.equal(await p.locator('.many [data-n="4"]').isDisabled(), true, '넷은 200px 아래로 내려간다'); assert.ok((await state()).box.every(([bw, bh]) => bw >= 200 && bh >= 200));
  // 보내는 창이 떠 있는 동안 재생기는 멈추고 비켜 준다
  await p.setViewportSize({ width: 1366, height: 860 }); await p.goto(origin + url); await p.locator('#go').click(); await until(p, () => !!document.querySelector('#row .v .pl.on')); await p.locator('#send').click(); await p.locator('#sheet').waitFor(); assert.equal(await p.locator('#row .v').first().evaluate((e) => getComputedStyle(e).visibility), 'hidden'); assert.match(await p.locator('#sheet .act a').getAttribute('href'), /\/v51\/vip\/split\/\?v=/);
  await p.route('**/vip/*switch.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.SPLIT_OFF = true;' })); await p.goto(origin + url); await p.waitForURL(/\/v51\/vip\/\?list=1/); assert.deepEqual(errors, []);
});
