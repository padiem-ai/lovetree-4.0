// #3376 디자인 11판의 회원 홈과 한 줄 알림. 재생기는 시험 가짜이고 바깥으로 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { oldHome, setAt, turnTo } from './helpers/v51-mine.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 150000 };
const start = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
const up = (p) => until(p, () => typeof Store === 'object' && !!Store.nick && document.documentElement.classList.contains('up'));
const lanes = (p) => p.evaluate(() => [...document.getElementById('flow').children].filter((e) => e.getClientRects().length).map((e) => e.id));
const home = async (dev) => { await dev.go('/v51/'); await up(dev.p); await oldHome(dev.p); await until(dev.p, () => !document.getElementById('likesBar').hidden && !!document.querySelector('#laneForYou .vCard')); };
const seed = (p, n = 6, memo = true) => p.evaluate(async ([n, memo]) => { await Data51.full('s4'); const l = SITE.trees[4].moments.filter((m) => /^[\w-]{11}$/.test(m.id)).slice(0, n); await account.save({ name: '여상 트리', kind: 'basic', skin: 'mind', moments: l.map((m, i) => ({ ...m, momentKey: 'home11-' + String(i).padStart(4, '0'), memo: memo ? '멈췄다 ' + i : '', out: false })) }); await Store.load(); }, [n, memo]);

// 홈은 대문이다(11판). 아래 셋은 화면에서 부르지 않는 전의 회원 홈을 직접 그려, 남겨 둔 코드가 그대로 도는지 본다.
test('#3376 전의 회원 홈: 막 가입한 회원과 이어 볼 것이 있는 회원의 차례, 나를 위한 순간 여덟, 컴퓨터의 화살표, 누름 칸과 넘침', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await home(dev); await p.locator('.keepShorts').waitFor(); await p.locator('#heroSlot').waitFor(); assert.deepEqual(await lanes(p), ['startCard', 'laneKeep', 'heroSlot', 'likesBar', 'laneForYou'], '막 가입한 회원');
  await p.setViewportSize({ width: 390, height: 844 }); await home(dev); await p.locator('#goShorts').waitFor(); await p.locator('#heroSlot').waitFor(); assert.deepEqual(await lanes(p), ['startCard', 'heroSlot', 'goShorts', 'likesBar', 'laneForYou'], '휴대폰: 볼 것이 없으면 이어 보기 줄이 없다');
  await p.setViewportSize({ width: 1366, height: 900 }); await seed(p); for (const [i, g] of ['s1', 's2', 's3', 's4', 's5', 's6'].entries()) { await dev.go('/v51/tree?g=' + g); await until(p, ([g, n]) => TreePage.tree?.given === g && Recent.list().length > n, [g, i]); }
  await home(dev); await p.locator('.keepShorts').waitFor(); const wide = await lanes(p); assert.deepEqual(wide.slice(0, 3), ['laneKeep', 'likesBar', 'laneLike']); assert.equal(wide.at(-1), 'laneForYou'); assert.ok(!wide.includes('heroSlot') && !wide.includes('startCard') && !wide.includes('laneTrees'));
  assert.deepEqual([await p.locator('#laneForYou .vCard').count(), await p.locator('#laneForYou .fyMore').innerText()], [8, '순간에서 더 보기 ›']);
  // 화살표: 넘치는 줄에만 있고 한 쪽씩 넘어간다
  assert.equal(await p.locator('#laneKeep .rail').evaluate((r) => r.scrollLeft), 0, '늦게 온 쇼츠 칸이 줄 밖으로 밀리지 않는다'); const nav = p.locator('#laneKeep .laneNav button'); await until(p, () => !document.querySelector('#laneKeep .laneNav').hidden); assert.equal(await nav.first().isDisabled(), true); await nav.last().click(); await until(p, () => document.querySelector('#laneKeep .rail').scrollLeft > 300);
  await home(dev);
  for (const [width, height] of [[320, 640], [360, 740], [390, 844], [768, 1024], [1366, 900]]) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(200); const a = await p.evaluate(auditHitOwners, { within: '#flow' }); assert.deepEqual([a.small, a.overlaps], [[], []], width + ': 누름 칸'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('flow').scrollWidth <= document.getElementById('flow').clientWidth), width + ': 넘침 0');
  }
  await p.locator('#laneForYou .fyMore').click(); await until(p, () => location.pathname === '/v51/moments'); assert.deepEqual(dev.errors, []);
});

