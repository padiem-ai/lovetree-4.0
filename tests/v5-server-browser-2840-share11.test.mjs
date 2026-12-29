// #3376 디자인 11판 공유 창: 남의 트리에 [이 순간만] · [트리 통째로], 그리고 [블로그에 붙이기](코드 복사 · 주소 복사).
// 1366 과 390 에서 본다: 단추가 보이는 트리와 안 보이는 트리 · 담은 뒤 내 트리에 있음 · 나만 보는 속마음이 오지 않음 · 복사한 글 · 나만 보기 알림 · 브라우저 오류 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { REQUIRE, SITE, device, page, launchV5BrowserWithYouTubeFake, startV5Server } from './helpers/v5-server-2840.mjs';
import { open51 } from './helpers/v5-server-2840-tree.mjs';

const skip = existsSync(chromium.executablePath()) ? false : 'Chromium 이 없어 건너뜁니다', SKIP = (ms) => ({ skip: REQUIRE ? false : skip, timeout: ms });
const SHARE = 'share' + 'G'.repeat(20), MEMO = ['비','밀','속','마','음'].join('');
const mid = (i) => 'share11-moment-' + String(i).padStart(3, '0'), vid = (i) => 'shareVid' + String(i).padStart(3, '0');
const make = (n, over = () => ({})) => Array.from({ length: n }, (_, i) => ({ momentKey: mid(i), id: vid(i), start: 10, hit: 14, end: 22, whole: false, out: false, note: '장면 ' + i, memo: '', shape: '', vertical: false, videoTitle: '영상 ' + i, ...over(i) }));

const start = async (t, more = {}) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' }, ...more }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true, args: ['--mute-audio'] }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const until = (p, fn, arg, ms = 15000) => p.waitForFunction(fn, arg, { timeout: ms });
const saveTree = (dev, ms) => dev.p.evaluate(async (m) => (await account.save({ name: '나눌 트리', skin: 'mind', moments: m })).key, ms);
const openShare = async (p) => { await p.locator('#treeSend').click(); await p.locator('#share[open]').waitFor({ timeout: 10000 }); };
const takeShown = (p) => p.evaluate(() => [...document.querySelectorAll('#shareTake button')].filter((b) => b.getClientRects().length).map((b) => b.innerText.trim()));
// 남 b 의 작업 기록에서 담긴 순간을 찾는다.
const takenOf = (server, id) => server.workspace('subject-b').then((w) => (w?.doc?.trees || []).flatMap((t) => t.moments.filter((m) => (/v=([\w-]{11})/.exec(m.url || '') || [])[1] === id || m.id === id).map((m) => ({ tree: t.id, id: m.id }))));

test('#3376 11판 남의 트리 공유 창: [이 순간만] · [트리 통째로] 가 있고, 내 트리에는 없다(1366 · 390)', SKIP(220000), async (t) => {
  const { server, browser } = await start(t);
  const owner = await device(browser, server.origin, { width: 1366 }), { p } = owner; await owner.go('/v51/');
  const key = await saveTree(owner, make(3, (i) => i ? {} : { memo: MEMO, shape: '하트' }));
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  // 내 트리: [이 순간만] · [트리 통째로] 가 없다
  await open51(owner, key); await openShare(p);
  assert.equal(await p.locator('#shareTake').isVisible(), false, '내 트리 공유 창에는 담기 단추가 없다');
  assert.deepEqual(await takeShown(p), [], '내 트리: 단추 0');
  await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('share').open);

  for (const width of [1366, 390]) {
    const visit = await device(browser, server.origin, { as: 'subject-b', width }), q = visit.p;
    await visit.go('/v51/tree?t=' + SHARE);
    await q.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree?.key, null, { timeout: 20000 }); await q.waitForTimeout(250);
    await openShare(q); await q.locator('#shareTake:not([hidden])').waitFor({ timeout: 10000 });
    assert.deepEqual(await takeShown(q), ['이 순간만', '트리 통째로'], width + ': 남의 트리 공유 창에 둘이 있다');
    assert.equal(await q.locator('#shareTake b').innerText(), '내 트리로 담기', width + ': 담기 제목');
    const fits = await q.evaluate(() => { const r = document.getElementById('shareTake').getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1; });
    assert.equal(fits, true, width + ': 담기 칸이 화면 안에 있다');
    // 나만 보는 속마음은 따라오지 않는다
    await q.evaluate(() => navigator.clipboard && (navigator.clipboard.writeText = async (x) => { window.__copy = x; }));
    await q.locator('#takeNow').click();
    await until(q, () => !document.getElementById('share').open, null, 20000);
    await q.locator('#toast', { hasText: '담았어요' }).waitFor({ timeout: 20000 });
    await q.waitForTimeout(400);
    const got = await q.evaluate(async (id) => {
      await Store.load();
      for (const tr of Store.trees) { const full = await account.tree(tr.key); const m = full.moments.find((x) => x.id === id); if (m) return { key: tr.key, n: full.moments.length, memo: m.memo || '', shape: m.shape || '' }; }
      return null;
    }, vid(0));
    assert.ok(got, width + ': 담은 뒤 내 트리에 있다');
    assert.deepEqual([got.n, got.memo], [1, ''], width + ': 나만 보는 속마음은 오지 않는다');
    assert.equal(JSON.stringify(await takenOf(server, vid(0))).includes(MEMO), false, width + ': 서버에도 속마음이 없다');
    // 두 번 눌러도 한 번만 담긴다
    await open51(visit, SHARE); await openShare(q); await q.locator('#shareTake:not([hidden])').waitFor({ timeout: 10000 });
    await q.evaluate(() => { const b = document.getElementById('takeNow'); b.click(); b.click(); b.click(); });
    await q.waitForTimeout(1500);
    const twice = await q.evaluate(async () => { await Store.load(); const out = []; for (const tr of Store.trees) { const full = await account.tree(tr.key); out.push(full.moments.filter((x) => x.id === 'shareVid000').length); } return out; });
    assert.equal(twice.reduce((a, b) => a + b, 0), width === 1366 ? 2 : 4, width + ': 두 번 눌러도 한 순간만 더 담긴다 ' + JSON.stringify(twice));
    await visit.ctx.close()
  }
  assert.deepEqual(owner.errors, []);
});

