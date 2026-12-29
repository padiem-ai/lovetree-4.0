// #3213 내 메뉴 · 설정 · 종. 도움말과 사용법은 walkthrough에서 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device, saveTree, auditHitOwners, Down } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { turnTo, setAt, mineRow } from './helpers/v51-mine.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)


const OPT = { skip: REQUIRE ? false : skip, timeout: 120000 };
async function start(t) {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
}
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
const up = (p) => until(p, () => typeof Store === 'object' && document.documentElement.classList.contains('up'));
const go = async (dev, path = '/v51/') => { await dev.go(path); await up(dev.p); };
const open = async (p, ...to) => { await p.evaluate(() => Mine.open()); for (const k of to) await (await turnTo(p, '[data-to=' + k + ']')).click(); };
// 스위치가 있는 갈래로 가서 그 장까지 넘긴다
const IN = { '이어 보기': 'play', '흐르는 댓글': 'play', '만지는 소리': 'play', '영상 소리': 'play', '안내 리모네가 돌아다니게': 'pal', '구석에 덕질친구 두기': 'pal', 댓글: 'news', 마음: 'news', 퍼감: 'news', 팔로우: 'news' };
const sw = async (p, name) => { await setAt(p, IN[name]); return turnTo(p, p.locator('#mine .mnSw', { hasText: name })); };
const isOn = async (p, name) => (await (await sw(p, name)).getAttribute('aria-pressed')) === 'true';
const DOTS = '.mnDots button';      // 장을 나타내는 점은 디자인 크기 그대로 둔다. 같은 일을 하는 44px 단추(‹ 앞으로 · 다음 ›)가 양옆에 있다

