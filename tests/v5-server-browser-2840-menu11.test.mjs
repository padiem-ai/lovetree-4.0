// #3376 디자인 11판의 메뉴 · 체험 · 내 프로필 · 내 메뉴. 재생기는 시험 가짜이고 바깥으로 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, page, device, saveTree, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { setAt, turnTo } from './helpers/v51-mine.mjs';
import { front } from './helpers/v51-door.mjs';


const OPT = { skip: REQUIRE ? false : skip, timeout: 150000 };
const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
const up = (p) => until(p, () => typeof Store === 'object' && document.documentElement.classList.contains('up'));
const seen = (p, sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length).sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map((e) => e.innerText.trim()), sel);
// 움직임을 줄이지 않은 창(영상이 저절로 도는 화면을 본다)
const lively = async (browser, server, width) => { const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width < 761 ? 844 : 900 }, reducedMotion: 'no-preference', isMobile: width < 761, hasTouch: width < 761 }), p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e))); await p.addInitScript(() => { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.brandPin', 'wave'); }); return { ctx, p, errors }; };

test('#3376 메뉴: 컴퓨터는 여덟, 휴대폰은 여섯이고 [순간] 안에 순간 · 트리 둘뿐이다. 러비는 메뉴에 없고 주소로는 열린다', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/'); await up(p);
  assert.deepEqual(await seen(p, '#menu button'), ['홈', '순간', '트리', '놀이', '체험', '에이전트', '담기', '나의 공간']);
  const lit = () => p.evaluate(() => document.querySelector('#menu [aria-current]')?.dataset.do || '');
  for (const [k, path] of [['browse', '/v51/moments'], ['trees', '/v51/trees'], ['games', '/v51/play'], ['near', '/v51/play?c=cam'], ['space', '/v51/space'], ['top', '/v51/']]) { await p.locator('#menu [data-do=' + k + ']').click(); await until(p, (x) => location.pathname + location.search === x, path); await until(p, (x) => document.querySelector('#menu [aria-current]')?.dataset.do === x, k); assert.equal(await lit(), k); }
  for (const [path, id] of [['/v51/lovees', 'loveesPage']]) { await dev.go(path); await up(p); await until(p, (id) => !document.getElementById(id).hidden, id); assert.equal(await lit(), '', path + ': 켜지는 칸이 없다'); }
  await p.setViewportSize({ width: 390, height: 844 }); await dev.go('/v51/trees'); await up(p);
  assert.deepEqual([await seen(p, '#menu button'), await seen(p, '#lookTabs>button'), await lit()], [['홈', '순간', '체험', '놀이', '담기', '나의 공간'], ['순간', '트리'], 'browse']);
  await dev.go('/v51/lovees'); await up(p); assert.deepEqual(await seen(p, '#lookTabs button'), []);
  for (const width of [320, 360, 390, 761, 768, 1024, 1366]) { await p.setViewportSize({ width, height: 844 }); await p.evaluate(() => Calm.fit()); const a = await p.evaluate(auditHitOwners, { within: '#menu' }); /* 761~1100 은 디자인대로 칸이 맞붙고(틈 0) 두 글자 칸의 폭이 42px 이다. 맞닿은 옆 칸이 끝 1px 을 가져가는 것은 세지 않는다 */ const tight = width > 760 && width <= 1100, small = tight ? a.small.filter((x) => !/ 42(\.\d)?×4[4-9]/.test(x)) : a.small, misses = tight ? a.misses.filter((x) => x.miss.some((m) => !/^(left|right)$/.test(m.at))) : a.misses; assert.deepEqual([misses, small, a.overlaps], [[], [], []], width + ': 누름 칸'); assert.ok(await p.evaluate(() => { const m = document.getElementById('menu'); return m.scrollWidth <= m.clientWidth && document.documentElement.scrollWidth <= innerWidth; }), width + ': 넘침 0'); }
  assert.deepEqual(dev.errors, []);
});

test('#3376 체험: 다가가기는 한 공연의 자리들을 이어 틀고, 누르면 그 자리로 들어가며, 이해하기는 눈마다 열리고, 따라 하기는 예시 춤이 돈다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const a = await lively(browser, server, width), { p } = a, got = []; p.on('request', (r) => { if (/limone\/near|\/v51\/dance\//.test(r.url())) got.push(new URL(r.url()).pathname); });
    await p.goto(server.origin + '/v51/play'); await up(p); await p.locator('#plBody .plCards').waitFor(); assert.deepEqual(got, [], width + ': 체험을 열기 전에는 받지 않는다');
    await p.evaluate(() => LT.light('light')); await p.locator('#menu [data-do=near]').click(); await p.locator('.nrTabs').waitFor();
    assert.deepEqual(await p.locator('.nrTabs button').allTextContents(), ['다가가기', '이해하기', '따라 하기']); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark', '공연장처럼 불을 끈다');
    await p.locator('.nrLive.on iframe').waitFor({ timeout: 25000 });
    const film = await p.evaluate(() => { const f = document.querySelector('.nrLive.on iframe').getBoundingClientRect(), top = [[.5, .5], [.1, .1], [.9, .9]].every(([x, y]) => document.elementFromPoint(f.left + f.width * x, f.top + f.height * y)?.closest('.nrLive')); return { w: f.width, h: f.height, top, on: document.querySelectorAll('.nrLive.on').length }; });
    assert.ok(film.w >= 200 && film.h >= 200 && film.top && film.on === 1, width + ': 200px 이상이고 위에 아무것도 없다 ' + JSON.stringify(film));
    const small = await p.evaluate(() => [...document.querySelectorAll('.near button')].filter((b) => { const a = getComputedStyle(b, '::after'), on = a.content !== 'none' && a.position === 'absolute'; return b.offsetWidth && (Math.max(b.offsetHeight, on ? parseFloat(a.height) : 0) < 43.5 || Math.max(b.offsetWidth, on ? parseFloat(a.width) : 0) < 43.5); }).map((b) => b.className + ' ' + b.offsetWidth + 'x' + b.offsetHeight)); assert.deepEqual(small, []); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('plays').scrollWidth <= document.getElementById('plays').clientWidth), width + ': 넘침 0');
    const was = await p.locator('.nrName').innerText(); await p.locator('.nrArrow').nth(1).click(); await until(p, (w) => document.querySelector('.nrName').innerText !== w, was);
    // 갈래 줄과 찾기는 세 화면이 같은 자리에 있다. 휴대폰은 한 줄 소개가 두 줄이 되는 화면이 있어 높이만 본다
    const bar = () => p.evaluate((wide) => { const r = document.querySelector('.nrBar').getBoundingClientRect(); return [wide ? Math.round(r.top) : 0, Math.round(r.height), document.querySelector('.nrFind input').placeholder]; }, width > 760), one = await bar(); assert.equal(one[2], '그룹, 멤버, 노래 찾기');
    await p.locator('.nrCat button', { hasText: '여자 팀' }).click(); assert.equal(await p.locator('.nrCat [aria-pressed=true]').innerText(), '여자 팀'); assert.equal(await p.getByText('요청하기').count(), 1);
    // 이해하기: 누가 되어 볼까 다섯 칸과 한순간 이름표, 자료를 마저 받으면 수가 는다
    await p.locator('.nrTabs button').nth(1).click(); await p.locator('.nrCat button').first().waitFor(); await until(p, () => +document.querySelector('.nrNum').textContent.split('/')[1] === 169); /* 진짜 1인칭 묶음까지 169(11판) */ assert.deepEqual(await p.locator('.nrCat button').allTextContents(), ['모두', '선수가 되어', '일하는 사람이 되어', '게이머가 되어', '관중석 · 중계석에서', '그 자리에 가서', '요청하기']); const two = await bar(); assert.deepEqual([two[0], two[1], two[2]], [one[0], one[1], '선수, 장면 찾기'], width + ': 같은 자리'); assert.equal(await p.locator('.nrSame').innerText(), '한순간');
    await p.locator('.nrCat button', { hasText: '일하는 사람이 되어' }).click(); await until(p, () => document.querySelector('.nrSame').textContent === '여러 순간'); assert.equal(await p.locator('.nrWho').innerText(), '이거 뭐야?'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + ': 이해하기 넘침 0');
    assert.equal(await p.locator('.nrAsk').innerText(), '요청하기');
    await p.locator('.nrTabs button').nth(2).click(); await until(p, () => !!document.querySelector('.nrStage iframe')?.contentWindow?.dance?.M); assert.equal(await p.locator('.nrLive').count(), 0, '앞의 재생기는 없다'); assert.deepEqual(await bar(), [one[0], one[1], '안무 영상 찾기'], width + ': 따라 하기도 같은 자리'); assert.deepEqual(await p.locator('.nrCat button').allTextContents(), ['연습실에서', '음악방송에서', '콘서트장에서', '클럽에서', '춤선 고르기']);
    await p.locator('#menu [data-do=browse]').click().catch(() => {}); await until(p, () => document.getElementById('join').open || document.getElementById('plays').hidden); await p.evaluate(() => { document.getElementById('join').close(); LT.go('/'); }); await until(p, () => document.getElementById('plays').hidden); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'light', '나가면 고른 밝기로 돌아온다');
    assert.deepEqual(a.errors, [], width + ''); await a.ctx.close();
  }
  const g = await page(browser, server.origin, { width: 1366 }); await g.go('/v51/play?c=cam'); await g.p.locator('.nrGo').waitFor(); await g.p.waitForTimeout(900); assert.equal(await g.p.locator('.nrLive').count(), 0, '움직임 줄이기에서는 틀지 않는다');
  const v = await g.p.locator('.nrP.on img').getAttribute('src'); await g.p.locator('.nrGo').click(); await g.p.waitForURL(/\/v51\/vip\/\?v=[\w-]{11}&hall=1/, { timeout: 15000 }); assert.ok(g.p.url().includes(/vi\/([^/]+)/.exec(v)[1]), '보던 자리로 들어간다'); assert.equal(await g.p.evaluate(() => sessionStorage.getItem('lt72.vipFrom')), '/v51/play?c=cam');
  await g.ctx.close();
});

