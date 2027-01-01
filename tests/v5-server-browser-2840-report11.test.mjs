// #3376 디자인 11판의 성적표 · 자랑 그림 · 체험 기록. 재생기는 시험 가짜이고 바깥으로 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 150000 }, SECRET = '아무도 모르는 자두나무';
const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
const up = (p) => until(p, () => typeof Store === 'object' && !!Store.nick && document.documentElement.classList.contains('up'));
const go = async (dev, path) => { await dev.go('/v51' + path); await up(dev.p); await dev.p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); };
// 여상 여섯(오늘 둘), 뷔 셋, 야구 셋. 느낌과 속마음을 적은 수를 정해 두어 점수를 손으로 셀 수 있다
const seed = async (dev) => {
  await go(dev, '/'); await dev.p.evaluate(async (memo) => {
    const m = (n, title, back, shape = '', say = '') => ({ momentKey: newKey(), id: ('r' + n).padEnd(11, 'a'), start: 1, hit: 2, end: 5, whole: false, out: false, note: '', memo: say, shape, feel: '', vertical: false, videoTitle: title, at: Date.now() - back * 864e5 });
    await account.save({ name: '여상 트리', skin: 'mind', moments: [m(0, '에이티즈 여상 직캠', 9, '하트', memo), m(1, '에이티즈 여상 무대', 7, '하트'), m(2, '에이티즈 여상 챌린지', 5, '별'), m(3, '에이티즈 여상 라이브', 3), m(4, '에이티즈 여상 인사', 0, '멋짐'), m(5, '에이티즈 여상 앙코르', 0)] });
    await account.save({ name: '뷔 트리', skin: 'mind', moments: [m(6, '방탄소년단 뷔 무대', 4, '물방울'), m(7, '방탄소년단 뷔 직캠', 2), m(8, '방탄소년단 뷔 인터뷰', 1)] });
    await account.save({ name: '야구', skin: 'mind', moments: [m(9, 'KBO 야구 역전 끝내기', 3, '별'), m(10, 'KBO 야구 하이라이트', 2), m(11, 'KBO 야구 홈런', 1)] }); await Store.load();
  }, SECRET); await dev.p.waitForTimeout(600);
};
const tab = (p, name) => p.locator('#journey .rpTabs').getByRole('button', { name, exact: true }).click();
// 길면 장으로 나뉜다: 보일 때까지 [다음]을 누르고, 끝이면 첫 장부터 다시 본다
const see = async (p, row) => { await row.waitFor({ state: 'attached' }); await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); for (let i = 0; i < 24 && !await row.isVisible(); i += 1) { const next = p.locator('#journey .rpFoot .mnNext'); await (await next.isVisible() ? next : p.locator('#journey .mnDots button').first()).click(); } return row; };
const fits = (p, sel) => p.evaluate((sel) => { const d = document.querySelector(sel); return d.scrollWidth <= d.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth; }, sel);