test('#3213 19 · 20 내 메뉴와 설정: 디자인의 차례, 화면 친구는 로고와 같은 값, 고른 것은 새로 고쳐도 남고 실제로 바뀐다', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  await go(dev); await open(p);
  assert.deepEqual(await p.locator('#mine .mnLi span').allTextContents(), ['내 성적표', '내 체험', '내 친구와 취향', '전체 화면으로 보기', '설정', '도움말', '나가기']);
  assert.deepEqual(await p.locator('#mine .mnTile span').allTextContents(), ['나를 팔로우', '내가 팔로우', '마음 누른 순간', '내가 쓴 댓글'], '네 칸');
  assert.equal(await p.locator('#mine', { hasText: /포인트|출석/ }).count(), 0, '포인트는 숨긴 채로 둔다');
  await setAt(p, 'screen'); await p.locator('#mine .mnPals [data-id=laugh]').click();
  assert.deepEqual(await p.evaluate(() => [Brand.pin, Brand.now, localStorage.getItem('lt72.brandPin'), document.querySelector('#brandChoices [data-friend=laugh]').getAttribute('aria-pressed')]), ['laugh', 'laugh', 'laugh', 'true'], '로고 옆 고르기와 같은 값');
  await p.locator('#mine .mnPals [data-id=laugh]').click(); assert.equal(await p.evaluate(() => Brand.pin), '', '다시 누르면 계속 바뀐다');
  await p.locator('#mine .mnBack').click();
  assert.deepEqual(await p.locator('#mine .mnLi span').allTextContents(), ['화면', '공개 범위', '재생', 'AI 와 친구', '속마음', '취향과 기록', '체험', '나라', '알림', '안전', '언어와 안내'], '갈래 열하나');
  const all = []; for (const k of ['play', 'pal', 'news']) { await setAt(p, k); all.push(...await p.locator('#mine .mnSw span').allTextContents()); }
  assert.deepEqual(all, ['이어 보기', '만지는 소리', '영상 소리', '안내 리모네가 돌아다니게', '구석에 덕질친구 두기', '댓글', '마음', '퍼감', '팔로우'], '기능이 없는 스위치는 두지 않는다');
  await setAt(p, 'open'); assert.equal(await p.locator('#mine .mnPick', { hasText: '새 트리' }).locator('[aria-pressed=true]').textContent(), '나만 보기', '처음 값');
  const flips = ['이어 보기', '영상 소리', '안내 리모네가 돌아다니게', '마음'], was = {};
  for (const n of flips) { was[n] = await isOn(p, n); await (await sw(p, n)).click(); assert.equal(await isOn(p, n), !was[n], n); }
  assert.deepEqual(await p.evaluate(() => [Volume.now, Limo51.resting(), localStorage.getItem('lt72.pal2.rest')]), [0, true, '1'], '바로 바뀐다');
  await go(dev); for (const n of flips) assert.equal(await isOn(p, n), !was[n], n + ': 새로 고쳐도 남는다');
  // 사용법 다시 보기: 본 안내의 표시만 걷고 쉬게 한 것은 그대로다
  await p.evaluate(() => { localStorage.setItem('lt72.how.tree', '1'); localStorage.setItem('lt72.tip.feel', '1'); }); await (await mineRow(p, '.mnAgain')).click(); assert.match(await p.locator('#mine .mnAgain').innerText(), /켰어요/);
  assert.deepEqual(await p.evaluate(() => ['how.tree', 'tip.feel', 'pal2.rest'].map((k) => localStorage.getItem('lt72.' + k))), [null, null, '1']);
  await (await sw(p, '영상 소리')).click(); assert.equal(await p.evaluate(() => Volume.now), 100, '끄기 전 크기로 돌아온다');
  await p.locator('#mine .mnX').click();
  // 트리를 보는 중에 바꾸면 그 화면의 이어 보기도 바로 바뀐다
  const key = await saveTree(dev); assert.equal((await p.evaluate((k) => account.treeVisibility(k), key)).visibility, 'private', '나만 보기로 시작한다');
  await go(dev, '/v51/tree?t=' + key); await until(p, () => !!TreePage.tree && !!globalThis.Pal51); assert.equal(await p.evaluate(() => Pal51.resting), true, '트리 안의 친구도 쉰다'); await (await sw(p, '안내 리모네가 돌아다니게')).click(); assert.deepEqual(await p.evaluate(() => [Pal51.resting, Limo51.resting()]), [false, false], '둘이 같이 바뀐다'); await p.locator('#mine .mnX').click(); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.auto')), '0');
  const loop = await p.locator('#seeLoop').getAttribute('aria-pressed'); await (await sw(p, '이어 보기')).click(); assert.notEqual(await p.locator('#seeLoop').getAttribute('aria-pressed'), loop); assert.equal(await p.evaluate(() => localStorage.getItem('lt72.auto')), '1');
  // 새 트리를 모두로 두면 그 뒤에 심은 트리만 공개된다. 놀이 결과와 전에 심은 트리는 그대로다.
  await setAt(p, 'open'); await p.locator('#mine .mnPick', { hasText: '새 트리' }).getByRole('button', { name: '모두' }).click(); await go(dev);
  const next = await saveTree(dev, { name: '공개로 심은 트리' }); assert.deepEqual(await p.evaluate((ks) => Promise.all(ks.map(async (k) => (await account.treeVisibility(k)).visibility)), [key, next]), ['private', 'public']);
  // 북마크 · 재생목록은 '나만 보기로 담아요'라고 알리므로 [모두]여도 공개하지 않는다
  const kept = await p.evaluate(async () => (await account.save({ name: '북마크로 담은 트리', kind: 'basic', keepMine: true, moments: Store.trees[0].moments.slice(0, 1).map((m) => ({ ...m, momentKey: 'bring-keep-1' })) })).key); assert.equal((await p.evaluate((k) => account.treeVisibility(k), kept)).visibility, 'private');
  // /v5/ 에서 심은 트리는 이 설정을 따르지 않는다
  await dev.go('/v5/'); await up(p); const five = await saveTree(dev, { name: '5 에서 심은 트리' }); assert.equal((await p.evaluate((k) => account.treeVisibility(k), five)).visibility, 'private', '/v5/ 는 전과 같다');
  assert.deepEqual(dev.errors, []);
});

