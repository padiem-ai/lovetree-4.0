// #791 #3213 러브트리 5.1 의 틱톡: 확정 디자인(v7.12)처럼 누르기 전에는 그림과 ▶ 만 있고 틱톡에 아무것도 보내지 않는다. 이어 보기로 넘어와도 같다.
// 누르면 정한 초부터 정한 초까지 틀고, 막히면 그 자리에서 알린다. 재생기는 언제나 하나다. 가짜 재생기만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, fGuest, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { TT, ttUrl, installTikTokFake } from './helpers/tiktok-fake-791.mjs';
import { tapPlay } from './helpers/v5-server-2840-tree.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const SKIP = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const stamp = '2026-12-01T00:00:00.000Z';
const row = (id, url, more = {}) => ({ id, parentId: null, title: '영상 ' + id, note: '한마디 ' + id, emotion: '설렘', date: '2026-12-01', url, links: [], createdAt: stamp, relation: '', ...more });
const tik = (id, n, start = 10, end = 13, more = {}) => row(id, ttUrl(TT(n)), { platform: 'tiktok', videoId: TT(n), ...(end ? { startSeconds: start, endSeconds: end } : {}), mediaMetadata: { title: '틱톡 ' + n, thumbnail: 'https://p16-sign.tiktokcdn-us.com/' + n + '.jpg' }, ...more });
const tube = (id, start = 5, end = 25) => row(id, 'https://www.youtube.com/watch?v=' + VIDEO, { startSeconds: start, endSeconds: end });
const chain = (rows) => rows.map((m, i) => ({ ...m, parentId: i ? rows[i - 1].id : null }));
const treeOf = (id, rows) => ({ id, subject: '틱톡', title: '틱톡 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: stamp, updatedAt: stamp, moments: chain(rows) });
async function open(t, trees) {
  const server = await startV5Server({ root: SITE }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  const put = await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-a', doc: { version: 1, prefs: {}, trees }, expectedRevision: 0, clientKey: 'tik-seed', requestHash: 'tik-seed' });
  assert.equal(put.status, 'saved');
  return { server, browser };
}
const dev = async (browser, server, width = 1366) => { const d = await device(browser, server.origin, { width }); d.asked = await installTikTokFake(d.ctx, PNG); return d; };
const up = async (d, path) => { await d.go(path); await d.p.waitForFunction(() => document.documentElement.classList.contains('up') && (!/\/(tree|result)$/.test(location.pathname) || !!TreePage.tree), null, { timeout: 20000 }); };
const until = (p, fn, arg = null, timeout = 12000) => p.waitForFunction(fn, arg, { timeout });
// 그림자 안까지 살아 있는 재생기를 센다
const live = (p) => p.evaluate(() => { const o = []; (function w(r) { for (const e of r.querySelectorAll('*')) { if (e.tagName === 'IFRAME') o.push(/tiktok\.com\/player/.test(e.src) ? 't' : 'y'); if (e.shadowRoot) w(e.shadowRoot); } })(document); return o.join(''); });

// 막 연 트리는 그림만 있다: 그림을 누르고, 나온 ▶ 를 누른다
const press = async (p) => { const go = p.locator('.ttGo:visible'); if (!await go.count() && await p.locator('#seeStill').isVisible()) await p.locator('#seeStill').click(); await go.click(); };
const gate = (p) => p.evaluate(() => { let g = null; (function w(r) { for (const e of r.querySelectorAll('*')) { if (e.classList?.contains('ttBox') && e.querySelector('.ttGo')) g = e; if (e.shadowRoot) w(e.shadowRoot); } })(document); return g && g.innerText.replace(/\s+/g, ' ').trim(); });

// 재생 시각을 기다리는 일이 대부분인 둘은 나란히 돌린다(서버와 브라우저는 따로다).
test('#791 트리 화면에서 틀기', { ...SKIP(150000), concurrency: 2 }, async (both) => { await Promise.all([
both.test('누르기 전에는 묻지 않고, 누르면 정한 초부터 · 넘어온 틱톡은 다시 기다린다 · 이어서 보기 · 소리', async (t) => {
  const { server, browser } = await open(t, [treeOf('tik-tree-01', [tik('tk-a-000001', 1, 10, 13), tik('tk-b-000001', 777, 20, 22), tube('yt-c-000001')])]), d = await dev(browser, server), { p, asked } = d;
  await up(d, '/v51/space'); await p.waitForTimeout(500); await up(d, '/v51/tree?t=tik-tree-01'); await p.waitForTimeout(900);
  assert.deepEqual([asked.length, await live(p), await gate(p), await p.locator('#seeStill').isVisible()], [0, '', null, true], '막 연 트리는 그림만 있다');
  await p.click('#seeStill'); await p.locator('.ttGo').waitFor(); await p.waitForTimeout(400);
  assert.deepEqual([asked.length, await live(p), await gate(p)], [0, '', '▶ 틱톡 · 0:10부터 · 누르면 틀어요'], '그림을 누르면 ▶ 와 글이 나오고, 아직 묻지 않는다');
  await p.click('#seeNext'); await p.click('#seePrev'); await until(p, () => TreePage.at === 0); await p.locator('.ttGo').waitFor(); assert.deepEqual([asked.length, await gate(p)], [0, '▶ 틱톡 · 0:10부터 · 누르면 틀어요'], '‹ › 로 넘어와도 ▶ 로 기다린다');
  const go = await p.locator('.ttGo').evaluate((e) => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return [r.width, r.height, c.backgroundColor]; }); assert.deepEqual(go, [76, 76, 'rgb(254, 44, 85)']);
  assert.deepEqual(await p.evaluate(() => { const m = TreePage.tree.moments[0]; return [m.kind, m.videoId, m.start, m.end, m.whole]; }), ['tiktok', TT(1), 10, 13, false]);
  await press(p); await until(p, () => TreePage.playing && TreePage.time > 10.2);
  assert.deepEqual([asked.length, await live(p), await gate(p)], [1, 't', null]); assert.match(asked[0], new RegExp('/player/v1/' + TT(1) + '\\?autoplay=1&loop=0&rel=0&music_info=0&description=0&native_context_menu=0&closed_caption=0&fullscreen_button=0&controls=1'));
  assert.deepEqual(await p.evaluate(() => window.__tt.filter((x) => x.type === 'seekTo').map((x) => x.value)), [10]);
  // 소리: 막대는 유튜브와 같은 모양이고, 0 이면 끄고 그 밖에는 켠다
  await p.click('#seeMenu'); const vol = p.locator('#momentMenu .volBar input'); assert.equal(await vol.getAttribute('step'), '5'); await vol.fill('0'); await until(p, () => window.__tt.at(-1).type === 'mute'); await vol.fill('40'); await until(p, () => window.__tt.at(-1).type === 'unMute'); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.vol')), '40'); await p.click('#seeMenu');
  await tapPlay(p); await until(p, () => !TreePage.playing); await tapPlay(p); await until(p, () => TreePage.playing);
  // 정한 끝에서 다음으로: 다음도 틱톡이면 저절로 틀지 않는다. 앞의 재생기는 없다
  await until(p, () => TreePage.at === 1); await p.waitForTimeout(1500); assert.deepEqual([asked.length, await live(p), await gate(p)], [1, '', '▶ 틱톡 · 0:20부터 · 누르면 틀어요']);
  await tapPlay(p); await until(p, () => TreePage.playing && TreePage.time >= 20 && TreePage.time < 22); assert.equal(asked.length, 2, '우리 재생 단추로도 튼다');
  await until(p, () => TreePage.at === 2 && TreePage.playing); assert.equal(await live(p), 'y'); await p.click('#seeMenu'); assert.equal(await vol.inputValue(), '40', '정해 둔 크기는 그대로다'); await p.click('#seeMenu');
  // 이어서 보기: 정한 끝을 지나 같은 영상을 본다
  await p.evaluate(() => TreePage.play('tk-a-000001')); assert.equal(await live(p), ''); await press(p); await p.locator('#segGo').waitFor({ timeout: 9000 }); await p.click('#segGo'); await until(p, () => TreePage.time > 14.5); assert.equal(await p.evaluate(() => TreePage.at), 0);
  await p.evaluate(() => LT.go('/')); await p.waitForTimeout(400); assert.deepEqual([await live(p), await gate(p)], ['', null], '나가면 0');
  // 이어 보기를 끄면 정한 끝에서 멈춘다
  await up(d, '/v51/tree?t=tik-tree-01'); await p.click('#seeAuto'); await press(p); await until(p, () => TreePage.playing); await until(p, () => !TreePage.playing && TreePage.time >= 13);
  assert.ok(await p.evaluate(() => TreePage.at === 0 && TreePage.time < 14)); assert.deepEqual(d.errors, []);
}),
both.test('막히면 그 자리에서 알리고 넘어가지 않는다 · 횟수 넘침(2005)은 나오면 그대로 · 소리 때문에 막히면(3002) 소리 없이 · 사라진 영상은 남은 것을 보인다', async (t) => {
  const { server, browser } = await open(t, [treeOf('tik-tree-01', [tik('tk-a-000001', 2005, 10, 40), tik('tk-b-000001', 2006), tik('tk-c-000001', 3002), tik('tk-d-000001', 404), tube('yt-e-000001')])]), d = await dev(browser, server), { p } = d;
  await up(d, '/v51/tree?t=tik-tree-01'); await press(p); await until(p, () => TreePage.playing); await p.waitForTimeout(6500); assert.deepEqual(await p.evaluate(() => [TreePage.at, TreePage.playing]), [0, true], '횟수 넘침 알림이 와도 나오고 있으면 그대로 둔다');
  await p.evaluate(() => TreePage.play('tk-b-000001')); await press(p); const see = p.locator('.ttSee'); await see.waitFor({ timeout: 9000 });
  assert.deepEqual([await see.textContent(), await see.getAttribute('href'), await see.getAttribute('target')], ['틱톡에서 보기 ↗', ttUrl(TT(2006)), '_blank']); assert.match(await p.locator('.ttBox').innerText(), /틱톡이 지금 이 영상을\s+여기서 틀지 못하게 했어요\s+담은 순간: 0:10부터/);
  const hit = await p.evaluate(() => { const r = document.querySelector('.ttSee i').getBoundingClientRect(); return r.height; }); assert.ok(hit >= 44, '누름 칸 ' + hit);
  await p.waitForTimeout(3200); assert.deepEqual([await p.evaluate(() => TreePage.at), await live(p), await p.evaluate(() => !!TreePage.tree.moments[1].out)], [1, '', false], '저절로 넘어가지 않고 없는 영상으로 표시하지 않는다');
  await p.evaluate(() => TreePage.play('tk-c-000001')); await press(p); await until(p, () => TreePage.playing); assert.deepEqual(await p.evaluate(() => window.__tt.filter((x) => x.id.endsWith('3002') && /mute|play/i.test(x.type)).map((x) => x.type).slice(-2)), ['mute', 'play']);
  await p.evaluate(() => TreePage.play('tk-d-000001')); await press(p); await p.locator('#seeGone').waitFor(); assert.match(await p.locator('#seeGone').innerText(), /영상은 떠났지만, 이 순간은 남아 있어요[\s\S]*0:10 ~ 0:13[\s\S]*한마디 tk-d/); assert.equal(await live(p), '');
  await until(p, () => TreePage.at === 4 && TreePage.playing); assert.equal(await p.locator('#seeGone').isVisible(), false); assert.deepEqual(d.errors, []);
})
]); });

test('#791 유튜브와 틱톡을 스무 번 넘겨도 재생기는 하나, 나가면 0 · 큰 화면의 모든 자리에서 200×200 이상이고 재생기 위에는 아무것도 없다', SKIP(200000), async (t) => {
  const { server, browser } = await open(t, [treeOf('tik-tree-01', [tik('tk-a-000001', 1, 10, 40), tube('yt-b-000001', 5, 50), tik('tk-c-000001', 3, 0, 0)])]);
  const d = await dev(browser, server), { p } = d; await up(d, '/v51/tree?t=tik-tree-01');
  for (let i = 0; i < 20; i++) {
    const tikTurn = i % 2 === 0; await p.evaluate((k) => TreePage.play(k), tikTurn ? (i % 4 ? 'tk-c-000001' : 'tk-a-000001') : 'yt-b-000001');
    if (tikTurn) { assert.equal(await live(p), '', i + ' 넘어온 틱톡은 기다린다'); if (i % 3) { await press(p); await until(p, () => TreePage.playing); assert.equal(await live(p), 't'); } } else { if (i % 3) await until(p, () => TreePage.playing); assert.ok((await live(p)).length <= 1, i + ' 하나'); }
  }
  await until(p, () => TreePage.playing); assert.equal(await live(p), 'y'); await p.evaluate(() => LT.go('/space')); await p.waitForTimeout(700); assert.equal(await live(p), '');
  assert.deepEqual(d.errors, []); await d.ctx.close();
  for (const width of [390, 768, 1366]) {
    const e = await dev(browser, server, width), q = e.p;
    for (const [skin, big] of width === 390 ? [['mind', false], ['wall', true], ['lp', true]] : width === 768 ? [['mind', false]] : [['mind', false], ['statue', true], ['wall', true]]) {
      await up(e, '/v51/tree?t=tik-tree-01'); await q.evaluate((s) => { TreePage.tree.skin = s; delete TreePage.tree.skinFree; TreePage.repaint(); }, skin); await q.waitForTimeout(250);
      const before = e.asked.length; if (big) { await q.evaluate(() => document.getElementById('seeBig').click()); await q.waitForTimeout(700); } if (big) await q.evaluate(() => TreePage.play('tk-a-000001')); else { assert.equal(await q.locator('.ttGo:visible').count(), 0, width + ' 막 연 트리'); await q.click('#seeStill'); }
      await q.locator('.ttGo:visible').waitFor(); assert.equal(e.asked.length, before, skin + ': 누르기 전에는 묻지 않는다');
      assert.equal(await q.evaluate(() => !!document.getElementById('bigPop') && !document.getElementById('bigPop').hidden), width === 390 && skin === 'lp', width + ' ' + skin + ': 좁은 자리만 가운데 창(휴대폰의 영상 벽은 화면 폭을 다 써서 카드 안에서 튼다)');
      await press(q); await until(q, () => TreePage.playing && TreePage.time > 10.3); await q.waitForTimeout(300);
      const r = await q.evaluate(() => {
        let f = null; (function w(x) { for (const n of x.querySelectorAll('*')) { if (n.tagName === 'IFRAME') f = n; if (n.shadowRoot) w(n.shadowRoot); } })(document); const b = f.getBoundingClientRect(), pop = document.getElementById('bigPop'), inPop = pop && !pop.hidden, all = []; (function w(x) { for (const n of x.querySelectorAll('*')) { if (n.matches('button,a,input,.ttBox span')) all.push(n); if (n.shadowRoot) w(n.shadowRoot); } })(inPop ? pop : document);
        const over = all.filter((n) => { const c = getComputedStyle(n), z = n.getBoundingClientRect(); return !n.contains(f) && !n.closest('.ring,.node,.rail,.turns') && z.width && c.visibility !== 'hidden' && c.pointerEvents !== 'none' && z.left < b.right - 1 && z.right > b.left + 1 && z.top < b.bottom - 1 && z.bottom > b.top + 1; }).map((n) => n.id || n.className);
        const small = inPop ? [...pop.querySelectorAll('button')].filter((n) => { const z = n.getBoundingClientRect(); return z.width < 43.6 || z.height < 43.6 || z.left < 0 || z.right > innerWidth || z.top < 0 || z.bottom > innerHeight; }).map((n) => n.className) : [];
        return { ok: b.width >= 199.5 && b.height >= 199.5, on: TreePage.playing, over, small, wide: document.documentElement.scrollWidth <= innerWidth };
      });
      assert.deepEqual(r, { ok: true, on: true, over: [], small: [], wide: true }, width + ' ' + skin + (big ? ' 전체 보기' : ''));
      assert.equal(await live(q), 't');
      if (width === 390 && skin === 'wall') {
        // 들어온 첫 틱톡은 카드 안에서, 넘긴 뒤에는 넓은 화면처럼 가운데 창에서 튼다. 어느 자리든 200×200 이상이고 다섯 자리 모두 재생기가 맨 위다. 넘겨도 하나, 나가면 0
        const seat = () => q.evaluate(() => { const r = document.getElementById('treeShape').lime.box.shadowRoot, inCard = r.querySelector('iframe'), f = inCard || document.querySelector('#bigPop iframe'), b = f.getBoundingClientRect(), own = inCard ? f.closest('.node') : document.querySelector('#bigPop .bpSlot'); return { card: !!inCard, tall: r.querySelector('.node.selected').classList.contains('tall'), w: b.width, h: b.height, in: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight, top: [[0.5, 0.5], [0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95]].every(([x, y]) => { const X = b.left + b.width * x, Y = b.top + b.height * y; return own.contains(inCard ? r.elementFromPoint(X, Y) : document.elementFromPoint(X, Y)) && (!inCard || document.getElementById('treeShape').contains(document.elementFromPoint(X, Y))); }) }; });
        const good = (s, say) => assert.ok(s.w >= 199.5 && s.h >= 199.5 && s.in && s.top, say + ' ' + JSON.stringify(s));
        const first = await seat(); good(first, '390 벽의 틱톡'); assert.equal(first.card, true, '첫 틱톡은 카드 안');
        await q.evaluate(() => TreePage.play('tk-c-000001')); await q.locator('.ttGo:visible').waitFor(); await q.waitForTimeout(1500); await press(q); await until(q, () => TreePage.playing); assert.equal(await live(q), 't'); good(await seat(), '390 벽의 다음 틱톡');
        assert.equal(first.tall, true, '틱톡은 세로 카드');
        await q.evaluate(() => LT.go('/space')); await q.waitForTimeout(700); assert.equal(await live(q), '', '나가면 0');
      }
    }
    assert.deepEqual(e.errors, []); await e.ctx.close();
  }
});

test('#791 공유받은 손님도 틱톡을 튼다 · 이야기책은 정한 초를 싣고 튼다 · 넘겨 보기는 들어오자마자 부르지 않는다', SKIP(150000), async (t) => {
  // 공개 제목과 내부 번호가 같으면 제목을 번호 노출로 잘못 판정한다.
  const clips = [tik('tk-a-000001', 1, 10, 30), tube('yt-b-000001', 5, 25)]
    .map((m, i) => ({ ...m, title: '영상 ' + (i + 1), note: '한마디 ' + (i + 1) }));
  const { server, browser } = await open(t, [treeOf('tik-tree-01', clips)]), d = await dev(browser, server), { p } = d;
  await up(d, '/v51/tree?t=tik-tree-01'); const share = await p.evaluate(() => account.shareTree('tik-tree-01')); assert.ok(share);
  for (const width of [390, 768]) {
    const g = await fGuest(browser, server.origin, width, server.origin + '/v51/'), asked = await installTikTokFake(g.ctx, PNG); await g.p.goto(server.origin + '/v51/tree?t=' + share + '&m=tk-a-000001', { waitUntil: 'load' });
    await until(g.p, () => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, 20000); await g.p.waitForTimeout(600); assert.equal(asked.length, 0, width + ' 손님도 누르기 전에는 0');
    assert.equal(await g.p.evaluate(() => TreePage.tree.moments[0].videoId), TT(1)); await press(g.p); await until(g.p, () => TreePage.playing && TreePage.time > 10.2); assert.equal(await live(g.p), 't'); assert.deepEqual(g.errors, []); await g.ctx.close();
  }
  // 이야기책
  const sent = await p.evaluate(async () => (await (await fetch('/api/v5/story-books', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json', 'idempotency-key': 'story-tik-000000000001' }, body: JSON.stringify({ treeId: 'tik-tree-01' }) })).json()));
  const stored = await server.storyRepo.find({ productId: 'lovetree', bookId: sent.book.bookId });
  assert.deepEqual(stored.book.moments.map(m => m.from), ['tik-tree-01:tk-a-000001', 'tik-tree-01:yt-b-000001']);
  assert.doesNotMatch(JSON.stringify(sent), /tik-tree-01|tk-a-000001|yt-b-000001/);
  assert.deepEqual(sent.book.moments.map(({ id, tiktok, videoId, start, end, links }) => ({ id, tiktok, videoId, start, end, links })), [{ id: 'm1', tiktok: TT(1), videoId: undefined, start: 10, end: 30, links: [ttUrl(TT(1))] }, { id: 'm2', tiktok: undefined, videoId: VIDEO, start: 5, end: 25, links: [] }]);
  const mine = await p.evaluate(async () => { const m = await import('/v51/storybook-model.mjs'), doc = await (await fetch('/api/workspace?features=bound-writes,delta-writes', { credentials: 'same-origin' })).json(); return m.snapshot(doc.state.trees[0], {}).moments; });
  assert.deepEqual(mine, sent.book.moments, '미리 보는 책과 보낸 책이 같다');
  for (const width of [390]) {
    const g = await fGuest(browser, server.origin, width, server.origin + '/v51/'), asked = await installTikTokFake(g.ctx, PNG); await g.p.goto(server.origin + '/v51/story?b=' + sent.book.bookId, { waitUntil: 'load' }); await g.p.locator('#storyRead .srGo').waitFor({ timeout: 20000 });
    assert.equal(asked.length, 0, '표지에서는 묻지 않는다'); await g.p.locator('#storyRead .srGo').click(); await g.p.locator('.ttGo').waitFor(); await g.p.waitForTimeout(400); assert.equal(asked.length, 0, '펼쳐도 누르기 전에는 묻지 않는다'); await press(g.p); await until(g.p, () => window.__tt.some((x) => x.type === 'seekTo' && x.value === 10)); assert.equal(await live(g.p), 't');
    const b = await g.p.locator('.tikFrame').boundingBox(); assert.ok(b.width >= 200 && b.height >= 200, JSON.stringify(b)); assert.equal(await g.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await g.p.keyboard.press('ArrowRight'); await until(g.p, () => !document.querySelector('.tikFrame')); await g.p.keyboard.press('Escape'); await until(g.p, () => !document.getElementById('storyRead').open); assert.equal(await live(g.p), ''); assert.deepEqual(g.errors, []); await g.ctx.close();
  }
  // 넘겨 보기: 틱톡은 처음 온 것도, 이어 보다 넘어온 것도 그림과 ▶ 로 기다린다
  const items = [1, 2].map((n) => ({ id: 'rl-000000000' + n, shareId: share, treeTitle: '틱톡 트리', kind: 'tiktok', url: ttUrl(TT(n)), thumbnail: '', title: '틱톡 ' + n, note: '한마디 ' + n, startSeconds: 10, endSeconds: 13, owner: { handle: 'tester_b' }, keywords: [] }));
  await p.route('**/api/community/people?**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{"error":{"code":"not_found"}}' })); await p.route('**/api/public/moments?**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items }) }));
  d.asked.length = 0; await up(d, '/v51/reel'); await p.locator('#rlSlot .ttGo').waitFor({ timeout: 20000 }); assert.equal(d.asked.length, 0); await press(p); await until(p, () => Reel.film.playing()); assert.equal(d.asked.length, 1);
  const first = await p.evaluate(() => Reel.now.m.momentKey); await until(p, (k) => Reel.now?.m.momentKey !== k && !!document.querySelector('#rlSlot .ttGo'), first); await p.waitForTimeout(700); assert.deepEqual([d.asked.length, await live(p)], [1, '']); await p.focus('#rl_play'); await p.keyboard.press('Enter'); await until(p, () => Reel.film.playing()); assert.equal(d.asked.length, 2); assert.deepEqual(d.errors, []);
});

test('#791 놀이에는 틱톡 순간을 넣지 않는다 · /v5/ 는 지금처럼 그림과 원본 링크', SKIP(60000), async (t) => {
  const { server, browser } = await open(t, [treeOf('tik-tree-01', [tik('tk-a-000001', 1), tik('tk-b-000001', 2)]), treeOf('mix-tree-01', [tik('tk-c-000001', 3), tube('yt-d-000001')])]), d = await dev(browser, server), { p } = d;
  await up(d, '/v51/tree?t=tik-tree-01'); const own = () => p.evaluate(() => !document.getElementById('treeOwn').hidden); assert.equal(await own(), false); await up(d, '/v51/tree?t=mix-tree-01'); assert.equal(await own(), true); await p.click('#treeCare'); assert.equal(await p.locator('#care .careRow', { hasText: '내 순간으로 놀기' }).isVisible(), true, '트리의 ⋯ 안에 있다');
  await d.go('/v5/tree?t=tik-tree-01'); await until(p, () => typeof TreePage === 'object' && !!TreePage.tree, null, 20000); await p.evaluate(() => TreePage.play('tk-a-000001')); await p.locator('#seeSlot .ltMediaOpen').waitFor(); assert.deepEqual([d.asked.length, await live(p)], [0, '']); assert.deepEqual(d.errors, []);
});