test('#3376 내 프로필: 가장 많이 담은 사람과 숫자 셋, 취향 낱말, 별명 바꾸기는 있는 길로 저장하고 까닭을 말한다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, sent = []; await dev.go('/v51/'); await up(p);
    await p.evaluate(() => LT.me()); await p.locator('#me .meTaste span').first().waitFor(); if (width === 1366) assert.equal(await p.locator('#meSum').isVisible(), false, '담은 것이 없으면 숫자 칸이 없다'); await p.evaluate(() => document.getElementById('me').close());
    await p.evaluate(async (w) => { await Data51.full('s4'); const l = SITE.trees[4].moments.filter((m) => /^[\w-]{11}$/.test(m.id)).slice(0, 4); await account.save({ name: '여상 ' + w, kind: 'basic', skin: 'mind', moments: l.map((m, i) => ({ ...m, momentKey: 'me11-' + w + '-' + i, memo: i ? '' : '또 멈췄다', shape: i < 2 ? '하트' : '', out: false })) }); await Store.load(); }, width);
    await p.evaluate(() => LT.me()); await p.locator('#meSum b').waitFor();
    assert.match(await p.locator('#meSum b').innerText(), /^여상이에게 빠진 지 1일째$/); const nums = await p.locator('.meNums > span').allInnerTexts(); assert.deepEqual(nums.map((x) => x.replace(/\d+\s*/, '')), ['담은 순간', '적은 속마음', '고른 느낌']); assert.ok(nums.every((x) => /^\d+/.test(x))); await until(p, () => document.getElementById('meSum')?.ariaLabel?.endsWith('성적표 보기')); assert.equal(await p.locator('#meSum').isEnabled(), true, '누르면 성적표가 열린다');
    assert.ok((await p.locator('#me .meTaste span').allTextContents()).some((x) => x.includes('여상'))); assert.equal(await p.locator('#me #meCountrySelect').count(), 1, '나라와 동의는 그대로 있다');
    await p.route('**/api/account/handle', (r) => { if (r.request().method() !== 'PUT') return r.continue(); sent.push(r.request().postDataJSON()); return sent.length === 1 ? r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'handle_taken' } }) }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ handle: 'new_name' }) }); });
    await p.locator('#meNickGo').click(); assert.equal(await p.locator('#meNickIn').inputValue(), 'tester_a'); await p.locator('#meNickIn').fill('tester_b'); await p.locator('#meNickForm button').click();
    await until(p, () => document.getElementById('meNickWhy').textContent === T('me51_handle_taken')); await p.locator('#meNickIn').fill('new_name'); await p.locator('#meNickIn').press('Enter'); await until(p, () => /별명을 바꿨어요/.test(document.getElementById('toast').textContent)); assert.deepEqual(sent, [{ handle: 'tester_b' }, { handle: 'new_name' }]);
    const a = await p.evaluate(() => { const d = document.getElementById('me'); return [d.scrollWidth <= d.clientWidth, document.documentElement.scrollWidth <= innerWidth]; }); assert.deepEqual(a, [true, true], width + ': 넘침 0');
    await p.locator('#me .meTaste').click(); await until(p, () => !document.getElementById('me').open && !!document.querySelector('dialog.tasteBox[open]')); assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 내 메뉴: [대문 보기]는 없고 홈이 대문이며, 설정의 새 줄은 고른 대로 남으며, 종의 공지 글이 칸 밖으로 나가지 않는다', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev; await dev.go('/v51/'); await up(p); await saveTree(dev);
  await p.locator('#meGo').click(); assert.equal(await p.locator('#mine', { hasText: '대문 보기' }).count(), 0); assert.equal(await p.evaluate(() => document.getElementById('door').hidden), false, '홈은 대문');
  await setAt(p, 'play');
  // 댓글 보기 네 가지: 트리 · 순간과 같은 기억
  await turnTo(p, '.mnTalk .twMenu'); const talk = p.locator('#mine .mnTalk'); assert.deepEqual([await talk.locator(':scope > span').innerText(), ...await talk.locator('button b').allInnerTexts()], ['댓글 보기', '안 보기', '쌓이게', '흐르게', '전체 보기']);
  for (const [k, flow] of [['line', 'on'], ['off', 'off'], ['all', 'on']]) { await talk.locator('[data-k=' + k + ']').click(); assert.deepEqual(await p.evaluate(() => [TalkWay.way, document.documentElement.dataset.flow, document.querySelector('.mnTalk [aria-pressed=true]').dataset.k]), [k, flow, k]); }
  await (await turnTo(p, '.mnBubble:not(.back) [data-v=dark]')).click(); await (await turnTo(p, '.mnBubble.back [data-v=show]')).click(); await setAt(p, 'near'); await p.locator('.mnLand', { hasText: '티켓 종이' }).locator('select').selectOption('3'); await p.locator('.mnLand', { hasText: '따라 하기 배경' }).locator('select').selectOption('tv');
  assert.deepEqual(await p.evaluate(() => [document.documentElement.dataset.say, ...['lt72.sayLook', 'lt72.backPick', 'vip1633.ticketMat', 'lt72.dance.room'].map((k) => localStorage.getItem(k))]), ['dark', 'dark', 'show', '3', '"tv"']);
  await dev.go('/v51/'); await up(p); await p.evaluate(() => { Recent.note('g=s3', ''); }); await setAt(p, 'play'); assert.equal(await p.evaluate(() => document.querySelector('.mnTalk [aria-pressed=true]').dataset.k), 'all', '새로 고쳐도 남는다'); assert.deepEqual(await p.evaluate(() => [document.documentElement.dataset.say, document.querySelector('.mnBubble:not(.back) [aria-pressed=true]').dataset.v]), ['dark', 'dark']); await setAt(p, 'near'); assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.mnLand select')].map((s) => s.value)), ['3', 'tv']); await setAt(p, 'record');
  const drop = p.locator('#mine .mnPick', { hasText: '최근 본 것' }).locator('button'); await drop.click(); assert.equal(await drop.innerText(), '정말 지울까요?'); assert.equal(await p.evaluate(() => Recent.list().length), 1); await drop.click(); assert.equal(await p.evaluate(() => Recent.list().length), 0);
  for (const width of [320, 390, 1366]) {
    await p.setViewportSize({ width, height: 844 }); await p.evaluate(() => Mine.shut()); await p.locator('#bell').click(); await p.locator('#bellPop .bellTabs button').nth(2).click(); await p.locator('#bellPop .mnRow').first().waitFor();
    assert.deepEqual(await p.evaluate(() => { const box = document.getElementById('bellPop').getBoundingClientRect(); return [...document.querySelectorAll('#bellPop .mnRow')].filter((r) => { const g = document.createRange(); g.selectNodeContents(r); const q = g.getBoundingClientRect(); return q.right > box.right + .5 || q.left < box.left - .5 || r.scrollWidth > r.clientWidth + 1; }).map((r) => r.innerText.slice(0, 20)); }), [], width + ': 공지 글'); await p.keyboard.press('Escape');
  }
  assert.deepEqual(dev.errors, []);
});

