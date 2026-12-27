// #3213 44 가위 편집(public/v51/cut51.js): 순간의 시작 · 끝 · 쿵 · 한마디 · 영상을 고쳐 저장하고 되돌린다. 유튜브는 대역이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, VIDEO, device, serverTrees } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { open51, press51 } from './helpers/v5-server-2840-tree.mjs';

const opts = { skip: REQUIRE ? false : skip, timeout: 240000 };
const start = async (t, more = {}) => {
  const server = await startV5Server({ root: SITE, people: [], ...more }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const OTHER = 'abcdefghijk', base = { hit: 0, whole: false, out: false, shape: '하트', vertical: false };
const TREE = [
  { ...base, momentKey: 'cut-moment-00001', id: VIDEO, start: 1, hit: 2, end: 9, note: '첫 한마디', memo: '나만 보는 메모', videoTitle: '첫 영상' },
  { ...base, momentKey: 'cut-moment-00002', id: VIDEO, start: 12, hit: 14, end: 20, note: '', memo: '', videoTitle: '둘째 영상' },
  { ...base, momentKey: 'cut-moment-00003', id: VIDEO, start: 0, hit: 0, end: 0, whole: true, note: '통째로', memo: '', videoTitle: '셋째 영상' }
];
const plant = (dev) => dev.p.evaluate(async (moments) => (await account.save({ name: '가위 트리', skin: 'mind', moments })).key, TREE);
const cut = (p, sel) => p.locator('#cutEdit .cutHost').locator(sel);
const ready = (p) => p.waitForFunction(() => { const s = document.querySelector('#cutEdit .cutHost')?.shadowRoot; return !!s?.querySelector('.cph iframe') && getComputedStyle(s.querySelector('.root')).visibility === 'visible'; }, null, { timeout: 15000 });
const type = async (p, n, value, key = 'Enter') => { await cut(p, '.tb .tv').nth(n).click(); await cut(p, '.tin').fill(value); await cut(p, '.tin').press(key); };
const times = (p) => cut(p, '.tb .tv').allInnerTexts();
const saved = (p) => cut(p, '.mark.ok').waitFor({ timeout: 10000 });
const doc = async (server) => (await serverTrees(server)).find((t) => t.title === '가위 트리').moments.map((m) => [m.startSeconds, m.endSeconds, m.note, m.url.slice(-11)]);
const spans = (p, key) => p.evaluate(async (key) => { const x = await ServerApi.readTreeExtras({ treeId: key }); return ['cut-moment-00001', 'cut-moment-00002', 'cut-moment-00003'].map((k) => { const m = x.moments[k]; return [m.start, m.hit, m.end, m.whole, m.memo || '', m.shape]; }); }, key);

test('#3213 44 가위 편집: 구간과 한마디를 고쳐 저장하고, 되돌리면 메모와 느낌까지 그대로다', opts, async (t) => {
  const { server, browser } = await start(t);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await plant(dev); await open51(dev, key);
  const was = await doc(server), wasSpans = await spans(p, key);
  assert.equal(await p.evaluate(() => Cut51.scissors()), true); await ready(p);
  assert.equal(await cut(p, '.sb').count(), 3); assert.deepEqual(await times(p), ['0:01', '0:09']);
  assert.match(await cut(p, '.memoSay').innerText(), /내 메모 나만 보는 메모/);
  assert.equal(await cut(p, '.save').isDisabled(), true, '고친 것이 없으면 저장할 수 없다');
  // 틀린 값과 Esc 는 받지 않는다
  await type(p, 0, '30'); assert.deepEqual(await times(p), ['0:01', '0:09']);
  await type(p, 0, '3', 'Escape'); assert.deepEqual(await times(p), ['0:01', '0:09']); assert.equal(await p.evaluate(() => Cut51.on), true);
  // 한 번에 셋을 고친다: 첫 순간 구간(쿵이 밖으로 나가 다시 정해진다) · 둘째 한마디 · 통째로 담은 셋째의 구간
  await type(p, 0, '3.5'); await cut(p, '.sb').nth(1).click(); await cut(p, '.ctl .inp').fill('  둘째 한마디 ');
  await cut(p, '.sb').nth(2).click(); await type(p, 1, '0:04.5');
  // 저장하는 사이에 창 크기 알림(resize)이 와도, 저장이 끝나면 [저장]은 꺼져 있다(창을 연 지 0.9초 되는 때와 겹치면 켜진 채 남던 것)
  await cut(p, '.save').evaluate((b) => b.addEventListener('click', () => window.dispatchEvent(new Event('resize')), { once: true }));
  await cut(p, '.save').click(); await saved(p);
  assert.deepEqual(await doc(server), [[3, 9, '첫 한마디', VIDEO], [12, 20, '둘째 한마디', VIDEO], [0, 5, '통째로', VIDEO]]);
  assert.deepEqual(await spans(p, key), [[3.5, 6.3, 9, false, '나만 보는 메모', '하트'], [12, 14, 20, false, '', '하트'], [0, 0, 4.5, false, '', '하트']]);
  assert.equal(await cut(p, '.save').isDisabled(), true);
  // 되돌리기: 창도 서버도 처음으로
  await p.locator('#toast button').click(); await p.waitForFunction(() => /되돌렸어요/.test(document.getElementById('toast').textContent), null, { timeout: 10000 });
  assert.deepEqual(await doc(server), was); assert.deepEqual(await spans(p, key), wasSpans);
  await cut(p, '.sb').nth(0).click(); assert.deepEqual(await times(p), ['0:01', '0:09']);
  // 고친 채 닫으면 한 번 더 묻고, 두 번째에 저장하지 않고 닫는다
  await type(p, 1, '8'); await cut(p, '.xb').click(); assert.equal(await p.evaluate(() => Cut51.on), true);
  await cut(p, '.xb').click(); assert.equal(await p.evaluate(() => document.getElementById('cutEdit').open), false);
  assert.deepEqual(await doc(server), was); assert.deepEqual(dev.errors, []);
});

test('#3213 44 가위 편집: 영상을 바꿔도 순간의 번호와 메모가 남고, 저장이 막히면 저장했다고 하지 않는다', opts, async (t) => {
  let block = false;
  const { server, browser } = await start(t, { fail: (path, method) => (block && path === '/api/workspace' && method === 'PATCH' ? 500 : 0) });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await p.route(/youtube\.com\/oembed/, (r) => (r.request().url().includes(OTHER) ? r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ title: '<b>다른</b> 영상', author_name: '채널', width: 200, height: 113 }) }) : r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' })));
  const key = await plant(dev); await open51(dev, key); await p.evaluate(() => Cut51.scissors()); await ready(p);
  await cut(p, '.urlrow .inp').fill('https://youtu.be/zzzzzzzzzzz'); await cut(p, '.cside .mark.no').waitFor();
  await cut(p, '.urlrow .inp').fill('https://www.youtube.com/watch?v=' + OTHER); const card = cut(p, '.cd', { hasText: '다른' }).filter({ hasText: '＋' }); await card.waitFor();
  assert.match(await card.innerText(), /<b>다른<\/b> 영상/, '받은 제목은 글로만 보인다');
  await card.click(); assert.deepEqual(await times(p), ['0:05', '0:11']);
  block = true; await cut(p, '.save').click(); await cut(p, '.saverow .mark.no').waitFor(); assert.equal(await cut(p, '.save').isDisabled(), false);
  assert.equal((await doc(server))[0][3], VIDEO);
  block = false; await cut(p, '.save').click(); await saved(p);
  const m = (await serverTrees(server)).find((x) => x.title === '가위 트리').moments[0];
  assert.deepEqual([m.id, m.url, m.title, m.note, m.startSeconds, m.endSeconds], ['cut-moment-00001', 'https://www.youtube.com/watch?v=' + OTHER, '<b>다른</b> 영상', '첫 한마디', 5, 11]);
  assert.equal((await spans(p, key))[0][4], '나만 보는 메모');
  await p.locator('#toast button').click(); await p.waitForFunction(() => /되돌렸어요/.test(document.getElementById('toast').textContent), null, { timeout: 10000 });
  assert.deepEqual((await doc(server))[0], [1, 9, '첫 한마디', VIDEO]);
  // 저장하고 곧바로 닫아도 되돌릴 수 있다
  await type(p, 0, '2'); await cut(p, '.save').click(); await saved(p); await cut(p, '.xb').click(); assert.equal((await doc(server))[0][0], 2);
  await p.locator('#toast button').click(); await p.waitForFunction(() => /되돌렸어요/.test(document.getElementById('toast').textContent), null, { timeout: 10000 }); assert.equal((await doc(server))[0][0], 1);
  assert.deepEqual(dev.errors, []);
});