test('#3376 성적표: 점수는 실제로 센 것만 더하고, 다섯 칸이 열리며, 누름 칸과 넘침이 맞고, 속마음은 어떤 요청에도 없다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width, as: width === 390 ? 'subject-b' : 'subject-a' }), { p } = dev, sent = []; await seed(dev); p.on('request', (r) => sent.push(decodeURIComponent(r.url()) + ' ' + (r.postData() || '')));
    await p.evaluate(() => Space51.record()); await p.locator('#journey[open] .rpScore').waitFor();
    // 순간 여섯(6점) + 고른 느낌 넷(8점) + 속마음 하나(3점)
    assert.equal(await p.locator('.rpSum h2').innerText(), '여상이에게 빠진 지 10일째'); await until(p, () => (document.querySelector('.rpScore')?.innerText || '').replace(/\s/g, '') === '17점');
    assert.deepEqual((await p.locator('.rpHow > div').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ')), ['순간 6개 6점', '느낌 4번 8점', '속마음 1번 3점']);
    assert.deepEqual(await p.locator('.rpTabs button').allInnerTexts(), ['성적표', '과목표', '기록', '최애 비교', '취향 지도']);
    for (const [name, sel] of [['성적표', '.rpHeart'], ['과목표', '.rpSub'], ['기록', '.rpDay'], ['최애 비교', '.rpDuo canvas'], ['취향 지도', '.tmTwo']]) {
      await tab(p, name); await see(p, p.locator(sel).first()); assert.ok(await fits(p, '#journey'), width + ' ' + name + ': 넘침');
      const a = await p.evaluate(auditHitOwners, { within: '#journey', skip: '.mnDots button' }); assert.deepEqual([a.small, a.overlaps], [[], []], width + ' ' + name + ': 누름 칸');
    }
    // 과목표의 한 줄을 누르면 그 과목의 성적표
    await tab(p, '과목표'); await (await see(p, p.locator('.rpSub', { hasText: '스포츠' }))).click(); await until(p, () => (document.querySelector('.rpScore')?.innerText || '').replace(/\s/g, '') === '5점');      // 순간 셋과 느낌 하나. 숫자는 세면서 올라간다
    // 기록: 속마음은 이 화면에서만 펼쳐지고, 사진을 누르면 그 순간이 나온다
    await p.evaluate(() => { document.getElementById('journey').close(); }); await p.evaluate(() => Space51.record(Space51.crowd()[0][0], 'log')); await p.locator('#journey[open]').waitFor(); await (await see(p, p.locator('.rpOpen', { hasText: '속마음 1개' }))).click(); await p.locator('.rpFull', { hasText: SECRET }).waitFor();
    await (await see(p, p.locator('.rpPics button').first())).click(); await until(p, () => location.pathname === '/v51/tree' && !document.getElementById('journey').open);
    assert.deepEqual(sent.filter((x) => x.includes('자두나무')), [], '속마음은 나가지 않는다'); assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 자랑 그림: 띠 · 게시물 · 스토리와 글자, 오늘과 올해, 속마음과 영상 사진은 들어가지 않고, 휴대폰에서는 띄워서 저장한다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width, as: width === 390 ? 'subject-b' : 'subject-a' }), { p } = dev; await seed(dev);
    await p.evaluate(() => { window.__said = []; window.__drawn = []; const P = CanvasRenderingContext2D.prototype, t = P.fillText, d = P.drawImage; P.fillText = function (s, ...a) { window.__said.push(String(s)); return t.call(this, s, ...a); }; P.drawImage = function (i, ...a) { window.__drawn.push(i.src || ''); return d.call(this, i, ...a); }; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (s) => { window.__text = s; }, write: async () => { throw new Error('없음'); } } }); });
    await p.evaluate(() => Space51.record()); await p.locator('#journey .rpActs .yes').first().click(); const box = p.locator('#brag'), size = (h) => until(p, (h) => document.querySelector('#brag canvas')?.height === h, h);
    const calls = []; p.on('request', (r) => { if (r.method() !== 'GET') calls.push(r.url()); });
    await size(360); assert.deepEqual(await p.locator('#brag .bgSeg:not(.bgWhen) button').allInnerTexts(), ['글 위에 띠', '게시물 크기', '스토리 크기']); assert.equal(await p.locator('#brag .bgBack button').count(), 7, '띠의 바탕 일곱');
    for (let i = 0; i < 7; i += 1) { await p.locator('#brag .bgBack button').nth(i).click(); await p.waitForTimeout(120); }
    const a = await p.evaluate(auditHitOwners, { within: '#brag' }); assert.deepEqual([a.small, a.overlaps], [[], []], width + ': 누름 칸'); assert.ok(await fits(p, '#brag'), width + ': 넘침');
    await box.getByRole('button', { name: '게시물 크기' }).click(); await size(1350); await box.getByRole('button', { name: '스토리 크기' }).click(); await size(1920);
    // 오늘 담은 것은 둘(2점)과 느낌 하나(2점)
    await box.getByRole('button', { name: '오늘', exact: true }).click(); await box.getByRole('button', { name: '글자로 복사' }).click(); await until(p, () => /오늘, 여상이에게 2번 멈췄어요/.test(window.__text || '') && /4점/.test(window.__text));
    await box.getByRole('button', { name: '올해 결산' }).click(); await box.getByRole('button', { name: '글자로 복사' }).click(); await until(p, () => /^\d{4}년, 여상이에게 \d번 멈췄어요/.test(window.__text));
    await box.getByRole('button', { name: '지금까지' }).click(); await box.getByRole('button', { name: '글자로 복사' }).click(); await until(p, () => /^여상이에게 빠진 지 10일째\n내 마음의 크기 17점/.test(window.__text));
    const seen = await p.evaluate(() => ({ said: window.__said.join('\n') + window.__text, drawn: [...new Set(window.__drawn)] })); assert.doesNotMatch(seen.said, /자두나무|직캠|앙코르/, '속마음과 영상 제목이 없다'); assert.ok(seen.drawn.length > 1 && seen.drawn.every((u) => u.startsWith(server.origin)), '영상 사진이 없다: ' + seen.drawn);
    const save = box.getByRole('button', { name: '저장', exact: true });
    if (width === 1366) { const [f] = await Promise.all([p.waitForEvent('download'), save.click()]); assert.equal(f.suggestedFilename(), '여상_17점_러브트리.png'); }
    else { await p.evaluate(() => Object.defineProperty(window, 'isSecureContext', { configurable: true, get: () => false })); await save.click(); const pic = p.locator('dialog.savePic'); await pic.waitFor(); assert.match(await pic.innerText(), /길게 눌러 저장/); assert.match(await pic.locator('img').getAttribute('src'), /^data:image\/png/); await pic.getByRole('button', { name: '닫기' }).click(); assert.equal(await pic.count(), 0); }
    assert.deepEqual(calls, [], '서버에 아무것도 보내지 않는다'); await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('brag').open);
    // 비교와 과목표도 같은 창
    for (const [name, head] of [['최애 비교', '최애 비교 자랑하기'], ['과목표', '과목표 자랑하기']]) { await tab(p, name); await p.locator('#journey').getByRole('button', { name: '자랑하기' }).click(); await box.locator('h2', { hasText: head }).waitFor(); await size(360); await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('brag').open); }
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 성적표로 들어가는 길: 내 프로필의 숫자, 내 메뉴의 둘, 대문의 단추, 나의 공간의 [체험]은 이미 남은 것을 읽어 보여 준다', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev, open = () => p.locator('#journey[open] .rpScore').waitFor(), shut = async () => { await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('journey').open); };
  await go(dev, '/'); const got = []; p.on('request', (r) => got.push(new URL(r.url()).pathname)); await p.reload(); await up(p); await p.waitForTimeout(800); assert.deepEqual(got.filter((x) => /report|brag11|nearlog|savepic|tastemap11/.test(x)), [], '첫 화면은 성적표를 받지 않는다');
  await p.evaluate(() => Space51.record()); await until(p, () => /성적표가 생겨요/.test(document.getElementById('toast').textContent)); assert.equal(await p.locator('#journey[open]').count(), 0, '담은 것이 없으면 까닭을 말한다');
  await seed(dev);
  await p.evaluate(() => LT.me()); await until(p, () => document.getElementById('meSum')?.ariaLabel === '여상이에게 빠진 지 10일째 성적표 보기'); assert.deepEqual((await p.locator('#meSum .meNums > span').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ')), ['6 담은 순간', '1 적은 속마음', '4 고른 느낌']); await p.locator('#meSum').click(); await open(); await shut();
  await p.locator('#meGo').click(); await p.locator('#mine').getByRole('button', { name: /^내 성적표/ }).click(); await open(); await shut();
  await p.evaluate(async () => { const j = await (await fetch('/v51/vip/data.json')).json(), m = j.무대.find((x) => !x.종류); localStorage.setItem('vip1633.stubs', JSON.stringify({ [m.이름 + '|' + m.곳 + '|' + m.날 + (m.팀 ? '|' + m.누구 : '')]: { at: Date.now(), last: Date.now(), m: 1 } })); });
  await p.locator('#meGo').click(); await p.locator('#mine').getByRole('button', { name: /^내 체험/ }).click(); await p.locator('#mine .mnNear .my11Tk').waitFor(); assert.equal(await p.locator('#mine .mnNear .my11Tk').count(), 1, '내 메뉴 안에서 바로 보인다'); await p.locator('#mine .mnX').click();
  await p.evaluate(() => Space51.near()); await until(p, () => location.pathname === '/v51/space'); await p.locator('.my11Box .my11Tk').waitFor(); assert.equal(await p.locator('.my11Box .my11Tk').count(), 1, '나의 공간의 [체험]');
  await go(dev, '/door'); const card = p.locator('#cardShow'), see = card.getByRole('button', { name: '내 성적표 보기' }); await card.waitFor({ state: 'attached' }); for (let i = 0; i < 40 && !(await see.count()); i += 1) { await card.evaluate((e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(200); } await see.click(); await open(); assert.deepEqual(dev.errors, []);
});

test('#3376 나의 공간의 맨 위 메뉴: 성적표 셋과 꺼내서 즐기기 넷, 누구로 할지 고르고, 발표회와 뮤비와 이야기책이 그 사람으로 열리고, 닫으면 눌렀던 자리로', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width, as: width === 390 ? 'subject-b' : 'subject-a' }), { p } = dev, menu = p.locator('#spFun11'), box = p.locator('#journey[open]'), shut = async (id) => { await p.keyboard.press('Escape'); await until(p, (id) => !document.getElementById(id)?.open, id); };
    await go(dev, '/space'); await p.waitForTimeout(500); assert.equal(await menu.count(), 0, '담은 것이 없으면 메뉴도 없다');
    await seed(dev); await go(dev, '/space'); await menu.waitFor();
    assert.deepEqual(await menu.locator('h2').allInnerTexts(), ['내 마음 보기', '꺼내서 즐기기']); assert.deepEqual(await menu.locator('button b').allInnerTexts(), ['성적표', '기록', '최애 비교', '최애 발표회', '뮤비', '이야기책', '최애 조합']);
    assert.equal(await menu.locator('[data-k=report] small').innerText(), '여상이에게 6번 멈췄어요'); assert.equal(await menu.locator('[data-k=versus] small').innerText(), '여상 6 · 뷔 3');
    const a = await p.evaluate(auditHitOwners, { within: '#spFun11' }); assert.deepEqual([a.small, a.overlaps], [[], []], width + ': 누름 칸'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + ': 넘침');
    for (const [k, name] of [['report', '성적표'], ['log', '기록'], ['versus', '최애 비교']]) { await menu.locator('[data-k=' + k + ']').click(); await until(p, (name) => document.querySelector('#journey[open] .rpTabs [aria-pressed=true]')?.innerText === name, name); await shut('journey'); }
    // 발표회: 순간 둘부터라 둘 다 나온다
    await menu.locator('[data-k=pitch]').click(); await box.locator('h2', { hasText: '최애 발표회' }).waitFor(); assert.deepEqual((await box.locator('.jnFace').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ')), ['여상 6개', '뷔 3개']); const b = await p.evaluate(auditHitOwners, { within: '#journey' }); assert.deepEqual([b.small, b.overlaps], [[], []], width + ': 고르는 창의 누름 칸');
    await box.locator('.jnFace').nth(1).click(); await until(p, () => /뷔/.test(document.querySelector('#pitchBox[open]')?.innerText || '')); assert.equal(await box.count(), 0); await shut('pitchBox'); await until(p, () => document.activeElement?.dataset.k === 'pitch');
    await menu.locator('[data-k=movie]').click(); await box.locator('h2', { hasText: '뮤비' }).waitFor(); await box.locator('.jnFace').first().click(); await until(p, () => /여상/.test(document.querySelector('#mw11')?.innerText || '')); await p.keyboard.press('Escape'); await until(p, () => document.activeElement?.dataset.k === 'movie');
    await menu.locator('[data-k=story]').click(); await box.locator('h2', { hasText: '이야기책' }).waitFor(); await box.locator('.jnFace').first().click(); await until(p, () => /여상/.test(document.querySelector('#storyBook[open],#story[open],dialog[open]')?.innerText || '') && !document.getElementById('journey')?.open); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    await go(dev, '/space'); await menu.locator('[data-k=pair]').click(); await p.locator('dialog#gather[open]').waitFor(); await shut('gather');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});
