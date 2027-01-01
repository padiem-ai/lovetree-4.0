// #3376 눌렀을 때 11판과 다른 일이 되던 네 곳: 러브트리 친구의 화면 · 바꿔 본 남의 트리에서 나갈 때 묻기 · 마지막에 본 순간 · 설정의 나라.
import test from 'node:test';
import assert from 'node:assert/strict';
import { until, opts, start, POCKET_MOMENTS } from './helpers/v51-pocket.mjs';
import { device } from './helpers/v5-server-2840.mjs';
import { listData, mockLists } from './helpers/v51-lists.mjs';
import { setAt } from './helpers/v51-mine.mjs';

const at = (p) => p.evaluate(() => location.pathname.replace('/v51', '') + location.search);
const opened = (p) => until(p, () => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up') && !!document.getElementById('treeShape').firstElementChild);
const goTree = async (p, path, opt) => { await p.evaluate(([path, opt]) => LT.go(path, opt), [path, opt]); await until(p, (path) => TreePage.src === path, path); await opened(p); };
const save = (p, ms, skin = 'index') => p.evaluate(async ([ms, skin]) => (await account.save({ name: '누름 트리', skin, moments: ms })).key, [ms, skin]);
const SIZES = [1366, 390];
// 넓은 화면의 순서 띠: Alt 를 누른 채 누르면 앞의 것과 자리를 바꾼다
const altShot = async (p) => { await p.evaluate(() => { if (!document.querySelector('.shot[data-i="1"]')) document.getElementById('seeOrder').click(); }); await until(p, () => !!document.querySelector('.shot[data-i="1"]')); await p.evaluate(() => document.querySelector('.shot[data-i="1"]').dispatchEvent(new MouseEvent('click', { bubbles: true, altKey: true }))); };

test('#3376 러브트리 친구: 이름을 누르면 첫 트리가 아니라 그 친구의 화면이 열리고, 트리와 순간이 모여 있다. 팔로우와 신고는 없다', opts(150000), async (t) => {
  const { server, browser } = await start(t);
  for (const width of SIZES) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, writes = []; await mockLists(dev.ctx, listData({ trees: 6 }));
    p.on('request', (r) => { if (r.method() !== 'GET') writes.push(new URL(r.url()).pathname); });
    await dev.go('/v51/lovees'); await p.locator('#lvBody .lvOne').first().waitFor({ timeout: 20000 });
    await p.locator('#lvWords').fill('모니의 라디오'); await p.locator('#lvBody .lvOne .crewOn').waitFor(); await p.locator('#lvBody .lvOne .lvName').click();
    await p.locator('#loveePage .lvTop h1').waitFor();
    assert.equal(decodeURIComponent(await at(p)), '/lovee?n=모니의 라디오');
    const seen = await p.evaluate(() => { const q = (s) => document.querySelectorAll('#loveePage ' + s), i = q('.lvTop>.avatar')[0]; return { name: q('h1')[0].textContent, say: q('.lvId p')[0].textContent, face: /lemon/.test(i.style.backgroundImage), banner: q('.lvBanner img').length, tabs: [...q('.lvTabs button')].map((b) => b.textContent + b.getAttribute('aria-pressed')), none: q('.loFollow,.sfDots').length, cards: q('.lvBody .vCard').length, wide: document.documentElement.scrollWidth > innerWidth }; });
    const { cards, ...rest } = seen;
    assert.deepEqual(rest, { name: '모니의 라디오', say: '러브트리 친구 · 트리 320', face: true, banner: 1, tabs: ['트리true', '순간false'], none: 0, wide: false }, String(width)); assert.ok(cards >= 40 && cards < 320, '처음에는 앞의 것만 ' + cards);
    // 끝까지 내리면 모두 나온다
    await until(p, () => { const e = document.querySelector('#loveePage .lvBody>:last-child'); e.scrollIntoView(); return document.querySelectorAll('#loveePage .lvBody .vCard').length === 320; });
    // 순간: 마흔 개까지. 누르면 그 순간부터 이 친구의 것을 이어 본다
    await p.locator('#loveePage .lvTabs button').nth(1).click(); await until(p, () => document.querySelectorAll('#loveePage .lvBody .mCard').length === 40);
    await p.locator('#loveePage .lvBody .mCard').nth(1).click(); await until(p, () => location.pathname === '/v51/reel' && !document.getElementById('reel').hidden);
    await p.goBack(); await p.locator('#loveePage .lvTop h1').waitFor();
    await p.locator('#loveePage .lvTabs button').first().click(); await p.locator('#loveePage .lvBody .vCard').first().click(); await until(p, () => /[?]g=s\d{4,}/.test(location.search)); await opened(p);
    // 없는 이름은 없는 러비다
    await dev.go('/v51/lovee?n=' + encodeURIComponent('없는친구')); await p.locator('#loveePage .loAlone').waitFor(); await until(p, () => document.querySelector('#loveePage .loAlone')?.textContent === T('loNone'));
    assert.deepEqual([writes.filter((x) => !/tap|play-counts/.test(x)), dev.errors], [[], []]); await dev.ctx.close();
  }
});