test('#3376 알림: ✕·Esc·바깥 누르기로 닫고 종에 초점을 돌린다', OPT, async t => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 390 }), { p } = dev;
  await go(dev); await p.locator('#homeTop #bell').waitFor();
  const bell = p.locator('#homeTop #bell'), pop = p.locator('#bellPop');
  for (const close of ['x', 'escape', 'outside']) {
    await bell.click(); await p.waitForFunction(() => !document.getElementById('bellPop').hidden);
    if (close === 'x') await pop.locator('.bellX').click();
    else if (close === 'escape') await p.keyboard.press('Escape');
    else await p.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true })));
    await p.waitForFunction(() => document.getElementById('bellPop').hidden);
    assert.equal(await p.evaluate(() => document.activeElement?.id), 'bell', close + ': 종으로 초점 복귀');
  }
  // 11판의 값: 머리줄 44, 닫기 44, 모서리 28. 창 밖의 칸을 누르면 초점은 그 칸으로 간다
  await bell.click(); await p.waitForFunction(() => !document.getElementById('bellPop').hidden);
  assert.deepEqual(await pop.evaluate((n) => { const x = n.querySelector('.bellX').getBoundingClientRect(); return [n.querySelector('header').offsetHeight, x.width, x.height, getComputedStyle(n).borderTopLeftRadius]; }), [44, 44, 44, '28px'], '알림 창의 크기');
  assert.deepEqual(dev.errors, []);
});

