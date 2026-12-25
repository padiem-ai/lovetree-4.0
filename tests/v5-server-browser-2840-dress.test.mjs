// #3213(41-4) 폭 761px 이상의 [꾸미기]: 사진 크기 · 줄기 굵기 · 꽃 크기와 배경 여덟(확정 디자인 v7.12). 760px 이하에는 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, VIDEO, REQUIRE } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const make = (n, prefix) => Array.from({ length: n }, (_, i) => ({
  momentKey: prefix + '-moment-' + String(i + 1).padStart(4, '0'), id: VIDEO, start: 1 + i, hit: 2 + i, end: 9 + i, whole: false, out: false,
  note: '순간 ' + (i + 1), memo: '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1)
}));

async function device(browser, origin, { who = 'a', width = 1366, height = 900 } = {}) {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.theme', 'light'); localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.how.all', '1'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true } })); } catch { } });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(origin + '/auth/login?next=%2Fv5%2F' + (who === 'a' ? '' : '&as=subject-' + who), { waitUntil: 'load' });
  await p.waitForFunction((n) => typeof Store === 'object' && Store.nick === n, 'tester_' + who, { timeout: 20000 });
  const save = (name, skin, moments) => p.evaluate(async (v) => (await account.save(v)).key, { name, skin, moments });
  const open = async (key) => {
    await p.goto(origin + '/v51/tree?t=' + encodeURIComponent(key), { waitUntil: 'load' });
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && !!globalThis.Pal51 && !!document.getElementById('treeShape').firstElementChild, null, { timeout: 20000 });
    await p.evaluate(() => { const c = document.getElementById('cheer'); if (c.open) c.close(); });
  };
  const big = async () => { await p.locator('#seeBig').click(); await p.waitForFunction(() => document.getElementById('treePage').classList.contains('bigStage')); };
  return { ctx, p, errors, save, open, big };
}
const slide = (p, i, v) => p.evaluate(({ i, v }) => { const r = document.querySelectorAll('#dressBox input')[i]; r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); }, { i, v });