test('#3376 남의 트리를 바꿔 본 뒤 나가려 하면 한 번 묻는다: 메뉴 · 화면의 뒤로 · 뒤로 가기. 바꾼 것이 없거나 되돌려 놓았으면 묻지 않고, [내 트리로 담기]는 바꾼 그대로 담는다', opts(240000), async (t) => {
  const { server, browser } = await start(t), owner = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  await owner.go('/v51/'); const SRCS = {};
  for (const width of SIZES) { const key = await save(owner.p, POCKET_MOMENTS(5, { k: 'press' }), width > 760 ? 'index' : 'love'); SRCS[width] = '/tree?t=' + (await server.publish({ subjectId: 'subject-b', treeId: key })).shareId; } await owner.ctx.close();
  for (const width of SIZES) {
    const SRC = SRCS[width], dev = await device(browser, server.origin, { width }), { p } = dev, asked = () => p.locator('#keepAsk[open]').count(), order = () => p.evaluate(() => TreePage.tree.moments.map((m) => m.note));
    // 차례 바꾸기: 넓은 화면은 순서 띠에서 Alt 를 누른 채, 휴대폰은 [순서 바꾸기] 창에서
    const swap = async () => {
      const was = (await order()).join();
      if (width > 760) await altShot(p);
      else {      // 나무의 첫 카드를 둘째 카드 위로 끌어 놓는다
        const spots = () => p.evaluate(() => { const l = [...document.getElementById('treeShape').lime.el.querySelectorAll('.node[data-pick]')].slice(0, 2); return l.map((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); });
        await until(p, () => document.getElementById('treeShape').lime?.el.querySelectorAll('.node[data-pick]').length > 1); let l = '', now = JSON.stringify(await spots()); while (l !== now) { l = now; await p.waitForTimeout(200); now = JSON.stringify(await spots()); }
        const [x, y] = JSON.parse(now); await p.mouse.move(...x); await p.mouse.down(); await p.mouse.move((x[0] + y[0]) / 2, (x[1] + y[1]) / 2, { steps: 6 }); await p.mouse.move(...y, { steps: 6 }); await p.waitForTimeout(100); await p.mouse.move(y[0] + 1, y[1] + 1); await p.mouse.up();
      }
      await until(p, (was) => TreePage.tree.moments.map((m) => m.note).join() !== was, was);
    };
    await dev.go('/v51/play'); await until(p, () => typeof TreePage === 'object' && document.documentElement.classList.contains('up'));
    // 바꾼 것이 없으면 묻지 않는다
    await goTree(p, SRC); await p.goBack(); await until(p, () => location.pathname === '/v51/play'); assert.equal(await asked(), 0, width + ': 바꾼 것이 없으면 묻지 않는다');
    // 바꿨다가 되돌려 놓아도 묻지 않는다
    await goTree(p, SRC); const first = await order(); await swap(); await swap(); assert.deepEqual(await order(), first); await p.goBack(); await until(p, () => location.pathname === '/v51/play'); assert.equal(await asked(), 0, width + ': 되돌려 놓으면 묻지 않는다');
    // 뒤로 가기
    await goTree(p, SRC); await swap(); const mine = await order(); await p.goBack(); await p.locator('#keepAsk[open]').waitFor();
    assert.deepEqual(await p.locator('#keepAsk').evaluate((d) => [...d.children].map((e) => e.textContent)), ['이대로 나갈까요?', '내가 바꾼 것이 아직 안 담겼어요. 나가면 사라져요.', '내 트리로 담기', '안 담고 나가기']);
    assert.ok(await p.locator('#keepAsk').evaluate((d) => [...d.querySelectorAll('button')].every((b) => b.getBoundingClientRect().height >= 44)), '누름 칸 44px');
    assert.equal(await at(p), SRC, '묻는 동안은 보던 트리의 주소다');
    // 창만 닫으면 트리에 그대로 있고 바꾼 것도 남아 있다
    await p.keyboard.press('Escape'); await until(p, () => !document.querySelector('#keepAsk[open]')); assert.deepEqual([await at(p), await order(), await p.evaluate(() => document.getElementById('treePage').hidden)], [SRC, mine, false]);
    // 화면의 뒤로 단추 → 안 담고 나가기
    await p.evaluate(() => document.getElementById('treeBack').click()); await p.locator('#keepAsk[open]').waitFor(); await p.locator('#keepNo').click(); await until(p, () => location.pathname === '/v51/play' && document.getElementById('treePage').hidden); assert.equal(await asked(), 0);
    // 다른 메뉴로 갈 때
    await goTree(p, SRC); assert.deepEqual(await order(), first, '담지 않은 것은 사라진다'); await swap(); await p.evaluate(() => LT.go('/trees')); await p.locator('#keepAsk[open]').waitFor(); assert.equal(await at(p), SRC); await p.locator('#keepNo').click(); await until(p, () => location.pathname === '/v51/trees');
    await p.goBack(); await until(p, (src) => TreePage.src === src, SRC); await opened(p); assert.equal(await asked(), 0, '되돌아올 때 빈 칸에 걸리지 않는다');
    // 에이전트는 쪽을 통째로 옮긴다
    await swap(); await p.evaluate(() => document.querySelector('[data-do=agent]').click()); await p.locator('#keepAsk[open]').waitFor(); assert.equal(await at(p), SRC);
    // 내 트리로 담기: 차례와 꾸밈이 바꾼 그대로다. 원래 트리는 그대로다
    const before = await p.evaluate(() => Store.trees.length); await p.locator('#keepYes').click(); await p.locator('#plantActs .yes').click(); await until(p, () => location.pathname === '/v51/space');
    const got = await p.evaluate(async () => ({ n: Store.trees.length, all: await Promise.all(Store.trees.map(async (t) => (await account.tree(t.key)).moments.map((m) => m.note))) }));
    assert.equal(got.n, before + 1, '한 그루만 담긴다'); assert.ok(got.all.some((l) => l.join() === mine.join()), width + ': 바꾼 차례 그대로 담긴다 ' + JSON.stringify(got.all)); assert.equal(await asked(), 0);
    await goTree(p, SRC); assert.deepEqual(await order(), first, '원래 트리는 그대로다');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
  // 손님에게는 묻지 않는다
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 } }), g = await ctx.newPage(); await g.goto(server.origin + '/v51/play'); await until(g, () => typeof TreePage === 'object' && document.documentElement.classList.contains('up'));
  await goTree(g, SRCS[1366]); await altShot(g); await until(g, () => TreePage.tried); await g.goBack(); await until(g, () => location.pathname === '/v51/play'); assert.equal(await g.locator('#keepAsk[open]').count(), 0); await ctx.close();
});