test('#3213 05 · 06 종: 나에게 · 팔로우 · 공지사항, 팔로우 소식이 나오고 같은 순간의 마음은 한 줄, 새 표시는 닫을 때까지, 끈 종류는 빠진다', OPT, async (t) => {
  const { server, browser } = await start(t), a = await device(browser, server.origin, { width: 390 }), b = await device(browser, server.origin, { width: 390, as: 'subject-b' }), { p } = a;
  await go(a); const key = await saveTree(a), first = await p.evaluate(() => Store.load().then(() => Store.trees[0].moments[0].momentKey)), shareId = 'shareN' + 'N'.repeat(18);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  await go(b); const theirs = await saveTree(b, { name: '<b>친구의</b> 새 트리' }); await server.publish({ subjectId: 'subject-b', treeId: theirs, shareId: 'shareF' + 'F'.repeat(18) });
  await b.p.evaluate(async ([s, m]) => { await account.follow('tester_a', true); await account.like(s, m, true); }, [shareId, first]);
  await p.evaluate(() => account.follow('tester_b', true)); await go(a);
  await until(p, () => document.getElementById('bellCount').textContent === '2');
  const bell = p.locator('#homeTop #bell'), pop = p.locator('#bellPop'); await bell.click();
  await until(p, () => document.querySelectorAll('#bellPop .news.new').length === 2);
  assert.deepEqual(await pop.locator('.bellTabs button').allTextContents(), ['나에게', '팔로우', '공지사항']);
  assert.ok((await pop.locator('.news b').allTextContents()).includes('tester_b님이 나를 팔로우해요'), '팔로우 소식');
  assert.deepEqual([await p.locator('#bellCount').isVisible(), await pop.locator('.plain').textContent(), await pop.locator('footer button').count()], [false, '모두 읽음', 2], '수는 바로 사라지고 새 표시는 남는다');
  await p.evaluate(() => News.look()); await p.waitForTimeout(300); assert.equal(await pop.locator('.news.new').count(), 2, '열어 둔 동안 다시 읽어도 남는다');
  await pop.locator('.bellTabs button').nth(1).click(); await pop.locator('.story').waitFor();
  assert.deepEqual([await pop.locator('.story b').textContent(), await pop.locator('.story b b').count(), await pop.locator('footer').count()], ['‘<b>친구의</b> 새 트리’ 새 트리를 심었어요', 0, 0], '회원이 쓴 글은 글로만, 바로 · 하루 한 번은 나에게 칸에만');
  assert.deepEqual(await pop.evaluate((d) => { const row = d.querySelector('.story').getBoundingClientRect(), pic = d.querySelector('.storyPic').getBoundingClientRect(); return [d.scrollWidth - d.clientWidth, Math.round(pic.width), row.height < 110, d.querySelector('.story small').textContent.split(' · ')[0]]; }), [0, 76, true, 'tester_b'], '그림은 줄 안에 작게');
  await pop.locator('.bellTabs button').nth(2).click(); assert.ok(await pop.locator('.mnRow').count() > 5); await p.keyboard.press('Escape'); await bell.click(); await until(p, () => document.querySelectorAll('#bellPop .news').length === 2); assert.deepEqual([await pop.locator('.news.new').count(), await pop.locator('.plain').count(), await pop.locator('.bellTabs .dot').count()], [0, 0, 0], '닫으면 읽은 것이 되고, 본 공지의 점도 사라진다');
  // 같은 순간의 마음은 한 줄(서버는 날마다 한 줄을 준다)
  await p.keyboard.press('Escape');
  await p.route('**/api/community/my-news?v51=1', (r) => r.fulfill({ json: { lines: [['l1', '2026-12-24'], ['l2', '2026-12-23']].map(([id, d]) => ({ id, kind: 'heart', treeId: key, momentId: first, count: 2, actorHandles: ['tester_b'], lastAt: d + 'T03:00:00Z' })), lastReadAt: null } }));
  await bell.click(); await until(p, () => /4명이/.test(document.querySelector('#bellPop .news b')?.textContent)); assert.equal(await pop.locator('.news').count(), 1); await p.keyboard.press('Escape');
  await p.unroute('**/api/community/my-news?v51=1');
  await (await sw(p, '마음')).click(); await p.locator('#mine .mnX').click(); await bell.click(); await until(p, () => document.querySelectorAll('#bellPop .news').length === 1); assert.match(await pop.locator('.news b').textContent(), /팔로우해요/, '끈 종류는 나오지 않는다'); await p.keyboard.press('Escape');
  // 5 의 종은 전과 같다: 팔로우 소식이 없다
  await a.go('/v5/'); await up(p); assert.deepEqual((await p.evaluate(() => account.news())).map((n) => [n.kind, 'nth' in n, 'many' in n]), [['like', false, false]], '/v5/ 의 소식 모양은 그대로');
  assert.deepEqual([a.errors, b.errors], [[], []]);
});