test('#3213 44 가위 편집: 남의 트리와 손님에게는 열리지 않는다', opts, async (t) => {
  const { server, browser } = await start(t);
  const mine = await device(browser, server.origin, { width: 1366 }), key = await plant(mine), { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  const dev = await device(browser, server.origin, { width: 1366, as: 'subject-b' }); await open51(dev, shareId);
  const writes = []; dev.p.on('request', (r) => { if (!['GET', 'HEAD'].includes(r.method())) writes.push(r.url()); });
  assert.deepEqual(await dev.p.evaluate(async () => [Cut51.can(TreePage.tree), await Cut51.scissors(), !!document.querySelector('#cutEdit[open]')]), [false, false, false]);
  assert.deepEqual(writes, []); assert.deepEqual(dev.errors, []);
});

test('#3213 44 가위 편집: 390 과 1366 에서 누름 칸 44px, 재생기 하나 · 200px 이상 · 그 위에 아무것도 없음', opts, async (t) => {
  const { server, browser } = await start(t);
  for (const width of [390, 1366]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev, key = await plant(dev);
    await open51(dev, key); await p.evaluate(() => Cut51.scissors()); await ready(p); await p.waitForTimeout(1000);
    const bad = await p.evaluate(() => {
      const s = document.querySelector('#cutEdit .cutHost').shadowRoot, out = [], film = s.querySelector('.cph iframe').getBoundingClientRect();
      if (s.querySelectorAll('iframe').length !== 1) out.push('재생기 수');
      if (film.width < 200 || film.height < 200) out.push('재생기 ' + film.width + 'x' + film.height);
      for (const [x, y] of [[0.05, 0.05], [0.5, 0.5], [0.95, 0.95]]) if (s.elementFromPoint(film.left + film.width * x, film.top + film.height * y)?.tagName !== 'IFRAME') out.push('덮임 ' + x);
      for (const b of s.querySelectorAll('button:not(:disabled),input')) {
        if (!b.getClientRects().length) continue; b.scrollIntoView({ block: 'center' });
        const r = b.getBoundingClientRect(), hit = (x, y) => { const e = s.elementFromPoint(x, y); return !!e && (e === b || b.contains(e)); }, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        let w = 1, h = 1; for (let i = 1; i < 45 && hit(cx - i, cy); i++) w++; for (let i = 1; i < 45 && hit(cx + i, cy); i++) w++; for (let i = 1; i < 45 && hit(cx, cy - i); i++) h++; for (let i = 1; i < 45 && hit(cx, cy + i); i++) h++;
        if (w < 43 || h < 43) out.push((b.className || b.tagName) + ' ' + w + 'x' + h);
      }
      const box = s.querySelector('.cut'); if (box.scrollWidth > box.clientWidth + 1) out.push('가로 넘침');
      if (/undefined|\bnull\b|NaN|ct_/.test(s.querySelector('.root').innerText)) out.push('글');
      return [...new Set(out)];
    });
    assert.deepEqual(bad, [], String(width)); assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#44 담기에서 자판으로 구간을 열 때만 시작 손잡이에 초점이 간다', opts, async (t) => {
  const { server, browser } = await start(t);
  const results = [];
  for (const [width, use] of [[1366, 'Enter'], [390, 'Space'], [1366, 'click'], [390, 'tap']]) {
    const dev = await device(browser, server.origin, { width });
    const { p } = dev;
    const { save51 } = await import('./helpers/v5-server-2840-tree.mjs');
    await open51(dev, await save51(dev, 'love', 3, '구간 ' + use));
    await press51(p, '#seeAdd');
    await p.locator('#address').fill('https://youtu.be/' + OTHER);
    const tap = p.locator('#tap:enabled');
    await tap.waitFor({ state: 'visible', timeout: 15000 });
    if (use === 'click') await tap.click();
    else if (use === 'tap') await tap.tap();
    else await tap.press(use);
    const handle = p.locator('#startHandle[role=slider]');
    await handle.waitFor({ state: 'visible' });
    results.push(await handle.evaluate((el) => el === document.activeElement));
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
  assert.deepEqual(results, [true, true, false, false]);
});