test('#3376 남의 트리에서 바꾼 구간과 꾸밈도 [내 걸로 만들기]로 그대로 담긴다', opts(120000), async (t) => {
  const { server, browser } = await start(t), owner = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  await owner.go('/v51/'); const key = await save(owner.p, POCKET_MOMENTS(5, { k: 'press' }), 'love'); const { shareId } = await server.publish({ subjectId: 'subject-b', treeId: key }); await owner.ctx.close();
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await dev.go('/v51/tree?t=' + shareId); await opened(p);
  await until(p, () => !!document.getElementById('treeShape').lime?.el.querySelector('[data-type="2"]')); await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('[data-type="2"]').click()); await until(p, () => TreePage.tree.looks?.variety === 2);
  // 구간의 끝을 한 칸 당긴다
  await p.evaluate(() => TreePage.play(TreePage.tree.moments[0].momentKey)); await until(p, () => TreePage.playing && !!document.querySelector('#segTrack .grab.end')?.getClientRects().length);
  const end = await p.evaluate(() => TreePage.now.end), knob = p.locator('#segTrack .grab.end'); await knob.focus(); await p.keyboard.press('ArrowLeft'); await until(p, (end) => TreePage.now.end < end, end); const cut = await p.evaluate(() => TreePage.now.end);
  await p.evaluate(() => LT.take(TreePage.tree)); await p.locator('#plantActs .yes').click(); await until(p, () => location.pathname === '/v51/space');
  assert.deepEqual(await p.evaluate(async () => { const t = await account.tree(Store.trees[0].key); return [Store.trees.length, t.looks?.variety, t.moments[0].end, t.moments[1].end]; }), [1, 2, cut, 50]);
  assert.deepEqual(dev.errors, []);
});

