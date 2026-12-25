// #3213 폭 761px 이상의 감정길과 축하 화면(확정 디자인 v7.12). 760px 이하는 앞의 것 그대로다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, VIDEO, REQUIRE } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const SHAPES = ['하트', '별', '물방울', '멋짐', '귀여움', ''];
const make = (n, prefix) => Array.from({ length: n }, (_, i) => ({
  momentKey: prefix + '-moment-' + String(i + 1).padStart(4, '0'), id: VIDEO, start: 1 + i, hit: 2 + i, end: 9 + i, whole: false, out: false,
  note: '순간 ' + (i + 1), memo: i === 0 ? '처음 본 날의 메모' : '', shape: SHAPES[i % 6], vertical: false, videoTitle: '영상 ' + (i + 1)
}));

async function device(browser, origin, { width, height = 900, reducedMotion = 'no-preference' }) {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.theme', 'light'); localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.how.all', '1'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true } })); } catch { } });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  const save = (name, moments) => p.evaluate(async ({ name, moments }) => (await account.save({ name, skin: 'path', moments })).key, { name, moments });
  const open = async (key) => {
    await p.goto(origin + '/v51/tree?t=' + encodeURIComponent(key), { waitUntil: 'load' });
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !!document.querySelector('#treeShape .roadOne') && !!globalThis.Pal51, null, { timeout: 20000 });
  };
  return { ctx, p, errors, save, open };
}