test('#3213 20-5 · 20-7 · 19-4 보낸 링크는 트리와 책이 한 곳에 있고 없애면 더 못 본다, 차단과 풀기, 팔로우 두 목록', OPT, async (t) => {
  const { server, browser } = await start(t), a = await device(browser, server.origin, { width: 390 }), { p } = a;
  await go(a); const key = await saveTree(a), shareId = 'shareS' + 'S'.repeat(18); await server.publish({ subjectId: 'subject-a', treeId: key, shareId });
  const bookId = await p.evaluate(async (treeId) => { const r = await fetch('/api/v5/story-books', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId }) }), x = await r.json(); return x.bookId || x.book?.bookId || JSON.stringify(x); }, key);
  await go(a); await (await mineRow(p, '[data-to=sent]')).click(); await p.locator('#mnSent .mnSentLine').nth(1).waitFor();
  assert.deepEqual((await p.locator('#mnSent small').allTextContents()).map((x) => /이야기책/.test(x)).sort(), [false, true], '트리와 이야기책');
  assert.match(await p.locator('#mine .sfHint').textContent(), /링크를 없애면.*메모를 담은 링크는/);
  for (const id of [bookId, shareId]) { const row = p.locator('#mnSent [data-share="' + id + '"]'); assert.equal(await row.locator('button.line').textContent(), '링크 없애기'); await row.locator('button.line').click(); await until(p, (id) => document.querySelector('#mnSent [data-share="' + id + '"] button.line').textContent === '없앴어요', id); }
  assert.deepEqual(await p.evaluate(async ([s, b]) => [(await fetch('/api/public/shares/' + s)).status, (await fetch('/api/v5/story-books').then((r) => r.json())).books.some((x) => x.bookId === b)], [shareId, bookId]), [410, false], '서버에서도 없다');
  await p.locator('#mine .mnBack').click(); await (await turnTo(p, '[data-to=sent]')).click(); await until(p, () => document.querySelector('#mnSent').textContent === '아직 없어요');
  await p.route('**/api/v5/story-books', (r) => r.abort()); await p.evaluate(() => Mine.go('sent')); await p.locator('#mnSent', { hasText: '목록을 불러오지 못했어요' }).waitFor(); await p.unroute('**/api/v5/story-books');
  // 차단과 풀기
  const b = await device(browser, server.origin, { width: 390, as: 'subject-b' }); await go(b); await server.publish({ subjectId: 'subject-b', treeId: await saveTree(b, { name: '친구의 트리' }), shareId: 'shareB' + 'B'.repeat(18) });
  assert.ok(await p.evaluate(() => fetch('/api/community/people/tester_b/block', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': 'menu-block-1' }, body: '{}' }).then((r) => r.ok || r.status)) === true, '차단'); await p.evaluate(() => Mine.go('blocks'));
  const line = p.locator('#safeBlocks .sfLine'); await line.waitFor(); assert.match(await line.innerText(), /tester_b/); assert.equal(await p.locator('#mine .sfHint').textContent(), '서로의 트리와 댓글이 안 보여요. 상대에게는 알리지 않아요.');
  await line.getByRole('button', { name: '차단 풀기' }).click(); await until(p, () => /차단한 러비가 없어요/.test(document.getElementById('safeBlocks').textContent));
  // 팔로우: 내가 → 풀기, 나를 → 바로 팔로우
  await p.evaluate(() => account.follow('tester_b', true)); await p.locator('#mine .mnX').click(); await open(p); await until(p, () => document.querySelector('#mine [data-to=follow] b').textContent === '1');
  assert.equal(await p.locator('#mine [data-to=fans] b').textContent(), '·', '공개한 트리가 없으면 수를 지어내지 않는다');
  await p.locator('#mine [data-to=follow]').click(); await p.locator('#mine .mnRow', { hasText: 'tester_b' }).waitFor();
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: 'shareR' + 'R'.repeat(18) });
  await b.p.evaluate(() => account.follow('tester_a', true));
  await go(a); await p.evaluate(() => account.follow('tester_b', false)); await open(p); await until(p, () => document.querySelector('#mine [data-to=fans] b').textContent === '1'); await p.locator('#mine [data-to=fans]').click();
  const fan = p.locator('#mine .sfLine', { hasText: 'tester_b' }).locator('button.small'); assert.equal(await fan.textContent(), '팔로우'); await fan.click(); await until(p, () => document.querySelector('#mine .sfLine button.small').textContent === '팔로우 중'); assert.deepEqual((await p.evaluate(() => account.follows())).map((f) => f.who), ['tester_b']);
  // 나머지 화면: 가장 좁은 화면과 넓은 화면, 긴 말에서도 넘치지 않고 누름 칸이 44
  for (const lang of ['ko', 'es']) for (const [width, height] of [[360, 640], [1366, 768]]) {
    await p.setViewportSize({ width, height }); await go(a, '/v51/?lang=' + lang);
    for (const at of ['blocks', 'sent', 'fans', 'follow', 'help', 'policy', 'notice']) {
      await p.evaluate((k) => Mine.open(k), at); await until(p, () => !document.querySelector('#mine .mnBody').textContent.includes('…')); await p.evaluate(() => Promise.all(document.getElementById('mine').getAnimations().map((x) => x.finished)));
      const hit = await p.evaluate(auditHitOwners, { within: '#mine', skip: DOTS }), over = await p.evaluate(() => { const d = document.getElementById('mine'); return [document.documentElement.scrollWidth - innerWidth, d.scrollWidth - d.clientWidth]; });
      assert.deepEqual([hit.misses, hit.small, hit.overlaps, over], [[], [], [], [0, 0]], lang + ' ' + width + ' ' + at);
    }
  }
  assert.deepEqual(b.errors, []); assert.deepEqual(a.errors.filter((e) => !/404|Failed to load|ERR_FAILED/.test(e)), []);
});