test('#3376 11판 [블로그에 붙이기]: 코드와 주소가 맞고, 나만 보기 트리는 먼저 공유를 켜라고 알린다', SKIP(220000), async (t) => {
  const { server, browser } = await start(t);
  const owner = await device(browser, server.origin, { width: 1366 }), { p } = owner; await owner.go('/v51/');
  const key = await saveTree(owner, make(3, (i) => i ? {} : { memo: MEMO }));
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  await open51(owner, key); await openShare(p);
  await p.evaluate(() => navigator.clipboard && (navigator.clipboard.writeText = async (x) => { window.__copy = x; }));
  assert.equal(await p.locator('#shareMore [data-share=html]').isVisible(), true, '공유 창 맨 아래에 [블로그에 붙이기] 가 있다');
  assert.equal(await p.locator('#shareMore [data-share=html]').innerText(), '블로그에 붙이기');
  // 아직 링크를 만들지 않았다: 누르면 공유를 켜고 그때 코드를 만든다
  await p.locator('#shareMore [data-share=html]').click();
  await p.locator('#blogBox[open]').waitFor({ timeout: 20000 });
  const box = await p.evaluate(() => [...document.querySelectorAll('#blogBox section')].map((s) => [s.querySelector('h3').textContent, s.querySelector('.bbWhere').textContent, s.querySelector('.bbGo').textContent]));
  assert.deepEqual(box, [
    ['글 안에서 바로 보기', '티스토리 · 워드프레스 · 구글 블로거', '코드 복사'],
    ['그림 카드로 보여 주기', '네이버 블로그 · 네이버 카페 · 그 밖의 곳', '주소 복사']], '블로그에 붙이기 창의 둘');
  await p.locator('#blogBox section .bbGo').first().click();
  await until(p, () => !!window.__copy && /<iframe/.test(window.__copy));
  await until(p, () => document.querySelector('#blogBox section .bbGo').textContent === '복사했어요');
  const code = await p.evaluate(() => window.__copy);
  const sid = await p.evaluate(() => Share.shareId);
  assert.ok(sid && code.includes('src="' + server.origin + '/v51/tree?t=' + sid + '&embed=1"'), '코드는 붙인 화면(embed=1)을 연다: ' + code);
  assert.ok(code.includes('width="100%"') && code.includes('allowfullscreen') && code.includes('loading="lazy"'), '코드 모양');
  await p.locator('#blogBox section .bbGo').nth(1).click();
  await until(p, () => /\/t\/|\/v51\/tree\?t=/.test(window.__copy || ''));
  const addr = await p.evaluate(() => window.__copy);
  assert.ok(addr.includes(sid) && !addr.includes('embed=1'), '주소는 그림 카드 주소다: ' + addr);
  await p.locator('#blogBox .mnX').click(); await until(p, () => !document.getElementById('blogBox').open);
  await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('share').open);

  // 코드로 붙인 화면: 영상과 트리만. 로그인 · 쓰기 · 담기 · 댓글 단추가 없고 [LoveTree에서 보기] 만 새 창으로 연다
  for (const width of [1366, 390]) {
    const guest = await page(browser, server.origin, { width }), q = guest.p;
    await guest.go('/v51/tree?t=' + SHARE + '&embed=1');
    await q.waitForFunction(() => document.documentElement.dataset.embed === '1', null, { timeout: 20000 });
    await q.waitForFunction(() => !!document.querySelector('#treeShape')?.children.length, null, { timeout: 20000 });
    const seen = await q.evaluate(() => {
      const on = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).length, go = document.getElementById('embedGo');
      return { emb: document.documentElement.dataset.embed, go: go && go.checkVisibility({ visibilityProperty: true }), goText: go?.textContent, target: go?.target, rel: go?.rel,
        hide: ['#treeTop', '#pkHead', '#pkBar', '#seeFoot', '#say', '#seeActs', '#seeTop', '#seeMore', '#strip', '#seg', '#seeMenu'].map((s) => [s, on(s)]),
        video: on('#seeStage'), shape: on('#treeShape') };
    });
    assert.equal(seen.emb, '1', width + ': 붙인 화면 표시');
    assert.deepEqual([seen.go, seen.goText, seen.target, seen.rel], [true, 'LoveTree에서 보기 ↗', '_blank', 'noopener'], width + ': [LoveTree에서 보기] 만 있고 새 창으로 연다');
    assert.deepEqual(seen.hide, [['#treeTop', 0], ['#pkHead', 0], ['#pkBar', 0], ['#seeFoot', 0], ['#say', 0], ['#seeActs', 0], ['#seeTop', 0], ['#seeMore', 0], ['#strip', 0], ['#seg', 0], ['#seeMenu', 0]], width + ': 머리 · 쓰기 · 담기 · 댓글 단추가 없다');
    assert.ok(seen.shape > 0, width + ': 트리가 보인다 ' + JSON.stringify(seen));
    assert.equal(width === 390 || seen.video > 0, true, width + ': 넓은 화면에서는 영상도 보인다 ' + JSON.stringify(seen));
    const fits = await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    assert.equal(fits, true, width + ': 가로 넘침 0');
    await guest.ctx.close()
  }
  assert.deepEqual(owner.errors, []);
});

