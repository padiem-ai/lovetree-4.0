// #3376 다가가기 · 이해하기의 새 판: 문 셋, 골라 담기, 나란히 보기, 누구야, 객석, 소리. 재생기는 가짜이고 바깥으로 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, until, start, visitor, list, sit, trees } from './helpers/v51-vip.mjs';

const chips = (p) => p.locator('#doors button').evaluateAll((l) => l.map((b) => b.querySelector('b').textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')));
const card = (p, n) => p.locator('#tkList .tk:visible').nth(n);

test('#3376 첫눈에 반하기는 티켓에서 답을 알 수 없는 공연만 남기고 콘서트로 돌아가면 다시 보인다', opts(120000), async (t) => {
  const { browser, origin } = await start(t);
  const { p, errors } = await visitor(browser, origin);
  const tickets = () => p.evaluate(() => {
    const shows = VIPL9.shows();
    return [...document.querySelectorAll('#tkList .tk')].flatMap((e, i) => {
      if (!e.offsetWidth) return [];
      const { pack, who, list } = shows[i];
      return [{ pack, named: list.some(({ 자리 }) => 자리.length > 1 && who.includes(자리)) }];
    });
  });
  const all = await tickets();
  await p.locator('#doors [data-k=love]').click();
  const hidden = await tickets();
  // 기대값: 여러 멤버와 연습 무대는 남고 한 사람의 무대나 제목에 이름이 드러난 자리는 없다.
  assert.deepEqual([...new Set(hidden.map((s) => s.pack))].sort(), ['멤버', '연습']);
  assert.equal(hidden.some((s) => s.named), false);
  assert.ok(all.length > hidden.length);
  await p.locator('#doors [data-k=seat]').click();
  assert.deepEqual(await tickets(), all);
  assert.deepEqual(errors, []);
  await p.context().close();
});

test('#3376 다가가기의 목록: 문 넷, 가수 펼침 메뉴, 해외 공연, 찾기와 정렬 한 줄, 서버가 없는 것은 보이지 않는다', opts(120000), async (t) => {
  const { browser, origin } = await start(t, { noTables: true });
  for (const width of [1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { width, height: 844 }); await p.locator('#doors').waitFor();
    assert.deepEqual(await chips(p), ['콘서트 가기*', '여러 명 한 화면에', '꽂힌 4초', '내가 PD', '첫눈에 반하기']); assert.equal(await p.locator('#tkSort').evaluate((e) => !!e.closest('#tkTop')), true, '찾기와 정렬이 한 줄');
    for (const gone of ['내 방송', '러비 방송', '요청하기', '모두의 자리']) assert.equal(await p.getByText(gone).filter({ visible: true }).count(), 0, '아직 없는 기능: ' + gone);
    assert.deepEqual(await p.locator('#tkSort button').allTextContents(), ['최신순', '오래된순', '가나다순', '내가 간 공연']); await p.locator('#tkTop .ddB').first().click(); assert.equal(await p.locator('.ddL [role=option]').count(), 11, '모두와 앞의 열 이름'); await p.locator('.ddP input').fill('에이티'); assert.equal(await p.locator('.ddL [role=option]').count(), 1); await p.locator('.ddL button', { hasText: /^에이티즈/ }).click(); assert.equal(await p.locator('.ddP').count(), 0, '고르면 닫힌다'); await until(p, () => [...document.querySelectorAll('#tkList .tk')].filter((e) => e.offsetWidth).length > 1); assert.ok((await p.locator('#tkList .tk:visible .tkT').allTextContents()).every((x) => /에이티즈|여상|산|우영|성화|홍중|윤호|민기|종호/.test(x)));
    await p.locator('button', { hasText: /^해외 공연$/ }).first().click(); await until(p, () => [...document.querySelectorAll('#tkList .tk')].some((e) => e.offsetWidth));
    await p.locator('#doors [data-k=pd]').click(); assert.equal(await p.locator('.th h1').innerText(), '오늘은 내가 PD'); assert.ok((await p.locator('#tkList .tkGo:visible').allTextContents()).every((x) => x === '촬영 시작'));
    await p.locator('#doors [data-k=love]').click(); assert.equal(await p.locator('.th h1').innerText(), '첫눈에 반한 사람은?'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + ': 넘침 0');
    assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 첫눈에 반하기는 이름을 가리고 번호로 나오고, 내가 PD 는 고른 컷이 쌓여 [촬영 끝]에서 끝난다', opts(150000), async (t) => {
  const { browser, origin } = await start(t, { noTables: true }), { p, errors } = await visitor(browser, origin);
  await p.locator('#doors [data-k=love]').click(); await card(p, 0).click(); await until(p, () => vip.s.state === 'seat' && !vip.s.busy); const names = await p.locator('#seatRow .seatc').allInnerTexts(); assert.ok(names.length > 2 && names.every((x) => /^\d+번$/.test(x)), names.join());
  await p.goto(origin + '/v51/vip/?list=1&door=pd'); await list(p); await card(p, 1).click(); await until(p, () => vip.s.state === 'seat' && vip.s.ready && !vip.s.busy); await p.locator('#cutEnd').waitFor(); for (const [t, i] of [[60, 2], [70, 3]]) { await p.evaluate((t) => vip.p.seekTo(t), t); await p.locator('#seatRow .seatc').nth(i).click(); await until(p, () => !vip.s.busy && vip.s.ps === 1); await p.waitForTimeout(300); } await until(p, () => document.querySelectorAll('#cutSeg i').length > 1);
  await p.locator('#cutEnd').click(); await until(p, () => vip.s.state === 'exit' && !vip.s.busy); assert.match(await p.locator('#exCutT').innerText(), /^내가 찍은 무대 · 컷 2개/); assert.equal(await p.getByText('방송 내보내기').filter({ visible: true }).count(), 0); assert.deepEqual(errors, []);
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
  const { browser, origin } = await start(t, { noTables: true }), { p, errors } = await visitor(browser, origin, { as: 'subject-a' }), sent = []; p.on('request', (r) => sent.push(r.method() + ' ' + r.url()));
  await sit(p); await p.locator('#pit').waitFor(); await p.locator('#pitI').fill('혼잣말'); await p.locator('#pitGo').click(); await p.locator('.pb.mine', { hasText: '혼잣말' }).waitFor(); await p.locator('#pitAct').click(); await p.locator('#pitM button').first().click();
  await p.locator('#more').click(); assert.equal(await p.locator('#dance9').isVisible(), true); await p.locator('#tWho').click(); await p.locator('#pWho .knBot').first().waitFor(); await until(p, () => /올린 곳|아직 없어요|요\./.test(document.querySelector('#pWho .knSay')?.textContent || '')); const film = await p.evaluate(() => { const f = document.querySelector('#screen .slot:not(.wait) iframe').getBoundingClientRect(), s = document.querySelector('#side').getBoundingClientRect(); return [f.width >= 200 && f.height >= 200, f.right <= s.left + 1 || f.bottom <= s.top + 1]; }); assert.deepEqual(film, [true, true], '재생기를 덮지 않는다');
  await p.locator('#pWho .x9').click(); await p.locator('#more').click(); const back = p.waitForResponse((r) => r.url().endsWith('/api/feedback')); await p.locator('#tOff').click(); const r = await back; assert.equal(r.status() < 300, true, String(r.status())); assert.match(r.request().postDataJSON().body, /^다가가기에서 소리가 안 맞아요: /); assert.equal(sent.some((x) => /혼잣말|vipchat|wikipedia|\/api\/know/.test(decodeURIComponent(x))), false);
  // 순서 바꾸기는 이 기기에 남는다
  await p.locator('.ordB').click().catch(() => {}); assert.deepEqual(errors, []);
});

test('#3376 이해하기: 다섯 칸과 이름으로 고르고, 이어지는 장면만 거르며, 눈을 바꾸면 그 영상으로 이어지고, 보는 방법은 단추 하나에 있다', opts(120000), async (t) => {
  const { browser, origin } = await start(t, { noTables: true });
  for (const width of [1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { width, height: 844 }); await p.goto(origin + '/v51/vip/?list=sport'); await list(p); await p.locator('#tkEye').waitFor(); assert.deepEqual(await p.locator('#tkEye .eyG b').allTextContents(), ['선수가 되어', '일하는 사람이 되어', '게이머가 되어', '관중석 · 중계석에서', '그 자리에 가서']); assert.equal(await p.locator('#doors').isVisible(), false);
    const all = await p.locator('#tkList .tk:visible').count(); const some = () => p.locator('#tkList .tk:visible').count(), menu = p.locator('#tkEye .ddB');
    for (const i of [1, 2, 4]) { await p.locator('#tkEye .eyG button').nth(i).click(); const n = await some(); assert.ok(n > 0 && n < all, width + ': 칸 ' + i); } await p.locator('#tkEye .eyG button').nth(4).click(); assert.equal(await some(), all, '한 번 더 누르면 모두');
    await menu.nth(1).click(); assert.match(await p.locator('.ddL [role=option]').nth(1).innerText(), /^리오넬 메시/); assert.ok(await p.locator('.ddM').isVisible()); await p.locator('.ddP input').fill('손흥민'); await p.locator('.ddP input').press('Enter'); const son = await some(); assert.ok(son > 1 && son < 12); await menu.nth(1).click(); await p.locator('.ddL [role=option]').first().click();
    await p.locator('#tkEye .eyF input').fill('없는 장면 이름'); assert.equal(await some(), 0); assert.equal(await p.locator('.tkNil9').isVisible(), true); await p.locator('#tkEye .eyF input').fill(''); assert.equal(await p.getByText('요청하기').count(), 0); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + ': 넘침 0');
    await p.locator('#tkEye .eyS').click(); const same = await p.locator('#tkList .tk:visible').count(); assert.ok(same > 3 && same < all); assert.ok((await p.locator('#tkList .tkSame:visible').allTextContents()).every((x) => x === '한순간'));
    await card(p, 0).click(); await until(p, () => vip.s.state === 'seat' && vip.s.ready && !vip.s.busy); const v = await p.evaluate(() => vip.p.getVideoData().video_id); await p.locator('#seatRow .seatc').nth(1).click(); await until(p, (v) => !vip.s.busy && vip.p.getVideoData().video_id !== v, v); assert.match(await p.locator('#sS').innerText(), /한순간/);
    // 보는 방법: 다섯 가지를 한 단추로. 재생기를 덮으면 영상이 쉰다
    const how = p.locator('#seatRow .howB'); assert.equal(await how.innerText(), '보는 방법'); await how.click(); assert.deepEqual(await p.locator('#seatRow .hwC').evaluateAll((l) => l.map((b) => b.textContent.trim() || b.getAttribute('aria-label'))), ['내가', '차례로', '순서', '반복', '느리게', '닫기']); assert.ok((await p.locator('#seatRow .hwC').evaluateAll((l) => l.map((b) => { const r = b.getBoundingClientRect(), f = document.getElementById('screen').getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && !!b.querySelector('svg') && !(r.left < f.right - 2 && r.right > f.left + 2 && r.top < f.bottom - 2 && r.bottom > f.top + 2); }))).every(Boolean), '그림 단추는 44 이상이고 재생기를 덮지 않는다'); assert.equal(await p.evaluate(() => vip.s.ps), 1, '고르는 동안에도 영상은 이어진다');
    await p.locator('#seatRow .hwC').nth(3).click(); assert.equal(await p.locator('.hwC').count(), 0); assert.equal(await p.evaluate(() => localStorage.getItem('vip1633.loop')), '1'); await how.click(); assert.equal(await p.locator('#seatRow .hwC').nth(3).getAttribute('aria-pressed'), 'true'); await p.keyboard.press('Escape'); assert.equal(await p.locator('.hwC').count(), 0); assert.equal(await p.evaluate(() => vip.s.state), 'seat', '고르기만 닫힌다'); assert.deepEqual(errors, []); await ctx.close();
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
  // 5 · 6분할은 컴퓨터에서만. 이름을 빨리 여러 번 눌러도 소리는 마지막 한 사람이고, 들은 사람이 색으로 남는다
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto(origin + url); await p.locator('#row .col').first().waitFor(); assert.equal(await p.locator('.many [data-n="5"], .many [data-n="6"]').filter({ visible: true }).count(), 0, '폰에는 5 · 6분할이 없다');
  await p.setViewportSize({ width: 1600, height: 900 }); await p.goto(origin + url + '&t=30'); await p.locator('#row .col').first().waitFor(); await p.locator('.many [data-n="6"]').click(); await p.locator('#row .nm9').nth(5).click();
  await until(p, () => document.querySelectorAll('#row .v .pl.on').length === 6); assert.ok((await state()).box.every(([bw, bh, inside]) => bw >= 200 && bh >= 200 && inside), '여섯도 200 × 200 이상');
  for (const i of [1, 4, 2, 0, 3]) await p.locator('#row .nm9').nth(i).click();
  await until(p, () => window.__yt.filter((x) => !x.dead && x.quiet === false).length === 1); assert.equal(await p.locator('#row .nm9').nth(3).getAttribute('aria-pressed'), 'true'); await until(p, () => document.querySelectorAll('#line u').length > 0);
  // 한 영상이 막혀도 나머지는 나온다
  await p.evaluate(() => window.__yt.filter((x) => !x.dead)[1].opts.events.onError({})); await p.locator('#row .nm9').nth(0).click(); await until(p, () => window.__yt.filter((x) => !x.dead && x.state === 1).length >= 5 && window.__yt.filter((x) => !x.dead && x.quiet === false).length === 1);
  // 목록의 [여러 명 한 화면에] 문으로 들어가고, [‹ 이전]은 그 문으로 돌아온다
  await p.goto(origin + '/v51/vip/?list=1'); await p.locator('#doors [data-k=four]').click(); const go = p.locator('#tkList .tkGo:visible', { hasText: '한 화면에 보기' }).first(); await go.waitFor(); await go.click(); await p.waitForURL(/\/vip\/split\/\?.*from=four/); await p.locator('#row .col').first().waitFor();
  const was = await p.evaluate(() => history.length); await p.locator('#back').click(); await p.waitForURL(/door=four/); await p.locator('#doors [data-k=four][aria-pressed=true]').waitFor(); assert.equal(await p.evaluate(() => history.length), was, '뒤로 기록이 늘지 않는다');
  // 보내는 창이 떠 있는 동안 재생기는 멈추고 비켜 준다
  await p.setViewportSize({ width: 1366, height: 860 }); await p.goto(origin + url); await p.locator('#go').click(); await until(p, () => !!document.querySelector('#row .v .pl.on')); await p.locator('#send').click(); await p.locator('#sheet').waitFor(); assert.equal(await p.locator('#row .v').first().evaluate((e) => getComputedStyle(e).visibility), 'hidden'); assert.match(await p.locator('#sheet .act a').getAttribute('href'), /\/v51\/vip\/split\/\?v=/);
  await p.route('**/vip/*switch.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.SPLIT_OFF = true;' })); await p.goto(origin + url); await p.waitForURL(/\/v51\/vip\/\?list=1/); assert.deepEqual(errors, []);
});

test('#3376 자리에서: [꽂힌 4초]는 방금 그 4초를 다른 카메라에서 다시 보여 주고, 크게 보기는 위의 ‹ 와 ✕ 로 닫히며 고르기 줄이 영상 밖에 있다', opts(150000), async (t) => {
  const { browser, origin } = await start(t);
  for (const width of [1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { width, height: 844 }); await sit(p); assert.equal(await p.locator('#invite9').isVisible(), false, '도구를 열기 전에는 옆자리 초대가 보이지 않는다');
    await p.evaluate(() => vip.p.seekTo(60)); const was = await p.evaluate(() => vip.s.at), song = await p.evaluate(() => vip.s.song); await p.locator('#more').click(); await p.locator('#tSpot').click(); await until(p, (s) => Math.abs(vip.s.song - (s - 3)) < 1.2, song);
    await p.waitForTimeout(2700); await p.evaluate(() => vip.p.seekTo(vip.p.getCurrentTime() + 4.5)); await until(p, (w) => vip.s.at !== w && !vip.s.busy, was); assert.ok(Math.abs(await p.evaluate(() => vip.s.song) - (song - 3)) < 2.5, '같은 4초로 돌아간다');
    await p.locator('#more').click(); assert.equal(await p.locator('#tSpot').getAttribute('aria-pressed'), 'true'); assert.equal(await p.locator('#tSpot').innerText(), '그만 돌리기'); await p.locator('#tSpot').click(); assert.equal(await p.locator('#tSpot').getAttribute('aria-pressed'), null);
    await p.evaluate(() => vip.big ? vip.big(true) : document.getElementById('bigB').click()); await until(p, () => document.body.classList.contains('big9')); await p.locator('#bigX').waitFor(); await p.waitForTimeout(400);
    const at = await p.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), f = r('#frame'), top = r('#bigTop'), row = r('#seatRow'); return [f.top >= top.bottom - 1, row.top >= f.bottom - 1, f.width >= 200 && f.height >= 200, document.getElementById('bigN').textContent.length > 2]; }); assert.deepEqual(at, [true, true, true, true], width + ': 재생기 위에 아무것도 없다');
    await p.locator('#bigX').click(); await until(p, () => !document.body.classList.contains('big9')); assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 티켓의 속은 화면 가까이 온 것만 그린다: 아직 안 그린 티켓도 찾기, 골라 담기, 문 바꾸기, 글쇠, 주소로 열기가 된다', opts(150000), async (t) => {
  const { browser, origin } = await start(t);
  for (const width of [1366, 390]) {
    const { ctx, p, errors } = await visitor(browser, origin, { width, height: 844 });
    // 맨 뒤(순서대로)의 아직 안 그린 티켓
    const last = () => p.evaluate(() => { const l = [...document.querySelectorAll('#tkList .tk')], b = l.filter((e) => !e.hidden && !e.firstChild).sort((a, z) => z.style.order - a.style.order)[0]; return b ? l.indexOf(b) : -1; });
    const words = (i) => p.evaluate((i) => document.querySelectorAll('#tkList .tk')[i].querySelector('.tkGo')?.textContent || '', i);
    const i = await last(); assert.ok(i >= 0, '처음에는 속이 빈 티켓이 있다');
    await p.locator('#doors [data-k=pd]').click();
    await p.locator('#tkList .tk').nth(i).focus(); assert.equal(await words(i), '촬영 시작', '글쇠로 옮겨 가면 지금 문의 글로 그린다');
    await p.locator('#doors [data-k=four]').click(); assert.equal(await words(i), '한 화면에 보기');
    await p.locator('#tickets').evaluate((e) => { e.scrollTop = 0; });
    const j = await last(), show = await p.evaluate((j) => { const s = VIPL9.shows()[j]; return { who: s.who, song: s.song }; }, j);
    await p.locator('#tkFind input').fill(show.who + ' ' + show.song); await until(p, (j) => !!document.querySelectorAll('#tkList .tk')[j].querySelector('.tkGo'), j);
    await p.locator('#tkFind input').fill(''); await p.locator('#tickets').evaluate((e) => { e.scrollTop = 0; });
    await p.locator('#doors [data-k=seat]').click();
    const k = await last(); await p.locator('#gatherB').click(); await p.locator('#gatherBar .all').click();
    assert.equal(await p.locator('#tkList .tk').nth(k).getAttribute('aria-pressed'), 'true', '속이 빈 티켓도 모두 고르기에 들어간다');
    await p.locator('#tkList .tk').nth(k).scrollIntoViewIfNeeded(); await until(p, (k) => !!document.querySelectorAll('#tkList .tk')[k].querySelector('.tkGo'), k);
    const id = await p.evaluate((k) => VIPL9.shows()[k].list[0].id, k); await p.goto(origin + '/v51/vip/?v=' + id); await until(p, () => window.vip?.s.state === 'seat' && vip.s.ready);
    assert.deepEqual(errors, []); await ctx.close();
  }
});