test('#3376 내 트리는 마지막에 본 순간부터 열린다: 순간 주소가 먼저이고, 없어지거나 막힌 순간은 건너뛰며, 로그아웃하면 이 기기에 남지 않는다', opts(180000), async (t) => {
  const { server, browser } = await start(t);
  for (const width of SIZES) {
    const dev = await device(browser, server.origin, { width, as: width === 390 ? 'subject-b' : 'subject-a' }), { p } = dev, who = width === 390 ? 'subject-b' : 'subject-a', ms = POCKET_MOMENTS(5, { k: 'stay' + width }), id = (i) => ms[i].momentKey;
    await dev.go('/v51/'); await until(p, () => document.documentElement.classList.contains('up')); const key = await save(p, ms), path = '/tree?t=' + key, kept = async () => (await server.extrasService.readOwn({ subjectId: who, treeId: key }))?.stayMomentKey || '';
    const wait = async (want) => { for (let i = 0; i < 80 && await kept() !== want; i += 1) await p.waitForTimeout(100); assert.equal(await kept(), want, width + ': 회원의 자리에 남는다'); };
    await dev.go('/v51' + path); await opened(p); assert.equal(await p.evaluate(() => TreePage.at), 0, '처음 여는 트리는 첫 순간부터');
    await p.evaluate((k) => TreePage.show(k), id(3)); await wait(id(3));
    // 다른 화면에 다녀와도, 새로 열어도 거기부터다
    await p.evaluate(() => LT.go('/space')); await until(p, () => document.getElementById('treePage').hidden); await goTree(p, path); assert.equal(await p.evaluate(() => TreePage.at), 3);
    // 0.9초가 되기 전에 나가도 남는다
    await p.evaluate((k) => { TreePage.show(k); LT.go('/space'); }, id(2)); await wait(id(2)); await dev.go('/v51' + path); await opened(p); assert.equal(await p.evaluate(() => TreePage.at), 2); assert.equal(await p.evaluate(() => TreePage.playing), false, '열기만 하고 틀지 않는다');
    // 순간 주소로 들어오면 그 순간이 먼저다
    await dev.go('/v51' + path + '&m=' + id(1)); await opened(p); assert.equal(await p.evaluate(() => TreePage.at), 1);
    await p.evaluate((k) => TreePage.show(k), id(4)); await wait(id(4));
    // 막힌 순간이면 다음에 볼 수 있는 순간부터, 없어진 순간이면 첫 순간부터
    await p.evaluate(async ([key, k]) => { await account.saveTreeExtras(key, { moments: { [k]: { out: true } } }); }, [key, id(4)]);
    await dev.go('/v51' + path); await opened(p); assert.equal(await p.evaluate(() => TreePage.at), 0, '막힌 순간은 건너뛴다');
    await p.evaluate((k) => TreePage.show(k), id(3)); await wait(id(3)); await p.evaluate(async ([key, k]) => { await account.remove(key, k); }, [key, id(3)]);
    await dev.go('/v51' + path); await opened(p); assert.deepEqual(await p.evaluate(() => [TreePage.at, TreePage.tree.moments.length]), [0, 4], '없어진 순간이면 첫 순간부터');
    // 로그아웃: 보던 것을 넘긴 바로 뒤에 나가도 앞사람의 기록이 이 기기에 남지 않는다
    await dev.go('/v51' + path); await opened(p); await p.evaluate((k) => TreePage.show(k), id(2)); await p.evaluate(() => Store.leave()); await p.waitForTimeout(1500);
    assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).filter((k) => /^lt5\.extra/.test(k) || /stay-?\d|stayMoment/.test(localStorage.getItem(k)))), [], width + ': 남은 기록이 없다');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 설정 [나라]: 그 자리에서 고르고, 고른 나라의 트리와 순간이 목록의 앞으로 온다. 모든 나라로 돌리면 원래 차례다', opts(150000), async (t) => {
  const { server, browser } = await start(t);
  for (const width of SIZES) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, state = await mockLists(dev.ctx, listData({ trees: 12 })), JP = state.data.filter((x) => x.land === 'JP').map((x) => x.key); assert.equal(JP.length, 1);
    await dev.go('/v51/trees'); await until(p, () => document.querySelectorAll('#trBody>.cover').length > 3); assert.notEqual(await p.evaluate(() => Browse.list[0].key), JP[0]);
    await setAt(p, 'land'); const s = p.locator('#mine .mnLand select'); await until(p, () => document.querySelector('#mine .mnLand select')?.disabled === false);
    assert.deepEqual(await p.evaluate(() => { const c = document.querySelector('#mine .mnLand'), s = c.querySelector('select'); return [c.querySelector('span').textContent, s.options[0].textContent, s.value, s.options.length > 200, s.getBoundingClientRect().height >= 44, s.getBoundingClientRect().left > c.querySelector('span').getBoundingClientRect().right, document.getElementById('me').open]; }), ['이 나라의 순간과 트리를 먼저 보여 줘요', '모든 나라', '', true, true, true, false]);
    await s.selectOption('jp'); await until(p, () => document.body.innerText.includes('바꿨어요. 다음부터 먼저 나와요')); assert.equal((await server.workspace('subject-a'))?.doc?.prefs?.country, 'jp');
    await until(p, (k) => Browse.list[0]?.key === k, JP[0]);
    await p.keyboard.press('Escape'); await until(p, () => !document.querySelector('#mine[open]')); await until(p, (k) => document.querySelector('#trBody>.cover')?.dataset.k === k, JP[0]);
    await dev.go('/v51/moments'); await until(p, () => Moments.list.length > 3); assert.ok((await p.evaluate(() => Moments.list.filter((x) => !x.t.shelf).slice(0, 1).map((x) => x.t.key)))[0] === JP[0], width + ': 순간도 먼저');
    await setAt(p, 'land'); await until(p, () => document.querySelector('#mine .mnLand select')?.value === 'jp'); await p.locator('#mine .mnLand select').selectOption(''); await until(p, () => Moments.list.length > 3 && !Moments.list.some((x) => x.t.land)); assert.equal((await server.workspace('subject-a'))?.doc?.prefs?.country || '', '');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});