test('#3376 설정: 새로 쓸 때의 속마음 모양을 고르고, [지금 있는 속마음도 모두]로 바꾸고 되돌린다', OPT, async (t) => {
  const { server, browser } = await start(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await go(dev);
  const key = await p.evaluate(async () => {
    const { key } = await account.save({ name: '모양 설정 트리', skin: 'mind', moments: [
      { momentKey: 'setMoment001', id: 'setVideo001', start: 5, hit: 6, end: 20, whole: false, out: false, note: '하나', memo: '속마음 하나', shape: '하트', vertical: false, videoTitle: '영상 하나' },
      { momentKey: 'setMoment002', id: 'setVideo002', start: 5, hit: 6, end: 20, whole: false, out: false, note: '둘', memo: '속마음 둘', shape: '하트', vertical: false, videoTitle: '영상 둘' }
    ] });
    await account.looks(key, { mv: { setMoment001: ['tv', 'heart'] } }); await Store.load(); return key;
  });
  await p.evaluate(() => { try { localStorage.removeItem('lt72.memoLast'); } catch {} });
  await setAt(p, 'memo');
  const box = p.locator('#mine .mnMemo'); await box.waitFor({ timeout: 10000 });
  assert.equal(await box.locator('.mkShapes button').count(), 4);
  assert.equal(await box.locator('.mkShapes [aria-pressed=true]').getAttribute('data-pick'), 'shape:stick');
  await box.locator('[data-pick="shape:sub"]').click(); await box.locator('[data-pick="kind:ice"]').click();
  assert.deepEqual(await p.evaluate(() => [localStorage.getItem('lt72.memoLast'), document.querySelector('#mine .mkSee').dataset.view, document.querySelector('#mine .mkSee').dataset.led]), ['sub|ice', 'sub', 'ice']);
  const audit = await p.evaluate(auditHitOwners, { within: '#mine', skip: DOTS }); assert.deepEqual([audit.misses, audit.small, audit.overlaps], [[], [], []], '모양 줄 누름 칸과 겹침');
  const all = box.locator('button.line').first(); assert.match(await all.innerText(), /지금 있는 속마음도 모두/);
  await all.click(); assert.match(await all.innerText(), /정말 모두 바꿀까요/);
  await all.click();
  await p.waitForFunction(async (key) => { const ex = await ServerApi.extrasNow(key); return ex?.looks?.memoView === 'sub' && ex?.looks?.led9 === 'ice' && Object.keys(ex?.looks?.mv || {}).length === 0; }, key, { timeout: 10000 });
  await box.locator('button', { hasText: /^되돌리기$/ }).click();
  await p.waitForFunction(async (key) => { const ex = await ServerApi.extrasNow(key); return (ex?.looks?.memoView || '') === '' && JSON.stringify(ex?.looks?.mv || {}) === JSON.stringify({ setMoment001: ['tv', 'heart'] }); }, key, { timeout: 10000 });
  await p.locator('#mine .mnX').click();
  assert.deepEqual(dev.errors, []);
});