test('#3213 감정길과 축하 화면: 컴퓨터 화면은 확정 디자인대로, 휴대폰은 앞의 것 그대로', { skip: REQUIRE ? false : skip, timeout: 200000 }, async (t) => {
  const server = await startV5Server({ root: SITE }); t.after(() => server.close());
  const browser = await launchBrowser(); t.after(() => browser.close());

  await t.test('감정길 전체 보기: 큰 순간 · 한마디 · 출발 · 길가 · 끝의 + · 걷기', async () => {
    const d = await device(browser, server.origin, { width: 1366 }), { p } = d;
    const key = await d.save('감정길 여섯', make(6, 'road6')); await d.open(key);
    assert.deepEqual(await p.evaluate(() => [document.querySelectorAll('.roadPc').length, document.querySelectorAll('.roadName,.roadPlus,.roadGo').length]), [1, 0], '작은 판에는 순간과 느낌만 있다');
    await p.locator('#seeBig').click(); await p.waitForFunction(() => !!document.querySelector('.roadPlus'));
    const big = await p.evaluate(() => ({ one: document.querySelector('.roadOne').offsetWidth, names: document.querySelectorAll('.roadName').length, memo: document.querySelector('.roadName.memo')?.textContent, sides: document.querySelectorAll('.roadSide svg').length, go: document.querySelector('.roadGo').textContent, spill: document.querySelector('.roadLand').scrollWidth - document.querySelector('.roadLand').clientWidth }));
    assert.ok(big.one >= 120, '순간이 크다: ' + big.one); assert.deepEqual([big.names, big.memo, big.go], [6, '처음 본 날의 메모', '감정길 걷기']); assert.ok(big.sides >= 3 && big.spill <= 1, JSON.stringify(big));
    const tap = await p.evaluate(() => [...document.querySelectorAll('.roadFoot button')].map((b) => { const r = b.getBoundingClientRect(), s = getComputedStyle(b, '::after'); return Math.round(r.height - parseFloat(s.top) - parseFloat(s.bottom)); }));
    assert.ok(tap.every((h) => h >= 44), '보이지 않는 누름 칸 44px: ' + tap);
    // 걷기: 영상을 틀지 않고 한 칸씩 가며, 저장 요청을 보내지 않는다
    const wrote = []; p.on('request', (r) => { if (!['GET', 'HEAD'].includes(r.method()) && new URL(r.url()).origin === server.origin) wrote.push(r.method() + ' ' + new URL(r.url()).pathname); });
    await p.locator('.roadGo').click(); await p.waitForFunction(() => /처음 본 날의 메모/.test(document.querySelector('.roadSay')?.textContent || ''));
    assert.equal(await p.locator('.roadGo').textContent(), '그만 걷기');
    await p.waitForFunction(() => TreePage.at >= 1, null, { timeout: 9000 });
    assert.deepEqual([await p.evaluate(() => TreePage.playing), wrote.filter((x) => !/events|visit/.test(x))], [false, []], '걷는 동안 영상도 저장도 없다');
    await p.locator('#seeBig').click(); await p.waitForFunction(() => !document.querySelector('.roadPal') && !document.getElementById('treeShape').walking, null, { timeout: 5000 });
    // 끌어서 차례 바꾸기는 그대로다
    await p.locator('#seeBig').click(); await p.waitForFunction(() => !!document.querySelector('.roadPlus'));
    assert.ok(await p.evaluate(() => document.querySelector('.roadRoll').classList.contains('can')), '끌어서 차례를 바꿀 수 있다');
    await p.locator('.roadPlus').click(); await p.waitForFunction(() => Composer.on, null, { timeout: 5000 });
    assert.deepEqual(d.errors, []); await d.ctx.close();
  });

  await t.test('축하 화면: 여섯 순간에도 열리고, 소리는 처음에 꺼져 있으며 켜면 기억한다', async () => {
    const d = await device(browser, server.origin, { width: 1366 }), { p } = d;
    const key = await d.save('축하 여섯', make(6, 'cheer6')); await d.open(key); await p.locator('#seeCount').click();
    await p.waitForFunction(() => document.getElementById('cheer').open); await p.waitForFunction(() => document.getElementById('cheer').classList.contains('ready'), null, { timeout: 8000 });
    const look = () => p.evaluate(() => ({ steps: [...document.querySelectorAll('#cheerSteps button')].map((b) => b.disabled), tip: document.getElementById('cheerTip').textContent, tipOn: document.getElementById('cheerTip').offsetHeight > 0, fx: document.getElementById('cheerFx').title, box: document.getElementById('cheerFx').offsetWidth, balls: Cheer.balls }));
    assert.deepEqual(await look(), { steps: [false, false, true, true], tip: '동그라미를 누르면 그 순간이 나와요', tipOn: true, fx: '소리 켜기', box: 56, balls: 0 });
    // 소리가 꺼져 있으면 움직여도 소리를 만들지 않는다
    const made = await p.evaluate(() => Sound.made); await p.mouse.move(400, 400); await p.mouse.move(700, 500, { steps: 8 }); assert.equal(await p.evaluate(() => Sound.made), made, '꺼져 있으면 소리 없음');
    await p.locator('#cheerFx').click(); assert.equal((await look()).fx, '소리 끄기');
    await p.keyboard.press('Escape'); await d.open(key); await p.locator('#seeCount').click(); await p.waitForFunction(() => document.getElementById('cheer').open);
    assert.equal((await look()).fx, '소리 끄기', '켠 것을 이 브라우저가 기억한다');
    assert.deepEqual(d.errors, []); await d.ctx.close();
  });

  await t.test('서른 순간: 친구들이 떨어지고, 움직임을 줄이면 멈춰 있으며, 닫으면 사라진다', async () => {
    const d = await device(browser, server.origin, { width: 1366, reducedMotion: 'reduce' }), { p } = d;
    const key = await d.save('축하 서른', make(30, 'cheer30')); await d.open(key); await p.evaluate(() => Cheer.open(TreePage.tree));
    await p.waitForFunction(() => Cheer.balls === 33, null, { timeout: 12000 });
    await p.waitForTimeout(700);
    const shot = () => p.evaluate(() => document.getElementById('cheerSky').getContext('2d') && (() => { try { return document.getElementById('cheerSky').toDataURL().length; } catch { return 'tainted'; } })());
    const a = await shot(); await p.waitForTimeout(400); assert.equal(await shot(), a, '멈춘 그림이다');
    await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('cheer').open && Cheer.balls === 0);
    assert.deepEqual(d.errors, []); await d.ctx.close();
  });

  await t.test('폭 390: 길과 축하는 앞의 것 그대로다', async () => {
    const d = await device(browser, server.origin, { width: 390, height: 844 }), { p } = d;
    const key = await d.save('휴대폰', make(6, 'phone6')); await d.open(key);
    assert.deepEqual(await p.evaluate(() => { Cheer.open(TreePage.tree); return [document.querySelectorAll('.roadPc').length, document.getElementById('cheer').open, document.getElementById('cheerFx').hidden, document.getElementById('cheerTip').hidden]; }), [0, false, true, true]);
    await p.locator('#seeBig').click(); await p.waitForTimeout(500);
    assert.equal(await p.locator('.roadPlus,.roadName,.roadGo,.roadSide').count(), 0, '새로 더한 것이 없다');
    assert.deepEqual(d.errors, []); await d.ctx.close();
  });
});