test('#3213 꾸미기: 내 트리의 전체 보기에서만 고르고, 트리에 남는다', { skip: REQUIRE ? false : skip, timeout: 200000 }, async (t) => {
  const server = await startV5Server({ root: SITE }); t.after(() => server.close());
  const browser = await launchBrowser(); t.after(() => browser.close());
  let blossom = '';

  await t.test('벚꽃 나무: 크기와 배경을 고르면 바로 바뀌고, 다시 열어도 그대로이며, 처음대로 돌아온다', async () => {
    const d = await device(browser, server.origin), { p } = d; blossom = await d.save('꾸밀 벚꽃', 'blossom', make(12, 'dressblossom')); await d.open(blossom);
    assert.equal(await p.locator('#seeDress').isVisible(), false, '작은 판에는 [꾸미기]가 없다');
    const bud = () => p.evaluate(() => document.querySelector('#treeShape .sc-bud').offsetWidth); await d.big(); await p.locator('#seeDress').click();
    assert.deepEqual(await p.evaluate(() => [[...document.querySelectorAll('#dressBox .dbRow span')].map((e) => e.textContent), document.querySelectorAll('#dressBox .dbBg').length, [...document.querySelectorAll('#dressBox input')].map((r) => r.min + '-' + r.max)]), [['사진 크기', '줄기 굵기', '꽃 크기'], 9, ['60-112', '40-220', '0-220']]);
    const tap = await p.evaluate(() => [...document.querySelectorAll('#dressBox button')].map((b) => { const r = b.getBoundingClientRect(), s = getComputedStyle(b, '::after'); return Math.round(Math.min(r.height - parseFloat(s.top) - parseFloat(s.bottom), r.width - parseFloat(s.left) - parseFloat(s.right))); }));
    assert.ok(tap.every((v) => v >= 44), '보이지 않는 누름 칸 44px: ' + tap);
    const w = await bud(); await slide(p, 0, 60); await p.waitForFunction((w) => document.querySelector('#treeShape .sc-bud').offsetWidth < w * .7, w);
    await p.locator('#dressBox [data-bg=spring]').click(); await p.waitForFunction(() => document.getElementById('treePage').classList.contains('bgLight') && /gradient/.test(document.getElementById('sceneSky').style.background));
    assert.equal(await p.locator('#dressBox [data-bg=spring]').getAttribute('aria-pressed'), 'true');
    await p.waitForTimeout(700); await d.open(blossom); assert.ok(await p.evaluate(() => TreePage.tree.looks?.dress?.blossom?.size === 60 && TreePage.tree.looks.dress.blossom.bg === 'spring'), '트리에 남았다');
    await d.big(); await p.waitForFunction((w) => { const b = document.querySelector('#treeShape .sc-bud'); return b && b.offsetWidth < w * .7 && document.getElementById('sceneSky').classList.contains('own'); }, w);
    await p.locator('#seeDress').click(); await p.locator('#dressBox .dbReset').click(); await p.waitForFunction((w) => document.querySelector('#treeShape .sc-bud').offsetWidth === w && !document.getElementById('sceneSky').classList.contains('own'), w);
    await slide(p, 0, 60); await p.locator('#dressBox [data-bg=night]').click(); await p.waitForTimeout(700);
    await p.locator('#seeBig').click(); await p.waitForFunction(() => !document.getElementById('treePage').classList.contains('bigStage')); assert.equal(await p.locator('#dressBox').isVisible(), false, '전체 보기를 닫으면 꾸미기도 닫힌다');
    assert.deepEqual(d.errors, []); await d.ctx.close();
  });

  await t.test('나무 · 꽃 나무 · 밤 덩굴 · 별밤 · 감정길: 저마다의 칸이 나오고 그림이 바뀐다. 보드에는 없다', async () => {
    const d = await device(browser, server.origin), { p } = d;
    for (const [skin, rows, cell] of [['love', ['사진 크기', '줄기 굵기'], '.node[data-pick]'], ['bloom', ['사진 크기', '줄기 굵기', '꽃 크기'], '.node[data-pick]'], ['vine', ['사진 크기', '덩굴 굵기'], '.node[data-pick]'], ['starry', ['사진 크기', '빛줄기 굵기', '별 크기'], '.sc-bud'], ['path', ['사진 크기'], '.roadOne']]) {
      await d.open(await d.save('꾸밀 ' + skin, skin, make(6, 'dress' + skin))); await d.big(); await p.locator('#seeDress').click();
      const width = () => p.evaluate((q) => { const h = document.getElementById('treeShape'), e = (h.lime?.el || h).querySelector(q); return e ? Math.round(e.getBoundingClientRect().width) : 0; }, cell);
      assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#dressBox .dbRow span')].map((e) => e.textContent)), rows, skin); const w = await width(); assert.ok(w > 0, skin);
      await slide(p, 0, 72); await p.locator('#dressBox [data-bg=dusk]').click(); await p.waitForTimeout(350); assert.ok(await width() < w * .85, skin + ' 사진이 작아진다: ' + w + ' → ' + await width());
      const bg = await p.evaluate(() => { const h = document.getElementById('treeShape'), c = h.lime?.el.querySelector('.canvas') || h.querySelector('.roadView') || document.getElementById('sceneSky'); return getComputedStyle(c).backgroundImage; }); assert.match(bg, /rgb\(74, 74, 146\)/, skin + ' 배경');
      await p.waitForTimeout(500);
    }
    await d.open(await d.save('보드', 'board', make(4, 'dressboard'))); await d.big(); assert.equal(await p.locator('#seeDress').isVisible(), false, '보드에는 [꾸미기]가 없다');
    assert.deepEqual(d.errors, []); await d.ctx.close();
  });

  await t.test('남의 트리에는 [꾸미기]가 없고, 주인이 꾸민 그대로 보인다', async () => {
    const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: blossom });
    const d = await device(browser, server.origin, { who: 'b' }), { p } = d; await d.open(shareId); await d.big();
    await p.waitForFunction(() => document.getElementById('sceneSky').classList.contains('own')); assert.equal(await p.locator('#seeDress').isVisible(), false);
    assert.deepEqual(d.errors, []); await d.ctx.close();
  });

  await t.test('폭 390 에는 [꾸미기]가 없고, 꾸민 트리도 앞의 그림 그대로다', async () => {
    const d = await device(browser, server.origin, { width: 390, height: 844 }), { p } = d; await d.open(blossom); await d.big(); await p.waitForTimeout(300);
    assert.deepEqual(await p.evaluate(() => [!!document.getElementById('seeDress'), typeof globalThis.Dress, document.getElementById('sceneSky').style.background]), [false, 'undefined', '']);
    assert.deepEqual(d.errors, []); await d.ctx.close();
  });
});
