// #3213 폭 761px 이상의 감정길과 축하 화면(확정 디자인 v7.12). 760px 이하는 앞의 것 그대로다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, VIDEO, REQUIRE } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { clean51, press51 } from './helpers/v5-server-2840-tree.mjs';
import { settleRects } from './helpers/v5-steady-2840.mjs';

const SHAPES = ['하트', '별', '물방울', '멋짐', '귀여움', ''];
const make = (n, prefix) => Array.from({ length: n }, (_, i) => ({
  momentKey: prefix + '-moment-' + String(i + 1).padStart(4, '0'), id: VIDEO, start: 1 + i, hit: 2 + i, end: 9 + i, whole: false, out: false,
  note: '순간 ' + (i + 1), memo: i === 0 ? '처음 본 날의 메모' : '', shape: SHAPES[i % 6], vertical: false, videoTitle: '영상 ' + (i + 1)
}));

async function device(browser, origin, { width, height = 900, reducedMotion = 'no-preference', as = 'a' }) {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.theme', 'light'); localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.how.all', '1'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true } })); } catch { } });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(origin + '/auth/login?next=%2Fv5%2F' + (as === 'a' ? '' : '&as=subject-' + as), { waitUntil: 'load' });
  await p.waitForFunction((nick) => typeof Store === 'object' && Store.nick === nick, 'tester_' + as, { timeout: 20000 });
  const save = (name, moments, skin = 'path') => p.evaluate(async ({ name, moments, skin }) => (await account.save({ name, skin, moments })).key, { name, moments, skin });
  const open = async (key, seen = '#treeShape .roadOne') => {
    await p.goto(origin + '/v51/tree?t=' + encodeURIComponent(key), { waitUntil: 'load' });
    await p.waitForFunction((seen) => typeof TreePage === 'object' && !!TreePage.tree && !!document.querySelector(seen) && !!globalThis.Pal51, seen, { timeout: 20000 });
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
    await press51(p, '#seeBig'); await p.waitForFunction(() => !!document.querySelector('.roadPlus'));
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
    await press51(p, '#seeBig'); await p.waitForFunction(() => !document.querySelector('.roadPal') && !document.getElementById('treeShape').walking, null, { timeout: 5000 });
    // 끌어서 차례 바꾸기는 그대로다
    await press51(p, '#seeBig'); await p.waitForFunction(() => !!document.querySelector('.roadPlus'));
    assert.ok(await p.evaluate(() => document.querySelector('.roadRoll').classList.contains('can')), '끌어서 차례를 바꿀 수 있다');
    await p.locator('.roadPlus').click(); await p.waitForFunction(() => Composer.on, null, { timeout: 5000 });
    assert.deepEqual(d.errors, []); await d.ctx.close();
  });

  await t.test('감정길 꾸미기: 크기와 배경을 고르면 바로 바뀌고 트리에 남으며, 남의 트리에는 단추 없이 그대로 보인다', async () => {
    const d = await device(browser, server.origin, { width: 1366, reducedMotion: 'reduce' }), { p } = d;
    const key = await d.save('꾸밀 감정길', make(6, 'dressroad')); await d.open(key); assert.equal(await p.locator('#seeDress').isVisible(), false, '작은 판에는 없다');
    const full = async (p) => { await press51(p, '#seeBig'); await p.waitForFunction(() => document.getElementById('treePage').classList.contains('bigStage') && !!document.querySelector('.roadName')); };
    const look = (p) => p.evaluate(() => { const v = document.querySelector('#treeShape>.roadView'); return [document.querySelector('.roadOne').offsetWidth, v.classList.contains('own'), v.classList.contains('night'), /rgb\(74, 74, 146\)/.test(getComputedStyle(v).backgroundImage)]; });
    await full(p); const was = await look(p); assert.deepEqual(was.slice(1), [false, false, false]); await p.locator('#seeDress').click();
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#dressBox .dbRow span')].map((e) => e.textContent)), ['사진 크기']);
    assert.deepEqual(await p.evaluate(() => ['.dbReset', '.dbShut', '.dbBg'].map((q) => { const b = document.querySelector('#dressBox ' + q), s = getComputedStyle(b, '::after'); return [b.offsetHeight, Math.round(b.offsetHeight - parseFloat(s.top) - parseFloat(s.bottom))]; })), [[32, 44], [32, 44], [36, 44]], '보이는 크기는 디자인 그대로, 누름 칸은 44px');
    await p.evaluate(() => { const r = document.querySelector('#dressBox input'); r.value = 72; r.dispatchEvent(new Event('input', { bubbles: true })); }); await p.locator('#dressBox [data-bg=dusk]').click(); await p.waitForTimeout(700);
    const now = await look(p); assert.ok(now[0] < was[0] * .8, '순간이 작아진다 ' + was[0] + ' → ' + now[0]); assert.deepEqual(now.slice(1), [true, true, true], '배경이 바뀐다');
    await p.waitForFunction(async (key) => (await (await fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(key))).json()).extras?.looks?.dress?.path?.bg === 'dusk', key, { timeout: 8000 });
    await d.open(key); await full(p); assert.deepEqual(await look(p), now, '다시 열어도 그대로다');
    const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key }), o = await device(browser, server.origin, { width: 1366, reducedMotion: 'reduce', as: 'b' });
    await o.open(shareId); await full(o.p); assert.deepEqual([await o.p.evaluate(() => TreePage.tree.mine), await o.p.locator('#seeDress').isVisible(), await look(o.p)], [false, false, now], '남의 트리: 단추 없이 주인이 고른 대로');
    assert.deepEqual([...d.errors, ...o.errors], []); await d.ctx.close(); await o.ctx.close();
  });

  await t.test('축하 화면: 여섯 순간에도 열리고, 소리는 처음에 꺼져 있으며 켜면 기억한다', async () => {
    const d = await device(browser, server.origin, { width: 1366 }), { p } = d;
    // 서른이 안 된 트리는 게이지의 목록에 축하 단추가 없다. 마인드맵의 [전체 보기] 가운데를 눌러 연다
    const key = await d.save('축하 여섯', make(6, 'cheer6'), 'mind'), cheer = async () => { await d.open(key, '#treeShape .limeBox'); await p.waitForTimeout(400); if (await p.locator('#pointSay').isVisible().catch(() => false)) await p.locator('#pointSay').getByRole('button', { name: '나중에' }).click(); if (!await p.locator('#mapAll').isVisible()) await press51(p, '#seeBig'); await p.locator('#mapAll .mapHeart').click(); };
    await cheer();
    await p.waitForFunction(() => document.getElementById('cheer').open); await p.waitForFunction(() => document.getElementById('cheer').classList.contains('ready'), null, { timeout: 8000 });
    const look = () => p.evaluate(() => ({ steps: [...document.querySelectorAll('#cheerSteps button')].map((b) => b.disabled), tip: document.getElementById('cheerTip').textContent, tipOn: document.getElementById('cheerTip').offsetHeight > 0, fx: document.getElementById('cheerFx').title, box: document.getElementById('cheerFx').offsetWidth, balls: Cheer.balls }));
    assert.deepEqual(await look(), { steps: [false, false, true, true], tip: '동그라미를 누르면 그 순간이 나와요', tipOn: true, fx: '소리 켜기', box: 56, balls: 0 });
    // 소리가 꺼져 있으면 움직여도 소리를 만들지 않는다
    const made = await p.evaluate(() => Sound.made); await p.mouse.move(400, 400); await p.mouse.move(700, 500, { steps: 8 }); assert.equal(await p.evaluate(() => Sound.made), made, '꺼져 있으면 소리 없음');
    await p.locator('#cheerFx').click(); assert.equal((await look()).fx, '소리 끄기');
    // 축하에서 켜도 앱 전체의 소리는 그대로다. 전체 소리를 꺼 둔 사람도 축하의 소리는 켤 수 있고, 전체는 꺼진 채다
    assert.equal(await p.evaluate(() => localStorage.getItem('lt72.fx')), null, '전체 소리의 값을 적지 않는다');
    await p.locator('#cheerFx').click(); await p.evaluate(() => Sound.set(false)); await p.locator('#cheerFx').click(); assert.equal((await look()).fx, '소리 끄기');
    const quiet = await p.evaluate(() => Sound.made); await p.waitForTimeout(300); await p.mouse.move(420, 420); await p.mouse.move(760, 520, { steps: 8 }); assert.ok(await p.evaluate(() => Sound.made) > quiet, '축하의 소리는 난다');
    assert.deepEqual(await p.evaluate(() => { const n = Sound.made; Sound.pop(1); Sound.hit(9); Sound.drop(9); return [Sound.on, localStorage.getItem('lt72.fx'), Sound.made - n]; }), [false, 'off', 0], '전체 소리는 꺼진 채다');
    await p.keyboard.press('Escape'); await cheer(); await p.waitForFunction(() => document.getElementById('cheer').open);
    assert.equal((await look()).fx, '소리 끄기', '켠 것을 이 브라우저가 기억한다');
    assert.deepEqual(d.errors, []); await d.ctx.close();
  });

  await t.test('서른 순간: 친구들이 떨어지고, 움직임을 줄이면 멈춰 있으며, 닫으면 사라진다', async () => {
    const d = await device(browser, server.origin, { width: 1366, reducedMotion: 'reduce' }), { p } = d;
    const key = await d.save('축하 서른', make(30, 'cheer30')); await d.open(key); await p.locator('#seeGauge').click(); await p.locator('.dayTools button', { hasText: '30' }).click();
    await p.waitForFunction(() => Cheer.balls === 33, null, { timeout: 12000 });
    await p.waitForTimeout(700);
    const shot = () => p.evaluate(() => document.getElementById('cheerSky').getContext('2d') && (() => { try { return document.getElementById('cheerSky').toDataURL().length; } catch { return 'tainted'; } })());
    const a = await shot(); await p.waitForTimeout(400); assert.equal(await shot(), a, '멈춘 그림이다');
    await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('cheer').open && Cheer.balls === 0);
    assert.deepEqual(d.errors, []); await d.ctx.close();
  });

  await t.test('축하의 며칠 만에: 순간에 적힌 담은 날로 서른째 순간의 날까지 세고, 적힌 날이 없으면 저장된 때로 세며, 하나라도 모르면 말하지 않는다', async () => {
    const d = await device(browser, server.origin, { width: 1366, reducedMotion: 'reduce' }), { p } = d;
    await d.open(await d.save('스무 날', make(31, 'cheer31')));
    assert.ok(await p.evaluate(() => TreePage.tree.moments.every((m) => m.put > 0)), '담은 때는 서버가 준다');
    // 처음 저장한 날(아흔 날 전)은 세지 않는다. 순간의 차례와 날의 차례가 달라도 이른 날부터 센다
    const made = (how) => p.evaluate((how) => {
      const t = TreePage.tree, now = Date.now(), born = now - 40 * 864e5, day = (i) => (i ? born + (30 - i) * 19 / 29 * 864e5 : now);
      window.dayTree = { ...t, mine: how !== 'other', firstSavedAt: now - 90 * 864e5, moments: t.moments.map((m, i) => ({ ...m, at: how === 'at' ? day(i) : undefined, put: how === 'at' ? now : how === 'none' || how === 'other' || how === 'one' && i === 30 ? undefined : day(i) })) };
      return [Cheer.days(window.dayTree), Cheer.marks(window.dayTree).at(-1).days];
    }, how);
    const line = async (how) => { await made(how); return p.evaluate(() => {
      Cheer.open(window.dayTree); document.querySelector('#cheerSteps button:last-child').click(); const text = document.getElementById('cheerLine').textContent; document.getElementById('cheer').close(); return text;
    }); };
    assert.deepEqual([await made('at'), await made('put')], [[41, 20], [41, 20]], '오늘까지는 41일째, 서른째 순간까지는 20일');
    assert.match(await line('at'), /\n20일 만에$/); assert.match(await line('put'), /\n20일 만에$/); assert.doesNotMatch(await line('none'), /만에|첫날/); assert.doesNotMatch(await line('other'), /만에|첫날/, '남의 트리는 적힌 날로만 센다'); assert.doesNotMatch(await line('one'), /만에|첫날/, '서른한째 하나만 몰라도 말하지 않는다'); assert.deepEqual(await made('one'), [0, 0]);
    // 게이지와 그 목록도 같은 기준이다
    const gauge = () => p.evaluate(() => { TreePage.repaint(); if (document.getElementById('sidePanel').hidden) document.getElementById('seeGauge').click(); return [document.getElementById('gaugeText').textContent, document.querySelector('#sidePanel h3').textContent, document.querySelector('.dayTools button').textContent]; });
    await p.evaluate(() => { const t = TreePage.tree, was = Date.now() - 40 * 864e5; t.moments.forEach((m, i) => { m.at = was + i * 864e5; }); }); assert.deepEqual(await gauge(), ['41일', '41일', '30 30일 만에']);
    await p.evaluate(() => { document.querySelector('#sidePanel header .plain').click(); Object.assign(TreePage.tree.moments[30], { at: undefined, put: undefined }); }); assert.deepEqual(await gauge(), ['', '순간 31개', '30']);
    // 공유: 보내는 창도 받는 화면도 며칠인지 말하지 않는다
    assert.deepEqual(await p.evaluate(() => { const t = TreePage.tree, say = (s) => { Cheer.receive(t, s, () => {}); const x = document.getElementById('cheerLine').textContent; document.getElementById('cheer').close(); return x; }; return [say({ form: 'heart', n: 30, days: 1, looks: { noDays: true } }), say({ form: 'heart', n: 30, days: 1, looks: {} }), say({ form: 'heart', n: 30, days: 20 })]; }), ['순간 30개', '30개 · 첫날에', '30개 · 20일 만에']);
    const sent = await p.evaluate(async () => { await Share.open(TreePage.tree, { form: 'heart' }); return document.getElementById('shareName').textContent; }); assert.equal(sent, '순간 30개');
    await p.waitForFunction(() => !document.getElementById('share').classList.contains('busy'), null, { timeout: 20000 }); await p.locator('#share [data-share=link]').click();
    for (let i = 0; i < 60 && !server.shareStateRepo.all().some((x) => x.form === 'heart'); i++) await p.waitForTimeout(100);
    assert.deepEqual(server.shareStateRepo.all().filter((x) => x.form === 'heart').map((x) => [x.n, x.looks.noDays]), [[30, true]]);
    assert.deepEqual(d.errors, []); await d.ctx.close();
  });

  await t.test('전체 보기의 위 줄: 오른쪽에 [꾸미기] · [모양 바꾸기] · [✕], 그 아래 게이지. 날짜 목록과 축하는 같은 날수를 말한다', async () => {
    const d = await device(browser, server.origin, { width: 1366, reducedMotion: 'reduce' }), { p } = d, first = Date.now() - 40 * 864e5;
    const key = await d.save('위 줄', make(31, 'toprow').map((m, i) => ({ ...m, at: i < 30 ? first + i * 19 / 29 * 864e5 : Date.now() }))); await d.open(key); const small = await p.locator('#gaugeText').textContent();
    const big = async (p) => { await press51(p, '#seeBig'); await p.waitForFunction(() => document.getElementById('treePage').classList.contains('bigStage') && !!document.querySelector('.roadName')); await settleRects(p, ['#seeTop', '#seeTop > *', '#treeName', '#seeGauge', '#treeMine', '#treeShape'], { label: '전체 보기 위 줄 자리' }); };
    const row = (p) => p.evaluate(() => { const r = (e) => e.getBoundingClientRect(), on = [...document.querySelectorAll('#seeTop>*,#treeMine,#treeName')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'), line = on.filter((e) => e.matches('.line')).map(r), g = r(document.getElementById('seeGauge')), n = r(document.getElementById('treeName')); return { ids: on.map((e) => e.id), tall: line.map((b) => Math.round(b.height)), flat: new Set(line.map((b) => Math.round(b.top))).size, end: innerWidth - line.at(-1).right <= 14, tight: line.slice(1).every((b, i) => b.left - line[i].right >= 3 && b.left - line[i].right <= 12), name: n.right <= line[0].left, gauge: g.height > 0 && g.top >= line[0].bottom && g.width > innerWidth * .9 }; });
    for (const [w, h] of [[1366, 900], [768, 1024]]) {
      await p.setViewportSize({ width: w, height: h }); if (w !== 1366) await d.open(key); await big(p);
      assert.deepEqual(await row(p), { ids: ['treeName', 'seeDress', 'seeShape', 'seeBig'], tall: [36, 36, 36], flat: 1, end: true, tight: true, name: true, gauge: true }, w + ' 위 줄');
      assert.equal(await p.locator('#gaugeText').textContent(), small, w + ' 게이지는 보통 화면의 것 그대로다'); await clean51(d, w + ' 전체 보기의 위 줄', '#seeTop');
      // 디자인처럼 전체 보기의 게이지는 눌러도 아무것도 열리지 않는다
      await p.locator('#seeGauge').click({ force: true }); assert.deepEqual(await p.evaluate(() => [document.getElementById('seeGauge').disabled, !!document.querySelector('.dayList')?.getClientRects().length, document.getElementById('cheer').open]), [true, false, false], w + ' 게이지는 보이기만 한다');
    }
    await press51(p, '#seeBig'); await p.waitForFunction(() => !document.getElementById('treePage').classList.contains('bigStage')); await p.waitForTimeout(300);
    // 보통 화면의 게이지 → 날짜 목록 → 축하: 같은 날수
    await p.evaluate(() => { TreePage.tree.firstSavedAt = Date.now() - 90 * 864e5; }); await p.locator('#seeGauge').click(); assert.equal(await p.locator('#sidePanel h3').textContent(), '41일'); assert.equal(small, '41일');
    const thirty = p.locator('.dayTools button', { hasText: '30' }); assert.equal(await thirty.textContent(), '30 20일 만에'); await thirty.click(); await p.locator('#cheerSteps button').last().click(); assert.match(await p.locator('#cheerLine').textContent(), /\n20일 만에$/);
    // 남의 트리: [꾸미기]만 없고 나머지는 같다. [내 걸로 만들기]는 전체 보기에 없다(바꿔 본 뒤의 회전 카드는 treewide 시험이 본다)
    const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key }), o = await device(browser, server.origin, { width: 1366, reducedMotion: 'reduce', as: 'b' });
    await o.open(shareId); await big(o.p); const seen = await row(o.p); assert.deepEqual([seen.ids, seen.tall, seen.end, seen.gauge], [['treeName', 'seeShape', 'seeBig'], [36, 36], true, true], '남의 트리');
    await press51(o.p, '#seeShape'); await o.p.locator('#shapeMenu button', { hasText: '회전 카드' }).click(); await o.p.waitForFunction(() => document.getElementById('treePage').classList.contains('held')); assert.equal(await o.p.locator('#treeMine').isVisible(), false);
    // 벚꽃: 보통 화면에는 [순서]가 있고 전체 보기의 위 줄에는 없다. 단추에는 디자인의 옅은 테두리가 있다
    const pink = await d.save('위 줄 벚꽃', make(6, 'toppink'), 'blossom'); await p.setViewportSize({ width: 1366, height: 900 }); await d.open(pink, '#treeShape>*'); assert.equal(await p.locator('#seeOrder').isVisible(), true, '보통 화면의 [순서]');
    await press51(p, '#seeBig'); await p.waitForFunction(() => document.getElementById('treePage').classList.contains('bigStage')); await p.waitForTimeout(300); assert.deepEqual((await row(p)).ids, ['treeName', 'seeDress', 'seeShape', 'seeBig']);
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('#seeTop .line')].filter((e) => e.getClientRects().length).every((e) => !/, 0\)$/.test(getComputedStyle(e).borderTopColor))), true, '단추의 테두리');
    assert.deepEqual([...d.errors, ...o.errors], []); await d.ctx.close(); await o.ctx.close();
  });

  for (const [width, height] of [[390, 844], [844, 390]]) await t.test('폭 ' + width + ' 높이 ' + height + ': 길과 축하는 앞의 것 그대로다', async () => {
    const d = await device(browser, server.origin, { width, height }), { p } = d;
    const key = await d.save('휴대폰', make(6, 'phone6')); await d.open(key);
    assert.deepEqual(await p.evaluate(() => { Cheer.open(TreePage.tree); return [document.querySelectorAll('.roadPc').length, document.getElementById('cheer').open, document.getElementById('cheerFx').hidden, document.getElementById('cheerTip').hidden]; }), [0, false, true, true]);
    assert.equal(await p.evaluate(() => Cheer.days({ ...TreePage.tree, firstSavedAt: Date.now() - 4 * 864e5, moments: TreePage.tree.moments.map((m) => ({ ...m, at: Date.now() - 40 * 864e5 })) })), 5, '좁은 화면은 처음 저장한 날부터 오늘까지');
    await press51(p, '#seeBig'); await p.waitForTimeout(500);
    if(width===390){
      assert.equal(await p.locator('.roadName').count(),6,'세로 휴대폰에도 짧은 글이 있다');
      assert.equal(await p.locator('.roadPlus').count(),1,'기존 담기 길이 마지막에 있다');
      assert.ok(await p.locator('.roadSide svg').count()>=3,'길가 꽃과 나무');
      assert.equal(await p.locator('.roadGo').count(),0,'기존 걷기 경로는 그대로다');
    }else assert.equal(await p.locator('.roadPlus,.roadName,.roadGo,.roadSide').count(), 0, '눕힌 휴대폰은 앞의 것 그대로다');
    assert.deepEqual(d.errors, []); await d.ctx.close();
  });
});