test('#3376 쇼츠: 전의 회원 홈에서 세로 영상만 이어 보고, 본 뒤에는 이름이 바뀌며, 설정에서 숨기거나 들어오면 바로 열리게 한다', OPT, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, card = p.locator(width > 760 ? '.keepShorts' : '#goShorts'); await home(dev); await card.waitFor();
    assert.match(await card.innerText(), /쇼츠 보기/); assert.equal(await card.locator('img').count(), 3); assert.ok((await card.locator('img').evaluateAll((l) => l.map((i) => i.getBoundingClientRect()).map((r) => [r.width, r.height]))).every(([w, h]) => w >= 30 && h >= 50), width + ': 그림 셋이 보인다'); assert.equal(new Set(await card.locator('img').evaluateAll((l) => l.map((i) => i.src))).size, 3, '서로 다른 셋');
    await card.click(); await until(p, () => location.pathname + location.search === '/v51/reel?shorts' && !!Reel.now); assert.equal(await p.evaluate(() => Reel.list.length > 2 && Reel.list.every((x) => x.m.vertical)), true, '세로 영상만');
    await home(dev); await card.waitFor(); assert.match(await card.innerText(), /쇼츠 이어 보기/);
    const pick = async (name) => { await setAt(p, 'play'); const seg = p.locator('#mine .mnThree'); await turnTo(p, seg); await seg.getByRole('button', { name }).click(); assert.equal(await seg.locator('[aria-pressed=true]').innerText(), name); await p.evaluate(() => Mine.shut()); };
    await pick('숨기기'); await home(dev); await p.waitForTimeout(600); assert.equal(await p.locator('.keepShorts,#goShorts').count(), 0, width + ': 숨기면 없다'); assert.ok(!(await lanes(p)).includes('laneKeep'), '보여 줄 것이 없는 줄은 만들지 않는다');
    await pick('들어오면 바로'); await dev.go('/v51/'); await until(p, () => location.pathname + location.search === '/v51/reel?shorts'); await p.evaluate(() => LT.go('/')); await until(p, () => location.pathname === '/v51/' && !document.getElementById('door').hidden, null); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => location.pathname), '/v51/', '홈을 누르면 홈이 나온다');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 전의 회원 홈에서 도는 재생기는 하나뿐이고, 담기 창이나 메뉴가 열리면 멈춘다', OPT, async (t) => {
  const { server, browser } = await start(t), ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'no-preference' }), p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await ctx.addCookies([{ name: 'lt5test', value: 'subject-a', url: server.origin }]); await p.addInitScript(() => { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } })); localStorage.setItem('lt72.brandPin', 'wave'); });
  await p.goto(server.origin + '/v51/?lab=1'); await up(p); await oldHome(p); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await p.evaluate(() => document.getElementById('heroSlot').scrollIntoView({ block: 'center' }));
  const live = () => p.evaluate(() => (window.__yt?.players || []).filter((x) => !x.destroyed && x.iframe?.isConnected).length);
  await until(p, () => (window.__yt?.players || []).some((x) => !x.destroyed && x.iframe?.isConnected && x.state === 1)); for (let i = 0; i < 4; i += 1) { await p.locator('#todayHero .heroDots button').nth(i).click(); await p.waitForTimeout(200); assert.ok(await live() <= 1, '하나뿐: ' + i); }
  const box = await p.evaluate(() => { const f = [...document.querySelectorAll('#todayHero iframe')].at(-1).getBoundingClientRect(); return [f.width, f.height]; }); assert.ok(box.every((x) => x >= 200), box.join());
  await p.evaluate(() => Mine.open()); await until(p, () => (window.__yt?.players || []).every((x) => x.destroyed || !x.iframe?.isConnected || x.state !== 1)); assert.deepEqual(errors, []); await ctx.close();
});

test('#3376 한 줄 알림: 내 기록에서 센 것만 한 번에 하나, 닫으면 다시 나오지 않고 다음 것은 여섯 시간 뒤에', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev, bar = p.locator('#space>.nudge9'), space = async () => { await dev.go('/v51/space'); await up(p); await p.waitForTimeout(700); };
  await space(); assert.equal(await bar.count(), 0, '담은 것이 없으면 없다');
  await seed(p); await space(); await bar.waitFor(); assert.equal(await bar.count(), 1); const first = await bar.locator('p').innerText();
  assert.match(first, /번 멈췄어\. 얼마나 빠졌는지 성적표로 볼래\?|게시글 맨 위에 붙이는 띠|둘이 함께 나온 순간만|과목표로|속마음 6개가 책/); assert.ok(await bar.evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && e.scrollWidth <= e.clientWidth; }));
  await bar.locator('.nudgeX').click(); assert.equal(await bar.count(), 0); await space(); assert.equal(await bar.count(), 0, '여섯 시간 안에는 다음 것도 없다');
  const later = () => p.evaluate(() => { const v = JSON.parse(localStorage.getItem('lt72.nudged')); for (const k in v) v[k] -= 7 * 36e5; localStorage.setItem('lt72.nudged', JSON.stringify(v)); });
  const said = [first]; for (let i = 0; i < 8; i += 1) { await later(); await space(); if (!await bar.count()) break; said.push(await bar.locator('p').innerText()); await bar.locator('.nudgeX').click(); }
  assert.equal(new Set(said).size, said.length, '같은 말은 다시 하지 않는다'); assert.ok(said.some((x) => x.includes('[체험]')) && said.some((x) => x.includes('뮤비'))); assert.ok(said.some((x) => x.includes('성적표로 볼래')) && said.some((x) => x.includes('띠로 만들 수 있어')), '성적표와 띠도 알린다');
  // 단추는 그 기능을 연다
  await p.evaluate(() => localStorage.setItem('lt72.nudged', JSON.stringify({ report: 1, band: 1, pair: 1, subjects: 1, story: 1 }))); await space(); await bar.locator('.nudgeGo').click(); await until(p, () => location.pathname + location.search === '/v51/play?c=cam');
  // 찾기에도 한 줄, 한 번만
  await dev.go('/v51/find'); await up(p); await p.locator('#browse .nudge9').waitFor(); await p.locator('#browse .nudgeGo').click(); await dev.go('/v51/find'); await up(p); await p.waitForTimeout(700); assert.equal(await p.locator('#browse .nudge9').count(), 0); assert.deepEqual(dev.errors, []);
});