test('#3376 11판 나만 보기 트리는 [블로그에 붙이기] 가 먼저 공유를 켜라고 알리고, 손님은 담기 전에 로그인을 묻는다', SKIP(150000), async (t) => {
  const { server, browser } = await start(t);
  // 나만 보기 트리: 공유 번호도 없다(누르면 공유를 켜야 한다).
  const owner = await device(browser, server.origin, { width: 1366 }), { p } = owner; await owner.go('/v51/');
  const key = await saveTree(owner, make(2)); await open51(owner, key); await openShare(p);
  await p.locator('#shareMore [data-share=html]').click();
  await until(p, () => !document.getElementById('share').classList.contains('busy'));
  await p.waitForTimeout(300);
  assert.equal(await p.locator('#blogBox').evaluate((d) => d.open), false, '나만 보기 트리에서는 붙이기 창을 열지 않는다');
  const said = await p.evaluate(() => [document.getElementById('shareRange').textContent.trim(), document.getElementById('shareOpenNote').hidden, document.getElementById('shareFail').textContent.trim()]);
  assert.equal(said[1], false, '먼저 공유를 켜야 한다고 알린다: ' + said.join(' | '));
  assert.match(said[2], /먼저 공유를 켜야 해요/, '붙이기 창 자리에 그 말이 남는다');
  const before = (await server.workspace('subject-a')).doc.trees.find((x) => x.id === key);
  assert.ok(before, '트리는 그대로 있다');
  const open = await p.evaluate(() => TreePage.tree.open === true);
  assert.equal(open, false, '저절로 공개하지 않는다');
  await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('share').open);

  // 이야기책처럼 트리 번호가 없는 것: 넣을 코드가 없으니 [주소 복사] 만 보인다(빈 코드를 복사하지 않는다)
  await p.evaluate(() => void Share.link({ url: location.origin + '/v51/book?b=share11', name: '이야기책', draw: () => document.createElement('canvas') }));
  await p.locator('#share[open]').waitFor({ timeout: 10000 }); await until(p, () => !document.getElementById('share').classList.contains('busy'));
  await p.locator('#shareMore [data-share=html]').click(); await p.locator('#blogBox[open]').waitFor({ timeout: 10000 });
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#blogBox .bbGo')].map((b) => b.textContent)), ['주소 복사'], '트리 번호가 없으면 주소만 있다');
  await p.locator('#blogBox .mnX').click(); await until(p, () => !document.getElementById('blogBox').open);
  await p.keyboard.press('Escape'); await until(p, () => !document.getElementById('share').open);

  // 손님: 담기를 누르면 로그인을 먼저 묻는다
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: SHARE });
  const guest = await page(browser, server.origin, { width: 1366 }), q = guest.p;
  await guest.go('/v51/tree?t=' + SHARE);
  await q.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree?.key, null, { timeout: 20000 }); await q.waitForTimeout(250);
  await openShare(q); await q.locator('#shareTake:not([hidden])').waitFor({ timeout: 10000 });
  await q.locator('#takeNow').click();
  await until(q, () => document.getElementById('join').open, null, 10000);
  assert.equal(await q.locator('#joinName').innerText(), '로그인하면 담을 수 있어요', '손님에게는 로그인을 먼저 묻는다');
  assert.deepEqual(await takenOf(server, vid(0)), [], '손님은 아무것도 담지 못한다');
  assert.deepEqual([...owner.errors, ...guest.errors], []);
});