test('#3376 설정 11판: 갈래 열하나의 색·속마음 칸·안내 친구 처음 값·체험 고르개를 지킨다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev; await dev.ctx.addInitScript(() => { try { localStorage.setItem('lt72.theme', 'light'); } catch {} }); await dev.go('/v51/'); await up(p);
    await p.evaluate(() => Mine.open()); await p.locator('#mine[open]').waitFor();
    await (await turnTo(p, '[data-to=set]')).click();
    assert.deepEqual(await p.locator('#mine .mnLi span').allTextContents(), ['화면', '공개 범위', '재생', 'AI 와 친구', '속마음', '취향과 기록', '체험', '나라', '알림', '안전', '언어와 안내'], width + ': 갈래 이름과 차례');
    for (const k of ['screen', 'open', 'news']) {
      await setAt(p, k);
      assert.equal(await p.locator('#mine .mnSeg [aria-pressed=false]').first().evaluate((e) => getComputedStyle(e).color), 'rgb(112, 110, 119)', width + ': 선택하지 않은 갈래 칸 색 ' + k);
    }
    await setAt(p, 'play'); const bubble = p.locator('#mine .mnBubble').first(); await bubble.waitFor();
    assert.equal(await bubble.evaluate((e) => getComputedStyle(e).padding), '12px 16px', width + ': 재생 고르개 안쪽 여백');
    assert.equal(await bubble.locator('nav').evaluate((e) => e.getBoundingClientRect().width), width === 1366 ? 318 : 294, width + ': 재생 고르개 너비');
    await setAt(p, 'memo'); const memo = p.locator('#mine .mnMemo'); await memo.waitFor({ timeout: 10000 });
    assert.deepEqual(await memo.evaluate((box) => {
      const shapes = [...box.querySelectorAll('.mkShapes button')], sw = [...box.querySelectorAll('.rmSw')], all = box.querySelector(':scope > .line');
      return { shapes: shapes.length, shapePadding: [...new Set(shapes.map((b) => getComputedStyle(b).padding))], sw: sw.length, sizes: [...new Set(sw.map((b) => [b.getBoundingClientRect().width, b.getBoundingClientRect().height].join('x')))], gap: getComputedStyle(box.querySelector('.rmKinds')).gap, allHeight: all.getBoundingClientRect().height, allPadding: getComputedStyle(all).padding };
    }), { shapes: 4, shapePadding: ['0px'], sw: 10, sizes: ['32x32'], gap: '12px', allHeight: 42, allPadding: '0px 20px' }, width + ': 속마음 칸');
    // 속마음 단추는 보이는 크기(11판)와 누름 칸(44px 규칙)이 다르다 — 가운데·가장자리가 실제로 눌리는지, 이웃과 겹치지 않는지까지 잰다
    // 보기마다 단추가 바뀐다: 종이 보기(PAPERS 10가지)는 32x32→44x44, 자막 보기(tv 6가지)는 42x32→54x44
    const swHits = async (n) => { await memo.locator('.rmKinds').scrollIntoViewIfNeeded(); const a = await p.evaluate(auditHitOwners, { within: '#mine .mnMemo' }), rows = a.rows.filter((r) => r.tag === 'button' && r.visH === 32); assert.equal(rows.length, n, width + ': 잰 속마음 단추 수'); return { bad: [a.misses, a.small, a.overlaps], sizes: [...new Set(rows.map((r) => r.visW + 'x' + r.visH + '→' + r.hitW + 'x' + r.hitH))].sort() }; };
    assert.deepEqual(await swHits(10), { bad: [[], [], []], sizes: ['32x32→44x44'] }, width + ': 속마음 단추 누름 칸');
    await memo.locator('[data-pick="shape:tv"]').click(); assert.deepEqual(await memo.locator('.rmSw[data-view=tv]').first().evaluate((e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height]), [42, 32], width + ': 예능 자막 종류 크기');
    assert.deepEqual(await swHits(6), { bad: [[], [], []], sizes: ['42x32→54x44'] }, width + ': 자막 속마음 단추 누름 칸');
    await setAt(p, 'pal'); assert.equal(await p.locator('#mine .mnSw', { hasText: '안내 리모네가 돌아다니게' }).getAttribute('aria-pressed'), String(width === 1366), width + ': 안내 친구 처음 값');
    await setAt(p, 'near'); assert.deepEqual(await p.locator('#mine .mnLand').evaluateAll((rows) => rows.map((row) => [getComputedStyle(row).padding, row.querySelector('select').getBoundingClientRect().height])), [['6px 0px', 44], ['6px 0px', 44]], width + ': 체험 고르개');
    await setAt(p, 'news'); assert.deepEqual(await p.locator('#mine .mnSw span').allTextContents(), ['댓글', '공감', '퍼감', '팔로우'], width + ': 없는 알림 스위치를 만들지 않는다');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 순위 주소: 회원과 손님 모두 /v51/rank 로 들어오면 빈 화면 없이 순간 화면으로 가고, 기록을 새로 쌓지 않으며 뒤로 가기가 막히지 않는다(1366·390)', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    await dev.go('/v51/trees'); await up(p);
    await p.evaluate(() => LT.go('/rank'));
    await until(p, () => location.pathname === '/v51/moments');
    await until(p, () => typeof Moments === 'object' && !document.getElementById('moments').hidden);
    const got = await p.evaluate(() => { const m = document.getElementById('moments'), r = m.getBoundingClientRect(), bar = document.getElementById('mmChips')?.getBoundingClientRect(); return { shown: !m.hidden && r.height > 100 && m.getClientRects().length > 0, bar: !!bar && bar.width > 60, text: m.innerText.trim().length, doc: document.documentElement.scrollWidth - innerWidth }; });
    assert.deepEqual([got.shown, got.bar, got.text > 0, got.doc <= 0], [true, true, true, true], width + ': 순간 화면이 빈 화면 없이 선다');
    await p.goBack(); await until(p, () => location.pathname === '/v51/trees');
    await dev.go('/v51/rank?x=1'); await up(p); await until(p, () => location.pathname === '/v51/moments');
    assert.equal(await p.evaluate(() => location.search), '', '물음표가 붙어도 오류 없이 순간 화면');
    assert.equal(await p.evaluate(() => document.getElementById('moments').hidden), false);
    assert.deepEqual(dev.errors, [], width + ': 회원 오류 0'); await dev.ctx.close();
    // 손님: 주소를 열기 전부터 공개 목록 길을 세고, 대문이 다 선 뒤 로그인 직전까지 0건인지, 가입 창의 안내가 순간 화면 까닭과 같은지 본다
    const guest = await page(browser, server.origin, { width }), asked = { shares: 0, regions: 0, people: 0 };
    guest.p.on('request', (r) => { const m = /\/api\/community\/(shares|regions|people)(?:\/|\?|$)/.exec(new URL(r.url()).pathname); if (m) asked[m[1]]++; });
    await guest.go('/v51/rank'); await guest.p.locator('#join[open]').waitFor({ timeout: 20000 });
    assert.equal(await guest.p.evaluate(() => location.pathname), '/v51/', '손님은 순간 화면 대신 대문에 선다');
    await front(guest.p);      // 대문이 완전히 준비될 때까지(대문 시험과 같은 기준)
    assert.deepEqual(await guest.p.evaluate(() => [document.getElementById('join').open, document.getElementById('door').hidden, document.getElementById('moments').hidden]), [true, false, true], width + ': 대문이 준비되고 순간 목록은 숨겨진 채 가입 창이 열려 있다');
    assert.deepEqual([asked.shares, asked.regions, asked.people], [0, 0, 0], width + ': 대문이 준비된 뒤에도 손님은 공개 목록을 부르지 않는다 ' + JSON.stringify(asked));
    assert.deepEqual([await guest.p.locator('#joinName').innerText(), await guest.p.locator('#joinSay').innerText()], ['러비들이 멈춘 순간', '들어오면 이어서 볼 수 있어요'], width + ': 손님 가입 창 안내');
    await guest.p.waitForTimeout(500);      // 로그인 직전까지 대문에 머무는 동안에도 공개 목록 요청은 0건이다
    assert.deepEqual([asked.shares, asked.regions, asked.people], [0, 0, 0], width + ': 로그인 직전까지 공개 목록 요청 0 ' + JSON.stringify(asked));
    // 같은 손님이 시험용 로그인 단추를 누르면(시험 서버의 가짜 로그인, 실제 계정 아님) 순간 화면으로 이어진다
    await guest.p.evaluate(() => localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } })));
    await guest.p.locator('#join [data-who]').first().click();
    await guest.p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && !!Store.nick, null, { timeout: 20000 });
    await until(guest.p, () => location.pathname === '/v51/moments');
    await until(guest.p, () => typeof Moments === 'object' && !document.getElementById('moments').hidden);
    const landed = await guest.p.evaluate(() => { const m = document.getElementById('moments'), r = m.getBoundingClientRect(), bar = document.getElementById('mmChips')?.getBoundingClientRect(); return { shown: !m.hidden && r.height > 100 && m.getClientRects().length > 0, bar: !!bar && bar.width > 60, text: m.innerText.trim().length, doc: document.documentElement.scrollWidth - innerWidth, nick: Store.nick }; });
    assert.deepEqual([landed.shown, landed.bar, landed.text > 0, landed.doc <= 0, landed.nick], [true, true, true, true, 'tester_a'], width + ': 손님이 시험용 로그인을 마치면 /v51/moments 의 순간 화면이 선다');
    assert.deepEqual(guest.errors, [], width + ': 손님 오류 0'); await guest.ctx.close();
  }
});
